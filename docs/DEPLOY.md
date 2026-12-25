# Deploying AURELITH

AURELITH is a static web app. The server only sends files (HTML, JS, WASM, models, audio). Each player's browser renders the game on **their own** GPU, so the server needs no GPU, and the way it is hosted (native or container) has no effect on frame rate. It only affects how fast the page loads.

| Where | What | How |
| --- | --- | --- |
| **orion**: the laptop, Fedora 44, native Linux (dev box), `100.119.212.55` | `:4180` production preview, `:5173` Vite dev (HMR), reachable over the tailnet | `scripts/deploy.sh all` (native Node, no container) |
| **absolute**: the Windows box, WSL2 (dev box), `100.93.180.107` | `:4180` production preview, `:5173` Vite dev (HMR), reachable inside WSL only | `scripts/deploy.sh all` (native Node, no container) |
| **sirius**, `100.94.168.122` | `:4180` production | `scripts/deploy-sirius.sh` (Docker: nginx serving `dist/`) |

**Production is homelab** (`100.117.44.99`, :4180) since 2026-12-22: `scripts/deploy-homelab.sh`, the same steps as sirius below with homelab's
address. Sirius is paused while the owner moves homelab's services to k3s there. Homelab is also a k3s worker; AURELITH stays a plain Docker
Compose project beside its other containers, on its own port. When k3s takes over, the same image can run as a Deployment.

**Order:** worktree → local `main` → `git push origin main` → `scripts/deploy-homelab.sh`. See *Release flow* in `AGENTS.md`.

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

The first deploy clones the repo into `~/personal/aurelith`. Old AURELITH images are pruned by label (`org.aurelith.app`); nothing else on the host is touched.

sirius's IPv6 route to the npm registry is broken and its link is slow, so the image runs `npm ci` over IPv4 with 4 sockets and an npm cache mount.

Settings (environment variables): `SIRIUS_SSH` (default `ejs@sirius`), `SIRIUS_URL`, `AURELITH_DIR` (default `personal/aurelith`), `AURELITH_REPO`, `AURELITH_PORT`.

The pull is `--ff-only`. If someone edits the checkout on a server, the deploy stops instead of discarding the edits.

## Why a container on sirius, not on the dev boxes

- **sirius:** nginx in a container is a real production server: compression, cache headers, a health check and restart on reboot. `vite preview` is meant for local checks, and Docker was already installed there.
- **Dev boxes (orion, absolute):** they keep the native `vite preview` and dev server, because the agent's test harness drives them and HMR needs the dev server.
- **orion** is native Linux: its servers listen on every interface and Fedora's firewalld allows ports 1025–65535, so other tailnet devices can play `http://100.119.212.55:4180` (preview) or `:5173` (dev, HMR) directly.
- **absolute:** under WSL's default NAT networking, its servers answer only inside WSL; its tailnet address (`100.93.180.107`) doesn't forward to them. To play the dev server from another device, switch WSL to mirrored networking (`networkingMode=mirrored` in `%UserProfile%\.wslconfig`, then `wsl --shutdown`) or add a Windows `netsh interface portproxy` rule.
