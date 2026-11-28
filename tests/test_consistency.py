def test_borderline_and_edge_flag(tmp_path, monkeypatch):
    from urteilsradar import consistency, explain
    from urteilsradar import store as store_mod
    st = store_mod.Store(tmp_path / "c.sqlite")
    monkeypatch.setattr(store_mod, "_store", st)
    for cid, score in (("8C_1/2026", 60.0), ("8C_2/2026", 90.0), ("8C_3/2026", 20.0)):
        st.upsert("triage", {"case_id": cid, "score": score, "llm_score": score, "prefilter_pass": 1, "tier": "low"})
    assert consistency.borderline(st) == ["8C_1/2026"]
    t = {"score": 60.0, "llm_score": 60.0, "prefilter_pass": 1, "features": {"feature_score": 60, "sc_sd": 14.2, "sc_k": 5}}
    monkeypatch.setenv("SC_EDGE_SD", "10")
    c = explain.confidence(t)
    assert c["edge"] and any("unstable" in x for x in c["flags"])
    monkeypatch.delenv("SC_EDGE_SD")
    assert not any("unstable" in x for x in explain.confidence(t)["flags"])
