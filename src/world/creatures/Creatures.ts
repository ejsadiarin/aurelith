import { MIRROR, TOWN } from '../town';
import { onAxis } from '../kingdom/plan';
import { inView } from '../../core/frameMatrices';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../noise';
import type { Order } from '../../game/companions';
import { inland } from '../atlas';
import { LIGHTHOUSE, PIER, PILLARS, SKY_TEMPLE } from '../anime/sites';
import { Beast, Bird, newSkein, Passing, room, type BeastWays, type BirdWays, type Brain, type Land, type Perch, type Stir, type Taken, type Wet } from './brain';
import { Herd, type Coat } from './Herd';

/** Life that belongs to its place (#140). Nothing here can be hurt, blocks a step or takes a skill. */
export const KINDS = ['gull', 'eagle', 'fox', 'cat', 'dog', 'horse', 'wolf', 'deer', 'doe', 'rabbit', 'songbird', 'crow', 'heron', 'duck', 'chicken', 'crab', 'turtle', 'whale'] as const;
export type CreatureKind = (typeof KINDS)[number];

/** Coats: base, points, belly, marking, eyes, and how long the fur is. */
export const COATS = {
  gull: { base: 0xfffaf2, dark: 0x2c3044, light: 0xffffff, mark: 0xa3b0c8, iris: 0xf0c04a, fur: 0 },
  eagle: { base: 0x5e3c2e, dark: 0x33222a, light: 0xf8efe0, mark: 0x8f6444, iris: 0xf6b83c, fur: 0 },
  red: { base: 0xd96f28, dark: 0x3c262a, light: 0xfff2e0, mark: 0xa84a22, iris: 0xe8a53a, fur: 0.115 },
  arctic: { base: 0xf4f7ff, dark: 0xc3d0ea, light: 0xffffff, mark: 0xd8e3f6, iris: 0x8ac4ee, fur: 0.14 },
  spirit: { base: 0x86dcd8, dark: 0x2f78b0, light: 0xeafff8, mark: 0x4fb0cc, iris: 0xfff0a0, fur: 0.14 },
  tabby: { base: 0xe0a062, dark: 0x6a3a26, light: 0xfff1de, mark: 0xa85a2c, iris: 0x9fc85a, fur: 0.075 },
  smoke: { base: 0x8d93a6, dark: 0x2c2c3a, light: 0xf1f0f6, mark: 0x4c5064, iris: 0xf0b848, fur: 0.085 },
  shiba: { base: 0xd98a48, dark: 0x3a2826, light: 0xfff3e2, mark: 0xb0602e, iris: 0x4a2a20, fur: 0.095 },
  bay: { base: 0x8c4f30, dark: 0x2c1f26, light: 0xf6ead8, mark: 0xa86a44, iris: 0x3a2018, fur: 0 },
  cream: { base: 0xe8d2aa, dark: 0xa88a6c, light: 0xfffaee, mark: 0xf6e8cc, iris: 0x4a3020, parts: { 10: 0xfff4de }, fur: 0 },
  wolf: { base: 0x9aa3b8, dark: 0x30364a, light: 0xf6f7fc, mark: 0x596280, iris: 0xf2bc3a, fur: 0.15 },
  deer: { base: 0xc47d42, dark: 0x3c2620, light: 0xfff4e2, mark: 0x94562e, iris: 0x34201a, parts: { 10: 0xcdb390 }, fur: 0.05 },
  pale: { base: 0xe9e4e6, dark: 0x5a5468, light: 0xffffff, mark: 0xb9b2c4, iris: 0x2a2434, parts: { 10: 0xc8c0c0 }, fur: 0.085 },
  whale: { base: 0x3d63b4, dark: 0x22366e, light: 0xeaf2ff, mark: 0x5c8ad8, iris: 0x1c2444, fur: 0 },
  // Bodies of our own (scripts/assets/sculpted.ts). Parts: 7 legs, 8 beak, 9 bare skin.
  hare: { base: 0xc09468, dark: 0x4a3028, light: 0xfff6ea, mark: 0x8f6240, iris: 0x4a2418, parts: { 9: 0xf0b4a4 }, fur: 0.05 },
  snow: { base: 0xf2f5ff, dark: 0x3a3c50, light: 0xffffff, mark: 0xdce4f6, iris: 0x4a3a58, parts: { 9: 0xf4c4cc }, fur: 0.062 },
  bluebird: { base: 0x3f84e6, dark: 0x22305e, light: 0xfffaf0, mark: 0xf08a48, iris: 0x2a2030, parts: { 7: 0x4a3a40, 8: 0x3a3440 }, fur: 0 },
  finch: { base: 0xd8b04a, dark: 0x3a2c30, light: 0xfffbe8, mark: 0xffd84a, iris: 0x2a2030, parts: { 7: 0x8a5a48, 8: 0xe89a5a }, fur: 0 },
  dove: { base: 0xc9cede, dark: 0x4a5270, light: 0xf4f5fb, mark: 0x8f86b4, iris: 0xe07a3a, parts: { 7: 0xd87a6a, 8: 0x5a5468 }, fur: 0 },
  collie: { base: 0x4a5160, dark: 0x23262f, light: 0xf6f1e8, mark: 0x8a6a4a, iris: 0x4a2e20, fur: 0.11 },
  crow: { base: 0x262a42, dark: 0x14162a, light: 0x5a6890, mark: 0x3c4a78, iris: 0x584038, parts: { 7: 0x2a2634, 8: 0x2c2a38 }, fur: 0 },
  crane: { base: 0xfdfbff, dark: 0x23263e, light: 0xffffff, mark: 0xe03a34, iris: 0xd89a3a, parts: { 7: 0x3a3a4a, 8: 0xb8b48a }, fur: 0 },
  heron: { base: 0x9fb0cc, dark: 0x2c3658, light: 0xf6f8ff, mark: 0x2c3658, iris: 0xf4c838, parts: { 7: 0xa88a58, 8: 0xeab04a }, fur: 0 },
  mallard: { base: 0xbfb8b4, dark: 0x147a5a, light: 0xffffff, mark: 0x7e4632, iris: 0x2a1c1c, parts: { 7: 0xf08a34, 8: 0xf4c23c }, fur: 0 },
  duck: { base: 0xc39a6c, dark: 0x9a6e48, light: 0xf2e0c0, mark: 0x8a5c3c, iris: 0x2a1c1c, parts: { 7: 0xe8883a, 8: 0xd89048 }, fur: 0 },
  hen: { base: 0xc8713a, dark: 0x3a2430, light: 0xf0b060, mark: 0x9a4a28, iris: 0xe0862a, parts: { 7: 0xf0b848, 8: 0xf4c860, 9: 0xe0342c }, fur: 0 },
  whitehen: { base: 0xfff6e6, dark: 0xe8d4b4, light: 0xffffff, mark: 0xf4e4c8, iris: 0xe0862a, parts: { 7: 0xf0b848, 8: 0xf4c860, 9: 0xe0342c }, fur: 0 },
  crab: { base: 0xf0633c, dark: 0x7a2432, light: 0xffe4c4, mark: 0xc83a34, iris: 0x2a1820, fur: 0 },
  turtle: { base: 0x5f9a6a, dark: 0x3c4a3a, light: 0xf0e4b0, mark: 0xd8a04c, iris: 0x4a3420, fur: 0 },
} satisfies Record<string, Coat>;

