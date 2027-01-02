/**
 * Runtime asset registry (#4). Every external file the game can load, with
 * the group it preloads in. Paths are relative to Vite's base URL; files live
 * under `public/assets/` and are listed (source, author, license) in
 * ASSETS.md. Anything missing falls back to the procedural builders.
 */
export type AssetKind = 'gltf' | 'texture' | 'ktx2' | 'hdr' | 'audio' | 'json' | 'vrm';

/** `boot` blocks the title screen; `lazy` loads on first use. */
export type AssetGroup = 'boot' | 'world' | 'combat' | 'training' | 'lazy';

export interface AssetEntry {
  id: string;
  url: string;
  kind: AssetKind;
  group: AssetGroup;
  /** Approximate size, for progress weighting. */
  bytes?: number;
}

export const ASSETS: readonly AssetEntry[] = [
  // #18 terrain splat layers: six CC0 ambientCG 1K sets packed into strips by
  // scripts/assets/build-terrain.ts; decoded by world/terrain/TerrainLayers.ts.
  { id: 'terrain-layers', url: 'assets/terrain/terrain-layers.json', kind: 'json', group: 'lazy', bytes: 1_000 },
  { id: 'terrain-albedo', url: 'assets/terrain/terrain-albedo.webp', kind: 'texture', group: 'lazy', bytes: 1_283_000 },
  { id: 'terrain-normal', url: 'assets/terrain/terrain-normal.webp', kind: 'texture', group: 'lazy', bytes: 524_000 },
  // #10 skinned heroes: Quaternius Universal Base Characters + Modular
  // Outfits + hair on one UAL skeleton each, and the UAL 1 + 2 clip library
  // (all CC0). Built by scripts/assets/build-hero.ts.
  { id: 'hero-seraphine', url: 'assets/models/hero/seraphine.glb', kind: 'gltf', group: 'boot', bytes: 492_000 },
  { id: 'hero-elian', url: 'assets/models/hero/elian.glb', kind: 'gltf', group: 'boot', bytes: 458_000 },
  { id: 'hero-anims', url: 'assets/models/hero/anims.glb', kind: 'gltf', group: 'boot', bytes: 1_338_000 },
  { id: 'hero-tex-dawnsworn', url: 'assets/models/hero/tex-peasant-dawnsworn.webp', kind: 'texture', group: 'boot', bytes: 47_000 },
  { id: 'hero-tex-sunblade', url: 'assets/models/hero/tex-peasant-sunblade.webp', kind: 'texture', group: 'boot', bytes: 51_000 },
  { id: 'hero-tex-veilrunner', url: 'assets/models/hero/tex-ranger-veilrunner.webp', kind: 'texture', group: 'boot', bytes: 66_000 },
  // #152 the weapons in their hands: assets-src/blender/weapons, scripts/assets/build-weapons.ts.
  { id: 'weapon-katana', url: 'assets/models/weapons/katana.glb', kind: 'gltf', group: 'boot', bytes: 50_000 },
  { id: 'weapon-longsword', url: 'assets/models/weapons/longsword.glb', kind: 'gltf', group: 'boot', bytes: 47_000 },
  { id: 'weapon-twinblades', url: 'assets/models/weapons/twinblades.glb', kind: 'gltf', group: 'boot', bytes: 39_000 },
  { id: 'weapon-greataxe', url: 'assets/models/weapons/greataxe.glb', kind: 'gltf', group: 'boot', bytes: 58_000 },
  { id: 'weapon-spear', url: 'assets/models/weapons/spear.glb', kind: 'gltf', group: 'boot', bytes: 70_000 },
  { id: 'weapon-staff', url: 'assets/models/weapons/staff.glb', kind: 'gltf', group: 'boot', bytes: 51_000 },
  { id: 'weapon-wand', url: 'assets/models/weapons/wand.glb', kind: 'gltf', group: 'boot', bytes: 41_000 },
  { id: 'weapon-runehands', url: 'assets/models/weapons/runehands.glb', kind: 'gltf', group: 'boot', bytes: 38_000 },
  { id: 'weapon-bow', url: 'assets/models/weapons/bow.glb', kind: 'gltf', group: 'boot', bytes: 47_000 },
  { id: 'weapon-shield', url: 'assets/models/weapons/shield.glb', kind: 'gltf', group: 'boot', bytes: 56_000 },
  { id: 'weapon-quiver', url: 'assets/models/weapons/quiver.glb', kind: 'gltf', group: 'boot', bytes: 70_000 },
  // #75 anime heroes behind ?rig=vrm: VRoid's CC0 samples, regraded and packed
  // by scripts/assets/build-vrm.ts; Seraphine is built from her model sheets (#155, assets-src/characters, pack-painted.ts).
  { id: 'vrm-seraphine', url: 'assets/models/vrm/seraphine.vrm', kind: 'vrm', group: 'lazy', bytes: 950_000 },
  { id: 'vrm-elian', url: 'assets/models/vrm/elian.vrm', kind: 'vrm', group: 'lazy', bytes: 820_000 },
  // #276: Darius Dragonheart (assets-src/characters/king.py) and his sword; fetched near Caldrath.
  { id: 'vrm-sebastian', url: 'assets/models/vrm/sebastian.vrm', kind: 'vrm', group: 'lazy', bytes: 828524 },
  // #285: Borin Emberhand, the smith (assets-src/characters/smith.py).
  { id: 'vrm-smith', url: 'assets/models/vrm/smith.vrm', kind: 'vrm', group: 'lazy', bytes: 900_000 },
  { id: 'vrm-king', url: 'assets/models/vrm/king.vrm', kind: 'vrm', group: 'lazy', bytes: 1_240_000 },
  { id: 'weapon-smithlong', url: 'assets/models/weapons/smithlong.glb', kind: 'gltf', group: 'lazy', bytes: 92_600 },
  { id: 'weapon-smithkatana', url: 'assets/models/weapons/smithkatana.glb', kind: 'gltf', group: 'lazy', bytes: 79_000 },
  { id: 'weapon-kingsword', url: 'assets/models/weapons/kingsword.glb', kind: 'gltf', group: 'lazy', bytes: 58_000 },
  // #149: the same two dressed for the sea; fetched when they are first worn.
  { id: 'vrm-seraphine-seaside', url: 'assets/models/vrm/seraphine-seaside.vrm', kind: 'vrm', group: 'lazy', bytes: 930_000 },
  // Her wardrobe (assets-src/characters/wardrobe.py).
  { id: 'vrm-seraphine-field', url: 'assets/models/vrm/seraphine-field.vrm', kind: 'vrm', group: 'lazy', bytes: 950_000 },
  { id: 'vrm-seraphine-field-warrior', url: 'assets/models/vrm/seraphine-field-warrior.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-seraphine-field-ranger', url: 'assets/models/vrm/seraphine-field-ranger.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-seraphine-town', url: 'assets/models/vrm/seraphine-town.vrm', kind: 'vrm', group: 'lazy', bytes: 950_000 },
  { id: 'vrm-seraphine-town-warrior', url: 'assets/models/vrm/seraphine-town-warrior.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-seraphine-town-ranger', url: 'assets/models/vrm/seraphine-town-ranger.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-seraphine-ritual', url: 'assets/models/vrm/seraphine-ritual.vrm', kind: 'vrm', group: 'lazy', bytes: 950_000 },
  { id: 'vrm-seraphine-ritual-warrior', url: 'assets/models/vrm/seraphine-ritual-warrior.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-seraphine-ritual-ranger', url: 'assets/models/vrm/seraphine-ritual-ranger.webp', kind: 'texture', group: 'lazy', bytes: 140_000 },
  { id: 'vrm-elian-seaside', url: 'assets/models/vrm/elian-seaside.vrm', kind: 'vrm', group: 'lazy', bytes: 829_000 },
  { id: 'vrm-seraphine-seaside-lagoon', url: 'assets/models/vrm/seraphine-seaside-lagoon.webp', kind: 'texture', group: 'lazy', bytes: 150_000 },
  { id: 'vrm-seraphine-seaside-coral', url: 'assets/models/vrm/seraphine-seaside-coral.webp', kind: 'texture', group: 'lazy', bytes: 150_000 },
  { id: 'vrm-seraphine-seaside-midnight', url: 'assets/models/vrm/seraphine-seaside-midnight.webp', kind: 'texture', group: 'lazy', bytes: 150_000 },
  { id: 'vrm-elian-seaside-ivory', url: 'assets/models/vrm/elian-seaside-ivory.webp', kind: 'texture', group: 'lazy', bytes: 82_000 },
  { id: 'vrm-elian-seaside-coral', url: 'assets/models/vrm/elian-seaside-coral.webp', kind: 'texture', group: 'lazy', bytes: 82_000 },
  { id: 'vrm-elian-seaside-midnight', url: 'assets/models/vrm/elian-seaside-midnight.webp', kind: 'texture', group: 'lazy', bytes: 82_000 },
  { id: 'vrm-seraphine-warrior', url: 'assets/models/vrm/seraphine-warrior.webp', kind: 'texture', group: 'lazy', bytes: 128_000 },
  { id: 'vrm-seraphine-ranger', url: 'assets/models/vrm/seraphine-ranger.webp', kind: 'texture', group: 'lazy', bytes: 133_000 },
  { id: 'vrm-elian-warrior', url: 'assets/models/vrm/elian-warrior.webp', kind: 'texture', group: 'lazy', bytes: 150_000 },
  { id: 'vrm-elian-ranger', url: 'assets/models/vrm/elian-ranger.webp', kind: 'texture', group: 'lazy', bytes: 150_000 },
  // #14 Hollow roster: KayKit Character Pack Skeletons (CC0), built by
  // scripts/assets/build-hollow.ts. One clip library drives every character.
  // The Hollow as anime characters (#124); the older roster below loads only when these are missing.
  { id: 'enemy-husk', url: 'assets/models/enemies/husk.vrm', kind: 'vrm', group: 'lazy', bytes: 246_000 },
  { id: 'enemy-huskf', url: 'assets/models/enemies/huskf.vrm', kind: 'vrm', group: 'lazy', bytes: 230_000 },
  { id: 'enemy-vanguard', url: 'assets/models/enemies/vanguard.vrm', kind: 'vrm', group: 'lazy', bytes: 189_000 },
  { id: 'enemy-archer', url: 'assets/models/enemies/archer.vrm', kind: 'vrm', group: 'lazy', bytes: 182_000 },
  { id: 'enemy-golem', url: 'assets/models/enemies/golem.vrm', kind: 'vrm', group: 'lazy', bytes: 188_000 },
  { id: 'enemy-warden', url: 'assets/models/enemies/warden.vrm', kind: 'vrm', group: 'lazy', bytes: 206_000 },
  // #152: the Warden's own body: assets-src/blender/boss/warden.py, scripts/assets/build-boss.sh.
  { id: 'boss-warden', url: 'assets/models/boss/warden.glb', kind: 'gltf', group: 'lazy', bytes: 1_305_000 },
  { id: 'enemy-wisp', url: 'assets/models/enemies/wisp.vrm', kind: 'vrm', group: 'lazy', bytes: 247_000 },
  { id: 'enemy-flyer', url: 'assets/models/enemies/flyer.vrm', kind: 'vrm', group: 'lazy', bytes: 235_000 },
  { id: 'enemy-man', url: 'assets/models/enemies/man.vrm', kind: 'vrm', group: 'lazy', bytes: 236_000 },
  { id: 'enemy-man2', url: 'assets/models/enemies/man2.vrm', kind: 'vrm', group: 'lazy', bytes: 230_000 },
  { id: 'enemy-woman', url: 'assets/models/enemies/woman.vrm', kind: 'vrm', group: 'lazy', bytes: 239_000 },
  { id: 'enemy-woman2', url: 'assets/models/enemies/woman2.vrm', kind: 'vrm', group: 'lazy', bytes: 239_000 },
  // #264: Caldrath's people, loaded when somebody comes there (`prepareFolk`).
  { id: 'enemy-guard', url: 'assets/models/enemies/guard.vrm', kind: 'vrm', group: 'lazy', bytes: 183_000 },
  { id: 'enemy-knight', url: 'assets/models/enemies/knight.vrm', kind: 'vrm', group: 'lazy', bytes: 284_000 },
  { id: 'enemy-pupil', url: 'assets/models/enemies/pupil.vrm', kind: 'vrm', group: 'lazy', bytes: 249_000 },
  { id: 'enemy-pupilf', url: 'assets/models/enemies/pupilf.vrm', kind: 'vrm', group: 'lazy', bytes: 250_000 },
  { id: 'enemy-noble', url: 'assets/models/enemies/noble.vrm', kind: 'vrm', group: 'lazy', bytes: 239_000 },
  { id: 'enemy-noblef', url: 'assets/models/enemies/noblef.vrm', kind: 'vrm', group: 'lazy', bytes: 235_000 },
  { id: 'enemy-ranked', url: 'assets/models/enemies/ranked.vrm', kind: 'vrm', group: 'lazy', bytes: 192_000 },
  { id: 'enemy-rover', url: 'assets/models/enemies/rover.vrm', kind: 'vrm', group: 'lazy', bytes: 240_000 },
  { id: 'enemy-roverf', url: 'assets/models/enemies/roverf.vrm', kind: 'vrm', group: 'lazy', bytes: 242_000 },
  { id: 'hollow-anims', url: 'assets/models/hollow/anims.glb', kind: 'gltf', group: 'lazy', bytes: 672_000 },
  { id: 'hollow-husk', url: 'assets/models/hollow/husk.glb', kind: 'gltf', group: 'lazy', bytes: 115_000 },
  { id: 'hollow-archer', url: 'assets/models/hollow/archer.glb', kind: 'gltf', group: 'lazy', bytes: 120_000 },
  { id: 'hollow-warden', url: 'assets/models/hollow/warden.glb', kind: 'gltf', group: 'lazy', bytes: 131_000 },
  { id: 'hollow-blade', url: 'assets/models/hollow/blade.glb', kind: 'gltf', group: 'lazy', bytes: 12_000 },
  { id: 'hollow-axe', url: 'assets/models/hollow/axe.glb', kind: 'gltf', group: 'lazy', bytes: 13_000 },
  { id: 'hollow-crossbow', url: 'assets/models/hollow/crossbow.glb', kind: 'gltf', group: 'lazy', bytes: 14_000 },
  { id: 'hollow-shield', url: 'assets/models/hollow/shield.glb', kind: 'gltf', group: 'lazy', bytes: 16_000 },
  // #140 creatures: scripts/assets/build-creatures.ts from Mesh2Motion (CC0).
  { id: 'creature-gull', url: 'assets/models/creatures/gull.glb', kind: 'gltf', group: 'lazy', bytes: 185672 },
  { id: 'creature-eagle', url: 'assets/models/creatures/eagle.glb', kind: 'gltf', group: 'lazy', bytes: 79024 },
  { id: 'creature-fox', url: 'assets/models/creatures/fox.glb', kind: 'gltf', group: 'lazy', bytes: 272876 },
  { id: 'creature-cat', url: 'assets/models/creatures/cat.glb', kind: 'gltf', group: 'lazy', bytes: 274480 },
  { id: 'creature-dog', url: 'assets/models/creatures/dog.glb', kind: 'gltf', group: 'lazy', bytes: 281984 },
  { id: 'creature-horse', url: 'assets/models/creatures/horse.glb', kind: 'gltf', group: 'lazy', bytes: 202668 },
  { id: 'creature-wolf', url: 'assets/models/creatures/wolf.glb', kind: 'gltf', group: 'lazy', bytes: 472544 },
  { id: 'creature-deer', url: 'assets/models/creatures/deer.glb', kind: 'gltf', group: 'lazy', bytes: 288312 },
  { id: 'creature-doe', url: 'assets/models/creatures/doe.glb', kind: 'gltf', group: 'lazy', bytes: 286720 },
  { id: 'creature-rabbit', url: 'assets/models/creatures/rabbit.glb', kind: 'gltf', group: 'lazy', bytes: 251200 },
  { id: 'creature-songbird', url: 'assets/models/creatures/songbird.glb', kind: 'gltf', group: 'lazy', bytes: 132764 },
  { id: 'creature-crow', url: 'assets/models/creatures/crow.glb', kind: 'gltf', group: 'lazy', bytes: 140704 },
  { id: 'creature-heron', url: 'assets/models/creatures/heron.glb', kind: 'gltf', group: 'lazy', bytes: 193752 },
  { id: 'creature-duck', url: 'assets/models/creatures/duck.glb', kind: 'gltf', group: 'lazy', bytes: 168092 },
  { id: 'creature-chicken', url: 'assets/models/creatures/chicken.glb', kind: 'gltf', group: 'lazy', bytes: 161188 },
  { id: 'creature-crab', url: 'assets/models/creatures/crab.glb', kind: 'gltf', group: 'lazy', bytes: 128320 },
  { id: 'creature-turtle', url: 'assets/models/creatures/turtle.glb', kind: 'gltf', group: 'lazy', bytes: 157556 },
  { id: 'creature-whale', url: 'assets/models/creatures/whale.glb', kind: 'gltf', group: 'lazy', bytes: 230648 },
  // #128 set-pieces of the anime world: assets-src/blender/world/export_places.py, scripts/assets/build-places.ts.
  { id: 'world-places', url: 'assets/world/places.glb', kind: 'gltf', group: 'boot', bytes: 1426264 },
  // The Sunbearer on the horizon (#232): assets-src/blender/world/bearer.py.
  { id: 'world-bearer', url: 'assets/world/bearer.glb', kind: 'gltf', group: 'boot', bytes: 530_000 },
  // The Fallen Halo's cove (#153): assets-src/blender/world/cove.py.
  { id: 'world-cove', url: 'assets/world/cove.glb', kind: 'gltf', group: 'boot', bytes: 1_440_000 },
  // The Hollow Court (#152): assets-src/blender/world/court.py.
  { id: 'world-court', url: 'assets/world/court.glb', kind: 'gltf', group: 'boot', bytes: 1_300_000 },
  // The house one can walk into (#236): assets-src/blender/world/home.py.
  { id: 'world-home', url: 'assets/world/home.glb', kind: 'gltf', group: 'boot', bytes: 306_000 },
  // Highbell (#239): assets-src/blender/world/highbell.py.
  { id: 'world-highbell', url: 'assets/world/highbell.glb', kind: 'gltf', group: 'boot', bytes: 2212908 },
  // Amberfall (#299): assets-src/blender/world/deepwood.py; its pictures are fetched by `grown.ts` and `leafage.ts`.
  { id: 'world-amberfall', url: 'assets/world/deepwood.glb', kind: 'gltf', group: 'lazy', bytes: 1433600 },
  // Caldrath (#265): assets-src/blender/world/caldrath.py.
  { id: 'world-caldrath', url: 'assets/world/caldrath.glb', kind: 'gltf', group: 'lazy', bytes: 3265564 },
  { id: 'world-caldrath-castle', url: 'assets/world/caldrath-castle.glb', kind: 'gltf', group: 'lazy', bytes: 4211668 },
  { id: 'world-caldrath-hall', url: 'assets/world/caldrath-hall.glb', kind: 'gltf', group: 'lazy', bytes: 3827548 },
  { id: 'world-caldrath-market', url: 'assets/world/caldrath-market.glb', kind: 'gltf', group: 'lazy', bytes: 1220636 },
  { id: 'world-caldrath-dragon', url: 'assets/world/caldrath-dragon.glb', kind: 'gltf', group: 'lazy', bytes: 439564 },
  { id: 'world-caldrath-way', url: 'assets/world/caldrath-way.glb', kind: 'gltf', group: 'lazy', bytes: 803688 },
  // Its rooms (#286): assets-src/blender/world/caldrath_rooms.py.
  { id: 'world-caldrath-rooms', url: 'assets/world/caldrath-rooms.glb', kind: 'gltf', group: 'lazy', bytes: 2955436 },
  // Suits of armour (#295): assets-src/blender/armour, scripts/assets/build-armour.ts.
  { id: 'armour-grey', url: 'assets/models/armour/grey.glb', kind: 'gltf', group: 'lazy', bytes: 209740 },
  { id: 'armour-grey-color', url: 'assets/models/armour/grey-color.webp', kind: 'texture', group: 'lazy', bytes: 276300 },
  { id: 'armour-grey-normal', url: 'assets/models/armour/grey-normal.webp', kind: 'texture', group: 'lazy', bytes: 553720 },
  { id: 'armour-grey-orm', url: 'assets/models/armour/grey-orm.webp', kind: 'texture', group: 'lazy', bytes: 291682 },
  { id: 'armour-plume', url: 'assets/models/armour/plume.glb', kind: 'gltf', group: 'lazy', bytes: 214428 },
  { id: 'armour-plume-color', url: 'assets/models/armour/plume-color.webp', kind: 'texture', group: 'lazy', bytes: 411654 },
  { id: 'armour-plume-normal', url: 'assets/models/armour/plume-normal.webp', kind: 'texture', group: 'lazy', bytes: 659096 },
  { id: 'armour-plume-orm', url: 'assets/models/armour/plume-orm.webp', kind: 'texture', group: 'lazy', bytes: 346244 },
  { id: 'armour-sash', url: 'assets/models/armour/sash.glb', kind: 'gltf', group: 'lazy', bytes: 293260 },
  { id: 'armour-sash-color', url: 'assets/models/armour/sash-color.webp', kind: 'texture', group: 'lazy', bytes: 357252 },
  { id: 'armour-sash-normal', url: 'assets/models/armour/sash-normal.webp', kind: 'texture', group: 'lazy', bytes: 675626 },
  { id: 'armour-sash-orm', url: 'assets/models/armour/sash-orm.webp', kind: 'texture', group: 'lazy', bytes: 348904 },
  { id: 'armour-horns', url: 'assets/models/armour/horns.glb', kind: 'gltf', group: 'lazy', bytes: 290740 },
  { id: 'armour-horns-color', url: 'assets/models/armour/horns-color.webp', kind: 'texture', group: 'lazy', bytes: 372062 },
  { id: 'armour-horns-normal', url: 'assets/models/armour/horns-normal.webp', kind: 'texture', group: 'lazy', bytes: 686564 },
  { id: 'armour-horns-orm', url: 'assets/models/armour/horns-orm.webp', kind: 'texture', group: 'lazy', bytes: 352334 },
  { id: 'armour-king', url: 'assets/models/armour/king.glb', kind: 'gltf', group: 'lazy', bytes: 303364 },
  { id: 'armour-king-color', url: 'assets/models/armour/king-color.webp', kind: 'texture', group: 'lazy', bytes: 457074 },
  { id: 'armour-king-normal', url: 'assets/models/armour/king-normal.webp', kind: 'texture', group: 'lazy', bytes: 733488 },
  { id: 'armour-king-orm', url: 'assets/models/armour/king-orm.webp', kind: 'texture', group: 'lazy', bytes: 304226 },
  { id: 'armour-black', url: 'assets/models/armour/black.glb', kind: 'gltf', group: 'lazy', bytes: 319016 },
  { id: 'armour-black-color', url: 'assets/models/armour/black-color.webp', kind: 'texture', group: 'lazy', bytes: 306076 },
  { id: 'armour-black-normal', url: 'assets/models/armour/black-normal.webp', kind: 'texture', group: 'lazy', bytes: 574240 },
  { id: 'armour-black-orm', url: 'assets/models/armour/black-orm.webp', kind: 'texture', group: 'lazy', bytes: 333754 },
  // The harbour town (#279): assets-src/blender/world/caldrath_harbour.py.
  { id: 'world-caldrath-harbour', url: 'assets/world/caldrath-harbour.glb', kind: 'gltf', group: 'lazy', bytes: 1756176 },
  // Emberwick's houses: assets-src/blender/world/houses.py.
  { id: 'world-village', url: 'assets/world/village.glb', kind: 'gltf', group: 'boot', bytes: 1_962_000 },
  // Props modelled in Blender: assets-src/blender/props, `npm run assets:blender`;
  // split into closed parts by world/props/PropKit.ts.
  { id: 'prop-crate', url: 'assets/models/props/crate.glb', kind: 'gltf', group: 'boot', bytes: 12_000 },
  { id: 'prop-sunshell', url: 'assets/models/props/sunshell.glb', kind: 'gltf', group: 'boot', bytes: 9_000 },
  { id: 'prop-mooncap', url: 'assets/models/props/mooncap.glb', kind: 'gltf', group: 'boot', bytes: 12_000 },
  {
    // KayKit Adventurers Mage (CC0): rigged, 76 clips. The Training Grounds
    // showcase uses it to prove the GLTF/meshopt/WebP path; #10 evaluates it
    // as a skinned-hero candidate.
    id: 'kaykit-mage',
    url: 'assets/models/kaykit-mage.glb',
    kind: 'gltf',
    group: 'training',
    bytes: 1_668_000,
  },
];

export const ASSET_INDEX: Readonly<Record<string, AssetEntry>> = Object.fromEntries(
  ASSETS.map((asset) => [asset.id, asset]),
);
