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
- **Multiplayer is a future goal.** There is no server or networking today. Keep new combat rules pure and seeded, with an owner on
  whatever they spawn.

## Module map

| Path | Responsibility |
| --- | --- |
| `src/main.ts` | boot, fonts, URL flags, failure screen |
| `src/core/Game.ts` | composition root: update order, run lifecycle, panels, debug API (target < 700 lines; 720 today) |
| `src/core/GameBase.ts` | shared state, construction, save, perf and debug primitives |
| `src/core/CameraDirector.ts` | follow/title/intro/victory camera, FOV/roll kicks, trauma shake; #68: boom behind a pivot that moves from body to face as the wheel closes in (0.9–16 m, pitch −20…80°), slides along the ground, pulls in for rock, houses and props, eases a close-up back while fighting (`cameraBusy`) |
| `src/core/cameraRig.ts` | pure camera maths (#68): `CAMERA` ranges, zoom ratio, close-up blend, boom offset, collision give/release |
| `src/core/PlayerController.ts` | locomotion input/collision, facing, jump, dash, body lean, flight integration |
| `src/game/Locomotion.ts` | pure locomotion model + `LOCOMOTION` tuning (accel, gaits, turn rates, pivot, slopes, jump, dash) |
| `src/core/settings.ts` | typed settings store (`aurelith.settings.v1`): schema, presets, validation, legacy migration, `on()` |
| `src/core/bindings.ts` | rebindable action table, contexts, conflict swaps, key labels |
| `src/core/SettingsLayer.ts` | applies settings live to renderer/world/post/audio/input/HUD; settings debug API |
| `src/ui/SettingsSheet.ts`, `src/ui/strings.ts` | tabbed settings sheet with key capture; UI string table |
| `src/core/cameraMath.ts` | critically damped `smoothDamp` springs and framerate-independent sway |
| `src/visuals/Afterimages.ts` | pooled dash afterimage ghosts |
| `src/core/InputController.ts` | keyboard/pointer intents, targeting, aim markers, click-to-move |
| `src/core/ChargeController.ts`, `src/core/CleaveDrawer.ts` | charge-hold and Cleave gesture state machines |
| `src/game/travel.ts`, `LOCOMOTION.glide` | flight and glide (#163): `flightRefusal` (three Halo Stones or sandbox; never in a fight, a siege or the Court; Training is free) and `FightSense` (a real fight with a grace; not `inCombat`). `PlayerController`: jump held in a fall glides (`updateGlide`, clears 1.5 m, always sinks), a fight in the air calls the hero down (`windDown`), an attack from the glide is the dive strike; pose in `AnimGraph` (`GLIDE_POSE`), wind in `Audio.glide`. Checks: `loco:metrics`, `COMBAT_ONLY=dive`, `tests/travel.test.ts`; film `scripts/flight-film.ts` (`FILM_ONLY=glide,stone,fly,fight`). A script that flies in the valley needs `sandbox` |
| `src/core/SkillShots.ts`, `src/game/aimShapes.ts` | skill-shot aiming (#31): aim on key press, cast on release/left-click at the preview; per-art shape table + pure `resolveAim` (shared by preview and cast); Cast mode setting; #62 flight paths (`rasenganPoint`) shared by preview, VFX and hit test; a Zoltraak is always one straight line (`ruled` in `aimPath.ts`); a preview out of range is never red: it stays at its range, inside a faint ring of the art's reach (`aim.range`); red = cooldown or Focus; Swallow Chain and Wake of Blades always go their full length |
| `src/core/KeyboardCapture.ts` | in-game input ownership (#32): document-wide context-menu suppression, post-game keydown capture (`shouldCaptureKey`), immersive fullscreen + Keyboard Lock, `beforeunload` leave guard |
| `src/core/ActionVerbs.ts`, `src/combat/attackBuffer.ts`, `src/combat/Targeting.ts` | action verbs (#15): the attack key (#69, #103: V; with no lock one blow the way the hero faces, no turn, cursor ignored, paced by the cooldown; held 0.2 s (`VERBS.holdRing`) only the reach ring shows; with a lock it strikes or runs in, held = the weapon's cooldown; WASD, jump, evade, a skill or a new target stop it), lock-on (#103: middle mouse, lets go of the lock and the mark, wherever it lands, but right on another Hollow it moves there; or double left click, which also closes in and attacks; no key by default, Tab does nothing; the wheel zooms (#68), camera framing in `CameraDirector`, reticle, auto-aim), one evade (#87: Shift, Alt as a second key; WASD runs by itself, Ctrl walks): 3.4 m for every weapon, 0.25 s i-frames; staff, wand and bare hands flicker, blades take turns at a smoke dash, roll, guard dash and vault, the bow rolls; perfect dodge → witch time (world 0.3×, hero 1×, next blow crits) (parry is a skill since #97), basic attacks (#86: one plain swing per press with a 0.25 s buffer, equal damage per blow (`stats.basicBlow`: two digits, ~100 for the greataxe; `forceOf` = the old full force on props), speed set by `FAMILY.basicCooldown`, also with Training's No cooldowns, swings per weapon family in `BASIC_ANIMS` played in rotation, spear thrusts along a line), flight dive strike; poise breaks (2 s stagger, 1.3× damage) and the boss break gauge |
| `src/core/AnimeArts.ts`, `src/combat/BlackCorona.ts`, `src/combat/hundredfold.ts` | Anime Arts I (#25), a layer between `ActionVerbs` and `SkillShots`: Moonfang Crescent (travelling crescent arcs, per-segment slice + trench), Hundredfold Step (pure `scheduleHundredfold`: blinks → reappear → sheathe → every cut in one scheduler task), Black Corona (pure `CoronaRhythm`: only while the 6 s stance runs: +25 % critical chance, and a press within 120 ms of a basic contact is a 2.5× crit, one per 1.2 s, +10 % window/stack ×3 for 8 s, `corona` impact profile, rhythm tick on the target), Solar Cannon (3 s steerable beam, 0.8 rad/s, damage ticks, melted trench), Dawnbringer Sphere (gathering gloom/motes/grass via `World.setGloom`, slow sphere, ≥ 10 m crater + `World.debrisStorm`) |
| `src/core/GuardArts.ts`, `src/combat/guards.ts`, `src/combat/parryStyles.ts`, `src/visuals/vfx/arts/guardArts.ts` | guard skills (#97), a layer between `EdgeArts` and `SkillShots`: Parry (blades), Rune Mirror (casters; `EnemyManager.shooter` says whose shot is landing), Tower Guard (longsword + shield, held); pure numbers and rules in `guards.ts`; the looks are light (#104): `src/visuals/vfx/HexLight.ts` (panels of hexagon cells: light up, ripple, break into outlines and motes; one instanced draw), `src/visuals/vfx/SignLight.ts` (`SignLight`: the Hollow Sun and frost signs, held up or stamped on the ground; `AuraLight`: the light round a body), seats in `src/combat/hexCells.ts`, all warmed at boot in `Vfx`; a parry takes the edge of what its blade went through (`takeUp`), look and status. Skill roles and `roleMix` live in `game/loadout.ts`; right click only turns the camera (settings v7 `migrateParryKey`) |
| `src/core/WardArts.ts`, `src/combat/wards.ts`, `src/combat/hexCells.ts`, `src/visuals/vfx/arts/wardArts.ts`, `src/visuals/vfx/WardLight.ts` | the defences of #104, a layer between `GuardArts` and `SkillShots`: Halo Lattice, Cloister, Rainveil, Rimeguard, Galewheel. Pure numbers, crossings and per-cell strength (`HexBarrier`) in `wards.ts`; hostile shots and full-potency arts reach them through `ElementSystem.wards` (`WardRules`: `shot`, `art`, `detour`), blows through `onPlayerHit`; a shot carries `pace` (slowed) and `turned` (thrown off); reactions `electrify`, `splinter`, `gather` |
| `src/core/ControlArts.ts`, `src/core/UltimateArts.ts`, `src/combat/resonance.ts`, `src/combat/beamClash.ts` | Anime Arts II (#26), layers between `AnimeArts` and `SkillShots`: Chains of Dawn (Verlet chains as instanced links, roots ≤ 5 enemies or rubble bodies, free recast yank), Twin Gravity (tap Repel impulse on every dynamic body; hold Collapse singularity gathers bodies + spawned rubble, release launches a damaging volume); the pure `ResonanceGauge` (damage / perfect dodge / parry / Corona), the `T` Ultimate (`ultimate` binding), at once and in the player's own camera since #114, Sanctum (30 m fresnel dome, `PostFx.setGrade('ink')`, eclipsed sun, aim snap + basic homing, 2× cooldowns, slow + containment, glass shatter), Heaven's Requiem (60 pooled instanced blades stuck by raycast, prop slices, sequential detonation), and the Warden's final-phase eclipse beam (`Enemies.beginEclipse`) with the pure `ClashState` against the Solar Cannon (#52) |
| `src/core/FireArts.ts`, `StormArts.ts`, `PathArts.ts`, `HandArts.ts`, `src/combat/families.ts`, `hands.ts`, `src/visuals/vfx/arts/{fireAxe,stormBlade,path,hand}Arts.ts`, `src/visuals/vfx/matter/Dragon.ts` | weapon identities (#106, #113), layers `… EdgeArts → FireArts → StormArts → PathArts → GuardArts → WardArts → HandArts → SkillShots`: the fire axe, storm and gale on the katana, Silence, Thousand Points, Swallow Chain, Wake of Blades, Hallowed Ground, Verdict; bare hands' Lodestone, Recoil, Elsewhere; the water dragon of Constant Flux. Casts in a row: `REPEATS` in `content.ts`; staff and wand: `castingStyle` in `builds.ts` |
| `src/game/builds.ts` | no classes (#80): weapon families (stats, basics, kit), schools and armour weight, `ART_REQUIREMENT`/`canUse`, focus bonus, mastery curve, build-swap calm; `Pilgrim` derives `classId` from the weapon, keeps two builds and a loadout per family; the held weapon decides the arts everywhere (#85), sandbox and Training give every weapon, element and full mastery |
| `src/game/loadout.ts` | loadout (#25, #57, **#215: five skills on Q E R F Z, X empty until armour brings skills, the first weapon's guard on C (`GUARD_SLOT`), three buffs; at most one of the five from the second weapon (`isLent`, `assignFor`); `onFiveKeys` brings older bars in, `Pilgrim.leftOut` tells the player once what found no key; greataxe, spear and staff cannot be second (`canBeSecond`)**): `SLOT_CATEGORY` (skill / buff / utility / ultimate), a 23-skill pool (Bastion since #77, seven blade skills since #83) and a 5-buff pool, 7 skill slots (`skill1`–`skill7`, Q E R F Z X C) + 3 buff slots (`buff1`–`buff3`, 1 2 3) in `SLOT_ACTIONS`, `sanitizeLoadout` (a six-art #25 loadout migrates via `migrateLegacyLoadout`) / `assignArt` (swap; only into a slot of its kind); saved as `loadout` (save v9); Constellation → Loadout tab, Training picker. Old key bindings migrate in `bindings.migrateLegacyBindings` (settings v3) |
| `src/game/inventory.ts`, `src/ui/Backpack.ts`, `src/visuals/GroundLoot.ts` | backpack (#58, **B**, also I): pure bag model (`BAG_CAPACITY` 30, gear entries + consumable stacks (`CONSUMABLES`: Sunwell Draught ×5), `addStack`/`sortBag`/`sanitizeBag`/`bagFromLegacy`), saved as `bag` (save v8, v1–v7 `inventory` migrates); the grid view in the Reliquary sheet (tooltip compare, detail card, drag onto a gear slot, right-click equip/drink, discard confirm, sort, keepsakes = lit Halo Stones); a full bag leaves loot on the ground (session-only piles, Interact to take) |
| `src/game/aimPath.ts` | #96: `buildShotPath`, the one 3D flight of every travelling art (zoltraak, beam, purple, rasengan, moonfang, cannon, gravity, dawnbringer): level fire vs 3D fire, what stops it, range along it; `pathHit` (3D capsule), `groundRun` (where it may scar the world). Preview, effect and hit test all read it; ranges are `SKILL_RANGE` in `aimShapes.ts` |
| `src/core/AttackMove.ts` | auto-attack (#31; #103: a double click on a Hollow or V at the lock, one click only marks it; a click on a prop strikes it): basic-attack reach ring (also while V is held with no lock), attack-move chase to `basicRange`, repeat strikes, cancels (WASD/Space/dash/art/ground/lock switch/death/28 m leash) |
| `src/visuals/AimPreview.ts` | terrain-conforming painterly aim decals (disc, range ring, travel strip with charge ghost, arrow head, reach ring) |
| `src/core/EncounterDirector.ts` | shrines, boss, interaction, HUD presentation, loot, death/respawn |
| `src/core/Renderer.ts`, `src/core/PostFx.ts` | renderer factory; pmndrs `postprocessing` stack (#19): N8AO → bloom · god rays · ACES · golden-hour LUT · vignette → SMAA → impact; `warmUp()` precompiles the impact pass |
| `src/assets/prefetch.ts`, `src/world/terrain/heightsAhead.ts`, `src/world/scatter/scatterAhead.ts`, `src/core/frameMatrices.ts`, `src/core/gpu.ts` | a fast start and no hang (#217): files are fetched at once, height tiles and the scatter come from workers (`bootTiles.json`: rerun `npx tsx scripts/boot-tiles.ts` after the land changes), shaders are handed to the driver early (`startCompile`, `PostFx.compile`) and no frame is drawn before they are ready. **Never add or hide a light with a zone: their number is part of every shader** (`World.lamps`). Far trimeshes: `Physics.addTrimeshLater`; set somebody down far away only after `World.arriveAt`. Hidden or unseen bodies get no matrices while a frame is drawn |
| `src/core/events.ts` | typed `hit`/`kill`/`cast`/`worldDamage`/`playerHurt` bus |
| `src/core/rng.ts` | seeded mulberry32 used by all gameplay randomness |
| `src/core/DetailLod.ts` | distance-based mesh LOD and shadow pruning |
| `src/combat/AbilityRegistry.ts` | data table for spell cost/cooldown/weight/cast |
| `src/combat/CombatScheduler.ts` | one timeline for delayed combat actions |
| `src/combat/elements/*`, `src/core/ElementalCombat.ts` | element rules (#77). Pure, unit-tested: `table.ts` (element, potency, clash power and ground mark per art, class basic and enemy attack), `status.ts` (Burning, Soaked, Chilled, Frozen, Charged and their reactions: one step of (state, event)), `SurfaceField.ts` (burning / wet / ice / steam on a capped 1 m cell grid), `clash.ts` (shots, beams and blasts meeting: stronger flies on, equals burst, pairs react), `CoverField.ts` (Bastion's wall, Frost Nova's spikes: strength in clash power, sweeps, detours). Runtime: `ElementSystem` (the one object casts and enemies call: `onHit`, `launch`/`at`, `beam`, `blast`, `mark`), `CoverBodies` (pooled mesh, colliders, slice sources), `coverMesh.ts` (how a block and a spike look), `StatusChips`, `surfaceView.ts` (the seam for the real visuals, #78) with `DebugSurfaceView` standing in, `reactions.ts` (callout and cue per reaction, #105; its three beats are `REACTION_LOOKS` in `visuals/vfx/matter/reactionLooks.ts`, wind and void through steam in `matter/Currents.ts`; how to add one: `docs/COMBAT_DESIGN.md` §3). Everything carries `owner` and `team`; damage-independent, so a wall means the same at every level |
| `src/core/StoneArts.ts`, `src/combat/stone.ts`, `src/visuals/vfx/arts/stoneArts.ts` | the Stone set (#101), a layer between `UltimateArts` and `BladeArts`: Upheaval (a pillar under the aim; under the hero it is ridden, under a wall it lifts the wall), Boulder (torn from the ground, or a block out of a wall within 3.6 m; takes up fire or water it flies over), Faultline's ridge and Stonebreaker's shards. The rock is raised cover: `CoverField.raise` with a `look` (`stone`, `pillar`, `ridge`), `lift`, `near`; `ElementSystem.{raiseRock,blockWithin,takeBlock,burst}` |
| `src/core/TempestArts.ts`, `src/combat/tempest.ts`, `src/visuals/vfx/arts/tempestArts.ts` | Storm, Gale and Solar magic (#101), a layer between `WaterArts` and `BladeArts`: Chain Lightning, Storm Cloud, Cyclone, Updraft, Wildfire. Pure rules: `nextLeap`/`leapsOn`, `cloudPick`, `takeOn` (what a column of wind is made of), the capped `Wildfire` cell fire. `WindColumn` draws both columns with particles that ride it. New on `ElementSystem`: `shock` (lightning through a whole pool, the `shock` reaction; storm blasts do it too), `gust`, `kindle`, `isWet`, `announce`, and `onWind` (every gale mark and flight reports its wind: Wildfire runs before it); `HollowProjectiles.sweep` carries arrows off. `__a.tempest.{state,clear}`; watch: `npm run showcase -- storm gale solar` |
| `src/core/WaterArts.ts`, `src/combat/waters.ts`, `src/combat/frost.ts`, `src/visuals/vfx/arts/{tideArts,frostArts}.ts` | Tide and Frost magic (#101), a layer between `StoneArts` and `TempestArts`: Riptide (nine strips, each stopped by the cover in its way; carries, wets), Water Prison (holds one target; the `hit` bus ends it), Rainfall, Ice Spears (held crystals), Frostbreak (a lane of ice, 14 m; the second cast within 4 s bursts it, `runBreak`), Glacier (raised cover with look `glacier`). Pools are the element rules': `SurfaceField.pool`, `ElementSystem.throughPool` (lightning and cold run through every joined wet cell; water already freezing is not frozen again), `glaze`, `onIceBurst`/`onIceMelt`. Bodies: `Water.{hold,drive,letGo}` (a wave its owner moves), `Water.ball`, `Water.rain`, `Crystals.{hold,point,letGo,adopt}`; Glacier's blocks are drawn by the matter kit, the world's mesh only throws their shadow. Sliding: `PlayerController.grip` |
| `src/ui/map/*` | world map (#137), opened by a minimap click or **backtick** (`map` binding; flight took O, settings v9): `Painting.ts` (the painting both maps share: whole chart, finer squares, margin; idle slices), `places.ts` (marks and region names, positions read from world code), `paint.ts` (the ground from `rawHeight`, `inland`, lands, rim), `woods.ts` (pure: the world's own trees from `World.mapTrees()`, thinned to one a patch), `margin.ts` (cloud sea, waves and bearing lines past the world's edge), `draw.ts` (live rivers, roads, village, marks, compass, scale), `layout.ts` (pure, labels never overlap), `WorldMap.ts` (DOM, pan, wheel and pinch zoom). `__a.map.{state,toggle,close,look,project}` |
| `src/visuals/boss/*`, `src/game/ai/warden.ts`, `assets-src/blender/boss/warden.py`, `src/visuals/vfx/arts/wardenArts.ts` | the Hollow Warden (#152): a Blender-sculpted body (`scripts/assets/build-boss.sh`; UV.x = what a surface is, UV.y = its heat, kept with `optimize.ts --keep-attributes`), moved by poses instead of clips. `pose.ts` (hands, blade, feet, hips as numbers), `moves.ts` (every move as keys in time; `hit` is what AI and marks go by; the arrival is `rise`), `WardenRig` (IK), `WardenBody` (blends moves by carrying the old one on, springs, `BladeWake`). `WardenMind` picks moves, lays `Mark`s (disc, ring, fan, lane) on the floor and chains blows; look and sound of each beat in `EncounterDirector.onBossBeat`. Parts of a move go one after another (`performMove`, `LAG`), breath and strain lie on top (`live`). The arrival is one clock: poses `RISE_AT`, camera `SHOTS` and sounds `BEATS` (`BossPresence`), the song held back until the sword stands (`Audio.hushForBoss`); `CourtStorm` strikes, lights the sky (`mood.flash`) and sends the thunder after. A mode with its own camera must call `audioBridge.update()` or `listen()`, or its sounds stay where the ears last were. Sounds: `scripts/assets/forge/warden.py`. Look at a move: `vite --port 5181`, then `npx tsx scripts/boss-sheet.ts "reap:front:0.6,1.1,1.3"` → `.shots/boss/`. `tests/warden.test.ts` |
| `src/visuals/boss/{BossBody,PoseRig}.ts`, `Blade*.ts`, `bladeMoves.ts`, `assets-src/blender/boss/{figure,blade}.py` | what bosses share, and the Faceless Blade (#161; body and moves only, not in the game yet). `BossBody` + a `BossSpec` (moves, gait, rig, material, springs, wind, wake) is a boss's body; the Warden is one, the Blade another. A `Move` may carry it (`travel`) and turn it (`turn`); whoever moves the body reads them with `trackAt`. `BladeRig`: sword and scabbard, the one held in the other by `sheathe`/`depth`. `BladeBody` plants its feet in the world and steps after them. Spring gravity and stiffness count by the 120th of a second (0.08 = 9.8 m/s²). Body: `scripts/assets/build-boss.sh blade`. Look: `vite --port 5181`, `LAB_BOSS=blade npx tsx scripts/boss-sheet.ts "iai:side:0.5,1.5,1.6,1.7"`, a film with `scripts/boss-film.ts`. `tests/blade.test.ts` |
| `src/world/court.ts`, `src/world/anime/CourtScene.ts`, `assets-src/blender/world/court.py` | the Hollow Court (#152), where the Warden is fought (400, −300): pure ground, lip, grass rule and the floor's GLSL (drawn by `TerrainMaterial`, so scars and aim decals work on it); what stands round it (kneeling champions, colonnade, rock teeth, the ring with the black sun). `beginBossEncounter` moves both there, `holdCourt` keeps the fight on the floor, `continueAfterVictory` goes back to the Arch; its sky is `mood.court` (`World.setCourtSky`), its light follows `setDread`. |
| `src/combat/freeHand.ts`, `src/visuals/hero/GripTurn.ts` | #176: spells the runehands lend as second weapon, cast by the free hand while the first weapon stays held: 11 gestures (start, gather, cast, follow, end) timed onto the skill's own action, a hold per weapon, mirrored to the right hand beside a bow; the first `SECOND_DRAW` seconds are the gathering, held while a spell charges. New spell for the hands: add it to `CASTS`. `SecondHand` asks `freeHandCast(first, second, art)`; null (blades, staff and wand as second) = the weapons change hands. `Mage.gather`/`casting` (the lending weapon: style, mastery, spell origin) beside `Mage.hand` (what is held). Look: `scripts/free-hand-look.ts <hero> <front\|side>`, film `showcase.ts gestures`; `tests/freeHand.test.ts` |
| `src/core/{DuelBody,DuelMode,RivalFighter,facade}.ts`, `src/game/{fighter,duel}.ts`, `src/game/ai/rival.ts`, `src/ui/DuelHud.ts` | rivals (#82): duels in the Training Grounds against the player's own skills. `RivalFighter` is the player's whole chain of arts a second time, with its own body, Focus and enemies, over the player's scene, world, effects, sounds and element rules (`facade`: another's service with a few things of one's own; `silent`: a stand-in for the HUD). Each fighter is an `Enemy` with a `fighter` in the other one's `EnemyManager` (`stepFighter` passes shoves, lifts and slows on); a blow goes through `Fighter.struck` → `onPlayerHit`, so guards, wards and evades work as against the Hollow; what a blow, a throw and a hold do between heroes is `DUEL` in `fighter.ts`. Elements: `new ElementSystem(host, { system, owner, team })` shares ground, walls and shots, `foe` ties the two. `RivalMind` is pure and seeded, sees the other one only after its reaction time and returns an `Intent`; `DuelBody.drive` turns that into the presses the keys make. `Duel` and `Ledger`: rounds, damage by skill. Skills no rival takes up, with the reason: `NOT_FOR_RIVALS`. A new layer of arts that draws something one of a kind or touches the DOM needs an override in `RivalFighter`. `tests/rival.test.ts` |
| `src/combat/air.ts`, `BladeArts.beginFromAir` / `updateSkyward` / `rideWind` | fighting from the air (#216): the katana's Skyward (4.4 m, 10° along WASD, a moment at the top) and the blade skills that may be begun off the ground (`fromAir`: Flashcut, Thunderstep, Falling Petal, Skyclap, Skybolt; two before landing). `struckDown`, `airReach`, `rush` bring them down at their target. A new skill that should work from the air goes into `FROM_AIR`. `BLADES_ONLY=air npm run blades:check`, film `sound-reel.ts air` |
| `src/game/fighter.ts` (`DUEL`) | what is different between two heroes: `share` per skill (evened out in #210, #214; nothing of it touches the Hollow), `heldMost` 1.2 s, no knockdown shelter, Dawnmend by half. A blade dash tears Cloister (`WARDS.cloister.tears`), Convergence roots (`rootOf`, `Enemies.root`, `Fighter.rooted`), dashes are led to where somebody walks (`ON_THE_WAY`, `BladeArts.watchWalks`) |
| `src/training/combos.ts` | two combos per playstyle (#210): keys, why it lands, the way out; shown in the Training Grounds under the chosen playstyle. `npm run combos:check` (`COMBOS_ONLY=thunder`, `COMBOS_PART=1/2`): each against somebody standing, walking and evading; never more than half a life, no hold over 1.2 s at once |
| `src/training/presets.ts` | playstyles (#112) and pairs (#176) of the Training Grounds: `PAIRS` ready-made, `pairStyle(first, second)` for any two; Q E R F the first weapon's, Z the one the second lends (#215). Panel tab Pairs; `npm run pairs:check`, `__a.training.pair(first, second)` |
| `src/combat/AnimEvents.ts`, `src/combat/abilityAnims.ts` | ability action timeline (windup → release → active → recovery, cancel window, root lock, markers that fire gameplay) and the per-art clip/timing table |
| `src/combat/AnimEvents.ts`, `src/combat/abilityAnims.ts` | ability action timeline (windup → release → active → recovery, cancel window, root lock, markers that fire gameplay) and the per-art clip/timing table. Look-only fields (#76): `strike` → pose `keys` (rush to the anticipation, hold, whip onto the release marker, hold, drift), `tail`, `flip`, `blend`; the gameplay times are pinned by a snapshot in `tests/animEvents.test.ts` |
| `src/combat/HitResolver.ts` | cone/path/line/radius hit queries |
| `src/combat/damage.ts` | pure, seeded damage-roll helper |
| `src/combat/FeedbackDirector.ts` | impact profiles, hitstop, trauma, knockback, damage numbers |
| `src/core/ImpactEffect.ts` | screen-space flash/ink/invert/crack impact frames (a pmndrs `Effect`, own pass, enabled only while playing) |
| `src/visuals/ContactShadows.ts` | instanced contact-shadow blobs under the hero and enemies |
| `src/world/anime/*`, `docs/WORLD_ART.md` | **the anime world (#128)**: `moods.ts` (light, air and sky per place, blended by where the eye is into one block of numbers `uMood` every shader reads; nearest lamps in `uLamp`), `light.ts` (three's lighting chunks replaced: cel light with coloured shade for every `MeshStandardMaterial`, haze for all; opt out with `defines.PLAIN_LIGHT`), `ground.ts` (turf, bare earth and rock colour per region as textures, shared by terrain and grass), `WaterPass.ts` (clear water over the finished frame; `overlayUniforms` for other things without depth), `Places.ts` (set-pieces from Blender), `Far.ts` (snow ranges, the sea of clouds at y 33), `Ambience.ts` (petals, leaves, snow, spores, chimney smoke). Debug: `__a.mood.{state,hold,quality}` |
| `src/debug/DebugApi.ts` | `window.__aurelith` harness surface (dev or `?debug=1`) |
| `src/visuals/Mage.ts` | hero facade (stable API: `update`, `cast`, `play`, `hurt`, `setHero/Class`, `staffOrb`); procedural fallback until/unless hero assets load |
| `src/visuals/hero/HeroRig.ts` | skinned hero: Quaternius body + outfits on the UAL skeleton, toon materials, class kits, body trim |
| `src/visuals/hero/AnimGraph.ts`, `locomotionBlend.ts` | animation state machine (#10, rebuilt in #76): **one target pose per frame, reached by inertial blending** (`enter`/`request(lower, upper)` = seconds; nothing cross-fades between unrelated clips). Locomotion is a 2D blend: gait by speed × 8 travel directions relative to the facing, one phase driven by ground covered; braking plants the leading foot; landings scale with the fall. An action owns the torso, and the legs too while standing, jumping or dashing (`legsWanted`); while running the clip's hip turn goes to the spine (`counterTurn`). After an action its `tail` plays on, so combos chain from the held pose. Springs on top: lean, look-ahead, wrist drag, flinch. Humanoid roles in `BONE`, rotations about hero axes only |
| `src/visuals/anim/Inertia.ts`, `springs.ts`, `smoothTracks.ts` | #76, rig-agnostic: `PoseInertia` (quintic offsets with carried velocity), exact damped springs (same at 30/60/144 Hz), cubic sampling of 30 fps clip keys |
| `src/visuals/hero/FootIk.ts` | terrain foot IK: pelvis drop, analytic two-bone legs (soft at full stretch), foot-to-normal tilt, stance foot locking (toe-ball + foot yaw), standing re-steps (a foot whose pose moved away lifts and steps to it), minimum swing clearance |
| `src/visuals/hero/procedural/*` | spring cloth (cape, tabard, sash, scarf: `Cape.ts`), hair strand re-skinning (`HairStrands.ts`), skirt, weapon families/shield/armour models (`Gear.ts`), what the hands hold (`Arms.ts`, #88: all nine families built at load and hidden; a switch only flips visibility; focus, tip, carry angle and two-handed stance per family), staff crystal FX, no-assets fallback |
| `src/visuals/hero/procedural/WeaponModels.ts` | the modelled weapons in the hands (#152): `WeaponModels` reads `public/assets/models/weapons/*.glb` into one vertex-coloured mesh each (`aForge`: shine, glow); a rig's `WeaponDress` puts them into the `Gear.ts` groups (`wear`), cuts scabbards to the blades (`SHEATHS`), sways cloth, bobs crystals and lights the glow; a missing file keeps the procedural weapon and scabbard. Materials: `CelKit.look`, `createWeaponLook` (classic). `tests/weaponModels.test.ts` |
| `src/visuals/vrm/*` | anime heroes, the default since 2026-12-22 (#75; `?rig=classic` plays the older ones), a lazy chunk with `@pixiv/three-vrm`: `VrmHeroRig` (a `HeroBody` like `HeroRig`, so `Mage`, AnimGraph and FootIk drive it unchanged), `humanoid.ts` (VRM bones renamed to UAL names), `retarget.ts` (pure: UAL clips baked onto the VRM at load; rest-pose alignment, leg IK for soles and proportions, stance width), `materials.ts` (MToon tuned for the golden hour: shadows sampled 1.1 m toward the sun so the hero never self-shadows, screen-width outlines sunk behind the surface, face normals bent to a sphere), `VrmFace` (blinks, mood expressions, gaze), `VrmSprings` (three-vrm springs in hero space, frame-rate independent, cone limits), `celKit`/`kit` (each `Arms` piece welded into one cel mesh + hull, palm anchor, Elian's cape), `flag.ts` (`?rig=classic`; `?vrm=/path.vrm` reviews any same-origin avatar) |
| `src/visuals/hero/Sheathing.ts` | how a katana goes home and is drawn calmly: one number (`t`) for blade, scabbard and both arms; `STANCE.katana` has its seconds; a blow in the middle breaks out of it. The guard before the waist: `atEase` in `procedural/Arms.ts` |
| `src/visuals/hero/{WeaponPose,UprightHold}.ts` | arms onto the weapon (#88, #89): each hand is led by the clip, the two-handed ready stance (katana, greataxe, spear while idle/walking) or a swing's path, and every change of leader is inertial, so nothing snaps; also turns hips and spine and places the feet for a swing (before foot IK). `UprightHold`: carry angles, weapons lying flat on death. `npm run arms:sheet` (`ARMS_RIG`, `ARMS_ONLY`, `ARMS_MOTION=1`) → `docs/shots/88/`; `tests/arms.test.ts` |
| `src/game/stance.ts`, `src/visuals/hero/WeaponCarry.ts` | resting and fighting stance (#95): pure `Stance` (`rest`/`drawing`/`ready`/`sheathing`; out in a fight, lock-on, aim, attack, cast or charge and 6 s after; `act(release)` has the weapon in hand before the release; evades leave it away; L (`toggle`) always answers: put away with enemies about, it stays away until used, struck or L again) and where each weapon rests: scabbards (`buildScabbard`) at the hip or back, greataxe/bow/shield on the back, wand at the belt, staff and spear walked with, rune bands dim. The weapon stays a child of its hand (clones and afterimages unchanged); only its local transform and the reaching arm change. `Mage.stance`/`setStance(stance, snap)`, `__a.stance.{state,force}`, key `sheathe` (L). Menus and hero lab stay in hand; `tests/stance.test.ts` |
| `src/combat/swings.ts`, `src/visuals/anim/swingPath.ts` | basic-attack choreography (#89): per swing a few keys of grip position, weapon direction, second hand (`haft`, `own`, `free`), torso, hips and feet, in hero space from the chest; `swingPath` samples smooth arcs through them. Longsword and katana (#99) move the whole body on its own keys (`body: BodyKey[]`): hips, then chest, then blade, as headings from the enemy whatever the clip has (`hip`, `chest`), plus lean, weight, steps (`fl`, `fr`: left, ahead, lift), foot pivots and heels (`pl`, `pr`); the head stays on the enemy. The longsword's legs and bend come from full-body clips under it (`SWORD_BODIES`). Every family but the bow. The katana cuts one-handed three times and finishes in both hands; the staff leans at about 45°, never level; bare hands hold a straight arm at the enemy. `BASIC_ANIMS` takes its times from the keys; the rotation starts over after 0.9 s without an attack. Thrusts (`thrust`) hit a narrow line that ends at `basicRange` (spear 5.8 m). Look at them frame by frame with `npm run swing:lab -- katana,spear [--every 2] [--cam side\|front\|both\|close\|top] [--real] [--run] [--query rig=classic]` → `.shots/swings/`, and in numbers with `--measure [--verbose]` (hip and chest range, which comes first, feet); `tests/swings.test.ts` |
| `src/core/BladeArts.ts`, `src/combat/blades.ts`, `src/combat/bladeSwings.ts`, `src/visuals/vfx/arts/bladeArts.ts` | blade skills (#83), a layer between `UltimateArts` and `SkillShots`, one skill at a time: Flashcut, Stillwater, Falling Petal, Reed Storm (katana); Shield Rush, Oath's Answer, Sunder, Rallying Light (longsword). `blades.ts` has every number and the pure rules (`HeldGuard`, `ReedFlurry`, `oathDamage`, `petalLanding`); `bladeSwings.ts` the choreography (same keys as `swings.ts`; `sheathed` slips the scabbard over the blade, `ScabbardHold`); `bladeArts.ts` the looks. A blow in a tell interrupts it unless Rallying Light runs (`steadyFooting`). Reed Storm is cast on its key in every cast mode and lasts while it is held |
| `src/core/{SpearArts,TwinArts,EdgeArts}.ts`, `src/combat/families.ts`, `src/visuals/vfx/arts/familyArts.ts` | the other blades' skills and the elemental blade skills (#83, #101), three layers over `BladeArts`, which runs the one skill at a time and calls `beginSkill`/`updateSkill` for them. Spear: Undertow, Icicle, Skybolt (the weapon in the hand is hidden while a clone sharing its geometry flies; `emptyHanded` refuses casts), Heron Vault, and the point's ×1.25 (`tipShare`, basics too). Twin: tempo (`Tempo`), Crescendo, Windshear, Emberbrand (also the longsword's), Thunderstep (also the katana's). Edge: Sunfall, Eclipse Edge (also the katana's, pose `eclipsecut_k`), High Noon (`Noon`), Winter's Edge (katana). `burning()` says the steel is alight: every blow then carries `elements.edge = 'solar'`. `flip.turns: 0` in an action keeps the feet off the ground without a turn, `tilt` tips the body. No skill asks for an attunement |
| `src/core/BowArts.ts`, `src/combat/{bow,bowSwings}.ts`, `src/visuals/vfx/arts/bowArts.ts` | the bow as a full weapon (#218), a layer between `PathArts` and `GuardArts`: Longshot, Fivefold, Arrowfall, Parting Shot, Homeward, Tailwind, the Ultimate The Loosed Horizon. Arrows are real (`Arrows`: 72 of them, stand 9 s; `whereIs`, `recall`, `take`); `mine` is what Homeward calls back, through bodies, not through walls. `nock` in a pose: from when an arrow lies on the string. Parry is its guard (wood: `parry:stave`, `splinters`). `npm run bow:check`, `__a.families.bow()`, film `sound-reel.ts bow`, `tests/bow.test.ts` |
| `src/visuals/anim/SpringBones.ts` | VRM-style Verlet spring chains: stiffness/drag/gravity, body sphere/capsule colliders, airflow + lift, fixed 1/120 s substeps, teleport reset |
| `src/visuals/vfx/WeaponTrail.ts` | Catmull-Rom weapon trail ribbon (ring buffer, noise scroll, school colour), shown in action active windows |
| `hero-lab.html`, `src/debug/heroLab.ts` | dev-only hero lab: clip review, contact sheets, portrait framing (`window.__lab`) |
| `src/visuals/Vfx.ts` | spell VFX and combat visual effects (legacy particle/flash layers; the signature layers live in `vfx/arts`) |
| `src/visuals/vfx/matter/*`, `src/visuals/vfx/arts/matterArts.ts`, `assets-src/blender/fx/*` | skills made of matter (#78): `MatterPass` (a post pass after AO, only while matter is alive: reads the frame's colour and depth for refraction and soft fades), `Volumes` (fire, smoke, dust: baked Blender fluid sims relit by the sun, one sorted instanced draw), `Crystals` (ice spikes and shards), `Water` (streams, curling waves, droplets), `Matter` (recipes + pooled skill lights); `matterArts.ts` builds each art from them. Look at anything frame by frame with `npx tsx scripts/matter-lab.ts <name> "<js>"`; rebake sheets with `npm run assets:fx` |
| `src/world/terrain/GroundStates.ts`, `src/world/rockGrain.ts` | what skills leave on the ground (char, embers, wet, ice: a 102 m window round the viewer, read by the terrain shader; look only, #78); `withRockGrain` lays brush strokes (and hewn planes on rock) over vertex colour (#128); `src/world/softShade.ts` melts small facets, wears real corners, sets feet into the land's colour |
| `src/audio/Soundscape.ts` | #128: how each place sounds: beds rendered once offline (wind, leaves, brook, shore, falls, crickets, hearth, cold wind, shimmer), small lives (birds, warbler, wind chimes, temple bell, owl, drips, ice) and a tune per place; fed by `World.surroundings` through `AudioBridge`; `npm run sound:check` |
| `src/visuals/vfx/matter/Flakes.ts` | small solid things (#83): petals, reed leaves, stone chips and slabs that lever out of the ground; sunlit, one instanced draw per shape, part of `Matter` |
| `src/visuals/vfx/RuneCircle.ts` | Zoltraak's magic circle: opens with a tap and stays with its beam; held, it is written as the charge fills (silent), a second circle and a front one join past the mark; `hold`, `fire`, `cancel` from `CombatAbilities.holdCircle`/`fireZoltraak` |
| `src/visuals/vfx/{LightMotes,GoldSword}.ts`, `src/visuals/vfx/arts/windArts.ts` | `LightMotes`: specks of light a skill leaves behind (one draw, moved in the shader; Zoltraak's endings, Verdict); `GoldSword`: Verdict's sword (falls, stands 3 s, goes up in motes); `gustTrail`/`gustOff`: the wind behind dashes (Swallow Chain, Wake of Blades, Hundredfold Step, Windshear). `ROOTED` in `FeedbackDirector`: arts that never move who they hit |
| `src/visuals/vfx/LightBeam.ts`, `src/core/ArcaneArts.ts`, `src/combat/arcane.ts` | Zoltraak's beam: a tube of white light with a blue-violet skin laid along the flight (four in turn for plain shots, nine thin ones for Barrage and Skyfall, one for the Ultimate). `ArcaneArts`: Barrage (a fan of five beams, five volleys), Skyfall, runes on whoever they strike (`RuneMarks`), Convergence (`zolring`) and the Ultimate `zolgrand` (Grand Circle: 1.25 s written, 1.7 s poured, ten blows, digs through `openErasure`); check with `ULT_ONLY=grand` |
| `src/visuals/vfx/kit/*` | VFX kit (#16): procedural tileable noise (`noise.ts`), shader library (`materials.ts`: ScrollingNoise with arc/beam/ring/disc/ribbon/sigil masks and hard-edged erosion + sweep reveal, Fresnel shell, toon fire, water ribbon, lightning ribbon, ground crack, `applyDissolve` patch), `VfxKit` pooled primitives (arc, ring, disc, sigil, crack, beam, dome, orb, plume; water/bolt/trail crossed ribbons; oldest-steal when full, zero GPU allocation per cast) |
| `src/visuals/vfx/arts/*` | signature art layers (#16): anticipation → release → impact → dissipation for slashes, Hollow Purple, Rasengan, Zoltraak (pooled ribbons replace the per-cast tube geometry), Cleave, Thunder/Honoikazuchi, the eleven Tidal forms (per-form water shapes: crescent, thrust, spiral, dragon helix, whirl, wall), Starfall, Nova, Lance, Mend; `kit.distort` → `PostFx.shockWave` |
| `src/visuals/EnemyModels.ts` | procedural Hollow wisp, golem and Warden models; `EnemyKind` (6 kinds) and the v2 `EnemyMotion` (state, stateTime, windup, distance) |
| `scripts/assets/build-vrm.ts`, `scripts/assets/lib/{reshape,tailor,enemies}.ts` | every anime body (#126, #124), from VRoid's CC0 samples in `.cache/assets-src/vrm/x/`: `reshape` scales the space round each bone in the bind pose (adult proportions, faces, brutes), `tailor` sews on coats, plates, horns, masks and wings, a `sculpt` moulds the body (#129), a `suit` tile cuts a fitted garment from the body's own surface and paints it by place on the body (every hero and the thin Hollow wear one: #129, #130; the skin under it is dropped), `lock` lays long hair on spring chains (joint numbers are 8 bits: the build refuses a 257th), `enemies` holds the Hollow and Emberwick's people (one mesh, one 1024 sheet each; eyes glow from the sheet's 640–768 × 0–128 rectangle). `npm run assets:vrm -- --only elian`, `--only enemies` |
| `src/visuals/vrm/manner.ts`, `src/visuals/hero/StaffStand.ts` | #143: `takes`: clips of a hero's own in place of the shared ones (Mesh2Motion, brought over by `scripts/assets/lib/moves.ts` in `assets:hero`), with `much` (how much shaping goes on top) and `stride` (tune it so the clip's own speed is near ours, or the feet patter and slip). Compare clips: `scripts/gait-look.ts`; both heroes in the game: `scripts/duo-reel.ts`. #132: how each hero carries themselves: a `Manner` reshapes every frame of every clip while it is retargeted (hips, shoulders, stance, idle, own fidgets and rest pose; the feet are solved after it, and the hips give way if a leg is too short), plus the graph's spring `feel`; `StaffStand` holds a staff or spear out beside a standing hero, its foot on the ground |
| `src/visuals/vrm/drawnFace.ts` | #154, faces that look drawn from every angle: the vertex stage bends each head for whoever looks (no perspective across the head, the near eye opened in profile, the face tipped up seen from above; `tuck` curves the heroes' side locks round the eye; enemies and villagers move whole strands, `measureLocks` at load). In the bind pose, so skin, eyes, hair and outline take one bend. Heroes, Hollow and villagers; not the Warden's own body. `__a.faces.{bend,at}`; before/after sheets: `npx tsx scripts/face-look.ts seraphine husk woman` → `.shots/faces/` |
| `src/core/SecondHand.ts` | #160, the second weapon: a layer between `HandArts` and `SkillShots`. A skill only the second weapon knows brings it out first (`SECOND_DRAW` 0.15 s, the price; `coming` keeps the aim) and the first weapon is back `LINGER` after it. The build knows it as `Pilgrim.second` / `secondChoice` (save v14, also per build; by family, the weapon itself stays in the backpack; it shares its place with a shield) and `Pilgrim.wielder(art)`; **stats, basics, guard and evade read `pilgrim.family` (the first), what a skill does with its weapon reads `mage.hand` (the one in use)**. Bodies: `WeaponCarry.show(first, second)`, `placeBeside`. `npx tsx scripts/second-check.ts` (every pair, both at rest, real key), film `npm run showcase -- second`, `__a.builds.second(family)`. `tests/secondWeapon.test.ts` |
| `src/visuals/hollow/AnimeKit.ts`, `AnimeHollow.ts` | the Hollow and the villagers as anime characters (#124), a lazy chunk with three-vrm: per body a welded mesh, UAL clips baked onto its proportions and bent by its posture (`SPECS`), calibrated gaits, the blow's moment measured; `AnimeHollow` is the enemy-visual contract on it. The rows below are the stand-ins when the files are missing or with `?rig=classic` |
| `src/visuals/hollow/*` | Hollow roster (#14): `HollowKit` (KayKit Skeletons CC0: per-material skinned merge undoing quantized IBMs, toon + Hollow tint, hand-slot weapons, toe-ball gait calibration), `SkinnedHollow` (husk / vanguard / archer: state → clips, windup slowed to land on time, speed-matched gait, front/back flinch, directional death + dissolve shader, mixer LOD), `ProceduralHollow` (Ashwing flyer; no-asset stand-ins), `DeathFx` (#133: the body falls, lies, chars and crumbles; `shed` lets ash go from its bones; one Points draw also holds the soul motes that carry XP; timing in `DEATH`); #60 Cleave cuts: `bakeBody` (a slain Hollow's posed meshes → a world-space vertex-coloured soup, parts per dominant bone), cut by `SliceField.cutLoose` (`hollow` interior: molten caps, halves part and go to ash), `CutScars` (a survivor's glowing scar) |
| `src/game/ai/*` | Hollow AI (#14): `tokens.ts` (pure melee tokens ≤ 2, separation steering, circling), `Projectiles.ts` (archer bolts, aim streaks, elite "!" glints); the per-kind state machines live in `EnemyManager.updateHollow` (`TUNE` table) |
| `src/visuals/characters/ProceduralKit.ts` | shared rig/geometry helpers and `damp` |
| `src/physics/Physics.ts` | Rapier (`@dimforge/rapier3d-compat`, lazy chunk, `initPhysics()` at boot): one world per zone, fixed 1/60 s step + interpolation alpha, collision `LAYER`s, per-tile terrain heightfields streamed within 72 m of the focus (`focusTerrain`/`ensureTerrain`, dirty tiles rebuilt on `Terrain.onReshape`), static hulls/cylinders, `raycast`/`surfaceBelow`/`sphereCast`/`overlapSphere`, `CharacterMover` (kinematic capsule above step height, slides along walls), debug wireframe |
| `src/physics/materials.ts` | debris material presets (stone, earth, wood, tile, leaf): shape, density, friction, restitution |
| `src/world/*` | terrain, destruction, flora, ruins, crags, sky, water, atmosphere. `MeshBuilder({ solids })` records convex collision hulls per solid part (`takeSolids`); `World.groundAt` = terrain or a deck/step within a step of the feet |
| `src/world/Debris.ts` | rigid-body debris (Rapier bodies; leaves are particles), two InstancedMeshes, rest → static rubble after 4 s, budget recycling, `blast()` impulses |
| `src/world/Terrain.ts`, `src/world/terrain/*` | terrain v2 (#18), 3 km since #136: the first world's ground is kept (`firstWorld`) and carried with each moved place (`KEPT`), open land, rim, shore, rivers between; lazy 32 m height tiles (`HeightStore`, 0.5 m), quadtree LOD chunks with skirts and a per-frame build budget (`TerrainChunks`), splat shader with 6 layers + mask/damage/paint `WorldField`s (`TerrainMaterial`, `TerrainTextures`), CC0 layer strips (`TerrainLayers`); edits are a `TerrainEdit` log (`edits`/`applyEdits`, saved in save v2), `protect` discs keep scenery from being undercut |
| `src/world/plan.json`, `src/world/atlas.ts` | the map of the world as numbers (#136): lands, coast, islands, rivers, roads (`gate` = where a valley road is drawn from the plan), offsets of the moved places (`MOVED`), `inland(x, z)` = metres from the sea, `rimAt`, `nearestLand`. `scripts/world-plan.py` paints `docs/world-plan/plan.jpg` from the same file |
| `src/world/anime/sites.ts`, `Sea.ts`, `src/world/scatter/FarWoods.ts`, `src/world/terrain/MaskWindow.ts` | #136: pier, lighthouse, pillars of the peaks (pure sites); the sea sheet (surf follows the depth in the frame); far trees as cards in one draw; the fine path/water mask that goes with the eye (beyond ~160 m a 4 m mask of the whole land) |
| `src/world/anime/WaterField.ts`, `waterInk.ts`, `Sea.ts`, `swash.ts`, `WaterPass.ts` | the water's surface (#153): `waterField`, a 32 m GPU square round the hero (height, speed, thick foam, lace; stepped at 60 Hz, nothing read back) that bodies push (`body`) and blows ring (`strike`); `waterInk` paints foam, light webs and ripples once at boot; `SeaPatch`, the finer sheet of sea round the hero; `swash.ts`, the clock of swell and run-up in GLSL **and** TypeScript (`seaHeight`: change both together); `WaterPass.ts` draws it all. The flat sheet never leans past upright (it would fold and show a line); about half the waves curl near their peaks instead: `seaCurl` (which, how far along; `surfAt` in TypeScript) hands the crest to a strip folded over itself (`curlStrip` in `Sea.ts`, `curlAt` in `WaterPass.ts`), and the flat sheet is left out there: `CURL_GLSL` decides for both, so change it in one place or there are holes |
| `src/world/anime/floating.ts` | the boats tied by the pier (#175), pure: `floatStep` (pose from `seaHeight` under the hull, weight, rope, never over the gunwale), deck floor and `carry` for feet on board. `Places` moves them (model, trimesh collider, `boatFloor` for `World.groundAt`) and tells `WaterPass` (`hullUniforms`) to draw no sea inside them and, at the planks, a broken foam line, a wash as a wave passes and the wet tint of what is under water; hull sizes repeat `hull()` in `assets-src/blender/world/shore.py`. `tests/floating.test.ts` |
| `src/core/Wading.ts`, `src/game/Swim.ts` | being in the water (#153): depth, splashes and their sounds, wet clothes, who else stirs it; the pure swimmer (floats on `seaHeight`, Shift dives, Space leaps; no arts, blows or guard while swimming: `PlayerController.afloat`). Splashes ask `Water.spray` for `torn` drops (clear, stretched, now and then a sheet); skills keep their beads |
| `src/world/anime/hours.ts`, `NightLights.ts` | the hours (#138): one pure clock (24 min a day, `DAY_MINUTES`), one sun and moon for every place (`lightAt`; they change places while neither shines), `HOURS`: what each mood changes at dawn, day, golden hour and night (blended in `MoodState`); night: `TreeFireflies` and the great tree's own glow (`M_ELDER`), `FarLights`, night beds and lives in `Soundscape`, evening music (`Take.when`). Setting `graphics.timeOfDay` holds an hour; saved as `hour` (save v11); the Training Grounds stay at noon. `__a.mood.hour(h)` sets and holds, `hour(null)` lets go. Film: `scripts/hours-reel.ts <place>`, `fight` for readability |
| `src/visuals/vrm/*`, `scripts/assets/build-vrm.ts` | the anime heroes (#75, #149): `materials.ts` (two tones, crisp rim toward the live sun, shine band on hair, blush), `VrmFace` (moods, `tender` while petting), attire: `seaside(recipe)` in the builder makes `<hero>-seaside.vrm` (skin painted by place with ink lines, `Suit`s, sarong and shirt on spring chains); worn through `Mage.setAttire` / `GameBase.wearAttire`, chosen in the backpack, saved as `attire` (save v12); colours in `src/game/attire.ts` (`DYES`, saved as `dyes`) with their cloth in `HER_SEA` / `HIS_SEA` of the builder (`<hero>-seaside-<dye>.webp`; ivory is Seraphine's first and the owner's favourite: keep it). Tasteful by design: nothing sexualised, light cloth never in a skin tone. `__a.mood.wear('seaside', 'coral')`. Film: `scripts/hero-reel.ts <hero> [attire]` |
| `src/world/creatures/*` | animals (#140): `brain.ts` (pure, seeded: birds that perch, fly rounds and land; beasts that rest, stroll, watch, run off and come home), `Herd` (all clips baked into one bone texture, a group is one instanced draw), `Creatures` (`GROUPS`: who lives where, `COATS`). Bodies are made by `scripts/assets/groom.ts` (reshape, round, markings, fur length, eyes), `heads.ts` (cat, shiba and fox heads sculpted as a distance field on the fox's skeleton; mouths stay shut) and `locks.ts` (mane, tail); fur is 14 shells drawn within 26 m of the camera. Untouchable; the hero and loud blows scare them. Petting (#148): `Beast.pet`/`willing`, prompt in `EncounterDirector.petAnimal`; village pets trust anyone, foxes and horses come to who stands still for 4 s. By turns a hand strokes the head (`src/visuals/hero/PetHand.ts`, the head's place from `Herd.locate`) and rubs the chin (the kneel clip); one animal of a group comes at a time. Film: `scripts/pet-reel.ts <group>`. `npm run creature:check`, `__a.creatures()`; bodies: `npm run assets:creatures`; films: `scripts/creature-reel.ts` |
| `src/world/creatures/{flutter,SmallLife}.ts`, `scripts/assets/sculpted.ts` | the rest of the animals (#140): small life round the viewer (`flutter.ts` pure motion; butterflies, moths, dragonflies, koi, drifting lights; wings painted on a canvas), and `sculpted.ts`, which makes bodies of our own (distance fields, tubes, plates on a small skeleton, clips as functions of time) in the same file format as the others. `Beast`/`Bird` take `wet: 'swim' \| 'wade'`; `Passing` is a skein that flies beside a flier. `__a.small()` |
| `src/game/companions.ts`, `src/core/CompanionKeeper.ts` | taming (#148, `npm run tame:check`): pure rules (who eats what, meals, names, at most 8, 3 at your side), the keeper behind **J** (feed · follow · go home), food from Emberwick's stalls, rows in the backpack; `Beast.master` follows, `Creatures.tame/order/untame` moves a tamed one to the front of its herd's draw so it is shown anywhere; saved as `companions` (save v13). `__a.companions` |
| `src/game/looks.ts`, `src/ui/{Creator,HeroStage}.ts`, `src/visuals/vrm/{join,skin,hair,features}.ts` | the character creator (#155): `Look` is the whole recipe (ids and colours), `OwnHero` adds name and two pictures; saved as `own` (save v18), the last one also in `aurelith.creator` for new journeys and Training. Three files per hero (`partFiles`) become one VRM (`joinVrm`), worn through `Mage.setLook` / `GameBase.wearOwn`; colours and faces change without loading. Opened from the hero choice and the backpack; its stage is the game's own `Mage` in a small renderer under the Training Grounds' daylight. Seraphine's and Elian's wardrobe does not fit created heroes. `npm run creator:check`, `scripts/look-sheet.ts`, `__a.creator.{state,wear,open,set,view}`, `tests/created.test.ts` |
| `src/ui/anime.css`, `src/ui/icons.ts`, `scripts/assets/build-icons.ts`, `scripts/assets/icons/*` | the anime-tech look (#151, mock-up: bar, vitals, backpack): `anime.css` is loaded last and overrides the old sheets; icons are painted in GLSL (`paint.glsl.ts` arts, `items.glsl.ts` weapons and things) onto one sheet; an art without a picture shows its line glyph. Names after the script paint only those, to `.shots/hud/icons.png`. Portraits: `scripts/hero-portraits.ts` |
| `src/world/regions.ts`, `docs/WORLD_MAP.md` | the outer lands (#20): region table (Whisperwood, Glasswater Lake, Pale Steppe, Emberwick, Sundered Spires, Crownwall), noisy sector borders, `SITES`, `regionAt` for the HUD banner, minimap wash and scatter |
| `src/world/village/*` | Emberwick (#24): `prefabs.ts` procedural village kit (cottage ×3, inn, watchtower, windmill + sails rotor, chapel + bell, bridge, well, barrel, crate, cart, stall, lantern, fence; closed `MeshBuilder` parts so every wall bay/post/rafter is a structural member), `Emberwick.ts` layout on the Ember shelf (132, 166) + brook, `Villagers` (8 untouchable folk: flee on alarm, return after 9 s calm), `Fires.ts` (fallen-lantern fires); raid + Restore at the well in `EncounterDirector.updateEmberwick` |
| `src/world/scatter/*` | landscape scatter (#20): pure seeded `rules.ts` (per-region layers, jittered-grid Poisson disk, slope/water/shore/island/road/landmark/prop exclusion; `scatterChecksum`), `NatureKit` (baked KayKit kit `kit.bin` × 3 LODs, procedural fallback), `ScatterField` (one `InstancedMesh` per geometry, incremental distance LOD, palette + wind material, colliders, #21 slice sources, damage, save v5 `world.felled`) |
| `src/world/BladeGrass.ts` | blade grass v2 (#20): 12 m tiles of single-triangle blades within 60 m of the hero (near/far draw ranges), toroidal 1 m height/density texture refilled on a cell budget and on reshape, crater/cut scars from the terrain damage field, trample discs (hero + nearby enemies), wind; #128: `GrassPress`, a 1 m pressure grid every effect near the ground writes to (`src/visuals/vfx/touch.ts`, called by the VFX kit and the matter spawners), so blades lie flat under a skill and rise again |
| `src/world/GroundSnap.ts`, `src/world/bounds.ts`, `src/world/Veil.ts` | re-seat instanced scenery on reshape; per-zone walk bounds (open world x ±1290, z −1250…1290) with a soft inward push; the golden veil at the edge |
| `src/destruction/Slicer.ts` | pure plane slicing of `MeshBuilder` soup (#21): per-part Sutherland–Hodgman clip + convex-hull caps; volume-conserving, closed halves, composable |
| `src/destruction/SliceField.ts`, `src/destruction/Batches.ts` | slicing runtime (#21): sources (props; ruins/crags/grove trees still in their batches) promoted on first cut into an anchored stump + dynamic Rapier pieces; slick hot cuts, glow, interior colours, 6 ms/frame cut queue, piece budget; `groupParts` finds objects in merged batches |
| `src/destruction/Fracture.ts` | Voronoi fracture (#22): seeds biased to the impact, cells = the soup clipped by bisector planes (reuses Slicer), anisotropic grain for wood splinters; volume-exact, gap-free |
| `src/destruction/Structure.ts`, `src/destruction/Structures.ts` | structural integrity (#22): pure support graph (contact-derived supports, ground anchors, BFS reachability, load flow vs capacity, sag); runtime promotes a hut into fixed member pieces on the first blow that breaks one, then members shatter, creak (0.1–0.4 s), sag and fall; cuts re-solve it |
| `src/world/VoxelTerrain.ts`, `src/world/voxel/*` | volumetric formations (#23): SDF voxel volumes (`VoxelVolume`: CSG carve sphere/capsule/slab, add, ground flood fill → `detach`), Surface Nets (`SurfaceNets.ts`) + painting on 2 workers (`MesherPool`, `mesher.worker.ts`, `meshJob.ts`), 32³ chunks with static Rapier trimeshes (rebuilt ≤ 3 ms/frame), fresh-cut material + glow, op log saved in save v4; shapes/painters in `voxel/shapes.ts` (the Training slab + talus, spires 0/4/10 in `VOXEL_SPIRES`) |
| `src/world/TrainingArena.ts` | Training Grounds zone: arena terrain layout, props, decor |
| `src/game/Dummy.ts` | training dummy types, procedural dummy model, guard/poise rules |
| `src/training/*` | Training Grounds director, side panel, DPS stats, hitbox overlay |
| `src/combat/HitProbe.ts` | records hit-query shapes for the hitbox overlay |
| `src/game/*` | content tables, classes, enemies, flight, Pilgrim stats, skills |
| `src/visuals/hero/FloatingWeapon.ts` | a staff or wand as second weapon (#176) hovers round the shoulders and casts by itself: `LED` places it per gesture, `FROM` picks the side per element. A change of blades is one movement: `Stance.swap`, `Mage.lead` (the windup begins on the way), `WeaponCarry.handOver` (the other one travels home). Films: `showcase floating`, `showcase changes` |
| `src/game/emotes.ts`, `src/ui/EmoteWheel.ts` | the emote wheel (#207, **U**, `emote`): ten gestures outside, six moods inside; hold, point and let go, or tap and click, or 1–9 and 0. Not in a fight, in the air or in water (`PlayerController.emotesRefused`). Clips `Emote_*` come from `MOVES` in `build-hero.ts` (loops end in `_Loop`); graph state `emote` (ends by moving, acting or a blow; `steps` = the clip owns the feet); weapon put away, staff and spear hidden meanwhile. A new gesture: `MOVES`, `GESTURES`, a figure in `EmoteWheel.ts`. `npm run emotes:check -- elian` (every slice → `.shots/emotes/`), film `scripts/emote-reel.ts <hero> [attire]`, `__a.emotes.{state,gesture,feel}`, `tests/emotes.test.ts` |
| `src/ui/SkillPicker.ts` | click a key, take another skill for it (#176): one popup for the bar (right click, out of a fight; a left click always casts) and the Pairs tab's key list; skills by weapon, each with its weapon's picture. `npm run pairs:check` |
| `src/ui/UI.ts`, `src/ui/Minimap.ts` | DOM HUD, panels, journal; the minimap (the world map's painting and marks round the hero) |
| `src/audio/Audio.ts` | generative score (+ #17 combat percussion layer) and the mixer (#17): music/ambience duck stage, hitstop low-pass, SFX gate (impact silence), limiter + analyser meter, 32 voices with priority stealing; cue engine (`cue`, `chargeStart/Level/Stop`); every cue part is trimmed to its loudness tier (`levels.ts`, #108); legacy synth casts/impacts kept as a fallback, deduped per task against cues |
| `src/audio/cues.ts`, `cuePlayer.ts`, `levels.ts`, `synth.ts`, `spatial.ts`, `src/core/AudioBridge.ts` | #17, #108: per-ability `AudioCue` table (charge · release · impact · tail; samples + synth layers; ±4 % pitch, no repeats; weights heavy/cataclysm), built from element palettes (GALE, STORM, TIDE, SOLAR, FROST, STONE, LIGHT, VOID, ARCANE, STEEL) of recordings, never from saw or square waves; a loudness `Tier` per cue; `basic:<weapon family>` picked by the weapon in hand; `cuePlayer.ts` plays layers into any audio context and holds `ChargeVoice` (a held art: a quiet breath of its element that brightens, never climbs in pitch); `levels.ts` is generated by `scripts/audio-levels.ts --write`; synth primitives (sub, whoosh, crunch, zap, bell, splash, choir, shimmer, sparkle), PannerNode spatial helpers (HRTF/equal-power, inverse rolloff for 768 m, air absorption), the bus bridge (cast → release at the hero, hit → impact at the contact, kill/worldDamage/windup tells positional, foot-plant footsteps by surface); CC0 and public-domain recordings in `public/assets/audio/sfx/` (cut and levelled by `scripts/assets/build-sfx.ts`; 1.73 MB, fetched after the first gesture) |
| `src/audio/matter.ts` | what a blow meets (#153), pure: `bodyOf` (bone, armour, stone, spirit, straw), `groundMatter` (stone, earth, grass, sand, snow; water, ice, wood), `touchOf` (edge, axe, force, arrow). `World.groundMatter` answers for a point (footsteps too); `CombatAbilities.swingMeets` finds what a swing runs into and emits `meet`; `AudioBridge` plays `body:<body>` beside the weapon's hit and `strike:<matter>:<touch>` for the world. A miss is only the swing. Rubble (`rock_*`, `hit_dust`) only where there is stone |
| `scripts/assets/forge/*`, `usc.json`, `fetch-usc.py` | the sound forge (#153): crisp, full-band effects designed whole from CC0 film recordings (USC libraries on archive.org), the older CC0 packs and small synthesis; `dsp.py` the tools, `hits.py` what a blow meets, `elements.py` the elements. Never put a low-pass on a cue to calm it: change the recipe. Fight cues skip the HRTF panner (it takes the top off). A skill that strikes nobody emits `land`, so it still sounds. Do not fetch from freesound.org, bigsoundbank.com or opengameart.org: their robots files refuse AI agents |
| `src/assets/AssetManifest.ts`, `src/assets/AssetLoader.ts` | asset registry and loader (GLTF/meshopt/Draco/KTX2/HDR/audio), groups, cache, fallbacks |
| `public/assets/*` | committed, optimized CC0 assets (see `ASSETS.md`, sources in `docs/ASSET_SOURCES.md`) |
| `assets-src/characters/*`, `docs/CHARACTERS.md` | anime characters built from model sheets (#155): **read `docs/CHARACTERS.md` first** (skill `anime-character`); `kit.py` shared, one file per character, packed by `scripts/assets/pack-painted.ts` |
| `assets-src/blender/*`, `src/world/props/PropKit.ts` | Blender-built props (#74): `lib/aurelith.py` (closed, face-coloured parts → one mesh with a `_PART` id per vertex), `props/<name>.py`; `PropKit` splits the GLB back into `MeshBuilder` parts so slicing, fracture and colliders work, `World.adoptPropModels` swaps them in after the boot load, procedural builders stay as the fallback |
| `scripts/assets/*` | `build-blender.ts` (`npm run assets:blender -- <name>`), `optimize.ts`, `inspect.ts`, `itch-download.ts`, `kenney-download.ts`, `build-hero.ts` (`npm run assets:hero`) |
| `scripts/render-portraits.ts` | re-renders `src/assets/*-bust.webp` / `*-full.webp` from the hero lab (`npm run portraits`, needs `npm run dev`) |
| `scripts/` | deploy, asset fetch/optimize, smoke/shot/clip harness |

## Agent protocol (applies to every AURELITH ticket)

Read `AGENTS.md` at the repo root first. If it doesn't exist yet, do **#1** first. Summary:

1. **Branching.** Work in a worktree on a branch of its own, or on `main`, with small, focused commits (Conventional Commits: `feat(combat): …`, `fix(ui): …`). Reference this issue in the commit body (`Refs #N`, and `Closes #N` on the final commit). After every green milestone, not only at the end, bring it to the local `main` and push from there (Release flow, below). Never push a worktree's branch to `origin main`.
2. **Gates (all must pass before each push).** `npm run gates` runs the ones a change needs (below plus the feature checks its
   paths trigger). Run `npm run gates -- --all` once per wave and before a release. When adding a check, add it to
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
- Save data (v18) is `localStorage 'aurelith.save.v1'`; bump `SaveData.version` and migrate when the shape
  changes. The training run uses `aurelith.training` and never touches the main save.

## Release flow

The local `main` (the repo's main checkout, not a worktree) is where all work comes together. "Redeploy", "deploy", "release" and "make it live" mean all
of steps 1–3, in this order:

1. **Commit** in the worktree. **The full check run is the agent's job and comes before the merge**: `npm run gates -- --all` green on what will be merged.
   The release script does not replace it: it repeats only the build, the unit tests and the smoke test.
2. **Merge into the local `main`**, in the main checkout (the first line of `git worktree list`): `git fetch origin`, `git merge --ff-only origin/main`,
   then `git merge <branch>`. Resolve conflicts here. If the merge brought in work the branch was not tested with, run the gates again.
3. **Push and deploy** with the one official script, for the owner and agents alike: `scripts/deploy-release.sh --yes` from the main checkout (without `--yes` it asks).
   It stops if something is uncommitted, GitHub is ahead or the homelab can't be reached; checks; pushes `main` (never by force); lets the homelab
   build that very commit; and says "released" only when the page itself answers with it (`/version.json`). Safe to repeat.
4. Something wrong once it is live: `scripts/deploy-release.sh rollback` brings back the version before, then tell the owner and fix `main`.

Afterwards the local `main`, `origin/main` and the live game are the same: `scripts/deploy-release.sh status` shows all three. Say so, or say what differs.

- **Every agent may release to the homelab without asking** (owner, 2026-12-27: "You don't need my manual verification … Just deploy there"). It holds for finished work whose
  full checks are green, and for this one command: `scripts/deploy-release.sh` (`--yes`, `--dry-run`, `status`, `rollback`), run from the main checkout. It does not hold for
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

- Unit tests: `npm run test` (Vitest, `tests/`).
- Headless smoke: `npm run smoke`. Boots a production preview, enters the sandbox,
  casts all 18 arts (`SPELLS` in `scripts/smoke.ts`) + 11 Tidal forms via the debug API, asserts no console errors, checks
  `mode === 'playing'`, and checks that a production build **without** `?debug=1` does not expose
  `window.__aurelith`. Software GL by default; `SMOKE_GPU=1` (what `gates` uses) takes the machine's GPU route.
  `SMOKE_URL=http://100.117.44.99:4180 npm run smoke` tests the homelab deploy.
- Screenshots: `npm run shot -- hud-default -- --frames 30` → `docs/shots/hud-default.jpg`.
  Options: `--url`, `--setup "<js>"`, `--frames`, `--size 1280x720`, `--out`, `--query`.
- Clips: `npx tsx scripts/clip.ts <name> -- --frames 60 --fps 30 [--setup "<js>"] [--gif]` →
  `.shots/<name>/frame-*.png` (plus `docs/shots/<name>.gif` with ffmpeg).
- HUD footprint: `npm run hud:metrics` (asserts total ≤9%, hotbar ≤4.3%, text ≥11px).
- World map (#137): `npm run map:check` (production preview, real keys and mouse): minimap click and O open it, Esc and O close it, the hero's mark at five places, wheel, drag, two-finger and trackpad pinch, "back to me", click card, the world's trees on the chart, longest paint slice < 25 ms. Pictures → `docs/shots/137/`. `tests/worldMap.test.ts`. The shield and quiver come from `scripts/assets/build-weapons.ts` too (`WORN_MODELS`).
- Hollow Court (#152): `legend:check` also asserts the place, the leap and the edge. Look: `npx tsx scripts/court-look.ts <name>` (four poses), `scripts/entrance-look.ts <name>` (the entrance, moment by moment) → `.shots/court/`; film with sound: `scripts/sound-reel.ts court`.
- Water (#153): `npx tsx scripts/water-look.ts <tag> [low,along,down,out,lip1…lip6,wade,ankle,wade-side,stand,swim,swim-side,tread,sprint,away,wave,foes,wet,lake,leap,plunge,dive]`
  (a preview on 4181 or `LOOK_URL`; `LOOK_TIME=day|dawn|gold|night`, `LOOK_HERO=elian`) → `.shots/water/`; no names: the four beach poses. Film: `scripts/sound-reel.ts swim`, which
  also names every stretch where the picture or the game stood still. `tests/swim.test.ts`. `__a.water.state()` (`surf`: the wave at the hero's x).
  Judge its cost by the median frame, not by mean fps: uncapped, the GPU queue fills in some runs and not in others, and the mean jumps by a third.
- Relic-tech look, boss presence, weapon stage (#152): `npm run legend:check` (production preview, ~30 s): the Warden's arrival, skip, dusk per phase and fall (`src/core/BossPresence.ts`,
  mode `arrival`, `World.setDread`; `__a.boss.{begin,state,wound,slay}`), and the eight weapons on the stage (`src/ui/WeaponStage.ts`, its own renderer, alive only on that screen). Models:
  `/usr/bin/node --import tsx scripts/assets/build-weapons.ts [names] [--shots]`. Drawn HUD beats: `src/ui/HudFx.ts`. Styles, in order: `anime.css`, `panels.css`, `relic.css` (last word).
- HUD editor (#151): `npm run hud:editor` (production preview, real mouse, ~50 s): Settings → Interface → Edit HUD (`src/ui/HudEditor.ts`) resizes each
  part (`HUD_PARTS`, `interface.<part>Scale`, 0.6–1.6, CSS `--<part>-scale` = whole HUD × part) at three screen sizes; sizes survive a reload.
- Locomotion feel: `npm run loco:metrics` drives real key events at a fixed 60 Hz step and logs
  the velocity curve, 0→jog rise (0.15–0.25 s), walk/sprint speeds, the sprint pivot (sideways
  frames ≤ 2), jump anticipation/apex/variable height, the dash, and planted-foot drift per stance
  for walk/jog/sprint and locked-on strafing/backpedal (#48; ≤ 3 cm median, from `__aurelith.state().hero.feet`). Tuning lives in `LOCOMOTION`
  (`src/game/Locomotion.ts`).
- Physics (#5): `npm run physics:check` (production preview, fixed step): walks into a hut ×2 (never
  enters its body-height footprint), knocks a golem into the hut and into a wisp, times the step with
  300 debris bodies, breaks the hut → `docs/shots/5/hut-rubble.jpg`, and asserts `world.bodies.len()`
  is stable over 5 resets. `tests/physics.test.ts` covers the heightfield convention, the crater ball
  drop (≤ 5 cm), wall sliding, piling and the budget. `?debug=1` → **P** draws every collider; the perf
  HUD shows `phys` step ms and bodies. `__aurelith.physics.{stats,toggle,props,raycast,groundAt,walkTo,shove,spawnDebris,reset}`.
- Terrain (#18): `npm run terrain:check` (production preview; `TERRAIN_SHOTS=0` skips shots): in-view terrain draw
  calls ≤ 60, a 6 m crater re-uploads < 400 KB, 200 craters each < 33 ms, no floating instances after a 10 m crater and
  a 60 m cut, LOD seam sweep shots, walking out through all four passes, the veil holding the player inside x ±1290 m,
  and edits surviving save + reload (a new journey clears them). `tests/terrainV2.test.ts` covers heights and edits.
  Splat textures: `npm run assets:terrain` (ambientCG sources in `.cache/assets-src/terrain/`). Settings → Graphics →
  Faceted terrain. `__aurelith.terrain.{stats,carve,sample,facets,edits,prepare,heightAt}`.
- **What a check is for** (owner, 2026-12-27): only what is needed. A gate must be able to fail, checks play and not pictures, and takes its lists from the game's own tables (the smoke test casts every skill in `SPELLS`). The gates make no contact sheets or clips; `npm run gates -- --shots` does, and so does a check run by hand.
- Start (#217): `npm run boot:check` (production preview, ~20 s): seconds to the title, programs linked by entering the Training Grounds (≤ 12; Windows builds each slowly, so count them), the longest stand-still.
- Perf (#35): `npm run perf:tour` (GPU route: headless on orion, headed WSLg on absolute; 1440×900, production preview): fps / p50 / p95 / draw calls at the start,
  the three shrines, the ESE pass, the outer lands and the veil; `PERF_CRATERS=200` repeats it after a crater field,
  `PERF_URL` tours a deploy. Both GPU routes disable vsync, so fps is uncapped throughput; on WSLg p95 shows ANGLE queue
  back-pressure (a ~50 ms frame every ~13). Judge hitches with `graphics.fpsCap` 60. On absolute the window is headed:
  don't run it while the owner is playing. orion baseline (2026-12-22): 145–185 fps, p95 ≤ 7.6 ms, 279–651 draws.
- Slicing (#21): `npm run slice:check` (production preview, GPU): one 87 m Cleave in the Training Grounds slices
  3 trees, the mountain-slab test block, 4 pillars and a hut (anchored stumps, tops slide off), re-slicing to
  generation 4, Reset world restores; in the valley a Cleave through 15 grove trees (no slice > 12 ms; impact frame ≤ 100 ms, #40)
  and a cut that severs a crag spire beyond the walk bounds. Shots + `cleave-clip.webp` → `docs/shots/21/`.
  `tests/slicer.test.ts`, `tests/batches.test.ts`. A mouse-drawn Cleave (#55) cuts what the stroke touches first, in the plane through the camera and the stroke (`Destruction.sliceStroke`, `__a.aim.cleave()`); `voxel:check` strokes across the slab and a tree row with the real mouse (`VOXEL_ONLY=stroke`). Debug `cast('cleave', { path })` keeps the ground-path cut. The stroke's slash (`src/visuals/vfx/StrokeSlash.ts`: a white-hot, golden-glow blade line along the drawn stroke at the median depth of what it touched; sweep, tip star, fade) is shot by `npx tsx scripts/slash-shots.ts` → `docs/shots/cleave-slash/`; `__a.aim.cleave().slash`.
  `__aurelith.slices.{stats,pieces,sources,cut,plane}`.
- Fracture + collapse (#22): `npm run fracture:check` (production preview, GPU): Starfall on a cottage blows out the near
  wall and the roof caves in within ~1 s, a second Starfall levels it (clip); a Cleave through the gable cottage drops
  its roof; a boulder shatters into ≥ 8 Voronoi chunks (break-frame shot); a tree hit at its base falls away from the
  blow with its stump anchored; five houses levelled at once hold ≥ 45 fps (HUD, fps cap 60); a ruined valley hut stays
  ruined after save + reload (save v3 `world.ruins`). Shots → `docs/shots/22/`. `tests/fracture.test.ts`,
  `tests/structure.test.ts`. `__aurelith.slices.{structures,timing,shatter}`. Collision layer `LAYER.MEMBER`: standing
  building members (solid to characters, projectiles and big pieces; debris passes through).
- Voxel formations (#23): `npm run voxel:check` (production preview, GPU): a charged Cleave severs the Training slab's
  top, which slides off its planar, fresh-cut face as a rigid body (clip); Hollow Purple bores a tunnel the hero walks
  through (shot from inside); 3 charged Starfalls dig ≥ 8 m (no depth clamp); edit → swap ≤ 150 ms, worker mesh time,
  main-thread edit/swap ms; voxel memory (≤ 64 MB); a Cleave severs a valley spire; voxel ops survive save + reload
  (save v4 `world.voxel`), a new journey restores them. Shots → `docs/shots/23/`. `tests/surfaceNets.test.ts`,
  `tests/voxelVolume.test.ts`. `__aurelith.voxels.{info,stats,top,solid,carve,tunnel,cut,ops,ready}`. Blasts with a
  `craterRadius` carve formations (on a top: straight down); `DestructionOptions.tunnel` bores along a path.
- Climbing (#53): `npm run climb:check` (production preview, real keys, fixed steps): W + Space up the Training slab's
  terraces (jump + ledge mantle, `LOCOMOTION.mantle`: lips ≤ 2.5 m over the take-off) onto the crown and 3 s standing
  (drift < 5 cm); flight (`, Space, W, `; #64) lands on the slab top, on a Cleave-cut stump and on a valley spire's crown.
  `World.groundAt` has no height cap (tops stand 20+ m over the terrain); flight's ground is `groundAt` too.
  `__aurelith.teleport(x, z, y)` drops onto the surface below `y`. Shot → `docs/shots/53/`. `tests/mantle.test.ts`.
- Lighting (#19): `npm run lighting:shots` (production preview, GPU, 1440×900, fps cap off): the start, three shrines
  and the Crownless Arch at fixed camera poses plus Hollow Purple mid-cast, shot at High → `docs/shots/19/<pose>-<tag>.jpg`
  (`LIGHT_TAG=before|after`, `LIGHT_SHOTS=0` for timings only, `LIGHT_TONE=agx` to A/B the operator), the frame cost per
  pose at Medium and High, and (`after`) `presets.jpg`, one pose under each preset. IBL is a PMREM of the sky dome
  (`Sky.makeEnvironment`); shadow tiers are Low 1024/40 m, High 2048/64 m soft, Ultra 4096/96 m soft
  (`World.setShadowQuality`). `__aurelith.post.{state,toneMapping}`.
- Hollow roster (#14): `npm run enemy:check` (production preview, GPU, Training Grounds + a valley siege): all six kinds
  (+ the elite vanguard) spawn; contact sheet idle · windup · hit · falling · dissolving → `docs/shots/14/contact-sheet.jpg`;
  toe-ball drift per stance ≤ 5 cm for the husk (walk, run), vanguard and archer; six idle husks out of phase (clip); a husk
  windup breaks on any blow, a golem shrugs off light hits until its poise breaks (INTERRUPTED, telegraph removed); deaths
  dissolve with ash and a soul mote and the XP lands with the mote; ≤ 2 melee tokens; 30 husks ≥ 60 fps; a verdant siege
  through real Starfalls (also in `npm run smoke`); #60 `cleave`: one real-mouse Cleave stroke cuts 3 husks and a wisp in two (caps within 10° of the
  stroke plane), the halves part and go to ash, the XP motes land, the stroke's worst frame does ≤ 50 ms of work (fps cap 60) with no shader
  linked, a surviving Warden wears a scar; contact sheet → `docs/shots/60/`. `ENEMY_ONLY=roster,feet,desync,windup,death,tokens,perf,siege,cleave`.
  Assets: `npm run assets:hollow`. `__a.hollow.{list,feet,fx,kit,force,hold,hit,drive}`, `__a.siege.{begin,state,at}`,
  `__a.spawnEnemy(kind)` with `husk|vanguard|archer|flyer|wisp|golem|warden`.
- Weapons on the run (#213): `npm run run:check` (production preview, real keys, ~55 s; `RUN_HERO=elian|seraphine|male-fighter|female-mage`, `RUN_ONLY=katana`, `RUN_SHOTS=0`, `RUN_URL`):
  start, run, turn, jump, stop, walk with every family drawn and away; rays along weapon, scabbard and shield against the posed skin (`__a.motion.through()`): nothing held goes through
  the body, nothing turns more than 14° in the hand. Pictures → `.shots/run/`. Each weapon's place on the run is `RUN` in `procedural/Arms.ts` (`still`: standing too), carried by
  `WeaponPose.carry`; never leave a weapon to the clip's fists. A clip stretched to our pace can do the splits: look at a new gait from the side at full speed. Film with sound:
  `REEL_HERO=elian npx tsx scripts/sound-reel.ts run 1/2`.
- Playstyles (#112, #113): `npm run styles:check` (production preview, GPU): takes each of the ten playstyles in the Training Grounds and plays every key with
  real keys and mouse: every skill goes off, every attack hurts, the Ultimate empties the gauge; then the combinations must pay (Sunrend → Cinderquake,
  Thunderstep → Skyclap, Icicle → Stormlance / Skybolt). `STYLES_ONLY=noon,thunder,combos`, `STYLES_PORT`. Reels: `npm run showcase -- styles pass2`.
- Anime Arts II (#26): `npm run ultimate:check` (production preview, GPU, Training Grounds, real keys + fixed steps): Resonance
  fills from damage and the portrait arc shows it; `T` (#57; X before) refuses below full; at full it goes off at once, the world runs on and the camera stays the player's (#114);
  the Sanctum (ink grade, trapped Hollow, 20 Starbolts at a moving Runner with 0 misses, shatters at 12 s); Requiem sticks 40–80
  blades and detonates them all; Chains binds 5 of 6 dummies and the recast yanks them; Gravity Repel
  throws dummies + bodies, Collapse gathers ≥ 30 bodies with the physics step ≤ 4 ms and launches them; the Warden's eclipse beam
  clashes with the Solar Cannon and mashing wins; balance vs the old arts' median. Shots/clips → `docs/shots/26/`.
  `tests/animeArts2.test.ts`. `ULT_ONLY=cast,sanctum,requiem,grand,chains,gravity,clash,balance`.
  `__a.ultimate.{state,fill,set,cast,eclipse,press}`.
- Anime Arts I (#25): `npm run arts:check` (production preview, GPU, Training Grounds, real keys/clicks + fixed steps): on a fresh
  loadout Q E R F Z cast the skills, C the guard and 1 2 3 the buffs (#215); the Loadout tab (click art → slot) puts Moonfang on Q and the
  real key casts it; the Training picker writes a skill and a buff slot (buff slots offer only buffs); the loadout survives save + reload + Continue; a contact sheet (anticipation · release · impact · dissipation) and
  a clip per new art; Hundredfold blinks to 6 dummies, returns, sheathes, then all 6 cuts land in one tick; Black Corona (only in its stance: 33 ms
  after a contact earns a 2.5× eclipse crit, 167 ms does not, the stance doubles the window); a charged Moonfang slices a tree row,
  a cottage and the mountain slab on one line; the Solar Cannon steers and melts a trench; Dawnbringer leaves a ≥ 10 m crater;
  damage per focus of each new art within ±25 % of the existing arts' median. Shots → `docs/shots/25/`. `tests/animeArts.test.ts`.
  `ARTS_ONLY=loadout,sheet,hundredfold,corona,moonfang,world,balance`. `__a.loadout.{get,set,reset,open}`,
  `__a.arts.{state,coronaPress,resetCorona,face,cost}`.
- Audio (#17): `npm run audio:check` (production preview, real WebAudio, Training Grounds): payload ≤ 6 MB, the sample
  library loads after the first gesture, every cue auditions (Training panel → Audio audition), Hollow Purple and
  Honoikazuchi duck music/ambience to −10 dB with the 75 ms SFX gate and music low-pass (bus-gain log printed), a source to
  the camera's left is heard on the left (stereo-side maths + an offline PannerNode render), 120 cues in 3 s stay ≤ 32 voices
  with the limiter peak < 0 dBFS, mute silences the output. `tests/audio.test.ts`. `__a.audio.{state,cues,cue,side,resetMeter,init}`.
  `AUDIO_ONLY=audition,mix,blows,stress` runs parts (own `AUDIO_PORT` each, side by side). Films with sound (capped at 60 fps: uncapped, the GPU's queue fills and the game stalls for seconds): `npx tsx scripts/sound-reel.ts hits|world|skills|greataxe|spear|katana|water|swords|spells|spells2|ultimates|guards|moving|court|swim`.
  Levels (#108): after changing a cue or a sample run `npx tsx scripts/audio-levels.ts --write`: it renders every cue offline and trims it
  to its tier (no flag: checks for silent, cut-off, hot and off-target cues; `--wav` writes them to `.shots/cues/`). `--against <commit>`
  compares held charges and the mix with an older commit, `--audition` renders `.shots/audition.mp3`. Rebuild samples with
  `npx tsx scripts/assets/build-sfx.ts [family…]` (sources in `.cache/assets-src/audio/`).
- VFX (#16): `npm run vfx:check` (production preview, GPU, Training Grounds): a contact sheet of 13 signature arts at four beats
  (anticipation, release, impact, dissipation) → `docs/shots/16/contact-sheet.jpg`; 100 casts leave renderer geometries /
  textures / programs and scene materials / objects flat; a Medium-preset stress test (an art every 120 ms for 6 s, fps cap
  off) ≥ 60 fps. `VFX_ONLY=sheet,alloc,stress`, `VFX_SHOTS=0`. Screen ripple: `PostFx.shockWave` (pmndrs `ShockWaveEffect`,
  own pass, enabled only while a ripple plays; off with Settings → Impact frames). `ParticleField` uploads only its live
  prefix. `__a.vfx.{stats,kit,clear}`.
- The attack key (#69, #103): `COMBAT_ONLY=attack npm run combat:check` (`FAM=longsword,staff` splits it): per weapon, V with no
  lock strikes ahead with the cursor behind (no turn), a hold shows only the ring, mashed, locked in and out of reach, held 3 s,
  in flight; what stops it; Tidal and resting stance. Settings v6 (`migrateAttackKey`): V → attack, lock-on leaves it; v8: a
  saved Tab lock is dropped (a lock key the player chose stays). Reel: `npm run showcase -- attack`. `tests/attackKey.test.ts`.
- Action verbs (#15, #86, #87): `npm run combat:check` (production preview, GPU, Training Grounds, real keys/clicks + fixed steps): lock-on by middle
  click on all 7 dummy types with the reticle, switching and letting go (the wheel zooms, #68), Tab does nothing, one click only
  marks and a double click locks and attacks, a 90° target swung into frame; per weapon family a
  double click attack-moves and every non-crit swing deals the same damage, swings rotate, hits per second rank twin blades and katana >
  longsword > spear > bow > staff, and a press 0.15 s before ready is buffered; double-tapping does nothing, Shift and Alt carry every
  family the same distance (±5 cm), blades rotate their evades; a perfect dodge (Shift ≤ 0.12 s before a Striker blow) gives witch time
  (runner 0.3×, hero 1×) and a late one doesn't; a timed Parry staggers the Striker (#97); a Bulwark's poise breaks; a flight dive.
  Clips → `docs/shots/15/`. `tests/combo.test.ts` (buffer, damage and speed by family, swing sets, lock picking/cycling).
  `COMBAT_ONLY=lock,basic,evade,dodge,parry,poise,dive,tidal,bindings`. `__a.verbs.{state,lock,cycle,unlock,dodge,parry,press,jump,enemy}`.
- Elements (#77): `npm run elements:check` (production preview, GPU, Training Grounds, fixed steps): Starfall sets a dummy and the ground
  alight and a Tidal form turns both to steam; soaked + Frost Nova holds a runner and raises ice spikes, a heavy blow shatters it (×1.5), the
  Warden is never held; Thunderclap arcs between soaked targets; Bastion from the real key and mouse (click across the aim, drag along a
  line), an archer's bolts stop at it, break a block and get through, a husk walks around; the Stone set (#101: Upheaval's pillar ridden and set down again, a wall lifted, Boulder plain, burning, soaked and out of a wall); Tide and Frost magic (`tide`, `ice`: #101, each skill, its counter and what it meets; reels `showcase -- tide frost`); a Starbolt and a bolt burst in the air, a golem's
  slam is answered by a blast; the Warden's slam burns the hero; 12 patches + 4 walls ≥ 60 fps and 100 casts leave GPU resources flat.
  Shots → `docs/shots/77/`. `ELEMENTS_ONLY=steam,freeze,conduct,storm,gale,wildfire,wall,stone,tide,ice,clash,hero,steel,load`. `tests/{elements,surfaces,clash,bastion}.test.ts`.
  `__a.elements.{state,surfaces,paint,status,clear,cover}`. A new art: add it to `table.ts`, then one call at its release or impact.
- Emberwick (#24): `npm run village:check` (production preview, GPU, sandbox): the village inventory (≥ 10 cottages + inn,
  tower, windmill, chapel, bridge, well, street props); arrival brings a 5-raider Hollow raid, villagers flee and AoE leaves all
  of them at hp 100; clips of a Cleave through the watchtower, a Starfall opening a cottage (interior), Hollow Purple through a row,
  Rasengan through a cottage, the windmill toppling, the chapel bell falling (tolls) and a lantern fire; ruins survive save +
  reload + Continue (save v5 `world.ruins`); "Restore Emberwick" (E at the well) stands it all back up; perf on High and 60 s of
  continuous destruction ≥ 40 fps (cap 60). `VILLAGE_ONLY=raid,tower,…`, `VILLAGE_SHOTS=0`. `npm run village:tour` shoots six
  poses. Shots → `docs/shots/24/`. Training panel: Spawn cottage / tower / tree row. `__a.village.{props,villagers,raid,restore,
  interact,damaged,effects}`, `__a.training.prefab(kind)`.
- Landscape (#20): `npm run world:check` (production preview, GPU): each outer region is named on arrival, one Cleave
  fells 6 Whisperwood scatter trees, a Starfall breaks a boulder, the felled trees survive save + reload as stumps (save v5
  `world.felled`) and a new journey stands them back up. `npm run world:tour` (`TOUR_TAG`, `TOUR_ONLY`, `TOUR_SHOTS=0`)
  shoots and times ten fixed poses → `docs/shots/20/`. `tests/scatter.test.ts` pins the scatter checksum (update it
  deliberately when retuning `BIOMES`). Kit: `npx tsx scripts/assets/build-nature.ts`. `__a.scatter.{info,near,region,
  deep,grass,tune,show,casters}`.
- Blender props (#74): `npm run props:check` (production preview, GPU, sandbox): Emberwick's crates wear the 424-triangle model, one blocks
  the hero, a plane cut and a Starfall break them, Restore stands them back up, and with `crate.glb` missing the procedural crate stands in
  at the same draw calls. Shots → `docs/shots/74/`. `tests/propKit.test.ts` (closed parts, budget, colours, slicing).
- Motion (#76): `npm run motion:probe` (production preview, Training Grounds, real keys, fixed steps; `-- --only stop,turn180`,
  `--strips`, `--clips`, `--hz 30|144`, `--tag before --out <dir>`, `MOTION_URL=`): start, stop, turns, gait changes, jumps, evades, every
  weapon's attacks, cast → move, cast → cast, hits and lock-on circling. Per case: `body`/`legs` = the largest one-frame change of a joint's angular
  velocity (° per frame², a pop is > 9 in the body), strike snap, head jerk, planted-foot slide. A clean jog already reads ~21 in the legs
  (the CC0 clip plants its foot in one frame). Limits per case in `LIMITS`. Look at the strips too: numbers don't see an ugly pose.
  `tests/animGraph.test.ts` runs the real graph and clips headless in Node (foot drift in all directions, facing, pops, 30/60/144 Hz).
  `__a.motion.{clear,sample,mark,take,hurt,perform}`.
- Ability animation (#12): `npm run ability:sheet` (one frame per art at its release marker →
  `docs/shots/12/ability-release-sheet.jpg`) and `npm run pose:pop` (spam each class's basic attack 5 s; outside the strike
  a joint may turn < 23° in one frame, and that turn may change by < 18°). Both drive `hero-lab.html` on `npm run dev`.
  Gameplay fires from `Mage.perform(id, { release })`; add arts to `ACTION_ANIMS`.
- Skill shots + attack-move (#31, #54, #56): `npm run aim:check` (real key/mouse events, Training Grounds, fixed
  step): in the default click-cast mode (settings v2 `controls.castMode: 'click'`) an art key arms its preview and
  never casts, left click casts at the preview, a held left click charges (Zoltraak reach grows monotonically to the
  82 m sniper), self arts fire on the key; right-click/Esc/the same key cancel, another key switches; release-key and
  Quick cast modes still work; the Starfall preview drapes over the Training slab (vertex = surface ± 0.3 m) and in
  flight the Purple path runs from the hand down to the cursor on the ground (#96; `__a.aim.drape()`, shots → `docs/shots/56/`). Checks that cast with
  key holds (arts, ultimate) pin `castMode: 'skillshot'`; per class a double click shows the reach ring at `basicRange` and the hero walks into
  reach and keeps striking; W/Space/ground/a double click on another mob end or redirect the chase within one frame.
  Shots → `docs/shots/31/`. `tests/aimShapes.test.ts` covers the shape maths.
  #62: the Rasengan preview draws the orb's real arc (`rasenganPoint`, the VFX flies it; an aimed throw leaves from the
  preview's start); every Zoltraak is straight (owner, 2026-12-26), preview = beam = hit path. `aim:check` compares orb samples and hit
  paths with `__a.aim.path()` / `__a.vfx.orbs()`; shots → `docs/shots/62/`. `tests/flightPaths.test.ts`.
- VRM heroes (#75): `npm run vrm:check` (production preview, GPU): `?rig=classic` requests no VRM; the default plays every art, Tidal
  form, ultimate, class kit, dodge, parry, flight and a death for both heroes without a console error; planted feet ≤ 3 cm; blinking and
  cast expressions; without the `.vrm` files the current hero stands in; look, class and action sheets → `docs/shots/75/`; fps with and
  without. `VRM_ONLY=lazy,fallback,play,feet,face,sheet,actions,fps`, `VRM_PORT`, `VRM_SHOTS=0`. Any other check runs on the older heroes with
  `AURELITH_QUERY=rig=classic`. `tests/vrmRetarget.test.ts`. Models: `npm run assets:vrm` (refuses a source whose embedded licence isn't CC0).
  Lab: `/hero-lab.html?rig=vrm`, `?layout=versus`, `?vrm=/my-hero.vrm`; portraits: `npm run portraits -- --rig vrm`.
- Camera (#68): `npm run camera:check` (production preview, GPU, Training Grounds, real right-drags and wheel, fixed steps): pitch
  −20°…80° (invert Y), the angle stays through walking and click-to-move (once dragged, the run no longer re-centres it), wheel
  16 → 0.9 m eased with finer steps close up, the head ≈ 58 % of the height at the face (fov 30°), wheel zoom while locked, a lock /
  attack / cast eases a close-up back and it returns, 36 angles around the slab, a house, a slope and a tree never under ground or
  through a wall. The right button only looks, at every distance (#97).
  Shots → `docs/shots/68/` (never framed up a skirt). `tests/cameraRig.test.ts`; `tests/outfitCoverage.test.ts`: tights or
  trousers over every hero's hips and thighs. `__a.cameraState()`.
- Backpack (#58): `npm run inventory:check` (production preview, sandbox, real keys/mouse): B opens/closes, Esc closes, I opens the same
  sheet, W is ignored while open; equip by click + Equip, right-click and drag onto a gear slot; right-click drinks a draught;
  discard asks first; Sort; a full bag (30) leaves loot on the ground with a toast and E takes it once there is room; the bag survives
  save + reload + Continue (save v8). Shot → `docs/shots/58/backpack.jpg`. `tests/inventory.test.ts`.
  `__a.inventory.{state,open,award,draught,fill,clear,equip,use,discard,sort,select,pickUp,autoEquip,hurt}`.
- Blade skills (#83): `npm run blades:check` (production preview, GPU, Training Grounds, real keys): each skill's effect and its counter:
  Flashcut's 0.25 s tell and 0.4 s open miss, Stillwater and Oath answering only inside their windows, Shield Rush with and without a shield
  (bolt, guard, carry, slam into a Bastion wall), Sunder's line and spared footing, Rallying Light, the weapon lock in sandbox and Training,
  100 casts flat with no shader link. `BLADES_ONLY=keys,flashcut,stillwater,petal,reed,shieldrush,oath,sunder,rally,stone,lock,flat`. Shots →
  `docs/shots/83/`. `tests/blades.test.ts`. Watch them: `npm run showcase -- blades`; poses: `npm run swing:lab -- katana --actions flashcut,petal`.
  `__a.blades.{state,strikeHero}`; `__a.cast('reed', { charge })` holds the key for that share of 1.6 s. An art bound to certain weapons lists them in
  `ART_REQUIREMENT` (`only('katana')`); `loadoutFor(family, saved)` takes arts a blade no longer knows off its bar.
- The other blades (#83, #101): `BLADES_ONLY=spear,twin,axe,winter npm run blades:check`: each skill's hits, its tell, its counter and an interaction;
  `lock` and `flat` cover them too. Their poses: `npm run motion:probe -- --only skills-spear,skills-twinblades,skills-greataxe,skills-katana`. `npm run showcase -- families [--only undertow,…]` films each skill and interaction. `tests/families.test.ts`.
  `__a.families.{state,twin,edge}()`: the thrown spear and ice spikes; tempo, brand, shears; High Noon and shots swallowed.
- Zoltraak's kit (#112): `npm run arcane:check` (production preview, real keys and mouse): stacks spent and back one by one, a click kept through the gap, a
  Barrage of twelve beams one after another (three stacks), runes written and spent by Convergence. Skills with stacks: `CHARGES` in `content.ts` (rules in `Pilgrim`: `stacksLeft`, `inGap`,
  `resting`, `countOf`); runs of casts: `REPEATS`; the number on a slot is stacks or casts left (owner: both count as stacks), a cast that waits outside `REPEATS` (the yank of Chains) tells `Pilgrim.offer`; dashes that come back on a hit, at most so many in a row: `IN_A_ROW` (`combat/lastStep.ts`, `Pilgrim.landed`). Shots → `docs/shots/zoltraak/`. `tests/stacks.test.ts`. `__a.aim.{runes,count}`.
- The small things of 2026-12-26 (sheathing, hovers, walking with a lock on, two-digit basics, numbers reset): `npx tsx scripts/small-check.ts` (~25 s).
- Runehands: `npm run hands:check` (production preview, real keys and mouse): Lodestone hangs, slows, draws in slowly (`stonePull`), is sent off by its key (`REPEATS`), or taken by Elsewhere
  with the cursor on the ball (`HandArts.stoneMarked`; the slot shows `lodestone-away`) and set down anywhere; Recoil's fan; the reach ring red while a skill rests; Dash's hover; nothing square
  round a slot. `__a.aim.stone()`. Film: `SMOKE_URL=… npx tsx scripts/arcane-reel.ts pull,send,away,recoil`. Shots → `docs/shots/hands/`.
- Defences that go along: `npm run defence:check` (real keys): Cloister (a buff since 2026-12-26, in Aegis Ward's place: a whole sphere of 162 hexagons, `hexSphere`, with `Vfx.setWard`'s shell round it) and Hallowed Ground (knocks back whoever comes in, `shove`) stay with a running, jumping hero, Rainfall soaks within half a second, Rune Mirror stuns (`Enemies.stun`, `GuardArts.stunHero`; heavier ones 60 %, bosses only halt; 3 s before the same one can be stunned again). The look of a stun: `visuals/anim/Dizzy.ts` (the upper body goes round, on heroes and Hollow) and an icon over the head (`combat/elements/StatusChips.ts`: every debuff, over enemies and the hero); `__a.guards.{stun(id),stunHero()}`. Stills of all of it, and of the bar: `npx tsx scripts/stun-look.ts [cloister,foes,heroes,bar]` → `.shots/stun/`. Film: `scripts/arcane-reel.ts dome,hallow,rain,stun`.
- Above the bar: `src/ui/EffectRow.ts` shows what is stored up or running; each layer of skills adds its own in `effects(out)`. A dash that comes back on a hit has ticks on its rim (`Pilgrim.rowOf`), never a number: numbers are stacks and casts in a row (`countOf`).
  (`Enemies.stun`; heavier ones 60 %, bosses only halt; 3 s before the same one can be stunned again). Shots → `docs/shots/defence/`. Film: `scripts/arcane-reel.ts dome,hallow,rain,stun`.
- Builds (#80): `npm run builds:check` (production preview, real keys): a v9 save loads with nothing lost; a staff refuses blade arts, frost spells need frost, a longsword unlocks Cleave; a two-handed weapon returns the off-hand to the bag; the sandbox casts every art bare-handed. Shots → `docs/shots/80/`. `tests/builds.test.ts`.
  `__a.builds.{state,equip,unequip,armoury,swap,give}`.
- Input ownership (#32): `npm run input:check` (from the title, real input): leave guard on/off, fullscreen +
  `navigator.keyboard.lock()` on the title click and F9, right-click cancelled on canvas/HUD/panel, Ctrl+S/D/F/P,
  F5, Alt+←, Backspace, Tab cancelled in play, text inputs and the settings sheet untouched, `Ctrl+Q` chord
  casts. Bindings accept `Ctrl+`/`Alt+` chords (`Ctrl+Digit1`). Harness pages accept "Leave site?" prompts.
  On absolute, headed WSLg windows take focus: set `AURELITH_GPU=headless` while the owner is using the machine (orion is
  headless already).
- Aim in 3D (#96): the cursor's 3D point (enemy body, rock, roof or ground; `cursorPoint`) is where the shot goes from the
  hand. One path per travelling art (`buildShotPath`, `src/game/aimPath.ts`), committed with the skill shot and flown by the
  effect, measured by the hit test and drawn by `AimPreview` (in the air; draped where it runs low; a landing disc or an
  air cap at the end). Level fire (hero < 2.5 m above the target's ground) raises a
  ground point to body height and rides the terrain; otherwise a straight line. Stops: ground always; rock and walls for
  arts that don't cut them; houses and props for zoltraak tap, rasengan, gravity, dawnbringer. Destruction only where the
  path runs near the ground or strikes. Placed circles are limited by true 3D distance. Ranges (`SKILL_RANGE`): zoltraak
  28 / 82 charged, beam 22, purple 34, rasengan 17, moonfang 60 / 90, cannon 46, gravity 42, dawnbringer 30, starfall 22,
  thunder 28, chains 24, requiem 30, bastion 18; descriptions append `rangeNote`. A new travelling art needs a `TRAVEL`
  profile and `pathHalfWidth`, never its own geometry. `tests/aimPath.test.ts`; `AIM_ONLY=base,paths,acceptance,chase npm
  run aim:check` (acceptance: ground, Training slab, 12 m hover; shots → `docs/shots/96/`). `__a.aim.path()` gives the
  preview's flight, the last cast's and the live effect positions. Reel: `npm run showcase -- aim`.
- Caster footing (#66): `npm run footing:check` (production preview, GPU, Training Grounds): Hollow Purple on open ground digs its
  trench ahead but not under the feet; from the slab top it bores the rock ahead and the hero keeps standing on rock; charged
  Rasengan / Zoltraak / Moonfang aimed just in front leave the footing untouched. Projectiles, beams and slashes pass
  `spare: this.footing()` (`DestructionOptions.spare`): trenches fade out within 1.6 m (full depth by 4 m; stored in the cut
  edit as `spare`, replayed on load), craters shrink clear of it, voxel bores keep their floor at the feet. Blasts centred on
  the hero (Frost Nova, Tidal Forms 1/8/9 and the whirl) dig a ring around it (`ringAround`: 0.9/1.7 m footing, the bowl
  measured from its edge; on a formation top a ring of bites); the check covers Nova + Form 1 on the ground and Nova on the
  slab. Aimed strikes (Starfall, Thunder, Dawnbringer) stay fully physical: a Starfall at the hero's own feet craters them.
  `tests/footing.test.ts`. Shots → `docs/shots/66/`.
- Stances (#95): `npm run showcase -- stance` (`--only stance-katana,…`): each weapon at rest, walking, drawn into an attack,
  put away and drawn again, close on hip and back. A check about the ready pose forces it: `__a.stance.force('ready', true)`.
- New defences (#104): `COMBAT_ONLY=wards npm run combat:check`: each raised, struck, beaten and met by storm, frost, fire and stone, with no late shader
  links and flat GPU resources. `tests/wards.test.ts`. `__a.wards.{state,strike(x, z, power, element)}`. Looks: `npm run showcase -- guards`.
- Guard skills (#97): `COMBAT_ONLY=parry,mirror,tower,parrylong,tidal,bindings npm run combat:check`. Right click only turns the camera. Parry with
  the real key on each blade (timed, mistimed, 0 shader links, 50 parries keep GPU resources flat); Rune Mirror returns an archer's bolt and it hits
  the archer; Tower Guard blocks the front, not the back, is refused without a shield, costs Focus and breaks without it. Contact sheet and clips →
  `docs/shots/97/`. Tidal forms stay on Q E R F Z X C 1 2 3 4, `tidalRelease` on 5; in the stance Parry keeps its bar key (`BindingMap.stanceKey`) and
  the form it displaces is on 6 (`tidalSpare`). Settings v7 drops the parry action; a chosen parry key is explained once (`controls.parryNotice`); mouse buttons 3–4
  bind as `Mouse<n>`. `tests/guards.test.ts`, `__a.guards.state()`, `__a.verbs.parry()` (the weapon's guard).
- Double jump + flight key (#64): `npm run loco:metrics` checks the double jump (2 rises, a third press ignored, apex above
  the single jump's, never takes flight, resets on landing; `LOCOMOTION.jump.airJumps/airVelocity/flipTime`, the front flip turns
  about the hips). Flight is on **O** (press again to land; backtick until #137 gave that key to the map); settings v9 moves a flight key still on backtick or H.
  Shots → `docs/shots/64/`.
- Rivals (#82): `npm run rivals:check` (production preview, Training Grounds, fixed steps): costs and damage both ways, a guard on each side, the summary against
  the health lost, GPU and physics flat over repeated duels, every playstyle and pair on the field (`RIVALS_ONLY=both,guards,summary,clean,styles`). Style against style, sides swapped: `RIVALS_ONLY=versus RIVALS_PAIRS=thunder:plain RIVALS_SEEDS=5 RIVALS_FIRST=1` (split by seed over several runs at once). Mashing against
  weaving over seeds: `RIVALS_ONLY=play RIVALS_SEEDS=6 RIVALS_LEVEL=middle` (minutes; the two pilots are in `scripts/lib/rivalPilots.ts`). `__a.rival.{start(style, level),stop,state,force,pilot}`.
- Outfits tab (Training Grounds): `npm run outfits:check` (real mouse): both heroes, every outfit, ready-made dyes and own colours per part (`PARTS` in
  `src/game/attire.ts`, recoloured in the shader by `src/visuals/vrm/tint.ts`; kept in `aurelith.training`, never in the journey). A new outfit goes into
  `ATTIRES`, `DYES` and `PARTS`, and the tab shows it.
- **Training Grounds (`?play=1&training=1`) is the canonical place to verify combat tickets.**
  Spawn dummies, toggle rules and read the DPS meter through the debug API (below). The smoke
  test also enters the Grounds from the title button, hits every dummy type, checks the hitbox
  overlay and Reset world, and asserts the main save is untouched.

### URL flags

`?play=1` boots straight into gameplay; `class=mage|warrior|ranger`, `hero=seraphine|elian`,
`sandbox=1`, `training=1`, `seed=<int>`, `debug=1` (perf HUD + API), `quality=low|med|high`,
`mute=1`.

### Debug API (`window.__aurelith`, dev or `?debug=1` only)

```js
const a = window.__aurelith;
a.state();                    // mode, fps, p50/p95, drawCalls, player, enemies, cooldowns
a.start({ classId: 'mage', hero: 'seraphine', sandbox: true });
a.cast('starfall', { target: { x: 4, z: 12 }, charge: 0.8 });
a.castTidal(3);               // enters the stance automatically
a.teleport(x, z); a.spawnEnemy('golem', x, z); a.damageWorld('crater', { radius: 5 });
a.setSeed(42); a.setTimeScale(0.25); a.perf();
a.pause(); await a.step(30);  // deterministic frame stepping for captures
a.step(240, { render: false }); // simulation-only steps (no draw per frame)
a.camera({ x: 0, y: 8, z: 24 }, { x: 0, y: 1, z: 0 }); a.clearCamera();
await a.screenshotReady(2);

// Skill shots + attack-move (#31)
a.aim.state();                 // { mode, aiming, ratio, preview, visible, last, lastCast, chase }
a.aim.cursor(x, z);            // put the pointer over a world point (real raycast path)
a.aim.project(x, y, z);        // → { clientX, clientY } for page.mouse clicks

a.input.state();               // #32: { contextMenuBlocked, keysCaptured, leaveGuard, fullscreen, locked, … }

// Settings (#9)
a.settings.set('graphics.shadows', 'off'); a.settings.preset('low');
a.settings.effects();                // what each system actually applied
a.settings.open('controls'); a.settings.close(); a.settings.reset();

// Training Grounds (#7): start({ training: true }) or ?play=1&training=1
a.start({ training: true });
a.training.spawn('bulwark', 4, 12); // sentinel|runner|striker|bulwark|colossus|swarm|flyer
a.training.spawnAll(); a.training.clear();
a.training.toggle('hitboxes', true); // noCooldowns|infiniteFocus|godMode|hitboxes|freezeDummies
a.training.timeScale(0.25);
a.training.stats();                  // { total, hits, dps, biggest, perSpell, log, hitboxes, … }
a.training.reset();                  // Reset world: terrain, props, debris
a.training.world();                  // { props, alive, debris, craters }
```

The perf HUD (`?debug=1`) shows fps, frame ms, p50/p95, draw calls, triangles, geometries,
textures and JS heap. Production builds are tree-shaken so the API is only installed when the
flag is present.

