# Suva challenge: requirements checklist

Status checked **Fri 27.11.2026, 23:10**, against branch **`backend/fahim`** (Urteilsradar, last commit 23:02). `main` does **not** have this work yet.
Deadline: **Sat 28.11, 14:30** on sprintd.

Legend: `[x]` done · `[ ]` not done · ⚠️ partly done or needs a decision · 🔗 source

**Sources**
- **[S]** Suva pitch slides `28112026 HackApertus – Challenge Pitch.pdf` (identical to the copy in `zurich-suva/` and `backend/`)
- **[CD]** [`challenge_description.md`](https://github.com/HackApertus/zurich-suva/blob/main/challenge_description.md)
- **[RM]** [zurich-suva `README.md`](https://github.com/HackApertus/zurich-suva)
- **[TR]** [`technical_report.md` template](https://github.com/HackApertus/zurich-suva/blob/main/technical_report.md)
- **[MR]** [Organiser model & infra rules](https://hackapertus.notion.site/zurich-challenges-model-requirements)
- **[SUB]** [How/What to Submit](https://hackapertus.notion.site/How-What-to-Submit-044b4fec112a83bf9ee48124896b27c5)
- **[JURY]** [Main Jury criteria](https://hackapertus.notion.site/zurich-main-jury-awards)

---

## A. Basic: the four steps Suva asks for

### 01 Crawl 🔗 [S] slide "Four steps" · [CD] Problem 1
- [x] **Pull Q2/2026 judgements from the official source** (April, May, June 2026). *2,096 rulings decided 1 Apr–30 Jun 2026; source entscheidsuche.ch (open-data mirror of bger.ch), bger.ch as fallback.*
- [x] **Use the right date window.** *Quarters by **decision date**, as in Suva's list (`WINDOW_BY=decision_date`); June decisions published later are included (773 June rulings).*
- [x] **Full text stored per ruling** (case number, dates, legal field, URL, text). *SQLite, `crawler.py`.*

### 02 Triage 🔗 [S] "Four steps" · [CD] Problem 2
- [x] **Relevance score for every judgement.** *0–100 = 0.65 × Apertus + 0.25 × rules + 0.10 × similarity; tiers high ≥ 64 / moderate ≥ 45.*
- [x] **Explain why selected, or not.** *DE/FR reason + verbatim quotes with consideration numbers; quotes not found in the ruling are dropped. Pre-filter rejects also get a rule reason.*
- [x] **Learn the patterns from Suva's Q4/2025 + Q1/2026 list.** 🔗 [S] "Recall" slide. *Rubric distilled from Suva's 60 rulings; backtested on them.*
- [x] **Recall first: missing one is worse than an extra.** 🔗 [S] "Five problems". *Pre-filter keeps 58/58; high tier recall 0.86, high + moderate 0.98.*

### 03 Summarise 🔗 [S] "Four steps" · [CD] Problem 3
- [x] **German AND French summary.** *41 rulings × DE + FR.*
- [x] **French is its own text, not a translation.** *Each language is written separately from the ruling, with its own style guide and a 45-term DE/FR glossary.*
- [x] **Suva's style and structure (few-shot from examples).** 🔗 [S] "Quality" slide. *Style guide + 3 most similar Suva summaries (BM25) as examples; word targets from Suva medians.*
- [x] **Legally precise: citations and outcome checked.** *`verify.py`: every consideration and article must exist; the outcome must match the dispositive; 100% citations verified.*
- ⚠️ **Style quality.** *The judge gives 3.5/5 for style (weakest); summaries are 1.4× (DE) / 1.7× (FR) longer than Suva's. Worth one more pass if time allows.*

### 04 Present (UI for legal experts) 🔗 [S] "Four steps" · [CD] Problem 4 · [S] "Overall product"
- [x] **Original court documents / sources** shown. *Detail view with source URL and text.*
- [x] **Sortable relevance score.** *Triage list with sort + search + filters.*
- [x] **Reasoning (why relevant / not)** shown. *Score breakdown, sub-scores, quotes, confidence, edge-case flag.*
- [x] **Both summaries (DE + FR)** shown.
- [x] **"Add another judgement" → summarise on demand.** *`AddRuling` view; fetches from entscheidsuche.ch first.*
- [x] **Clear, appealing, usable ("Monday morning").** *React UI, English labels for the jury, responsive layout.* ⚠️ Needs a real test by someone fresh before the pitch.

---

## B. Basic: deliverables Suva scores 🔗 [S] "How we measure" · [CD] Success/Evaluation criteria

- [x] **Hit list of relevant Q2/2026 judgements in Suva's format** (`8C_691/2024, 9C_612/2025, …`). *`outputs/hits_2026-04-01_2026-06-30.txt`, 80 rulings (high tier).*
- ⚠️ **List length vs. scoring rule.** *The slides say Suva computes **Recall + F2** (rewards recall). The repo says "your **30** high-scored judgements" are checked. We submit 80; in the backtest the top 30 alone catch only 33%. **Ask Suva which applies**; keep 80 if F2.*
- [x] **Summaries of June 2026 rulings** for the quality score. *11 June rulings summarised; all 10 top-scored June rulings are covered.*
- ⚠️ **"Top 5" (slides) vs "top 10" (repo) summaries.** *Both are covered, but confirm with Suva which set they judge, and in what format to hand it in (HTML like Suva's `Export_*.html` is already produced).*
- [x] **Backtest / evaluation numbers** to back the claims. *Recall 0.86, F2 0.69 (high); summary eval DE/FR with judge + deterministic citation recall.*

---

## C. Basic: hackathon rules (failing these = no award) 🔗 [MR]

- [x] **R1 Apertus does the core task.** *Apertus v1.5 70B (summaries, verification) and 8B (bulk triage).*
- [x] **R3 Runtime uses only Apertus + open tools.** *No closed AI APIs found in code; retrieval is local BM25; no telemetry, no CDNs.*
- [x] **R4 Evaluation judge is open-weights.** *Apertus 70B as judge.*
- [x] **R5 Deployable on-prem / air-gapped / Swiss cloud.** *One container; endpoint configurable; folder import for air-gapped; Keera/CSCS used during the hackathon.*
- ⚠️ **R6 Disclosure: every model used in dev AND runtime, with version + role.** *Report lists Apertus 8B/70B. **Missing: coding assistants used during development** (e.g. Claude: the fahim commits are authored by "Claude"). Add them to report §4.*
- [x] **Env vars `LLM_NAME`, `LLM_BASE_URL`, `LLM_API_KEY`.** 🔗 [RM] *In `.env.example` and config.*
- [x] **Apache-2.0 LICENSE.** 🔗 [RM]
- ⚠️ **Template layout kept** (README, technical_report.md, challenge_description.md, LICENSE, src/). 🔗 [RM] *Present on fahim; check again after the merge to main.*
- [ ] **Runs end-to-end for judges** (`docker compose up`). 🔗 [RM] *Docker files exist; **not yet tested from a clean clone**.*
- ⚠️ **No confidential partner data in a public repo.** 🔗 [T&C §6] *Suva's sample summaries ship in `judgements/` (they came from Suva's public template). OK, but don't add the SharePoint links/internal data.*

---

## D. Basic: submission package 🔗 [RM] · [SUB]

- [ ] **Merge `fahim` → `main`** (judges see the default branch). *Main also contains a 2,000-file crawl dataset and docs (expect conflicts in `.gitignore`/README).*
- [ ] **Repo set to PUBLIC**, and it stays public after the event. *All 3 team repos are currently **private**.*
- [ ] **Team name** in README + technical report (both say `[placeholder]`).
- ⚠️ **Technical report PDF, ≤ 6 pages, in repo root as `TeamName_Report.pdf`.** *Report written and the PDF is 6 pages, but named `Placeholder_Report.pdf`; regenerate after adding the team name.*
- [ ] **Demo video ≤ 2 min**, link in the **Demo** field of `technical_report.md`.
- [ ] **Pitch deck PDF ≤ 10 slides**, incl. **1 slide showing exactly how Apertus is used**.
- [ ] **ZIP with deck + report** uploaded on sprintd, **"own work" box ticked, Submit pressed** (a draft is not enough).
- [ ] **Pitch rehearsed**: 7 min + 2 min Q&A to Suva at 15:00; finalists 5 min at 17:30.

---

## E. Additional points (bonus)

### Suva bonus 🔗 [S] "Bonus" slide · [CD] Problem 5
- [x] **Redefine relevance:** experts adjust what counts as relevant. *Sliders for weights + cutoffs with live backtest preview; editable keywords and thresholds; re-tiering with a reason.*
- [x] **Customise summaries:** experts shape them to their standard. *Edit + approve in the UI; editable style notes and prompts.*
- [x] **Learn from changes:** the system learns from every correction. *Approved summaries become style examples; re-tierings with a note become hints in the triage prompt (`feedback.py`).*
- [x] **Easy to transfer to Azure.** 🔗 [CD] Evaluation 3. *Report §2: container runs on Azure Container Apps/App Service; SQLite swappable via `store.py`; Apertus on Azure ML (Switzerland North).*
- [x] **Searchable, query-enabled knowledge base of summaries.** 🔗 [CD] Problem Description. *Search + filters in the triage list; export endpoint.* ⚠️ Metadata tags (topics) exist; a dedicated "search the summaries" view would make it more obvious.

### Extras the team added (good pitch material)
- [x] **Daily automatic update** (06:30 Zurich, catch-up for missed days, NEW badge, settings in the app).
- [x] **Four-eyes review with audit log** (checked ✓ / double-checked ✓✓ / disputed).
- [x] **Confidence + edge-case flags**, so lawyers read the uncertain cases first.
- [x] **KPI / evaluation page** (confusion matrix, DE/FR metrics, crawl coverage).
- [x] **Prompt changelog** with the measured effect of each version.
- [x] **Overfitting check** (cross-quarter tuning shows grid-search doesn't generalise, so fixed weights are kept).

### Main jury criteria (Zurich Finals) 🔗 [JURY]
- [x] Purposeful use of AI: Apertus does triage + summaries.
- [x] Technical rigour: backtest, summary eval, verifier. ⚠️ The demo must work live.
- ⚠️ Value, cost & scalability: *add expert-hours saved and cost per ruling (8B triage / 70B summaries) to the deck.*
- [x] Sovereign deployability: on-prem / air-gapped story in the report.
- [x] Implementation feasibility: Docker, Azure path, daily job.
- [ ] Pitch & presentation: deck + demo not done yet.

---

## Open questions for Suva / organisers
1. Hit score: **Recall/F2 on the whole list** (slides) or **only the top 30** (repo)? This decides whether we submit 80 or 30.
2. Quality score: **top 5** (slides) or **top 10** (repo) June summaries? In what format?
