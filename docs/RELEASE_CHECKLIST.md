# Release checklist

A release (new prompt, gate, weights, cutoff or model) ships only when every box is ticked.

- [ ] `pytest tests/` green (gate recall on all Suva positives, sovereignty check, audit, labels, drift)
- [ ] Changelog entry in `docs/prompt_changelog.json` with version, change, finding and metrics
- [ ] `python -m urteilsradar backtest --skip-triage --csv outputs/backtest_<version>_scores.csv`
- [ ] `python scripts/eval_harness.py outputs/backtest_<version>_scores.csv --name <version> --cutoff <high>`: no drop in Q3 recall or held-out F2 beyond its CI
- [ ] `python scripts/choose_cutoff.py ...` if the scores changed
- [ ] `python -m urteilsradar coverage` (≥ 99% per month) and `python -m urteilsradar drift` (no alert, or explained)
- [ ] `python scripts/model_card.py --release <version> --eval <version>` regenerates **docs/MODEL_CARD.md** and **docs/DATASHEET.md**; both committed
- [ ] Runtime models are Apertus / open-weights only (CI `sovereignty` workflow green)
