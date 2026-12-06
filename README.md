# AURELITH

**A Hymn for the Hollow Sun** — a single-player, browser-native fantasy RPG vertical slice.

The old sun is dead. The Halo Fields survive in the last wedge of its light. You are the last of the Dawnsworn — Seraphine or Elian. Kindle the three Halo Stones and walk beneath the Crownless Arch.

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
- A living valley: shader-driven wind gusts, cloud shadows crossing the meadow, layered tree canopy motion, drifting ground mist, sun shafts, a waterfall rainbow, pond ripples and wing-beating birds.
- Third-person movement with a full **Aether Flight** mode: inertia, banking, vertical lift, speed boost, canyon weaving and smooth landings. Press `F` (or Space again in mid-air) to take wing.
- **Click-to-strike** combat. Click a Hollow to mark it, then click again to attack. Basic attacks are fully manual and can be spammed as the cooldown allows.
- Four attuned spells — Starfall, Frost Nova, Solar Lance and Dawnmend — plus the **Aegis Ward**, a hexagonal defensive sphere that absorbs damage until it shatters. Space jumps and Shift dashes on the ground; both become flight controls in the air.
- A new outer **Sundered Spires** flight zone: pale sandstone pillars, mesas and arches around the valley rim, built to be woven through at speed. The sky deepens with altitude.
- Six mythic arts inspired by classic anime: Zoltraak, Hollow Purple, Rasengan, Cleave, Thunderclap and Tidal Breathing. Zoltraak has a charged sniper mode; Rasengan grows while held; Hollow Purple is a huge straight-line erasure; Cleave lets you draw a cut across the world; Thunderclap chains lightning, or hold it to call Honoikazuchi no Kami.
- **Anime Arts I**: five more signature arts, built on archetypes anime fans will recognise but named and designed for AURELITH:
  - **Moonfang Crescent**: an iaido draw. Tap for a 12 m crescent that flies 60 m; hold for a 40 m fang that flies 90 m and slices everything on its line (trees, cottages, spires) and leaves a trench.
  - **Hundredfold Step**: blink through up to six Hollow within 25 m, reappear and sheathe. Then every cut appears at once.
  - **Black Corona**: a perfect-timing critical. Strike again within 60 ms of a blow landing for a 2.5× eclipse hit; each one widens the window. The stance doubles the window for 6 s.
  - **Solar Cannon**: hold 0.8–2.5 s, then pour a 3 s beam that slowly follows the cursor and melts a trench.
  - **Dawnbringer Sphere**: hold up to 4 s while the valley's light drains into your hands, then hurl a sphere that leaves a crater at least 10 m across.
- **Anime Arts II**: three control arts and the first two **Ultimates**:
  - **Chains of Dawn**: golden chains burst from sigils under up to five Hollow (or loose rubble) and root them for 3 s. Cast again to yank everything chained into one crash.
  - **Mirror Legion**: three translucent clones stand beside you for 8 s and echo every blow you land at 35 %, then fall away as petals.
  - **Twin Gravity**: tap to **Repel** (Hollow, debris and every loose physics body thrown outward); hold to open a **Collapse** singularity that drags rocks, rubble and Hollow into a sphere, then release to hurl it.
  - **Resonance**: a thin arc around your portrait fills as you deal damage, perfect-dodge, parry and land Black Coronas. At full, press `X` for your equipped Ultimate: a cut-in stops time, then:
  - **Sanctum of the Hollow Sun**: a 30 m domain for 12 s. The world turns gold and ink under an eclipsed sun, every art finds its mark, cooldowns run at double speed, and the Hollow inside are slowed and cannot leave.
  - **Heaven's Requiem**: sixty blades of light rain from portals over 25 m, stick in the ground and in whatever stands there, then detonate in a rippling wave.
  - In its final phase the **Hollow Warden** answers with an eclipse beam. Meet it head-on with the Solar Cannon and strike to push the clash; win and the Warden breaks.
