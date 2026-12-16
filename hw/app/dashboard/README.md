# app/dashboard

Entry points kept here to match the required repository layout. Each script only calls the existing implementation named in its header, so the code that runs on the GPU host is not duplicated.

| Script | Runs |
|---|---|
| `agent.sh` | On the rented host: JSON of nvidia-smi + train logs + eval progress for the dashboard (implementation: ai/loadgen/live_dashboard.py agent) |
| `dashboard.sh` | Live Training Dashboard on the local machine: 1280x720 page with the Vast.ai Instances screenshot (storage state, email/balance/key blurred) + capture every 20 s + scp to the rented host (implementation: ai/loadgen/live_dashboard.py dashboard) |
