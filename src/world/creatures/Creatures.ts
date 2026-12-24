import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../noise';
import { inland } from '../atlas';
import { LIGHTHOUSE, PIER, PILLARS, SKY_TEMPLE } from '../anime/sites';
import { Beast, Bird, type BeastWays, type BirdWays, type Brain, type Land, type Perch, type Stir, type Taken } from './brain';
import { Herd } from './Herd';

/** Life that belongs to its place (#140). Nothing here can be hurt, blocks a step or takes a skill. */
export type CreatureKind = 'gull' | 'eagle' | 'fox' | 'cat' | 'dog' | 'horse';

/** Coats: a colour per key of the body (`KINDS` in scripts/assets/build-creatures.ts). */
const COATS = {
  gull: [0xfbf6ee, 0xf2a53c, 0xaab6cc, 0x2c3044, 0xe0643a, 0x6f7c98, 0xc98a34],
  eagle: [0x6b4432, 0xf6ecdc, 0x9a6a42, 0xf0ac3c, 0xe58a5a, 0x2a2028],
  red: [0xe2792f, 0x4a2c2c, 0xfff1dc, 0x241c28, 0xb85a26],
  arctic: [0xf2f6ff, 0xb9c8e6, 0xffffff, 0x232c4c, 0xd6e2f6],
  spirit: [0x7fdcd8, 0x3f8fc0, 0xe6fff8, 0x123a5e, 0xa8f0e4],
  tabby: [0xd98c46, 0xf5cf94, 0xd98a94, 0xfff4e2, 0x2c2028],
  smoke: [0x59607a, 0x8c94ac, 0xc98a9a, 0xe8e6f0, 0x20202e],
  shiba: [0xf6dfc0, 0xc4703a, 0x2e2630, 0xa86444, 0xd98c4c],
  bay: [0x8a4f30, 0xb9774a, 0x2a1e28, 0x4a3030, 0x5e3628, 0x7a4038, 0xb0685a],
  cream: [0xe6cfa6, 0xf4e6c8, 0xfff8ea, 0x8a7460, 0xc9ab82, 0xb07a6a, 0xd09a8a],
} as const;

interface Group {
  name: string;
  kind: CreatureKind;
  coat: keyof typeof COATS;
  count: number;
  /** Where they are cared about, and from how far (m). */
  at: { x: number; z: number; reach: number };
  size: number;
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
  ...FOXY, home: { x, z, r }, shy: 7, bulk: 0.7,
  rests: [{ clip: 'idle', for: [3, 7], often: 3 }, { clip: 'sit', for: [6, 14], often: 3 }, { clip: 'sleep', for: [16, 40], often: 1.4 }, { clip: 'scratch', for: [2.4, 3.4], often: 1 }, { clip: 'bow', for: [2, 3], often: 0.5 }],
});
const pets = (x: number, z: number, r: number, run: number): BeastWays => ({
  ...foxes(x, z, r), onRoads: true, shy: 1.6, wary: 3, watch: 'sit', flight: 7, run: { clip: 'trot', speed: run },
});
const horses = (x: number, z: number, r: number): BeastWays => ({
  home: { x, z, r }, shy: 8, bulk: 1.7, wary: 1.8, watch: 'idle', flight: 34, walk: { clip: 'walk', speed: 1.25 }, run: { clip: 'run', speed: 8.4 },
  rests: [{ clip: 'graze', for: [8, 22], often: 5 }, { clip: 'idle', for: [4, 10], often: 2 }],
});

