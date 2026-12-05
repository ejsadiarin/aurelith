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
| `public/assets/models/kaykit-mage.glb` | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (`Characters/gltf/Mage.glb`) | Kay Lousberg (KayKit) | CC0 1.0 | 2026-12-04 | optimized (meshopt, WebP 512, static tracks stripped, `--stylize`); Training Grounds showcase |
| `public/assets/models/hollow/{husk,archer,warden,anims,blade,axe,crossbow,shield}.glb` | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 (`Characters/gltf/Skeleton_Minion`, `Skeleton_Rogue`, `Skeleton_Warrior`; `Assets/gltf/Skeleton_Blade`, `_Axe`, `_Crossbow`, `_Shield_Large_A`) | Kay Lousberg (KayKit) | CC0 1.0 (`LICENSE.txt` in the pack) | 2026-12-06 | #14 Hollow roster: meshes without clips plus one `anims.glb` of 36 shared-rig clips (Minion), built by `scripts/assets/build-hollow.ts` (meshopt, WebP 256); retinted to the Hollow palette at runtime; 1.07 MB total |
| `public/assets/models/nature/kit.bin` | https://kaylousberg.itch.io/kaykit-forest (KayKit Forest Nature Pack 1.0, FREE tier: `Tree_1–4`, `Tree_Bare_1–2`, `Bush_1–4`, `Rock_1–3` variants) | Kay Lousberg (KayKit) | CC0 1.0 (`License.txt` in the pack) | 2026-12-05 | #20 nature kit: 21 models baked by `scripts/assets/build-nature.ts` into one binary (positions + palette ramp/shade/sway per vertex, no textures), 3 LODs each via meshoptimizer simplify (~35 % / ~8 %); repainted to the art-bible palette at runtime; 698 KB |
| `public/assets/terrain/terrain-albedo.webp`, `terrain-normal.webp`, `terrain-layers.json` | https://ambientcg.com/view?id=Grass004, https://ambientcg.com/view?id=Grass005, https://ambientcg.com/view?id=Ground102, https://ambientcg.com/view?id=Rock030, https://ambientcg.com/view?id=Ground080, https://ambientcg.com/view?id=Ground106 (1K-JPG) | ambientCG (Lennart Demes) | CC0 1.0 | 2026-12-05 | #18 terrain splat layers (meadow, dry grass, path, rock, sand, fresh earth): `Color` (1024) and `NormalGL` (512) packed into vertical strips by `scripts/assets/build-terrain.ts`; WebP, since `toktx` (KTX2) isn't available. The shader uses them as luminance detail around art-bible palette colours |

### Cached but not committed (fetched on demand by `scripts/fetch-assets.sh`)

| manifest id | source URL | author | license | fetched | notes |
| --- | --- | --- | --- | --- | --- |
| `quaternius-ual` | https://quaternius.itch.io/universal-animation-library | Quaternius | CC0 1.0 | 2026-12-04 | UAL [Standard]: 65-joint humanoid, 43 clips; source of `hero/anims.glb` |
| `quaternius-ual2` | https://quaternius.itch.io/universal-animation-library-2 | Quaternius | CC0 1.0 | 2026-12-04 | UAL 2 [Standard]: same rig, 43 more clips; source of `hero/anims.glb` |
| `quaternius-base-characters` | https://quaternius.itch.io/universal-base-characters | Quaternius | CC0 1.0 | 2026-12-04 | source of `hero/*.glb` bodies and hair |
| `quaternius-outfits-fantasy` | https://quaternius.itch.io/modular-character-outfits-fantasy | Quaternius | CC0 1.0 | 2026-12-04 | source of `hero/*.glb` outfits and `tex-*.webp` |
| `kenney-impact-sounds` | https://kenney.nl/assets/impact-sounds | Kenney | CC0 1.0 | 2026-12-04 | 130 impact SFX; candidate for #17 |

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
