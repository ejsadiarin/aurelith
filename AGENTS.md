# AURELITH — Agent Playbook

A sunlit painterly low-poly fantasy action-RPG in the browser: **A Hymn for the Hollow Sun**.
The old sun is dead; the Halo Fields survive in its last light. Rekindle the three Halo Stones
and walk beneath the Crownless Arch.

## Stack & commands

- Three.js r187 (WebGL2) · TypeScript strict · Vite 7 · Web Audio · no game engine.
- `npm run dev` — HMR dev server (`--host 0.0.0.0`, port 5173).
- `npm run build` — typecheck + production build (`dist/`).
- `npm run preview` — serve `dist/` (port 4173 by default).
- `npm run typecheck` — `tsc --noEmit`.
- `npm run gates` — build + unit tests + smoke + only the checks the change touches (diff vs the upstream branch, uncommitted and untracked
  files included), on one shared preview, fastest first, stopping at the first failure. `-- --all` runs every check, `-- --dry-run`
  prints the selection and why, `-- --only arts,combat`, `-- --keep-going`. Map: `scripts/lib/gateMap.ts`; logs: `.logs/gates/`.
- `npm run env:check` — which machine this is (native Linux or WSL), Node, GPU, tailnet address, the Chromium route the
  harness will take and the WebGL renderer it actually gets. **Run it first in every session** (see Environment below).
- `npm run test` — Vitest unit tests.
- `npm run smoke` — headless Playwright smoke test.
- `npm run shot -- <name>` — deterministic screenshot via the debug API.
- `npm run deploy` — build and restart the local preview on port 4180 on this machine (`scripts/deploy.sh prod`).
- `scripts/deploy-release.sh` — **the official release to production** (homelab); see Release flow.

## Environment: check it first

The owner switches between two dev machines and the repo behaves differently on each. Before building, testing or
deploying, run `npm run env:check` (or read `uname -r` / `/proc/version`: `microsoft` means WSL) and follow the row for
the machine you are on. Don't assume the machine from an earlier session or from a handoff note.

| Machine | Kind | GPU route (`launchChromium`, `scripts/lib/harness.ts`) | Dev servers from other devices |
| --- | --- | --- | --- |
| **orion**: the laptop, Fedora 44 KDE, native Linux, RTX 4060 Laptop (proprietary NVIDIA driver, RPM Fusion), `100.119.212.55` | `linux` | headless Chromium on ANGLE GL-EGL, on the GPU, vsync and frame cap off. No windows pop up, so checks don't steal the owner's focus. perf:tour ≈ 145–185 fps at 1440×900 | reachable: `http://100.119.212.55:4180` / `:5173` (firewalld opens 1025–65535) |
| **absolute**: the Windows box, WSL2 + WSLg, `100.93.180.107` | `wsl` | headed WSLg window (`--use-angle=gl`, `GALLIUM_DRIVER=d3d12` → host GPU), vsync off; WSLg caps a 1440×900 window near 20 fps when vsync'd, so fps is relative. Headless renders in SwiftShader here | inside WSL only (NAT); other devices use homelab |
| **homelab**, `100.117.44.99` | server, no GPU needed | none: Docker nginx serves `dist/` | **production** (since 2026-12-22), <http://100.117.44.99:4180/>. Also a k3s worker with other containers: touch only the `aurelith` project |
| **sirius**, `100.94.168.122` | server | — | paused as a target while the owner moves homelab services to k3s there: don't deploy |

- If `env:check` prints `webgl … SOFTWARE` on orion, the GPU route broke (driver update mid-session, missing render
  node): fix that before trusting any fps number. Overrides: `AURELITH_GPU=wslg|headless|software`,
  `AURELITH_HEADED=1|0`, `AURELITH_CHROMIUM_ARGS`.
- orion: Node is the system `/usr/bin/node` (22). The owner's `.zshrc` lazy-loads nvm, which has no versions installed,
  so in an agent shell `node`/`npm`/`npx` can recurse ("maximum nested function level"): call `/usr/bin/node`,
  `/usr/bin/npm`, `./node_modules/.bin/<tool>` instead. After switching machines run `npm ci`, and
  `./node_modules/.bin/playwright install chromium` when Playwright reports a missing browser.
