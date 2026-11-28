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


MONTHS = {
    **{m: i for i, m in enumerate(["januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september",
                                   "oktober", "november", "dezember"], 1)},
    **{m: i for i, m in enumerate(["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre",
                                   "octobre", "novembre", "décembre"], 1)},
    **{m: i for i, m in enumerate(["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto",
                                   "settembre", "ottobre", "novembre", "dicembre"], 1)},
    "jänner": 1, "fevrier": 2, "aout": 8, "decembre": 12,
}
_MONTH_RE = "|".join(sorted(map(re.escape, MONTHS), key=len, reverse=True))
_WORD_DATE = re.compile(rf"\b(?:(\d{{1,2}})\.?\s*(?:er|°|ᵉʳ)?\s+)?({_MONTH_RE})\s+((?:19|20)\d{{2}})\b", re.I)
_NUM_DATE = re.compile(r"\b(\d{1,2})\.(\d{1,2})\.((?:19|20)\d{2})\b")


def dates(text: str) -> set[tuple[int, int, int]]:
    """Dates written out (13. März 2024, 13 mars 2024, Juni 2018) or numeric (13.03.2024); day 0 = month only."""
    out = set()
    for d, m, y in _WORD_DATE.findall(text or ""):
        out.add((int(y), MONTHS[m.lower()], int(d) if d else 0))
    for d, m, y in _NUM_DATE.findall(text or ""):
        if 1 <= int(m) <= 12:
            out.add((int(y), int(m), int(d)))
    return out


def missing_dates(summary: str, ruling_text: str) -> list[str]:
    """Dates in the summary that the ruling never mentions (a common slip: a date from the wrong procedural step)."""
    known = dates(ruling_text)
    months = {(y, m) for y, m, _ in known}
    bad = []
    for y, m, d in sorted(dates(summary)):
        if (d and (y, m, d) not in known) or (not d and (y, m) not in months):
            bad.append(f"{d:02d}.{m:02d}.{y}" if d else f"{m:02d}.{y}")
    return bad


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
    wrong_dates = missing_dates(summary, ruling_text)
    return {
        "cited_considerations": cited,
        "missing_considerations": missing,
        "cited_articles": [f"Art. {a} {law}" for a, law in arts],
        "missing_articles": missing_arts,
        "ruling_outcome": sorted(ruling_outcome),
        "summary_outcome": sorted(summary_outcome),
        "outcome_conflict": conflict,
        "missing_dates": wrong_dates,
        "ok": not missing and not conflict and not wrong_dates,
        "words": len((summary or "").split()),
    }
