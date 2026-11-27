"""Stage 2: cheap, recall-first pre-filter plus hand-made features for triage.

The rule is tuned so that every ruling on Suva's Q4 2025 / Q1 2026 list passes (see `eval/backtest.py`).
Lawyers can extend the keyword list in the UI (Settings -> Relevance).
"""
from __future__ import annotations

import re

from . import caseids
from .store import Store, get_store

# Chambers: 8C = IV. öffentlich-rechtliche Abteilung (accident insurance, IV, unemployment ...),
# 9C = III. öffentlich-rechtliche Abteilung (IV, BVG, AHV, health insurance), 4A = I. zivilrechtliche (VVG)
CORE_CHAMBERS = {"8C"}
# Every disability-insurance (IV) ruling goes to the model: IV rulings often decide questions Suva shares
# (income comparison, medical evidence, causality) without any accident keyword. 9C is mostly IV.
IV_CHAMBERS = {"9C"}
IV_FIELD_RE = re.compile(
    r"invalidenversicherung|assurance[- ]invalidit|assicurazione (?:per l'|contro l'|)invalidit", re.I)
SIDE_CHAMBERS = {"9C", "4A", "2C", "1C", "6B"}

DEFAULT_KEYWORDS = {
    # strong signals (weight 3)
    "suva": 3, "schweizerische unfallversicherungsanstalt": 3, "caisse nationale suisse": 3,
    "unfallversicherung": 3, "assurance-accidents": 3, "assicurazione contro gli infortuni": 3,
    "uvg": 3, "laa": 3, "lainf": 3, "unfall": 2, "accident": 2, "infortunio": 2,
    "berufskrankheit": 3, "maladie professionnelle": 3, "malattia professionale": 3,
    "integritätsentschädigung": 3, "indemnité pour atteinte à l'intégrité": 3,
    "unfallkausal": 3, "adäquate kausalität": 2, "causalité adéquate": 2, "status quo sine": 3,
    "militärversicherung": 2, "assurance militaire": 2,
    # medium (weight 2)
    "atsg": 2, "lpga": 2, "taggeld": 2, "indemnités journalières": 2, "invalidenrente": 2, "rente d'invalidité": 2,
    "einkommensvergleich": 2, "comparaison des revenus": 2, "tabellenlohn": 2, "lse": 1,
    "überentschädigung": 2, "surindemnisation": 2, "regress": 2, "recours subrogatoire": 2,
    "einsprache": 1, "opposition": 1, "gutachten": 1, "expertise": 1, "beweiswert": 1, "valeur probante": 1,
    "vvg": 1, "lca": 1, "krankentaggeld": 2, "schadenminderungspflicht": 2, "obligation de réduire le dommage": 2,
    "hilflosenentschädigung": 1, "heilbehandlung": 2, "traitement médical": 1, "rückfall": 2, "rechute": 2,
}

NEGATIVE_HINTS = {"strafrecht": 2, "droit pénal": 2, "steuer": 2, "impôt": 2, "ausländerrecht": 2, "baurecht": 2}


def keywords(store: Store | None = None) -> dict[str, int]:
    kw = dict(DEFAULT_KEYWORDS)
    kw.update((store or get_store()).kv_get("custom_keywords", {}) or {})
    return {k: v for k, v in kw.items() if v}


def features(ruling: dict, store: Store | None = None) -> dict:
    text = (ruling.get("text") or "")
    head = " ".join(filter(None, [ruling.get("legal_field"), ruling.get("subject")]))
    low = (head + "\n" + text).lower()
    hits = {}
    for k in keywords(store):
        c = len(re.findall(r"\b" + re.escape(k.lower()), low))
        if c:
            hits[k] = c
    kw = keywords(store)
    kw_score = sum(min(c, 5) * kw[k] for k, c in hits.items())
    neg = sum(len(re.findall(r"\b" + re.escape(k), low)) * w for k, w in NEGATIVE_HINTS.items())
    ch = caseids.chamber(ruling.get("case_id", ""))
    suva_party = bool(re.search(r"\bsuva\b|schweizerische unfallversicherungsanstalt|caisse nationale suisse d'assurance", text[:4000], re.I))
    uvg_articles = len(re.findall(r"Art\.\s*\d+[a-z]*\s*(?:Abs\.\s*\d+\s*)?(?:UVG|UVV|LAA|OLAA)\b", text))
    field_hit = bool(re.search(r"unfall|accident|infortun", head, re.I))
    iv_field = bool(IV_FIELD_RE.search(head))
    from .textutil import split_ruling
    disp = split_ruling(text)["ruling"].lower()
    inadmissible = bool(re.search(r"nicht eingetreten|n'est pas entré en matière|irrecevable|non si entra|inammissibile", disp)) \
        and not re.search(r"abgewiesen|gutgeheissen|rejet|admis|respint|accolt", disp)
    procedural = inadmissible or bool(re.search(r"prozessvoraussetzung|condition de recevabilit", head, re.I))
    # Admissibility of the insurer's own objection procedure (Einsprache / opposition) matters to Suva
    if procedural and re.search(r"einsprache|opposition", (head + " " + text[:8000]).lower()):
        procedural = False
    return {
        "chamber": ch,
        "suva_party": suva_party,
        "uvg_articles": uvg_articles,
        "field_hit": field_hit,
        "iv_field": iv_field,
        "procedural": procedural,
        "keyword_score": kw_score,
        "negative_score": neg,
        "top_keywords": sorted(hits, key=lambda k: -hits[k] * kw[k])[:8],
    }


def feature_score(f: dict) -> float:
    """Map features to 0..100 (a transparent prior that the LLM judgement refines)."""
    s = 0.0
    s += 30 if f["suva_party"] else 0
    s += 20 if f["field_hit"] else 0
    s += 10 if f.get("iv_field") else 0
    s -= 25 if f.get("procedural") else 0
    s += min(25, f["uvg_articles"] * 4)
    s += min(25, f["keyword_score"] * 0.6)
    s += 10 if f["chamber"] in CORE_CHAMBERS else 0
    s -= min(20, f["negative_score"] * 2)
    return max(0.0, min(100.0, s))


def passes(ruling: dict, f: dict | None = None, wide: bool = True) -> bool:
    """Recall gate. wide=False is the gate before the IV widening (kept to reproduce backtest v3)."""
    f = f or features(ruling)
    if f["chamber"] in CORE_CHAMBERS:
        return True
    if wide and (f["chamber"] in IV_CHAMBERS or f.get("iv_field")):
        return True
    if f["suva_party"] or f["field_hit"] or f["uvg_articles"]:
        return True
    return f["chamber"] in SIDE_CHAMBERS and f["keyword_score"] >= 6
