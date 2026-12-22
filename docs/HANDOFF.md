# Handoff — 2026-12-05 (server → laptop)

> **Historical snapshot.** The machines, deploy targets and GPU notes below are out of date: the server named here
> (`100.117.44.99`, homelab) is no longer an AURELITH host, production is sirius, and the dev boxes are orion (native
> Fedora) and absolute (Windows + WSL2). Use `AGENTS.md` → "Environment: check it first" and `docs/DEPLOY.md`.

Checkpoint for a fresh agent session. Read `AGENTS.md` (`CLAUDE.md` is a symlink to it) first, then this.

## State at handoff

- `main` @ `40be2d0` — **#5 Rapier physics closed, pushed and deployed** (prod 4180 + dev 5173 on the
  server, Tailscale `100.117.44.99`). Working tree clean; nothing half-done.
- Gates at that commit: `npm run build` ✅ · `npm run test` 88/88 ✅ · `npm run smoke` PASS ✅ ·
  `npm run loco:metrics` PASS ✅ · `npm run physics:check` PASS ✅.
- Epic #29 checkboxes are the live roadmap. Closed: #1–#13, #5. Open: #14–#28, #30, #31, #32.

## Priority order (owner, 2026-12-05)

1. **#31** — skill-shot aiming (preview on key press, cast on key release; Starfall circle,
   Zoltraak line that extends while charging, dash arrows, self rings; quick-cast setting) and click
   auto-attack polish (class range ring, attack-move chase, cancel on WASD/Space/ground/other mob).
2. **#32** — own right-click and modifier keys in game (document-wide context-menu suppression,
   cancellable Ctrl/Alt/F-key combos, fullscreen + `navigator.keyboard.lock()` for Ctrl+W in
   Chromium, `beforeunload` guard).
3. Wave 3 rest, in epic order: **#18** Terrain v2 → **#21** plane slicing → **#22** fracture →
   **#23** volumetric mountains. Then Wave 4 (#19, #20, #24), Wave 5 (#14–#17, #25, #26), Wave 6
   (#27, #28 → `v2.0.0`). #30 (hero art polish) whenever convenient.

## Notes for #31 (already researched)

- Casting today: `InputController` keydown → `castSpell(spell)` (`CombatAbilities.ts` ~426) casts
  immediately at `getAimTarget()` (selected enemy for starfall/beam, else `aimPoint` = cursor ground
  point clamped to range). Charge arts (`zoltraak`, `rasengan`, `thunder`) already hold-to-charge via
  `beginCharge`/`releaseCharge`; `cleave` is a draw gesture (keep it).
- Geometry to mirror in previews: Starfall circle r 4.1 (range 22); Solar Lance line 22 m;
  Zoltraak `getAimTarget('zoltraak', charged ? 82 : 30)`, sniper when ratio ≥ 0.55; Rasengan range
  17, blast r `0.62 + ratio*1.95`; Thunder range 28 (storm ≥ 0.62); Aetherstep dash 2.8–6.6 m; Nova
  r `6.1 × novaScale` (self); Mend/Ward/Breath self. Hollow Purple is in `TidalStance.ts` ~365.
- Basic attack: `tryBasicAttack` (`CombatAbilities.ts` ~50); ranges `HERO_CLASSES.basicRange`:
  mage 13, warrior 4.8, ranger 16.5. Left-click handling: `InputController.ts` `pointerdown`.
  Movement blocking for the chase: `world.playerMover` (#5) + click-to-move stuck guard in
  `PlayerController.updateMovement`.
- Put aim shapes in a data table beside `SPELLS` (`src/game/content.ts`), not a switch chain.
- Add `step(n, { render: false })` to the debug API so physics/loco checks don't pay for rendering
  (owner asked why checks are slow — see below).

## Environment notes

- The server is a GPU-less mini PC: Playwright Chromium renders WebGL with SwiftShader at ~4 fps,
  so `smoke` / `loco:metrics` / `physics:check` each take several minutes there. Run them **one at
  a time** (parallel SwiftShader load makes smoke flake).
- **Laptop (WSL2 + WSLg, RTX 4060):** headless Chromium only gets SwiftShader, so
  `launchChromium()` auto-detects WSLg (`/dev/dxg` + `DISPLAY`) and launches **headed** with
  `--use-angle=gl`, `GALLIUM_DRIVER=d3d12` (Mesa's D3D12 Gallium driver; without it Mesa picks
  llvmpipe), vsync and the frame cap off. Renderer: `ANGLE (Microsoft Corporation, D3D12 (NVIDIA
  GeForce RTX 4060 Laptop GPU), OpenGL 4.6)`. WSLg's vsync'd present caps a 1440×900 window near
  20 fps whatever the GPU load, so fps on this route is uncapped throughput (good for before/after,
  not absolute). Overrides: `AURELITH_CHROMIUM_ARGS`, `AURELITH_HEADED=1|0`,
  `AURELITH_GPU=wslg|headless|software`. `launchChromium(true)` (smoke, hud-metrics) is still
  SwiftShader. Test windows pop up on the Windows desktop while scripts run.
- Deploys target the **server** (`scripts/deploy.sh` runs there). From another machine: push to
  `main`, then on the server `git pull && bash scripts/deploy.sh prod` (and `dev` after dependency
  changes) — or ssh in to do it. Never force-push.
- Commit trailer convention, licensing rules (CC0/MIT; CC-BY 3.0 for UI icons only; never commit
  login-walled assets; record everything in `ASSETS.md`), Game.ts < 700 lines, procedural fallbacks
  mandatory — all in `AGENTS.md`.
