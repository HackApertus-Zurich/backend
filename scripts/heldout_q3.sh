#!/usr/bin/env bash
# Held-out test on Q3 2025 (23 rulings Suva summarised, never used for tuning). Needs LLM_* in .env (Apertus).
# Works on a COPY of the shipped data snapshot, so the app's data/ is untouched (the step removes the Q3 summaries from the example pool).
# Usage, from the backend repo root:  bash scripts/heldout_q3.sh [path/to/bger_2025-07_2026-06.parquet]
set -euo pipefail
cd "$(dirname "$0")/.."
PARQUET="${1:-../analysis/dataset/bger_2025-07_2026-06.parquet}"
if [ ! -f "$PARQUET" ]; then
  git clone --depth 1 -b v-bonilla https://github.com/HackApertus-Zurich/analysis ../analysis
  PARQUET=../analysis/dataset/bger_2025-07_2026-06.parquet
fi
pip install -q pandas pyarrow matplotlib
mkdir -p data_heldout
# start from the shipped data snapshot (the state all reported numbers come from), not the app's live one
[ -f data_heldout/urteilsradar.sqlite ] || gzip -dc data/seed/urteilsradar.sqlite.gz > data_heldout/urteilsradar.sqlite
export PYTHONPATH=src DATA_DIR=data_heldout OUTPUTS_DIR=outputs SQLITE_JOURNAL_MODE=DELETE
# same model as the stored Q4/Q1 triage (70B), whatever .env says about a smaller triage model
export LLM_NAME=apertus-v1-5-70b LLM_TRIAGE_NAME=
python -m urteilsradar.honest_eval heldout --parquet "$PARQUET" --llm   # ~270 Apertus calls, resumable
python -m urteilsradar.honest_eval report                              # writes outputs/honest_eval/
