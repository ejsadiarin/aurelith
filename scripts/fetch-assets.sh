#!/usr/bin/env bash
# Idempotent asset fetcher. Sources live in scripts/assets.manifest.json.
# Raw archives are cached (gitignored) in .cache/assets-src/<id>/.
#
# Manifest entry (one per downloadable source):
#   {
#     "id": "kaykit-adventurers",
#     "source": "https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0",
#     "license": "CC0-1.0",
#     "author": "Kay Lousberg",
#     "method": "curl" | "git",
#     "url": "https://…/pack.zip",             // curl
#     "repo": "https://github.com/…",          // git
#     "files": ["path/in/archive"]             // optional: only copy these out
#   }
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
MANIFEST="scripts/assets.manifest.json"
CACHE=".cache/assets-src"

if ! command -v jq >/dev/null 2>&1; then
  echo "fetch-assets: jq is required" >&2
  exit 1
fi
if [ ! -f "$MANIFEST" ]; then
  echo "fetch-assets: missing $MANIFEST" >&2
  exit 1
fi

only="${1:-}"
count="$(jq '.assets | length' "$MANIFEST")"
echo "fetch-assets: $count entries in manifest${only:+ (filter: $only)}"

for i in $(seq 0 $((count - 1))); do
  id="$(jq -r ".assets[$i].id" "$MANIFEST")"
  if [ -n "$only" ] && [ "$only" != "$id" ]; then continue; fi
  method="$(jq -r ".assets[$i].method // \"curl\"" "$MANIFEST")"
  case "$method" in
    git)
      repo="$(jq -r ".assets[$i].repo" "$MANIFEST")"
      dest="$CACHE/$id"
      if [ -d "$dest/.git" ]; then
        echo "  [$id] git pull"
        git -C "$dest" pull --ff-only --quiet || true
      else
        echo "  [$id] git clone $repo"
        mkdir -p "$(dirname "$dest")"
        git clone --depth 1 --quiet "$repo" "$dest"
      fi
      ;;
    curl|kenney|itch|polyhaven|ambientcg)
      url="$(jq -r ".assets[$i].url // \"\"" "$MANIFEST")"
      dest="$CACHE/$id"
      if [ -z "$url" ]; then
        echo "  [$id] skip: method $method has no url (handled by a Playwright/API helper in #4)"
        continue
      fi
      file="$dest/$(basename "${url%%\?*}")"
      if [ -s "$file" ]; then
        echo "  [$id] cached $(basename "$file")"
      else
        echo "  [$id] download $url"
        mkdir -p "$dest"
        curl -fL --retry 3 --retry-delay 2 -A 'AURELITH-asset-fetch/1.0 (+CC0 game assets)' \
          -o "$file" "$url"
      fi
      ;;
    *)
      echo "  [$id] unknown method '$method'" >&2
      exit 1
      ;;
  esac
done

echo "fetch-assets: done. Raw sources in $CACHE/ (gitignored)."
echo "  Next: run the optimizer, e.g. npx tsx scripts/assets/optimize.ts <src> <dst> (#4)."
