#!/usr/bin/env bash
# Deploy AURELITH to the sirius home server (Docker, nginx on :4180).
#
#   scripts/deploy-sirius.sh            # pull origin/main on sirius, rebuild, restart
#   scripts/deploy-sirius.sh status     # container state + served commit
#   scripts/deploy-sirius.sh logs       # last container log lines
#
# Env: SIRIUS_SSH (default ejs@sirius), SIRIUS_DIR (~/personal/aurelith),
#      SIRIUS_URL (http://100.94.168.122:4180), AURELITH_PORT (4180).
# It deploys what is on origin/main: push first. The server only serves files;
# the game renders on each player's own GPU, so sirius needs none.
set -euo pipefail

SSH_TARGET="${SIRIUS_SSH:-ejs@sirius}"
REMOTE_DIR="${SIRIUS_DIR:-~/personal/aurelith}"
PORT="${AURELITH_PORT:-4180}"
URL="${SIRIUS_URL:-http://100.94.168.122:${PORT}}"
cmd="${1:-deploy}"

remote() { ssh -o BatchMode=yes -o ConnectTimeout=10 "$SSH_TARGET" "$@"; }

case "$cmd" in
  deploy)
    if git rev-parse --git-dir >/dev/null 2>&1; then
      git fetch -q origin main || true
      ahead=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
      if [ "$ahead" != "0" ]; then
        echo "!! local HEAD is $ahead commit(s) ahead of origin/main; sirius deploys origin/main (push first)" >&2
      fi
    fi
    echo "==> sirius: pulling origin/main and rebuilding"
    remote "set -euo pipefail
      cd $REMOTE_DIR
      git checkout -q main
      git pull -q --ff-only origin main
      echo \"commit \$(git rev-parse --short HEAD): \$(git log -1 --format=%s)\"
      AURELITH_PORT=$PORT docker compose up -d --build --remove-orphans
      docker image prune -f >/dev/null"
    echo "==> waiting for $URL"
    for _ in $(seq 1 60); do
      if curl -sf "$URL/" | grep -q AURELITH; then
        echo "==> live: $URL/"
        exit 0
      fi
      sleep 2
    done
    echo "!! $URL did not answer with the game" >&2
    exit 1
    ;;
  status)
    remote "cd $REMOTE_DIR && echo \"HEAD \$(git rev-parse --short HEAD)\" && docker compose ps"
    curl -s -o /dev/null -w "HTTP %{http_code} $URL/\n" "$URL/" || true
    ;;
  logs)
    remote "cd $REMOTE_DIR && docker compose logs --tail 50"
    ;;
  *)
    echo "usage: $0 [deploy|status|logs]" >&2
    exit 2
    ;;
esac