- **Arts loadout**: keys `5`–`0` are six art slots. Choose what sits in them on the Constellation's **Loadout** tab (`K`), or with the Training Grounds picker. The default loadout keeps the original keys.
- Tidal Breathing is a 22-second stance with its own eleven-form bar. Every Water Breathing form is selectable while the stance lasts; the world moves 10% faster beneath the tide.
- Three paths for the last Dawnsworn: the ranged **Dawnsworn** mage, the cleaving **Sunblade** warrior and the mobile **Veilrunner** ranger. Each has its own outfit, silhouette, stats, passive identity, basic attack and free starting skills; every constellation node remains unlockable by every path.
- Choose **Seraphine** or **Elian**; both can walk any of the three paths, with their own modelled face, body, class outfits, portraits and class-select art.
- **Training Grounds** (title screen, or `?play=1&training=1`): a walled 90 × 90 m proving bowl with a 1 m / 5 m floor grid, seven practice dummies (Straw Sentinel, Runner, Striker, Bulwark, Colossus, Swarm, Flyer), rules (no cooldowns, infinite focus, god mode, show hitboxes, freeze dummies), 0.1×–1× slow motion, a 5-second DPS meter with per-art totals and a combat log, an arts palette for every spell and Water Form, and a ring of destructible trees, cottages, walls, pillars and a 25 m sandstone slab that **Reset world** restores. It never touches your save.
- Tick **Unlock everything** on the path screen for a sandbox run: level 15, every skill and mythic art, four legendary relics, replayable Halo Stones and the Crownless Arch open from the start.
- A lightweight destruction layer: heavy spells carve real walkable terrain craters; trees, boulders, pillars and ruined cottages break into pooled physics debris with dust, scorch marks and staged collapses. A new journey restores the world.
- Three shrine sieges ending in a boss encounter with the Hollow Warden.
- Real terrain cuts from Cleave and Hollow Purple: continuous trenches in the drawn slash pattern, not a chain of pasted decals.
- Auto-equipping relics, four gear slots, rarity tiers and a constellation skill tree.
- A hand-crafted UI with hero- and class-rendered portraits, target readout, minimap, quest tracker, codex-style journal, damage numbers, banners and save/load.
- Anticipation-driven casting with sigil flourishes, anime-style impact frames, negative flashes, speed-line bursts, hitstop and combat camera framing.
- Adaptive resolution and vegetation density keep the valley fluid on weaker GPUs; instanced foliage and merged scenery keep draw calls bounded.
- A fully generative ambient score and spell soundscape (Web Audio), no media downloads.
- Painterly art direction; Seraphine's and Elian's class portraits and the class-select key art are rendered directly from the in-game models.
- Procedural art remains the base, enriched with curated **CC0 / public-domain / MIT** models, textures and audio. CC-BY is allowed for UI icons with attribution; every external file is listed in [`ASSETS.md`](ASSETS.md).

## Controls

| Input | Action |
| --- | --- |
| Art key, then left click | **Casting (default):** the key shows the art's preview, which drapes over the ground and rock and lies level at your altitude in flight; left click casts there. For hold arts, hold left click to charge and release to fire. Self arts (Ward, Mend, Nova, Breath) fire on the key. Press the key again, right-click or Esc to put it away. Settings → Controls → Cast mode also offers *Release key to cast* and *Quick cast*. |
| `WASD` / click ground | Run (eases in and out; reversing at a sprint skids into a pivot) |
| Hold `Ctrl` | Walk |
| Hold `Shift` | Sprint (after the tap-dash) |
| Click a Hollow | Mark it and strike: repeated strikes chain the class combo (Sunblade slash → slash → spin → slam; Dawnsworn bolt → bolt → fan → starburst; Veilrunner shot → shot → double → piercing arrow). Clicks during a swing are buffered for 0.25 s |
| Hold the click on the 4th hit | Charged finisher (bigger, stronger) |
| `Space` + attack mid-combo | Launcher: knock the target airborne; keep striking for a 3-hit air combo, the 4th slams it into a crater |
| Attack while flying | Dive strike onto the target |
| `V` / `Tab` / middle mouse | Lock on (`V`/`Tab` again or the wheel cycles; middle mouse unlocks). The camera frames both of you; arts and projectiles aim at the target |
| `Alt` / double-tap a direction | Dodge with i-frames (Mage blinks, Sunblade rolls, Veilrunner backflips). Dodge just before a blow lands for a **perfect dodge**: the world slows to 0.3× for 1.2 s and your next blow crits |
| `R` | Parry (0.18 s window): staggers the attacker, refunds focus |
| Click scenery | Break trees, boulders, pillars and cottages |
| Left-drag after `9` | Draw the path of a Cleave |
| `1` | Starfall |
| `2` | Frost Nova |
| `3` | Solar Lance (unlock in Constellation) |
| `4` | Dawnmend (unlock in Constellation) |
| `5`–`0` | The six art slots (`K` → Loadout chooses what they hold). Default: |
| `5` | Zoltraak (tap; hold for long-range sniper) |
| `6` | Hollow Purple (mythic art) |
| `7` | Rasengan (hold to grow; release to hurl) |
| `8` | Tidal Breathing (enter/exit the stance) |
| `1`–`7`, `9`, `0`, `-`, `=` (in Tidal) | The eleven Water Forms |
| `9` | Cleave (then drag a cut across the world) |
| `0` | Thunderclap (tap to chain; hold for Honoikazuchi no Kami) |
| (slot) | Moonfang Crescent (hold to grow), Hundredfold Step, Black Corona, Solar Cannon (hold, then steer), Dawnbringer Sphere (hold), Chains of Dawn (again to yank), Mirror Legion, Twin Gravity (tap Repel, hold Collapse) |
| `X` | Ultimate at full Resonance (choose it on the Loadout tab); strike during a beam clash to push |
| `F` / double-tap Space | Take flight / request a landing |
| `WASD` in flight | Camera-relative aerial steering |
| `Space` / `C` in flight | Rise / dive |
| `Shift` in flight | Hold to boost |
| `Q` | Aegis Ward |
| `Shift` (tap) | Dash: a low lunge with afterimages (0.5 s cooldown) |
| `Space` | Jump (hold for full height, tap for a hop; buffered just before landing) |
| `E` | Awaken a Halo Stone / enter the arch |
| `I` | Reliquary (press again to close) |
| `K` | Constellation (press again to close) |
| `Esc` | Journal / close |
| `M` | Mute (also on the title screen) |
| `T` | Training panel (Training Grounds and sandbox runs) |
| `F10` / cog icon | Settings: graphics presets, audio buses, key rebinding, HUD, accessibility |
| `Enter` / `Space` on title | Begin / continue |
| Right-drag / wheel | Orbit / zoom camera |

