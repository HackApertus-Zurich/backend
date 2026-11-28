# Technical report — Urteilsradar, [placeholder]

A deeper write-up than the README: what you built, how it works, and what the
numbers say.

- **Challenge partner:** Suva
- **Challenge:** Identification of relevant Federal Court judgements and preparation of a legal summary
- **Event:** On-site Zurich
- **Team:** [placeholder] — Tomas Strnadel, Daria Horica, Reazul Islam, Sophia Khavtasi, Victor Bonilla
- **Demo:** [video (2:00)](https://drive.google.com/file/d/16yLDHxqZSHJIFaGXoRG-MGKC5uDowKVb/view?usp=sharing) · copy in the repo: [docs/demo/urteilsradar-demo.mp4](docs/demo/urteilsradar-demo.mp4)

## 1. Summary

Suva's lawyers read every new Federal Supreme Court ruling to find the few that matter for accident insurance, then write a summary in German and French. Urteilsradar does that first pass. It crawls the rulings decided in a quarter (Suva files rulings by decision date; Q2 2026 = decided 1 April to 30 June 2026), scores every one for relevance to Suva with a reason and quotes from the ruling, sorts them into three tiers, and writes German and French summaries in Suva's house style. Each language is written separately from the ruling, not translated. Lawyers review everything in a web app, where they correct relevance, edit and approve summaries, and every correction is fed back into the system. Everything runs on Apertus v1.5 through an OpenAI-compatible endpoint, with a local SQLite store and no other external service.

**Headline results.** Relevance on a held-out quarter never used for tuning (Q3 2025, 23 Suva rulings): recall **0.70** [0.49–0.84] for the high tier and 0.91 with the moderate tier; the pre-filter keeps 23 of 23. On the Q4 2025 + Q1 2026 list we tuned on: recall 0.86 in-sample, but F2 0.63 when fitted on one quarter and tested on the other, which is the honest in-period number (section 6, with 95% intervals and an ablation). Summaries: judge scores 4.0 to 4.6 of 5 for facts, holding and citations in both languages, 3.5 for style (section 6).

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
| Verify | `verify.py` | Every cited consideration and article must exist in the ruling; the stated outcome must match the dispositive; every date must appear in the ruling (this caught invented dates in two German summaries, which were regenerated). One automatic correction round on failure; remaining issues are flagged in the UI. |
| Daily update | `daily.py` | Every day at 06:30 (Zurich) the server fetches rulings *published* since the last successful run (by publication date, since the court publishes weeks after the decision; a missed day is caught up), skips anything already stored, scores them, summarises the highly relevant ones and marks them NEW for a week. Time, look-back (since last run or N days), summarised tiers and NEW period are set in the app and logged in the history. Also `python -m urteilsradar daily` for cron, or the "Check now" button. |
| Learn | `feedback.py` | Approved summaries become new style examples; relevance overrides with a note become hints in the triage prompt; thresholds, keywords, style notes and prompts are editable in the UI. |
| Serve | `api.py`, `src/web/` | FastAPI JSON API and a TanStack Start (React) web app on a Node server (English interface; summaries and rulings stay in German and French). |
| Evaluate | `evaluate.py` | Backtest (recall, precision, F2, recall@30, best cutoff) and leave-one-out summary evaluation (ROUGE-L, length ratio, citation accuracy, LLM-as-judge rubric). |

### Target architecture (mandatory)

**a) On-premise and b) air-gapped.** All components are open source and run in two containers (`docker compose up`): the Python API with its SQLite file, and a Node server for the web app. The only runtime dependencies are the model endpoint and the source of rulings.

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

**Step 1: pre-filter (rules, must lose nothing).** A ruling goes on if it is from chamber 8C (accident insurance), names Suva as a party, falls in the accident-insurance legal field, cites a UVG/UVV (LAA/OLAA) article, comes from chamber 9C or the invalidity-insurance (IV/AI) legal area, or comes from a neighbouring chamber (9C, 4A, 2C, 1C, 6B) with a weighted keyword score ≥ 6. In the backtest it keeps 855 of 3,934 rulings and all 58 of Suva's, so it never decides what is relevant, only what the model reads. Rejected rulings keep at most 20 points.

