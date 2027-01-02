# AURELITH — Art & Integration Bible

The directions below are dated. Where two disagree, **the newest wins**.

## The fantasy
A sun-drenched sacred valley surviving beneath the ruin of a celestial city. Golden hour, forever.
The visual language is painterly, low-poly fantasy with soft atmospheric depth: deep viridian grass,
warm gold light, turquoise water, lavender-blue shadows, weathered ivory stone, ember-orange magic.
Reference feeling: a lush open meadow from a modern stylised RPG, ancient monolithic ruins from a
painterly exploration game, a heroine with flowing pale hair and a wine-red half-cape.

Working title: **AURELITH** — subtitle *A Hymn for the Hollow Sun*.
Region: **The Halo Fields**.
Player: **Seraphine, the Dawnsworn** — last light of a broken order.
Objective: rekindle three Halo Stones, then face the **Hollow Warden** beneath the Crownless Arch.

## Palette
- sky zenith `#4f93c4`; horizon `#ffd9a0`; sun cream `#fff3c9`
- grass light `#8fbe5a`; mid `#5f9e48`; deep `#2f6d48`; shadow teal `#214d58`
- water `#67d3cf` → `#1b7e9a`; foam `#fff2d2`
- stone `#8b897f`; stone shadow `#4b5967`; moss `#557d4a`
- heroine cape `#6d2f4a`; cloth `#2d2437`; skin `#f1c9b0`; hair `#f2dfb4`; gold `#e7b65f`
- magic `#ffd889` (solar), `#8ef3e2` (aether), `#ff8f6a` (ember)

## Direction 3: a world to be in (owner, 2026-12-24)
The world itself becomes anime: Genshin-like scenery that matches the characters. This overrides the "World" line and the golden hour of
Direction 2 below; skills and characters keep their rules. The places, their palettes, how it is built and how to extend it:
[WORLD_ART.md](WORLD_ART.md). The test for every picture of the world: **do I want to be there?**

## Direction 2: a tangible world, anime heroes (owner, 2026-12-22)
The owner finds the skills and the ground too cartoonish and wants the best art we can make. This section
overrides anything older in this file that disagrees.

**In one line:** anime characters who throw *real matter* around a sunlit, tangible world.