Every key above can be rebound in **Settings → Controls** (`F10`, the cog on the HUD, the title screen or the journal). Settings also cover graphics presets (chosen on first launch from a short benchmark), per-bus volumes, camera feel, HUD scale and opacity, damage-number style, a combat log, screen-shake and impact-frame strength, **Reduce flashing** and high-contrast telegraphs. They apply live, persist in `aurelith.settings.v1`, and can be reverted.

Progress is saved locally in `localStorage`. Training Grounds settings live under `aurelith.training`; a training run never reads or writes the journey save.

### Training Grounds

The Training Grounds are where combat changes get checked. Every dummy goes through the same hit queries, damage rolls, impact feedback and event bus as the Hollow.

| Dummy | Behaviour | Tests |
| --- | --- | --- |
| Straw Sentinel | Stationary; refills after 4 s without damage | Raw damage, hit reactions |
| Runner | Circles at 4 m/s | Leading projectiles, tracking |
| Striker | Telegraphs a slow strike every 3 s; staggering it interrupts | Dodge, parry, interrupts |
| Bulwark | 80% armour until its poise breaks (GUARD BREAK), then 4 s of full damage | Stagger and poise |
| Colossus | 6 m tall, very high poise | Big arts, camera framing |
| Swarm | Twelve small, killable dummies | AoE, chains, merged numbers |
| Flyer | Hovers 8 m up and bobs | Launches, air combos |

## Tech

- Three.js (WebGL2), TypeScript, Vite.
- Custom terrain, sky, water, foliage, characters, spell VFX and Web Audio score.
- GPU wind/cloud shading, instanced meadow layers, merged ruins and a quality-scaled vegetation budget.
- Procedural class variants share one hero rig while swapping armour, weapons, accessories and animation stances, with licensed CC0 assets integrated where they raise quality.
- No game engine. External assets are optional and always have procedural fallbacks.

Built as a playable proof of atmosphere over machinery: the whole valley is made of code.

## Credits

- Engine and post-processing: [Three.js](https://threejs.org) (MIT).
- Typefaces: Cinzel, Cormorant Garamond and Manrope, packaged through Fontsource under the SIL Open Font License.
- Most models, textures, animations, spell effects, interface art and music are original and generated in-project; the portrait art is rendered from the game's own models. Third-party assets are CC0/public-domain/MIT (or CC-BY icons with credit) and are itemised with sources and authors in [`ASSETS.md`](ASSETS.md).