/** Where a hand strokes the head, on the body at rest: from … to (#148). */
const CROWN: Partial<Record<CreatureKind, readonly [THREE.Vector3, THREE.Vector3]>> = {
  cat: [new THREE.Vector3(0, 1.61, 1.19), new THREE.Vector3(0, 1.65, 0.96)],
  dog: [new THREE.Vector3(0, 1.62, 1.16), new THREE.Vector3(0, 1.65, 0.92)],
  fox: [new THREE.Vector3(0, 1.58, 1.16), new THREE.Vector3(0, 1.61, 0.92)],
  wolf: [new THREE.Vector3(0, 1.6, 1.14), new THREE.Vector3(0, 1.63, 0.9)],
  deer: [new THREE.Vector3(0, 1.9, 1.26), new THREE.Vector3(0, 1.925, 1.12)],
  doe: [new THREE.Vector3(0, 1.9, 1.26), new THREE.Vector3(0, 1.925, 1.12)],
  rabbit: [new THREE.Vector3(0, 0.635, 0.46), new THREE.Vector3(0, 0.6, 0.27)],
  horse: [new THREE.Vector3(0, 1.86, 1.28), new THREE.Vector3(0, 1.7, 1.375)],
};

/** How they carry their tails against the fox's clips (rad per bone). */
const CARRY: Partial<Record<CreatureKind, Record<string, number>>> = {
  cat: { tail_1: 0.55, tail_2: 0.4, tail_3: 0.25, tail_4: -0.5 },
  dog: { tail_1: 1.0, tail_2: 0.95, tail_3: 0.95, tail_4: 0.8 },
};

interface Group {
  name: string;
  kind: CreatureKind;
  coat: keyof typeof COATS;
  count: number;
  /** Where they are cared about, and from how far (m). */
  at: { x: number; z: number; reach: number };
  size: number;
  /** Its left is ahead: a crab. */
  sideways?: boolean;
  brain(rnd: () => number, land: Land, herd: Herd, taken: Taken): Brain;
}

/** The widest clear air by the temple: the eagles' ring touches no pillar. */
export const EYRIE = ((): { x: number; z: number; r: number } => {
  let best = { x: SKY_TEMPLE.x as number, z: SKY_TEMPLE.z as number, r: 0 };
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      const x = SKY_TEMPLE.x + i * 9;
      const z = SKY_TEMPLE.z + j * 9;
      const r = Math.min(...PILLARS.map((p) => Math.hypot(p.x - x, p.z - z) - p.r));
      if (r > best.r) best = { x, z, r };
    }
  }
  // A bird's own ring is up to 1.15 times the round, and it swings a little wide.
  return { ...best, r: Math.max(14, (best.r - 6) / 1.2) };
})();

const PIER_POSTS: Perch[] = Array.from({ length: 11 }, (_, i) => i).flatMap((i) => [-1.32, 1.32].map((dx) => ({ x: PIER.x + dx, z: PIER.z + (i * PIER.length) / 10, y: PIER.deck + 0.95 })));

