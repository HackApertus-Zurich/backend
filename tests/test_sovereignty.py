"""Runtime allow-list in llm.py and the no-closed-API rule for app code."""
import re
from pathlib import Path

import pytest

from urteilsradar import llm
from urteilsradar.config import settings

SRC = Path(__file__).resolve().parents[1] / "src"
CLOSED = re.compile(r"api\.openai\.com|openai\.azure\.com|anthropic|generativelanguage|deepl", re.I)


def test_no_closed_api_in_app_code():
    hits = [str(p) for p in SRC.rglob("*") if p.is_file() and p.suffix in {".py", ".js", ".jsx", ".md", ".json"}
            and "node_modules" not in p.parts and p.name != "llm.py" and CLOSED.search(p.read_text(errors="ignore"))]
    assert not hits, hits


@pytest.mark.parametrize("url", ["https://api.openai.com/v1", "https://api.anthropic.com/v1", "https://x.openai.azure.com/v1"])
def test_closed_hosts_refused(monkeypatch, url):
    monkeypatch.setattr(settings, "llm_base_url", url)
    with pytest.raises(llm.LLMError):
        llm._endpoint()


def test_configured_gateway_allowed(monkeypatch):
    monkeypatch.setattr(settings, "llm_base_url", "https://gateway.keera.ch/api/v1")
    assert llm._endpoint() == "https://gateway.keera.ch/api/v1/chat/completions"


def test_other_host_needs_allow_list(monkeypatch):
    monkeypatch.setattr(settings, "llm_base_url", "https://gateway.keera.ch/api/v1")
    with pytest.raises(llm.LLMError):
        llm.check_host("https://example.org/v1/chat/completions")
    monkeypatch.setenv("LLM_ALLOWED_HOSTS", "example.org")
    llm.check_host("https://example.org/v1/chat/completions")
