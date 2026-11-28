"""Smoke test for judges: checks the whole app in under a minute, without changing your data.

    cd src && python -m urteilsradar.smoke            # offline checks (+ model check if LLM_* is set)
    python -m urteilsradar.smoke --web http://localhost:3000   # also check the running web app
    python -m urteilsradar.smoke --offline            # never call the model endpoint

It copies the database (data/urteilsradar.sqlite, or the bundled data snapshot) to a temporary
folder, then checks: database contents, the API (status, Q2 hit list, ruling detail, summary
export), that a stored score is reproduced from the model-call cache, the configured model
endpoint (one short call) and, if asked, the web app and its /api proxy. Exit code 0 = all passed.
"""
from __future__ import annotations

import argparse
import gzip
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS: list[tuple[str, str, str]] = []


def report(status: str, name: str, detail: str = "") -> None:
    RESULTS.append((status, name, detail))
    print(f"[{status}] {name}" + (f": {detail}" if detail else ""), flush=True)


def check(name: str, fn) -> object:
    t = time.time()
    try:
        out = fn()
        report("PASS", name, (str(out) if out not in (None, True) else "") + f" ({time.time() - t:.1f}s)")
        return out
    except Exception as e:  # noqa: BLE001
        report("FAIL", name, f"{type(e).__name__}: {e}")
        return None


