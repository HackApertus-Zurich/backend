"""Case number helpers: 8C_691/2024 is the canonical form everywhere."""
from __future__ import annotations

import re

CASE_RE = re.compile(r"\b(\d{1,2}[A-Z])[_ ](\d{1,4})/(\d{4})\b")
DOCID_RE = re.compile(r"aza://(\d{2})-(\d{2})-(\d{4})-(\d{1,2}[A-Z])_(\d{1,4})-(\d{4})")


def normalize(text: str) -> str | None:
    """Return the first case number in `text` as 8C_691/2024, or None."""
    if not text:
        return None
    m = CASE_RE.search(text)
    if m:
        return f"{m.group(1)}_{int(m.group(2))}/{m.group(3)}"
    m = DOCID_RE.search(text)
    if m:
        return f"{m.group(4)}_{int(m.group(5))}/{m.group(6)}"
    m = re.search(r"\b(\d{1,2}[A-Z])_(\d{1,4})_(\d{4})\b", text)  # file names like Export_8C_145_2025
    if m:
        return f"{m.group(1)}_{int(m.group(2))}/{m.group(3)}"
    return None


def from_docid(docid: str) -> tuple[str, str] | None:
    """aza://28-07-2025-8C_145-2025 -> ('8C_145/2025', '2025-07-28')."""
    m = DOCID_RE.search(docid)
    if not m:
        return None
    dd, mm, yyyy, ch, num, yr = m.groups()
    return f"{ch}_{int(num)}/{yr}", f"{yyyy}-{mm}-{dd}"


def docid(case_id: str, decision_date: str) -> str:
    """('8C_145/2025', '2025-07-28') -> aza://28-07-2025-8C_145-2025."""
    y, m, d = decision_date.split("-")
    return f"aza://{d}-{m}-{y}-{case_id.replace('/', '-')}"


def chamber(case_id: str) -> str:
    return case_id.split("_", 1)[0] if case_id else ""
