from urteilsradar import drift


def _rows(week_dates, share_by_week, n=20):
    rows = []
    for i, d in enumerate(week_dates):
        k = int(share_by_week[i] * n)
        rows += [{"case_id": f"8C_{i}{j}/2026", "date": d, "tier": "high" if j < k else "low"} for j in range(n)]
    return rows


DATES = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02", "2026-02-09", "2026-02-16", "2026-02-23", "2026-03-02"]


def test_alert_fires_on_synthetic_jump():
    shares = drift.weekly_shares(_rows(DATES, [0.10, 0.15, 0.10, 0.15, 0.10, 0.15, 0.10, 0.15, 0.60]))
    a = drift.detect(shares, drift.week_of("2026-03-02"))
    assert a and a[0]["chamber"] == "8C" and a[0]["share_high"] == 0.6


def test_no_alert_inside_band():
    shares = drift.weekly_shares(_rows(DATES, [0.10, 0.15, 0.10, 0.15, 0.10, 0.15, 0.10, 0.15, 0.15]))
    assert drift.detect(shares, drift.week_of("2026-03-02")) == []
