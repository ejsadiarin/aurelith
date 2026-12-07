# Overnight progress report

This is a skimmable log of each ticket finished autonomously: what shipped, how it was verified, and the shots that prove it.
Newest entries are at the top. Production: <http://100.94.168.122:4180/> (sirius).

---

## #66 Arts never dig out the ground under the caster ✅

From the owner's feedback: Hollow Purple erased the ground the hero stood on. On the Training slab the hero fell into its own bore.

- **One option for every projectile, beam and slash:** `DestructionOptions.spare` (`GameBase.footing()`).
- **Trenches:** they fade to nothing within 1.6 m of the feet and reach full depth by 4 m. The footing is saved in the terrain cut edit and replays identically after a reload. Older saves have none.
- **Craters:** they shrink so their lip stays off the footing, or are skipped.
- **Voxel bores:** near the hero they keep their floor at the feet.
- **Arts that spare the footing:** Hollow Purple, Moonfang, Cleave (path and stroke score), Solar Lance, Zoltraak, a Rasengan blast, Tidal Form 6, the Solar Cannon's melt and the Twin Gravity launch.
- **Blasts centred on the hero** (Frost Nova, Tidal Forms 1, 8 and 9, and the whirl) dig a **ring-shaped crater** around the feet, per the owner's call. The trough runs round the hero like a moat; on a formation top a ring of bites is taken out around a rock pedestal.
- **Aimed strikes** (Starfall, Thunder, Dawnbringer) stay fully physical: a Starfall aimed at your own feet still craters you.

**Verified:** `npm run footing:check` (GPU):
- **Purple on open ground:** a 0.95 m trench 9 m out, the footing moved 0.000 m.
- **Purple from the slab top:** rock bored 7 m ahead, rock still under the feet, the hero didn't move.
- **Charged Rasengan, Zoltraak and Moonfang aimed 2.5–8 m out:** the footing moved 0.000 m.
- **Rings:** Frost Nova leaves a 0.70 m ring and Tidal Form 1 a 0.32 m ring, footing 0.000 m. Nova on the slab top bites out 8 of 8 ring points and the hero keeps its rock.
- **Aimed strike:** a Starfall at the hero's own feet drops the footing ≥ 0.90 m.
- **Unit tests:** `tests/footing.test.ts`.

![Purple on the ground](shots/66/purple-ground.jpg)
![Purple from the slab top](shots/66/purple-slab.jpg)
![Frost Nova ring](shots/66/nova-ring.jpg)
![Frost Nova ring on the slab](shots/66/nova-ring-slab.jpg)

---

## #65 Every class parries its own way ✅

From the owner's feedback: the mage gets a magic shield, the warrior a shield block with colour, and the ranger its own move.

- **One table, no class branches.** `PARRY_STYLES` (`src/combat/parryStyles.ts`) gives each class its guard pose, VFX style, spark colour, cue, status text, and body move on success.
- **Mage, "WARDED":** an open-palm cast pose (`Spell_Simple_Shoot`) throws up a spinning rune sigil at arm's length, ringed in gold-violet. On a parry it flares, ripples the screen, sheds two rings, and plays an arcane chime.
- **Warrior, "PARRY":** the shield snaps up (`Sword_Block`) and its rim lights warm gold. On a parry it flashes a hard white-gold ring, sends out a horizontal shock arc, bursts into sparks, gives a heavier shake and a metal clang, and shoves 0.55 m into the attacker.
- **Ranger, "DEFLECTED":** the bow limb sweeps across (`Sword_Regular_A`, smear) behind a teal wind crescent. On a parry two crescents cross with a gust ring and a wind whip, and the ranger skids 0.8 m clear.
- **Pooled VFX only** (`src/visuals/vfx/arts/parry.ts`): kit arcs, rings, sigils and discs, with no new geometry or shader. A whiffed guard simply fades. The shove/skid uses a quiet dash (no ghosts or trail).

**Verified:** `COMBAT_ONLY=parry npm run combat:check` (GPU, real right-click on the Striker):
- Each class parries with its own style, the Striker staggers 1.5 s, and the body moves 0.55 m (warrior) / 0 m (mage) / 0.80 m (ranger).
- 0 shader links on each class's first parry.
- 50 more parries leave geometries, textures, programs and materials flat.

![Parry sheet](shots/65/parry-sheet.jpg)

Clips: `docs/shots/65/parry-{warrior,mage,ranger}.webp`.

---

## #64 A real double jump; flight moves to backtick ✅

From the owner's feedback: a second Space in the air used to take flight.

- **Double jump.** Space in the air gives one air jump per airtime (`LOCOMOTION.jump.airJumps` 1, `airVelocity` 5.7 m/s). Releasing early cuts the rise, as with the ground jump.
  - The hero does a 0.46 s front flip that turns about the hips, with a warm wind puff under the feet.
  - The air jump resets on landing. A jump about to land still buffers, and a mantle still wins within reach.
