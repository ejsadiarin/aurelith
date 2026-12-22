#!/usr/bin/env bash
# AURELITH tailnet deploy helper. Usage: scripts/deploy.sh <prod|dev|all|status>
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Vite 7 needs Node >= 20.19 (its worker bundling uses crypto.hash). A
# non-interactive SSH shell may only see an older system node: prefer the
# newest nvm install when there is one.
for nvm_dir in "${NVM_DIR:-}" "$HOME/.config/nvm" "$HOME/.nvm"; do
  [ -n "$nvm_dir" ] && [ -d "$nvm_dir/versions/node" ] || continue
  newest="$(ls -1 "$nvm_dir/versions/node" | sort -V | tail -n1)"
  if [ -n "$newest" ] && [ -x "$nvm_dir/versions/node/$newest/bin/node" ]; then
    export PATH="$nvm_dir/versions/node/$newest/bin:$PATH"
    break
  fi
done

# This machine's own tailnet address: tailscale in Linux (native on orion), else
# the Windows client when running under WSL (the Windows box "absolute"). Under WSL's NAT
# networking the servers listen inside WSL only, so that address does not
# reach them from other devices; the tailnet deploy is sirius
# (scripts/deploy-sirius.sh, docs/DEPLOY.md). No fallback address: 127.0.0.1.
TAILSCALE_IP="$(tailscale ip -4 2>/dev/null | head -n1 || true)"
if [ -z "$TAILSCALE_IP" ] && [ -x "/mnt/c/Program Files/Tailscale/tailscale.exe" ]; then
  TAILSCALE_IP="$("/mnt/c/Program Files/Tailscale/tailscale.exe" ip -4 2>/dev/null | tr -d '\r' | head -n1 || true)"
fi
TAILSCALE_IP="${TAILSCALE_IP:-127.0.0.1}"
LOG_DIR="$ROOT/.logs"
mkdir -p "$LOG_DIR"

PROD_PORT=4180
DEV_PORT=5173

port_pids() {
  local port="$1"
  if command -v fuser >/dev/null 2>&1; then
    fuser "${port}/tcp" 2>/dev/null | tr -s ' ' '\n' | sed '/^$/d' || true
  elif command -v lsof >/dev/null 2>&1; then
    lsof -ti:"${port}" 2>/dev/null || true
  fi
}

port_busy() {
  ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${1}\$"
}

kill_port() {
  local port="$1"
  local pids
  pids="$(port_pids "$port")"
  if [ -n "$pids" ]; then
    echo "  stopping listener(s) on :$port ($pids)"
    # shellcheck disable=SC2086
    kill $pids 2>/dev/null || true
  fi
  local i
  for i in $(seq 1 50); do
    port_busy "$port" || return 0
    sleep 0.1
  done
  pids="$(port_pids "$port")"
  if [ -n "$pids" ]; then
    echo "  force-killing $pids"
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
  fi
  for i in $(seq 1 50); do
    port_busy "$port" || return 0
    sleep 0.1
  done
  echo "ERROR: port $port is still busy" >&2
  return 1
}

wait_http() {
  local port="$1"
  local i
  for i in $(seq 1 60); do
    if curl -sf "http://127.0.0.1:${port}/" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done
  echo "ERROR: http://127.0.0.1:${port}/ did not come up within 30s" >&2
  tail -n 40 "$LOG_DIR/"*.log 2>/dev/null || true
  return 1
}

start_prod() {
  echo "==> production build"
  npm run build
  kill_port "$PROD_PORT"
  echo "==> starting preview on :$PROD_PORT"
  setsid nohup npx vite preview --host 0.0.0.0 --port "$PROD_PORT" --strictPort \
    >"$LOG_DIR/preview.log" 2>&1 </dev/null &
  wait_http "$PROD_PORT"
  echo "==> production: http://${TAILSCALE_IP}:${PROD_PORT}/ (local http://127.0.0.1:${PROD_PORT}/)"
}

start_dev() {
  kill_port "$DEV_PORT"
  echo "==> starting vite dev on :$DEV_PORT"
  setsid nohup npx vite --host 0.0.0.0 --port "$DEV_PORT" --strictPort \
    >"$LOG_DIR/dev.log" 2>&1 </dev/null &
  wait_http "$DEV_PORT"
  echo "==> dev: http://${TAILSCALE_IP}:${DEV_PORT}/ (local http://127.0.0.1:${DEV_PORT}/)"
}

http_code() {
  local port="$1"
  curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:${port}/" 2>/dev/null || true
}

status() {
  echo "AURELITH deploy status — tailnet ${TAILSCALE_IP}"
  printf '%-8s %-6s %-8s %-8s %s\n' SERVICE PORT PID HTTP URL
  local port pids pid code url
  for port in "$PROD_PORT" "$DEV_PORT"; do
    pids="$(port_pids "$port" | tr '\n' ' ' | sed 's/ *$//')"
    pid="${pids:-—}"
    code="$(http_code "$port")"
    [ -n "$code" ] || code="—"
    if [ "$port" = "$PROD_PORT" ]; then
      url="http://${TAILSCALE_IP}:${PROD_PORT}/"
      printf '%-8s %-6s %-8s %-8s %s\n' prod "$port" "$pid" "$code" "$url"
    else
      url="http://${TAILSCALE_IP}:${DEV_PORT}/"
      printf '%-8s %-6s %-8s %-8s %s\n' dev "$port" "$pid" "$code" "$url"
    fi
  done
  echo "HEAD $(git rev-parse --short HEAD) ($(git branch --show-current))"
  for port in "$PROD_PORT" "$DEV_PORT"; do
    if curl -sf --max-time 3 "http://127.0.0.1:${port}/" 2>/dev/null | grep -q AURELITH; then
      echo "  :$port serves AURELITH"
    else
      echo "  :$port does NOT serve AURELITH"
    fi
  done
}

case "${1:-status}" in
  prod) start_prod ;;
  dev) start_dev ;;
  all) start_prod; start_dev ;;
  status) status ;;
  *)
    echo "usage: $0 <prod|dev|all|status>" >&2
    exit 2
    ;;
esac
