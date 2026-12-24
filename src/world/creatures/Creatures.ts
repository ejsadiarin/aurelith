import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../noise';
import { inland } from '../atlas';
import { LIGHTHOUSE, PIER, PILLARS, SKY_TEMPLE } from '../anime/sites';
import { Beast, Bird, type BeastWays, type BirdWays, type Brain, type Land, type Perch, type Stir, type Taken } from './brain';
import { Herd, type Coat } from './Herd';

/** Life that belongs to its place (#140). Nothing here can be hurt, blocks a step or takes a skill. */
export type CreatureKind = 'gull' | 'eagle' | 'fox' | 'cat' | 'dog' | 'horse';

/** Coats: base, points, belly, marking, eyes, and how long the fur is. */
const COATS = {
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
} satisfies Record<string, Coat>;

/** Where a hand strokes the head, on the body at rest: from … to (#148). */
const CROWN: Partial<Record<CreatureKind, readonly [THREE.Vector3, THREE.Vector3]>> = {
  cat: [new THREE.Vector3(0, 1.61, 1.19), new THREE.Vector3(0, 1.65, 0.96)],
  dog: [new THREE.Vector3(0, 1.62, 1.16), new THREE.Vector3(0, 1.65, 0.92)],
  fox: [new THREE.Vector3(0, 1.58, 1.16), new THREE.Vector3(0, 1.61, 0.92)],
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
      const herd = new Herd(group.name, model, COATS[group.coat], Array.from({ length: group.count }, () => group.size * (0.9 + rnd() * 0.2)), CARRY[group.kind]);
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

  update(dt: number, hero: THREE.Vector3, eye: THREE.Vector3 = hero): void {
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
      // One at a time goes up to whoever waits.
      let guest = brains.find((b) => b instanceof Beast && b.visiting);
      for (let i = 0; i < brains.length; i++) {
        const one = brains[i];
        if (one instanceof Beast) one.held = guest !== undefined && guest !== one;
        one.update(Math.min(dt, 0.1), stir, this.land);
        if (!guest && one instanceof Beast && one.visiting) guest = one;
        herd.set(i, brains[i].body, dt);
      }
      herd.near(eye, brains);
      herd.commit();
    }
  }

  /** The nearest one that would be petted, if any (#148). */
  willing(): { kind: CreatureKind; x: number; y: number; z: number; brain: Beast } | null {
    let best: ReturnType<Creatures['willing']> = null;
    let near = Infinity;
    for (const { group, herd, brains } of this.living) {
      if (!herd.mesh.visible) continue;
      for (const brain of brains) {
        if (!(brain instanceof Beast) || !brain.willing(this.stir)) continue;
        const { x, y, z } = brain.body;
        const d = Math.hypot(x - this.stir.x, z - this.stir.z);
        if (d < near) [near, best] = [d, { kind: group.kind, x, y, z, brain }];
      }
    }
    return best;
  }

  /** The stroke over the head of the one with this brain, in the world. False: it has moved on. */
  crown(brain: Beast, from: THREE.Vector3, to: THREE.Vector3): boolean {
    for (const { group, herd, brains } of this.living) {
      const i = brains.indexOf(brain);
      const line = CROWN[group.kind];
      if (i < 0 || !line || !herd.mesh.visible) continue;
      herd.locate(i, 'head', line[0], from);
      herd.locate(i, 'head', line[1], to);
      return brain.settled;
    }
    return false;
  }

  /** Debug and checks: who is where, doing what. */
  list(): Array<{ group: string; x: number; y: number; z: number; yaw: number; clip: string; state: string; visible: boolean }> {
    return this.living.flatMap(({ group, herd, brains }) => brains.map((b) => ({ group: group.name, x: b.body.x, y: b.body.y, z: b.body.z, yaw: b.body.yaw, clip: b.body.clip, state: (b as Bird | Beast).state, visible: herd.mesh.visible })));
  }

  dispose(): void {
    for (const { herd } of this.living) herd.dispose();
    this.group.clear();
  }
}
