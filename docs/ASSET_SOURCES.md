# Asset sources (vetted 2026-12-04)

Where AURELITH gets external models, animations, textures and audio, and how an agent can fetch
each one **without logging in**. Policy: CC0, public domain, MIT or CC-BY (any version, any kind of
asset, with the author credited); no NC, ND or SA licences. Record every committed file in [`ASSETS.md`](../ASSETS.md).

## How to fetch

```bash
bash scripts/fetch-assets.sh                    # everything in scripts/assets.manifest.json
bash scripts/fetch-assets.sh kaykit-adventurers # one entry
npx tsx scripts/assets/inspect.ts <file.glb>    # triangles, materials, skins, clips
npx tsx scripts/assets/optimize.ts <src.glb> public/assets/models/<name>.glb --texture-size 1024 --stylize
```

Raw downloads land in `.cache/assets-src/<id>/` (gitignored). Only optimized outputs go into
`public/assets/`. Manifest methods are listed below.

| method | how it works | verified |
| --- | --- | --- |
| `curl` | direct URL(s) (`url` or `urls`) | ✅ KayKit `Mage.glb` + `LICENSE.txt` from raw.githubusercontent.com |
| `git` | shallow `git clone` | ✅ (script path; use when a pack's FBX isn't in the codeload zip) |
| `itch` | `scripts/assets/itch-download.ts <page> <dest> --pick <name>`: Download Now → "No thanks, just take me to the downloads" → file's Download | ✅ Quaternius **Universal Animation Library [Standard]** (15.9 MB, CC0) headless |
| `kenney` | `scripts/assets/kenney-download.ts <page> <dest>`: the exact **Download** button → **Continue without donating…** (the archive URL is signed by page JS, so curl gets `forbidden`) | ✅ Kenney **Impact Sounds** (0.8 MB, CC0) headless |
| `polyhaven` / `ambientcg` | API JSON → file URL, fetched by `curl` | API documented below; send a descriptive User-Agent |

## Sources

| Source | License | Agent download | Best for |
| --- | --- | --- | --- |
| **KayKit** GitHub: <https://github.com/KayKit-Game-Assets> (`KayKit-Character-Pack-Adventures-1.0`: Knight, Barbarian, Mage, Rogue, Rogue_Hooded `.glb` with 76 clips and a 41-joint rig; `…-Skeletons-1.0`; `…-Medieval-Hexagon-Pack-1.0`; `…-Dungeon-Remastered-1.0`) | CC0 | ✅ `curl` from `raw.githubusercontent.com/…/*.glb`, or `git` | rigged, animated characters; skeleton enemies; weapons; hex medieval buildings |
| **KayKit** itch: <https://kaylousberg.itch.io/> (Forest Nature Pack, Character Animations, Adventurers 2.x) | CC0 (free tier) | ✅ `itch` | trees and rocks, extra animation clips |
| **Quaternius**: <https://quaternius.com> / <https://quaternius.itch.io> (Universal Animation Library 1 + 2, Stylized Nature MegaKit, Medieval Village MegaKit, Modular Character Outfits – Fantasy, Ultimate Monsters) | CC0 | ✅ `itch` (UAL verified) | **humanoid animation library** (UAL Standard: 65-joint rig, 43 clips incl. jog, sprint, roll, jump, spell casting), nature, village, outfits, monsters |
| **Poly Haven**: <https://api.polyhaven.com> (`/assets?type=hdris\|textures\|models`, `/files/{slug}`) | CC0 | ✅ API, no key; **send a descriptive User-Agent** (API terms). Don't scrape the website. | HDRIs, rock and ground textures, rock scans |
| **ambientCG**: `https://ambientcg.com/api/v2/full_json?type=Material&q=grass&include=downloadData`; zips via `https://ambientcg.com/get?file=<Id>_1K-JPG.zip` | CC0 | ✅ `curl` | terrain splat layers |
| **ShareTextures**: <https://www.sharetextures.com> | CC0 | ⚠️ direct links, check each asset | ground, bark and wood textures |
| **Kenney**: <https://kenney.nl/assets> (Nature Kit, Castle Kit, Impact Sounds, RPG Audio, Interface Sounds, Game Icons) | CC0 | ✅ `kenney` (Impact Sounds verified) | props, UI icons, **SFX** |
| **OpenGameArt**: <https://opengameart.org> (filter CC0, e.g. "Orchestral and World Music Pack") | mixed: **CC0 only** | ✅ direct file URLs | **recorded SFX** (#108: wind, water, fire, ice, steel, bow), gap-filling audio and music; check the license on each page, some packs offer several |
| **Wikimedia Commons**: <https://commons.wikimedia.org> (audio: thunder, howling wind, gravel) | mixed: **public domain and CC0 only**, stated per file page | ✅ direct file URLs; send a descriptive User-Agent | recorded nature sounds (#108) |
| **game-icons.net**: <https://github.com/game-icons/icons> | **CC BY 3.0** (attribution) | ✅ `git` | ability icons (credit per author in `ASSETS.md` and on the title screen) |
| **Sonniss GDC bundles**: <https://sonniss.com/gameaudiogdc> | royalty-free; **no redistribution of raw files, no ML training** | ⚠️ multi-GB zips | top-quality SFX. **Never commit** (this repo is public). Local-only, gitignored enhancement layer at most. |
| Amazon Berkeley Objects | CC BY 4.0, realistic household items | ⚠️ | not a style fit; skip unless stylized |
| Quixel Megascans / Fab, Sketchfab, Mixamo, Unity Asset Store, BlenderKit, Freesound, Poly Pizza API, Pixabay | various | ❌ **human-only** (login or API key) | the owner may drop files into `.cache/assets-src/manual/` and note the license; agents must not try to log in |

