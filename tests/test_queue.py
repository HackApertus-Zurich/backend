def test_queue_sources(tmp_path, monkeypatch):
    from urteilsradar import queue
    from urteilsradar import store as store_mod
    st = store_mod.Store(tmp_path / "q.sqlite")
    monkeypatch.setattr(store_mod, "_store", st)
    for i in range(200):
        cid = f"8C_{i}/2026"
        st.upsert("rulings", {"case_id": cid, "decision_date": "2026-04-10"})
        score = 90.0 if i < 5 else 60.0 if i < 30 else 10.0
        st.upsert("triage", {"case_id": cid, "score": score, "tier": "high" if score >= 64 else "moderate" if score >= 45 else "low",
                             "prefilter_pass": 1, "llm_score": score, "features": {"feature_score": score}})
    q = queue.build("2026-04-01", "2026-06-30", st, n_uncertain=10, low_share=0.02, seed=1)
    assert q["counts"] == {"high": 5, "uncertain": 10, "random_low": 3}
    assert q == queue.build("2026-04-01", "2026-06-30", st, n_uncertain=10, low_share=0.02, seed=1)


def test_miss_rate(tmp_path, monkeypatch):
    from urteilsradar import feedback, queue
    from urteilsradar import store as store_mod
    st = store_mod.Store(tmp_path / "m.sqlite")
    monkeypatch.setattr(store_mod, "_store", st)
    for i in range(500):
        cid = f"8C_{i}/2026"
        st.upsert("rulings", {"case_id": cid, "decision_date": "2026-04-10"})
        st.upsert("triage", {"case_id": cid, "score": 10.0, "tier": "low", "prefilter_pass": 1})
    assert queue.miss_rate("2026-04-01", "2026-06-30", st)["estimate"] is None
    sample = [i["case_id"] for i in queue.build("2026-04-01", "2026-06-30", st)["items"] if i["source"] == "random_low"]
    for j, c in enumerate(sample):
        feedback.override_relevance(c, "high" if j == 0 else "low", "lawyer check", st, user="L")
    m = queue.miss_rate("2026-04-01", "2026-06-30", st)
    assert m["labelled"] == 10 and m["positives"] == 1 and m["estimate"] == 50.0 and m["ci95"][0] < 50 < m["ci95"][1]
