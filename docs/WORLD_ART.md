# The anime world (#128)

**The vision, in the owner's words (2026-12-24):** the old world "looks plain and boring, it doesn't feel like I want to be *there*". The world
should look like Genshin Impact or an anime MMORPG, matching the anime characters, but anime-style *realistic*: rich in detail, with atmosphere.
Each place has its own vibe (cozy, breathtaking, cool, cherry blossoms, …) and its own cozy sound, so players want to stay and relax there. Water is
clear. Quality is paramount: the world sets the tone of the game.

## The places

| Region | Mood (`moods.ts`) | Blender picture (`scenes.py`) | What is there |
| --- | --- | --- | --- |
| Halo Fields | `skyfall` | `skyfall` | bright morning, flower meadows, groves, floating isles with a tower and waterfalls, snow ranges |
| Glasswater | `sakura` | `sakura` | cherry trees round a clear lake, a torii in the water, the shrine on the island, stone lanterns |
| Emberwick | `hearth` | `hearth` | autumn dusk, maples, lit windows, string lights, pumpkins, chimney smoke |
| Whisperwood | `glowcap` | `glowcap` | night forest, giant glowing mushrooms, the Glowbrook, a red bridge, hanging lights |
| Pale Steppe | `aurora` | `aurora` | snow, crystals, the Frost Mere with drifting ice, the Hollow Ring, northern lights |
| Above y 33 | `cloudsea` | `cloudsea` | fly up through a sea of clouds: pagodas on the spires in gold light |
| Training Grounds | `grounds` | (none) | plain clear daylight, so skills read |

## How it is made

1. **Blender first.** `assets-src/blender/world/`: `kit.py` (cel shader, haze, moods, render), `plants.py`, `stone.py`, `build.py`, `sky.py`, `scenes.py`.
   Render a place: `blender -b -P assets-src/blender/world/scenes.py -- sakura --size 1920 --samples 40 --out <dir>` (`--fast` for drafts).
2. **The same generators feed the game.** `npm run assets:world`: `export_flora.py` → `flora.bin`, `export_places.py` → `places.glb`,
   `textures.py` + `build-clouds.ts` → the painted textures.
3. **The game mirrors the kit's shader rules** in `src/world/anime/light.ts`: one sun with a soft two-step edge; shade is a *colour* the surface is
   multiplied by, never darkness; a warm band where light turns to shade; light off the ground from below; sun through leaves; lamps; haze that
   turns to the sun's colour toward it.

## The healing world (owner decisions, 2026-12-24)

Scenery comes before destruction. In the open world:
- **The ground heals.** A skill opens it for the eye only: `terrain/Scars.ts` stamps depth, bare earth and soot into a window round the viewer, the
  terrain and grass shaders show it and close it over about 5 s. Heights, colliders and saves never change; characters are drawn standing in the wound (`World.sunkAt`).
- **Trees and boulders fall and grow back** after 90 s (`SliceField.heal`), never under somebody; bushes after 45 s; barrels, crates, carts, stalls, fences too.
- **Houses, ruins, shrines and cliffs stand** (`Destruction.stands`): chips, dust, leaves off the roof. So houses wear their full Blender models
  (`assets-src/blender/world/houses.py` → `village.glb`, `Destruction.clothe`).
- A blow leaves soot and embers on the wall it hits, gone after 14 s; lantern heads, banners and washing swing in the wind and from blows (`anime/made.ts`).
- Emberwick's carts, stalls, crates, barrels, fences and posts wear Blender models too (`street.py`) but break into their old closed parts (`Prop.core`).
  Paths to every door, gardens, washing lines and benches: `village/yards.ts`.
- The great golden tree is the flora kit's `elder-a` (`export_flora.py`), with its rope and lanterns from `Places.elder`.
- Blows bend trees and grass (`anime/gust.ts`).
- The Training Grounds (and a later arena) keep real, lasting destruction. `?debug=1&lasting=1` gives it to the open world for the engine's checks. Check: `npm run heal:check`.

