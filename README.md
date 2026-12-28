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
- **Attack on a key, or a double click.** `V` swings the way you face; double-click a Hollow to lock on, close in and keep attacking. Basic attacks are fully manual and can be spammed as the cooldown allows.
- Four attuned spells — Starfall, Frost Nova, Solar Lance and Dawnmend — plus the **Aegis Ward**, a hexagonal defensive sphere that absorbs damage until it shatters. Space jumps and Shift evades on the ground; both become flight controls in the air.
- A new outer **Sundered Spires** flight zone: pale sandstone pillars, mesas and arches around the valley rim, built to be woven through at speed. The sky deepens with altitude.
- Six mythic arts inspired by classic anime: Zoltraak, Hollow Purple, Rasengan, Cleave, Thunderclap and Tidal Breathing. Zoltraak has a charged sniper mode; Rasengan grows while held; Hollow Purple is a huge straight-line erasure; Cleave lets you draw a cut across the world; Thunderclap chains lightning, or hold it to call Honoikazuchi no Kami.
- **Anime Arts I**: five more signature arts, built on archetypes anime fans will recognise but named and designed for AURELITH:
  - **Moonfang Crescent**: an iaido draw. Tap for a 12 m crescent that flies 60 m; hold for a 40 m fang that flies 90 m and slices everything on its line (trees, cottages, spires) and leaves a trench.
  - **Hundredfold Step**: blink through up to six Hollow within 25 m, reappear and sheathe. Then every cut appears at once.
  - **Black Corona**: a perfect-timing critical. Strike again within 60 ms of a blow landing for a 2.5× eclipse hit; each one widens the window. The stance doubles the window for 6 s.
  - **Solar Cannon**: hold 0.8–2.5 s, then pour a 3 s beam that slowly follows the cursor and melts a trench.
  - **Dawnbringer Sphere**: hold up to 4 s while the valley's light drains into your hands, then hurl a sphere that leaves a crater at least 10 m across.
- Blade skills: the **katana** has Flashcut, Stillwater, Falling Petal and Reed Storm; the **longsword** Shield Rush, Oath's Answer, Sunder and Rallying Light.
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
| `WASD` / click ground | Run (eases in and out; reversing skids into a pivot) |
| Left click, weapon away | With nobody marked and no fight on, it does what the prompt says, like `G`: talk, pet, use. While talking it goes on to the next line; a step or `Esc` ends the talk |
| Hold `Ctrl` | Walk |
| Hold `Shift` | Sprint (after the evade) |
| Click / double-click a Hollow | One click marks it (name and health). A double click locks on, runs into reach and keeps attacking: one plain swing per blow. Every swing of a weapon hits the same; blades swing faster than ranged weapons, the greataxe slow and hard |
| Attack while flying | Dive strike onto the target |
| `V` | No lock: one attack the way you face (the mouse plays no part); hold to see your reach. Locked: attack it, running into reach first; hold to keep attacking. Presses during a swing are buffered for 0.25 s |
| Middle mouse | Lock on; on another Hollow it moves the lock, on the locked one or the ground it lets go. The camera frames both of you; arts and projectiles aim at the target |
| `Shift` (or `Alt`) | Evade: 3.4 m with i-frames (magic flickers; blades take turns at a smoke dash, a roll and a vault; the bow rolls). Evade just before a blow lands for a **perfect dodge**: the world slows to 0.3× for 1.2 s and your next blow crits |
| Guard skills | Parry (blades), Rune Mirror (staff, wand, bare hands) and Tower Guard (longsword and shield) sit on your skill keys like any other skill; see the Constellation → Loadout |
| Right drag | Turn the camera (never attacks or guards) |
| Click scenery | Break trees, boulders, pillars and cottages |
| `Q` `E` `R` `F` `Z` `X` `C` | **The 7 skill slots** (`K` → Loadout, or the Training panel, chooses what each holds from the skill pool). Default: Starfall · Zoltraak (click; hold for the 82 m sniper) · Hollow Purple · Rasengan (hold to grow) · Cleave · Thunderclap (click to chain; hold for Honoikazuchi no Kami) · Frost Nova |
| `1` `2` `3` | **The 3 buff slots** (buff pool: Aegis Ward, Dawnmend, Tidal Breathing, Black Corona). Default: Aegis Ward · Dawnmend · Tidal Breathing (enter/exit the stance) |
| Skill pool | Starfall, Frost Nova, Solar Lance, Zoltraak, Hollow Purple, Rasengan, Cleave, Thunderclap, Moonfang Crescent (hold to grow), Hundredfold Step, Solar Cannon (hold, then steer), Dawnbringer Sphere (hold), Chains of Dawn (again to yank), Mirror Legion, Twin Gravity (tap Repel, hold Collapse) |
| Left-drag after the Cleave key | Draw a Cleave: the cut follows the stroke exactly, in the plane through the camera and the line you drew. The first thing under the stroke (rock, tree, hut, Hollow) falls apart along it; whatever stands behind is spared. No wave, just the cut |
| `Q` `E` `R` `F` `Z` `X` `C`, `5`–`8` (in Tidal) | The eleven Water Forms |
| `T` | Ultimate at full Resonance (choose it on the Loadout tab); strike during a beam clash to push |
| `H` / double jump | Take flight / request a landing |
| `WASD` in flight | Camera-relative aerial steering |
| `Space` / `Ctrl` (or `N`) in flight | Rise / dive |
| `Shift` in flight | Hold to boost |
| `Shift` (tap) | Dash: a low lunge with afterimages (0.5 s cooldown) |
| `Space` | Jump (hold for full height, tap for a hop; buffered just before landing) |
| `G` | Awaken a Halo Stone / enter the arch / interact / take loot from the ground |
| `B` | Backpack: 30-slot bag, equip (click/drag/right-click), drink, discard, sort (press again or Esc to close) |
| `I` | Reliquary (the same sheet as the backpack) |
| `K` | Constellation (press again to close) |
| `Esc` | Journal / close |
| `M` | Mute (also on the title screen) |
| `Y` | Training panel (Training Grounds and sandbox runs) |
| `F3` | Stats window: fps, frame times, resolution, graphics card |
| `F10` / cog icon | Settings: graphics presets, audio buses, key rebinding, HUD, accessibility |
| `Enter` / `Space` on title | Begin / continue |
| Right-drag / wheel | Look around, from overhead to up at the sky, where the camera comes down close beside the legs / zoom, from 16 m to the hero's face (locked on too). Close up, an attack, cast or lock eases back and returns |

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
| Flyer | Hovers 8 m up and bobs | Aiming upward |

## Releasing

`scripts/deploy-release.sh` releases the game to the homelab server. It is the only official way, for people and coding agents alike.

```sh
scripts/deploy-release.sh             # shows what is live and what would go live, asks, checks, pushes, deploys
scripts/deploy-release.sh --dry-run   # only shows it
scripts/deploy-release.sh status      # this computer, GitHub and the live game, side by side
scripts/deploy-release.sh rollback    # brings back the version that was live before
```

1. Merge what you want to release into `main` in the main checkout. The full check run (`npm run gates -- --all`) comes before that merge.
2. Run the script. It stops, and says why, if something is uncommitted, if GitHub has newer work or if the server can't be reached.
3. It runs the build, the unit tests and the smoke test (about two minutes), pushes `main` and has the server build that commit. It says "released" only when the page itself answers with the new version.

You need an SSH key for the server and push rights on GitHub; it never asks for a password. Run it as often as you like: finished steps are skipped, nothing is forced, and a build that fails leaves the running game alone. More in [`docs/DEPLOY.md`](docs/DEPLOY.md).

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
