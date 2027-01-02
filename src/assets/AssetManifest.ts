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
  { id: 'terrain-layers', url: 'assets/terrain/terrain-layers.json', kind: 'json', group: 'lazy', bytes: 613_000 },
  { id: 'terrain-albedo', url: 'assets/terrain/terrain-albedo.webp', kind: 'texture', group: 'lazy', bytes: 1282022_283_000 },
  { id: 'terrain-normal', url: 'assets/terrain/terrain-normal.webp', kind: 'texture', group: 'lazy', bytes: 524000_000 },
  // #10 skinned heroes: Quaternius Universal Base Characters + Modular
  // Outfits + hair on one UAL skeleton each, and the UAL 1 + 2 clip library
  // (all CC0). Built by scripts/assets/build-hero.ts.
  { id: 'hero-seraphine', url: 'assets/models/hero/seraphine.glb', kind: 'gltf', group: 'boot', bytes: 590096_000 },
  { id: 'hero-elian', url: 'assets/models/hero/elian.glb', kind: 'gltf', group: 'boot', bytes: 560060_000 },
  { id: 'hero-anims', url: 'assets/models/hero/anims.glb', kind: 'gltf', group: 'boot', bytes: 1338828_338_000 },
  { id: 'hero-tex-dawnsworn', url: 'assets/models/hero/tex-peasant-dawnsworn.webp', kind: 'texture', group: 'boot', bytes: 46864_000 },
  { id: 'hero-tex-sunblade', url: 'assets/models/hero/tex-peasant-sunblade.webp', kind: 'texture', group: 'boot', bytes: 51192_000 },
  { id: 'hero-tex-veilrunner', url: 'assets/models/hero/tex-ranger-veilrunner.webp', kind: 'texture', group: 'boot', bytes: 66086_000 },
  // #152 the weapons in their hands: assets-src/blender/weapons, scripts/assets/build-weapons.ts.
  { id: 'weapon-katana', url: 'assets/models/weapons/katana.glb', kind: 'gltf', group: 'boot', bytes: 49636_000 },
  { id: 'weapon-longsword', url: 'assets/models/weapons/longsword.glb', kind: 'gltf', group: 'boot', bytes: 47448_000 },
  { id: 'weapon-twinblades', url: 'assets/models/weapons/twinblades.glb', kind: 'gltf', group: 'boot', bytes: 39152_000 },
  { id: 'weapon-greataxe', url: 'assets/models/weapons/greataxe.glb', kind: 'gltf', group: 'boot', bytes: 58364_000 },
  { id: 'weapon-spear', url: 'assets/models/weapons/spear.glb', kind: 'gltf', group: 'boot', bytes: 69744_000 },
  { id: 'weapon-staff', url: 'assets/models/weapons/staff.glb', kind: 'gltf', group: 'boot', bytes: 51420_000 },
  { id: 'weapon-wand', url: 'assets/models/weapons/wand.glb', kind: 'gltf', group: 'boot', bytes: 40864_000 },
  { id: 'weapon-runehands', url: 'assets/models/weapons/runehands.glb', kind: 'gltf', group: 'boot', bytes: 38256_000 },
  { id: 'weapon-bow', url: 'assets/models/weapons/bow.glb', kind: 'gltf', group: 'boot', bytes: 46588_000 },
  { id: 'weapon-shield', url: 'assets/models/weapons/shield.glb', kind: 'gltf', group: 'boot', bytes: 55572_000 },
  { id: 'weapon-quiver', url: 'assets/models/weapons/quiver.glb', kind: 'gltf', group: 'boot', bytes: 70544_000 },
  // #75 anime heroes behind ?rig=vrm: VRoid's CC0 samples, regraded and packed
  // by scripts/assets/build-vrm.ts; Seraphine is built from her model sheets (#155, assets-src/characters, pack-painted.ts).
  { id: 'vrm-seraphine', url: 'assets/models/vrm/seraphine.vrm', kind: 'vrm', group: 'lazy', bytes: 789864_000 },
  { id: 'vrm-elian', url: 'assets/models/vrm/elian.vrm', kind: 'vrm', group: 'lazy', bytes: 830760_000 },
  // #276: Darius Dragonheart (assets-src/characters/king.py) and his sword; fetched near Caldrath.
  { id: 'vrm-sebastian', url: 'assets/models/vrm/sebastian.vrm', kind: 'vrm', group: 'lazy', bytes: 828524 },
  // #285: Borin Emberhand, the smith (assets-src/characters/smith.py).
  { id: 'vrm-smith', url: 'assets/models/vrm/smith.vrm', kind: 'vrm', group: 'lazy', bytes: 937988_000 },
  { id: 'vrm-king', url: 'assets/models/vrm/king.vrm', kind: 'vrm', group: 'lazy', bytes: 1225980_240_000 },
  { id: 'weapon-smithlong', url: 'assets/models/weapons/smithlong.glb', kind: 'gltf', group: 'lazy', bytes: 92640_600 },
  { id: 'weapon-smithkatana', url: 'assets/models/weapons/smithkatana.glb', kind: 'gltf', group: 'lazy', bytes: 78988_000 },
  { id: 'weapon-kingsword', url: 'assets/models/weapons/kingsword.glb', kind: 'gltf', group: 'lazy', bytes: 57932_000 },
  // #149: the same two dressed for the sea; fetched when they are first worn.
  { id: 'vrm-seraphine-seaside', url: 'assets/models/vrm/seraphine-seaside.vrm', kind: 'vrm', group: 'lazy', bytes: 911536_000 },
  // Her wardrobe (assets-src/characters/wardrobe.py).
  { id: 'vrm-seraphine-field', url: 'assets/models/vrm/seraphine-field.vrm', kind: 'vrm', group: 'lazy', bytes: 898924_000 },
  { id: 'vrm-seraphine-field-warrior', url: 'assets/models/vrm/seraphine-field-warrior.webp', kind: 'texture', group: 'lazy', bytes: 127418_000 },
  { id: 'vrm-seraphine-field-ranger', url: 'assets/models/vrm/seraphine-field-ranger.webp', kind: 'texture', group: 'lazy', bytes: 129756_000 },
  { id: 'vrm-seraphine-town', url: 'assets/models/vrm/seraphine-town.vrm', kind: 'vrm', group: 'lazy', bytes: 875256_000 },
  { id: 'vrm-seraphine-town-warrior', url: 'assets/models/vrm/seraphine-town-warrior.webp', kind: 'texture', group: 'lazy', bytes: 117154_000 },
  { id: 'vrm-seraphine-town-ranger', url: 'assets/models/vrm/seraphine-town-ranger.webp', kind: 'texture', group: 'lazy', bytes: 120358_000 },
  { id: 'vrm-seraphine-ritual', url: 'assets/models/vrm/seraphine-ritual.vrm', kind: 'vrm', group: 'lazy', bytes: 929024_000 },
  { id: 'vrm-seraphine-ritual-warrior', url: 'assets/models/vrm/seraphine-ritual-warrior.webp', kind: 'texture', group: 'lazy', bytes: 129678_000 },
  { id: 'vrm-seraphine-ritual-ranger', url: 'assets/models/vrm/seraphine-ritual-ranger.webp', kind: 'texture', group: 'lazy', bytes: 134378_000 },
  { id: 'vrm-elian-seaside', url: 'assets/models/vrm/elian-seaside.vrm', kind: 'vrm', group: 'lazy', bytes: 835920_000 },
  { id: 'vrm-seraphine-seaside-lagoon', url: 'assets/models/vrm/seraphine-seaside-lagoon.webp', kind: 'texture', group: 'lazy', bytes: 126920_000 },
  { id: 'vrm-seraphine-seaside-coral', url: 'assets/models/vrm/seraphine-seaside-coral.webp', kind: 'texture', group: 'lazy', bytes: 117962_000 },
  { id: 'vrm-seraphine-seaside-midnight', url: 'assets/models/vrm/seraphine-seaside-midnight.webp', kind: 'texture', group: 'lazy', bytes: 110024_000 },
  { id: 'vrm-elian-seaside-ivory', url: 'assets/models/vrm/elian-seaside-ivory.webp', kind: 'texture', group: 'lazy', bytes: 80090_000 },
  { id: 'vrm-elian-seaside-coral', url: 'assets/models/vrm/elian-seaside-coral.webp', kind: 'texture', group: 'lazy', bytes: 83434_000 },
  { id: 'vrm-elian-seaside-midnight', url: 'assets/models/vrm/elian-seaside-midnight.webp', kind: 'texture', group: 'lazy', bytes: 67886_000 },
  { id: 'vrm-seraphine-warrior', url: 'assets/models/vrm/seraphine-warrior.webp', kind: 'texture', group: 'lazy', bytes: 94294_000 },
  { id: 'vrm-seraphine-ranger', url: 'assets/models/vrm/seraphine-ranger.webp', kind: 'texture', group: 'lazy', bytes: 95288_000 },
  { id: 'vrm-elian-warrior', url: 'assets/models/vrm/elian-warrior.webp', kind: 'texture', group: 'lazy', bytes: 73380_000 },
  { id: 'vrm-elian-ranger', url: 'assets/models/vrm/elian-ranger.webp', kind: 'texture', group: 'lazy', bytes: 71588_000 },
  // #14 Hollow roster: KayKit Character Pack Skeletons (CC0), built by
  // scripts/assets/build-hollow.ts. One clip library drives every character.
  // The Hollow as anime characters (#124); the older roster below loads only when these are missing.
  { id: 'enemy-husk', url: 'assets/models/enemies/husk.vrm', kind: 'vrm', group: 'lazy', bytes: 243076_000 },
  { id: 'enemy-huskf', url: 'assets/models/enemies/huskf.vrm', kind: 'vrm', group: 'lazy', bytes: 254068_000 },
  { id: 'enemy-vanguard', url: 'assets/models/enemies/vanguard.vrm', kind: 'vrm', group: 'lazy', bytes: 190816_000 },
  { id: 'enemy-archer', url: 'assets/models/enemies/archer.vrm', kind: 'vrm', group: 'lazy', bytes: 200672_000 },
  { id: 'enemy-golem', url: 'assets/models/enemies/golem.vrm', kind: 'vrm', group: 'lazy', bytes: 189100_000 },
  { id: 'enemy-warden', url: 'assets/models/enemies/warden.vrm', kind: 'vrm', group: 'lazy', bytes: 205600_000 },
  // #152: the Warden's own body: assets-src/blender/boss/warden.py, scripts/assets/build-boss.sh.
  { id: 'boss-warden', url: 'assets/models/boss/warden.glb', kind: 'gltf', group: 'lazy', bytes: 1304320_305_000 },
  { id: 'enemy-wisp', url: 'assets/models/enemies/wisp.vrm', kind: 'vrm', group: 'lazy', bytes: 235968_000 },
  { id: 'enemy-flyer', url: 'assets/models/enemies/flyer.vrm', kind: 'vrm', group: 'lazy', bytes: 265100_000 },
  { id: 'enemy-man', url: 'assets/models/enemies/man.vrm', kind: 'vrm', group: 'lazy', bytes: 260048_000 },
  { id: 'enemy-man2', url: 'assets/models/enemies/man2.vrm', kind: 'vrm', group: 'lazy', bytes: 264232_000 },
  { id: 'enemy-woman', url: 'assets/models/enemies/woman.vrm', kind: 'vrm', group: 'lazy', bytes: 283000_000 },
  { id: 'enemy-woman2', url: 'assets/models/enemies/woman2.vrm', kind: 'vrm', group: 'lazy', bytes: 286424_000 },
  // #264: Caldrath's people, loaded when somebody comes there (`prepareFolk`).
  { id: 'enemy-guard', url: 'assets/models/enemies/guard.vrm', kind: 'vrm', group: 'lazy', bytes: 263308_000 },
  { id: 'enemy-knight', url: 'assets/models/enemies/knight.vrm', kind: 'vrm', group: 'lazy', bytes: 394688_000 },
  { id: 'enemy-pupil', url: 'assets/models/enemies/pupil.vrm', kind: 'vrm', group: 'lazy', bytes: 313616_000 },
  { id: 'enemy-pupilf', url: 'assets/models/enemies/pupilf.vrm', kind: 'vrm', group: 'lazy', bytes: 317956_000 },
  { id: 'enemy-noble', url: 'assets/models/enemies/noble.vrm', kind: 'vrm', group: 'lazy', bytes: 303952_000 },
  { id: 'enemy-noblef', url: 'assets/models/enemies/noblef.vrm', kind: 'vrm', group: 'lazy', bytes: 286408_000 },
  { id: 'enemy-ranked', url: 'assets/models/enemies/ranked.vrm', kind: 'vrm', group: 'lazy', bytes: 273708_000 },
  { id: 'enemy-rover', url: 'assets/models/enemies/rover.vrm', kind: 'vrm', group: 'lazy', bytes: 296632_000 },
  { id: 'enemy-roverf', url: 'assets/models/enemies/roverf.vrm', kind: 'vrm', group: 'lazy', bytes: 303936_000 },
  { id: 'hollow-anims', url: 'assets/models/hollow/anims.glb', kind: 'gltf', group: 'lazy', bytes: 672176_000 },
  { id: 'hollow-husk', url: 'assets/models/hollow/husk.glb', kind: 'gltf', group: 'lazy', bytes: 114628_000 },
  { id: 'hollow-archer', url: 'assets/models/hollow/archer.glb', kind: 'gltf', group: 'lazy', bytes: 119684_000 },
  { id: 'hollow-warden', url: 'assets/models/hollow/warden.glb', kind: 'gltf', group: 'lazy', bytes: 131564_000 },
  { id: 'hollow-blade', url: 'assets/models/hollow/blade.glb', kind: 'gltf', group: 'lazy', bytes: 11804_000 },
  { id: 'hollow-axe', url: 'assets/models/hollow/axe.glb', kind: 'gltf', group: 'lazy', bytes: 13228_000 },
  { id: 'hollow-crossbow', url: 'assets/models/hollow/crossbow.glb', kind: 'gltf', group: 'lazy', bytes: 14636_000 },
  { id: 'hollow-shield', url: 'assets/models/hollow/shield.glb', kind: 'gltf', group: 'lazy', bytes: 16192_000 },
  // #140 creatures: scripts/assets/build-creatures.ts from Mesh2Motion (CC0).
  { id: 'creature-gull', url: 'assets/models/creatures/gull.glb', kind: 'gltf', group: 'lazy', bytes: 260216 },
  { id: 'creature-eagle', url: 'assets/models/creatures/eagle.glb', kind: 'gltf', group: 'lazy', bytes: 149860 },
  { id: 'creature-fox', url: 'assets/models/creatures/fox.glb', kind: 'gltf', group: 'lazy', bytes: 429196 },
  { id: 'creature-cat', url: 'assets/models/creatures/cat.glb', kind: 'gltf', group: 'lazy', bytes: 432792 },
  { id: 'creature-dog', url: 'assets/models/creatures/dog.glb', kind: 'gltf', group: 'lazy', bytes: 447000 },
  { id: 'creature-horse', url: 'assets/models/creatures/horse.glb', kind: 'gltf', group: 'lazy', bytes: 356988 },
  { id: 'creature-wolf', url: 'assets/models/creatures/wolf.glb', kind: 'gltf', group: 'lazy', bytes: 482644 },
  { id: 'creature-deer', url: 'assets/models/creatures/deer.glb', kind: 'gltf', group: 'lazy', bytes: 283692 },
  { id: 'creature-doe', url: 'assets/models/creatures/doe.glb', kind: 'gltf', group: 'lazy', bytes: 282116 },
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
  { id: 'world-bearer', url: 'assets/world/bearer.glb', kind: 'gltf', group: 'boot', bytes: 580796_000 },
  // The Fallen Halo's cove (#153): assets-src/blender/world/cove.py.
  { id: 'world-cove', url: 'assets/world/cove.glb', kind: 'gltf', group: 'boot', bytes: 1246068_440_000 },
  // The Hollow Court (#152): assets-src/blender/world/court.py.
  { id: 'world-court', url: 'assets/world/court.glb', kind: 'gltf', group: 'boot', bytes: 766880_300_000 },
  // The house one can walk into (#236): assets-src/blender/world/home.py.
  { id: 'world-home', url: 'assets/world/home.glb', kind: 'gltf', group: 'boot', bytes: 313540_000 },
  // Highbell (#239): assets-src/blender/world/highbell.py.
  { id: 'world-highbell', url: 'assets/world/highbell.glb', kind: 'gltf', group: 'boot', bytes: 2212908 },
  // Caldrath (#265): assets-src/blender/world/caldrath.py.
  { id: 'world-caldrath', url: 'assets/world/caldrath.glb', kind: 'gltf', group: 'lazy', bytes: 3265564 },
  { id: 'world-caldrath-castle', url: 'assets/world/caldrath-castle.glb', kind: 'gltf', group: 'lazy', bytes: 5822036 },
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
  { id: 'world-village', url: 'assets/world/village.glb', kind: 'gltf', group: 'boot', bytes: 2315332_962_000 },
  // Props modelled in Blender: assets-src/blender/props, `npm run assets:blender`;
  // split into closed parts by world/props/PropKit.ts.
  { id: 'prop-crate', url: 'assets/models/props/crate.glb', kind: 'gltf', group: 'boot', bytes: 11808_000 },
  { id: 'prop-sunshell', url: 'assets/models/props/sunshell.glb', kind: 'gltf', group: 'boot', bytes: 6756_000 },
  { id: 'prop-mooncap', url: 'assets/models/props/mooncap.glb', kind: 'gltf', group: 'boot', bytes: 10572_000 },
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