/** Spots on the wet sand between two x. */
function sand(from: number, to: number, count: number, seed: number): Perch[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const x = from + rnd() * (to - from);
    const want = 2 + rnd() * 9;
    let z = 700;
    while (inland(x, z) > want && z < 1150) z += 0.8;
    return { x, z };
  });
}

const gulls = (perches: Perch[], x: number, z: number, r: number) => (rnd: () => number, land: Land, herd: Herd, taken: Taken): Brain => {
  const ways: BirdWays = { perches, round: { x, z, r, y: 13 }, shy: 5.5, speed: 7.2, air: [14, 40], rest: [18, 70], stroll: 0.42, rise: herd.seconds('rise') * 0.9, settle: Math.max(0.9, herd.seconds('land')) };
  return new Bird(ways, taken, rnd, land);
};

const beasts = (ways: BeastWays) => (rnd: () => number, land: Land): Brain => new Beast(ways, rnd, land);

const FOXY = { walk: { clip: 'walk', speed: 0.75 }, run: { clip: 'run', speed: 5.6 }, watch: 'alert', flight: 17, wary: 1.9 };
const foxes = (x: number, z: number, r: number): BeastWays => ({
  ...FOXY, home: { x, z, r }, shy: 7, bulk: 0.7, pet: { tame: false, reach: 0.9, clip: 'sit' },
  rests: [{ clip: 'idle', for: [3, 7], often: 3 }, { clip: 'sit', for: [6, 14], often: 3 }, { clip: 'sleep', for: [16, 40], often: 1.4 }, { clip: 'scratch', for: [2.4, 3.4], often: 1 }, { clip: 'bow', for: [2, 3], often: 0.5 }],
});
const pets = (x: number, z: number, r: number, run: number, reach: number): BeastWays => ({
  ...foxes(x, z, r), pet: { tame: true, reach, clip: 'sit' }, onRoads: true, shy: 1.6, wary: 3, watch: 'sit', flight: 7, run: { clip: 'trot', speed: run },
});
const horses = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 8, bulk: 1.7, pet: { tame: false, reach: 1.85, clip: 'idle' }, wary: 1.8, watch: 'idle', flight: 34, walk: { clip: 'walk', speed: 1.25 }, run: { clip: 'run', speed: 8.4 },
  rests: [{ clip: 'graze', for: [8, 22], often: 5 }, { clip: 'idle', for: [4, 10], often: 2 }],
});

/** Free spots round a point: open ground, shallows, or roofs. */
function spots(land: Land, x: number, z: number, r: number, count: number, seed: number, wet: Wet = 'dry'): Perch[] {
  const rnd = mulberry32(seed);
  const out: Perch[] = [];
  for (let k = 0; k < count * 60 && out.length < count; k++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r;
    const at = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
    if (room(land, at.x, at.z, 0.6, wet)) out.push(at);
  }
  return out;
}

type Round = { x: number; z: number; r: number; y: number };
/** Small birds in the grass: they hop, peck, and are off together when someone comes. */
const singers = (round: Round, seed: number) => (rnd: () => number, land: Land, _h: Herd, taken: Taken): Brain =>
  new Bird({ perches: spots(land, round.x, round.z, round.r * 0.8, 26, seed), round, shy: 5, speed: 6.4, air: [7, 18], rest: [14, 50], stroll: 0.32, rise: 0.6, settle: 0.8, habits: ['peck'], hops: true }, taken, rnd, land);
const crows = (round: Round, seed: number) => (rnd: () => number, land: Land, _h: Herd, taken: Taken): Brain => {
  const roofs = (land.roofs?.() ?? []).filter((p) => Math.hypot(p.x - round.x, p.z - round.z) < 60);
  return new Bird({ perches: [...roofs, ...spots(land, round.x, round.z, round.r, 14, seed)], round, shy: 6, speed: 7.4, air: [12, 34], rest: [16, 60], stroll: 0.26, rise: 0.8, settle: 1, habits: ['peck'] }, taken, rnd, land);
};
/** Herons and cranes stand in the shallows, step slowly, strike; and go up on wide wings. */
const waders = (round: Round, reach: number, seed: number) => (rnd: () => number, land: Land, _h: Herd, taken: Taken): Brain =>
  new Bird({ perches: spots(land, round.x, round.z, reach, 22, seed, 'wade'), round, shy: 9, speed: 7.6, air: [16, 30], rest: [60, 170], stroll: 0.26, rise: 0.9, settle: 1, habits: ['peck', 'idle'], wet: 'wade' }, taken, rnd, land);
