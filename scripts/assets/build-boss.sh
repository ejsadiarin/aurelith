#!/usr/bin/env bash
# The Hollow Warden (#152): Blender → raw GLB → public/assets/models/boss/warden.glb
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=".cache/assets-src/blender/warden.glb"
mkdir -p "$(dirname "$raw")" public/assets/models/boss
"${BLENDER:-blender}" -b --python-exit-code 1 -P assets-src/blender/boss/warden.py -- "$PWD/$raw" 2>&1 | grep -E "^(warden|body|armour|sword|head)|Error|line [0-9]"
/usr/bin/node --import tsx scripts/assets/optimize.ts "$raw" public/assets/models/boss/warden.glb --keep-attributes 2>&1 | tail -1
