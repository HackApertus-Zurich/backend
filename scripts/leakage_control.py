"""Leakage-controlled relevance prompt: re-distil the topic list from ONE labelled quarter, score the OTHER.

The shipped prompt's topic list ("Relevant sind insbesondere ...") was distilled from all 60 Q4/2025 + Q1/2026 picks,
so cross-quarter numbers with it are optimistic. This script:
  1. asks Apertus 70B to write that topic list from the train quarter's Suva picks only (titles, legal fields and
     Suva's own summaries of those rulings); saved to src/prompts/variants/triage_system_from_<Q>.md
  2. scores every gated ruling of the test quarter with the variant prompt, on a COPY of the store
     (the live store and its prompt overrides stay untouched)
  3. writes outputs/leakage_<train>_to_<test>_scores.csv for scripts/eval_harness.py

    python scripts/leakage_control.py --train Q4 --test Q1
    python scripts/leakage_control.py --train Q1 --test Q4
"""
from __future__ import annotations

import argparse
import os
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

Q = {"Q4": ("2025-10-01", "2025-12-31", "2025 Q4"), "Q1": ("2026-01-01", "2026-03-31", "2026 Q1")}

DISTIL = """Du bist juristische Fachperson im Rechtsdienst der Suva. Unten stehen die Urteile des Bundesgerichts, die die Suva
in einem Quartal als relevant ausgewählt hat (Titel, Rechtsgebiet und, wo vorhanden, die Zusammenfassung der Suva).
Leite daraus ab, welche Themen für die Suva relevant sind. Schreibe eine Liste von 6 bis 9 Aufzählungspunkten auf Deutsch,
jeder beginnt mit "- " und nennt Rechtsgebiete, Rechtsfragen und Gesetzesartikel (z.B. UVG, ATSG, IVG), so allgemein,
dass sie auch neue Urteile erfassen. Erwähne keine einzelnen Aktenzeichen. Antworte NUR mit der Liste.

AUSGEWÄHLTE URTEILE:
{items}"""


def distil(train: str, store) -> str:
    from urteilsradar import llm

    a, b, label = Q[train]
    pos = [p["case_id"] for p in store.all("positives") if p["quarter"] == label]
    items = []
    for cid in sorted(pos):
        r = store.get("rulings", cid) or {}
        ex = store.get("examples", cid) or {}
        summ = (ex.get("text_de") or ex.get("text_fr") or "")[:600]
        items.append(f"* {r.get('subject') or ''} ({r.get('legal_field') or ''})" + (f": {summ}" if summ else ""))
    raw = llm.chat([{"role": "user", "content": DISTIL.format(items="\n".join(items))}], model="apertus-v1-5-70b",
                   temperature=0.0, max_tokens=900)
    bullets = "\n".join(l for l in raw.splitlines() if l.strip().startswith("- "))
    return bullets


def variant_prompt(bullets: str, base: str) -> str:
    head, rest = base.split("Relevant sind insbesondere", 1)
    tail = rest[rest.index("Weniger oder nicht relevant"):]
    return (head + "Relevant sind insbesondere (Muster aus den von der Suva ausgewählten Urteilen):\n" + bullets.strip()
            + "\n- Jedes Urteil, in dem die Suva Partei ist.\n\n" + tail)


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--train", choices=list(Q), required=True)
    p.add_argument("--test", choices=list(Q), required=True)
    a = p.parse_args(argv)
    from urteilsradar.config import settings
    from urteilsradar.store import Store

    live = settings.db_path
    work = live.parent / f"leakage_{a.train}_{a.test}.sqlite"
    if not work.exists():
        src = Store(live)
        src.conn.execute(f"VACUUM INTO '{work}'")
    st = Store(work)
    from urteilsradar import store as store_mod
    store_mod._store = st  # every module now reads and writes the copy
    vpath = ROOT / "src" / "prompts" / "variants" / f"triage_system_from_{a.train}.md"
    if not vpath.exists():
        base = (ROOT / "src" / "prompts" / "triage_system.md").read_text(encoding="utf-8")
        vpath.write_text(variant_prompt(distil(a.train, st), base), encoding="utf-8")
    st.kv_set("prompt:triage_system.md", vpath.read_text(encoding="utf-8"))
    from urteilsradar import evaluate, triage

    t0, t1, _ = Q[a.test]
    ids = [r["case_id"] for r in st.rulings_between(t0, t1, cols="case_id")]
    gated = [t["case_id"] for t in st.all("triage", "prefilter_pass=1", cols="case_id") if t["case_id"] in set(ids)]
    triage.run(case_ids=gated, store=st, log=lambda m: None)
    out = evaluate.scores_csv(t0, t1, ROOT / "outputs" / f"leakage_{a.train}_to_{a.test}_scores.csv", st)
    print(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