const swimmers = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 4, bulk: 0.7, wary: 0, watch: 'float', flight: 9, wet: 'swim', walk: { clip: 'paddle', speed: 0.55 }, run: { clip: 'paddle', speed: 1.7, quick: 1.6 },
  rests: [{ clip: 'float', for: [5, 14], often: 4 }, { clip: 'dabble', for: [3.8, 8], often: 2 }],
});
const hares = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 6, bulk: 0.4, wary: 2, watch: 'alert', flight: 16, pet: { tame: false, reach: 0.72, clip: 'idle' }, walk: { clip: 'walk', speed: 0.6 }, run: { clip: 'run', speed: 5.2, quick: 1.45 },
  rests: [{ clip: 'graze', for: [4, 12], often: 5 }, { clip: 'idle', for: [3, 8], often: 3 }, { clip: 'wash', for: [2, 6], often: 1.2 }, { clip: 'alert', for: [2, 4], often: 0.8 }, { clip: 'sleep', for: [12, 30], often: 0.8 }],
});
const deer = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 10, bulk: 1.3, wary: 2, watch: 'idle', flight: 32, pet: { tame: false, reach: 1.45, clip: 'idle' }, walk: { clip: 'walk', speed: 1.0 }, run: { clip: 'run', speed: 7.4 },
  rests: [{ clip: 'graze', for: [7, 18], often: 5 }, { clip: 'idle', for: [4, 11], often: 3 }],
});
const wolves = (x: number, z: number, r: number): BeastWays => ({
  ...foxes(x, z, r), shy: 6, bulk: 1.1, pet: { tame: false, reach: 1.35, clip: 'sit' }, walk: { clip: 'walk', speed: 1.2 }, run: { clip: 'run', speed: 8.4 }, flight: 30,
  rests: [{ clip: 'idle', for: [4, 9], often: 3 }, { clip: 'sit', for: [8, 18], often: 3 }, { clip: 'sleep', for: [20, 45], often: 1.6 }, { clip: 'howl', for: [3.5, 4], often: 0.8 }, { clip: 'bow', for: [2, 3], often: 0.5 }],
});
const hens = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 1.8, bulk: 0.35, wary: 0, watch: 'idle', flight: 5, walk: { clip: 'walk', speed: 0.3 }, run: { clip: 'walk', speed: 1.9, quick: 0.42 },
  rests: [{ clip: 'peck', for: [3, 12], often: 5 }, { clip: 'idle', for: [2, 7], often: 2 }],
});
const crabs = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 2.6, bulk: 0.3, wary: 1.7, watch: 'alert', flight: 4.5, walk: { clip: 'walk', speed: 0.22 }, run: { clip: 'run', speed: 1.7, quick: 0.42 },
  rests: [{ clip: 'idle', for: [3, 10], often: 3 }, { clip: 'eat', for: [3, 9], often: 3 }],
});
const turtles = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 0, bulk: 0.8, wary: 0, watch: 'idle', flight: 3, walk: { clip: 'walk', speed: 0.13 }, run: { clip: 'walk', speed: 0.16 },
  rests: [{ clip: 'idle', for: [6, 14], often: 3 }, { clip: 'sleep', for: [15, 40], often: 2 }],
});
const whales = (round: Round) => (rnd: () => number, land: Land, _h: Herd, taken: Taken): Brain =>
  new Bird({ perches: [], round, shy: 0, speed: 4.2, air: [60, 90], rest: [0, 0], stroll: 0, rise: 1, settle: 1, nightly: true }, taken, rnd, land);
const skein = () => {
  const one = newSkein();
  let i = 0;
  return (rnd: () => number): Brain => new Passing(i++, one, rnd);
};
/** The strand by the pier: a spot some metres up from the water. */
const strand = (x: number, up: number): { x: number; z: number } => {
  let z = 700;
  while (inland(x, z) > up && z < 1150) z += 0.8;
  return { x, z };
};
const [SHORE_E, SHORE_W] = [strand(-8, 11), strand(-84, 14)];

const inCity = (f: number, s: number): { x: number; z: number } => {
  const [x, z] = onAxis(f, s);
  return { x, z };
};
const [MARKET, GATEWARD, CAFE, STALLS, NOBLES] = [inCity(330, 0), inCity(352, 2), inCity(322, 27), inCity(338, -27), inCity(-60, 150)];

