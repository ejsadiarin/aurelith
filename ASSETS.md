# External assets

All third-party files used by AURELITH, with source, author and license. Raw downloads are kept
out of git in `.cache/assets-src/`; only optimized outputs under `public/assets/` are committed.

**Policy:** CC0 / public domain / MIT only. CC-BY 3.0 is allowed for UI icons only, with the
per-icon authors credited below and in the title-screen credits. No login-walled assets.

| path | source URL | author | license | fetched | notes |
| --- | --- | --- | --- | --- | --- |
| `public/assets/models/hero/seraphine.glb` | https://quaternius.itch.io/universal-base-characters (`Superhero_Female_FullBody`, `Hair_Long`) + https://quaternius.itch.io/modular-character-outfits-fantasy (`Female_Peasant`, `Female_Ranger`) | Quaternius | CC0 1.0 | 2026-12-04 | merged onto one UAL skeleton by `scripts/assets/build-hero.ts`; simplified, WebP 1024, meshopt; body trimmed to head/neck at runtime |
| `public/assets/models/hero/elian.glb` | same packs (`Superhero_Male_FullBody`, `Hair_SimpleParted`, `Male_Peasant`, `Male_Ranger`) | Quaternius | CC0 1.0 | 2026-12-04 | as above |
| `public/assets/models/hero/anims.glb` | https://quaternius.itch.io/universal-animation-library + https://quaternius.itch.io/universal-animation-library-2 (`UAL1_Standard.glb`, `UAL2_Standard.glb`) | Quaternius | CC0 1.0 | 2026-12-04 | 41 clips, skeleton only: idle/walk/jog/sprint, jump start/loop/land, roll, hit, knockback, get-up, death, spell enter/idle/shoot/exit, sword A/B/C/heavy/block/dash, shield, punch, throw, interact, fold-arms, yes, ninja-jump; rotations + root/pelvis translation, int16 keys |
| `public/assets/models/hero/tex-peasant-dawnsworn.webp`, `tex-peasant-sunblade.webp`, `tex-ranger-veilrunner.webp` | Modular Character Outfits – Fantasy (`T_Peasant_BaseColor`, `T_Ranger_BaseColor`) | Quaternius | CC0 1.0 | 2026-12-04 | recoloured per class toward the art-bible palette (plum/wine, crimson, forest-teal) |
| `public/assets/models/props/crate.glb` | `assets-src/blender/props/crate.py` (this repo) | AURELITH | own work | 2026-12-22 | #74 Emberwick crate: 34 closed parts, 424 triangles, vertex colours; built by `npm run assets:blender -- crate` |
| `public/assets/models/kaykit-mage.glb` | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (`Characters/gltf/Mage.glb`) | Kay Lousberg (KayKit) | CC0 1.0 | 2026-12-04 | optimized (meshopt, WebP 512, static tracks stripped, `--stylize`); Training Grounds showcase |
| `public/assets/models/hollow/{husk,archer,warden,anims,blade,axe,crossbow,shield}.glb` | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 (`Characters/gltf/Skeleton_Minion`, `Skeleton_Rogue`, `Skeleton_Warrior`; `Assets/gltf/Skeleton_Blade`, `_Axe`, `_Crossbow`, `_Shield_Large_A`) | Kay Lousberg (KayKit) | CC0 1.0 (`LICENSE.txt` in the pack) | 2026-12-06 | #14 Hollow roster: meshes without clips plus one `anims.glb` of 36 shared-rig clips (Minion), built by `scripts/assets/build-hollow.ts` (meshopt, WebP 256); retinted to the Hollow palette at runtime; 1.07 MB total |
| `public/assets/models/nature/kit.bin` | https://kaylousberg.itch.io/kaykit-forest (KayKit Forest Nature Pack 1.0, FREE tier: `Tree_1–4`, `Tree_Bare_1–2`, `Bush_1–4`, `Rock_1–3` variants) | Kay Lousberg (KayKit) | CC0 1.0 (`License.txt` in the pack) | 2026-12-05 | #20 nature kit: 21 models baked by `scripts/assets/build-nature.ts` into one binary (positions + palette ramp/shade/sway per vertex, no textures), 3 LODs each via meshoptimizer simplify (~35 % / ~8 %); repainted to the art-bible palette at runtime; 698 KB |
| `public/assets/terrain/terrain-albedo.webp`, `terrain-normal.webp`, `terrain-layers.json` | https://ambientcg.com/view?id=Grass004, https://ambientcg.com/view?id=Grass005, https://ambientcg.com/view?id=Ground102, https://ambientcg.com/view?id=Rock030, https://ambientcg.com/view?id=Ground080, https://ambientcg.com/view?id=Ground106 (1K-JPG) | ambientCG (Lennart Demes) | CC0 1.0 | 2026-12-05 | #18 terrain splat layers (meadow, dry grass, path, rock, sand, fresh earth): `Color` (1024) and `NormalGL` (512) packed into vertical strips by `scripts/assets/build-terrain.ts`; WebP, since `toktx` (KTX2) isn't available. The shader uses them as luminance detail around art-bible palette colours |
| `public/assets/audio/sfx/bell_*.ogg` (2) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactBell_heavy_000.ogg`, `impactBell_heavy_001.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/blade_*.ogg` (3) | https://kenney.nl/assets/rpg-audio (RPG Audio: `drawKnife1.ogg`, `drawKnife2.ogg`, `drawKnife3.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/boom_*.ogg` (4) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `explosionCrunch_000.ogg`, `explosionCrunch_001.ogg`, `explosionCrunch_002.ogg`, `explosionCrunch_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/cloth_*.ogg` (4) | https://kenney.nl/assets/rpg-audio (RPG Audio: `cloth1.ogg`, `cloth2.ogg`, `cloth3.ogg`, `cloth4.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/creak_*.ogg` (3) | https://kenney.nl/assets/rpg-audio (RPG Audio: `creak1.ogg`, `creak2.ogg`, `creak3.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/field_*.ogg` (3) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `forceField_000.ogg`, `forceField_001.ogg`, `forceField_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/glass_*.ogg` (3) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactGlass_light_000.ogg`, `impactGlass_light_001.ogg`, `impactGlass_light_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/hit_light_*.ogg` (4) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactGeneric_light_000.ogg`, `impactGeneric_light_001.ogg`, `impactGeneric_light_002.ogg`, `impactGeneric_light_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/hum_loop_*.ogg` (1) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `spaceEngineLow_000.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/laser_large_*.ogg` (3) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `laserLarge_000.ogg`, `laserLarge_001.ogg`, `laserLarge_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/laser_small_*.ogg` (3) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `laserSmall_000.ogg`, `laserSmall_001.ogg`, `laserSmall_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/metal_*.ogg` (3) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactMetal_heavy_000.ogg`, `impactMetal_heavy_001.ogg`, `impactMetal_heavy_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/punch_*.ogg` (4) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactPunch_medium_000.ogg`, `impactPunch_medium_001.ogg`, `impactPunch_medium_002.ogg`, `impactPunch_medium_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/punch_heavy_*.ogg` (4) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactPunch_heavy_000.ogg`, `impactPunch_heavy_001.ogg`, `impactPunch_heavy_002.ogg`, `impactPunch_heavy_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/slice_*.ogg` (2) | https://kenney.nl/assets/rpg-audio (RPG Audio: `knifeSlice2.ogg`, `knifeSlice.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/slime_*.ogg` (1) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `slime_000.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/soft_heavy_*.ogg` (3) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactSoft_heavy_000.ogg`, `impactSoft_heavy_001.ogg`, `impactSoft_heavy_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/spin_loop_*.ogg` (1) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `engineCircular_000.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/step_dirt_*.ogg` (5) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `footstep_snow_000.ogg`, `footstep_snow_001.ogg`, `footstep_snow_002.ogg`, `footstep_snow_003.ogg`, `footstep_snow_004.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/step_grass_*.ogg` (5) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `footstep_grass_000.ogg`, `footstep_grass_001.ogg`, `footstep_grass_002.ogg`, `footstep_grass_003.ogg`, `footstep_grass_004.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/step_stone_*.ogg` (5) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `footstep_concrete_000.ogg`, `footstep_concrete_001.ogg`, `footstep_concrete_002.ogg`, `footstep_concrete_003.ogg`, `footstep_concrete_004.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/step_wood_*.ogg` (4) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `footstep_wood_000.ogg`, `footstep_wood_001.ogg`, `footstep_wood_002.ogg`, `footstep_wood_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/stone_*.ogg` (4) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactMining_000.ogg`, `impactMining_001.ogg`, `impactMining_002.ogg`, `impactMining_003.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/sub_boom_*.ogg` (2) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `lowFrequency_explosion_000.ogg`, `lowFrequency_explosion_001.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/thruster_*.ogg` (1) | https://kenney.nl/assets/sci-fi-sounds (Sci-fi Sounds: `thrusterFire_000.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/ui_chime_*.ogg` (2) | https://kenney.nl/assets/interface-sounds (Interface Sounds: `glass_001.ogg`, `glass_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/ui_click_*.ogg` (2) | https://kenney.nl/assets/interface-sounds (Interface Sounds: `click_001.ogg`, `click_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/ui_error_*.ogg` (2) | https://kenney.nl/assets/interface-sounds (Interface Sounds: `error_001.ogg`, `error_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/ui_ready_*.ogg` (1) | https://kenney.nl/assets/interface-sounds (Interface Sounds: `confirmation_001.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/ui_select_*.ogg` (2) | https://kenney.nl/assets/interface-sounds (Interface Sounds: `select_001.ogg`, `select_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/wood_crack_*.ogg` (3) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactPlank_medium_000.ogg`, `impactPlank_medium_001.ogg`, `impactPlank_medium_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |
| `public/assets/audio/sfx/wood_heavy_*.ogg` (3) | https://kenney.nl/assets/impact-sounds (Impact Sounds: `impactWood_heavy_000.ogg`, `impactWood_heavy_001.ogg`, `impactWood_heavy_002.ogg`) | Kenney | CC0 1.0 (`License.txt` in the pack) | 2026-12-06 | #17 sample library, Ogg Vorbis as shipped (no ffmpeg on the host; trimmed to the needed files) |

