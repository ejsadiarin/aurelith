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

## Rules
- Shadows are blue, violet or teal, never grey or black. No surface is one flat tone.
- Leaves are lit as one crown (normals point out of it), not leaf by leaf.
- Blades and flowers start in the exact colour of the ground they stand on.
- Paint brighter than white glows (window panes, embers): vertex colour above 1.
- Anything transparent that may hang in front of water belongs in `waterScene` (see `overlayUniforms`).
- A new place: a mood, a row in `LANDS`, looks in `scatter/looks.ts`, a biome in `rules.ts`, beds and a tune in `Soundscape.ts`, set-pieces in `Places.ts`.