export const GROUPS: Group[] = [
  { name: 'pier-gulls', kind: 'gull', coat: 'gull', count: 13, at: { x: PIER.x, z: PIER.z + 26, reach: 230 }, size: 0.4, brain: gulls([...PIER_POSTS, ...sand(PIER.x - 46, PIER.x + 46, 32, 11).filter((p) => Math.abs(p.x - PIER.x) > 3.5)], PIER.x, PIER.z + 34, 30) },
  { name: 'cape-gulls', kind: 'gull', coat: 'gull', count: 8, at: { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, reach: 230 }, size: 0.4, brain: gulls(sand(430, 570, 24, 12), LIGHTHOUSE.x, LIGHTHOUSE.z + 6, 26) },
  { name: 'peak-eagles', kind: 'eagle', coat: 'eagle', count: 3, at: { x: SKY_TEMPLE.x, z: SKY_TEMPLE.z, reach: 420 }, size: 0.42, brain: (rnd, land, _herd, taken) => new Bird({ perches: [], round: { ...EYRIE, y: 38 }, shy: 0, speed: 10, air: [30, 60], rest: [0, 0], stroll: 0, rise: 1, settle: 1 }, taken, rnd, land) },
  { name: 'ember-foxes', kind: 'fox', coat: 'red', count: 3, at: { x: 590, z: 262, reach: 150 }, size: 0.36, brain: beasts(foxes(590, 262, 22)) },
  { name: 'spirit-foxes', kind: 'fox', coat: 'spirit', count: 4, at: { x: -776, z: 74, reach: 120 }, size: 0.36, brain: beasts(foxes(-776, 74, 24)) },
  { name: 'arctic-foxes', kind: 'fox', coat: 'arctic', count: 3, at: { x: 732, z: -672, reach: 170 }, size: 0.36, brain: beasts(foxes(732, -672, 26)) },
  { name: 'village-cats', kind: 'cat', coat: 'tabby', count: 2, at: { x: 662, z: 190, reach: 110 }, size: 0.23, brain: beasts(pets(662, 190, 13, 2.4, 0.64)) },
  { name: 'village-cat', kind: 'cat', coat: 'smoke', count: 1, at: { x: 688, z: 202, reach: 110 }, size: 0.23, brain: beasts(pets(688, 202, 10, 2.4, 0.64)) },
  { name: 'village-dog', kind: 'dog', coat: 'shiba', count: 1, at: { x: 676, z: 196, reach: 110 }, size: 0.31, brain: beasts(pets(676, 196, 15, 2.9, 0.8)) },
  { name: 'meadow-horses', kind: 'horse', coat: 'bay', count: 4, at: { x: 118, z: 318, reach: 300 }, size: 0.98, brain: beasts(horses(118, 318, 24)) },
  { name: 'pale-horses', kind: 'horse', coat: 'cream', count: 3, at: { x: 96, z: 346, reach: 300 }, size: 0.98, brain: beasts(horses(96, 346, 20)) },
  // Halo Fields
  { name: 'field-rabbits', kind: 'rabbit', coat: 'hare', count: 6, at: { x: 30, z: 62, reach: 95 }, size: 0.42, brain: beasts(hares(30, 62, 20)) },
  { name: 'field-birds', kind: 'songbird', coat: 'bluebird', count: 9, at: { x: 6, z: 32, reach: 100 }, size: 0.27, brain: singers({ x: 6, z: 32, r: 20, y: 7 }, 21) },
  { name: 'wood-does', kind: 'doe', coat: 'deer', count: 4, at: { x: -84, z: 62, reach: 190 }, size: 0.72, brain: beasts(deer(-84, 62, 20)) },
  { name: 'wood-stag', kind: 'deer', coat: 'deer', count: 1, at: { x: -84, z: 62, reach: 190 }, size: 0.84, brain: beasts(deer(-88, 66, 16)) },
  { name: 'pond-ducks', kind: 'duck', coat: 'duck', count: 3, at: { x: 49, z: -13, reach: 100 }, size: 0.42, brain: beasts(swimmers(49, -13, 9)) },
  { name: 'pond-drake', kind: 'duck', coat: 'mallard', count: 2, at: { x: 49, z: -13, reach: 100 }, size: 0.44, brain: beasts(swimmers(49, -13, 9)) },
  // Lastlight and the Long Green (#233)
  { name: 'town-cats', kind: 'cat', coat: 'tabby', count: 2, at: { x: TOWN.x - 14, z: TOWN.z + 8, reach: 120 }, size: 0.23, brain: beasts(pets(TOWN.x - 14, TOWN.z + 8, 12, 2.4, 0.64)) },
  { name: 'town-cat', kind: 'cat', coat: 'smoke', count: 2, at: { x: TOWN.x + 15, z: TOWN.z - 6, reach: 120 }, size: 0.23, brain: beasts(pets(TOWN.x + 15, TOWN.z - 6, 12, 2.4, 0.64)) },
  { name: 'town-dogs', kind: 'dog', coat: 'shiba', count: 2, at: { x: TOWN.x + 4, z: TOWN.z + 13, reach: 120 }, size: 0.31, brain: beasts(pets(TOWN.x + 4, TOWN.z + 13, 16, 2.9, 0.8)) },
  { name: 'town-birds', kind: 'songbird', coat: 'bluebird', count: 9, at: { x: TOWN.x, z: TOWN.z - 30, reach: 110 }, size: 0.27, brain: singers({ x: TOWN.x, z: TOWN.z - 30, r: 22, y: 9 }, 51) },
  { name: 'green-does', kind: 'doe', coat: 'deer', count: 5, at: { x: 62, z: 372, reach: 230 }, size: 0.72, brain: beasts(deer(62, 372, 26)) },
  { name: 'green-stag', kind: 'deer', coat: 'deer', count: 1, at: { x: 66, z: 368, reach: 230 }, size: 0.84, brain: beasts(deer(66, 368, 20)) },
  { name: 'mirror-ducks', kind: 'duck', coat: 'mallard', count: 4, at: { x: MIRROR.x, z: MIRROR.z, reach: 130 }, size: 0.44, brain: beasts(swimmers(MIRROR.x, MIRROR.z, 18)) },
  // Caldrath (#274): doves on the squares, dogs and cats that belong to the shops.
  { name: 'market-doves', kind: 'songbird', coat: 'dove', count: 16, at: { ...MARKET, reach: 95 }, size: 0.36, brain: singers({ ...MARKET, r: 20, y: 13 }, 61) },
  { name: 'market-dogs', kind: 'dog', coat: 'shiba', count: 2, at: { ...MARKET, reach: 110 }, size: 0.33, brain: beasts(pets(MARKET.x, MARKET.z, 11, 2.9, 0.8)) },
  { name: 'market-collies', kind: 'dog', coat: 'collie', count: 2, at: { ...MARKET, reach: 110 }, size: 0.42, brain: beasts(pets(GATEWARD.x, GATEWARD.z, 12, 3.1, 0.95)) },
  { name: 'market-cats', kind: 'cat', coat: 'smoke', count: 3, at: { ...MARKET, reach: 95 }, size: 0.23, brain: beasts(pets(CAFE.x, CAFE.z, 13, 2.4, 0.64)) },
  { name: 'market-ginger', kind: 'cat', coat: 'tabby', count: 2, at: { ...MARKET, reach: 95 }, size: 0.23, brain: beasts(pets(STALLS.x, STALLS.z, 13, 2.4, 0.64)) },
  { name: 'nobles-doves', kind: 'songbird', coat: 'dove', count: 9, at: { ...NOBLES, reach: 85 }, size: 0.36, brain: singers({ ...NOBLES, r: 18, y: 12 }, 62) },
  // Flower Hills
  { name: 'flower-rabbits', kind: 'rabbit', coat: 'hare', count: 6, at: { x: -470, z: 520, reach: 95 }, size: 0.42, brain: beasts(hares(-470, 520, 24)) },
  { name: 'flower-birds', kind: 'songbird', coat: 'finch', count: 9, at: { x: -452, z: 508, reach: 100 }, size: 0.26, brain: singers({ x: -452, z: 508, r: 22, y: 7 }, 22) },
  { name: 'flower-does', kind: 'doe', coat: 'deer', count: 4, at: { x: -432, z: 446, reach: 190 }, size: 0.72, brain: beasts(deer(-432, 446, 24)) },
  // Glasswater
  { name: 'lake-herons', kind: 'heron', coat: 'heron', count: 3, at: { x: -60, z: -552, reach: 170 }, size: 0.62, brain: waders({ x: -60, z: -585, r: 34, y: 12 }, 44, 23) },
  { name: 'lake-cranes', kind: 'heron', coat: 'crane', count: 4, at: { x: -76, z: -575, reach: 190 }, size: 0.68, brain: waders({ x: -76, z: -590, r: 38, y: 15 }, 36, 24) },
  { name: 'lake-ducks', kind: 'duck', coat: 'duck', count: 5, at: { x: -58, z: -566, reach: 120 }, size: 0.42, brain: beasts(swimmers(-58, -566, 20)) },
  { name: 'lake-drakes', kind: 'duck', coat: 'mallard', count: 4, at: { x: -58, z: -566, reach: 120 }, size: 0.44, brain: beasts(swimmers(-54, -568, 20)) },
  { name: 'lake-birds', kind: 'songbird', coat: 'bluebird', count: 7, at: { x: -70, z: -538, reach: 100 }, size: 0.27, brain: singers({ x: -70, z: -532, r: 18, y: 7 }, 25) },
  // Emberwick
  { name: 'village-hens', kind: 'chicken', coat: 'hen', count: 4, at: { x: 676, z: 206, reach: 100 }, size: 0.46, brain: beasts(hens(676, 206, 8)) },
  { name: 'village-white-hens', kind: 'chicken', coat: 'whitehen', count: 3, at: { x: 676, z: 206, reach: 100 }, size: 0.46, brain: beasts(hens(674, 208, 8)) },
  { name: 'village-crows', kind: 'crow', coat: 'crow', count: 7, at: { x: 670, z: 195, reach: 150 }, size: 0.42, brain: crows({ x: 670, z: 195, r: 28, y: 14 }, 26) },
  // Pale Steppe
  { name: 'steppe-hares', kind: 'rabbit', coat: 'snow', count: 6, at: { x: 752, z: -700, reach: 95 }, size: 0.45, brain: beasts(hares(752, -700, 26)) },
  { name: 'steppe-wolves', kind: 'wolf', coat: 'wolf', count: 4, at: { x: 766, z: -734, reach: 190 }, size: 0.6, brain: beasts(wolves(766, -734, 17)) },
  { name: 'steppe-herd', kind: 'deer', coat: 'pale', count: 3, at: { x: 872, z: -746, reach: 260 }, size: 0.88, brain: beasts(deer(872, -746, 22)) },
  { name: 'steppe-herd-does', kind: 'doe', coat: 'pale', count: 6, at: { x: 872, z: -746, reach: 260 }, size: 0.78, brain: beasts(deer(870, -744, 26)) },
  // The Beach
  { name: 'beach-crabs', kind: 'crab', coat: 'crab', count: 9, at: { ...SHORE_E, reach: 70 }, size: 0.17, sideways: true, brain: beasts(crabs(SHORE_E.x, SHORE_E.z, 13)) },
  { name: 'beach-turtles', kind: 'turtle', coat: 'turtle', count: 3, at: { ...SHORE_W, reach: 110 }, size: 0.62, brain: beasts(turtles(SHORE_W.x, SHORE_W.z, 12)) },
  { name: 'sea-whale', kind: 'whale', coat: 'whale', count: 1, at: { x: PIER.x + 60, z: PIER.z + 330, reach: 900 }, size: 3.6, brain: whales({ x: PIER.x + 60, z: PIER.z + 330, r: 90, y: -0.9 }) },
  // Over all: a sky whale round the peaks, and cranes that pass by.
  { name: 'sky-whale', kind: 'whale', coat: 'whale', count: 1, at: { x: SKY_TEMPLE.x, z: SKY_TEMPLE.z, reach: 1100 }, size: 7, brain: whales({ x: SKY_TEMPLE.x + 90, z: SKY_TEMPLE.z + 120, r: 170, y: 88 }) },
  { name: 'cranes', kind: 'heron', coat: 'crane', count: 9, at: { x: 0, z: 0, reach: Infinity }, size: 0.7, brain: skein() },
];

