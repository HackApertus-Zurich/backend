# iudicatum · Backend

**Find the Federal Supreme Court rulings that matter to an accident insurer, and draft their summaries in German and French, with the open Swiss LLM Apertus.**

[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776AB.svg?logo=python&logoColor=white)](requirements.txt)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Model: Apertus v1.5](https://img.shields.io/badge/model-Apertus%20v1.5-D52B1E.svg)](https://huggingface.co/swiss-ai/Apertus-v1.5-70B)
[![Docker](https://img.shields.io/badge/docker-compose-2496ED.svg?logo=docker&logoColor=white)](docker-compose.yml)
[![Deploy](https://github.com/HackApertus-Zurich/backend/actions/workflows/deploy.yml/badge.svg)](https://github.com/HackApertus-Zurich/backend/actions/workflows/deploy.yml)
[![Sovereignty and tests](https://github.com/HackApertus-Zurich/backend/actions/workflows/sovereignty.yml/badge.svg)](https://github.com/HackApertus-Zurich/backend/actions/workflows/sovereignty.yml)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Demo video](https://drive.google.com/file/d/16yLDHxqZSHJIFaGXoRG-MGKC5uDowKVb/view?usp=sharing) · [Live demo](https://iudicatum.whiteisland-2c7c3ee1.switzerlandnorth.azurecontainerapps.io) · [Frontend](https://github.com/HackApertus-Zurich/frontend) · [Technical report](technical_report.md) · [Model card](docs/MODEL_CARD.md) · [Contributing](CONTRIBUTING.md)

**Team [placeholder]:** Tomas Strnadel, Daria Horica, Reazul Islam, Sophia Khavtasi, Victor Bonilla

![Triage: the Q2 2026 hit list, sorted by relevance score](docs/screenshots/triage.jpg)

iudicatum is an open-source pipeline and API that reads every ruling the Swiss Federal Supreme Court decides in a quarter, scores each one for relevance to accident insurance, explains the score with verbatim quotes, and writes German and French summaries in a house style learned from examples. Lawyers review everything in the web app from the [frontend repo](https://github.com/HackApertus-Zurich/frontend). It runs entirely on [Apertus](https://huggingface.co/swiss-ai/Apertus-v1.5-70B), the open Swiss LLM, and can run on-premise or air-gapped.

It started as the Suva challenge at [Hack Apertus](https://hackapertus.ch/) Zurich 2026 (internal name *Urteilsradar*, which is still the Python package name).

## Quick start

```bash
git clone https://github.com/HackApertus-Zurich/backend.git && cd backend
cp .env.example .env            # optional: add LLM_API_KEY for live model calls
docker compose up --build       # web app on http://localhost:3000, API on http://localhost:8000/docs
```

The repository ships a snapshot of real data (every ruling decided Q4 2025 to Q2 2026 with scores and summaries), so you see results immediately, even without a key. More options in [Run it locally](#run-it-locally).

---

## Contents

- [The problem](#the-problem)
- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Results](#results)
- [How it works](#how-it-works)
- [Models used](#models-used)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Configuration](#configuration)
- [Command line](#command-line)
- [API](#api)
- [Deployment and CI/CD](#deployment-and-cicd)
- [Project structure](#project-structure)
- [Limitations](#limitations)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [Citation](#citation)
- [Hack Apertus submission](#hack-apertus-submission)
- [License](#license)

---

## The problem

Every quarter the Swiss Federal Supreme Court publishes about 2,000 rulings. Lawyers at Suva, Switzerland's largest accident insurer, read through them to find the few dozen that matter for accident insurance, then write a short summary of each in German and in French. That first pass is slow and repetitive, and a missed ruling costs far more than one extra ruling read.

## What it does

| | |
| --- | --- |
| **Crawl** | Fetches every ruling decided in the quarter from entscheidsuche.ch (the open-data mirror of bger.ch, with bger.ch as fallback). For Q2 2026 that is **2,096 rulings**, decided 1 April to 30 June 2026. |
| **Gate** | A recall-first rules gate decides what the model reads. Every 8C (accident insurance) ruling and **every disability-insurance ruling** goes through, plus anything with Suva as a party, a UVG/UVV article or the accident-insurance legal field. |
| **Score** | Apertus 70B rates each ruling against a rubric distilled from Suva's own picks. The final score blends the model with transparent rules and similarity to Suva's summaries. A cutoff of **64** gives a hit list of about **80 to 84 rulings** (82 by decision date, 84 by publication date). |
| **Explain** | Every score comes with a German and French reason and verbatim quotes with consideration numbers. A quote that is not literally in the ruling is dropped. The ruling page shows the key legal issues and key facts first, then the reason, the quotes and every step of the score (pre-filter, rule points and keywords found, Apertus ratings, similarity, cutoffs, confidence), each with a *How is this calculated?* walk-through and hover hints, in English, German and French. |
| **Summarise** | Apertus writes the German and the French summary separately from the ruling (not translated), with Suva's style guide, a DE/FR legal glossary and the three most similar human summaries as examples. |
| **Verify** | Every cited consideration, article and date must exist in the ruling and the stated outcome must match the dispositive. Failures get one automatic correction round, then a flag in the UI. |
| **Review** | Lawyers correct relevance, edit and approve summaries, and a second lawyer can confirm (four eyes). Corrections feed back into prompts and style examples. |
| **Daily update** | Every morning at 06:30 (Zurich) the server fetches newly published rulings, scores them, summarises the relevant ones and marks them NEW. |

## Screenshots

All screenshots show the real Q2 2026 data snapshot that ships in `data/seed/`.

| Ruling with score, reason and DE/FR summary | Evaluation against Suva's own list |
| --- | --- |
| ![Summary view](docs/screenshots/summary.jpg) | ![Evaluation](docs/screenshots/evaluation.jpg) |
| **Adjustable weights and cutoffs, with a live backtest** | **On the go: swipe through ranked rulings** |
| ![Relevance settings](docs/screenshots/relevance-settings.jpg) | ![On the go](docs/screenshots/go.jpg) |

## Results

### Q2 2026

| | |
| --- | --- |
| Rulings decided 1 April to 30 June 2026 | 2,096 |
| Highly relevant (the hit list, cutoff 64) | 82 (84 if Q2 is read as *published* in Q2) |
| Moderately relevant (45 to 64) | 42 |
| Rulings with DE + FR summaries | 43, all citations checked against the ruling |

The hit list is in [`outputs/hits_2026-04-01_2026-06-30.txt`](outputs/hits_2026-04-01_2026-06-30.txt) and, in the layout of Suva's Excel list (with date, link, score, tier and reason; moderate tier on a second sheet), in [`outputs/Q2_2026_Urteile.xlsx`](outputs/Q2_2026_Urteile.xlsx), the summaries in [`outputs/summaries_2026-04-01_2026-06-30/`](outputs/summaries_2026-04-01_2026-06-30/) in Suva's export layout.

### Relevance: the honest numbers

The rubric, weights and cutoff were chosen while looking at Suva's 60 labelled rulings from Q4 2025 and Q1 2026, so in-sample numbers are optimistic. We therefore lead with numbers on data that no tuning step looked at.

| Setting | Metric | Value |
| --- | --- | --- |
| Cross-quarter (fit on one of Q4 2025 / Q1 2026, test on the other) | F2 | **0.63** [0.53–0.71] |
| Q3 2025 holdout (never used for tuning, 23 Suva rulings) | Recall, high tier (cutoff 64) | **0.70** [0.49–0.84] (16 of 23) |
| Q3 2025 holdout | Recall, high + moderate tier (cutoff 45) | **0.91** (21 of 23) |
| Rules gate | Recall (rulings it lets through to the model) | 1.00 (58/58 in-sample, 23/23 on Q3) |

F2 weighs recall twice as much as precision, because a missed ruling costs more than an extra one to read. Precision is only a lower bound: the labels are Suva's list, and rulings Suva did not list count as false positives even when they are relevant. Intervals, the ablation (Apertus only, rules only, the blend) and the error analysis are in [technical_report.md](technical_report.md#6-evaluation) and [docs/MODEL_CARD.md](docs/MODEL_CARD.md).

### Summaries

Leave-one-out on 8 rulings that Suva summarised: we write DE and FR summaries without Suva's own summary of that ruling among the examples, then compare.

| Language | Facts | Holding | Citations | Style | Suva's references we also cite | Citations that exist in the ruling |
| --- | --- | --- | --- | --- | --- | --- |
| DE | 4.0 | 4.5 | 4.6 | **3.5** | 57% | 100% |
| FR | 4.4 | 4.5 | 4.1 | **3.5** | 70% | 100% |

Scores are out of 5. **Caveats:** the judge is Apertus 70B itself, grading against Suva's reference summary, so it is the same model family judging its own output. Eight rulings per language is a small sample. An earlier rubric left "citations" undefined and gave near-random scores, which is why citations are also measured deterministically (the last two columns). Our summaries are still longer than Suva's (about 1.4× in German, 1.7× in French).

## How it works

```
entscheidsuche.ch / bger.ch
   │
   ▼
Crawl ─► Rules gate ─► Score (Apertus 70B + rules + similarity) ─► Summarise DE + FR (Apertus 70B) ─► Verify
   │          │                     │                                        │                           │
   └──────────┴─────────────────────┴───────────────► SQLite ◄───────────────┴───────────────────────────┘
                                                         ▲
                                   FastAPI  ◄──  iudicatum web app (review, edits, approvals)
```

**Score** = 0.65 × Apertus + 0.25 × rules + 0.10 × similarity

| Part | What it measures |
| --- | --- |
| Apertus (0–100) | Mean of three sub-scores the model returns: overall relevance, fit with Suva practice, guidance value for future cases. Temperature 0, cached. |
| Rules (0–100) | Transparent signals: Suva as a party, accident-insurance field, chamber 8C, UVG articles, weighted terms such as *Integritätsentschädigung*, minus points for purely procedural rulings. |
| Similarity (0–100) | BM25 similarity to Suva's 55 human-written summaries. |

**Tiers:** high ≥ 64 (the hit list), moderate ≥ 45, otherwise low. A ruling is flagged as an *edge case* when it sits near a cutoff or when model and rules disagree strongly, so lawyers read the uncertain ones first. Weights and cutoffs can be changed in the app, which recomputes recall, precision and F2 on Suva's list before anything is saved.

| Stage | Module (`src/urteilsradar/`) |
| --- | --- |
| Crawl | `crawler.py`, `entscheidsuche.py` |
| Rules gate and features | `prefilter.py` |
| Scoring | `triage.py`, `retrieval.py` |
| Summaries | `summarise.py`, prompts in `src/prompts/` |
| Verification | `verify.py` |
| Daily update | `daily.py` |
| Feedback loop | `feedback.py` |
| API | `api.py` |
| Evaluation | `evaluate.py`, `honest_eval.py`, `scripts/eval_harness.py` |

## Models used

| Model | Where | Used for |
| --- | --- | --- |
| [Apertus v1.5 70B](https://huggingface.co/swiss-ai/Apertus-v1.5-70B) (`apertus-v1-5-70b`) | Runtime | Relevance scoring, DE and FR summaries, verification fixes, and the summary judge in the evaluation. All reported numbers use 70B. |
| [Apertus v1.5 8B](https://huggingface.co/swiss-ai/Apertus-v1.5-8B) (`apertus-v1-5-8b`) | Runtime, deployed daily update | Cheaper triage of newly published rulings via `LLM_TRIAGE_NAME`. Not evaluated; all reported numbers and the Q2 results use 70B. |
| BM25 (`rank-bm25`) | Runtime | Similarity to Suva's summaries and picking few-shot examples. A ranking function, not a neural model. |
| Claude Code (Anthropic) | Development only | Coding assistant used to write code and docs. Not part of the product, never called at runtime. |

At runtime only Apertus is called, through any OpenAI-compatible endpoint (during the hackathon: CSCS via the Keera gateway). `llm.py` only allows the `LLM_BASE_URL` host, and the `sovereignty` workflow fails the build if app code references a closed model API.

## Tech stack

| Layer | Technology |
| --- | --- |
| Language | Python 3.12 (tested 3.11–3.13) |
| API | FastAPI, Uvicorn, Pydantic |
| Crawling | httpx, requests, BeautifulSoup, lxml |
| Retrieval | rank-bm25 |
| Storage | SQLite (snapshot in `data/seed/`, response cache keyed by model and prompt) |
| Exports | openpyxl, HTML in Suva's export layout |
| Web app | TanStack Start (React), see the [frontend repo](https://github.com/HackApertus-Zurich/frontend); a copy for `docker compose` lives in `src/web/` |
| Hosting | Docker, Azure Container Apps (Switzerland North), Azure Container Registry |
| CI/CD | GitHub Actions with Azure OIDC login (no stored passwords) |

## Run it locally

Needs Docker with Compose v2.24+. The repository ships a snapshot of the real data (every ruling decided Q4 2025 to Q2 2026, their scores, summaries and the model-call cache), so the app shows real results without a key.

```bash
git clone https://github.com/HackApertus-Zurich/backend.git && cd backend
cp .env.example .env            # add LLM_API_KEY (LLM_NAME and LLM_BASE_URL are prefilled)
docker compose up --build       # first build takes 2 to 4 minutes
```

- Web app: **http://localhost:3000**
- API and interactive docs: http://localhost:8000/docs
- Smoke test (under a minute): `docker compose exec urteilsradar python -m urteilsradar smoke --web http://web:3000`

With a key, the first start also fetches the rulings published in the last 7 days, scores them and summarises the relevant ones (`LIVE_CHECK_ON_START=0` turns this off). Without a key, the snapshot is shown as is.

<details>
<summary><b>Without Docker</b></summary>

```bash
cp .env.example .env                                   # add LLM_API_KEY
python -m venv .venv && . .venv/bin/activate           # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cd src && python -m urteilsradar smoke                 # database, API, hit list, cached re-score, model key
python -m urteilsradar serve --port 8000               # unpacks the data snapshot on first start
# second terminal, from the repo root
cd src/web && npm ci && npm run dev -- --host localhost --port 3000
```

</details>

**Troubleshooting.** `HTTP 401` means the key is wrong. `HTTP 404` or a model error means `LLM_NAME` is not served by `LLM_BASE_URL`. Both stop at once. Timeouts, 429 and 5xx are retried with backoff. If a port is taken, change the left side of `ports:` in `docker-compose.yml`.

## Configuration

Copy `.env.example` to `.env`. Only the first three are required.

| Variable | Default | Meaning |
| --- | --- | --- |
| `LLM_NAME` | `apertus-v1-5-70b` | Model id on the endpoint |
| `LLM_BASE_URL` | `https://gateway.keera.ch/api/v1` | Any OpenAI-compatible endpoint serving Apertus v1.5 (Keera/CSCS, local vLLM, ...) |
| `LLM_API_KEY` | | Your key |
| `LLM_TRIAGE_NAME` | same as `LLM_NAME` | Smaller model for bulk triage, e.g. `apertus-v1-5-8b` |
| `LLM_MOCK` | `0` | Offline stand-in, for development only |
| `SEED_DB` | `1` | `0` starts with an empty database instead of the snapshot |
| `LIVE_CHECK_ON_START` | `1` | With a key: fetch and score rulings from the last `LIVE_CHECK_DAYS` days on first start |
| `CRAWL_SOURCE` | `entscheidsuche` | `entscheidsuche` or `bger` |
| `DAILY_UPDATE`, `DAILY_UPDATE_AT` | `1`, `06:30` | Daily check for new rulings (Zurich time); also editable in the app |
| `WINDOW_BY` | `decision_date` | Quarter by decision date (as Suva's list) or `publication_date` |
| `TRIAGE_WORKERS`, `SUMMARY_WORKERS` | `8`, `6` | Parallel model calls |

The full list with comments is in [`.env.example`](.env.example).

## Command line

Inside Docker, prefix with `docker compose exec urteilsradar`; otherwise run from `src/`.

```bash
python -m urteilsradar check                            # one short call to the model endpoint
python -m urteilsradar crawl --from 2026-04-01 --to 2026-06-30
python -m urteilsradar run --skip-crawl                 # Q2 2026: score, summarise, export to outputs/
python -m urteilsradar backtest                         # Q4 2025 + Q1 2026 against Suva's list
python -m urteilsradar.honest_eval report               # in-sample, cross-quarter and held-out numbers
python -m urteilsradar eval-summaries --n 8             # summary evaluation
python -m urteilsradar daily                            # the daily update, e.g. from cron
python -m urteilsradar import <folder>                  # load rulings from a folder (air-gapped setups)
cd .. && python -m pytest tests -q                      # gate, audit, drift, sovereignty and label tests
```

## API

FastAPI serves a JSON API on port 8000, with interactive docs at `/docs`. The web app reaches it through its own server, which forwards `/api/*`.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/status` | Model, counts of rulings, scores and summaries, running jobs |
| `GET /api/kpi?start=…&end=…` | Tier counts, coverage and review KPIs for a period |
| `GET /api/queue` | Review queue: high tier, most uncertain, and a random sample of the low tier |

The rest of the endpoints (rulings, summaries, edits, approvals, settings, daily update, backtest) are listed at `/docs`.

## Deployment and CI/CD

Production runs on **Azure Container Apps in Switzerland North**. The API image is built in Azure Container Registry; the web app is a separate container app (`iudicatum`) from the frontend repo that forwards `/api/*` here. Details are in [docs/DEPLOY_AZURE.md](docs/DEPLOY_AZURE.md).

| Workflow | Trigger | What it does |
| --- | --- | --- |
| [`deploy.yml`](.github/workflows/deploy.yml) | Push to `main` | Compiles and imports the app and loads Suva's examples with a mock model, builds the image in ACR (tagged with the commit SHA) and rolls it out. When a new data snapshot is pushed in `data/seed/`, the container backs up the database and **reseeds it automatically** (`SEED_AUTO_REPLACE`). It then waits for the new revision and **checks that it serves the Q2 list**: Q2 rulings present, scored, and Suva-listed rulings found. |
| [`sovereignty.yml`](.github/workflows/sovereignty.yml) | Every push and PR | Fails if app code references a closed model API, runs the tests, a red-team check on committed scores, and an eval gate that fails if held-out Q3 recall or cross-quarter F2 drops below the baseline. |
| [`azure-diagnose.yml`](.github/workflows/azure-diagnose.yml) | Manual | Read-only: revisions, replicas and recent logs of the container app. |

> **`main` deploys to production on every push.** Work on a branch and open a pull request.

The same containers run unchanged on-premise or air-gapped: point `LLM_BASE_URL` at your own Apertus server (e.g. vLLM) and load rulings with `python -m urteilsradar import <folder>`. There is no telemetry and there are no external fonts or CDNs.

## Project structure

```
.
├── src/
│   ├── urteilsradar/        # pipeline and API (Python package)
│   ├── crawler/             # bger.ch and entscheidsuche.ch crawlers
│   ├── prompts/             # triage rubric, DE/FR style guides, DE/FR glossary
│   └── web/                 # copy of the web app for docker compose
├── data/seed/               # data snapshot, unpacked on first start
├── judgements/              # Suva's material: example summaries and the Q4 2025 / Q1 2026 list
├── outputs/                 # hit lists, scores, summaries, evaluation results
├── scripts/                 # evaluation harness, cutoff choice, held-out run, report PDF
├── tests/                   # pytest suite
├── docs/                    # model card, datasheet, deployment, setup, screenshots
├── technical_report.md      # architecture, method, evaluation, limitations
├── challenge_description.md # the Suva challenge
├── Dockerfile, docker-compose.yml
└── LICENSE
```

## Limitations

- Relevance is tuned on 60 positives, so in-sample numbers are optimistic. That is why the held-out numbers come first.
- Disability-insurance rulings without accident vocabulary are the main blind spot, together with purely procedural rulings that still settle an insurer-wide question.
- Summaries are drafts for a lawyer to approve, not legal advice. The verifier checks citations, dates and outcome, not every legal nuance.
- Italian rulings are summarised in German and French without translating the source first.
- Suva's list files rulings by decision date, while the challenge text says "published". Both hit lists are produced.

## Contributing

Contributions are welcome: bug reports, better prompts, new evaluation data, support for more courts or languages. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. In short:

1. Open an issue to discuss larger changes.
2. Work on a branch and open a pull request into `main`. Never push to `main` directly: it deploys to production.
3. Run `python -m pytest tests -q` before you push. CI also runs the sovereignty check, which rejects closed model APIs in app code, and an eval gate on held-out recall.

Everyone taking part is expected to follow the [Contributor Covenant Code of Conduct](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). Please report security issues privately through [GitHub security advisories](https://github.com/HackApertus-Zurich/backend/security/advisories/new), not in public issues.

## Acknowledgements

- [Suva](https://www.suva.ch/) for the challenge, the example summaries, the style guidance and the labelled list of relevant rulings.
- [Hack Apertus](https://hackapertus.ch/) for organising the hackathon.
- The [Swiss AI Initiative](https://www.swiss-ai.org/) (EPFL, ETH Zurich, CSCS) for [Apertus](https://huggingface.co/swiss-ai/Apertus-v1.5-70B), and CSCS with the Keera gateway for inference during the event.
- [entscheidsuche.ch](https://entscheidsuche.ch/) for open data of Swiss court decisions, and the [Swiss Federal Supreme Court](https://www.bger.ch/) for publishing its case law.
- [OpenCaseLaw](https://huggingface.co/datasets/voilaj/swiss-caselaw) (CC0) for the Q3 2025 holdout texts.

## Citation

If you use iudicatum in research, please cite it:

```bibtex
@software{iudicatum_2026,
  title  = {iudicatum: relevance triage and bilingual summaries of Swiss Federal Supreme Court rulings with Apertus},
  author = {{iudicatum contributors}},
  year   = {2026},
  url    = {https://github.com/HackApertus-Zurich/backend},
  note   = {Hack Apertus Zurich 2026, Suva challenge}
}
```

## Hack Apertus submission

Built at [Hack Apertus](https://hackapertus.ch/) Zurich on the Apertus v1.5 model family, following the [HackApertus T&C](https://hackapertus.ch/terms-and-conditions) and the [model and challenge requirements](https://hackapertus.notion.site/zurich-challenges-model-requirements). The template layout is kept: `README.md`, `technical_report.md`, [`challenge_description.md`](challenge_description.md), `LICENSE` and `src/`, with the required variables `LLM_NAME`, `LLM_BASE_URL` and `LLM_API_KEY`.

## License

The code is released under the [Apache License 2.0](LICENSE). Federal Supreme Court rulings are public decisions, anonymised by the court. Example summaries in `judgements/` were provided by Suva for the challenge.
