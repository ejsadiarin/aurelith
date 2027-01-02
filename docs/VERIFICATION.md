# Verification: every check in detail

What each check proves, its switches and its debug calls. **Search it, don't read it whole** (40 KB): `grep -n -A12 'blades:check' docs/VERIFICATION.md`.
Which checks a change needs: `npm run gates -- --base origin/main --dry-run`. A new check gets its entry here in the same commit.

## Verification

- Unit tests: `npm run test` (Vitest, `tests/`).
- Lint (#297): `npm run lint`: ESLint over `src/` (`eslint.config.js`): no `any` outside `src/debug/`, no promise nobody waits for. About 13 s and 2.7 GB on orion.
- Git hooks (#297, `.githooks/`, switched on by `prepare` in `package.json`): commit form, Python caches, sizes of pictures and assets, the module map, lint of the staged files, no push to `main` from a worktree. Cases: `tests/hooks.test.ts`.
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
- The kingdom's page of the map (#265): `npm run map-kingdom:check`: its tab and the edge signs turn both ways, it opens by itself in the capital, mark, pin, longest slice; the small map in time after a cold arrival; travel to the capital: closed before the visit, open after a walk through the gate and after a reload, the hero standing free on the street (`MAP_SHOTS=dir` keeps pictures).
- World map (#137): `npm run map:check` (production preview, real keys and mouse): minimap click and O open it, Esc and O close it, the hero's mark at five places, wheel, drag, two-finger and trackpad pinch, "back to me", click card, the pin (set, seen in the view, gone on arrival) and travel to a town (#253), the world's trees on the chart, longest paint slice < 25 ms. Pictures → `docs/shots/137/`. `tests/worldMap.test.ts`. The shield and quiver come from `scripts/assets/build-weapons.ts` too (`WORN_MODELS`).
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
- The house one can walk into (#236): `npm run home:check` (preview, real keys, 30 s): shut it keeps the hero out, G opens it, the walls hold, the camera stays in the room, couch and bed take the hero and a step gets them up,
- Looks of Caldrath's rooms (#296), pictures only: `ONLY=baker,tailor VIEW=street,door,in,left,near HOUR=12 SMOKE_URL=<dev server> npx tsx scripts/rooms-look.ts <tag>` → `.shots/rooms/<tag>-sheet.jpg`.
  A suit of armour beside its sheet (#295): `LOOK_URL=<dev server> REF=<sheet> npx tsx scripts/armour-sheet.ts <tag>`.
- Flames of Caldrath (#282), pictures: `SMOKE_URL=<dev server> HOUR=22 ONLY=royal,oath npx tsx scripts/fires-look.ts <tag>` → `.shots/fires/<tag>.jpg`.
- Armour bought and worn (#295): `npm run armour:check` (preview, real keys, two players at once, under a minute): too little money, paid once, helmet off, clothes over it, a reload, created heroes, a change of mind while it loads.
  Pictures of it on a hero: `LOOK_URL=<dev server> HERO=elian SUIT=plume npx tsx scripts/armour-worn.ts <tag>`; `MORE=1`: every weapon, a created hero, the horse. `__a.armour.{state,pence,own}`, `__a.mood.armour(id, helmet)`.
- Speed of a build against the live game: `B=<preview> VIEWS=market,smith,tailor-in npx tsx scripts/speed-ab.ts` (`A` is the live game unless named): one page draws at a time, by turns; within 5 %.
- Houses of Caldrath (#286): `npm run homes:check` (real keys, about 3 min; `HOMES_ONLY=tavern,cafe,baker,smith,customers`, parts can run side by side): the door opens as one comes and falls shut behind, no loading, walls and camera hold, one sits, orders and pays, the keeper talks and shows the wares, the tavern full in the evening and quiet in the morning, no rain within; customers of three shops go in and out through an open door that shuts again (#291). Pictures of the smith's wares from inside: `npx tsx scripts/wares-look.ts <tag>` (`ONLY=`, `HOUR=`). `__a.rooms()`: every place, which are open, where the hero is.
- The market (#236): `npm run market:check` (preview, real keys and clicks): every stall opens it, a trade takes what it names, a relic is bought and sold back for less, what cannot be paid cannot be clicked, a shell and a mooncap are picked up where they lie, a Hollow leaves sunpence, the save knows the purse. `MARKET_SHOTS=dir` takes pictures.
  out again and shut. `__a.village.home()`: door, floor's ground, who sits or lies. Set somebody down inside with a height: `__a.teleport(x, z, level + 2)`.
- Weather (#139): `npm run weather:check` (preview, fixed steps): the first shower comes when its seed says and wets the world; open rain in the open, a dry spot and the drumming roof under a roof of Emberwick;
  none on snow, in the Training Grounds, with the Warden up or on "always dry"; dry, nothing is drawn. `__a.weather.{state,set(0…1 | null, wet?),seek(s)}`. Film with sound: `scripts/sound-reel.ts rain`.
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
- Cleave (#257): `ULT_ONLY=cleave npm run ultimate:check` (real mouse: the 2 s window, the line is seen, the hang hurts nobody, tilt, trees, the free line) and `RIVALS_ONLY=cleave npm run rivals:check` (every guard, dome and raised wall breaks; a side-step helps; a rival uses it). Film: `sound-reel.ts cleave`.
- Interruptions (#258) and the perfect dodge in a duel (#259): `RIVALS_ONLY=interrupt,dodge npm run rivals:check`. Cleave as long as it was drawn: `ULT_ONLY=cleave`. Film: `sound-reel.ts dodge`. Harness: `rival.force({ evade: true })`, `rival.state().player.lag`.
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
- Weapons on the run (#213): `npm run run:check` (production preview, real keys, ~55 s; `RUN_HERO=elian|seraphine|male-fighter|female-mage`, `RUN_ONLY=katana`, `RUN_PART=run|saddle`, `RUN_SHOTS=0`, `RUN_URL`):
  start, run, turn, jump, stop, walk with every family drawn and away; rays along weapon, scabbard and shield against the posed skin (`__a.motion.through()`): nothing held goes through
  the body, nothing turns more than 14° in the hand. Saddle part (#247, ~35 s): every weapon and pair, drawn while getting on, is in its place (`__a.motion.astray()`, m) standing and at a gallop. Pictures → `.shots/run/`. Each weapon's place on the run is `RUN` in `procedural/Arms.ts` (`still`: standing too), carried by
  `WeaponPose.carry`; never leave a weapon to the clip's fists. A clip stretched to our pace can do the splits: look at a new gait from the side at full speed. Film with sound:
  `REEL_HERO=elian npx tsx scripts/sound-reel.ts run 1/2`.
- Knees (#287): `npm run knees:check` (~50 s, four pages, about 3 GB; `KNEES_HERO`, `KNEES_ONLY=katana`, `KNEES_HELD=1`, `SMOKE_URL`): when a run ends, short or long, weapon in hand
  and away, no knee swings out further than the stance it settles into (7 cm); pictures from ahead → `.shots/knees/`. Uphill in the hero lab: `VIEW=front npx tsx scripts/slope-look.ts`
  (`sway`: how far a knee moves sideways in a stride, cm), a stop on the flat: `scripts/stop-look.ts`.
- Stats window and events (#289): `npm run panel:check` (~45 s): dragged, it stays there after a reload; its events move the hour, the rain, the king and the dragon, and the wind scale (#290) carries its wearer.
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
  loadout Q E R 1 2 cast the skills, F the guard and 3 4 5 the buffs (#228); the Loadout tab (click art → slot) puts Moonfang on Q and the
  real key casts it; the Training picker writes a skill and a buff slot (buff slots offer only buffs); the loadout survives save + reload + Continue; a contact sheet (anticipation · release · impact · dissipation) and
  a clip per new art; Hundredfold blinks to 6 dummies, returns, sheathes, then all 6 cuts land in one tick; Black Corona (only in its stance: 33 ms
  after a contact earns a 2.5× eclipse crit, 167 ms does not, the stance doubles the window); a charged Moonfang slices a tree row,
  a cottage and the mountain slab on one line; the Solar Cannon steers and melts a trench; Dawnbringer leaves a ≥ 10 m crater;
  damage per focus of each new art within ±25 % of the existing arts' median. Shots → `docs/shots/25/`. `tests/animeArts.test.ts`.
  `ARTS_ONLY=loadout,sheet,hundredfold,corona,moonfang,world,balance`. `__a.loadout.{get,set,reset,open}`,
  `__a.arts.{state,coronaPress,resetCorona,face,cost}`.
- Audio (#17): `npm run audio:check` (production preview, real WebAudio, Training Grounds): payload ≤ 6 MB for everybody, the dragon's sounds only near it (`PLACE_FAMILIES`), the sample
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
  Quick cast modes still work; #242: a Starfall circle beside the slab stays on the ground it was aimed at, Flashcut's arrow is straight and the dash runs along it, on the ground and from a jump; and in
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
- The mouse outside a fight (#244, #246): `npm run hand:check` (production preview, real buttons): a left click on somebody some way off
  walks there and talks, on nothing it does not swing, near an enemy it strikes; middle click with nobody there locks the view behind the
  hero at a distance of its own (#249: the wheel still zooms, also in a turn; let go, the old distance is back; a dash swings it round and the key held keeps its way); a right click marks an enemy, a right drag does not.
- Crosshair and tuning hub (#305, #306): `npm run crosshair:check` (production preview, Training Grounds, real keys and clicks, fixed steps):
  on with an enemy near, the hero low and left of the middle; with a dummy marked beside the aim a Zoltraak 10° off misses, one on it
  hits and passes under the crosshair, the katana's blow, Moonfang, Flashcut and the evade go along it (within 4°); A runs sideways facing
  the aim; Alt, a panel and Esc give the mouse back; off 3 s after the last enemy with the old camera; never outside the Grounds; a slider moved
  in the fight moves the camera, and every dial is back after leaving. `CROSSHAIR_SHOTS=.shots` takes pictures. Every other check plays with
  the cursor: `openGame` adds `crosshair=off`. `__a.crosshair.{state,mode,pretend,move}`, `__a.tuning.{turn,flip,read,report}`.
  `tests/crosshair.test.ts`, `tests/dials.test.ts`.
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
- Dashes (#255): `npm run dash:check` (production preview, real keys, fixed steps): every dash of `STEERED` at a street lantern and a fence of Emberwick, over open ground and at a house of Lastlight ends within 45 cm of its arrow (`__a.aim.path().dash`);
  it goes straight through what is slight (`SLIGHT`: lanterns, fences, barrels, crates) and never ends inside it (`CharacterMover.settle`). Arrow and dash use the same steps (`CharacterMover.trace`).
- Unbreakable world: `npm run solid:check` (`SOLID_PART=1/6`): every skill and Ultimate of every playstyle leaves the ground and props of the Training Grounds as they were; without the rule some must change it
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
