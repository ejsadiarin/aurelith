#!/usr/bin/env bash
# The official way to release AURELITH to production (the homelab server), for people and agents alike.
#
#   scripts/deploy-release.sh              look, show what would go live, ask, check, push, deploy, prove it
#   scripts/deploy-release.sh --yes        the same without the question (agents, after the owner's yes)
#   scripts/deploy-release.sh --fast       only when the owner asks for it: no unit tests, no smoke test (the build stays)
#   scripts/deploy-release.sh --dry-run    only look and show; changes nothing
#   scripts/deploy-release.sh status       this computer, GitHub and the live game, side by side
#   scripts/deploy-release.sh rollback     bring back the version that was live before (again: undo that)
#
# It releases the local `main` of the main checkout, wherever it is called from. Merging into `main` comes first, and so does
# the checks the change needs (`npm run gates -- --base origin/main`): here only the build, the unit tests and the smoke test run once more.
# Safe to repeat: what is already done is skipped, nothing is ever forced, a failed build leaves the live game as it is.
# Needs: SSH to the homelab with a key (no password is ever asked for), push rights on GitHub.
set -euo pipefail

say() { printf '==> %s\n' "$*"; }
stop() { printf '!! %s\n' "$*" >&2; exit 1; }
usage() { sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

cmd=release yes=0 dry=0 fast=0
for arg in "$@"; do
  case "$arg" in
    release|status|rollback) cmd="$arg" ;;
    -y|--yes) yes=1 ;;
    -n|--dry-run) dry=1 ;;
    --fast) fast=1 ;;
    -h|--help|help) usage; exit 0 ;;
    *) usage >&2; printf '\nunknown: %s\n' "$arg" >&2; exit 2 ;;
  esac
done

for tool in git ssh curl npm flock; do command -v "$tool" >/dev/null || stop "$tool is missing: install it first"; done
cd "$(dirname "${BASH_SOURCE[0]}")"
# The first worktree git lists is the main checkout.
MAIN="$(git worktree list --porcelain | sed -n '1s/^worktree //p')"
cd "$MAIN"
HOMELAB="$MAIN/scripts/deploy-homelab.sh"
short() { if [ -n "${1:-}" ]; then git rev-parse --short "$1" 2>/dev/null || printf '%.7s' "$1"; else printf 'unknown'; fi; }
live() { "$HOMELAB" version; }

ask() {
  [ "$yes" = 1 ] && return 0
  [ -t 0 ] || stop "nobody here to answer: run it in a terminal, or add --yes"
  local answer
  read -r -p "$1 [y/N] " answer
  case "$answer" in y|Y|yes|Yes|YES) ;; *) say "nothing was changed"; exit 0 ;; esac
}

one_at_a_time() {
  exec 9>"$(git rev-parse --path-format=absolute --git-common-dir)/aurelith-release.lock"
  flock -n 9 || stop "another release is running on this computer"
}

fetch() { git fetch -q origin main || stop "GitHub can't be reached (git fetch origin main)"; }

case "$cmd" in
  status)
    fetch
    printf 'this computer  %s\n' "$(git log -1 --format='%h %s' main)"
    printf 'GitHub         %s\n' "$(git log -1 --format='%h %s' origin/main)"
    on="$(live)" || stop "the homelab can't be reached"
    printf 'live           %s\n' "$(git log -1 --format='%h %s' "$on" 2>/dev/null || printf '%s' "${on:-unknown}")"
    "$HOMELAB" status
    exit 0
    ;;
  rollback)
    one_at_a_time
    on="$(live)" || stop "the homelab can't be reached"
    back="$("$HOMELAB" previous)" || stop "there is no earlier version kept on the homelab"
    say "live now: $(short "$on")   would come back: $(short "$back") $(git log -1 --format=%s "$back" 2>/dev/null || true)"
    [ "$dry" = 1 ] && exit 0
    ask "Go back to it?"
    "$HOMELAB" rollback
    say "GitHub's main is unchanged: fix it there, or the next release brings the same version again"
    exit 0
    ;;
esac

# ---------------------------------------------------------------- 1. look
one_at_a_time
[ "$(git branch --show-current)" = main ] || stop "$MAIN is not on main (git checkout main)"
# What is built and tested here must be what is released. Changed pictures in docs/shots are nobody's business but the owner's.
loose="$(git status --porcelain --untracked-files=no -- . ':!docs/shots'; git status --porcelain -- src public tests index.html | grep '^??' || true)"
[ -z "$loose" ] || stop "$(printf 'these changes are not committed, so they would be tested but not released:\n%s' "$loose")"
fetch
sha="$(git rev-parse main)"
behind="$(git rev-list --count main..origin/main)"
ahead="$(git rev-list --count origin/main..main)"
if [ "$behind" != 0 ]; then
  if [ "$ahead" = 0 ]; then stop "GitHub has $behind newer commit(s): git merge --ff-only origin/main, then again"
  else stop "main and GitHub have gone different ways ($ahead here, $behind there): git merge origin/main, check, then again"; fi
fi
on="$(live)" || stop "the homelab can't be reached over SSH (try: ssh ${HOMELAB_SSH:-homelab})"

# ---------------------------------------------------------------- 2. show and ask
say "live now: $(short "$on")   this release: $(short "$sha")"
if [ "$on" = "$sha" ] && [ "$ahead" = 0 ]; then
  say "already live, nothing to do"
  exit 0
fi
if [ -n "$on" ] && git merge-base --is-ancestor "$on" "$sha" 2>/dev/null; then
  # Not `| head`: it closes the pipe on a long list, and pipefail ends the script without a word.
  git log -n 30 --format='      %h %s' "$on..$sha"
elif [ -n "$on" ]; then
  say "careful: the live version is not part of this one"
fi
[ "$ahead" = 0 ] || say "$ahead commit(s) will be pushed to GitHub"
if [ "$dry" = 1 ]; then say "dry run: nothing was changed"; exit 0; fi
ask "Release this?"

# ---------------------------------------------------------------- 3. check
mkdir -p .logs
passed=.logs/release-checked
if [ "$(cat "$passed" 2>/dev/null || true)" = "$sha" ]; then
  say "build, unit tests and smoke test have passed for this version"
else
  if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then say "installing packages"; npm ci --no-audit --no-fund; fi
  check() {
    say "$1"
    npm run "$2" >".logs/release-$2.log" 2>&1 || { tail -n 30 ".logs/release-$2.log" >&2; stop "$1 failed, nothing was released (.logs/release-$2.log)"; }
  }
  check "build" build
  if [ "$fast" = 1 ]; then say "--fast: unit tests and smoke test are left out"
  else
    check "unit tests" test
    SMOKE_GPU="${SMOKE_GPU:-1}" check "smoke test (about a minute and a half)" smoke
  fi
  [ "$(git rev-parse main)" = "$sha" ] || stop "main has moved while it was checked: run it again"
  [ "$fast" = 1 ] || echo "$sha" >"$passed"
fi

# ---------------------------------------------------------------- 4. push: this commit, never by force
if [ "$ahead" != 0 ]; then
  say "pushing to GitHub"
  git push -q origin "$sha:refs/heads/main" || stop "GitHub did not take it; nothing was released"
  git fetch -q origin main || true
fi

# ---------------------------------------------------------------- 5. deploy, and prove that this very version answers
EXPECT_COMMIT="$sha" "$HOMELAB" deploy || stop "not released. GitHub has the version already; once the cause is gone, run this again"
say "released $(short "$sha"). Back to the one before: scripts/deploy-release.sh rollback"
