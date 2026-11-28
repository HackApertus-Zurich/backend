def test_override_creates_explicit_labels(tmp_path, monkeypatch):
    from urteilsradar import feedback
    from urteilsradar import store as store_mod
    st = store_mod.Store(tmp_path / "l.sqlite")
    monkeypatch.setattr(store_mod, "_store", st)
    st.upsert("positives", {"case_id": "8C_1/2026", "quarter": "2026 Q1"})
    st.upsert("triage", {"case_id": "8C_2/2026", "score": 70.0, "tier": "high"})
    st.upsert("triage", {"case_id": "8C_3/2026", "score": 40.0, "tier": "low"})
    feedback.override_relevance("8C_2/2026", "low", "nur Verfahrensfrage", st, user="lawyer A")
    feedback.override_relevance("8C_3/2026", "high", "neue Praxis zum Einkommensvergleich", st, user="lawyer B")
    feedback.override_relevance("8C_1/2026", "moderate", "", st)  # no label without a reason / for moderate
    lab = {r["case_id"]: r for r in feedback.labels(st)}
    assert lab["8C_1/2026"]["source"] == "suva_list" and lab["8C_1/2026"]["label"] == "pos"
    assert lab["8C_2/2026"]["label"] == "neg" and lab["8C_2/2026"]["reviewer"] == "lawyer A"
    assert lab["8C_3/2026"]["label"] == "pos" and lab["8C_3/2026"]["source"] == "lawyer"
    feedback.override_relevance("8C_2/2026", None, "", st)  # undo removes the lawyer label
    assert "8C_2/2026" not in {r["case_id"] for r in feedback.labels(st)}
