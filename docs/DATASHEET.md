# Datasheet: Federal Supreme Court rulings and Suva labels · release v4-candidate

## Composition
- Rulings: Swiss Federal Supreme Court (all divisions), decided 1 Jul 2025 – 30 Jun 2026, full text, DE/FR/IT. Sources: entscheidsuche.ch open-data mirror (app crawler), bger.ch, and the OpenCaseLaw bulk dataset (voilaj/swiss-caselaw, CC0-1.0; 7,780 distinct rulings, SHA-pinned in the analysis repo's dataset/CATALOG.md).
- Publication dates for Apr–Jun 2026 from the court's daily lists (src/urteilsradar/reference/).
- Labels: Suva's list of relevant rulings for Q4/2025 and Q1/2026 (60 entries, 58 Federal Supreme Court rulings), and 55 Suva DE/FR summaries (incl. 23 rulings decided in Q3/2025). No explicit negatives from Suva; lawyer-confirmed negatives are collected in the app (labels table).

## Collection and processing
- Crawl delay ≥ 1 s, public sources only. Texts are court-anonymised. Case numbers normalised to `8C_691/2024`.
- Coverage is checked against the court's daily lists (`python -m urteilsradar coverage`, alert below 99%).

## Uses and limits
- Built for relevance triage and summary drafting for Suva. Labels reflect one organisation's selection and may miss relevant rulings.
- Q3/2025 positives are rulings Suva summarised, a subset of what it selected: use them for recall only.

## Privacy and sovereignty
- Rulings are anonymised by the court; lawyer comments stay in the local store. Processing runs on Apertus via the Swiss gateway or self-hosted; no data goes to closed model APIs.
