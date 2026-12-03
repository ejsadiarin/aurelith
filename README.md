# AURELITH

**A Hymn for the Hollow Sun** — a single-player, browser-native fantasy RPG vertical slice.

The old sun is dead. The Halo Fields survive in the last wedge of its light. You are Seraphine, last of the Dawnsworn. Kindle the three Halo Stones and walk beneath the Crownless Arch.

## Play

```bash
npm install
npm run dev
```

Open the printed local URL. The game is designed for desktop with headphones, but the interface adapts to smaller screens.

```bash
npm run build      # typecheck + production build
npm run preview    # serve the production build
```

## The slice

- A hand-built, procedurally modelled 3D valley: meadow, ruins, waterfall, floating islands, shrine stones and the Crownless Arch.
- Third-person movement and **click-to-mark** combat. Once a Hollow is marked, Starbolt casts automatically while you move, dodge and weave spells.
- Four attuned spells plus Aetherstep: Starfall, Frost Nova, Solar Lance and Dawnmend.
- Three shrine sieges ending in a boss encounter with the Hollow Warden.
- Auto-equipping relics, four gear slots, rarity tiers and a constellation skill tree.
- A minimal, hand-written UI with a custom minimap, quest tracker, codex-style journal, damage numbers, banners and save/load.
- A fully generative ambient score and spell soundscape (Web Audio), no media downloads.
- All art is procedural — no external models, textures or audio files.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / click ground | Walk |
| Click a Hollow | Mark it; Starbolt fires automatically |
| `1` | Starfall |
| `2` | Frost Nova |
| `3` | Solar Lance (unlock in Constellation) |
| `4` | Dawnmend (unlock in Constellation) |
| `Space` | Aetherstep |
| `E` | Awaken a Halo Stone / enter the arch |
| `I` | Reliquary |
| `K` | Constellation |
| `Esc` | Journal / close |
| `M` | Mute |
| Right-drag / wheel | Orbit / zoom camera |

Progress is saved locally in `localStorage`.

## Tech

- Three.js (WebGL2), TypeScript, Vite.
- Custom terrain, sky, water, foliage, characters, spell VFX and Web Audio score.
- No game engine, no external model/animation/texture assets.

Built as a playable proof of atmosphere over machinery: the whole valley is made of code.

## Credits

- Engine and post-processing: [Three.js](https://threejs.org) (MIT).
- Typefaces: Cinzel, Cormorant Garamond and Manrope, packaged through Fontsource under the SIL Open Font License.
- All models, textures, animations, spell effects, interface art and music are original and generated at runtime by this project. No third-party game assets are used.
