
def test_audit_record(tmp_path, monkeypatch):
    from urteilsradar import store as store_mod
    from urteilsradar import audit
    st = store_mod.Store(tmp_path / "a.sqlite")
    monkeypatch.setattr(store_mod, "_store", st)
    st.upsert("rulings", {"case_id": "8C_1/2026", "decision_date": "2026-04-02", "text": "Suva gegen A.", "source": "test"})
    st.upsert("triage", {"case_id": "8C_1/2026", "score": 70.0, "tier": "high", "prefilter_pass": 1,
                         "features": {"feature_score": 50, "gate_narrow": True}})
    st.log("override", "8C_1/2026", {"tier": "moderate", "user": "reviewer"})
    rec = audit.record("8C_1/2026", st)
    assert rec["data"]["text_sha256"] and rec["gate"]["passed"] and rec["scoring"]["score"] == 70.0
    assert rec["reviewer_actions"][0]["detail"]["tier"] == "moderate"
    assert "triage_system.md" in rec["prompts"]
    assert audit.record("8C_2/2026", st) is None
