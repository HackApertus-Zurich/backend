# Contributing to iudicatum (backend)

Thanks for helping. This repository holds the pipeline and API. The web app lives in [HackApertus-Zurich/frontend](https://github.com/HackApertus-Zurich/frontend).

## Ground rules

- Follow the [Contributor Covenant Code of Conduct](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).
- **Never push to `main`.** Every push to `main` deploys to production. Work on a branch and open a pull request.
- Only Apertus and open-weights models may run at runtime. The `sovereignty` workflow fails if app code references a closed model API.
- Never commit secrets. Keep keys in `.env`, which is gitignored. `.env.example` lists every variable.
- Report security issues privately through [GitHub security advisories](https://github.com/HackApertus-Zurich/backend/security/advisories/new).

## Set up

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt pytest
cp .env.example .env              # LLM_MOCK=1 works without a key
cd src && python -m urteilsradar smoke
```

Or run everything with `docker compose up --build`.

## Before you open a pull request

```bash
python -m pytest tests -q                                   # unit tests
python scripts/ci_eval_gate.py --scores outputs/backtest_v4_scores.csv --q3 outputs/q3_holdout_scores.csv
```

- If you change a prompt, the rubric, the weights or the cutoff, add an entry to `docs/prompt_changelog.json` with the reason and the measured effect, and report held-out numbers, not only in-sample ones.
- Keep pull requests focused. Describe what changed and how you checked it.
- Data snapshots go in `data/seed/`. Pushing a new snapshot to `main` reseeds the production database, so say so in the PR.

## Good first contributions

- Better recall on disability-insurance rulings without accident vocabulary (the main blind spot, see the technical report).
- Italian rulings: summarise from the Italian source.
- More labelled quarters for evaluation.
