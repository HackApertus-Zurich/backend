"""Prompt templates live as editable files in src/prompts/; lawyers can override them in the UI (stored in kv)."""
from __future__ import annotations

from .config import settings
from .store import Store, get_store


def load(name: str, store: Store | None = None) -> str:
    override = (store or get_store()).kv_get(f"prompt:{name}")
    if override:
        return override
    return (settings.prompts_dir / name).read_text(encoding="utf-8")


def save(name: str, text: str, store: Store | None = None) -> None:
    (store or get_store()).kv_set(f"prompt:{name}", text)


def reset(name: str, store: Store | None = None) -> None:
    s = store or get_store()
    with s.tx() as c:
        c.execute("DELETE FROM kv WHERE key=?", (f"prompt:{name}",))


def glossary(store: Store | None = None) -> list[tuple[str, str]]:
    rows = []
    for line in load("glossary.tsv", store).splitlines()[1:]:
        if "\t" in line:
            de, fr = line.split("\t", 1)
            rows.append((de.strip(), fr.strip()))
    return rows


EDITABLE = ["triage_system.md", "triage_user.md", "rubric_b.md", "style_de.md", "style_fr.md", "glossary.tsv"]
