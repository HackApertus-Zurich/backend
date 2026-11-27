# Technical report — Urteilsradar, [placeholder]

A deeper write-up than the README: what you built, how it works, and what the
numbers say.

- **Challenge partner:** Suva
- **Challenge:** Identification of relevant Federal Court judgements and preparation of a legal summary
- **Event:** On-site Zurich
- **Team:** [placeholder] — `member`, `member`, `member`
- **Demo:** `link to video`

## 1. Summary

Suva's lawyers read every new Federal Supreme Court ruling to find the few that matter for accident insurance, then write a summary in German and French. Urteilsradar does that first pass. It crawls the rulings decided in a quarter (Suva files rulings by decision date; Q2 2026 = decided 1 April to 30 June 2026), scores every one for relevance to Suva with a reason and quotes from the ruling, sorts them into three tiers, and writes German and French summaries in Suva's house style. Each language is written separately from the ruling, not translated. Lawyers review everything in a web app, where they correct relevance, edit and approve summaries, and every correction is fed back into the system. Everything runs on Apertus v1.5 through an OpenAI-compatible endpoint, with a local SQLite store and no other external service.

**Headline results** (backtest on Suva's own list for Q4 2025 + Q1 2026, 60 rulings): high tier recall 0.86, F2 0.69 (high + moderate recall 0.98; all 58 kept by the pre-filter); summaries: judge scores 4.0 to 4.6 of 5 for facts, holding and citations in both languages, 3.5 for style (section 6).

## 2. Architecture

```
entscheidsuche.ch / bger.ch
   │
   ▼
Crawler ─► Pre-filter ─► Triage (Apertus) ─► Summarise DE + FR (Apertus) ─► Verify
   │           │               │                        │                     │
   └───────────┴───────────────┴────────► SQLite ◄──────┴─────────────────────┘
                                             ▲
                     FastAPI + React UI (edits, approvals, relevance overrides)
```

| Stage | Module (`src/urteilsradar/`) | What it does |
| --- | --- | --- |
| Crawl | `crawler.py` | Reads the daily publication lists, stores case number, decision and publication date, legal field, subject, URL and full text. Caches raw HTML; can import folders of rulings. |
| Pre-filter | `prefilter.py` | Recall-first rules: every `8C_` ruling, plus other chambers with accident-insurance signals (Suva as party, UVG/LAA articles, legal field, weighted keywords). Also computes transparent features. |
| Triage | `triage.py` | Apertus judges each candidate against a rubric distilled from Suva's 60 relevant rulings and returns score, tier, topics, a DE and FR reason, and verbatim quotes with consideration numbers. Quotes not found in the ruling are dropped. Final score = 0.65 × model + 0.25 × features + 0.10 × similarity to Suva's examples. |
| Summarise | `summarise.py` | Per language: Suva style guide + DE/FR legal glossary + the 3 most similar human summaries (BM25) as examples. Length follows the tier. Rulings longer than the context budget are condensed into key holdings first. |
| Verify | `verify.py` | Every cited consideration and article must exist in the ruling; the stated outcome must match the dispositive. One automatic correction round on failure; remaining issues are flagged in the UI. |
| Daily update | `daily.py` | Every day at 06:30 (Zurich) the server fetches rulings *published* since the last successful run (by publication date, since the court publishes weeks after the decision; a missed day is caught up), skips anything already stored, scores them, summarises the highly relevant ones and marks them NEW for a week. Time, look-back (since last run or N days), summarised tiers and NEW period are set in the app and logged in the history. Also `python -m urteilsradar daily` for cron, or the "Check now" button. |
| Learn | `feedback.py` | Approved summaries become new style examples; relevance overrides with a note become hints in the triage prompt; thresholds, keywords, style notes and prompts are editable in the UI. |
| Serve | `api.py`, `src/frontend/` | FastAPI JSON API and a React UI (English interface, neumorphic design; summaries and rulings stay in German and French). |
| Evaluate | `evaluate.py` | Backtest (recall, precision, F2, recall@30, best cutoff) and leave-one-out summary evaluation (ROUGE-L, length ratio, citation accuracy, LLM-as-judge rubric). |

### Target architecture (mandatory)

**a) On-premise and b) air-gapped.** All components are open source and run in one container (`docker compose up`): Python API, static UI, SQLite file. The only runtime dependencies are the model endpoint and the source of rulings.