- **Characters:** VRM anime models, cel-shaded, clean outlines (#75). The only cel-shaded things on screen, so they
  always read first.
- **World:** stylised but tangible. Rich ground and rock materials, soft contact shadow, wet and scorched surfaces,
  silhouettes with real erosion. Not flat-shaded facets, not photo-real. Golden hour stays.
- **Skills are matter, not light.** Every art is made of something: flame, smoke, water, ice, stone, wind-blown dust,
  lightning, void. It has volume, it is lit by the sun, it casts light, it leaves something behind.

### Rules for every skill
1. **Body before glow.** The shape must read with bloom switched off. Pure white covers at most a fifth of an effect,
   for at most 0.1 s. Glow marks the hottest core only.
2. **Colour has depth.** Fire goes white-gold → orange → deep red → dark smoke. Water goes foam → teal → deep blue.
   Nothing is one tint on additive.
3. **Three scales at once:** one big silhouette, medium shapes breaking off it, small debris and sparks.
4. **It moves like its material.** Fire curls and rises, water has weight and falls, stone is heavy and lands, ice snaps
   into place in 2–3 frames. Fast start, long settle.
5. **It touches the ground.** Dust, spray, scorch, frost, cracks, thrown rock, chosen by element and ground.
6. **It leaves a trace** that fades over seconds: embers, puddles, frost, smoke, rubble (#77 makes them matter).
7. **Retire** as default ingredients: flat concentric rings, rune discs, hemispherical domes, straight glow bars. Allowed
   only where the art is about that shape.

### Magic guards may glow (owner, 2026-12-23, #104)
The one exception to "matter, not light": a defence made of magic is **made of light**, and it should look it. It covers Rune Mirror, the
hexagon barriers, Tower Guard's aura and sign, and the flash of a Parry. Attacks keep the rules above.
- **White hexagons** for barriers: thin bright outlines, little fill, the caster always visible through them. They light cell by cell, burn white
  where they are struck while the flare runs through the neighbours, and end as drifting outlines and motes. Never chips, dust, wood or stone,
  in look or in sound (glass and bells).
- **Our own sign**, the Hollow Sun: a ring left open at the top like the Crownless Arch, nine rays, the three Halo Stones about an empty middle.
  No cross and no real order's emblem.
- **Colour says what it is:** white-blue is a barrier, gold a blade's or shield's guard, and an element tints its own. Saturated colour first,
  white only at the hottest line, so it still reads in full sun.
- What touches the ground (feet, the thing struck) is still matter: dust, water, ice.

### Materials
| Element | Body | Trace |
| --- | --- | --- |
| Solar | simulated flame and smoke, ember sparks | scorched, glowing ground that cools; smoke |
| Tide | refracting water with foam, spray, droplets | puddles that reflect the sky |
| Frost | faceted translucent crystals with a bright core, cold mist | rime on the ground, shards |
| Storm | branching thin arcs, hard light on surroundings | vitrified scars, sparks |
| Gale | dust, leaves and torn grass drawn along by streamlines | flattened grass, swept ground |
| Void | light-bending black core with a thin violet rim | clean carved cuts, floating fragments |
| Stone | real rock with fresh broken faces, dust | the wall itself, rubble |

| Model | Triangles | Colour |
| --- | --- | --- |
| Small prop | ≤ 500 | vertex colours |
| Large prop | ≤ 3,000 | vertex colours |
| Building | ≤ 12,000, one closed part per structural piece | vertex colours |
| Enemy | ≤ 8,000 | ≤ 1024 texture |
| Hero (VRM) | ≤ 30,000, ≤ 6 materials (first target, #75) | ≤ 2048 textures |
| Effect mesh (ice, stone) | ≤ 1,500 per cast, instanced | shared tiling textures |

## Camera
Third-person, 8–11 m behind and 5 m above, 55° FOV, character lower-centre. Soft follow.
Composition should give enormous sky and landmarks with strong silhouettes.

## UI type
Cinzel (display, tracked caps), Cormorant Garamond (poetic copy), Manrope (numbers / labels).
Dark smoked-teal glass, thin gold rules, corner flourishes. Never generic flat panels.

## Playable geometry
World is ~200 × 200 m. A mostly-walkable meadow with gentle hills, a central clearing near origin.
The player starts near `(0, 12)`. Three Halo Stones (shrine anchors), each with a stone plinth:
- Verdant `(-26, 12)` — among blossom trees
- Tide `(34, -6)` — beside a turquoise pool and waterfall
- Sun `(-16, -42)` — on a ridge path of broken columns
Final arena at the **Crownless Arch** `(1, -67)` — giant broken stone arch against the sky.
East cliff/waterfall around `(57, -12)`. Great golden tree at `(-52, 28)`.
Landmarks must be visible from the start as painterly silhouettes.

## World module contract (subagent A)
Create only files under `src/world/`. Export:

```ts
export type ShrineId = 'verdant' | 'tide' | 'sun';

export interface WorldLocations {
  start: THREE.Vector3;
  shrines: Record<ShrineId, THREE.Vector3>;
  crown: THREE.Vector3;
  tree: THREE.Vector3;
  waterfall: THREE.Vector3;
}

export class World {
  readonly group: THREE.Group;
  readonly locations: WorldLocations;
  readonly terrain: THREE.Mesh;
  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer);
  heightAt(x: number, z: number): number;
  raycastGround(raycaster: THREE.Raycaster): THREE.Vector3 | null;
  update(dt: number, elapsed: number, focus: THREE.Vector3): void;
  awakenShrine(id: ShrineId, lit: boolean): void;
  awakenCrown(lit: boolean): void;
}
```

Requirements:
- Three.js 0.187 only. Strict TypeScript.
- Procedural visuals remain the base: vertex colours + flat shading + CanvasTexture. Curated **CC0 /
  public-domain / MIT / CC-BY** models and textures are welcome when they match this bible (CC-BY with
  its author credited; no NC, ND or SA licences). Every external file is recorded in `ASSETS.md`, and procedural
  fallbacks must keep the game playable if assets are missing.
- Terrain plane ~220 × 220, 160+ segments. Painterly colour patches; invisible boundary mountains.
- Sky dome shader with gradient + sun glow; layered cloud banks; birds; distant floating isles.
- Giant broken arch, monoliths, broken stone ring, ruins and columns with moss, carved golden runes.
- Turquoise pond, stream, waterfall shader, foam and drifting mist. Animated water.
- Instanced grass tufts (5k+), wildflowers, golden trees with swaying canopy, blossom petals.
- Warm directional sun + soft hemisphere + fog. Shadow follow focus.
- 8–12k triangles for props is fine; draw calls low via InstancedMesh/merged geometry. Target 60 fps.
- Update wind, water, waterfalls, clouds, motes, banners, shrine glows from elapsed.
- `awakenShrine` should visibly ignite a floating crystal/beam/runes.
- The invisible walls/game bounds handled by game; terrain can extend.
- Must be GLSL-compatible in WebGL2.
- Use `THREE.ACESFilmicToneMapping` set by Game, so do not set renderer tone mapping in World.
- Ensure no use of `document` before constructor and no top-level DOM side effects.
- Keep no collision handling required.

## Mage contract (subagent B)
Create only `src/visuals/Mage.ts` and `src/visuals/EnemyModels.ts`.

```ts
export interface MageMotion {
  speed: number;          // metres / second
  casting: null | 'bolt' | 'nova' | 'beam' | 'heal';
  hurt: boolean;
}
export class Mage {
  readonly root: THREE.Group;      // origin at feet, +Z forward
  readonly handAnchor: THREE.Object3D;
  readonly staffOrb: THREE.Mesh;
  constructor(scene: THREE.Scene);
  update(dt: number, elapsed: number, motion: MageMotion): void;
  cast(kind: 'bolt' | 'nova' | 'beam' | 'heal'): void;
  hurt(): void;
  setFacing(yaw: number, immediate?: boolean): void;
  setTransparent(alpha: number): void;
}

export type EnemyKind = 'wisp' | 'golem' | 'warden';
export interface EnemyMotion { moving: boolean; speed: number; }
export class EnemyModel {
  readonly root: THREE.Group;
  readonly height: number;
  constructor(scene: THREE.Scene, kind: EnemyKind);
  update(dt: number, elapsed: number, motion: EnemyMotion): void;
  flash(): void;
  playDeath(): void;
  dispose(): void;   // must dispose geometries/materials/remove from scene
}
```

Requirements:
- Heroine must be exceptionally readable from behind and feel hand-crafted, not a capsule mannequin.
- Ivory-blonde layered hair, plum/graphite bodice, asymmetric wine half-cape, pale skin, gold jewellery,
  ornate staff with luminous aether crystal. Detailed silhouette.
- Procedural skeleton crossed with easing. Breathing idle, weight shift, walk/run with arm swing and
   cloth/hair secondary motion. Cast poses for each kind. No T-pose, no foot sliding when stationary.
- Cape and hair should move smoothly; use verlet-ish or lagged bones, stable at 30–144 fps.
- Character ~1.75 m, staff ~2.2 m. Soft toon shading and subtle rim. MeshToonMaterial preferred.
- Prefer custom geometry and the procedural rig. A licensed CC0 skinned model may replace it only if
  it preserves this silhouette and the class outfits; hair, cape, face and gold accents stay authored
  in-project.
- Enemies: wisp (hovering teal lantern spirit with ribbons), golem (mossy stone guardian with molten
  gold core, 2.4m), warden (6m crowned tree/stone boss with antler silhouette, ember core, hanging
  banners of leaf-cloth). Distinct animations (bob, heavy walk, breathing/taunt). Models cast shadows.
- EnemyModel must not own AI. It only animates in place.
- Polygon budget combined under ~35k. Dispose cleanly.

## VFX contract (subagent C)
Create only `src/visuals/Vfx.ts` and `src/audio/Audio.ts` (separate files; one agent scope may include both).

```ts
export class SpellVfx {
  constructor(scene: THREE.Scene);
  update(dt: number, elapsed: number): void;
  bolt(from: THREE.Vector3, to: THREE.Vector3, color?: number): void;
  impact(at: THREE.Vector3, color?: number, scale?: number): void;
  nova(at: THREE.Vector3, color?: number, radius?: number): void;
  beam(from: THREE.Vector3, to: THREE.Vector3, color?: number): void;
  meteor(at: THREE.Vector3, radius: number, color?: number): void;
  heal(at: THREE.Vector3): void;
  enemyDeath(at: THREE.Vector3, color?: number): void;
  levelUp(at: THREE.Vector3): void;
  waystone(at: THREE.Vector3): void;
  crownAwaken(at: THREE.Vector3): void;
  dispose(): void;
}
```

- Additive, painterly particles: streaked star-bolts, gold sparks, teal crystal shards, expanding rune
  rings, soft smoke, trailing ribbons. Strong bloom-friendly highlights. No textures.
- Pool particles/reuse to preserve fps. Kill and dispose after lifetime.

```ts
export type Mood = 'explore' | 'combat' | 'boss' | 'victory';
export class AudioDirector {
  init(): void;                       // called from user gesture; idempotent
  setMuted(muted: boolean): void;
  readonly muted: boolean;
  setMood(mood: Mood): void;
  cast(kind: 'bolt' | 'nova' | 'beam' | 'heal'): void;
  impact(heavy?: boolean): void;
  hurt(): void;
  pickup(rarity?: number): void;
  levelUp(): void;
  waystone(): void;
  enemyDeath(): void;
  bossAwaken(): void;
  victory(): void;
  ui(): void;
}
```
- Generative ambient score: warm evolving pads, airy wind, distant choir-like overtones, sparse chimes.
  Combat adds a low pulse. Must fade smoothly, loop forever, no clipping. SFX synthesized.
- Respect browser autoplay; gracefully do nothing before init. Add a master gain around conversational
  background-music level. Keep the generative score; layer in licensed **CC0** samples for impacts,
  whooshes and ambience, exactly as recorded in `ASSETS.md`. Never ship login-walled audio.

## Game/UI (lead agent)
Owns `src/main.ts`, `src/core/`, `src/game/`, `src/ui/`, `src/style.css`, `index.html`.
Must integrate the contracts above. Save progress to localStorage. Mouse + keyboard. Click-to-move,
click-to-cast, hotbar abilities, inventory/equipment, constellation skill tree, minimap, encounters,
three waystones, boss, victory, pause/help, mute. Built with Vite + TypeScript.