## Stylised realism (#232, owner, 2026-12-28)
The bar: cozy meadows and forests with real materials, and a backdrop that makes you stop. Still drawn (clear colours, blue shade), never plastic.
- **Backdrop:** the Sunbearer (`anime/Bearer.ts`) stands over the start of the Halo Fields. Keep the view to it open.
- **Crowns are grown from real twigs** (#240, owner: "as in the video"): flat cards of leaves along each bough, layer over layer, light on top and deep blue-green inside, air between them. No smooth balls, no solid cores near the eye.
- **Rock is hewn, not stacked** (#240, `crag.py`): pale upright faces, few ledges with grass, one skin. Beds thinner than a man read as masonry from afar.
- **The far sea has bands:** turquoise under the horizon and along the shelf, deep blue between, short white strokes. Things far off go blue.
- **Plants grow by place:** tufts where it is damp and along rims, short turf in the open, firs as a dark wall behind the bright meadow (`forest-wall`, `forest-edge`). New layers go last in `BIOMES`: a layer's index is its seed and its ids.
- **Greens are earthy**, yellow in the sun and blue-green in the shade; no neon.
- **The meadow goes on past the blades** (84 m): the ground itself carries tufts, seed-gold drifts and gusts (`TerrainMaterial.ts`, `meadow`). Slabs of a walked road stay clear of grass.
- **Houses are made of something:** `built` in `rockGrain.ts` reads timber, plaster and tiles from the paint; keep timber dark and warm, plaster pale.
- **Night is never empty:** fireflies rise out of the grass, windows and lamps are lit, still water holds the sky.
- **Stone has relief** (`rockGrain.ts`, scale ≥ 10): beds, joints, rain runs, moss on ledges. The valley's roads are worn slabs with ragged rims (`TerrainMaterial.ts`).

## Rules
- Shadows are blue, violet or teal, never grey or black. No surface is one flat tone.
- Leaves are lit as one crown (normals point out of it), not leaf by leaf.
- Blades and flowers start in the exact colour of the ground they stand on.
- Paint brighter than white glows (window panes, embers): vertex colour above 1.
- Anything transparent that may hang in front of water belongs in `waterScene` (see `overlayUniforms`).
- A new place: a mood, a row in `LANDS`, looks in `scatter/looks.ts`, a biome in `rules.ts`, beds in `Soundscape.ts`, a piece in `audio/music/pieces.ts`, set-pieces in `Places.ts`.

## Sound of the places (#134)
Close your eyes and you know where you are. Each place has its own recorded air (`Soundscape.ts`) and its own composed piece round one old upright piano
(`src/audio/music/`: `pieces.ts` the scores, `Sampler.ts` the instruments, `Music.ts` when they play). The old pad and choir only sound in fights.

| Place | Piece | Key, metre | Colour | Air |
| --- | --- | --- | --- | --- |
| Halo Fields | First Light | G, 6/8 | harp, recorder | morning birds |
| Glasswater | Petals on the Water | A flat, slow 4 | dan tranh, recorder | spring wood, lapping water |
| Emberwick | Waltz for a Small Town | F, 3/4 | mouth organ | crickets, fire |
| Whisperwood | Where the Caps Glow | C sharp minor, 5/4 | thumb piano, bowed bars, echo | nightingale, brook |
| Pale Steppe | Under the Green Fire | E flat minor, almost still | wine glasses, hand chimes | whistling wind |
| Above the clouds | Higher Than Birds | B flat, running harp | recorder, far organ | high wind |

`scripts/place-reel.ts` renders each place in the game's mix (`REEL=1`: a blind reel), `scripts/place-sound.py` measures key, tuning, loudness, brightness.

## Light in the air (#135)
`anime/AirPass.ts`, one pass over the finished frame, knows where in the world each pixel lies:
- `glowMap`: a 128 m map round the hero of every small light (up to 900: lamps, glowcaps, footsteps on moss). It lights surfaces and mist. Add a light
  with `glowMap.glows.push(...)`; `mood.lamps` are in it already.
- beams of moon or sun, drifting cloud shadows, northern lights on the snow. How much of each a place has: the `AIR` table.
- A glow only counts beside a dark: darken the mood before raising a light.

`anime/Wonders.ts`: the Hollow Ring's breath and motes; cloud towers and wisps above the clouds. Strides walked per pixel follow the preset (Low 0, High 14).

## The bigger world (#136)

- **One file is the map**: `src/world/plan.json`. Move a land, a road or the coast there, and both the game and the painted
  plan follow. A finished place moves whole: change its offset in `MOVED` (`atlas.ts`); ground, water, set-pieces and
  plants go with it.
- **Heights** (`Terrain.rawHeight`): the first world's ground near the valley and under each moved place, `openLand` between
  them (each land in its own way), then the shore, then `waterside` (village shelf, lakes, the nearest river last).
  Roads ford the rivers. The sea is at 0; land within 250 m of it never dips under it.
- **Near and far**: plants are placed for the whole land at boot (some 67,000, about 0.6 s) but drawn within 300 m, solid and
  breakable within 120 m. Trees beyond 230 m are cards (`FarWoods`). Grass, path mask and physics follow the eye as well.
- **The cloud sea** now rises out of the valleys as you walk up the road to the sky temple, so the Cloudsea Peaks can be
  reached on foot. Pillars: `sites.ts`.
- **Measure** a place with `npm run perf:tour`; `__a.hide(name, true)` takes a part of the picture away (`the-sea`,
  `far-woods`, `scatter`, `terrain-valley` …) to see what it costs. Films: `scripts/world-reel.ts journey lake climb river`.
