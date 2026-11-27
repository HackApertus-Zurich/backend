# Setup: keys, endpoints and sovereignty rules

## 1. Apertus inference (required): CSCS via Keera Gateway

| Item | Value |
|---|---|
| Endpoint (`LLM_BASE_URL`) | `https://gateway.keera.ch/api/v1` |
| Models (`LLM_NAME`) | `apertus-v1-5-70b`, `apertus-v1-5-70b-thinking`, `apertus-v1-5-8b`, `apertus-v1-5-8b-thinking` |
| Tool calls | Only the non-`thinking` models support them |
| Key (`LLM_API_KEY`) | Personal code, unlocked **after check-in** |

**How to get the key:** log in to [sprintd → Hack Apertus Zurich → Perks](https://app.sprintd.org/events/hack-apertus-zurich/perks) and open **"Inference support by CSCS (via Keera Gateway)"**.

The gateway is **OpenAI-compatible** (verified 27.11 with both `apertus-v1-5-70b` and `apertus-v1-5-8b`), so the `openai` Python SDK with `base_url=LLM_BASE_URL` works:

```python
from openai import OpenAI
import os
c = OpenAI(base_url=os.environ["LLM_BASE_URL"], api_key=os.environ["LLM_API_KEY"])
print(c.chat.completions.create(model=os.environ["LLM_NAME"],
      messages=[{"role": "user", "content": "Hallo"}]).choices[0].message.content)
```

> Note: `backend/.env.example` currently sets `LLM_NAME=swiss-ai/Apertus-v1.5-70B`. That is the Hugging Face name; the gateway expects `apertus-v1-5-70b`.

## 2. Hugging Face (optional)
- Models: [Apertus-v1.5-8B](https://huggingface.co/swiss-ai/Apertus-v1.5-8B), [Apertus-v1.5-70B](https://huggingface.co/swiss-ai/Apertus-v1.5-70B)
- $10 credits: sprintd **Perks** (after check-in; personal HF account; one redemption per user)
- Token: <https://huggingface.co/settings/tokens>

## 3. bger.ch (no key)
- Public data; the existing crawler is `backend/src/crawler/bger.py`.
- Daily "new decisions" list: `https://search.bger.ch/ext/eurospider/live/de/php/aza/http/index_aza.php?date=YYYYMMDD&lang=de&mode=news`
- Respect robots.txt (2 s crawl delay).
- bger.ch blocks the IP (HTTP 403) after a few hundred full-text downloads, so only
  the daily index is taken from bger.ch; full texts come from the open-data mirror
  entscheidsuche.ch (`backend/src/crawler/entscheidsuche.py`, same record format).

```bash
# 1. index of all judgements published in the period (~90 requests)
.venv/bin/python -m src.crawler.bger --start 2026-04-01 --end 2026-06-30 --stage index
# 2. full texts from entscheidsuche.ch (batched search API, a few minutes)
.venv/bin/python -m src.crawler.entscheidsuche --data data/bger_2026-04-01_2026-06-30
```

Output: `data/bger_<start>_<end>/index.jsonl` and `docs/<case>.json` (git-ignored).

## 4. Sovereignty and model rules ([source](https://hackapertus.notion.site/zurich-challenges-model-requirements))
1. **Apertus v1.5 (8B/70B) must do the core task**: triage/scoring and summarisation. Fine-tuned Apertus counts.
2. **Development:** any tool is allowed, including closed models and coding assistants.
3. **Runtime:** only Apertus plus other **open-weights** models for supporting tasks (embeddings, OCR, reranking). **No closed models or proprietary AI APIs** (OpenAI, Anthropic, Gemini…).
4. **Evaluation:** open-weights models may act as automatic judges.
5. **Infrastructure:** deployable as **on-premise**, **air-gapped** (no external network at runtime), or **sovereign Swiss cloud** (Swiss-operated, Swiss jurisdiction and data residency). State which one in `technical_report.md` §2, list external dependencies, and separate build time from runtime.
6. **Disclosure:** the report lists every model used (dev and runtime) with its version and role.

Breaking rule 1, 3, 5 or 6 makes you ineligible for awards. Bonus for Suva: easy to move to Azure.

## 5. Key dates and links
- **Submission deadline: Saturday 28.11.2026, 14:30**, submitted on sprintd. Zurich Finals start at 17:00.
- Resources: <https://hackapertus.notion.site/zurich-resources-tools>
- Getting started: <https://hackapertus.notion.site/getting-started-guide-zurich>
- Support: Discord <https://discord.com/invite/hack-apertus> · hello@hackapertus.ch