/** Who calls out, how often at the most (s), and from how far it carries (m). */
const VOICES: Partial<Record<CreatureKind, [every: number, far: number]>> = { duck: [9, 40], crow: [11, 70], chicken: [8, 30], songbird: [7, 45], wolf: [1, 160], heron: [16, 70], whale: [38, 420], deer: [40, 60] };

interface Living {
  group: Group;
  herd: Herd;
  brains: Brain[];
  /** Which of the group each one is: the tamed ones move to the front of the draw. */
  ids: number[];
  tamed: number;
}

/** Companions wait in Emberwick, on open ground round the square (#148). */
const HEARTH = { x: 670, z: 195 };

export class Creatures {
  readonly group = new THREE.Group();
  private readonly living: Living[] = [];
  private readonly stir: Stir = { x: 0, y: 0, z: 0, speed: 0, bang: null };
  private started = false;

  constructor(models: ReadonlyMap<CreatureKind, GLTF>, private readonly land: Land) {
    this.group.name = 'creatures';
    GROUPS.forEach((group, k) => {
      const model = models.get(group.kind);
      if (!model) return;
      const rnd = mulberry32(1400 + k * 97);
      const herd = new Herd(group.name, model, COATS[group.coat], Array.from({ length: group.count }, () => group.size * (0.9 + rnd() * 0.2)), CARRY[group.kind], group.sideways);
      const taken: Taken = new Set();
      const brains = Array.from({ length: group.count }, () => group.brain(rnd, land, herd, taken));
      brains.forEach((b, i) => herd.set(i, b.body, 0));
      herd.show(0);
      this.group.add(herd.mesh);
      this.living.push({ group, herd, brains, ids: brains.map((_, i) => i), tamed: 0 });
    });
  }

