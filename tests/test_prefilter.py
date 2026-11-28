"""Recall gate (prefilter.passes): fixtures for each route through the gate, plus every Suva positive."""
from __future__ import annotations

import pytest

from urteilsradar import prefilter
from urteilsradar.store import Store

FILLER = "Sachverhalt: A. Die Beschwerdeführerin ... Erwägungen: 1. Die Beschwerde ist zulässig. " * 5
DISPOSITIV = "Demnach erkennt das Bundesgericht: 1. Die Beschwerde wird abgewiesen."


@pytest.fixture()
def store(tmp_path):
    return Store(tmp_path / "gate.sqlite")


def ruling(case_id, legal_field="", subject="", body=""):
    return {"case_id": case_id, "legal_field": legal_field, "subject": subject, "text": f"{body}\n{FILLER}\n{DISPOSITIV}"}


def gate(r, store, wide=True):
    return prefilter.passes(r, prefilter.features(r, store), wide=wide)


def test_8c_always_passes(store):
    r = ruling("8C_100/2025", "Arbeitslosenversicherung", "Arbeitslosenversicherung (Einstellung in der Anspruchsberechtigung)")
    assert gate(r, store) and gate(r, store, wide=False)


@pytest.mark.parametrize("case_id,field,subject", [
    ("9C_166/2025", "", "Assurance-invalidité"),                       # French IV ruling, field blank
    ("9C_110/2026", "Invalidenversicherung", "Invalidenversicherung"),
    ("9C_500/2025", "Berufliche Vorsorge", "Berufliche Vorsorge"),      # 9C without IV: still in (whole chamber)
    ("8F_21/2025", "Invalidenversicherung", "Invalidenversicherung (Invalidenrente; Arbeitsunfähigkeit)"),
    ("9F_3/2026", "", "Assicurazione per l'invalidità"),                # Italian IV revision request
])
def test_iv_rulings_pass_wide_gate_only(store, case_id, field, subject):
    r = ruling(case_id, field, subject, body="Die IV-Stelle verneinte einen Rentenanspruch.")
    assert gate(r, store)
    assert not gate(r, store, wide=False)


def test_suva_party_passes_any_chamber(store):
    r = ruling("4A_562/2025", "Vertragsrecht", "Versicherungsvertrag",
               body="A. gegen Suva, Schweizerische Unfallversicherungsanstalt, Rechtsabteilung, Luzern")
    f = prefilter.features(r, store)
    assert f["suva_party"] and prefilter.passes(r, f)


def test_uvg_article_passes(store):
    r = ruling("2C_10/2026", "Öffentliches Personalrecht", "Lohnfortzahlung",
               body="Gemäss Art. 6 Abs. 1 UVG werden die Versicherungsleistungen bei Berufsunfällen gewährt.")
    f = prefilter.features(r, store)
    assert f["uvg_articles"] >= 1 and prefilter.passes(r, f)


def test_off_topic_criminal_ruling_is_rejected(store):
    r = ruling("7B_123/2025", "Strafprozess", "Untersuchungshaft",
               body="Das Zwangsmassnahmengericht ordnete Untersuchungshaft an (Art. 221 StPO). Strafrecht.")
    assert not gate(r, store)


def test_rejected_rulings_are_capped_at_20():
    from urteilsradar.triage import DEFAULT_WEIGHTS, combine
    assert combine(llm_score=95, fs=80, sim=90, ok=False, w=DEFAULT_WEIGHTS) == 20.0


def test_every_suva_positive_passes():
    """Gate recall on Suva's Q4 2025 + Q1 2026 list must be 1.0 (needs a store with the crawled texts)."""
    from urteilsradar.examples import positive_ids
    from urteilsradar.store import get_store

    st = get_store()
    gold = {c for c in positive_ids(st) if "_" in c and not c.startswith("?")}
    rulings = [r for r in (st.get("rulings", c) for c in gold) if r and r.get("text")]
    if len(rulings) < 50:
        pytest.skip(f"store has only {len(rulings)} of {len(gold)} positive texts (run init + import/crawl first)")
    missed = [r["case_id"] for r in rulings if not gate(r, st)]
    assert not missed, missed
    # robustness: the gate must not depend on the legal-field metadata alone
    blank = [r["case_id"] for r in rulings if not gate({**r, "legal_field": "", "subject": ""}, st)]
    assert not blank, blank