### Cached but not committed (fetched on demand by `scripts/fetch-assets.sh`)

| manifest id | source URL | author | license | fetched | notes |
| --- | --- | --- | --- | --- | --- |
| `quaternius-ual` | https://quaternius.itch.io/universal-animation-library | Quaternius | CC0 1.0 | 2026-12-04 | UAL [Standard]: 65-joint humanoid, 43 clips; source of `hero/anims.glb` |
| `quaternius-ual2` | https://quaternius.itch.io/universal-animation-library-2 | Quaternius | CC0 1.0 | 2026-12-04 | UAL 2 [Standard]: same rig, 43 more clips; source of `hero/anims.glb` |
| `quaternius-base-characters` | https://quaternius.itch.io/universal-base-characters | Quaternius | CC0 1.0 | 2026-12-04 | source of `hero/*.glb` bodies and hair |
| `quaternius-outfits-fantasy` | https://quaternius.itch.io/modular-character-outfits-fantasy | Quaternius | CC0 1.0 | 2026-12-04 | source of `hero/*.glb` outfits and `tex-*.webp` |
| `kenney-impact-sounds` | https://kenney.nl/assets/impact-sounds | Kenney | CC0 1.0 | 2026-12-04 | 130 impact SFX; 47 shipped by #17 (`public/assets/audio/sfx/`) |

