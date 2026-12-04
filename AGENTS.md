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
- `npm run test` — Vitest unit tests (arrives in #2).
- `npm run smoke` — headless Playwright smoke test (arrives in #2).
- `npm run shot -- <name>` — deterministic screenshot via the debug API (arrives in #2).
- `npm run deploy` — build and restart production on port 4180.

## Module map

| Path | Responsibility |
| --- | --- |
| `src/main.ts` | boot, fonts, URL flags, failure screen |
| `src/core/Game.ts` | orchestrator: modes, update order, encounters, save; being split in #3 |
| `src/core/DetailLod.ts` | distance-based mesh LOD and shadow pruning |
| `src/visuals/Mage.ts` | hero rig, outfits, procedural posing |
| `src/visuals/Vfx.ts` | spell VFX and combat visual effects |
| `src/visuals/EnemyModels.ts` | Hollow wisp, golem and Warden models |
| `src/visuals/characters/ProceduralKit.ts` | shared rig/geometry helpers and `damp` |
| `src/world/*` | terrain, destruction, flora, ruins, crags, sky, water, atmosphere |
| `src/game/*` | content tables, classes, enemies, flight, Pilgrim stats, skills |
| `src/ui/UI.ts`, `src/ui/Minimap.ts` | DOM HUD, panels, journal, minimap |
| `src/audio/Audio.ts` | generative score and synthesized spell soundscape |
| `public/assets/*` | committed, optimized CC0 assets (see `ASSETS.md`) |
| `scripts/` | deploy, asset fetch/optimize, smoke/shot/clip harness |

## Agent protocol (applies to every AURELITH ticket)

Read `AGENTS.md` at the repo root first. If it doesn't exist yet, do **#1** first. Summary:

1. **Branching.** Work on `main` with small, focused commits (Conventional Commits: `feat(combat): …`, `fix(ui): …`). Reference this issue in the commit body (`Refs #N`, and `Closes #N` on the final commit). Push to `origin main` after every green milestone, not only at the end.
2. **Gates (all must pass before each push):**
   - `npm run build`: typecheck plus production build, zero TS errors.
   - `npm run test`: unit tests (Vitest). Only applies once #2 has landed.
   - `npm run smoke`: headless Playwright smoke test. Only applies once #2 has landed. It must report no console errors, and the game must reach `mode === 'playing'`.
   - Measure, don't assume, that FPS didn't regress. Use the perf HUD from #2 (`?debug=1`). Budget: ≥ 60 fps at 1440×900 on the host GPU and ≥ 30 fps on a laptop iGPU. Note before/after numbers in the issue comment.
3. **Visual verification.** Capture screenshots or a short clip with the Playwright scripts in `scripts/` (from #2). Commit them to `docs/shots/<issue-number>/` only if they are small (<300 KB each, JPEG/WebP). Always describe what you verified in the closing comment.
4. **Redeploy to the tailnet** (the owner plays from other devices). The host's Tailscale IP is `100.117.44.99`.
   - **Dev (HMR), port 5173:** `vite --host 0.0.0.0` is normally already running and hot-reloads. Restart it after dependency changes: `scripts/deploy.sh dev`.
   - **Production, port 4180:** `vite preview --host 0.0.0.0 --port 4180` serves `dist/`. After building, **restart** it, because preview caches the file list at startup and new hashed assets would 404: `scripts/deploy.sh prod`.
   - Verify with `curl -sf http://100.117.44.99:4180/ | grep -q AURELITH` and `curl -sf http://100.117.44.99:5173/ | grep -q AURELITH`.
5. **Close-out comment** on the issue covering:
   - what changed, with key files
   - how it was verified (gate output and fps numbers)
   - screenshots or paths
   - the deployed commit SHA
   - follow-ups you deliberately left out (open new issues for them, labelled `agent-ready` if fully specified)
6. **Assets and licensing.** Only use **CC0 / public-domain / MIT** assets, unless the ticket explicitly allows CC-BY with attribution. Record every external file in `ASSETS.md` (source URL, author, license, date fetched). Never commit login-walled assets (Mixamo, Sketchfab downloads, Unity/Unreal store assets). Keep `public/assets/` lean: compress with gltf-transform (#4). No single asset file over 8 MB unless the ticket says otherwise.
7. **Don't break the game.** Keep save compatibility (`localStorage`), or migrate the save with a version bump. Keep every existing art, key binding and quest playable unless the ticket says to change it. If you must drop something, say so in the close-out.
8. **When blocked** by a missing decision, choose the option that best matches the art direction ("sunlit painterly low-poly fantasy, golden hour forever" in `docs/ART_BIBLE.md`), document the choice in the issue and keep going. Don't stop and wait.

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
- Save data is `localStorage 'aurelith.save'`; bump `SaveData.version` and migrate when the shape
  changes. The training run uses `aurelith.training` and never touches the main save.

## Deployment

`scripts/deploy.sh <prod|dev|all|status>` manages both tailnet servers. It is idempotent: it kills
only the listener on the target port, rebuilds production, starts a detached Vite process under
`.logs/`, waits for HTTP 200 and prints the tailnet URL. `status` shows PIDs, ports, HTTP codes and
the served commit. Tailscale IP: `100.117.44.99` (detected with `tailscale ip -4` when available).

- Production: <http://100.117.44.99:4180/> — always serves the latest green build.
- Dev: <http://100.117.44.99:5173/> — HMR; restart after dependency changes.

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

- Unit tests: `npm run test`.
- Headless smoke: `npm run smoke` (no console errors, reaches `mode === 'playing'`, casts every art).
- Screenshots/clips: `npm run shot -- <name>` / `npx tsx scripts/clip.ts` (from #2). Training
  Grounds (`?play=1&training=1`) is the canonical place to verify combat changes.
- Debug API: `window.__aurelith` in dev or with `?debug=1`. Production without the flag must not
  expose it.
