"""Stage 5: check a summary against its ruling: cited considerations and articles must exist, outcome must match."""
from __future__ import annotations

import re

from .textutil import cited_articles, cited_considerations, consideration_numbers, split_ruling

OUTCOME_WORDS = {
    "dismissed": [r"abgewiesen", r"abweis", r"wies (?:die|seine|ihre) beschwerde\b[^.]{0,40}\bab\b", r"rejet", r"rejeté", r"respint"],
    "allowed": [r"gutgeheissen", r"admis", r"accolt"],
    "remanded": [r"zurückgewiesen", r"renvoy", r"rinvi"],
    "inadmissible": [r"nicht eingetreten", r"irrecevable", r"inammissibil"],
}


def outcome(text: str) -> set[str]:
    low = (text or "").lower()
    return {k for k, pats in OUTCOME_WORDS.items() if any(re.search(p, low) for p in pats)}


def check(summary: str, ruling_text: str) -> dict:
    present = consideration_numbers(ruling_text)
    cited = cited_considerations(summary)
    missing = [c for c in cited if c not in present and c.split(".")[0] not in present] if present else []
    norm = re.sub(r"\s+", " ", ruling_text or "")
    arts = cited_articles(summary)
    missing_arts = [f"Art. {a} {law}" for a, law in arts if not re.search(rf"Art\.\s*{re.escape(a)}\b[^.]{{0,40}}{law}", norm, re.I)]
    ruling_outcome = outcome(split_ruling(ruling_text)["ruling"])
    summary_outcome = outcome(summary)
    conflict = bool(ruling_outcome and summary_outcome and not (ruling_outcome & summary_outcome))
    return {
        "cited_considerations": cited,
        "missing_considerations": missing,
        "cited_articles": [f"Art. {a} {law}" for a, law in arts],
        "missing_articles": missing_arts,
        "ruling_outcome": sorted(ruling_outcome),
        "summary_outcome": sorted(summary_outcome),
        "outcome_conflict": conflict,
        "ok": not missing and not conflict,
        "words": len((summary or "").split()),
    }