  /** Something loud happened: whoever is near makes off. */
  scare(x: number, z: number): void {
    this.stir.bang = { x, z, age: 0 };
  }

  /** A call to be heard now, if any: taken once by who plays it. */
  heard: { kind: CreatureKind; x: number; y: number; z: number } | null = null;
  private readonly quiet = new Map<CreatureKind, number>();

  private listen(dt: number, night: number): void {
    for (const [kind, [every, far]] of Object.entries(VOICES) as Array<[CreatureKind, [number, number]]>) {
      const left = (this.quiet.get(kind) ?? every * Math.random()) - dt;
      this.quiet.set(kind, left);
      if (left > 0 || this.heard) continue;
      this.quiet.set(kind, every * (0.6 + 0.9 * Math.random()));
      if (night > 0.6 && (kind === 'songbird' || kind === 'chicken' || kind === 'duck')) continue;
      for (const { group, herd, brains } of this.living) {
        if (group.kind !== kind || !herd.awake) continue;
        const near = brains.filter(({ body: b }) => b.y > -400 && Math.hypot(b.x - this.stir.x, b.y - this.stir.y, b.z - this.stir.z) < far && (kind !== 'wolf' || b.clip === 'howl'));
        if (near.length === 0) continue;
        const { x, y, z } = near[Math.floor(Math.random() * near.length)].body;
        this.heard = { kind, x, y: y + 0.5, z };
        if (kind === 'wolf') this.quiet.set(kind, 9);
        break;
      }
    }
  }

  update(dt: number, hero: THREE.Vector3, eye: THREE.Vector3 = hero, night = 0): void {
    const { stir } = this;
    const moved = Math.hypot(hero.x - stir.x, hero.z - stir.z);
    // Carried here, not run.
    const speed = dt > 0 && this.started && moved < 3 ? moved / dt : 0;
    stir.speed += (speed - stir.speed) * Math.min(1, dt * 6);
    stir.x = hero.x;
    stir.y = hero.y;
    stir.z = hero.z;
    this.started = true;
    stir.dark = night;
    this.listen(dt, night);
    if (stir.bang && (stir.bang.age += dt) > 2) stir.bang = null;
    for (const one of this.living) {
      const { group, herd, tamed } = one;
      const on = Math.hypot(group.at.x - hero.x, group.at.z - hero.z) < group.at.reach;
      herd.show(on ? one.brains.length : tamed);
      if (!on && tamed === 0) continue;
      const brains = on ? one.brains : one.brains.slice(0, tamed);
      for (let i = 0; i < tamed; i++) this.lead(brains[i] as Beast, dt);
      // One at a time goes up to whoever waits.
      let guest = brains.find((b) => b instanceof Beast && b.visiting);
      for (let i = 0; i < brains.length; i++) {
        const one = brains[i];
        if (one instanceof Beast) one.held = guest !== undefined && guest !== one;
        one.update(Math.min(dt, 0.1), stir, this.land);
        if (!guest && one instanceof Beast && one.visiting) guest = one;
        herd.set(i, brains[i].body, dt);
      }
    }
  }

  /** Right before the picture is drawn (#238). */
  draw(eye: THREE.Vector3): void {
    for (const { herd } of this.living) if (herd.awake) herd.draw(eye, inView);
  }

