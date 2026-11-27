# Azure deployment (demo)

Both repos deploy automatically: **every push to `main` redeploys** (GitHub Actions →
`.github/workflows/deploy.yml` in each repo). Pushes to other branches do not deploy.
Manual redeploy: GitHub → Actions → *Deploy to Azure* → *Run workflow*.

| | URL |
|---|---|
| App (frontend) | https://urteilsradar-web.whiteisland-2c7c3ee1.switzerlandnorth.azurecontainerapps.io |
| API (+ backend's built-in UI) | https://urteilsradar-api.whiteisland-2c7c3ee1.switzerlandnorth.azurecontainerapps.io |

## Resources

Subscription *Azure subscription 1*, resource group **`zuri-apertus-rg`**, region **Switzerland North**.

| Resource | Name | Notes |
|---|---|---|
| Container registry | `zuriapertussnnbi` | images `urteilsradar-api:<sha>`, `urteilsradar-web:<sha>` |
| Container Apps environment | `zuri-apertus-env` | logs in Log Analytics `workspace-zuriapertusrgwC4C` |
| Container app (backend) | `urteilsradar-api` | port 8000, **exactly 1 replica** (SQLite + daily scheduler), 1 CPU / 2 GiB |
| Container app (frontend) | `urteilsradar-web` | port 3000, 1–2 replicas; forwards `/api/*` to the backend (`URTEILSRADAR_API_URL`) |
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

## Limitations

- **SQLite on Azure Files.** It works with one replica, `SQLITE_JOURNAL_MODE=DELETE` and the `nobrl`
  mount option. During a redeploy or restart the old and new container overlap for about a minute
  on the same DB file. Don't start jobs or change settings while a deploy is running. For
  production, use Azure Database for PostgreSQL behind `store.py`.
- **Public, no login.** Anyone with the URL can start crawl, triage or summary jobs, which use model
  credits. Keep the URLs within the team and jury, or add Container Apps authentication / IP
  restrictions.
- **Sovereignty.** This Azure deployment is the "easy to transfer to Azure" bonus (see
  `docs/DEPLOYMENT.md`). The model runs at CSCS via the Keera gateway, not on Azure; no Azure AI
  services are used.
