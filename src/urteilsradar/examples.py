"""Load Suva's material: the human-written DE/FR summaries (HTML exports) and the list of relevant rulings (Excel)."""
from __future__ import annotations

import re
from pathlib import Path

from bs4 import BeautifulSoup

from . import caseids
from .config import settings
from .store import Store, get_store


def parse_export(path: Path) -> dict | None:
    soup = BeautifulSoup(path.read_text(encoding="utf-8", errors="replace"), "html.parser")
    h1 = soup.find("h1")
    title = h1.get_text(" ", strip=True) if h1 else path.stem
    sections: dict[str, list[str]] = {}
    current = None
    for node in soup.find_all(["h2", "p"]):
        if node.name == "h2":
            current = node.get_text(strip=True)
            sections[current] = []
        elif current:
            txt = node.get_text(" ", strip=True)
            if txt:
                sections[current].append(txt)
    link = soup.find("a", href=True)
    url = link["href"] if link else ""
    case_id = caseids.normalize(link.get_text() if link else "") or caseids.normalize(title) or caseids.normalize(path.stem)
    if not case_id:
        return None
    low = title.lower()
    origin = "fr" if low.startswith("arrêt") else "it" if low.startswith("sentenza") else "de"
    return {
        "case_id": case_id,
        "title": title,
        "origin_lang": origin,
        "text_de": "\n\n".join(sections.get("Text DE", [])),
        "text_fr": "\n\n".join(sections.get("Text FR", [])),
        "author": " ".join(sections.get("Autor", [])),
        "url": url,
        "source": "suva",
    }


def load_examples(store: Store | None = None, folder: Path | None = None) -> int:
    store = store or get_store()
    folder = folder or settings.examples_dir
    n = 0
    for f in sorted(folder.glob("Export_*.html")):
        ex = parse_export(f)
        if ex and (ex["text_de"] or ex["text_fr"]):
            store.upsert("examples", ex)
            n += 1
    return n


def load_positives(store: Store | None = None, folder: Path | None = None) -> int:
    import openpyxl

    store = store or get_store()
    folder = folder or settings.examples_dir
    n = 0
    for xlsx in folder.glob("*.xlsx"):
        wb = openpyxl.load_workbook(xlsx, read_only=True)
        for ws in wb.worksheets:
            for row in ws.iter_rows(min_row=2, values_only=True):
                if not row or not row[1]:
                    continue
                quarter, title, created = row[0], str(row[1]), row[2]
                cid = caseids.normalize(title)
                if not cid:
                    # e.g. "BGer-Urteil 458/2025 vom ..." (chamber missing) or a cantonal decision
                    m = re.search(r"(\d{1,4})/(\d{4})", title)
                    cid = f"?_{int(m.group(1))}/{m.group(2)}" if m else title[:80]
                store.upsert(
                    "positives",
                    {"case_id": cid, "quarter": str(quarter or ""), "created": str(created or ""), "raw_title": title},
                )
                n += 1
    return n


def examples(store: Store | None = None) -> list[dict]:
    return (store or get_store()).all("examples")


def positive_ids(store: Store | None = None) -> set[str]:
    return {r["case_id"] for r in (store or get_store()).all("positives")}
