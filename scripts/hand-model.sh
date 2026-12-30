#!/usr/bin/env bash
# The owner's own work on the base bodies in Blender (#262, docs/CHARACTERS.md):
#   scripts/hand-model.sh make seraphine   → ~/personal/aurelith-models/seraphine.blend, to sculpt, paint and dress
#   scripts/hand-model.sh take seraphine   → reads the saved .blend and builds her with it: .cache/hand-seraphine.vrm
#   scripts/hand-model.sh open seraphine   → opens the .blend
set -euo pipefail
cd "$(dirname "$0")/.."
what=${1:?make, take or open}; who=${2:?seraphine or elian}
dir=${HAND:-$HOME/personal/aurelith-models}; export HAND="$dir"; mkdir -p "$dir" .cache
sheets=${SHEETS:-$HOME/personal/aurelith-notes/references}
case $who in
  seraphine) from="$sheets/2026-12-25-seraphine-sheets"; more=(--hair pony --ears elf) ;;
  elian) from="$sheets/2026-12-26-elian-sheets"; more=(--hair buzz --ears round) ;;
  *) echo "seraphine or elian" >&2; exit 1 ;;
esac
build() { python3 -W ignore "assets-src/characters/$who.py" "$from" "$1" --base "${more[@]}"; }
case $what in
  make)
    [ -e "$dir/$who.blend" ] && { echo "$dir/$who.blend is there already and holds your work: rename it first" >&2; exit 1; }
    HAND_OUT="$dir/$who.body.npz" build /dev/null
    blender -b --python-exit-code 1 -P assets-src/characters/hand_blend.py -- make "$dir/$who.body.npz" "$dir/$who.blend" ;;
  take)
    blender -b "$dir/$who.blend" --python-exit-code 1 -P assets-src/characters/hand_blend.py -- take "$dir/$who.body.npz" "$dir/$who.hand.npz" | grep -v '^Blender\|^$'
    HAND_ON=1 build ".cache/hand-$who.vrm"
    echo "built: $PWD/.cache/hand-$who.vrm" ;;
  open) blender "$dir/$who.blend" ;;
  *) echo "make, take or open" >&2; exit 1 ;;
esac