## Fonts (npm packages, SIL OFL)

| package | source | license |
| --- | --- | --- |
| `@fontsource/cinzel` | https://fontsource.org/fonts/cinzel | SIL Open Font License 1.1 |
| `@fontsource/cormorant-garamond` | https://fontsource.org/fonts/cormorant-garamond | SIL Open Font License 1.1 |
| `@fontsource-variable/manrope` | https://fontsource.org/fonts/manrope | SIL Open Font License 1.1 |

## Code libraries (npm packages, bundled)

| package | source | license | notes |
| --- | --- | --- | --- |
| `@dimforge/rapier3d-compat@0.21.0` | https://github.com/dimforge/rapier (`/typescript`) | Apache-2.0 | physics (#5); WASM inlined as base64, loaded as a lazy chunk at boot |
| `postprocessing@6.39.6` | https://github.com/pmndrs/postprocessing | Zlib | post stack (#19): merged effect pass, mipmap bloom, god rays, tone mapping, LUT, SMAA |
| `n8ao@2.1.0` | https://github.com/N8python/n8ao | ISC | screen-space ambient occlusion (#19) |

## Icon credits (CC BY 3.0)

Ability, Tidal-form and utility icons are **original inline SVG** authored in `index.html` for
AURELITH, so no third-party attribution is required. Any future game-icons.net additions must be
credited per author here and on the title screen.

| icon | author | source |
| --- | --- | --- |
| _(none yet — original inline SVG sprite)_ | AURELITH | `index.html` |
