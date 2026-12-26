#!/usr/bin/env bash
# Deploy AURELITH to the sirius home server (Docker: nginx serving dist/ on :4180).
#
#   scripts/deploy-sirius.sh            # pull origin/main on sirius, rebuild, restart
#   scripts/deploy-sirius.sh status     # container state + deployed commit
#   scripts/deploy-sirius.sh logs       # last container log lines
#   scripts/deploy-sirius.sh version    # the full commit that is live (empty: not known)
#   scripts/deploy-sirius.sh previous   # the commit kept for a rollback
#   scripts/deploy-sirius.sh rollback   # change places with it
#
# It deploys what is on origin/main: push first. The first deploy clones the
# repo into ~/personal/aurelith. The server only sends files; the game renders
# on each player's own GPU, so it needs none (docs/DEPLOY.md).
# Env: SIRIUS_SSH (ejs@sirius), SIRIUS_URL (http://100.94.168.122:4180),
#      AURELITH_DIR (personal/aurelith), AURELITH_REPO, AURELITH_PORT (4180),
#      EXPECT_COMMIT (deploy this commit or nothing).
# To release to production use scripts/deploy-release.sh: it checks, pushes and then calls this.
set -euo pipefail

SSH_TARGET="${SIRIUS_SSH:-ejs@sirius}"
PORT="${AURELITH_PORT:-4180}"
URL="${SIRIUS_URL:-http://100.94.168.122:${PORT}}"
REPO="${AURELITH_REPO:-git@github.com:ejsadiarin/aurelith.git}"
REMOTE_DIR="${AURELITH_DIR:-personal/aurelith}"
cmd="${1:-deploy}"

# A script for the server on standard input, its arguments after it.
# (ssh hands over one line, so each argument is quoted for the shell there.)
remote() { ssh -T -o BatchMode=yes -o ConnectTimeout=10 "$SSH_TARGET" "bash -s --$(printf ' %q' "$@")"; }

COMMIT_LABEL='{{index .Config.Labels "org.aurelith.commit"}}'

# What the page itself says it is: a commit, or nothing (versions before 2026-12-27 answer with the page).
answering() {
  local text
  text="$(curl -sf --max-time 5 -H 'Cache-Control: no-cache' "$URL/version.json" || true)"
  sed -n 's/.*"commit": *"\([0-9a-f]\{40\}\)".*/\1/p' <<<"$text" | head -n 1
}

prove() { # <commit>
  local want="$1" page
  echo "==> waiting for $URL to answer as ${want:0:7}"
  for _ in $(seq 1 60); do
    if [ "$(answering)" = "$want" ]; then
      # Read the page first: with pipefail, `curl | grep -q` fails when grep
      # stops reading early (curl gets SIGPIPE) even though the site is up.
      page="$(curl -sf --max-time 5 "$URL/" || true)"
      if [[ "$page" == *AURELITH* ]]; then
        echo "==> live: $URL/ (${want:0:7})"
        return 0
      fi
    fi
    sleep 2
  done
  echo "!! $URL does not answer as ${want:0:7}" >&2
  return 1
}

case "$cmd" in
  deploy)
    want="${EXPECT_COMMIT:-}"
    if [ -z "$want" ] && git rev-parse --git-dir >/dev/null 2>&1; then
      git fetch -q origin main || true
      ahead=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
      [ "$ahead" != "0" ] && echo "!! local HEAD is $ahead commit(s) ahead of origin/main; this deploys origin/main (push first)" >&2
    fi
    echo "==> $SSH_TARGET: pulling origin/main and rebuilding"
    out="$(mktemp)"
    trap 'rm -f "$out"' EXIT
    remote "$REMOTE_DIR" "$REPO" "$PORT" "$want" <<'SERVER' | tee "$out"