**Step 2: rule score (0–100, transparent).** Suva party +30, accident-insurance field +20, IV ruling on invalidity or evidence +10, chamber 8C +10, UVG articles ×4 (max 25), weighted terms such as *Integritätsentschädigung* or *status quo sine* ×0.6 (max 25), only procedural (inadmissibility) −25, off-topic terms up to −20.

**Step 3: Apertus judgement (0–100).** The model reads the ruling with a rubric distilled from Suva's 60 relevant rulings and returns three sub-scores: overall relevance, fit with Suva practice and guidance value for future cases. The model score is their mean. It also returns topics and a DE/FR reason with verbatim quotes. A quote that is not literally in the ruling is dropped. If the answer cannot be parsed after a retry, the score falls back to rules and similarity (0.85 × rules + 0.15 × similarity).

**Step 4: similarity (0–100).** BM25 similarity of the ruling to Suva's 55 human summaries, scaled ×4 and capped at 100.

**Step 5: score and tier.** Score = 0.65 × model + 0.25 × rules + 0.10 × similarity. *High* ≥ 64, *moderate* ≥ 45, otherwise *low*. Example 8C_516/2025: 0.65 × 82 + 0.25 × 100 + 0.10 × 100 = 88.5, high.

**Confidence and edge cases.** Confidence = 100 × (½ agreement + ½ margin). Agreement = 1 − |model − rules| / 100 (0.4 if the model gave no answer). Margin = distance to the nearest cutoff, full at 12 points. A ruling is flagged as an *edge case* when it is within 3 points of a cutoff, when model and rules differ by ≥ 50 points, when there is no model answer, when the pre-filter rejected it despite Suva or UVG signals, when a lawyer re-tiered it, or when confidence is below 40. In Q2 that is 43 of the 124 high and moderate rulings. The triage list filters on it so lawyers read the uncertain cases first.

**What the lawyer sees.** The ruling page puts the answer to "why should Suva read this?" first: tier and confidence, the key legal issues found by Apertus, key facts (Suva party, legal field, chamber 8C, UVG citations, guidance value, similarity), then the reason and the verbatim quotes with a jump to the passage. Below, every step above is shown with this ruling's real numbers, e.g. `(85 + 95 + 75) / 3 = 85`, `85 × 0.65 = 55.2`, `22.3 + 55.2 + 10.0 = 87.5`, each with a plain-language explanation and hover hints, in English, German and French. Party status is a signal, not a condition: on Suva's own Q4 2025 + Q1 2026 list, 31 of 59 rulings with text (53%) did not have Suva as a party (other accident insurers, IV offices), and the system scores them the same way.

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

- **Model:** `apertus-v1-5-70b` for triage, summaries and verification fixes; all reported numbers use 70B, and so do the shipped Q2 results (484 Q2 rulings scored by Apertus 70B, the other 1,612 stopped by the pre-filter and scored by rules only). The deployed app's daily update scores newly published rulings with `apertus-v1-5-8b` (`LLM_TRIAGE_NAME`) to save cost; these 8B scores are **not evaluated**. Each ruling page names the model and date that produced its score.
- **How it is used:** inference with structured JSON output (triage), few-shot style transfer (summaries), map-reduce extraction for long rulings, LLM-as-judge for evaluation.
- **Where it runs:** hosted endpoint, CSCS via the Keera gateway (`https://gateway.keera.ch/api/v1`, OpenAI-compatible, 262k-token context).
- **Prompts:** in `src/prompts/` (triage rubric, DE and FR style guides, 45-term DE/FR glossary), editable in the UI. Temperature 0 for triage, 0.2 for summaries. All responses are cached in SQLite by a hash of model and messages, so reruns reproduce results.

## 5. Data

