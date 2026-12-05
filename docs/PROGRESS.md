# Overnight progress report

This is a skimmable log of each ticket finished autonomously: what shipped, how it was verified, and the shots that prove it.
Newest entries are at the top. Production: <http://100.117.44.99:4180/> · Dev: <http://100.117.44.99:5173/>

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
