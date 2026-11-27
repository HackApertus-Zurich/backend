"""Runtime configuration. Everything comes from environment variables (or a local .env file)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # dotenv is optional
    pass

REPO_ROOT = Path(__file__).resolve().parents[2]


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


@dataclass
class Settings:
    # Required by HackApertus
    llm_name: str = field(default_factory=lambda: _env("LLM_NAME", "apertus-v1-5-70b"))
    llm_base_url: str = field(default_factory=lambda: _env("LLM_BASE_URL"))
    llm_api_key: str = field(default_factory=lambda: _env("LLM_API_KEY"))
    # Optional: a smaller Apertus model for bulk triage (defaults to LLM_NAME)
    llm_triage_name: str = field(default_factory=lambda: _env("LLM_TRIAGE_NAME"))
    llm_timeout: float = field(default_factory=lambda: float(_env("LLM_TIMEOUT", "180")))
    # Attempts per model call on timeouts, 429 and 5xx (exponential backoff). Wrong key/model fails at once.
    llm_retries: int = field(default_factory=lambda: int(_env("LLM_RETRIES", "5")))
    llm_max_context_chars: int = field(default_factory=lambda: int(_env("LLM_MAX_CONTEXT_CHARS", "150000")))
    # Offline development: deterministic stand-in instead of the real model
    llm_mock: bool = field(default_factory=lambda: _env("LLM_MOCK", "0") in ("1", "true", "yes"))

    # SQLite journal mode. WAL is fastest on a local disk; use DELETE on network shares (Azure Files).
    sqlite_journal_mode: str = field(default_factory=lambda: (_env("SQLITE_JOURNAL_MODE") or "WAL").upper())

    data_dir: Path = field(default_factory=lambda: Path(_env("DATA_DIR", str(REPO_ROOT / "data"))))
    examples_dir: Path = field(default_factory=lambda: Path(_env("EXAMPLES_DIR", str(REPO_ROOT / "judgements"))))
    outputs_dir: Path = field(default_factory=lambda: Path(_env("OUTPUTS_DIR", str(REPO_ROOT / "outputs"))))
    prompts_dir: Path = field(default_factory=lambda: REPO_ROOT / "src" / "prompts")
    bger_base: str = field(default_factory=lambda: _env("BGER_BASE", "https://search.bger.ch/ext/eurospider/live"))
    crawl_delay: float = field(default_factory=lambda: float(_env("CRAWL_DELAY", "1.0")))
    # Where rulings come from: "entscheidsuche" (open-data mirror, works from servers) or "bger"
    crawl_source: str = field(default_factory=lambda: _env("CRAWL_SOURCE", "entscheidsuche"))
    # Which date defines a quarter. Suva's list files rulings by decision date (checked on Q4 2025 + Q1 2026).
    window_by: str = field(default_factory=lambda: _env("WINDOW_BY", "decision_date"))

    @property
    def db_path(self) -> Path:
        return self.data_dir / "urteilsradar.sqlite"

    @property
    def triage_model(self) -> str:
        return self.llm_triage_name or self.llm_name


settings = Settings()
