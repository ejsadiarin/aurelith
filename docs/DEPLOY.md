# Deploying AURELITH

AURELITH is a static web app. The server only sends files (HTML, JS, WASM, models, audio). Each player's browser renders the game on **their own** GPU, so the server needs no GPU, and the way it is hosted (native or container) has no effect on frame rate. It only affects how fast the page loads.

| Where | What | How |
| --- | --- | --- |
| Laptop (dev box), `100.117.44.99` | `:4180` production preview, `:5173` Vite dev (HMR) | `scripts/deploy.sh all` (native Node, no container) |
| sirius home server, `100.94.168.122` | `:4180` production | `scripts/deploy-sirius.sh` (Docker: nginx serving `dist/`) |

## sirius (Docker)

```sh
git push origin main            # sirius deploys origin/main
scripts/deploy-sirius.sh        # ssh ejs@sirius: git pull --ff-only, docker compose up -d --build
scripts/deploy-sirius.sh status # container state and the deployed commit
scripts/deploy-sirius.sh logs
```

What runs:
- `Dockerfile`: `node:22-alpine` runs `npm ci && npm run build`, then `nginx:alpine` serves `dist/`.
- `deploy/nginx.conf` sets the caching and compression:
  - gzip on text, JS, JSON and WASM.
  - The hashed bundle files (`/assets/name-XXXXXXXX.js|css|wasm`) are cached for a year as immutable.
  - `index.html` is always revalidated, so a new deploy shows up on the next reload.
  - Everything else is cached for an hour.
- `compose.yaml` runs it as the `aurelith` container on `${AURELITH_PORT:-4180}`, with `restart: unless-stopped`, so it comes back after a reboot.

Settings (environment variables): `SIRIUS_SSH` (default `ejs@sirius`), `SIRIUS_DIR` (default `~/personal/aurelith`), `SIRIUS_URL`, `AURELITH_PORT`.

The pull is `--ff-only`. If someone edits the checkout on sirius, the deploy stops instead of discarding the edits.

## Why a container on sirius, not on the laptop

- **sirius:** nginx in a container is a real production server: compression, cache headers, a health check and restart on reboot. `vite preview` is meant for local checks, and Docker was already installed there.
- **Laptop:** it keeps the native `vite preview` and dev server, because the agent's test harness drives them and HMR needs the dev server.
