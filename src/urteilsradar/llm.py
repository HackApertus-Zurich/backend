"""OpenAI-compatible chat client for Apertus v1.5, configured only via LLM_NAME / LLM_BASE_URL / LLM_API_KEY.

Every call is cached in SQLite (keyed by model + messages), so reruns are free and judges can
reproduce outputs. LLM_MOCK=1 swaps in a deterministic stand-in for offline development.
"""
from __future__ import annotations

import hashlib
import json
import random
import re
import time
from typing import Any

import httpx

from .config import settings
from .store import get_store, now


class LLMError(RuntimeError):
    pass


class LLMConfigError(LLMError):
    """Wrong key, model name or URL: retrying does not help."""


# Sovereignty rule: the app talks only to Apertus / open-weights endpoints we host or the challenge gateway.
# Closed model APIs are refused even if someone points LLM_BASE_URL at them.
BLOCKED_HOSTS = ("openai.com", "anthropic.com", "googleapis.com", "deepl.com", "openai.azure.com",
                 "cohere.ai", "cohere.com", "mistral.ai", "x.ai", "groq.com")


def allowed_hosts() -> set[str]:
    """Hosts the client may call: the configured LLM_BASE_URL host plus LLM_ALLOWED_HOSTS (comma-separated)."""
    import os
    from urllib.parse import urlparse

    hosts = {h.strip().lower() for h in os.environ.get("LLM_ALLOWED_HOSTS", "").split(",") if h.strip()}
    if settings.llm_base_url:
        hosts.add((urlparse(settings.llm_base_url).hostname or "").lower())
    return hosts


def check_host(url: str) -> None:
    from urllib.parse import urlparse

    host = (urlparse(url).hostname or "").lower()
    if any(host == b or host.endswith("." + b) for b in BLOCKED_HOSTS):
        raise LLMConfigError(f"refusing closed-model API host {host}: only Apertus / open-weights endpoints are allowed")
    if host not in allowed_hosts():
        raise LLMConfigError(f"host {host} is not on the allow-list (LLM_BASE_URL host or LLM_ALLOWED_HOSTS)")


def _endpoint() -> str:
    base = settings.llm_base_url.rstrip("/")
    if not base:
        raise LLMConfigError("LLM_BASE_URL is not set. Copy .env.example to .env and fill in the Apertus endpoint.")
    if base.endswith("/chat/completions"):
        return base
    if not base.endswith("/v1"):
        base = base + "/v1" if not re.search(r"/v\d+$", base) else base
    url = base + "/chat/completions"
    check_host(url)
    return url


def chat(
    messages: list[dict[str, str]],
    *,
    model: str | None = None,
    temperature: float = 0.1,
    max_tokens: int = 1200,
    use_cache: bool = True,
    mock: Any = None,
    retries: int | None = None,
    timeout: float | None = None,
) -> str:
    model = model or settings.llm_name
    key = hashlib.sha256(json.dumps([model, messages, temperature, max_tokens], ensure_ascii=False).encode()).hexdigest()
    store = get_store()
    if use_cache:
        with store.tx() as c:
            row = c.execute("SELECT response FROM llm_cache WHERE key=?", (key,)).fetchone()
        if row:
            return row[0]

    if settings.llm_mock:
        out = mock(messages) if callable(mock) else (mock or "")
        return out if isinstance(out, str) else json.dumps(out, ensure_ascii=False)

    headers = {"Content-Type": "application/json"}
    if settings.llm_api_key:
        headers["Authorization"] = f"Bearer {settings.llm_api_key}"
    body = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}

    last_err: Exception | None = None
    tries = max(1, retries if retries is not None else settings.llm_retries)
    timeout = httpx.Timeout(timeout or settings.llm_timeout, connect=min(15.0, timeout or settings.llm_timeout))
    for attempt in range(tries):
        try:
            r = httpx.post(_endpoint(), headers=headers, json=body, timeout=timeout)
            if r.status_code in (401, 403):
                raise LLMConfigError(f"HTTP {r.status_code} from the gateway: check LLM_API_KEY. {r.text[:200]}")
            if r.status_code in (400, 404, 422) and ("model" in r.text.lower() or r.status_code == 404):
                raise LLMConfigError(f"HTTP {r.status_code}: check LLM_NAME ({model}) and LLM_BASE_URL. {r.text[:200]}")
            if r.status_code == 429 or r.status_code >= 500:
                raise LLMError(f"HTTP {r.status_code}: {r.text[:200]}")
            r.raise_for_status()
            text = r.json()["choices"][0]["message"]["content"] or ""
            text = strip_thinking(text)
            if use_cache:
                with store.tx() as c:
                    c.execute(
                        "INSERT OR REPLACE INTO llm_cache (key, response, created_at) VALUES (?, ?, ?)",
                        (key, text, now()),
                    )
            return text
        except LLMConfigError:
            raise  # a wrong key, model or URL will not fix itself: fail at once
        except httpx.HTTPStatusError as e:
            if e.response is not None and 400 <= e.response.status_code < 500:
                raise LLMConfigError(f"HTTP {e.response.status_code}: {e.response.text[:200]}") from e
            last_err = e
        except (httpx.HTTPError, LLMError, KeyError, ValueError) as e:
            last_err = e
        if attempt < tries - 1:
            # exponential backoff with jitter, so parallel workers do not hit a busy gateway in lockstep
            time.sleep(min(30.0, 2 ** attempt) * (0.5 + random.random()))
    raise LLMError(f"LLM call failed after {tries} attempts: {last_err}")


def strip_thinking(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


def parse_json(text: str) -> dict | list | None:
    """Pull the first JSON object or array out of a model reply."""
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", text, flags=re.S)
    if fence:
        text = fence.group(1)
    for opener, closer in (("{", "}"), ("[", "]")):
        start = text.find(opener)
        end = text.rfind(closer)
        if start != -1 and end > start:
            chunk = text[start : end + 1]
            try:
                return json.loads(chunk)
            except json.JSONDecodeError:
                # tolerate trailing commas
                try:
                    return json.loads(re.sub(r",\s*([}\]])", r"\1", chunk))
                except json.JSONDecodeError:
                    continue
    return None


def health() -> dict:
    """Quick connectivity check used by the UI and `urteilsradar check`."""
    if settings.llm_mock:
        return {"ok": True, "model": settings.llm_name, "mode": "mock"}
    try:
        out = chat([{"role": "user", "content": "Antworte nur mit: OK"}], max_tokens=5, use_cache=False, retries=2, timeout=60)
        return {"ok": True, "model": settings.llm_name, "reply": out[:20]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "model": settings.llm_name, "error": str(e)[:300]}