- **Model:** any OpenAI-compatible server hosting Apertus v1.5 (e.g. vLLM on Suva's own GPUs). Set `LLM_BASE_URL` to it; nothing else changes.
- **Rulings:** in an air-gapped setup a transfer host fetches the published rulings and the folder is loaded with `python -m urteilsradar import <folder>`.
- **No other calls:** no telemetry, no external fonts or CDNs, retrieval is local BM25.
- **c) Sovereign Swiss cloud** works the same way (we used the CSCS-hosted Keera gateway during the hackathon). **Azure:** the container runs unchanged on Azure Container Apps or App Service; SQLite can be swapped for Azure SQL / PostgreSQL through `store.py`, and the endpoint for an Apertus deployment on Azure ML (Switzerland North).

| | Build time | Runtime |
| --- | --- | --- |
| Python packages (PyPI), npm packages | yes | no (baked into the image) |
| Model endpoint (`LLM_BASE_URL`) | no | yes |
| bger.ch / entscheidsuche.ch | no | only for crawling; optional with folder import |

## 3. Methodology: how a ruling is classified

Every number on screen can be traced back to its parts: the ruling page shows the breakdown below, and *Relevance & style* lets lawyers change the weights.

**Step 1: pre-filter (rules, must lose nothing).** A ruling goes on if it is from chamber 8C (accident insurance), names Suva as a party, falls in the accident-insurance legal field, cites a UVG/UVV (LAA/OLAA) article, or comes from a neighbouring chamber (9C, 4A, 2C, 1C, 6B) with a weighted keyword score ≥ 6. In the backtest it keeps 621 of 3,934 rulings and all 58 of Suva's, so it never decides what is relevant, only what the model reads. Rejected rulings keep at most 20 points.

**Step 2: rule score (0–100, transparent).** Suva party +30, accident-insurance field +20, IV ruling on invalidity or evidence +10, chamber 8C +10, UVG articles ×4 (max 25), weighted terms such as *Integritätsentschädigung* or *status quo sine* ×0.6 (max 25), only procedural (inadmissibility) −25, off-topic terms up to −20.

**Step 3: Apertus judgement (0–100).** The model reads the ruling with a rubric distilled from Suva's 60 relevant rulings and returns three sub-scores: overall relevance, fit with Suva practice and guidance value for future cases. The model score is their mean. It also returns topics and a DE/FR reason with verbatim quotes. A quote that is not literally in the ruling is dropped. If the answer cannot be parsed after a retry, the score falls back to rules and similarity (0.85 × rules + 0.15 × similarity).

**Step 4: similarity (0–100).** BM25 similarity of the ruling to Suva's 55 human summaries, scaled ×4 and capped at 100.

**Step 5: score and tier.** Score = 0.65 × model + 0.25 × rules + 0.10 × similarity. *High* ≥ 64, *moderate* ≥ 45, otherwise *low*. Example 8C_516/2025: 0.65 × 82 + 0.25 × 100 + 0.10 × 100 = 88.5, high.

**Confidence and edge cases.** Confidence = 100 × (½ agreement + ½ margin). Agreement = 1 − |model − rules| / 100 (0.4 if the model gave no answer). Margin = distance to the nearest cutoff, full at 12 points. A ruling is flagged as an *edge case* when it is within 3 points of a cutoff, when model and rules differ by ≥ 50 points, when there is no model answer, when the pre-filter rejected it despite Suva or UVG signals, when a lawyer re-tiered it, or when confidence is below 40. In Q2 that is 38 of the 119 high and moderate rulings. The triage list filters on it so lawyers read the uncertain cases first.

**Adjustable weights, honestly.** Sliders change the three weights and both cutoffs. Before anything is saved, the page recomputes recall, precision and F2 on Suva's Q4 2025 + Q1 2026 list and the Q2 tier counts, without new model calls. We do not auto-tune: a grid search overfits with ~30 positives per quarter (section 6).

**Prompt and rubric versions** are tracked in `docs/prompt_changelog.json` and shown in the UI, each with its reason and measured effect:

| Version | Change | Effect |
| --- | --- | --- |
| Triage v1 | rubric from Suva's 60 rulings | recall high 0.69, F2 0.65; 16 of 18 misses were IV rulings |
| Triage v2 | IV rulings on invalidity count, retries, procedural −25 | recall 0.74, high + moderate 0.95 |
| Triage v3 | three sub-scores incl. guidance value, Suva oppositions exempt | recall 0.86, F2 0.69, high + moderate 0.98 |
| Summary v2 | word targets from Suva medians, varied FR openings | DE citations only 1.9 / 5 |
| Summary v3 | shortening round, cited considerations and BGE required | DE citations 2.6, holding 4.75; FR holding 5.0 |
| Judge rubric v2 | each criterion defined ("citations" was undefined) | same v3 texts: citations DE 4.0, FR 4.1 |
| Summary v4 (DE) | key articles, BGE, considerations extracted from the ruling and given to the model | DE citation recall vs Suva 0.40 → 0.57, citations 4.6; hurt FR facts, so FR keeps v3 |

**Lawyers in the loop, four eyes.** Each person enters their name. Every edit, approval, re-tiering and review is logged with who, when, what changed and a comment (why). A second lawyer can agree or disagree independently. A ruling counts as *checked* (✓) after one person and *double-checked* (✓✓) after two different people agree with no objection. Any objection marks it *disputed*. Approved summaries become style examples; re-tierings with a reason become hints in the triage prompt.

**Were all rulings retrieved?** We crawled 6,030 Federal Supreme Court rulings decided October 2025 to June 2026 from entscheidsuche.ch (the open-data mirror of bger.ch, with bger.ch as fallback). 58 of the 60 entries on Suva's list are in this set. The 2 missing are not Federal Supreme Court rulings (a cantonal decision and an incomplete number). The KPI page shows the counts per month.

## 4. Use of Apertus

- **Model:** `apertus-v1-5-70b` for summaries and verification fixes; `apertus-v1-5-8b` (`LLM_TRIAGE_NAME`) for bulk triage; both v1.5.
- **How it is used:** inference with structured JSON output (triage), few-shot style transfer (summaries), map-reduce extraction for long rulings, LLM-as-judge for evaluation.
- **Where it runs:** hosted endpoint, CSCS via the Keera gateway (`https://gateway.keera.ch/api/v1`, OpenAI-compatible, 262k-token context).
- **Prompts:** in `src/prompts/` (triage rubric, DE and FR style guides, 45-term DE/FR glossary), editable in the UI. Temperature 0 for triage, 0.2 for summaries. All responses are cached in SQLite by a hash of model and messages, so reruns reproduce results.

## 5. Data

- **Federal Supreme Court rulings** from bger.ch (and its open-data mirror entscheidsuche.ch): public court decisions, already anonymised by the court. Not committed to the repository; crawled at runtime into `data/` (gitignored).
- **Suva material** from the challenge repository (`judgements/`): 55 human-written DE/FR summaries and the list of 60 rulings Suva marked relevant in Q4 2025 and Q1 2026. Used as style examples, as triage rubric input and as labels for the backtest.
- No personal data beyond what the court publishes in anonymised form; no human-subject data.

## 6. Evaluation

**Relevance (backtest).** We crawl Q4 2025 + Q1 2026, run the same pipeline and compare with Suva's list.

| Setting | Recall | Precision | F2 | TP | FP | FN | TN |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pre-filter (621 of 3,934 kept) | 1.000 | 0.093 | 0.340 | 58 | 563 | 0 | 3,313 |
| **Tier "high" (score ≥ 64, submitted setting)** | **0.862** | 0.376 | **0.685** | 50 | 83 | 8 | 3,793 |
| Tiers "high" + "moderate" (score ≥ 45) | 0.983 | 0.268 | 0.640 | 57 | 156 | 1 | 3,720 |
| Best cutoff in hindsight (score ≥ 69) | 0.845 | 0.422 | 0.704 | 49 | 67 | 9 | 3,809 |

58 of Suva's 60 listed rulings fall in the window by decision date (TP + FN = 58, all four cells sum to 3,934); Apertus v1.5 70B, rubric v3. The earlier rubric (v2) reached recall 0.741 / F2 0.655 for the high tier; adding a guidance-value sub-score, counting IV rulings on invalidity and evidence, and exempting Suva's own opposition rulings from the procedural penalty raised recall by 12 points at the same F2.