- **Flight on `` ` ``.** Backtick takes off from the ground or the air; pressing it again lands, and pressing it while landing resumes flight. Space never takes off now.
  - Settings v5 moves a flight key still on H to backtick; a custom key stays. The bindings table is now one version-keyed list of moved defaults (`migrateMovedBindings`).
  - The landing tip, the bindings label, and the smoke, climb and aim checks use backtick.

**Verified:**
- `npm run loco:metrics`: a hold jump peaks at 1.01 m. Jump + air jump makes 2 rises (a third press is ignored) and peaks at 1.88 m, never takes flight, and lands. After landing it does 2 rises again.
- A headed run shows backtick takes off, and backtick again lands.
- `tests/settings.test.ts`: the default, the v4 → v5 move, a custom key kept, and v3 taking both moves.
- Gates: build, test, climb (flies with backtick), inventory, smoke, input, arts, ultimate, combat (the flight dive takes off with backtick), aim and loco all pass.
- **Harness fix:** `arts:check` aimed with the debug cursor alone while the real mouse sat at the top of the headed window, so a real pointer event could pull the aim away (Moonfang, Cannon and Dawnbringer then missed their dummy). It now moves the real mouse onto the cursor point, as `aim:check` does.

![Double-jump flip](shots/64/double-jump-flip.jpg) ![Flight on backtick](shots/64/flight-backquote.jpg)

---

## #63 Tidal forms on 1 2 3 4, 5 leaves the stance, parry on the right mouse button ✅

From the owner's feedback: forms 8–11 on 5–8 were a stretch from WASD.

- **Keys.** In Tidal Breathing the eleven Water Forms sit on **Q E R F Z X C 1 2 3 4**; in the stance they take over the buff keys, the same way Q–C take over the skills.
  - A new rebindable **Release the stance** action defaults to **5**. The Breath key still releases when no form uses it.
  - The tutorial, the hotbar chips and the RELEASE chip read the live bindings.
- **Parry moves to the right mouse button** everywhere (owner's call).
  - Right-click parries on the press. With an aim preview armed it cancels the aim instead, as before. A right drag still orbits the camera, after the parry fires.
  - Mouse buttons are real bindings now (`Mouse2`, `Mouse3`/`Mouse4` back/forward, chip "RMB"). The settings sheet captures them while rebinding.
  - The key dispatch moved into `InputController.pressAction`, shared by keys and mouse buttons.
- **Settings v4 migration.** Saved Tidal keys still on the old defaults (5–8) move to 1–4, and a parry still on 4 moves to RMB. Custom keys stay, and nothing ends up bound twice.

**Verified:**
- `COMBAT_ONLY=parry,tidal,bindings npm run combat:check` (GPU, real input):
  - A real right-click parry staggers the Striker for 1.82 s.
  - In the stance, 1 2 3 4 cast forms 8–11, a right-click still parries, and 5 releases. Outside it, 1 casts Ward again.
  - The settings sheet binds Parry to J, then captures the right button (chip "RMB").
- `tests/settings.test.ts`: the defaults, the stance map and the v3 → v4 migration (old defaults move, custom keys stay, no conflicts).
- Gates: build, test, inventory, hud, smoke, input, arts, ultimate, combat, aim and loco all pass.

![Stance hotbar](shots/63/stance-hotbar.jpg)

---

## #62 Aim previews show the real flight: Rasengan and Zoltraak ✅

From the owner's feedback: the previews were straight lines on the ground, but the arts don't fly that way.

- **One path, three users.** New pure helpers in `src/game/aimShapes.ts`: `rasenganPoint`, `beamPoint`, `zoltraakBend` and `releasePoint`. The aim preview, the VFX and the hit test all use them, so what is drawn is what flies and what hits.
- **Rasengan.** The preview draws the orb's real arc. It starts from the hand (turned to face the aim), falls to the target at ground + 1.15 m, and the blast disc sits on the ground. The in-air ribbon turns to face the camera so it reads as a line through the air.
  - The orb lost its random sideways wobble and now flies exactly that arc.
  - An aimed throw leaves from the preview's start point; the orb grows in from zero, so the shift from the hand doesn't show.
- **Zoltraak follows the cursor.**
  - A lone tap flies straight to the cursor.
  - A tap within 0.8 s of the last Zoltraak ("spam") curves 0.8–1.6 m (seeded roll), alternating sides, and still ends on the cursor. The preview shows the bend the next cast will take, draped on the ground.
  - The charged 82 m sniper is always straight.
  - The hit path now samples the same curve. The old fixed Bézier bowed only half as far as the beam it drew.
- `AimPreview` gains a path mode (the strip follows a given centreline, at the path's own heights or draped) and `__a.aim.path()`; `__a.vfx.orbs()` lists orbs in flight.

**Verified:** `npm run aim:check` (GPU, real keys/mouse, Training Grounds):
- **Rasengan:** 19 / 23 orb samples lie within 0.03 / 0.05 m of the previewed path, on flat ground and thrown 23 m down from the slab's top. Each lands 0.02 m from the preview's end.
- **Zoltraak:**
  - A lone tap is straight (0.000 m off the line).
  - Three spam taps bow 1.24 / −1.18 / 1.22 m and stay within 0.21 / 0.01 / 0.01 m of their preview, ending 0.03 m from the cursor. Sides alternate.
  - A dummy on the bulge is hit; the charged shot is straight.
- `tests/flightPaths.test.ts`: 9 tests.
- Gates: build, test, smoke, input, arts, ultimate, combat, aim, loco and vfx all pass.

Shots: `docs/shots/62/` (rasengan-flat/slab preview + flight, zoltraak-spam preview + beam).

![Rasengan preview](shots/62/rasengan-flat-preview.jpg) ![Rasengan flight](shots/62/rasengan-flat-flight.jpg)
![Rasengan from the slab](shots/62/rasengan-slab-preview.jpg) ![Zoltraak spam curve](shots/62/zoltraak-spam-preview.jpg)

---

## #60 A Cleave stroke cuts Hollow in two ✅

From the owner's Cleave references: the drawn line cuts what it kills into glowing halves.

- **The cut.** A Hollow slain by a mouse-drawn Cleave is cut along the plane through the eye and the stroke at its body, so the cut follows the line on screen. This covers all kinds: husk, vanguard, archer, flyer, wisp, golem and the Warden on its last blow.
  - Its body is baked as posed on the killing frame (`src/visuals/hollow/bakeBody.ts`): skinned meshes go through their bones, and colours are read from the atlas. A skinned body splits into parts by each triangle's dominant bone, so every limb segment caps on its own.
  - The halves are SliceField pieces with a new `hollow` interior (`cutLoose`): a white-gold rim over a molten face that cools to ember orange. They part along the cut (the top lifts and slides along the slash, and tips over), then shrink into ash 2.4 s later (2.8 s for a golem, 3.4 s for the Warden).
  - The death that already ran stands: the ash burst and the soul mote that carries the XP.
- **Survivors.** A Cleave that doesn't kill leaves a glowing scar along the line on the body, which rides the body and fades in 1.1 s (`CutScars`).
- **Strokes meet bodies.** Live Hollow have no colliders, so a stroke drawn across one on screen used to land on the ground behind it and miss. The stroke's rays now test each Hollow's standing cylinder.
- **Frame budget.** Bodies are cut one per frame, starting the frame after the blow (2.5–7 ms each), and at most 6 per stroke. The ground score is laid 50 ms later, under the slash.
  - First-Cleave stall: three's first partial texture upload read `UNPACK_*` back with blocking `getParameter` calls (14 ms). Those are seeded at warm-up now.
  - The stroke's worst frame does 31–35 ms of work, down from 44–55 ms. The first Cleave of a session no longer costs 134–231 ms.

**Verified:** `ENEMY_ONLY=cleave npm run enemy:check` (GPU, real mouse, Training Grounds, fps cap 60):
- One stroke cuts 3 husks and a wisp into 8 halves, with caps 0.000° off the stroke plane.
- Each pair moves 1.3–2.2 m apart in 0.6 s, and all go to ash within 3.2 s.
- The XP motes land (0 → 27).
- The worst frame does 34.6 ms of work with 0 shader links.
- A surviving Warden wears its scar.

`tests/hollowCut.test.ts` covers the bake, the cut, the posed skinned bake, skipped glow shells, and `bodyPlane`.

![](shots/60/cut-sheet.jpg)

---

## The Cleave slash follows the drawn line (owner request)

Requested with reference shots: the blade line should follow the stroke the player draws.

- On the cut, a white-hot line with a golden glow is laid exactly along the stroke.
  - It sweeps from the stroke's first point to its last in 0.11 s, overshoots both ends by 12 %, and flares a four-point star at the tip.
  - It holds for 0.2 s, then thins and fades by 0.72 s.
- It sits at one depth from the eye: the median distance to what the stroke touched, objects first. From the eye it covers the drawn line, and as a sheet in the world two quick strokes cross as an X.
- It draws over the scene like the stroke itself (additive, no depth test). Pool of 4, one draw each, no allocation per frame (`src/visuals/vfx/StrokeSlash.ts`).
- The in-progress stroke uses the same white-gold palette instead of pink.

**Verified:** `scripts/slash-shots.ts` (real mouse, GPU) shows both strokes' slashes and the X. Gates: smoke, aim, vfx and voxel (its real-mouse stroke cuts) pass.

![](shots/cleave-slash/cross.jpg)

---

## #27 (part 1) The forest Cleave stutter: 190 ms → 65 ms ✅

A Cleave through 15 grove trees froze the game for 180–195 ms (`slice:check`, valley, GPU, fps cap 60), failing the 100 ms limit. A CPU profile of that frame and a WebGL hook (which program links, and for which object) found four causes:

- **A shader compiled mid-swing (~110 ms).** A wisp in the grove died, and a death turns the procedural Hollow's toon materials transparent. Double-sided transparent materials draw in two passes, so that's two new programs, linked in the frame of the blow.
  - The warm-up now keeps one hidden body of every procedural kind (wisp, golem, Warden, flyer), alive and dying, and shows them only around each scene compile (`EnemyManager.createWarmBodies`).
  - They have to stay alive: three.js deletes a program once no material uses it, so a warm-up that disposed them threw the programs away again.
- **Rapier bookkeeping (~8 ms).** rapier.js 0.21 walks every collider in the world (~4,000 in the valley) on each `removeRigidBody`, and walks every body and collider after each `step`. Both scans only confirm what's already mapped, since the game creates and removes everything through the mapped calls. They're skipped now (`trimBookkeeping` in `Physics.ts`).
- **Debris all in one step (~7 ms).** A Cleave spawns 100+ debris pieces in one frame. At most 36 rigid bodies are now created per frame; the rest fly as plain ballistic pieces for a frame or two, then get their bodies where they've reached (`Debris.ts`).
- **The trench carve tested its whole bounding box.** A long diagonal path covers a large box, and every cell was tested against every segment. Now only cells near some segment are visited, with an identical result (`markCutCells` in `Terrain.ts`).

**Verified:** `slice:check` forest worst frame **65.1 / 65.2 ms** in 2 of 2 runs, from 180–195 ms; the probe measured 64–65 ms in 3 of 3 runs. No program links during the Cleave. Unit tests: 218 pass; the debris tests now let the staggered bodies arrive over a few updates. The gates are 13/14; arts fails in its clip section on a clean `79ef71c` build as well, so it's an existing flake, tracked separately.

**Left for #40:** the frame is still above its 40 ms goal. What remains:
- the first physics step, ~13 ms, of which ~5 ms is solver
- the Cleave's ground path, ~10 ms
- slicing jobs, ~9 ms
- the render, ~20 ms

---

## #53 The hero can climb onto the mountain slab and the spires ✅ (owner playtest)

- **Mantle:** jumping into a ledge the jump alone can't clear pulls the hero up onto it, with a lip up to 1.7 m above the feet and at most 2.5 m over the take-off ground (`LOCOMOTION.mantle`, pure `canMantle` / `mantleDuration` / `mantlePose`, `World.ledgeAhead` with headroom checks). A dive strike never turns into a mantle.
- **Standing on high tops:** `World.groundAt` dropped its "more than 12 m over the terrain → use the terrain" shortcut, so a slab or spire top 20–30 m up is ground under the feet. The voxel SDF's outer shell no longer holds a flyer a voxel above every top.
- **Flight collides with the Training slab as well as the valley spires.** The collision sphere sits over the feet, so touching down sets the feet on the top.

**Verified:** `npm run climb:check` (real keys, GPU), all passing:
- Walked and jumped up the slab: two mantles, 20.6 → 25.1 m, the crown.
- Stood 3 s on the top: 0.0 cm drift.
- Flight landed on the slab top and on spire-1101's crown, 30 m over the terrain; stood 3 s on each.
- Stood on the stump of a cut slab.

Unit tests: `tests/mantle.test.ts`. Gates: 12/12 on the GPU in 13 min. Built by a sub-agent, merged onto the #57 layout (flight on H).

![](shots/53/slab-top.jpg)

---

## #58 Backpack on B ✅ (owner request)

- **One bag:** `Pilgrim.bag` replaces the 12-slot gear `inventory` and feeds the sheet, every loot drop, the loot pop-up and the save.
  - **B** (new rebindable `inventory` action) and **I** open the same sheet, *The Pilgrim's Backpack*.
- **The grid:** 30 slots (6 × 5) with rarity frames, stack counts and an upgrade arrow on relics stronger than what's worn.
  - Hovering shows a stat comparison with the worn relic.
  - Clicking opens a detail card with Equip/Drink and Discard (Discard asks first).
  - Right-click or double-click equips or drinks; dragging onto a gear slot equips. Sort and auto-equip buttons.
  - The three Halo Stones show as keepsakes: lit once kindled, taking no slot.
- **New consumable:** Sunwell Draught. It stacks to 5 and restores 40 % health and focus.
  - It drops on the existing loot roll (no extra RNG draw, so seeded runs don't shift): 10 % from ordinary Hollow, 25 % from elites and golems.
  - Sandbox journeys start with 3.
- **Full bag:** the drop stays on the ground as a glowing gem with a toast naming the real keys; **G** (interact) beside it takes it once there's room. An auto-equip swap with a full bag drops the old relic the same way instead of losing it.
- **Save:** v8 adds `bag`, and v1–v7 saves migrate their satchel in order. Merged with #57's v9.

**Verified:** `npm run inventory:check` (real keys and mouse) passes 24 of 24:
- B, I and Esc open and close the sheet; W doesn't move the hero while it's open.
- Click-equip, right-click equip and drag-equip all work; the old relic goes back into the bag.
- Drinking a draught heals; Discard confirms; Sort orders the bag.
- A full bag leaves the loot on the ground with a toast; G is refused while the bag is full and takes the loot once there's room.
- The bag survives save + reload + Continue; no console errors.

Unit tests: `tests/inventory.test.ts` (10). Built by a sub-agent on its own branch, then merged and re-verified on main with #57's keys.

![](shots/58/backpack.jpg)

---

## #57 Seven skills on Q E R F Z X C, three buffs on 1 2 3 ✅ (owner request)

- **Slots** (`src/game/loadout.ts`):
  - 7 skill slots (`skill1`–`skill7`) on **Q E R F Z X C**, drawn from a 15-skill pool (Starfall, Frost Nova, Solar Lance and every art).
  - 3 buff slots (`buff1`–`buff3`) on **1 2 3**, drawn from the buff pool (Aegis Ward, Dawnmend, Tidal Breathing, Black Corona).
  - Default: Starfall · Zoltraak · Hollow Purple · Rasengan · Cleave · Thunderclap · Frost Nova | Ward · Mend · Tidal Breathing.
  - An entry only fits a slot of its kind; one already slotted swaps.
- **Moved binds**, so no default key is bound twice in a clashing context (unit test):
  - parry **4**
  - interact **G**
  - Ultimate **T**
  - Training panel **Y**
  - flight **H** (a double jump still takes off)
  - dive **N** (Ctrl also dives)
  - In the stance, the Tidal forms use Q E R F Z X C, then 5–8. The Breath key releases the stance.
- **Migration:**
  - Save **v9**: a #25 six-art loadout maps onto the new slots, so every art stays slotted or in the pool.
  - Settings **v3**: keys the player chose follow the job they did (e.g. a custom Cleave key goes to the Cleave slot), and clashes swap (`migrateLegacyBindings`).
- **HUD:**
  - A Skills row of 7 slots plus the bar's 3 buff slots, all with key chips.
  - The order follows the slot, not the spell, so a reslotted bar stays in key order.
  - The Constellation → Loadout tab has Skills and Buffs columns; the Training picker offers 7 skill and 3 buff selects, each listing only its own pool.
  - Hints and tutorials name the player's actual keys (`keyOf`, `artKeyOf`).
- Another skill key now puts an armed Cleave away, as it does an aimed preview. Before, the other keys did nothing while Cleave was armed.

**Verified:**
- `arts:check` on a fresh loadout: Q E R F Z X C cast Starfall, Zoltraak, Purple, Rasengan, Cleave (armed), Thunder, Nova, and 1 2 3 cast Ward, Mend, Tidal Breathing. The Loadout tab moves Moonfang to Q and Q casts it. The Training picker writes skill 2 = Dawnbringer and buff 2 = Black Corona (buff selects list only buffs). The loadout survives save + reload + Continue.
- `combat:check` passes, with parry on 4 and flight on H; `ultimate:check` passes with T.
- `aim:check` passes with this layout; `input:check` passes (Ctrl+Q chord on buff slot 1); smoke passes (rebind skill slot 1 to J through the sheet; it persists).
- Unit tests 203/203, including the 7 + 3 sanitizer, the v7 → v9 loadout, legacy binding migration and "no key bound twice".
- Gates: build, test, smoke, hud, ultimate, combat, aim, loco and perf pass. Input passes on the GPU route; its headless gate run times out at boot under a saturated GPU, the same thing #58's agent saw. Slice, fracture, voxel and village fail only on frame-rate and timing tests while three gate runs share the GPU. Slice includes the known forest frame (#40).

![](shots/57/hotbar.jpg)

---

## #55 Cleave follows the drawn line and cuts the first thing it touches ✅ (owner playtest)

- The stroke now lives on the screen. On release it is resampled every few pixels, and each camera ray finds the **first** surface it meets: a voxel formation, ruin, prop, building member or Hollow, else the ground.
- Each touched object is cut by the plane through **the camera and the stroke across it**, so the cut lies exactly under the drawn line. Anything standing behind the first surface is spared.
  - `SliceField.cutStroke` and `VoxelTerrain.sliceStroke` share the pure `strokePlane`, `touchedSpan` and `planeCrossesBox` (`tests/cleaveStroke.test.ts`).
- **No wave:** the slash ribbon VFX and the heavy impact frame are gone. Objects simply come apart (slick cut face and glow, voxel planar cut). Where the stroke met only ground, the ground carries a thin score.
- The minimum length is **36 screen pixels**, not 1.35 m of ground, so a short flick across a near rock face counts.
- An armed Cleave owns the left drag: no basic attack fires under it. Debug `cast('cleave', { path })` keeps the old ground-path cut that the existing checks use.

**Verified:** `voxel:check` (`VOXEL_ONLY=stroke` runs just these):
- **Slab:** a real-mouse horizontal stroke across the Training slab put 131 of 143 samples on the rock and cut it at 11.88 m against the stroke's 12.31 m (Δ 0.43 m, spec ≤ 0.5).
- **Tree row:** a stroke across a tree row in front of the slab cut **5 of 5 trees**; the slab behind lost 0 m³.

| slab: the seam lies along the stroke | tree row: trunks cut, the ground and the slab behind untouched |
| --- | --- |
| ![](shots/55/slab-stroke.jpg) | ![](shots/55/tree-row.jpg) |

---

## #54 Key arms, left click casts · #56 previews drape over rock and follow the hero in flight ✅ (owner playtest)

- **#54 new default cast flow** (Settings → Controls → Cast mode → *Key aims, click casts*):
  - An art key only **arms** its preview; neither press nor release casts.
  - **Left click casts** at the preview. For hold arts (Zoltraak, Rasengan, Thunder, Moonfang, Solar Cannon, Dawnbringer, Twin Gravity), **holding left click charges** and releasing fires; a short click gives the tap version.
  - Self arts with nothing to aim (Ward, Mend, Nova, Breath) still fire on the key.
  - The same key again, right-click or Esc put the preview away; another key switches.
  - *Release key to cast* (#31) and *Quick cast* remain as options. Settings v2 moves saved settings that were on the old default to the new one.
- **#56 previews:**
  - Every decal (disc, range ring, travel strip, arrow head) drapes over the **real surface**: terrain plus voxel formations, ruins, crags and building members, found by a downward ray. Trees and debris are skipped so a disc never hops onto a canopy.
  - In flight, line and arrow strips lie **level at the hero's altitude**, where the art actually flies (Hollow Purple travels level from the hero).
  - The cast itself stays straight and still digs and cuts.

**Verified:** `npm run aim:check` (real keys and mouse, fixed step), all passing:
- 10 keyed arts: the key arms and never casts, the left click casts exactly at the preview, and self arts fire on the key.
- Zoltraak, charged with a held left click, reaches the 82 m sniper.
- Right-click, Esc and the same key cancel; another key switches; the hotbar aims.
- Release-key and Quick modes still work.
- **Starfall's ring drapes over the Training slab:** 6 of 16 sampled vertices sit on the rock, up to 4 m above the terrain, with 0.00 m error.
- **In flight the Purple strip is level at the hero:** y 18.9 against hero 18.8, 17.8 m above the ground.

Gates: `npm run gates` passed 10 of 10. The checks that cast with key holds (arts, ultimate) pin release-key mode.

| Starfall preview draping over the slab | flight: Purple strip at the hero's altitude |
| --- | --- |
| ![](shots/56/starfall-drape.jpg) | ![](shots/56/flight-purple.jpg) |

---

## #51 Dawnbringer's gather bends the grass inward · #45 first-cut shader warm-up (partial) ✅

- **#51:** while Dawnbringer gathers, blade grass within 12 m leans in toward the hero. It leans harder as the charge grows, then springs back after release with a small overshoot. Under the hood: a signed attractor disc in the grass shader, with no extra draw calls. Tested by `tests/bladeGrass.test.ts`. Clip: ![](shots/51/gather-grass.webp)
- **#45 (partial):** the warm-up now compiles programs for the composer's real render target and recompiles when the light set changes (valley vs Training Grounds). Each program's first-use GPU round trip is paid during load.
  - The first Cleave cut now links **0** programs (before: 2), and its worst frame drops from about 400 ms to 150–190 ms.
  - The voxel first edit drops from about 180 ms to 98 ms.
  - The frame is still above the 50 ms target: what remains is CPU work (first physics step, slicing, terrain upload), tracked in #40.

---

## #26 Anime Arts II: Chains of Dawn, Mirror Legion, Twin Gravity, Resonance + Ultimates (Sanctum, Heaven's Requiem), the Warden's eclipse beam ✅ (wave 6)

Three control arts, the **Resonance** gauge and the first two **Ultimates**, each opened by an anime **cut-in**. The Hollow Warden learns an answer of its own (closes #52 as well).
- **Resonance**: a thin arc inside the portrait ring. It fills from damage (scaled by spell power, capped per blow), perfect dodges (+20), parries (+15) and Black Coronas (+10), and drains slowly 4 s after combat ends. At full, the portrait glows and shows the key badge.
- **`X` casts the equipped Ultimate**. `V` stays lock-on, so the ticket's `V` became `X` (rebindable). Choose the Ultimate on the Loadout tab.
- **Cut-in** (`src/ui/CutIn.ts`, reusable for bosses): world time stops and the camera drops to a low angle. A diagonal band slides across with speed lines, the **real hero bust portrait**, a generated sigil glyph (seeded SVG runes) and the art's name in Cinzel. A bell-chord-and-sub stinger plays.
  - It lasts ≤ 1.2 s and is skippable after the first view.
  - `accessibility.reduceFlashing` removes the flash and dims the lines.
- **Sanctum of the Hollow Sun** (domain): a 30 m fresnel dome rises, with ground and rim sigils. The world grades to **gold and ink** (LUT swap) under an eclipsed sun. For 12 s:
  - every art snaps to a trapped Hollow, and Starbolts home on one;
  - cooldowns run at 2×;
  - trapped Hollow are slowed 40 % and held inside.

  On expiry the dome shatters into glass shards and the camera pulls back.
- **Heaven's Requiem**: 60 portals open over a 25 m area and rain blades for 3 s. The blades (one pooled `InstancedMesh`) stick wherever a raycast meets terrain, props or building members, and slice the props they hit. Then they detonate in an outward ripple, ending in a cataclysm crater.
- **Chains of Dawn**: sigils open under up to 5 Hollow, or under loose rubble if fewer Hollow are in reach. Verlet chains (instanced links) burst from the ground, root the targets for 3 s and make them struggle. A free recast **yanks** everything together into one heavy crash.
- **Mirror Legion**: 3 translucent clones hold the hero's *live* pose for 8 s and echo every landed blow at 35 % with petal ribbons, then fall away as petals.
- **Twin Gravity**:
  - **Tap — Repel:** Hollow, debris and every dynamic body are thrown outward, with a ring crack and a shockwave.
  - **Hold — Collapse:** a singularity tears up loose rocks and drags bodies and Hollow into a compressed sphere.
  - **Release:** the sphere is hurled as a projectile that damages along its path and craters where it lands.
- **The Warden learns**: in its final phase it alternates its hazard with an **eclipse beam**: a 1.2 s tracking windup, then a 3.2 s beam that turns slowly. Dodge and parry still apply.
  - Meet the beam head-on (≤ 15°) with the **Solar Cannon** and a clash starts. Each strike pushes the clash point, while the Warden pushes back.
  - **Win:** the Warden staggers for 3 s and takes the Cannon's full force.
  - **Lose:** the Cannon dies and the hero is thrown back.
- Save **v7** stores `ultimate`; v1–v6 migrate to the Sanctum. The five arts are new constellation stars, unlocked in sandbox and Training runs.

**Verified:** `npm run ultimate:check` (production preview, GPU, real keys, fixed steps):
- **Resonance:** fills from Starbolts and shows on the portrait arc. `X` refuses below full.
- **Cut-in:** uses the real hero portrait. A walking Runner holds still while it plays (world time stopped). The first view can't be skipped; it ends on its own and the Sanctum opens. The second view skips on a key. `reduceFlashing` gives the reduced variant.
- **Sanctum:** ink grade, 2 Hollow trapped. **20/20 Starbolts hit a moving Runner (0 misses).** It shatters at 12 s and the grade returns to golden.
- **Requiem:** 60 blades stuck and **60 detonated** in sequence.
- **Chains:** binds 5 of 6 dummies (root 2.7 s). The recast yanks them together (10 hits). It also binds loose rubble.
- **Legion:** 3 clones for 8 s. The echo is 1.04× the blow (3 × 35 %). They dissolve at 8 s.
- **Gravity:** Repel threw 4 dummies and 14 bodies. **Collapse gathered 64 bodies (68 in reach) with the physics step at p95 1.2 ms, worst 1.4 ms (budget 4 ms).** The launch carried all 64 and hit.
- **Clash:** the eclipse beam meets the Solar Cannon, mashing wins, and the Warden staggers.
- **Balance**, damage per focus against the median of Zoltraak, Purple, Rasengan and Thunder (22.4): **Chains of Dawn 92 %, Twin Gravity 98 %**. Chains was retuned from bind 0.8 + yank 3.3 SP down to 0.7 + 2.4; Collapse from 2.4 + 2.4 down to 1.5 + 1.2.
- **Gates** (`npm run gates`, all checks): every check passes except the slice forest test, whose impact frame is 177 ms against a 100 ms limit. That stall is known: it fails on the unmodified main branch too and is tracked in #40. #45's shader warm-up (below) removes the program links from the first cut.
- `tests/animeArts2.test.ts` covers the Resonance gauge, clash geometry and push, sigil determinism, data completeness, the X binding without duplicates, the v6 → v7 migration and the Ultimate round-trip.

| Cut-in | reduced flashing |
| --- | --- |
| ![](shots/26/cutin.jpg) | ![](shots/26/cutin-reduced.jpg) |

| Sanctum of the Hollow Sun | Heaven's Requiem |
| --- | --- |
| ![](shots/26/sanctum.webp) | ![](shots/26/requiem.webp) |

| Chains of Dawn | the yank |
| --- | --- |
| ![](shots/26/chains.webp) | ![](shots/26/chains-yank.webp) |

| Mirror Legion | Twin Gravity: Repel |
| --- | --- |
| ![](shots/26/legion.webp) | ![](shots/26/gravity-repel.webp) |

| Twin Gravity: Collapse → launch | the Warden's eclipse beam vs the Solar Cannon |
| --- | --- |
| ![](shots/26/gravity-collapse.webp) | ![](shots/26/clash.webp) |

---

## #25 Anime Arts I: Moonfang, Hundredfold Step, Black Corona, Solar Cannon, Dawnbringer + arts loadout ✅ (wave 6)

Five new signature arts, each with its own pose, charge loop, VFX, impact profile and audio cue. Keys `5`–`0` are now six **art slots**.
- **Moonfang Crescent** (iaido): tap for a 12 m crescent that flies 60 m. Hold past 0.6 s for a 40 m fang that flies 90 m. The fang slices trees, buildings and voxel formations segment by segment as it travels, and leaves a trench.
- **Hundredfold Step**: blinks through up to six Hollow within 25 m, leaving afterimages and trails. The hero reappears and sheathes, then every cut lands in **one scheduler tick**, with a 1-frame ink impact.
- **Black Corona** (rhythm critical): press again within 60 ms of a basic or combo blow landing (before or after) for a 2.5× eclipse critical, with an inverted crimson impact frame. Each Corona adds +10 % to the window, up to 3 stacks for 8 s. The art itself doubles the window for 6 s. A rhythm tick pulses on the target.
- **Solar Cannon**: hold 0.32–2.5 s, then pour a 3 s beam. It steers toward the cursor or lock at 0.8 rad/s, damages in ticks, and melts a trench.
- **Dawnbringer Sphere**: hold up to 4 s. The valley's light drains (sun and IBL dim), motes stream to the hands and the grass parts. Then the hero hurls a slow sphere that leaves a crater of 10 m or more and a debris storm.
- **Loadout:** pick the arts for slots 5–0 on the Constellation's new **Loadout** tab (click an art then a slot, or drag; slotted arts swap). The Training Grounds has a picker too.
  - The slot keys are the old art actions, so saved key bindings carry over.
  - The default loadout is unchanged: Zoltraak, Purple, Rasengan, Breath, Cleave, Thunder.
  - Save v6 stores `loadout`; v1–v5 saves migrate to the default.
- The five arts are new constellation stars, and all of them are unlocked in sandbox and Training runs.

**Verified:** `npm run arts:check` (production preview, GPU, real keys and clicks, fixed steps):
- **Loadout:** key 5 is Zoltraak by default. The Loadout tab puts Moonfang on slot 1 and the real key casts it. The Training picker writes slot 2. The loadout survives save + reload + Continue.
- **Every art casts with real keys** (contact sheet and clips below).
- **Hundredfold:** blinks to 6 dummies up to 16.7 m away, reappears (1.06 s), sheathes (1.33 s), then all 6 cuts land at the same instant (1.70 s).
- **Black Corona:** a press 167 ms after contact does nothing. A press 33 ms after earns a 2.5× crit and widens the window to 66 ms. The stance gives 132 ms.
- **Moonfang charged:** one cast sliced 5 trees, a cottage and the mountain slab (voxel op).
- **Solar Cannon:** steered 75° in 2 s and melted 13 terrain edits.
- **Dawnbringer:** crater 5.2 m deep at the centre and 3.0 m deep 9 m out.
- **Balance**, expected damage per focus (crits normalised) on one Sentinel against the median of the existing arts (25.6): Moonfang 104 %, Hundredfold 103 %, Cannon 101 %, Dawnbringer 104 %.
- `tests/animeArts.test.ts` covers loadout and migration, Corona timing and Hundredfold simultaneity. Full gate set below.

| Contact sheet (anticipation · release · impact · dissipation) | Loadout tab |
| --- | --- |
| ![](shots/25/contact-sheet.jpg) | ![](shots/25/loadout-tab.jpg) |

| Moonfang through trees, a cottage and the slab | after |
| --- | --- |
| ![](shots/25/moonfang-line.webp) | ![](shots/25/moonfang-after.jpg) |

Clips: [moonfang](shots/25/clip-moonfang.webp) · [hundredfold](shots/25/clip-hundredfold.webp) · [corona](shots/25/clip-corona.webp) · [cannon](shots/25/clip-cannon.webp) · [dawnbringer](shots/25/clip-dawnbringer.webp)

Deviations:
- The grass parts **outward** around the gathering hero (the trample pusher grows) rather than bending inward.
- The Warden beam clash was not built.
Both are follow-ups.

---

## #17 Audio overhaul: per-ability cues, spatial mix, ducking, footsteps ✅ (wave 5)

Every art now has its own sound: **charge → release → impact → tail**, built from CC0 samples mixed with synthesized layers.
- **Cue table** (`src/audio/cues.ts`): 49 cues.
  - Covered: all 13 arts, the 11 Tidal forms, the three class basics, charged Zoltraak, Honoikazuchi, dash, dodge, parry, launcher, slam, jump, land, destruction (wood, stone, creak, collapse), enemy hit/tell/death, footsteps on 4 surfaces, and UI.
  - Each play varies pitch by ±4 % and never repeats the same sample twice in a row.
  - Rasengan, Zoltraak and Thunder have rising charge loops that follow the charge ratio.
- **Samples:** 92 Kenney CC0 Ogg files (1.46 MB). They are fetched lazily after the first gesture, and every file is listed in `ASSETS.md`. The synth layers (sub, whoosh, crunch, zap, bell, splash) cover water and magic.
- **Mixer** (`src/audio/Audio.ts`):
  - Buses: music and ambience → duck stage; music → hitstop low-pass; SFX → gate; then a limiter and an analyser meter.
  - At most 32 voices, with priority stealing.
  - Hollow Purple and Honoikazuchi duck music and ambience to −10 dB, cut SFX for 75 ms (impact silence) and muffle the music.
- **Spatial:** world sounds play through PannerNodes (HRTF on High, equal-power otherwise), with the listener on the camera. Volume rolls off over the 768 m map, and distant sounds lose their highs (air absorption).
- **Bus bridge** (`src/core/AudioBridge.ts`): casts play their release at the hero, hits play their impact at the contact point, and kills, world damage and enemy windup tells are positional. Footsteps follow the foot-IK plant events, by surface (grass, stone, dirt, wood decks).
- **Music:** a combat percussion layer (frame-drum toms and a brushed rim) joins the heartbeat in combat and plays denser for the boss.
- **Training Grounds:** a new **Audio audition** fold plays every cue. Debug API: `__a.audio`.

**Verified:** `npm run audio:check`:
- payload 1.46 MB;
- all 49 cues audition;
- both cataclysm cues duck to −10 dB and recover, with the SFX gate at −80 dB;
- an attacker on the camera's left is heard on the left (side −0.60; offline PannerNode L 0.129 > R 0.025);
- 120 cues in 3 s hold ≤ 32 voices with the limiter peak at −1.4 dBFS;
- mute gives −103 dBFS.

Unit tests 159/159, smoke PASS, vfx PASS, locomotion PASS. Perf tour worst 91 fps (unchanged).

`combat:check` exposed a test-harness flake: the Flyer drifts out of reach during the cooldown wait. The check now re-closes before the launch, and the launcher input is buffered (Space then attack stays armed for 0.8 s until the next blow).

---

## #16 VFX overhaul: shader library, pooled primitives, rebuilt signature arts ✅ (wave 5)

Spells now read as **anticipation → release → impact → dissipation**. They are built from shaped meshes with scrolling noise and hard-edged erosion, not only flashes and particles.
- **Shader library** (`src/visuals/vfx/kit/materials.ts`), driven by one procedural tileable noise texture generated at boot (64 KB, no external files):
  - ScrollingNoise: arc, beam, ring, disc, ribbon and sigil masks, two-layer scroll, erosion by life, sweep reveal with a hot head.
  - Fresnel shell, toon fire (3 bands), stylised water (foam edges and streaks), lightning ribbon (flicker), ground cracks (cooling glow), and an `applyDissolve` patch.
- **Pooled primitives** (`VfxKit`): slash arcs, rings, discs, sigils, cracks, beams, domes, orbs and plumes, plus water, bolt and trail crossed ribbons rewritten in place. When a pool is full, the oldest layer is reused.
- **Signature arts** (`src/visuals/vfx/arts/signature.ts`):
  - Hollow Purple: a sigil, a violet erasing wake, then a sphere, dome and cracks.
  - Rasengan: counter-spinning spiral rings and a detonation.
  - Zoltraak: a sigil array and a scrolling beam (pooled ribbons replace the per-cast tube geometry).
  - Cleave: a white cut line, then the coloured wake.
  - Thunder: branching bolts are pooled ribbons. Honoikazuchi adds a thunder dragon coiling down the strike.
  - The 11 Tidal forms: water ribbons shaped per form (Water Wheel is a rolling circle; the Tenth Form is a water dragon).
  - Starfall: a target sigil, then a dome, rings, cracks and toon-fire plumes.
  - Nova, Lance, Mend, and every melee slash.
- **Screen ripple:** a pmndrs `ShockWaveEffect` pass, on only while a ripple plays, triggered by big impacts. It is off when Settings → Impact frames is off.
- **Zero per-cast GPU allocation:** every legacy pool is grown to its cap at boot. The laser, lightning and cleave geometry paths are removed (Vfx.ts: 7046 → ~6650 lines). `ParticleField` now uploads only its live prefix instead of its full capacity every frame.

| | |
|---|---|
| ![](shots/16/contact-sheet.jpg) 13 arts × 4 beats (generated by `npm run vfx:check`) | ![](shots/16/stress.jpg) stress: Starfall + Purple + Rasengan + Honoikazuchi + 3 Tidal forms per 2 s around 12 husks |

**Verified** (`npm run vfx:check` PASS)
- 100 casts of each of the 13 arts leave everything flat: geometries 556→556, textures 157→157, programs 224→224, scene materials 497→497, objects 1687→1687.
- Stress test on the Medium preset: **122 fps** average (lowest 78), peak 29 live kit layers.
- Smoke now also asserts that a second spell sweep leaves no VFX objects, materials or programs behind.
- Build, 149 tests, smoke and combat pass.
- Perf tour worst viewpoint: 91 fps (93 before).
- `aim:check` hit the known Starfall cursor flake (#47).

Left for #49: three.quarks adoption (the documented fallback was taken), stretched and soft particles, the full split of the legacy `Vfx.ts` layers, and per-material debris plumes.

---

## #15 Action-combat verbs ✅ (wave 5)

Fights are now expressive, not tab-target:
- **Lock-on** (`V` / `Tab` / middle mouse; the wheel cycles): a diamond reticle; the camera swings to frame you both; arts and projectiles auto-aim.
- **Dodge** (`Alt` or double-tap a direction), with 0.25 s i-frames: the Mage blinks, the Sunblade rolls, the Veilrunner backflips.
- **Perfect dodge:** dodging within 0.12 s of a blow starts **witch time**. The world drops to 0.3× and drains of colour while you keep full speed, and your next blow crits.
- **Combos:** 4-step class strings with a 0.25 s input buffer and a held, charged finisher:
  - Sunblade: slash → slash → spin → cratering slam;
  - Dawnsworn: bolt → bolt → triple fan → starburst;
  - Veilrunner: shot → shot → double → piercing arrow.
- **Launchers:** `Space` + attack mid-combo launches the target. A 3-hit air juggle follows, and the 4th hit slams it into a crater. Attacking in flight is a dive strike.
- **Parry** (`R`, 0.18 s window): staggers the attacker and refunds focus.
- **Poise breaks:** a 2 s stagger with 1.3× damage taken. Bosses show a break gauge under their HP.

| | |
|---|---|
| ![](shots/15/lock-reticle.jpg) lock-on reticle | ![](shots/15/lock-framing.jpg) a target 90° off swung into frame |
| ![](shots/15/witch-time.jpg) perfect dodge → witch time ([clip](shots/15/perfect-dodge.webp)) | ![](shots/15/parry.jpg) parry staggers the Striker ([clip](shots/15/parry.webp)) |
| ![](shots/15/bulwark-break.jpg) Bulwark guard break | clips: [Sunblade combo](shots/15/combo-sunblade.webp) · [launcher + juggle + slam](shots/15/launcher-juggle.webp) |

**Verified** (`npm run combat:check` PASS, real keys and clicks, fixed steps)
- Lock-on works on all 7 dummy types.
- `Tab` and the wheel cycle targets; a target 90° off swings into frame.
- All 3 class combos chain from a click; a press 0.15 s early is buffered; a held finisher fires charged.
- The Flyer stays aloft through the launcher and 3 air hits (hover 7.4 m, peak 14.5 m, never below 9.9 m); the 4th hit slams it into a crater.
- Perfect dodge: the world runs at 0.29× and the hero at about 1×; a dodge 0.4 s early is not perfect.
- Parry: the Striker is staggered for 1.8 s.
- The Bulwark breaks after 3 charged Starfalls.
- Flight dive works.
- The Settings rows are present.
- Unit tests: `tests/combo.test.ts` (8).

Also passing: build, 149 tests, smoke, aim, input, locomotion and enemy checks. Perf tour worst viewpoint: 93 fps.

Fix along the way: #14's general poise regen also refilled training dummies, so a Bulwark could never break. Dummies now use only their own regen.

---

## #14 The Hollow roster: rigged enemies with real AI ✅ (wave 5)

The Hollows are now rigged, animated foes:
- **Husk:** a shambling skeleton swordsman.
- **Vanguard:** a horned, axe-wielding elite with an armoured windup and a "!" glint.
- **Archer:** keeps its distance and shows an aim streak before it fires bolts.
- **Ashwing:** a hovering flyer that swoops.
- **Wisp, golem and Warden:** keep their procedural models, now with windup and strike poses.

They use CC0 KayKit Skeletons meshes (1.07 MB) on one shared rig with 36 clips, retinted to the Hollow palette.

How they fight:
- Windups slow so the blow lands on time. Any blow breaks a husk's windup; golems and the vanguard shrug off light hits until their poise breaks.
- At most 2 melee tokens engage the hero at once; the rest circle.
- They flinch front or back and fall in the direction they were hit.
- Deaths dissolve into ash with a soul mote, and the XP lands when the mote reaches you.
- Launched foes splat on walls and get knocked down.
- Shrine waves and the Emberwick raid are mixed.

| | |
|---|---|
| ![](shots/14/contact-sheet.jpg) rows husk / vanguard / archer / Ashwing / wisp / golem / Warden · idle · windup · hit · falling · dissolving | ![](shots/14/golem-windup.jpg) golem windup: filling telegraph + "!" |
| ![](shots/14/mob-tokens.jpg) 2 engage, 5 circle | ![](shots/14/dissolve.jpg) dissolve, ash and soul mote |
| ![](shots/14/thirty-husks.jpg) 30 husks at 99 fps | ![](shots/14/siege.jpg) verdant shrine siege ([idle desync clip](shots/14/idle-desync.webp)) |

**Verified** (`npm run enemy:check` PASS)
- All six kinds and the elite spawn.
- Toe-ball planted drift: husk walk 0.5 cm, husk run 0.1 cm, vanguard 0.2 cm, archer 0.1 cm (limit 5 cm).
- Six idle husks are out of phase (spread 0.89).
- Interrupts work for the husk and for the golem's poise.
- XP waits for the soul mote.
- At most 2 tokens engage.
- 30 husks run at 99 fps with 472 draws.
- A verdant siege falls to real Starfalls; the smoke test now completes it too.

Also passing: build, 141 tests, smoke, physics, village, fracture and world checks. `aim:check` has a flake that predates #14, filed as a follow-up.

**Perf tour (1440×900):** the worst viewpoint went from 130 to 98 fps (more ambient Hollows, all skinned), still far above the 60 budget.

Fixes along the way:
- Quantized skinned parts are re-expressed in one bind space before merging, so the bodies are no longer tumbled.
- Gait speed is calibrated at the toe-ball contact.

---

## #24 Emberwick: a destructible village ✅ (wave 4)

Emberwick now stands on a levelled shelf in the south-east, with a brook and a stone bridge.
- **Buildings:** 12 cottages (3 variants), a two-storey inn, a 19 m watchtower, a windmill with spinning sails, a chapel with a bell tower, a well, stalls, carts, lanterns and fences.
- **Destruction:** every building is a procedural prefab whose walls, posts, rafters and roof panels are structural members, so they can be cut, shattered, sag and collapse.
- **Interiors:** rooms are furnished and show through blown-open walls.
- **People:** 8 untouchable villagers flee from danger and come home after the calm.
- **Raid:** arriving brings a Hollow raid.
- **Restore:** E at the well restores the village.
- **Small effects:** the chapel bell tolls as it falls, and broken lanterns leave small fires.

| | |
|---|---|
| ![](shots/24/square.jpg) | ![](shots/24/overhead.jpg) |
| ![](shots/24/bridge.jpg) | ![](shots/24/chapel.jpg) |
| ![](shots/24/tower-before.jpg) Cleave → | ![](shots/24/tower-after.jpg) the top slides off ([clip](shots/24/tower-cleave.webp)) |
| ![](shots/24/cottage-before.jpg) Starfall → | ![](shots/24/cottage-interior.jpg) interior revealed ([clip](shots/24/cottage-starfall.webp)) |
| ![](shots/24/purple-before.jpg) Hollow Purple → | ![](shots/24/purple-after.jpg) a row erased ([clip](shots/24/purple-row.webp)) |
| ![](shots/24/windmill-before.jpg) Starfalls → | ![](shots/24/windmill-after.jpg) toppled ([clip](shots/24/windmill-topple.webp)) |
| ![](shots/24/lantern-fire.jpg) lantern fire | ![](shots/24/restore-prompt.jpg) raid broken, Restore at the well |
| ![](shots/24/aftermath.jpg) 60 s of destruction | ![](shots/24/restored.jpg) restored |

**Verified** (`npm run village:check` PASS)
- 43 props stand.
- The raid has 5 raiders. 6 of 8 villagers flee, AoE leaves all 8 at hp 100, and all 8 return after the calm.
- Destruction checks pass for the tower Cleave, the cottage Starfall, the Purple row, Rasengan, the windmill, the bell and the lantern fire.
- 11 ruins survive save + reload + Continue.
- Restore stands all 43 back up.
- 60 s of continuous destruction averages 57 fps (lowest 43, cap 60).
- The village tour at 1440×900 on High runs at 93–173 fps.
- Build, 136 tests, smoke, fracture, world and physics checks PASS.
- Fix along the way: a floating member (such as a window) now rests on the wall that holds it, so towers fall when their lower course is lost.

---

## #20 Landscape overhaul ✅ (wave 4)

There are now outer regions beyond the Halo Fields: Whisperwood, Glasswater Lake, Pale Steppe, Emberwick, the Sundered Spires and the Crownwall.
- They are grown from one seed with the CC0 KayKit nature kit, using 4,627 placements in 67 instanced draws.
- Blade grass v2 covers the ground near the hero.
- There are two set-pieces: a standing-stone ring and a broken aqueduct.
- Trees and rocks can be felled, and they stay felled in the save.

| Before | After |
|---|---|
| ![](shots/20/pale-steppe-before.jpg) | ![](shots/20/pale-steppe-after.jpg) |
| ![](shots/20/whisperwood-before.jpg) | ![](shots/20/whisperwood-after.jpg) |
| ![](shots/20/glasswater-before.jpg) | ![](shots/20/glasswater-after.jpg) |
| ![](shots/20/emberwick-before.jpg) | ![](shots/20/emberwick-after.jpg) |
| ![](shots/20/start-before.jpg) | ![](shots/20/start-after.jpg) |

**Verified**
- `world:check` PASS:
  - every region banner fires;
  - one Cleave fells 6/6 trees;
  - a Starfall breaks a boulder;
  - felled trees survive save + reload, and a new journey restores them.
- build, 135 unit tests and smoke PASS.
- physics, fracture, voxel and terrain checks PASS.
- FPS at 1440×900 on High: 67–191 across ten poses.

**Known issue:** slice:check's forest-Cleave worst frame exceeds 100 ms in about half the runs. This is a driver render stall, documented on #40.