export const GROUPS: Group[] = [
  { name: 'pier-gulls', kind: 'gull', coat: 'gull', count: 13, at: { x: PIER.x, z: PIER.z + 26, reach: 230 }, size: 0.4, brain: gulls([...PIER_POSTS, ...sand(PIER.x - 46, PIER.x + 46, 32, 11).filter((p) => Math.abs(p.x - PIER.x) > 3.5)], PIER.x, PIER.z + 34, 30) },
  { name: 'cape-gulls', kind: 'gull', coat: 'gull', count: 8, at: { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, reach: 230 }, size: 0.4, brain: gulls(sand(430, 570, 24, 12), LIGHTHOUSE.x, LIGHTHOUSE.z + 6, 26) },
  { name: 'peak-eagles', kind: 'eagle', coat: 'eagle', count: 3, at: { x: SKY_TEMPLE.x, z: SKY_TEMPLE.z, reach: 420 }, size: 0.42, brain: (rnd, land, _herd, taken) => new Bird({ perches: [], round: { ...EYRIE, y: 38 }, shy: 0, speed: 10, air: [30, 60], rest: [0, 0], stroll: 0, rise: 1, settle: 1 }, taken, rnd, land) },
  { name: 'ember-foxes', kind: 'fox', coat: 'red', count: 3, at: { x: 590, z: 262, reach: 150 }, size: 0.36, brain: beasts(foxes(590, 262, 22)) },
  { name: 'spirit-foxes', kind: 'fox', coat: 'spirit', count: 4, at: { x: -776, z: 74, reach: 120 }, size: 0.36, brain: beasts(foxes(-776, 74, 24)) },
  { name: 'arctic-foxes', kind: 'fox', coat: 'arctic', count: 3, at: { x: 732, z: -672, reach: 170 }, size: 0.36, brain: beasts(foxes(732, -672, 26)) },
  { name: 'village-cats', kind: 'cat', coat: 'tabby', count: 2, at: { x: 662, z: 190, reach: 110 }, size: 0.23, brain: beasts(pets(662, 190, 13, 2.4)) },
  { name: 'village-cat', kind: 'cat', coat: 'smoke', count: 1, at: { x: 688, z: 202, reach: 110 }, size: 0.23, brain: beasts(pets(688, 202, 10, 2.4)) },
  { name: 'village-dog', kind: 'dog', coat: 'shiba', count: 1, at: { x: 676, z: 196, reach: 110 }, size: 0.34, brain: beasts(pets(676, 196, 15, 2.9)) },
  { name: 'meadow-horses', kind: 'horse', coat: 'bay', count: 4, at: { x: 118, z: 318, reach: 300 }, size: 0.98, brain: beasts(horses(118, 318, 24)) },
  { name: 'pale-horses', kind: 'horse', coat: 'cream', count: 3, at: { x: 96, z: 346, reach: 300 }, size: 0.98, brain: beasts(horses(96, 346, 20)) },
];

interface Living {
  group: Group;
  herd: Herd;
  brains: Brain[];
}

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
      const herd = new Herd(group.name, model, COATS[group.coat], Array.from({ length: group.count }, () => group.size * (0.9 + rnd() * 0.2)));
      const taken: Taken = new Set();
      const brains = Array.from({ length: group.count }, () => group.brain(rnd, land, herd, taken));
      brains.forEach((b, i) => herd.set(i, b.body, 0));
      herd.commit();
      this.group.add(herd.mesh);
      this.living.push({ group, herd, brains });
    });
  }

  /** Something loud happened: whoever is near makes off. */
  scare(x: number, z: number): void {
    this.stir.bang = { x, z, age: 0 };
  }

  update(dt: number, hero: THREE.Vector3): void {
    const { stir } = this;
    const moved = Math.hypot(hero.x - stir.x, hero.z - stir.z);
    // Carried here, not run.
    const speed = dt > 0 && this.started && moved < 3 ? moved / dt : 0;
    stir.speed += (speed - stir.speed) * Math.min(1, dt * 6);
    stir.x = hero.x;
    stir.y = hero.y;
    stir.z = hero.z;
    this.started = true;
    if (stir.bang && (stir.bang.age += dt) > 2) stir.bang = null;
    for (const { group, herd, brains } of this.living) {
      const on = Math.hypot(group.at.x - hero.x, group.at.z - hero.z) < group.at.reach;
      herd.mesh.visible = on;
      if (!on) continue;
      for (let i = 0; i < brains.length; i++) {
        brains[i].update(Math.min(dt, 0.1), stir, this.land);
        herd.set(i, brains[i].body, dt);
      }
      herd.commit();
    }
  }

  /** Debug and checks: who is where, doing what. */
  list(): Array<{ group: string; x: number; y: number; z: number; clip: string; state: string; visible: boolean }> {
    return this.living.flatMap(({ group, herd, brains }) => brains.map((b) => ({ group: group.name, x: b.body.x, y: b.body.y, z: b.body.z, clip: b.body.clip, state: (b as Bird | Beast).state, visible: herd.mesh.visible })));
  }

  dispose(): void {
    for (const { herd } of this.living) herd.dispose();
    this.group.clear();
  }
}
