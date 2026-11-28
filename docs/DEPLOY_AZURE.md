# Azure deployment (demo)

Both repos deploy automatically: **every push to `main` redeploys** (GitHub Actions →
`.github/workflows/deploy.yml` in each repo). Pushes to other branches do not deploy.
Manual redeploy: GitHub → Actions → *Deploy to Azure* → *Run workflow*.

| | URL |
|---|---|
| App (frontend) | https://iudicatum.whiteisland-2c7c3ee1.switzerlandnorth.azurecontainerapps.io |
| API (+ backend's built-in UI) | https://urteilsradar-api.whiteisland-2c7c3ee1.switzerlandnorth.azurecontainerapps.io |

## Resources

Subscription *Azure subscription 1*, resource group **`zuri-apertus-rg`**, region **Switzerland North**.

| Resource | Name | Notes |
|---|---|---|
| Container registry | `zuriapertussnnbi` | images `urteilsradar-api:<sha>`, `urteilsradar-web:<sha>` (the frontend image keeps its name) |
| Container Apps environment | `zuri-apertus-env` | logs in Log Analytics `workspace-zuriapertusrgwC4C` |
| Container app (backend) | `urteilsradar-api` | port 8000, **exactly 1 replica** (SQLite + daily scheduler), 1 CPU / 2 GiB |
| Container app (frontend) | `iudicatum` | port 3000, 1–2 replicas; forwards `/api/*` to the backend (`URTEILSRADAR_API_URL`); pulls from ACR with its system identity (`AcrPull`, granted once by an Owner). Replaced `urteilsradar-web` on 28.11. |
| Storage account / file share | `zuriapertussnnbi` / `urteilsradar-data` | mounted at `/mnt/data` in the backend: SQLite DB and outputs survive redeploys |
| Deploy identity | Entra app `zuri-apertus-github-deploy` | OIDC federated credentials for `HackApertus-Zurich/{backend,frontend}` `main` only; Contributor on this resource group only |

## Backend settings

Set as container-app env vars (`DATA_DIR=/mnt/data`, `OUTPUTS_DIR=/mnt/data/outputs`,
`SQLITE_JOURNAL_MODE=DELETE`, `TZ=Europe/Zurich`, `LLM_NAME`, `LLM_BASE_URL`). The model key is the
secret `llm-api-key`. To set or rotate it:

```bash
az containerapp secret set -g zuri-apertus-rg -n urteilsradar-api --secrets llm-api-key=<KEERA_KEY>
az containerapp revision restart -g zuri-apertus-rg -n urteilsradar-api \
  --revision $(az containerapp show -g zuri-apertus-rg -n urteilsradar-api --query properties.latestRevisionName -o tsv)
```

Change another setting (e.g. a smaller triage model):

```bash
az containerapp update -g zuri-apertus-rg -n urteilsradar-api --set-env-vars LLM_TRIAGE_NAME=apertus-v1-5-8b
```

Logs: `az containerapp logs show -g zuri-apertus-rg -n urteilsradar-api --follow`

## Data snapshot and database on every deploy

The deploy sets three env vars on the backend:

- `LOCAL_DB_DIR=/tmp/urteilsradar-db`: on start the app copies `/mnt/data/urteilsradar.sqlite` to local
  disk and works on that copy. It writes the copy back to the share every `DB_SYNC_SECONDS` (60) when
  something changed, and on shutdown. Reason: SQLite reads straight from Azure Files were so slow
  (50-80 s for `/api/kpi` on the 120 MB snapshot) that every request queued and the API timed out.
- `SEED_AUTO_REPLACE=1`: next to the DB, `urteilsradar.sqlite.seed-sha256` records which
  `data/seed/urteilsradar.sqlite.gz` it came from. If a push to `main` brings a different snapshot,
  the new container renames the DB to `urteilsradar.sqlite.bak-<UTC time>` (kept on the share) and
  unpacks the new snapshot. Reviews and edits made in the deployed app since the last snapshot are
  in that backup, not in the new DB.
- The health check waits for the new revision, then requires `/api/kpi` to show Q2 2026 rulings,
  scores and Suva-listed cases. An empty database fails the deploy.

To force a reseed without a new snapshot, delete `urteilsradar.sqlite.seed-sha256` on the file share
(Portal → storage account `zuriapertussnnbi` → file share `urteilsradar-data`) and restart the revision.

## Limitations

- **SQLite with one replica.** The backend must stay at exactly 1 replica. During a redeploy the old
  and new container overlap for about a minute; writes made in the old one in that minute can be lost.
  The old container never overwrites a newer snapshot (it checks the marker before syncing). For
  production, use Azure Database for PostgreSQL behind `store.py`.
- **Public, no login.** Anyone with the URL can start crawl, triage or summary jobs, which use model
  credits. Keep the URLs within the team and jury, or add Container Apps authentication / IP
  restrictions.
- **Sovereignty.** This Azure deployment is the "easy to transfer to Azure" bonus (see
  `docs/DEPLOYMENT.md`). The model runs at CSCS via the Keera gateway, not on Azure; no Azure AI
  services are used.