  /** One sent home goes there once it is out of sight. */
  private lead(one: Beast, dt: number): void {
    const { master, body } = one;
    if (!master || master.order !== 'home' || Math.hypot(body.x - master.home.x, body.z - master.home.z) < 55) return;
    const away = (this.leaving.get(one) ?? 0) + dt;
    this.leaving.set(one, away);
    if (away < 5) return;
    this.leaving.delete(one);
    one.place(master.home.x, master.home.z, this.land);
    one.obey('home');
  }

  private readonly leaving = new Map<Beast, number>();

  /** This animal of that group is tamed. False: there is no such one, or it is already. */
  tame(name: string, id: number, order: Order, place: number, there = false): Beast | null {
    const one = this.living.find((l) => l.group.name === name);
    const i = one ? one.ids.indexOf(id) : -1;
    if (!one || i < one.tamed) return null;
    const { brains, ids, herd } = one;
    const j = one.tamed++;
    [brains[i], brains[j]] = [brains[j], brains[i]];
    [ids[i], ids[j]] = [ids[j], ids[i]];
    herd.swap(i, j);
    const beast = brains[j] as Beast;
    const home = this.hearth(place + name.length * 7 + id);
    beast.tame({ order, home, place });
    if (there && order === 'home') beast.place(home.x, home.z, this.land);
    return beast;
  }

  private hearth(seed: number): { x: number; z: number; r: number } {
    const rnd = mulberry32(5000 + seed);
    for (let k = 0; k < 200; k++) {
      const a = rnd() * Math.PI * 2;
      const d = 9 + rnd() * 17;
      const [x, z] = [HEARTH.x + Math.cos(a) * d, HEARTH.z + Math.sin(a) * d];
      if (room(this.land, x, z, 1.9)) return { x, z, r: 6 };
    }
    return { ...HEARTH, r: 8 };
  }

  /** Every tamed one is wild again, as at the start of a journey. */
  untame(): void {
    for (const one of this.living) {
      for (let i = 0; i < one.tamed; i++) (one.brains[i] as Beast).free(this.land);
      one.tamed = 0;
    }
    this.leaving.clear();
  }

  /** Follow, or go home. */
  order(beast: Beast, order: Order, place: number): void {
    if (!beast.master) return;
    beast.master.place = place;
    beast.obey(order);
    if (order === 'home') beast.depart(this.land, this.stir);
  }

  /** Which one of which group this is. */
  idOf(beast: Beast): { group: string; index: number; kind: CreatureKind } | null {
    for (const { group, brains, ids } of this.living) {
      const i = brains.indexOf(beast);
      if (i >= 0) return { group: group.name, index: ids[i], kind: group.kind };
    }
    return null;
  }

  /** Where the bodies near the hero are, into a list of the caller's. */
  bodies(into: Array<{ x: number; y: number; z: number }>): void {
    for (const { herd, brains } of this.living) if (herd.awake) for (const { body } of brains) into.push(body);
  }

  /** The nearest one that would be petted, if any (#148). */
  willing(): { kind: CreatureKind; x: number; y: number; z: number; brain: Beast } | null {
    let best: ReturnType<Creatures['willing']> = null;
    let near = Infinity;
    for (const { group, herd, brains } of this.living) {
      if (!herd.awake) continue;
      for (const brain of brains) {
        if (!(brain instanceof Beast) || !brain.willing(this.stir)) continue;
        const { x, y, z } = brain.body;
        // A wild one that lets you near comes before those that always do.
        const d = Math.hypot(x - this.stir.x, z - this.stir.z) + (brain.master ? 2 : 0);
        if (d < near) [near, best] = [d, { kind: group.kind, x, y, z, brain }];
      }
    }
    return best;
  }

  /** Those that may be petted, near or not: for a click on one of them (#244). */
  pettable(visit: (x: number, y: number, z: number) => void): void {
    for (const { group, herd, brains } of this.living) {
      if (!herd.awake || !CROWN[group.kind]) continue;
      for (const brain of brains) if (brain instanceof Beast) visit(brain.body.x, brain.body.y, brain.body.z);
    }
  }

  /** The stroke over the head of the one with this brain, in the world. False: it has moved on. */
  crown(brain: Beast, from: THREE.Vector3, to: THREE.Vector3): boolean {
    for (const { group, herd, brains } of this.living) {
      const i = brains.indexOf(brain);
      const line = CROWN[group.kind];
      if (i < 0 || !line || !herd.awake) continue;
      herd.locate(i, 'head', line[0], from);
      herd.locate(i, 'head', line[1], to);
      return brain.settled;
    }
    return false;
  }

  /** Debug and checks: who is where, doing what. */
  list(): Array<{ group: string; x: number; y: number; z: number; yaw: number; clip: string; state: string; visible: boolean }> {
    return this.living.flatMap(({ group, herd, brains }) => brains.map((b) => ({ group: group.name, x: b.body.x, y: b.body.y, z: b.body.z, yaw: b.body.yaw, clip: b.body.clip, state: (b as Bird | Beast | Passing).state, visible: herd.awake })));
  }

  dispose(): void {
    for (const { herd } of this.living) herd.dispose();
    this.group.clear();
  }
}