**Did we overfit?** We grid-searched the score weights and cutoff (`python -m urteilsradar tune`). In-sample, the best setting reaches F2 0.712, but fitting on one quarter and testing on the other gives only F2 0.60 to 0.66, and the fitted weights differ strongly between folds. With about 30 positives per quarter that is overfitting, so we keep the fixed default weights (0.65 model, 0.25 features, 0.10 similarity) and cutoff 64.

**Summaries.** Leave-one-out on Suva rulings we could crawl, the same test for both languages: we generate DE and FR summaries without the ruling's own Suva summary among the examples and compare.

| Language | n | ROUGE-L | Length ratio | Citations verified | Suva's references we cite | Judge (facts / holding / citations / style, 1–5) |
| --- | --- | --- | --- | --- | --- | --- |
| DE (v4) | 8 | 0.106 | 1.38 | 100% | 57% | 4.00 / 4.50 / 4.62 / 3.50 |
| FR (v3) | 8 | 0.187 | 1.72 | 100% | 70% | 4.38 / 4.50 / 4.12 / 3.50 |

Judge: Apertus 70B compares each of our summaries with Suva's own summary of the same ruling (held out of the examples), with every criterion defined (rubric v2). The first rubric left "citations" undefined and gave 2.6 (DE) and 3.1 (FR) at random, e.g. 0 for a summary with five correct considerations. We therefore also measure citations deterministically: the share of the articles, considerations and BGE in Suva's summary that ours also cite, and whether every citation exists in the ruling (100%). Giving the model the key references from the ruling (v4) raised this to 57% in German; in French it cost facts and style, so French keeps v3. Terminology scores 4.5 (DE) and 4.6 (FR). ROUGE-L is low by design: our texts are written from the ruling, not paraphrased from Suva's. Our summaries are longer than Suva's (×1.4 DE, ×1.7 FR) even with word targets and a shortening round.

**Q2 2026 result.** 2,096 rulings decided 1 April to 30 June 2026; 80 rated high (the hit list, sorted by score), 39 moderate; DE + FR summaries for the top 40 plus one added on demand.

## 7. Limitations

- Suva files rulings by quarter of the decision date, and many are published weeks later; the daily update therefore counts its look-back by publication date (first appearance in the court's daily lists), not decision date.
- Relevance is learned from 60 positives; topics Suva has not yet summarised are covered only by the rubric and keywords.
- Summaries are drafts for lawyers to approve, not final legal advice; the verifier checks citations and outcome, not every legal nuance.
- Italian rulings are summarised in German and French; the source language is not translated first.
- The bger.ch site may block automated clients from cloud IPs; the open-data mirror and folder import are the fallbacks.

## 8. Reproducibility

```bash
git clone <this repo> && cd <repo>
cp .env.example .env          # set LLM_NAME, LLM_BASE_URL, LLM_API_KEY
docker compose up --build     # UI on http://localhost:8000

# or without Docker (Python 3.11+, Node 20+)
pip install -r requirements.txt
npm --prefix src/frontend install && npm --prefix src/frontend run build
cd src
python -m urteilsradar init                 # load Suva examples + relevance list
python -m urteilsradar check                # test the model endpoint
python -m urteilsradar crawl --from 2025-10-01 --to 2026-06-30
python -m urteilsradar backtest             # Q4 2025 + Q1 2026 against Suva's list
python -m urteilsradar run --skip-crawl     # Q2 2026: triage, top-30 summaries, export
python -m urteilsradar eval-summaries --n 8
python -m urteilsradar serve                # web app on http://localhost:8000
```

Outputs: `outputs/hits_2026-04-01_2026-06-30.txt` (the hit list, `8C_691/2024, …`), `outputs/triage_*.csv` (all rulings with score, tier and reason), `outputs/summaries_*/Export_*.html` (DE + FR summaries in Suva's export layout), `outputs/backtest_*.json`, `outputs/summary_eval.json`. Results in `outputs/` were produced at commit `ce9087e` (branch `fahim`).

## License

Creative Commons Attribution 4.0 (CC-BY-4.0). All HackApertus projects are open-sourced. The code in this repository is under the Apache License 2.0 (see `LICENSE`).

## References

- Apertus v1.5: https://huggingface.co/swiss-ai/Apertus-v1.5-70B
- Swiss Federal Supreme Court, case law since 2000: https://www.bger.ch
- entscheidsuche.ch, open data of Swiss court decisions: https://entscheidsuche.ch