Not recommended: the Bandai Namco motion dataset (CC BY-NC) and CMU mocap (unverified terms;
realistic motion clashes with the anime style).

## Pipeline notes

- **Runtime:** `src/assets/AssetLoader.ts` loads GLTF (meshopt, Draco, KTX2), textures, HDRIs, audio
  and JSON by id from `src/assets/AssetManifest.ts`, with group preloading for the boot progress
  bar, a cache, `SkeletonUtils` instancing and a warn-once fallback to procedural art. three r187
  resolves the Draco and Basis decoders via `import.meta.url`, so Vite ships hashed copies and they
  load only when a file needs them.
- **`optimize.ts`:** dedup → prune → weld → (simplify) → resample → strip static animation channels
  → (stylize) → WebP textures via sharp → quantize → meshopt (high). Example: KayKit `Mage.glb`
  **3,505 KB → 1,629 KB (−53.5%)** with all 76 clips; 6,256 static channels removed.
- **KTX2:** needs `toktx` (KTX-Software) on `PATH`. It isn't installed on the build host, so textures
  fall back to WebP. Install KTX-Software and pass `--ktx2` to switch.
- **`--stylize`** grades materials, vertex colours and textures toward the art bible (saturation
  cap, warm shift, lifted shadows) so mixed packs read as one world.
- **VRM heroes (#75):** `npm run assets:vrm` (`scripts/assets/build-vrm.ts`) turns VRoid's CC0 samples into the
  heroes, the Hollow and the villagers (reshaped and dressed: `scripts/assets/lib/`). gltf-transform drops the VRM extension, so it edits the GLB directly: one atlas per material class,
  merged primitives, hidden triangles and unused morph targets removed, WebP, meshopt. The VRoid set on OpenGameArt is listed
  as CC0, but **read the licence inside each file**: `AvatarSample_D_Darkness`, `Base_*` and `HairSample_*` say `CC0`;
  `AvatarSample_D/E/F/G`, `Sendagaya Shino` and `Sakurada Fumiriya` say `Other`, so we don't use them.
- **Heroes (#10):** `npm run assets:hero` (`scripts/assets/build-hero.ts`) merges the Quaternius
  Universal Base Character, hair and Modular Outfits (Peasant, Ranger) onto **one** UAL skeleton per
  hero (`hero/seraphine.glb`, `hero/elian.glb`), writes the UAL 1 + 2 clip library as a skeleton-only
  `hero/anims.glb` (rotations plus root/pelvis translation, int16 keys) and recolours the outfit
  atlases per class (`hero/tex-*.webp`). Gotchas it handles: Quaternius references `X_png.png` but
  ships `X.png`; `dedup` would merge the untextured outfit materials; `prune` drops UVs that no
  texture in the file uses (keep attributes); `animation.dispose()` leaves samplers and their keys
  alive (use `disposeAnimation`). The outfits *replace* body parts (their arms carry the hands), so
  `HeroRig` trims the base body to head, neck and collar at load. `npm run assets:hero -- anims` rebuilds
  only the clips (needs just the two UAL packs). The free packs have no strafe or backpedal, so
  `scripts/assets/directional.ts` derives them (#76): the forward loop, played backwards for the rear half and
  aligned on the left foot's mid-stance, with the stride turned along the travel, the hips half-way toward it,
  the chest and head turned back to the facing, and the legs re-solved. Retune through `DIRECTIONAL` in `build-hero.ts`.
- **Seraphine from her model sheets (#155):** `python3 assets-src/characters/seraphine.py <folder of sheets> .cache/seraphine-sheet.vrm`, then
  `npx tsx scripts/assets/pack-painted.ts .cache/seraphine-sheet.vrm seraphine`, then `npx tsx scripts/hero-portraits.ts seraphine`. Compare with the
  sheets: `scripts/sheet-look.ts`, `scripts/sheet-look.py`, `scripts/sheet-diff.py`. `build-vrm.ts` still makes her seaside clothes, on the older body.