def prepare_db(tmp: Path) -> Path:
    data_dir = Path(os.environ.get("DATA_DIR", ROOT / "data"))
    live = data_dir / "urteilsradar.sqlite"
    seed = ROOT / "data" / "seed" / "urteilsradar.sqlite.gz"
    target = tmp / "urteilsradar.sqlite"
    if live.exists():
        shutil.copy(live, target)
        for ext in ("-wal", "-shm"):
            if Path(str(live) + ext).exists():
                shutil.copy(Path(str(live) + ext), Path(str(target) + ext))
        return live
    if seed.exists():
        with gzip.open(seed, "rb") as s, open(target, "wb") as d:
            shutil.copyfileobj(s, d, 1 << 20)
        return seed
    raise FileNotFoundError(f"no database at {live} and no data snapshot at {seed}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--web", help="URL of the running web app, e.g. http://localhost:3000")
    ap.add_argument("--offline", action="store_true", help="skip the live model check")
    a = ap.parse_args()
    t0 = time.time()

    try:
        from dotenv import load_dotenv

        load_dotenv(ROOT / ".env")
    except ImportError:
        pass
    want_live = not a.offline and os.environ.get("LLM_BASE_URL") and os.environ.get("LLM_API_KEY")
    llm_env = {k: os.environ.get(k, "") for k in ("LLM_NAME", "LLM_BASE_URL", "LLM_API_KEY")}

    tmp = Path(tempfile.mkdtemp(prefix="urteilsradar-smoke-"))
    src = check("database copied to a temporary folder", lambda: prepare_db(tmp))
    if src is None:
        return summary(t0)
    # everything below works on the copy, and offline (the cache answers known model calls)
    os.environ.update({"DATA_DIR": str(tmp), "SEED_DB": "0", "LLM_MOCK": "1", "DAILY_UPDATE": "0"})

    import warnings

    warnings.filterwarnings("ignore")
    from fastapi.testclient import TestClient

    from . import api, triage
    from .store import get_store

    s = get_store()

    def db():
        n = {t: s.conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("rulings", "triage", "summaries", "examples", "positives")}
        assert n["rulings"] > 0 and n["triage"] > 0, f"empty database {n}"
        assert n["examples"] > 0 and n["positives"] > 0, f"Suva examples missing {n}"
        return ", ".join(f"{k} {v}" for k, v in n.items())

    check("database has rulings, scores, summaries and Suva examples", db)

    c = TestClient(api.app)

    def get(path, ctype=None):
        r = c.get(path)
        assert r.status_code == 200, f"{path} -> HTTP {r.status_code} {r.text[:200]}"
        return r

    check("API /api/status", lambda: f"{get('/api/status').json()['rulings']} rulings")

    hits: list[str] = []

    def hit_list():
        hits.extend(h for h in get("/api/hits?start=2026-04-01&end=2026-06-30").text.split(", ") if h)
        assert hits, "empty hit list"
        return f"{len(hits)} rulings: {', '.join(hits[:3])}, ..."

    check("API Q2 2026 hit list", hit_list)

    def same_as_file():
        f = ROOT / "outputs" / "hits_2026-04-01_2026-06-30.txt"
        if not f.exists():
            return "no outputs file to compare"
        saved = [h.strip() for h in f.read_text().split(",") if h.strip()]
        assert saved == hits, f"API gives {len(hits)} hits, outputs file has {len(saved)}"
        return f"{len(hits)} hits, identical to outputs/{f.name}"

    if hits:
        check("hit list matches the submitted outputs file", same_as_file)
        cid = hits[0]
        def detail():
            d = get(f"/api/rulings/{cid}").json()
            assert d["ruling"]["case_id"] == cid and d["ruling"].get("text"), "ruling text missing"
            return f"{cid}, tier {d['triage']['tier']}, {len(d['ruling']['text'])} characters of text"

        check(f"API ruling detail with score and reason", detail)
        with_summary = [r["case_id"] for r in s.all("summaries", "summary_de IS NOT NULL AND summary_de != ''", cols="case_id")]
        if with_summary:
            sc = with_summary[0]

            def export_html():
                html = get(f"/api/export/summary/{sc}").text
                assert sc.split("/")[0] in html, "case number not in export"
                return f"{sc}, {len(html)} bytes"

            check("API DE/FR summary export (Suva HTML layout)", export_html)

        def reproduce():
            stored = s.get("triage", cid)
            ruling = s.get("rulings", cid)
            again = triage.score_ruling(ruling, s, use_llm=True)  # model answer comes from the cache
            if again["tier"] != stored["tier"]:
                raise AssertionError(f"stored {stored['tier']} {stored['score']}, now {again['tier']} {again['score']}")
            return f"{cid}: {again['tier']} {again['score']} (stored {stored['score']})"

        check("re-score a hit offline from the model-call cache", reproduce)

    if want_live:
        os.environ["LLM_MOCK"] = "0"
        from . import llm
        from .config import settings

        settings.llm_mock = False
        for k, v in llm_env.items():
            setattr(settings, k.lower(), v)

        def live():
            h = llm.health()
            assert h.get("ok"), h.get("error")
            return f"{h['model']} answered {h.get('reply')!r}"

        check(f"model endpoint {llm_env['LLM_BASE_URL']} ({llm_env['LLM_NAME']})", live)
    else:
        report("SKIP", "model endpoint", "set LLM_BASE_URL and LLM_API_KEY in .env to test it" if not a.offline else "--offline")

    if a.web:
        import httpx

        base = a.web.rstrip("/")

        def web_page():
            r = httpx.get(base + "/list", timeout=20, follow_redirects=True)
            assert r.status_code == 200, f"HTTP {r.status_code}"
            return f"{base}/list HTTP 200"

        def web_proxy():
            r = httpx.get(base + "/api/status", timeout=20)
            assert r.status_code == 200, f"HTTP {r.status_code}: is URTEILSRADAR_API_URL set for the web app?"
            return f"{r.json()['rulings']} rulings via the web app"

        check("web app page", web_page)
        check("web app forwards /api to the backend", web_proxy)

    shutil.rmtree(tmp, ignore_errors=True)
    return summary(t0)


def summary(t0: float) -> int:
    failed = [r for r in RESULTS if r[0] == "FAIL"]
    passed = sum(1 for r in RESULTS if r[0] == "PASS")
    print(f"\n{'OK' if not failed else 'FAILED'}: {passed} passed, {len(failed)} failed, "
          f"{sum(1 for r in RESULTS if r[0] == 'SKIP')} skipped in {time.time() - t0:.0f}s")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
