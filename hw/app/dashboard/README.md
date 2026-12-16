# app/dashboard

Entry points kept here to match the required repository layout. Each script only calls the existing implementation named in its header, so the code that runs on the GPU host is not duplicated.

| Script | Runs |
|---|---|
| `capture.sh` | On the local machine: capture the dashboard 1280x720 JPEG q70 every 20 s (implementation: ai/loadgen/dashboard_capture.py · page: ai/loadgen/dashboard.html) |
| `status.sh` | On the rented host: JSON snapshot for the dashboard (implementation: ai/loadgen/dashboard_status.py) |