- **Federal Supreme Court rulings** from bger.ch (and its open-data mirror entscheidsuche.ch): public court decisions, already anonymised by the court. Not committed to the repository; crawled at runtime into `data/` (gitignored).
- **Suva material** from the challenge repository (`judgements/`): 55 human-written DE/FR summaries and the list of 60 rulings Suva marked relevant in Q4 2025 and Q1 2026. Used as style examples, as triage rubric input and as labels for the backtest.
- **Held-out quarter:** rulings decided Q3 2025 (1,749) from the OpenCaseLaw dump of Federal Supreme Court decisions (Hugging Face `voilaj/swiss-caselaw`, pinned in the teammate repository `HackApertus-Zurich/analysis`, CC0). Labels: the 23 Q3 2025 rulings among Suva's summary exports.
- No personal data beyond what the court publishes in anonymised form; no human-subject data.

## 6. Evaluation

**Relevance: three honest numbers.** The triage rubric, the weights (0.65 / 0.25 / 0.10) and the cutoff (64) were all chosen while looking at Suva's 60 labelled rulings of Q4 2025 + Q1 2026. A recall measured on those same rulings is optimistic, so we report three settings side by side (`python -m urteilsradar.honest_eval report`, output in `outputs/honest_eval/`):

1. **In-sample:** the shipped setting, measured on the 58 listed rulings it was tuned on (2 of the 60 are not Federal Supreme Court rulings).
2. **Cross-quarter:** cutoff (and for the blend also the weights) fitted on Q4, tested on Q1 and the other way round; the two test halves are pooled.
3. **Held-out Q3 2025:** the shipped setting, frozen, on a quarter no tuning step looked at. Labels: the 23 Q3 2025 rulings Suva summarised (file names of the example exports, as in the teammate pipeline's test split). Their summaries are removed from the similarity pool first. Texts come from the OpenCaseLaw dump (same court texts; on 600 overlapping rulings the rule score and pre-filter are identical).

All intervals are 95%: Wilson for recall, bootstrap over rulings for F2. With 23 to 58 positives they are wide, and that is the point of showing them.

| Configuration | In-sample recall | In-sample F2 | Cross-quarter recall | Cross-quarter F2 | **Held-out Q3 recall** | Q3 recall@30 |
| --- | --- | --- | --- | --- | --- | --- |
| **Full blend (shipped)** | 0.86 [0.75–0.93] | 0.69 [0.61–0.76] | 0.71 [0.58–0.81] | 0.63 [0.53–0.71] | **0.70 [0.49–0.84]** | 0.43 |
| Apertus only | 0.84 [0.73–0.92] | 0.68 [0.61–0.75] | 0.81 [0.69–0.89] | 0.64 [0.57–0.72] | 0.65 [0.45–0.81] | 0.17 |
| Rules only | 0.72 [0.60–0.82] | 0.64 [0.54–0.72] | 0.72 [0.60–0.82] | 0.64 [0.54–0.72] | 0.61 [0.41–0.78] | 0.48 |
| Rules + similarity (no model) | 0.72 [0.60–0.82] | 0.64 [0.54–0.72] | 0.81 [0.69–0.89] | 0.60 [0.52–0.67] | 0.61 [0.41–0.78] | 0.48 |
| Pre-filter (gate) | 1.00 (58/58) | 0.27 | | | 1.00 (23/23) | |

![Recall by configuration and setting](outputs/honest_eval/recall_by_setting.png)

*How to read it.* The honest in-period number is cross-quarter: F2 0.63 for the blend. Its recall drops to 0.71 because re-fitting weights on 27–31 positives over-fits (the two folds pick 0.70/0.10/0.20 and 0.40/0.30/0.30); with the shipped weights fixed and only the cutoff re-fitted, recall is 0.84 [0.73–0.92], F2 0.66. The held-out quarter is the headline because nothing was tuned on it. Its precision is only a lower bound: Suva summarises roughly half of the rulings it lists (31 of 58 in Q4/Q1), so unlabelled true positives count as false positives. Recall on the summarised subset in-sample is 0.87, close to the full list (0.86), so summarised rulings are not markedly easier to find.

*Cutoff.* Chosen from the cross-quarter folds, not in-sample: the F2-best cutoff is 69 when fitted on Q4 alone and 58 on Q1 alone; their mean, 64, is the shipped cutoff. Per quarter at 64: Q4 recall 0.93 / F2 0.76, Q1 0.81 / 0.63, held-out Q3 0.70 / 0.47 (recall@100 1.00, 0.94, 0.87). The wider gate (every 9C and invalidity-insurance ruling goes to the model: +234 rulings in Q4/Q1, +118 in Q3, almost all scored low) changed none of these numbers; in Q2 it adds two high-tier rulings (9C_166/2025, 9C_263/2026).

*Held-out result.* On Q3 2025 the shipped blend finds 16 of 23 in the high tier (recall 0.70, flagging 78 of 1,749 rulings) and 21 of 23 with the moderate tier. That is lower than in-sample (0.86) and in line with cross-quarter (0.71): the tuning gain did not carry over, but the pipeline did not collapse either. F2 on Q3 is 0.47 [0.34–0.59], a lower bound since only summarised rulings are labelled.

*Does each part earn its weight?* On the held-out quarter the blend beats both parts: recall 0.70 against 0.65 (Apertus only) and 0.61 (rules only), and average precision 0.35 against 0.21 and 0.29. In-sample the order is the same (AP 0.55, 0.41, 0.51). Apertus alone separates well (median 82 for listed rulings, 0 for the rest of the gate) but gives the same 82.3 to 68 unlisted rulings, so it ranks poorly within the top (Q3 recall@30 0.17); the rule score breaks these ties. The similarity part adds nothing measurable: almost every gated ruling reaches the cap of 100, so its 0.10 weight is effectively a constant. The intervals overlap everywhere, so with 23 held-out positives these differences are indicative, not significant.

**Where it fails and why.** Shipped setting: the 8 in-sample misses, the 7 held-out misses and the 83 unlisted in-sample rulings above the cutoff. The same two causes explain the misses in both periods (`outputs/honest_eval/errors.tsv`):

| Root cause | Cases | What happens |
| --- | --- | --- |
| IV rulings without accident vocabulary | 5 of 8 misses (8C_272, 8C_314, 8C_535/2024, 9C_690, 9C_145); held-out Q3: 4 of 7 (8C_145, 8C_184, 8C_241, 9C_581) plus one VVG daily-allowance ruling (4A_106) | Suva lists invalidity-insurance rulings on evidence, income comparison or helplessness because the ATSG rules also apply to UVG. Rule score 19–41, so even a fair model score (50–67) ends below 64. |
| General procedural points | 3 of 8 (8C_368 and 8C_231 on objections, 9C_65 on denial of justice, Italian); held-out: 8C_318 (late objection), 8C_455 (late appeal, scored 0 by rules and model) | The rubric marks procedural rulings as low unless they settle an insurer-wide question; the model does not see that these do. |
| Just below the cutoff | 4 of 8 at 58.8–63.8; 7 of 8 in the moderate tier; held-out: 5 of 7 in the moderate tier | High + moderate recall is 0.98: lawyers who also read the moderate tier miss one ruling. |
| Settled case law applied again | 45 of 83 false positives (54%) vs 14 of 50 true positives (28%) have a reason starting "The ruling confirms ..." | Typical: Suva is a party, causality or evidential value of internal medical reports, no new principle. The model notices it but still scores 80–85. |
| Labels are incomplete | 8C_458/2025: counted as a false positive, but Suva wrote a summary of it | Positive-unlabelled data: precision is understated. |

We did not tune on these findings, because that would make the 60 in-sample rulings even less useful as a test. The obvious next steps (a weak-IV rule boost, a penalty for "confirms settled case law") should be checked on a new quarter, not on Q4/Q1 or on Q3, which is now our test set.

**Two readings of "Q2 2026".** Suva's list files rulings by decision date, so our main list is *decided* 1 April to 30 June 2026 (2,096 rulings, 82 high, 42 moderate). The brief can also be read as *published* in that period. Using the court's own daily lists (2,011 rulings), the same scores give 84 high and 44 moderate; 61 high rulings are in both lists, 23 only in the published one (mostly decided in Q1 and published in April) and 21 only in the decided one (published after June). Both lists are in `outputs/honest_eval/hits_{decided,published}_2026Q2*.txt`.

**Summaries.** Leave-one-out on Suva rulings we could crawl, the same test for both languages: we generate DE and FR summaries without the ruling's own Suva summary among the examples and compare.

| Language | n | ROUGE-L | Length ratio | Citations verified | Suva's references we cite | Judge (facts / holding / citations / style, 1–5) |
| --- | --- | --- | --- | --- | --- | --- |
| DE (v4) | 8 | 0.106 | 1.38 | 100% | 57% | 4.00 / 4.50 / 4.62 / 3.50 |
| FR (v3) | 8 | 0.187 | 1.72 | 100% | 70% | 4.38 / 4.50 / 4.12 / 3.50 |

Judge: Apertus 70B compares each of our summaries with Suva's own summary of the same ruling (held out of the examples), with every criterion defined (rubric v2). The first rubric left "citations" undefined and gave 2.6 (DE) and 3.1 (FR) at random, e.g. 0 for a summary with five correct considerations. We therefore also measure citations deterministically: the share of the articles, considerations and BGE in Suva's summary that ours also cite, and whether every citation exists in the ruling (100%). Giving the model the key references from the ruling (v4) raised this to 57% in German; in French it cost facts and style, so French keeps v3. Terminology scores 4.5 (DE) and 4.6 (FR). ROUGE-L is low by design: our texts are written from the ruling, not paraphrased from Suva's. Our summaries are longer than Suva's (×1.4 DE, ×1.7 FR) even with word targets and a shortening round.

**Q2 2026 result.** 2,096 rulings decided 1 April to 30 June 2026; 82 rated high (the hit list, sorted by score), 42 moderate; DE + FR summaries for 43 rulings. The earlier 80-ruling list (before the wider gate) is kept in `outputs/fallback_v1/`. The list by publication date is above.

**Review of the top 15 summaries.** Suva's lawyers check the summaries of our top-ranked rulings, so we reviewed the first 15 rows of the Q2 ranking (all high tier, scores 77 to 89) the way a lawyer would. For each of the 30 texts we read the full ruling and wrote review notes: lower court and dates, the consideration numbers and leading cases (BGE/ATF), the rule stated first, the exact outcome (dismissed, upheld, sent back to the Suva or to the cantonal court), DE/FR terminology (ATSG/LPGA, UVV/OLAA, E./consid.) and no cost sentences. Apertus 70B then rewrote each text from these notes (`summarise(..., instruction=notes)`), followed by targeted correction rounds at temperature 0, and every result passed the verifier again. The first drafts were mostly right on the outcome but had concrete errors that this round removed, for example a French text saying a case was sent back to the Suva when the appeal was dismissed (8C_739/2024), a German one saying the insured person fell from a roof when he slipped on it (8C_442/2025), a wrong invalidity degree (8C_419/2025) and German abbreviations in French texts. The review notes are the same kind of instruction a lawyer can give in the app, where each paragraph can be rewritten with an instruction. The reviewed set is in `outputs/top15_summaries_2026-04-01_2026-06-30.md` and in the Suva export HTML files.

## 7. Limitations

- Suva files rulings by quarter of the decision date, and many are published weeks later; the daily update therefore counts its look-back by publication date (first appearance in the court's daily lists), not decision date.
- Relevance is tuned on 60 positives; the in-sample recall is optimistic, which is why section 6 leads with the held-out quarter. Held-out labels are only the rulings Suva summarised, so held-out precision is a lower bound. Invalidity-insurance rulings without accident vocabulary are the main blind spot.
- Summaries are drafts for lawyers to approve, not final legal advice; the verifier checks citations and outcome, not every legal nuance.
- Italian rulings are summarised in German and French; the source language is not translated first.
- Rulings added by the deployed daily update are scored by Apertus 8B, which we did not evaluate; their tiers may differ from what 70B would give. Setting `LLM_TRIAGE_NAME` to the 70B model removes this gap at higher cost.
- The triage rubric lists "every ruling in which Suva is a party" as relevant, but Suva summarises only part of its own cases; routine Suva cases may score too high. The guidance cap (at most 65 for low guidance value) limits this; rewording the rubric needs a re-run of the evaluation.
- The bger.ch site may block automated clients from cloud IPs; the open-data mirror and folder import are the fallbacks.

## 8. Reproducibility

Follow the README section "Run it": `cp .env.example .env`, add `LLM_API_KEY`, `docker compose up --build`; web app on http://localhost:3000, API on :8000. A snapshot of our real data (every ruling decided Q4 2025 to Q2 2026 as crawled and scored, their summaries and the model-call cache) ships in `data/seed/` and is unpacked on first start, so no crawl is needed. With a key set, the first start also runs a live check: it fetches rulings published in the last 7 days, scores them with Apertus and summarises the relevant ones (`LIVE_CHECK_ON_START=0` turns this off). Requirements are pinned. A wrong key or model name fails at once; timeouts, 429 and 5xx answers are retried with backoff.

```bash
cd src
python -m urteilsradar smoke                # < 1 min: database, API, hit list, cached re-score, model key
python -m urteilsradar backtest             # Q4 2025 + Q1 2026 against Suva's list
python -m urteilsradar.honest_eval report   # section 6: three settings, intervals, ablation, errors (no model calls)
python -m urteilsradar run --skip-crawl     # Q2 2026: triage, top-30 summaries, export
python -m urteilsradar eval-summaries --n 8
bash ../scripts/heldout_q3.sh               # held-out Q3 2025 with Apertus (~380 calls, on a copy of the data snapshot)
cd .. && python -m pytest tests -q         # gate, audit, drift, sovereignty and label tests
python scripts/eval_harness.py <scores.csv> --cutoff 64   # same metrics for any pipeline's scores (e.g. the teammate's)
```

Outputs: `outputs/hits_2026-04-01_2026-06-30.txt` (the hit list, `8C_516/2025, …`), `outputs/honest_eval/hits_{decided,published}_2026Q2*.txt` (both readings of Q2), `outputs/triage_*.csv` (all rulings with score, tier and reason), `outputs/summaries_*/Export_*.html` (DE + FR summaries in Suva's export layout), `outputs/honest_eval/` (evaluation and `errors.tsv`), `outputs/summary_eval.json`. `outputs/eval_q3_holdout.json` is from the earlier, narrower gate (high + moderate recall 0.87); the numbers in section 6 come from `outputs/honest_eval/honest_eval.json`.

**Consistency check (28 Nov 2026).** The numbers in sections 1, 3 and 6 were re-checked against `outputs/` and the shipped data snapshot (`data/seed/`): 6,030 rulings; Q2 2,096 rulings, 82 high, 42 moderate, 43 edge cases among the 124, summaries for 43 rulings; hit-list files identical to the snapshot's tiers; both Q2 readings (84 / 44, overlap 61, 23 and 21 only in one list); every recall, F2 and interval in the section 6 table and the summary table. The deployed app holds 6,214 rulings: the snapshot plus rulings added by the daily update. `docs/MODEL_CARD.md` and `docs/REPORT_ADDENDUM.md` come from a separate overnight run (`scripts/eval_harness.py` on OpenCaseLaw texts, including an unshipped rubric variant with cutoff 54) and differ slightly; the numbers in this report are the reference. The README tables were corrected to match them (they still showed that variant: F2 0.64, Q3 recall 0.74 / 0.87).

## License

Creative Commons Attribution 4.0 (CC-BY-4.0). All HackApertus projects are open-sourced. The code in this repository is under the Apache License 2.0 (see `LICENSE`).

## References

- Apertus v1.5: https://huggingface.co/swiss-ai/Apertus-v1.5-70B
- Swiss Federal Supreme Court, case law since 2000: https://www.bger.ch
- entscheidsuche.ch, open data of Swiss court decisions: https://entscheidsuche.ch
