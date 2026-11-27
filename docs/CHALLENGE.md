# Hack Apertus Zurich: Suva Challenge

**Identification of relevant Federal Court judgements and preparation of a legal summary**

Sources: [HackApertus/zurich-suva](https://github.com/HackApertus/zurich-suva) (README, `challenge_description.md`, `technical_report.md`) and Suva's partner workshop slides.

---

## 1. Problem

Suva is Switzerland's largest accident insurer. Federal Supreme Court (BGer) rulings directly shape how it handles accident claims. Today, legal experts search bger.ch by hand, read every new ruling and write German and French summaries themselves: hundreds of new judgements per month, hours of expert time.

**Goal:** an agent that finds the relevant rulings and drafts the summaries, so legal experts only evaluate, validate and improve them.

## 2. What to build: four steps, end to end

| # | Step | Details |
|---|------|---------|
| 01 | **Crawl** | Pull 3 months of published judgements from [bger.ch](https://www.bger.ch/): **April, May, June 2026** (Q2/2026). |
| 02 | **Triage** | Give each judgement a **relevance score** for Suva plus an **explanation of why it was selected, or not**. Signals: keywords (e.g. Suva, accident/Unfall) and context from the provided summaries. |
| 03 | **Summarise** | **German and French** summaries in **Suva's style and structure**. The French must be **its own text, not a translation**, and use the proper legal terms (DE/FR terms are not 1:1). |
| 04 | **Present** | UI for legal experts showing: the original judgement documents/sources, a **sortable** relevance score, the triage reasoning, both summaries, and an **"add another judgement"** action that summarises an extra ruling on demand. |
| 05 | **Bonus** | Experts can redefine what counts as relevant, customise summaries to their standard, and the system learns from their corrections. The repo also mentions a central, searchable knowledge base of summaries. |

### What makes it hard
- **Explainable ranking:** a score plus a justification a lawyer accepts.
- **Few-shot style transfer:** match Suva's style from a handful of examples.
- **Bilingual legal terms:** German and French legal vocabulary differs.
- **Recall matters:** missing a relevant judgement is worse than flagging an extra one.
- **Real evaluation:** scored against a hidden hold-out set of human-written summaries.

## 3. Data and resources provided

- **Source:** [www.bger.ch](https://www.bger.ch/), the Federal Supreme Court's published judgements.
- **From Suva:**
  - A list of court rulings judged **relevant in Q4/2025 and Q1/2026**, to learn what separates relevant from irrelevant rulings.
  - **Real human-written summaries (DE + FR) from Q3 + Q4/2025 and Q1/2026**, to learn style, tone and DE/FR differences.
- No legal background needed; Suva's on-site team helps explain the challenge.
- Resources and tools page: <https://hackapertus.notion.site/zurich-resources-tools>

## 4. Constraints and tech requirements

- **Model:** must use the **Apertus v1.5** family:
  - [swiss-ai/Apertus-v1.5-8B](https://huggingface.co/swiss-ai/Apertus-v1.5-8B)
  - [swiss-ai/Apertus-v1.5-70B](https://huggingface.co/swiss-ai/Apertus-v1.5-70B)
  - Accessed via the **CSCS / Keera Gateway**.
  - Model requirements: <https://hackapertus.notion.site/zurich-challenges-model-requirements>
- **Deployment:** must be deployable in a **sovereign setting**. State which one in the report: a) on-premise, b) air-gapped (no external network at runtime), or c) sovereign Swiss cloud. List external dependencies and separate build time from runtime.
- **Environment variables** (use these names):
  ```
  LLM_NAME      # name and version of the model
  LLM_BASE_URL  # endpoint base URL
  LLM_API_KEY   # your API key
  ```
- **Repo layout:** create from the template ("Use this template") and keep it as is, with no renames or moves:
  `README.md`, `technical_report.md`, `challenge_description.md`, `LICENSE` (Apache-2.0), `src/` (your code).
- Must **run end to end** when judges try it. Include run instructions in the technical report.
- Must comply with the [HackApertus T&C](https://hackapertus.ch/terms-and-conditions). Everything built is open source.
- Keep personal or non-redistributable data out of the repo.
- **Bonus:** easy to transfer to Azure.

## 5. Judging

| Criterion | What's measured |
|-----------|-----------------|
| **Recall / hit score** | Find all Q2/2026 rulings (1 Apr to 30 Jun 2026) that Suva's experts marked relevant. Submit the list as case numbers, e.g. `8C_691/2024, 9C_612/2025, …`. Scored with **Recall and F2-score**. The repo says your **top 30** scored judgements are checked. |
| **Quality score** | Your summaries of **June 2026** rulings are compared by Suva's legal experts with their hold-out human summaries for style, tone and legal precision. The slides say **top 5**; the repo says **top 10**. |
| **Overall product** | Usability of the UI from the "Monday morning" legal-expert view. |
| **Bonus** | Going beyond the four steps; Azure portability. |

> ⚠️ The slides and the repo disagree on the counts (top 5 vs top 10 summaries). Confirm with the Suva team on site.

## 6. Deliverables

1. **Git repo (URL):** created from the template, layout unchanged, set to **public**. Fill in the team name in the README.
2. **Technical report (PDF):** update `technical_report.md` (summary, architecture + target deployment, use of Apertus, data, limitations, reproducibility). Export it as `TeamName_Report.pdf` in the repo root. **Max 6 pages**, not counting references.
3. **Demo video (URL):** **max 2 min**. Put the link in the **Demo** field at the top of `technical_report.md`.
4. **Pitch deck (PDF):** **max 10 slides**.
5. Also hand in: the **list of relevant Q2/2026 case numbers** and your **June 2026 DE + FR summaries**.

## 7. Deadlines

- **Submission deadline: Saturday 28.11.2026, 14:30**, submitted on [sprintd](https://app.sprintd.org/events/hack-apertus-zurich). Source: the organisers' [model requirements page](https://hackapertus.notion.site/zurich-challenges-model-requirements).
- Teams then pitch to the challenge partners, and the top 6 advance to the Zurich Finals (28.11, 17:00–21:30).

## 8. Links and contacts

- Event: <https://hackapertus.ch/> · FAQ: <https://hackapertus.ch/faq>
- T&C: <https://hackapertus.ch/terms-and-conditions>
- Resources & tools: <https://hackapertus.notion.site/zurich-resources-tools>
- Model requirements: <https://hackapertus.notion.site/zurich-challenges-model-requirements>
- Court site: <https://www.bger.ch/>
- Questions: the event **Discord**, or **hello@hackapertus.ch**
