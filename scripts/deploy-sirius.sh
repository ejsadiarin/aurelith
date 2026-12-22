#!/usr/bin/env bash
# Deploy AURELITH to the sirius home server (Docker: nginx serving dist/ on :4180).
#
#   scripts/deploy-sirius.sh            # pull origin/main on sirius, rebuild, restart
#   scripts/deploy-sirius.sh status     # container state + deployed commit
#   scripts/deploy-sirius.sh logs       # last container log lines
#
# It deploys what is on origin/main: push first. The first deploy clones the
# repo into ~/personal/aurelith. The server only sends files; the game renders
# on each player's own GPU, so it needs none (docs/DEPLOY.md).
# Env: SIRIUS_SSH (ejs@sirius), SIRIUS_URL (http://100.94.168.122:4180),
#      AURELITH_DIR (personal/aurelith), AURELITH_REPO, AURELITH_PORT (4180).
set -euo pipefail

SSH_TARGET="${SIRIUS_SSH:-ejs@sirius}"
PORT="${AURELITH_PORT:-4180}"
URL="${SIRIUS_URL:-http://100.94.168.122:${PORT}}"
REPO="${AURELITH_REPO:-git@github.com:ejsadiarin/aurelith.git}"
REMOTE_DIR="${AURELITH_DIR:-personal/aurelith}"
cmd="${1:-deploy}"

remote() { ssh -o BatchMode=yes -o ConnectTimeout=10 "$SSH_TARGET" "$@"; }

case "$cmd" in
  deploy)
    if git rev-parse --git-dir >/dev/null 2>&1; then
      git fetch -q origin main || true
      ahead=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
      [ "$ahead" != "0" ] && echo "!! local HEAD is $ahead commit(s) ahead of origin/main; this deploys origin/main (push first)" >&2
    fi
    echo "==> $SSH_TARGET: pulling origin/main and rebuilding"
    remote "set -euo pipefail
      if [ ! -d $REMOTE_DIR/.git ]; then mkdir -p \$(dirname $REMOTE_DIR); git clone -q $REPO $REMOTE_DIR; fi
      cd $REMOTE_DIR
      git checkout -q main
      git pull -q --ff-only origin main
      echo \"commit \$(git rev-parse --short HEAD): \$(git log -1 --format=%s)\"
      AURELITH_PORT=$PORT docker compose up -d --build --remove-orphans
      # Only AURELITH's own superseded images.
      docker image prune -f --filter label=org.aurelith.app=1 >/dev/null"
    echo "==> waiting for $URL"
    for _ in $(seq 1 60); do
      # Read the page first: with pipefail, `curl | grep -q` fails when grep
      # stops reading early (curl gets SIGPIPE) even though the site is up.
      page="$(curl -sf --max-time 5 "$URL/" || true)"
      if [[ "$page" == *AURELITH* ]]; then
        echo "==> live: $URL/"
        exit 0
      fi
      sleep 2
    done
    echo "!! $URL did not answer with the game" >&2
    exit 1
    ;;
  status)
    remote "cd $REMOTE_DIR 2>/dev/null && echo \"HEAD \$(git rev-parse --short HEAD)\" && docker compose ps --format '{{.Name}} {{.Status}}' || echo 'not deployed'"
    curl -s -o /dev/null --max-time 5 -w "HTTP %{http_code} $URL/\n" "$URL/" || true
    ;;
  logs)
    remote "cd $REMOTE_DIR && docker compose logs --tail 50"
    ;;
  *)
    echo "usage: $0 [deploy|status|logs]" >&2
    exit 2
    ;;
esac
