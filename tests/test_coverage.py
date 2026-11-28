def test_coverage_alert(tmp_path):
    from urteilsradar import coverage
    from urteilsradar.store import Store
    st = Store(tmp_path / "c.sqlite")
    lst = tmp_path / "bger_publication_lists_x.csv"
    lst.write_text("publication_date,decision_date,docket\n2026-04-01,2026-03-01,8C_1/2026\n2026-04-02,2026-03-02,8C_2/2026\n"
                   "2026-05-01,2026-04-01,8C_3/2026\n")
    for c in ("8C_1/2026", "8C_3/2026"):
        st.upsert("rulings", {"case_id": c, "text": "x" * 300})
    r = coverage.check(st, [lst])
    assert r["months"]["2026-04"]["coverage"] == 0.5 and r["months"]["2026-04"]["alert"]
    assert r["months"]["2026-05"]["coverage"] == 1.0 and not r["months"]["2026-05"]["alert"]
    assert r["months"]["2026-04"]["missing"] == ["8C_2/2026"] and r["alert"]
