# Deployment and compliance checklist: Suva challenge

Status as of Fri 27.11.2026. Tick each box before **Sat 28.11, 14:30** (submission closes, no extension).

**Sources**
- [MR] [Challenges & model requirements](https://hackapertus.notion.site/zurich-challenges-model-requirements)
- [JURY] [Main Jury & Awards](https://hackapertus.notion.site/zurich-main-jury-awards)
- [SUB] [How/What to Submit](https://hackapertus.notion.site/How-What-to-Submit-044b4fec112a83bf9ee48124896b27c5)
- [PITCH] [Pitching how-to](https://hackapertus.notion.site/Pitching-how-to-761b4fec112a8285876a0153fd1be21e)
- [TC] [Terms & Conditions](https://hackapertus.ch/terms-and-conditions)
- [RES] [Resources & Tools](https://hackapertus.notion.site/zurich-resources-tools)
- [PERKS] [sprintd Perks](https://app.sprintd.org/events/hack-apertus-zurich/perks)
- [REPO] [zurich-suva README / challenge_description.md / technical_report.md](https://github.com/HackApertus/zurich-suva)

---

## TL;DR: Azure verdict

**Azure alone is not a safe answer to "sovereign Swiss cloud". Azure as a *second* target on top of a sovereign design is fine, and Suva explicitly rewards it.**

- The rule [MR rule 5, REPO technical_report §2] defines sovereign Swiss cloud as *"operated in Switzerland, under Swiss jurisdiction, with Swiss data residency."*
- Azure Switzerland North (Zurich) / West (Geneva) gives **Swiss data residency**. Microsoft Corp. is still a US company subject to the **US CLOUD Act**, so it is **not under Swiss jurisdiction only**.
  - Microsoft's own position: it discloses data "only when legally compelled", offers customer-held keys, and has an EU Data Boundary ([Microsoft CH sovereignty post](https://news.microsoft.com/source/emea/2026/02/how-microsoft-is-addressing-digital-sovereignty-in-switzerland/)). That reduces the risk but does not remove the jurisdiction question.
- The jury criterion [JURY #4] asks: *"Can it run air-gapped, on-premise or on Swiss cloud, with no dependency on foreign closed services?"* Azure OpenAI or any Azure AI API at runtime would fail this. Self-hosted Apertus on Azure compute is not a "closed service" dependency, but it is still a foreign-operated cloud.
- Suva lists **"Bonus: Project/Code is easy to transfer to Azure"** [REPO challenge_description §4]. Azure portability is a plus *for Suva*; it just can't be your only sovereignty claim.

**How to cover it 100%:**
1. Make the **primary target on-premise / air-gapped**: everything in containers, Apertus served locally (vLLM or TGI with HF weights), and no outbound calls at runtime. This is the strongest claim and the easiest to prove.
2. For the hackathon demo, run against the **CSCS / Keera gateway** (Swiss-operated, Lugano). This counts as **sovereign Swiss cloud**.
3. Present **Azure Switzerland North as a deployment option**: the same containers on AKS or Azure Container Apps, with Apertus self-hosted on GPU VMs, customer-managed keys (Key Vault/HSM) and Private Endpoints. Optionally mention Azure Local (on-prem Azure) for Suva's own datacenter.
4. Write it like that in `technical_report.md` §2: "Target: (a) on-premise / (b) air-gapped. Also runs on Swiss cloud (CSCS gateway) and on Suva's Azure tenant (Switzerland North) for portability."
5. **Ask the organisers** (Discord or hello@hackapertus.ch): "Does Azure Switzerland North with self-hosted Apertus count as sovereign Swiss cloud for criterion 4?" Get the answer in writing.

Swiss-operated alternatives that host Apertus, if you want a Swiss cloud other than CSCS: [Swisscom](https://www.swisscom.ch/en/about/news/2025/09/02-apertus.html), [Infomaniak (Euria)](https://www.infomaniak.com/en/support/faq/2924/discover-euria-and-the-apertus-model), [Phoenix Technologies / kvant](https://phoeniqs.com/en/news/phoenix-technologies-to-host-apertus-llm-marking-switzerland's-first-comprehensive-end-to-end-sovereign-ai-solution/). I have not checked their availability or pricing for this weekend.

---

## A. Model rules (failing rule 1, 3, 5 or 6 = no award) [MR]

- [ ] **R1 Apertus at the core.** Apertus v1.5 8B/70B does the core tasks: **relevance scoring + explanation** and the **DE/FR summaries**. No other LLM does either of these. A fine-tuned Apertus counts.
- [ ] **R2 Development.** Any tools are OK while building (Claude, Copilot, etc.). Disclose them (see R6).
- [ ] **R3 Runtime.** Only Apertus plus **open-weights** helpers (embeddings, reranker, OCR). **No** OpenAI, Anthropic, Gemini, Azure OpenAI, Cohere API, DeepL API or Google Translate at runtime.
  - Embedding model: use an open-weights one, self-hostable (e.g. `intfloat/multilingual-e5-large`, `BAAI/bge-m3`).
  - Grep the code for `openai.com`, `anthropic`, `googleapis`, `deepl`, `azure.com/openai` before submitting. Using the `openai` *SDK* against the Keera URL is fine; it is just a client.
- [ ] **R4 Evaluation.** Any automatic judge (LLM-as-judge for summary quality) must be **open-weights**, so the jury can reproduce it.
- [ ] **R5 Infrastructure.** Deployable on-prem, air-gapped, or sovereign Swiss cloud (see the TL;DR).
- [ ] **R6 Disclosure.** The technical report lists **every model used, in dev and runtime, with version and role**. Include coding assistants used in development.

## B. Sovereign deployability (jury #4 + report §2) [JURY, REPO]

- [ ] `technical_report.md` §2 names the target architecture: **a) on-prem, b) air-gapped, c) Swiss cloud**, and explains how it meets it.
- [ ] Lists **external dependencies**, separated into **build time** (pip/npm, HF weight download) and **runtime** (should be: LLM endpoint only, which is configurable).
- [ ] LLM endpoint is fully configurable via `LLM_NAME`, `LLM_BASE_URL` and `LLM_API_KEY` [REPO], so swapping Keera → local vLLM → Azure VM is just an env change.
- [ ] Provide an **offline path**: a `docker-compose.yml` (or doc) with a local vLLM/TGI service serving `swiss-ai/Apertus-v1.5-8B`, plus the app. Even if you can't run 70B locally, show that 8B works offline.
- [ ] **Air-gapped hygiene at runtime:**
  - The frontend bundles its own fonts and JS: no Google Fonts, CDN scripts or analytics.
  - Telemetry is off (`HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`, plus `NEXT_TELEMETRY_DISABLED=1` / `STREAMLIT` gatherUsageStats=false if used).
  - Weights and embeddings are loaded from a local path.
- [ ] **Crawler is the one runtime internet need** (bger.ch). Document it as "needs outbound access to bger.ch only, or ingest judgements from a file drop in air-gapped mode". Supporting "add another judgement" by upload or paste covers air-gapped use.
- [ ] Data stays local: the vector DB / SQLite / Postgres runs self-hosted (no Pinecone or other SaaS DB).

## C. Azure portability (Suva bonus) [REPO challenge_description §4]

- [ ] Everything is containerised (Dockerfiles for backend and frontend). This deploys as-is to AKS, Azure Container Apps or App Service.
- [ ] Config comes only from env vars and secrets (no hard-coded URLs), so it maps to Azure Key Vault.
- [ ] Storage is behind an interface (local disk now, Azure Blob later), and the DB is standard Postgres (maps to Azure Database for PostgreSQL).
- [ ] Short "Deploy to Azure (Switzerland North)" section in the README or report: region, GPU VM SKU for self-hosted Apertus (70B needs multi-GPU, e.g. 2–4×A100/H100 80GB; 8B fits one GPU), Private Endpoints, customer-managed keys. **Do not use Azure OpenAI.**
- [ ] One sentence on CLOUD Act mitigation: self-hosted open-weights model, Swiss region, customer-managed keys, and the option to run the same stack on-prem or on Azure Local.

## D. Data, licensing and confidentiality [TC §6, REPO]

- [ ] Code → **Apache-2.0** (LICENSE already in template). Docs/report → **CC-BY-4.0**. Datasets you submit → **CDLA-Permissive-2.0**.
- [ ] All third-party libraries are under licences compatible with Apache-2.0. List them; check any GPL dependencies.
- [ ] **No confidential partner material** in the public repo [TC §6 warranties]. ⚠️ **Ask Suva:** may the Suva sample summaries and the relevant-cases list be committed to your public repo, or only referenced? The template repo already contains a `judgements/` folder, but don't assume the extra summary files are publishable.
- [ ] Don't commit crawled data (`data/` is already git-ignored), `.env`, keys or model weights (`.gitignore` covers these).
- [ ] BGer judgements are public and anonymised. Still, don't store or log anything more than needed. State the data source and licence in report §4.
- [ ] "This is our own work, built during this event": no pre-existing code you don't want open-sourced [TC §6].

## E. Must run end-to-end for judges [REPO, JURY #2]

- [ ] Repo created from the template with the layout unchanged (`README.md`, `technical_report.md`, `challenge_description.md`, `LICENSE`, `src/`). The repo is **public** and stays public after the event [SUB].
- [ ] One-command start (`docker compose up` or `make run`) plus written run instructions in the technical report.
- [ ] `.env.example` is present. A judge supplies their own `LLM_API_KEY`.
- [ ] Ship a pre-crawled snapshot or a seed so the demo works without a 3-month crawl. Document how to re-crawl.
- [ ] Reproducibility section: hardware, runtime, seeds, exact commit [REPO technical_report §6].

## F. Challenge outputs Suva scores [REPO, slides]

- [ ] **Relevant Q2/2026 case list** in the format `8C_691/2024, 9C_612/2025, …`, scored by Recall/F2. Tune for **recall**: missing a case is worse than an extra one.
- [ ] Top-ranked list (repo says the **top 30** are checked) with a score and a justification for each.
- [ ] **June 2026 DE + FR summaries** of the top items (top 5 per the slides / top 10 per the repo). The French is written independently, not translated.
- [ ] UI: original documents, sortable score, triage reasoning, both summaries, "add another judgement".

## G. Submission artefacts (sprintd, one per team) [SUB, PITCH]

- [ ] GitHub repo URL (public)
- [ ] Demo video URL, **≤ 2 min**
- [ ] ZIP with **pitch deck PDF (≤ 10 slides, incl. 1 slide showing exactly how Apertus is used)** + **technical report PDF (≤ 6 pages excl. references)**. The repo also wants `TeamName_Report.pdf` in the repo root.
- [ ] Demo link in the **Demo** field of `technical_report.md`
- [ ] Tick "own work, built during this event", then **Submit** (a draft is not enough)
- [ ] Pitch: Sat 15:00, **7 min + 2 min Q&A** to Suva; finalists 5 min on the main stage at 17:30. Test your laptop and screen early.

## H. Jury criteria to address explicitly in the deck/report [JURY]

1. Purposeful use of AI: why Apertus is the right model (Swiss, multilingual DE/FR, open).
2. Technical rigour: show eval numbers (recall/F2 on the Q4/2025 + Q1/2026 labelled set, and a summary-quality check).
3. Value, cost and scalability: expert hours saved per month; cost per judgement (8B for triage, 70B for summaries).
4. Sovereign deployability: the on-prem/air-gapped story plus the Swiss cloud option (section B).
5. Implementation feasibility: Docker, plus an Azure path that matches Suva's stack (section C).
6. Pitch: a live demo of the "Monday morning" flow.

## Open questions to ask on site

1. **Organisers:** Does Azure Switzerland North (self-hosted Apertus, customer-managed keys) count as "sovereign Swiss cloud"?
2. **Suva:** Top 5 or top 10 summaries for quality scoring? Top 30 for the hit score?
3. **Suva:** May the provided sample summaries and relevant-case list be published in our public repo?
4. **Suva:** In what format should the case list and June summaries be handed in (file in the repo, or on sprintd)?
5. **Organisers:** Can judges use the Keera gateway after Saturday, or do they need their own endpoint to run it?
