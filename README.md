# Hack Apertus Zurich — Challenge Partner: Suva

## 🎯 The Challenge

### Identification of relevant Federal Court judgements and preparation of a legal summary

**Team: [placeholder]**

> **Our solution: Urteilsradar.** Crawls new Federal Supreme Court rulings, scores each for relevance to Suva with a reason and quotes, and writes German and French summaries in Suva's style, all on Apertus v1.5. Architecture, evaluation and limitations are in [technical_report.md](technical_report.md).

## ▶️ Run it (5 minutes)

Needs Docker with Compose v2.24+ (or Python 3.11+ and Node 22.12+, see below). The repository ships a snapshot of our real data: every ruling decided Q4 2025 to Q2 2026, their scores, summaries and the model-call cache, so the app shows real results right away. With a key in `.env`, the first start also runs a live check: it fetches the rulings the court published in the last 7 days, scores them with Apertus and summarises the relevant ones (they appear with a NEW badge, progress under Triage > Daily update). After that the daily update repeats this every morning. Without a key the snapshot is shown as is. `LIVE_CHECK_ON_START=0` skips the live check, `SEED_DB=0` starts from an empty database.

```bash
git clone <this repo> && cd <repo>
cp .env.example .env            # put your key in LLM_API_KEY (LLM_NAME, LLM_BASE_URL are prefilled)
docker compose up --build       # first build takes 2-4 minutes
```

- Web app: **http://localhost:3000** (Triage = Q2 2026 hit list, open a ruling for its score, reason and DE/FR summary)
- API: http://localhost:8000/docs
- Smoke test, under a minute, while it runs: `docker compose exec urteilsradar python -m urteilsradar smoke --web http://web:3000`
- Submitted results: `outputs/hits_2026-04-01_2026-06-30.txt` (hit list), `outputs/summaries_2026-04-01_2026-06-30/` (DE/FR summaries)

**Without Docker**

```bash
cp .env.example .env                                   # add LLM_API_KEY
python -m venv .venv && . .venv/bin/activate           # Windows: .venv\Scripts\activate
pip install -r requirements.txt                        # pinned versions
cd src && python -m urteilsradar smoke                 # < 1 min: database, API, hit list, cached re-score, model key
python -m urteilsradar serve --port 8000               # API (unpacks the data snapshot on first start)
# second terminal, from the repo root:
cd src/web && npm ci && npm run dev -- --host localhost --port 3000   # web app on http://localhost:3000 (proxies /api to :8000)
```

**Re-run the pipeline** (needs the key; inside Docker prefix with `docker compose exec urteilsradar`, otherwise run from `src/`):

```bash
python -m urteilsradar check                            # one short call to the model endpoint
python -m urteilsradar backtest                         # Q4 2025 + Q1 2026 against Suva's list (cached calls are free)
python -m urteilsradar run --skip-crawl                 # Q2 2026: triage, summaries, export to outputs/
python -m urteilsradar crawl --from 2026-04-01 --to 2026-06-30   # fetch rulings again (entscheidsuche.ch)
```

Troubleshooting: `HTTP 401` means the key is wrong, `HTTP 404`/model errors mean `LLM_NAME` is not served by `LLM_BASE_URL`; both stop at once instead of retrying. Timeouts, 429 and 5xx are retried with backoff (`LLM_TIMEOUT`, `LLM_RETRIES`). Port taken: change the left side of `ports:` in `docker-compose.yml`.

<br>
<br>

Template repository for [Hack Apertus](https://hackapertus.ch/) submissions.
Every project keeps the same layout, so organizers and judges find the same
things in the same place.

Submissions must use the v1.5 Apertus model family.
The submission must comply with the [HackApertus T&C](https://hackapertus.ch/terms-and-conditions) and the [model and challenge requirements](https://hackapertus.notion.site/zurich-challenges-model-requirements)


## 🔧 Resources & Tools

Check our resources & tools page for more information:
[Resources & Tools](https://hackapertus.notion.site/zurich-resources-tools)

| Models           | URL                                      |
|------------------|------------------------------------------|
| Apertus v1.5 8B  | [huggingface.co/swiss-ai/Apertus-v1.5-8B](https://huggingface.co/swiss-ai/Apertus-v1.5-8B)  |
| Apertus v1.5 70B | [huggingface.co/swiss-ai/Apertus-v1.5-70B](https://huggingface.co/swiss-ai/Apertus-v1.5-70B) |

## The structure

Keep the files and directories as shown below — don't rename or move them.

| Path | What it is |
| --- | --- |
| `README.md` | The challenge description and submission requirements |
| `technical_report.md` | The deeper write-up: architecture, evaluation, limitations |
| `challenge_description.md` | Complete Challenge description incl. deliverables 
| `LICENSE` | Apache-2.0 |
| `src/` | Your code |

## Environment

- Include instructions for running the project in your technical report.
- Use the following environment variables:
```
LLM_NAME — name and version of the model
LLM_BASE_URL — endpoint base URL
LLM_API_KEY — your API key
```

## 📦 Submission Requirements & Deliverables

The submission must:
1. follow the template repo and include all prerequisite files and definitions
2. run end-to-end when judges try to run it

### Git repo (URL)
- Create your repo from this template (**Use this template**).
- Keep the layout as it is: don't rename or move its files.
- Set the repo to PUBLIC (Settings --> Collaborators --> Manage Visibility)
- Submit the URL of YOUR Git repo (keep it to 'public').

### Technical Report (pdf)
- Update [technical_report.md](technical_report.md) in this repository with all the details for your submission.
- Upload a pdf of your technical report to the root of the repo, named as `TeamName_Report.pdf`.
- Format: pdf, max. 6 pages w/o references
- Submit the pdf of the technical report.

### Demo video (URL)
- Max. 2 min demo video of your prototype
- Add the link to the **Demo** field at the top of [technical_report.md](technical_report.md)
- Submit the URL of the video.

### Pitch deck (pdf)
- Max. 10 slides

## Getting started

1. Click **Use this template** to create your own repository.

## License

All Hack Apertus projects are open-sourced. Please check our Terms & Conditions for specific licensing details (6. What you build is open source): https://hackapertus.ch/terms-and-conditions

## Support

### FAQ
💡 https://hackapertus.ch/faq

### Contact

💬 In case you have questions, join the conversation on Discord. Alternatively, send an email to “hello@hackapertus.ch”.
