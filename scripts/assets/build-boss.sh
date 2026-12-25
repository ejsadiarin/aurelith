#!/usr/bin/env bash
# A boss's body: Blender → raw GLB → public/assets/models/boss/<name>.glb
#   scripts/assets/build-boss.sh [warden|blade]   (the Hollow Warden #152, the Faceless Blade #161)
set -euo pipefail
cd "$(dirname "$0")/../.."
name="${1:-warden}"
raw=".cache/assets-src/blender/$name.glb"
mkdir -p "$(dirname "$raw")" public/assets/models/boss
"${BLENDER:-blender}" -b --python-exit-code 1 -P assets-src/blender/boss/$name.py -- "$PWD/$raw" 2>&1 | grep -E "^($name|body|armour|sword|head)|Error|line [0-9]"
/usr/bin/node --import tsx scripts/assets/optimize.ts "$raw" public/assets/models/boss/$name.glb --keep-attributes 2>&1 | tail -1