set -euo pipefail
dir="$1" repo="$2" want="${4:-}"
export AURELITH_PORT="$3"
if [ ! -d "$dir/.git" ]; then mkdir -p "$(dirname "$dir")"; git clone -q "$repo" "$dir"; fi
cd "$dir"
exec 9>.git/aurelith-deploy.lock
flock -n 9 || { echo "!! another deploy is running on this server" >&2; exit 1; }
git checkout -q main
git pull -q --ff-only origin main </dev/null
AURELITH_COMMIT="$(git rev-parse HEAD)"
export AURELITH_COMMIT
if [ -n "$want" ] && [ "$want" != "$AURELITH_COMMIT" ]; then
  echo "!! GitHub's main is ${AURELITH_COMMIT:0:7} by now, not ${want:0:7}: nothing was built" >&2
  exit 1
fi
echo "commit $AURELITH_COMMIT: $(git log -1 --format=%s)"
# The version that runs now gets a name before the build takes `latest` from it, or Docker may drop it. Only once the new one
# is built does it become the one to roll back to: a build that fails changes nothing.
was="$(docker inspect -f '{{.Image}}' aurelith 2>/dev/null || true)"
docker image rm aurelith:standby >/dev/null 2>&1 || true
if [ -n "$was" ]; then docker tag "$was" aurelith:standby || was=""; fi
docker compose build </dev/null
if [ -n "$was" ]; then
  [ "$(docker image inspect -f '{{index .Config.Labels "org.aurelith.commit"}}' aurelith:standby)" = "$AURELITH_COMMIT" ] || docker tag aurelith:standby aurelith:previous
  docker image rm aurelith:standby >/dev/null
fi
docker compose up -d --no-build --remove-orphans </dev/null
# Only AURELITH's own superseded images.
docker image prune -f --filter label=org.aurelith.app=1 >/dev/null
SERVER
    prove "$(sed -n 's/^commit \([0-9a-f]\{40\}\):.*/\1/p' "$out")"
    ;;
  version)
    on="$(answering)"
    # Before the page could say it, the server's checkout did.
    [ -n "$on" ] || on="$(remote "$REMOTE_DIR" <<<'cd "$1" 2>/dev/null && git rev-parse HEAD || true')"
    echo "$on"
    ;;
  previous)
    remote "$COMMIT_LABEL" <<<'docker image inspect aurelith:previous >/dev/null 2>&1 || exit 1; docker image inspect -f "$1" aurelith:previous'
    ;;
  rollback)
    echo "==> $SSH_TARGET: back to the version before"
    back="$(remote "$REMOTE_DIR" "$PORT" "$COMMIT_LABEL" <<'SERVER'
set -euo pipefail
cd "$1"
export AURELITH_PORT="$2"
exec 9>.git/aurelith-deploy.lock
flock -n 9 || { echo "!! a deploy is running on this server" >&2; exit 1; }
old="$(docker image inspect -f '{{.Id}}' aurelith:previous 2>/dev/null)" || { echo "!! no earlier version is kept here" >&2; exit 1; }
now="$(docker inspect -f '{{.Image}}' aurelith)"
docker tag "$now" aurelith:standby
docker tag "$old" aurelith:latest
docker tag aurelith:standby aurelith:previous
docker image rm aurelith:standby >/dev/null
docker compose up -d --no-build --force-recreate </dev/null >&2
docker image inspect -f "$3" aurelith:latest
SERVER
)"
    if [ -n "$back" ]; then prove "$back"; else echo "==> back; that version is too old to say which it is" && curl -sf --max-time 10 --retry 10 --retry-connrefused --retry-delay 2 -o /dev/null "$URL/"; fi
    ;;
  status)
    remote "$REMOTE_DIR" <<<'cd "$1" 2>/dev/null && echo "HEAD $(git rev-parse --short HEAD)" && docker compose ps --format "{{.Name}} {{.Status}}" || echo "not deployed"'
    curl -s -o /dev/null --max-time 5 -w "HTTP %{http_code} $URL/\n" "$URL/" || true
    ;;
  logs)
    remote "$REMOTE_DIR" <<<'cd "$1" && docker compose logs --tail 50'
    ;;
  *)
    echo "usage: $0 [deploy|status|logs|version|previous|rollback]" >&2
    exit 2
    ;;
esac