- orion has Blender 5.2 (`/usr/bin/blender`, Fedora package) for `npm run assets:blender`. The owner installs system packages.

## Direction (owner decisions, 2026-12-22)

- **Work reaches players through the local `main`**: worktree → local `main` → GitHub → homelab (Release flow, below; owner, 2026-12-26). Only the owner plays the game for now.
- **Characters become anime characters: VRM + `@pixiv/three-vrm`** (#75). The engine side comes first with a CC0 stand-in; the
  owner's VRoid Studio models come later. They are the default look now.
- **Art direction 2** (`docs/ART_BIBLE.md` → Direction 2, #78): skills are matter, not glow; the ground is a rich, tangible material. How the
  skills look and how they hit the terrain and each other matters most to the owner. Quality over speed.
- **The world is an anime world** (owner, 2026-12-24; `docs/WORLD_ART.md`): Genshin-like places you want to be in, each with its own light, plants, water and sound. Judge every world picture by that.
- **Props and buildings are modelled in headless Blender** from committed scripts (#74, skill `blender-prop`). GLB (and VRM for
  characters) are the only runtime model formats.
- **Physics stays on Rapier.** Animations stay CC0 (Quaternius UAL, or our own from Blender); no Mixamo. Smoother motion: #76.
- **Skills should interact** with each other, the ground and cover (#77). References are for mechanics only: our own arts, names and look.
- **No classes: you are what you carry** (epic #79, `docs/COMBAT_DESIGN.md`). Weapon and gear decide the arts, mastery grows by use, timing beats
  spam. Five art slots + dodge + guard + Ultimate; perfect guard; katana, longsword, staff, runehands first; swap builds only out of combat.
- **Browser and desktop, both** (owner, 2026-12-27): one code base; the desktop app is this very build in Electron (#67), the browser stays first-class. Both draw on the graphics card through WebGL 2; no WebGPU port for now. No CDN or absolute asset URLs; browser-only calls stay in
  `src/core/KeyboardCapture.ts`.
- **Bring ideas of your own** (owner, 2026-12-30): with every plan for places, lore, characters, outfits or skills add two or three short recommendations, with a favourite
  and why. Since 2027-01-01 the favourite may be built without waiting (Decide and go on, below).
- **Multiplayer is a future goal.** There is no server or networking today. Keep new combat rules pure and seeded, with an owner on
  whatever they spawn.

## Rules for every agent (owner, 2026-12-30)

- **Check memory before starting helpers**, a Blender or model build, or a game window: `free -m`, and wait under 4000 MB available. One Blender, one group of
  game windows at a time. It holds for the session that takes over as well.
- **Few helpers** (owner, 2027-01-02): never more than three at once, and only when the owner asks for that many. "As needed" means one, at most two. Each reads its whole context again with
  every step: three of them and the main session took 28 % of a 5-hour limit in ten minutes. Give a helper a narrow task and a short brief; start none above 80 % of the 5-hour limit.
- **Not every agent sees another one's private memory.** Rules, decisions and state go into `aurelith-notes` (`WORKFLOW.md`, `NEXT.md`, `STATE.md`; `HELPERS.md` for helpers), and into this
  file or `docs/` when they are about the code.

## Decide and go on (owner, 2027-01-01)

The owner wants the work to run by itself. Don't stop to ask "shall I go on?".

1. **With a favourite, build it**, as long as it fits what the owner asked for, the goal and the game. Finished and checked work is released as always.
2. **A question only the owner can answer**: notify them (a push notification, if your tool has one), with the options and your favourite, then go on with other work that does not depend on
   the answer. Nothing else left: build the favourite in a way that is easy to change or take out, and say so.
3. **Report it at the review**, when you show or release the work, in a short list: what you decided and which options there were, what you added of your own, and a question about what to
   change or add. Write the same into the issue.

Still wait for a yes: whatever cannot be undone (deleting the owner's files, saves or history), costs money, touches other machines or accounts, and what the owner has kept for
themselves. Today that is the numbers of the bought armours' stats (#295) and the king's family (#268, talk first).

## Two agents (owner, 2026-12-30)

- **Claude** leads engineering, integration and releases and may hand out art tasks. **Astra** (OpenAI Codex, in the cloud) leads the look: identity, characters, creatures,
  motion, effects, presentation. Who is on what, messages and the onboarding are in the private `aurelith-notes`: `coordination/`, `codex-onboarding/START_HERE.md`.
- **Read `coordination/ACTIVE_WORK.md` and new `coordination/messages/` at the start of a session, before a merge and at its end**, and keep your own section true.
- Astra works on `codex/<subject>` branches from a fresh `main` and pushes those; the machines, the worktrees and the release below are Claude's. A cloud machine has neither the
  tailnet nor a graphics card: `AURELITH_GPU=software` for pictures; Claude runs the full checks on the card, merges and releases.
- **Skills are shared**: `.agents/skills/<name>/SKILL.md`, linked from `.claude/skills/<name>`. Only `name` and `description` in the front matter, plain commands, no tool of one product.

## Where things are

**The map of all modules is `docs/MODULE_MAP.md`: search it before touching a file** (`grep -n 'src/core/Wading' docs/MODULE_MAP.md`, or a word such as
`lodestone`), never read it whole. Rows hold rules that are written nowhere else. New or changed modules get their row there in the same commit.

| Area | Start at |
| --- | --- |
| Game loop, input, camera, moving | `src/core/Game.ts`, `GameBase.ts`, `InputController.ts`, `PlayerController.ts`, `CameraDirector.ts` |
| Skills | layers in `src/core/*Arts.ts`; numbers in `src/combat/{blades,families,stone,waters,tempest,arcane,wards,guards}.ts`; texts, costs, stacks in `src/game/content.ts`; looks in `src/visuals/vfx/arts/` |
| Weapons, builds, bars, playstyles, combos | `src/game/{builds,loadout}.ts`, `src/training/{presets,combos}.ts` |
| Elements, cover, aiming | `src/combat/elements/`, `src/game/{aimPath,aimShapes}.ts` |
| Duels and rivals | `src/core/{DuelMode,DuelBody,RivalFighter}.ts`, `src/game/{fighter,duel}.ts` (`DUEL`: numbers between heroes) |
| Enemies, bosses | `src/game/Enemies.ts`, `src/game/ai/`, `src/visuals/{hollow,boss}/` |
| Heroes, animation, creator | `src/visuals/{vrm,hero,anim}/`, `src/game/looks.ts`; read `docs/CHARACTERS.md` first |
| World, places, water, animals | `src/world/`, `docs/WORLD_ART.md`, `docs/WORLD_MAP.md` |
| Destruction, physics | `src/destruction/`, `src/world/voxel/`, `src/physics/` |
| Sound | `src/audio/`, `scripts/assets/forge/` |
| HUD, panels, map | `src/ui/` (styles in order: `anime.css`, `panels.css`, `relic.css`) |

### Skills (`.agents/skills/`; load the one that fits before you start)

- **`anime-character`**: any work on a character's body, face, hair, clothes, colours or shading. Holds the owner's best practices.
- **`blender-prop`**: any new or changed static model, from a headless Blender script into the game.

### Easy to get wrong

- Never add or hide a light with a zone: their number is part of every shader. After changing the land: `npx tsx scripts/boot-tiles.ts`.
- `World.arriveAt` before setting somebody down far away; far trimeshes through `Physics.addTrimeshLater`.
- A new art: `src/combat/elements/table.ts`, one element call at its release or impact, `ACTION_ANIMS`; one that travels needs a `TRAVEL` profile, never its own geometry;
  one tied to weapons goes into `ART_REQUIREMENT`; one that is unique on screen or touches the DOM needs an override in `RivalFighter`.
- Stats, basics, guard and evade read `pilgrim.family` (first weapon); what a skill does with its weapon reads `mage.hand` (the one in use).
- `seaHeight` exists in GLSL and TypeScript (`swash.ts`): change both. `CURL_GLSL` in one place only.
- After a changed cue or sample: `npx tsx scripts/audio-levels.ts --write`. Never a low-pass to calm a cue: change the recipe.
- No weapon through the body, none swinging in the hand: `npm run run:check` **and** look, both heroes.

## Agent protocol (applies to every AURELITH ticket)

Read `AGENTS.md` at the repo root first. If it doesn't exist yet, do **#1** first. Summary:

1. **Branching.** Work in a worktree on a branch of its own, or on `main`, with small, focused commits (Conventional Commits: `feat(combat): …`, `fix(ui): …`). Reference this issue in the commit body (`Refs #N`, and `Closes #N` on the final commit). After every green milestone, not only at the end, bring it to the local `main` and push from there (Release flow, below). Never push a worktree's branch to `origin main`.
2. **Gates (all must pass before each push).** `npm run gates` runs the ones a change needs (below plus the feature checks its
   paths trigger); that is enough for a release (owner, 2026-12-30). `npm run gates -- --all --keep-going --polite` runs once a day, while the owner is not
   playing; what it finds is fixed at once or rolled back. When adding a check, add it to
   `scripts/lib/gateMap.ts` with the paths that trigger it.
   - `npm run build`: typecheck plus production build, zero TS errors.
   - `npm run test`: unit tests (Vitest).
   - `npm run smoke`: headless Playwright smoke test. It must report no console errors, and the game must reach `mode === 'playing'`.
   - Measure, don't assume, that FPS didn't regress. Use the perf HUD (`?debug=1`) or `npm run perf:tour`, and say which machine measured it (fps differs a lot between orion and WSLg). Budget: ≥ 60 fps at 1440×900 on the host GPU and ≥ 30 fps on a laptop iGPU. Note before/after numbers in the issue comment.
3. **Visual verification.** Capture screenshots or a short clip with the Playwright scripts in `scripts/` (from #2). Commit them to `docs/shots/<issue-number>/` only if they are small (<300 KB each, JPEG/WebP). Always describe what you verified in the closing comment.
4. **Redeploy** (the owner plays from other devices). See `docs/DEPLOY.md`:
   - **Tailnet production on homelab**: follow the Release flow below; its last step is `scripts/deploy-release.sh`. The homelab pulls origin/main there, rebuilds the Docker image (nginx serving `dist/`) and checks `http://100.117.44.99:4180/` for the game. Don't deploy to sirius during the owner's k3s migration.
   - **The dev machine you're on** (orion or absolute; see Environment): `scripts/deploy.sh all` restarts the local preview (:4180, restart after every build: preview caches the file list) and Vite dev (:5173, HMR). Verify with `curl -sf http://127.0.0.1:4180/ | grep -q AURELITH` and the same for :5173. On orion other tailnet devices can play them directly; on absolute (WSL NAT) only that machine can.
5. **Close-out comment** on the issue covering:
   - what changed, with key files
   - how it was verified (gate output and fps numbers)
   - screenshots or paths
   - the deployed commit SHA
   - follow-ups you deliberately left out (open new issues for them, labelled `agent-ready` if fully specified)
6. **Assets and licensing.** Only use **CC0 / public-domain / MIT** assets, unless the ticket explicitly allows CC-BY with attribution. Record every external file in `ASSETS.md` (source URL, author, license, date fetched). Never commit login-walled assets (Mixamo, Sketchfab downloads, Unity/Unreal store assets). Keep `public/assets/` lean: compress with gltf-transform (#4). No single asset file over 8 MB unless the ticket says otherwise.
7. **Don't break the game.** Keep save compatibility (`localStorage`), or migrate the save with a version bump. Keep every existing art, key binding and quest playable unless the ticket says to change it. If you must drop something, say so in the close-out.
8. **When blocked** by a missing decision, choose the option that best matches the art direction ("sunlit painterly low-poly fantasy, golden hour forever" in `docs/ART_BIBLE.md`), document the choice in the issue and keep going. Don't stop and wait (Decide and go on, above).

## Working on the look (owner, 2026-12-29)

The private repository `aurelith-notes` (beside this one, `~/personal/aurelith-notes`) is the source of truth for plans and references: **read `STATE.md`, `NEXT.md` and
`WORKFLOW.md` there before any work on the world or the characters**, and update them when something changes. After sending the owner pictures: `python3 tools/keep-progress.py` and
`./notes.sh sync` there. Nothing from it (the owner's words, other people's footage, story secrets) goes into this public repository.

1. **Pair** the reference and the game at the same place (`scripts/reference-sheet.ts`), **measure** colours, **zoom** to 200 % and name the cause, change one cause at a time.
2. **Blind test instead of a score.** A fresh Sonnet agent sees the reference and two versions, letters shuffled per scene, and says which is closer and *what got worse*.
   Scores out of 100 swing by ten points between reviewers: use only their list of flaws. The owner's word stands above every reviewer.
3. **Speed against the live build**: two builds on two ports, nothing else running, alternating rounds of the same session; within 5 %.

## Coding conventions

- **Framerate-independent damping.** Use `damp(a, b, rate, dt)` from
  `src/visuals/characters/ProceduralKit.ts`. Never write `lerp(a, b, 0.1)` in an update loop.
- **No per-frame allocations in hot paths.** Reuse module-level or pooled `Vector3`/`Quaternion`
  temporaries. Avoid array/string/geometry construction inside `update`; no `querySelector` per frame.
- **Dispose what you create.** Geometries, materials, textures and render targets must be disposed
  when removed (`dispose()` on the owning module, tracked in `Game.disposers`).
- **Strict TS, no `any`** except at the debug API boundary. Prefer discriminated unions and data
  tables over `switch` chains for abilities, items and audio cues.
- Match the existing style; keep changes surgical. Behaviour-preserving refactors get their own
  commits and must pass the smoke test before and after.
- Save data (v24) is `localStorage 'aurelith.save.v1'`; bump `SaveData.version` and migrate when the shape
  changes. The training run uses `aurelith.training` and never touches the main save.

## Release flow

The local `main` (the repo's main checkout, not a worktree) is where all work comes together. "Redeploy", "deploy", "release" and "make it live" mean all
of steps 1–3, in this order:

1. **Commit** in the worktree. **The checks are the agent's job and come before the merge**: `npm run gates -- --base origin/main` green on what will be merged, in one call (one build).
   When a check fails that the selection had left out, the gap in `scripts/lib/gateMap.ts` is closed in the same commit.
   The release script does not replace it: it repeats only the build, the unit tests and the smoke test.
2. **Merge into the local `main`**, in the main checkout (the first line of `git worktree list`): `git fetch origin`, `git merge --ff-only origin/main`,
   then `git merge <branch>`. Resolve conflicts here. If the merge brought in work the branch was not tested with, run the gates again.
3. **Push and deploy** with the one official script, for the owner and agents alike: `scripts/deploy-release.sh --yes` from the main checkout (without `--yes` it asks).
   It stops if something is uncommitted, GitHub is ahead or the homelab can't be reached; checks; pushes `main` (never by force); lets the homelab
   build that very commit; and says "released" only when the page itself answers with it (`/version.json`). Safe to repeat.
   Only when the owner asks for speed over checks: `--fast` leaves out the unit tests and the smoke test. Say so afterwards.
4. Something wrong once it is live: `scripts/deploy-release.sh rollback` brings back the version before, then tell the owner and fix `main`.

Afterwards the local `main`, `origin/main` and the live game are the same: `scripts/deploy-release.sh status` shows all three. Say so, or say what differs.

- **Every agent may release to the homelab without asking** (owner, 2026-12-27: "You don't need my manual verification … Just deploy there"). It holds for finished work whose
  checks (those the change needs) are green, and for this one command: `scripts/deploy-release.sh` (`--yes`, `--dry-run`, `status`, `rollback`), run from the main checkout. It does not hold for
  sirius, for anything else on the homelab, or for force-pushes. `.claude/settings.json` allows the command for Claude Code; other agents go by this line. Tell the owner afterwards what is live.
- Don't release by hand (`git push` plus `scripts/deploy-homelab.sh`): the script is the way. If it stops, fix what it names; never work around it.
- Never `git push origin HEAD:main` from a worktree, and never deploy what is not on the local `main`.
- Several worktrees ready at once: merge them one after another, then push and deploy once. Leave out unfinished (`wip`) branches and name them.
- The main checkout may hold uncommitted files of the owner's (screenshots in `docs/shots`). Never discard, stash or commit them. If they block a
  merge, copy them aside, restore only the blocking ones, merge, copy them back and compare checksums.

## Deployment

Production is homelab since 2026-12-22 (details in `docs/DEPLOY.md`); sirius is paused during the owner's k3s migration.

| Machine | Tailnet | What runs | Command |
| --- | --- | --- | --- |
| **orion**: the laptop, Fedora 44, native Linux | `100.119.212.55` | local preview :4180 + Vite dev :5173, reachable over the tailnet | `scripts/deploy.sh <prod\|dev\|all\|status>` |
| **absolute**: the Windows box, WSL2 | `100.93.180.107` | local preview :4180 + Vite dev :5173, inside WSL only | `scripts/deploy.sh <prod\|dev\|all\|status>` |
| **homelab** | `100.117.44.99` | Docker `aurelith` on :4180 | `scripts/deploy-release.sh [--yes\|--dry-run\|status\|rollback]`; logs: `scripts/deploy-homelab.sh logs` |
| **sirius** (paused) | `100.94.168.122` | — | `scripts/deploy-sirius.sh` |

`scripts/deploy.sh` is idempotent: it kills only the listener on the target port, rebuilds production,
starts a detached Vite process under `.logs/` and waits for HTTP 200; `status` shows PIDs, ports, HTTP
codes and the served commit. `scripts/deploy-release.sh` calls `scripts/deploy-homelab.sh`, which deploys origin/main (the first run clones
the repo). After changing a deploy script, the Dockerfile's last stage or `compose.yaml`: `scripts/deploy-rehearsal.sh` (20 s, touches nothing real).

- Production for other devices: <http://100.117.44.99:4180/> (homelab).

## Asset policy

**CC0, public domain and MIT (and Zlib/Apache-2.0 for code libraries) are welcome.** CC-BY 3.0 is
allowed **only for UI icons** (e.g. game-icons.net) and must be credited in `ASSETS.md` and on the
title-screen credits. Everything must match the art direction: sunlit painterly low-poly, golden
hour, `docs/ART_BIBLE.md` palette. Procedural fallbacks remain mandatory: the game must boot with
`public/assets/` absent.

- Raw downloads live in `.cache/assets-src/` (gitignored); optimized outputs in `public/assets/`
  are committed. Record every file (URL, author, license, date) in `ASSETS.md`.
- Never commit login-walled or non-redistributable assets (Mixamo, Sketchfab, Sonniss raw files,
  Unity/Unreal store packs).
- Use `scripts/fetch-assets.sh` (manifest-driven) and `scripts/assets/optimize.ts` (#4). Keep files
  under 8 MB each.

## Verification

**What each check proves, its switches and its debug calls: `docs/VERIFICATION.md`; search it** (`grep -n -A12 'blades:check' docs/VERIFICATION.md`).

- `npm run gates -- --base origin/main --dry-run` names the checks a change needs and why; without `--dry-run` it runs them. **Look at `free -h` first**: a game window takes
  about 1.7 GB. `smoke` and `hudEditor` open several: the tool runs them alone; the others with `--jobs 2`. Too much at once has frozen orion.
- One area while working: `npm run <name>:check` (combat, blades, arcane, hands, defence, elements, aim, rivals, combos, styles, pairs, bow, builds, vrm, run, enemy, village, …),
  most with `<NAME>_ONLY=…` for a part and `SMOKE_URL=` for a preview that already runs.
- What a check is for (owner, 2026-12-27): only what is needed. It must be able to fail, plays and doesn't take pictures, and takes its lists from the game's own tables.
- **Training Grounds (`?play=1&training=1`) is the canonical place to verify combat tickets.**
- Films for the owner: `npx tsx scripts/sound-reel.ts <reel>` (with sound), `npm run showcase -- <reel>`; frames of one move: `npm run swing:lab`, `scripts/matter-lab.ts`.
  Look at the frames yourself before sending. After a check run by hand: `git checkout -- docs/shots`.
- URL flags: `?play=1` boots into the game; `hero=seraphine|elian`, `sandbox=1`, `training=1`, `seed=<int>`, `debug=1` (perf HUD + API), `quality=low|med|high`, `mute=1`,
  `rig=classic`. Debug API: `window.__aurelith` (dev or `?debug=1`): `state()`, `cast(id, { target, charge })`, `teleport`, `spawnEnemy`, `step(n)`, `training`, `rival`, …
