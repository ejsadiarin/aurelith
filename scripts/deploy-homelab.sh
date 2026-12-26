#!/usr/bin/env bash
# Deploy AURELITH to the homelab server (Docker, :4180): deploy-sirius.sh with homelab's address.
# The host is also a k3s worker; this stays a plain Docker Compose project beside its other containers.
#   scripts/deploy-homelab.sh [deploy|status|logs|version|previous|rollback]
# To release, use scripts/deploy-release.sh: it checks and pushes first, then calls this.
set -euo pipefail
export SIRIUS_SSH="${HOMELAB_SSH:-homelab}"
export SIRIUS_URL="${HOMELAB_URL:-http://100.117.44.99:${AURELITH_PORT:-4180}}"
exec "$(dirname "${BASH_SOURCE[0]}")/deploy-sirius.sh" "$@"
