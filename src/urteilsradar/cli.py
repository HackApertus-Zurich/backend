"""Command line: python -m urteilsradar <command>  (run from the repo root with src/ on PYTHONPATH)."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import crawler, evaluate, examples, export, llm, summarise, triage
from .config import settings
from .store import get_store

Q2 = ("2026-04-01", "2026-06-30")
BACKTEST = ("2025-10-01", "2026-03-31")


def cmd_init(a):
    s = get_store()
    print(f"examples: {examples.load_examples(s)}  positives: {examples.load_positives(s)}  db: {settings.db_path}")


def cmd_check(a):
    print(json.dumps(llm.health(), indent=2))


def cmd_smoke(a):
    import subprocess

    # separate process: the smoke test points DATA_DIR at a temporary copy before anything is imported
    sys.exit(subprocess.call([sys.executable, "-m", "urteilsradar.smoke", *a.rest]))


def cmd_crawl(a):
    if (getattr(a, "source", None) or settings.crawl_source) == "entscheidsuche":
        from . import entscheidsuche
        n = entscheidsuche.crawl(a.start, a.end, fetch_text=not getattr(a, "list_only", False))
    else:
        n = crawler.crawl(a.start, a.end, fetch_text=not getattr(a, "list_only", False))
    print(f"stored {n} rulings")


def cmd_import(a):
    print(f"imported {crawler.import_dir(Path(a.folder), publication_date=a.publication_date)} rulings")


def cmd_triage(a):
    triage.run(start=a.start, end=a.end, use_llm=not a.no_llm)


def _top(start, end, n, include_moderate=False):
    rows = export.ranked(get_store(), start, end)
    keep = {"high", "moderate"} if include_moderate else {"high"}
    return [r["case_id"] for r in rows if r["effective_tier"] in keep][:n]


def cmd_summarise(a):
    ids = a.case_ids or _top(a.start, a.end, a.top)
    summarise.run(ids)


def cmd_export(a):
    print(json.dumps(export.export_all(a.start, a.end, label=a.label), indent=2))


def cmd_run(a):
    """Full pipeline for one window: crawl -> triage -> summarise top N -> export."""
    if not a.skip_crawl:
        cmd_crawl(a)
    triage.run(start=a.start, end=a.end, use_llm=not a.no_llm)
    summarise.run(_top(a.start, a.end, a.top))
    print(json.dumps(export.export_all(a.start, a.end, label=a.label), indent=2))


def cmd_backtest(a):
    if not a.skip_triage:
        triage.run(start=a.start, end=a.end, use_llm=not a.no_llm)
    r = evaluate.backtest(a.start, a.end)
    print(json.dumps({k: v for k, v in r.items() if k != "gold_not_in_crawl"}, indent=2, ensure_ascii=False))
    if a.csv is not None:
        print(f"scores: {evaluate.scores_csv(a.start, a.end, a.csv or None)}")


def cmd_tune(a):
    r = evaluate.tune(a.start, a.end, apply=a.apply)
    print(json.dumps(r, indent=2, ensure_ascii=False))


def cmd_rescore(a):
    print(f"rescored {triage.rescore()} rulings")


def cmd_tidy(a):
    from .textutil import tidy_summary
    st = get_store(); n = 0
    for row in st.all("summaries"):
        new = {k: tidy_summary(row.get(k) or "") for k in ("summary_de", "summary_fr")}
        if any(new[k] != (row.get(k) or "") for k in new):
            st.upsert("summaries", {"case_id": row["case_id"], **new}); n += 1
    print(f"tidied {n} summaries")


def cmd_daily(a):
    from . import daily
    r = daily.update(trigger="manual", lookback_days=a.days)
    print(json.dumps({k: (len(v) if isinstance(v, list) and k != "window" else v) for k, v in r.items()}, ensure_ascii=False))


def cmd_check_data(a):
    from . import daily
    print(json.dumps(daily.integrity(), ensure_ascii=False, indent=1))


def cmd_coverage(a):
    from . import coverage
    r = coverage.check(paths=[Path(p) for p in a.lists] or None)
    for m, v in r["months"].items():
        print(f"{m}: {v['held']}/{v['listed']} = {v['coverage']:.1%}{'  ALERT' if v['alert'] else ''}")
    if r["alert"]:
        sys.exit(2)


def cmd_drift(a):
    from . import drift
    r = drift.run(week=a.week, by=a.by)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    if r["alerts"]:
        sys.exit(2)


def cmd_rubric_b(a):
    from . import rubric_b
    ids = a.case_ids or rubric_b.gated_ids(a.start, a.end)
    print(f"rubric B: {rubric_b.run(ids)} of {len(ids)} rulings judged")


def cmd_consistency(a):
    from . import consistency
    ids = a.case_ids or consistency.borderline(start=a.start, end=a.end)
    print(f"self-consistency: {consistency.run(ids, k=a.k)} of {len(ids)} borderline rulings")


def cmd_rejudge(a):
    print(json.dumps(evaluate.rejudge(a.path), ensure_ascii=False, indent=1))


def cmd_eval_summaries(a):
    r = evaluate.eval_summaries(a.n, use_judge=not a.no_judge)
    print(json.dumps(r["aggregate"], indent=2))


def cmd_serve(a):
    import uvicorn

    uvicorn.run("urteilsradar.api:app", host=a.host, port=a.port, reload=False)


def main(argv=None):
    p = argparse.ArgumentParser(prog="urteilsradar", description="Find, triage and summarise Federal Supreme Court rulings for Suva.")
    sub = p.add_subparsers(dest="cmd", required=True)

    def window(sp, default=Q2):
        sp.add_argument("--from", dest="start", default=default[0])
        sp.add_argument("--to", dest="end", default=default[1])

    sub.add_parser("init", help="load Suva's example summaries and relevance list").set_defaults(f=cmd_init)
    sub.add_parser("check", help="test the Apertus endpoint").set_defaults(f=cmd_check)
    sp = sub.add_parser("smoke", help="one-minute end-to-end check on a copy of the data (--web URL, --offline)")
    sp.set_defaults(f=cmd_smoke)
    sp = sub.add_parser("crawl", help="crawl bger.ch for a publication window"); window(sp)
    sp.add_argument("--list-only", action="store_true")
    sp.add_argument("--source", choices=["entscheidsuche", "bger"], help="default: CRAWL_SOURCE or entscheidsuche")
    sp.set_defaults(f=cmd_crawl)
    sp = sub.add_parser("import", help="load rulings from a folder of .html/.txt files")
    sp.add_argument("folder"); sp.add_argument("--publication-date"); sp.set_defaults(f=cmd_import)
    sp = sub.add_parser("triage", help="score every ruling in the window"); window(sp)
    sp.add_argument("--no-llm", action="store_true"); sp.set_defaults(f=cmd_triage)
    sp = sub.add_parser("summarise", help="DE + FR summaries for the top rulings or given case ids"); window(sp)
    sp.add_argument("--top", type=int, default=30); sp.add_argument("case_ids", nargs="*"); sp.set_defaults(f=cmd_summarise)
    sp = sub.add_parser("export", help="write hit list, CSV and summaries to outputs/"); window(sp)
    sp.add_argument("--label"); sp.set_defaults(f=cmd_export)
    sp = sub.add_parser("run", help="crawl + triage + summarise + export"); window(sp)
    sp.add_argument("--top", type=int, default=30); sp.add_argument("--label"); sp.add_argument("--skip-crawl", action="store_true")
    sp.add_argument("--list-only", action="store_true"); sp.add_argument("--no-llm", action="store_true"); sp.set_defaults(f=cmd_run)
    sp = sub.add_parser("backtest", help="recall / F2 against Suva's Q4 2025 + Q1 2026 list"); window(sp, BACKTEST)
    sp.add_argument("--skip-triage", action="store_true"); sp.add_argument("--no-llm", action="store_true")
    sp.add_argument("--csv", nargs="?", const="", default=None, metavar="PATH",
                    help="also write every ruling's score components as CSV (default outputs/backtest_scores_<window>.csv)")
    sp.set_defaults(f=cmd_backtest)
    sp = sub.add_parser("tune", help="grid-search weights and cutoff for F2 on the backtest (no LLM calls)"); window(sp, BACKTEST)
    sp.add_argument("--apply", action="store_true", help="store the best weights/thresholds and rescore"); sp.set_defaults(f=cmd_tune)
    sub.add_parser("tidy", help="re-join citations split across lines in stored summaries").set_defaults(f=cmd_tidy)
    sub.add_parser("rescore", help="recompute scores/tiers from stored components").set_defaults(f=cmd_rescore)
    sp = sub.add_parser("eval-summaries", help="compare our summaries with Suva's (leave-one-out)")
    sp.add_argument("--n", type=int, default=5); sp.add_argument("--no-judge", action="store_true"); sp.set_defaults(f=cmd_eval_summaries)
    sp = sub.add_parser("daily", help="fetch new rulings, score them, summarise the highly relevant ones (run once a day)")
    sp.add_argument("--days", type=int, default=None, help="look back N days of publications instead of the saved setting")
    sp.set_defaults(f=cmd_daily)
    sp = sub.add_parser("check-data", help="check that every ruling is stored once (no duplicates, no orphans)")
    sp.set_defaults(f=cmd_check_data)
    sp = sub.add_parser("coverage", help="compare stored rulings with the court's daily publication lists (exit 2 if < 99%%)")
    sp.add_argument("lists", nargs="*"); sp.set_defaults(f=cmd_coverage)
    sp = sub.add_parser("drift", help="weekly high-tier share per chamber vs its 8-week band; source format check (exit 2 on alert)")
    sp.add_argument("--week", help="ISO week like 2026-W20 (default: latest)"); sp.add_argument("--by", default="publication_date",
                    choices=["publication_date", "decision_date"]); sp.set_defaults(f=cmd_drift)
    sp = sub.add_parser("rubric-b", help="second Apertus judgement (5 criteria) for every gated ruling in the window"); window(sp)
    sp.add_argument("case_ids", nargs="*"); sp.set_defaults(f=cmd_rubric_b)
    sp = sub.add_parser("consistency", help="k extra runs at temperature 0.7 for borderline rulings; stores mean and sd"); window(sp)
    sp.add_argument("--k", type=int, default=5); sp.add_argument("case_ids", nargs="*"); sp.set_defaults(f=cmd_consistency)
    sp = sub.add_parser("rejudge", help="judge existing summaries (outputs/summary_eval.json) with the current rubric")
    sp.add_argument("--path", default=None); sp.set_defaults(f=cmd_rejudge)
    sp = sub.add_parser("serve", help="start the web app")
    sp.add_argument("--host", default="0.0.0.0"); sp.add_argument("--port", type=int, default=8000); sp.set_defaults(f=cmd_serve)

    a, extra = p.parse_known_args(argv)
    if a.cmd == "smoke":
        a.rest = extra
        return a.f(a)
    if extra:
        p.error(f"unrecognized arguments: {' '.join(extra)}")
    get_store()
    if a.cmd not in ("init", "smoke") and not get_store().all("examples"):
        examples.load_examples(); examples.load_positives()
    a.f(a)


if __name__ == "__main__":
    sys.exit(main())
