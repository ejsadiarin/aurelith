import * as THREE from 'three';
import { PAL } from '../palette';
import { MeshBuilder, trs } from '../geometry';
import { damp, mulberry32, TAU } from '../noise';
import { EMBER_SHELF } from '../Terrain';
import type { Placement } from '../Destruction';
import type { VillageKind } from './prefabs';

/**
 * Emberwick (#24): a village on the south-east shelf of the outer lands.
 * The main street carries Ember Lane east over the brook bridge to a square
 * with the well and the market; cottages face the street, the inn and the
 * chapel face the square, the watchtower guards the north-west and the
 * windmill turns on the south-east rise.
 */
export const EMBERWICK = {
  x: EMBER_SHELF.x,
  z: EMBER_SHELF.z,
  /** Everything the village owns (restore, alarms, the raid). */
  radius: 58,
  /** The well in the square: "Village Restoration" is offered here. */
  well: { x: EMBER_SHELF.x, z: EMBER_SHELF.z },
} as const;

type Local = [kind: VillageKind, variant: number, dx: number, dz: number, scale: number, yaw: number | 'face'];

/** Where the market stalls stand (#148: they have food for animals). */
export const stalls = (): Array<{ x: number; z: number }> => LAYOUT.filter(([kind]) => kind === 'stall').map(([, , dx, dz]) => ({ x: EMBERWICK.x + dx, z: EMBERWICK.z + dz }));

/** Relative to the square; `'face'` turns the front door (+z) toward the street or the square. */
const LAYOUT: Local[] = [
  ['well', 0, 0, 0, 1, 0.3],
  // Market around the square.
  ['stall', 0, -6, -5.5, 1, 'face'],
  ['stall', 1, 6.5, -5, 1, 'face'],
  ['stall', 2, 6, 6, 1, 'face'],
  ['lantern', 0, -8.5, 3, 1, 0],
  ['lantern', 0, 9.5, 2.6, 1, Math.PI],
  ['barrel', 0, -7.4, -8.2, 1, 0],
  ['barrel', 0, -6.4, -8.8, 1, 1],
  ['crate', 0, 8.4, -7.6, 1, 0.4],
  ['crate', 0, 9.2, 8.2, 1, 1.2],
  // North of the square: the inn; east: the chapel.
  ['inn', 0, 1, -15, 1, 'face'],
  ['barrel', 0, 7.2, -11.2, 1, 0],
  ['crate', 0, -5.6, -11.6, 1, 0.2],
  ['chapel', 0, 27, -12, 1, 'face'],
  // Cottages along the main street.
  ['cottage', 0, -26, -10, 1, 'face'],
  ['cottage', 1, -15, -11, 1, 'face'],
  ['cottage', 2, -24, 11, 1, 'face'],
  ['cottage', 0, -12, 12, 0.95, 'face'],
  ['cottage', 1, 0, 14, 1, 'face'],
  ['cottage', 0, 13, 13, 1.05, 'face'],
  ['cottage', 2, 27, 12, 1, 'face'],
  ['cottage', 1, 15, -27, 1, 'face'],
  ['cottage', 0, -10, -28, 1, 'face'],
  ['cottage', 2, -26, -28, 1, 'face'],
  ['cottage', 0, 39, 2, 0.95, 'face'],
  ['cottage', 1, -2, 30, 1, 'face'],
  // Street lanterns, carts.
  ['lantern', 0, -20, -3.2, 1, 0],
  ['lantern', 0, -32, 3.2, 1, Math.PI],
  ['lantern', 0, 18, -3.2, 1, 0],
  ['lantern', 0, 30, 3.2, 1, Math.PI],
  ['cart', 0, -31, -4.5, 1, 1.4],
  ['cart', 0, 20, 5.5, 1, -0.9],
  ['barrel', 0, -18, 6, 1, 0],
  ['crate', 0, 21, -6.2, 1, 0.7],
  // The watchtower, the windmill and its fenced yard, the brook bridge.
  ['tower', 0, -31, -25, 1, 0.6],
  ['windmill', 0, 30, 32, 1, -2.4],
  ['fence', 0, 22, 25, 1, 0.3],
  ['fence', 0, 36, 24, 1, -0.5],
  ['fence', 0, 40, 38, 1, 1.4],
  ['fence', 0, 21.5, 37, 1, 1.75],
  ['fence', 0, -38, 18, 1, 0.1],
  ['fence', 0, -33.5, 20, 1, 0.5],
  ['bridge', 0, -37, 0, 1, Math.PI / 2],
];

/** Every Emberwick prop as a valley placement (seeds 2400+). */
export function emberwickPlacements(): Placement[] {
  return LAYOUT.map(([kind, variant, dx, dz, scale, yaw], i) => {
    let ry: number;
    if (yaw === 'face') {
      // Inn and chapel face the square; cottages face the main street (z = 0).
      const square = kind === 'inn' || kind === 'chapel' || kind === 'stall';
      const tx = square ? 0 : dx;
      const tz = square ? 0 : Math.abs(dz) < 4 ? dz - Math.sign(dx || 1) * 6 : 0;
      ry = Math.atan2(tx - dx, tz - dz);
    } else ry = yaw;
    return { kind, variant, x: EMBERWICK.x + dx, z: EMBERWICK.z + dz, scale, yaw: ry, seed: 2400 + i * 7 };
  });
}

/* ------------------------------------------------------------- villagers */

type Mode = 'idle' | 'walk' | 'flee' | 'hide' | 'return' | 'shelter' | 'dry';

/** #139: rain (0–1) from which folk make for a roof, and under which they come out again. */
const RAIN = { in: 0.3, out: 0.12, hurry: 1.7 };
/** A dry place near (x, z) that can be walked to in a straight line, clear of `taken`. */
export type DrySpot = (x: number, z: number, taken: ReadonlyArray<{ x: number; z: number }>) => { x: number; z: number } | null;

/** What drives an anime body (`AnimeHollow`). */
export interface VillagerBody {
  readonly root: THREE.Group;
  update(dt: number, elapsed: number, motion: { moving: boolean; speed: number; distance?: number }): void;
  dispose(): void;
}

interface Villager {
  id: number;
  root: THREE.Group;
  /** #124: an anime body on the villager's root; the block figure under it hides. */
  body: VillagerBody | null;
  head?: THREE.Object3D | null;
  legs: [THREE.Mesh, THREE.Mesh];
  arms: [THREE.Mesh, THREE.Mesh];
  x: number;
  z: number;
  yaw: number;
  tx: number;
  tz: number;
  mode: Mode;
  timer: number;
  phase: number;
  speed: number;
  /** Untouchable (#24): nothing ever lowers it; checked by the village test. */
  readonly hp: number;
  rnd: () => number;
  /** Rain does not drive this one in. */
  hardy: boolean;
}

export interface Threat {
  x: number;
  z: number;
}

/** Street points villagers wander between (relative to the square). */
const STREET: Array<[number, number]> = [
  [-30, 1], [-22, -1.5], [-14, 1.5], [-8, -2], [-3, 4], [3, -3], [8, 2], [14, -1.5], [22, 1.5], [30, -1], [36, 1],
];
/** Where they run to: the ends of the street, away from trouble. */
const REFUGES: Array<[number, number]> = [[-31, 0], [47, 0]];

/** Where a village's folk live: the middle, the points they walk between, where they run to (both from the middle). */
export interface Site {
  name: string;
  x: number;
  z: number;
  radius: number;
  street: Array<[number, number]>;
  refuges: Array<[number, number]>;
  /** Something stands in the middle: they walk round it at this radius, and leave a lane the way they came in. */
  hub?: number;
  seed: number;
}
const EMBERWICK_SITE: Site = { name: 'EmberwickVillagers', x: EMBERWICK.x, z: EMBERWICK.z, radius: EMBERWICK.radius, street: STREET, refuges: REFUGES, seed: 9100 };
const CALM_AFTER = 9;
const ALARM_RADIUS = 34;

const SKIN = [0xe8c4a0, 0xc89874, 0x9c6b4a, 0xf0d2b4];
const TUNIC = [0x7a4f3c, 0x4e6b5c, 0xa8653f, 0x5a5878, 0x8a7a4a, 0x9a4848];
const HAIR = [0x3a2a20, 0x6b4a2a, 0xc9a256, 0x2a2420, 0xd8d0c0];

/**
 * Six to ten villagers (#24): procedural low-poly folk who wander the street,
 * pause at the square and flee when combat or destruction comes near, then
 * drift home once it is calm. They have no colliders and no hit points that
 * anything can touch: arts pass through them, debris ignores them.
 */
export class Villagers {
  readonly group = new THREE.Group();
  private readonly list: Villager[] = [];
  private readonly material: THREE.MeshStandardMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly focus = new THREE.Vector3();
  private calm = CALM_AFTER;
  private alarmed = false;
  private rain = 0;
  private asked = false;

  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    count = 8,
    readonly site: Site = EMBERWICK_SITE,
    private readonly dry: DrySpot | null = null,
  ) {
    this.group.name = site.name;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    const legGeo = new THREE.BoxGeometry(0.16, 0.72, 0.18).translate(0, -0.36, 0);
    const armGeo = new THREE.BoxGeometry(0.13, 0.62, 0.14).translate(0, -0.31, 0);
    for (let i = 0; i < count; i++) {
      const rnd = mulberry32(site.seed + i * 31);
      const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
      const skin = pick(SKIN);
      const tunic = pick(TUNIC);
      const b = new MeshBuilder();
      const tall = 0.92 + rnd() * 0.16;
      b.add(new THREE.CylinderGeometry(0.2, 0.34, 0.86, 7), tunic, { matrix: trs(0, 1.12, 0), variation: 0.06 });
      b.add(new THREE.CylinderGeometry(0.15, 0.2, 0.12, 7), PAL.barkDeep, { matrix: trs(0, 0.98, 0), variation: 0.04 });
      b.add(new THREE.IcosahedronGeometry(0.19, 1), skin, { matrix: trs(0, 1.74, 0.01), variation: 0.04 });
      const hat = rnd();
      if (hat < 0.35) b.add(new THREE.ConeGeometry(0.34, 0.22, 8), 0xd8b860, { matrix: trs(0, 1.92, 0), variation: 0.06 });
      else if (hat < 0.65) b.add(new THREE.SphereGeometry(0.2, 7, 4, 0, TAU, 0, Math.PI / 2), pick(HAIR), { matrix: trs(0, 1.77, -0.02), variation: 0.05 });
      else b.add(new THREE.BoxGeometry(0.42, 0.12, 0.3), PAL.ivory, { matrix: trs(0, 1.9, 0), variation: 0.04 });
      if (rnd() > 0.5) b.add(new THREE.BoxGeometry(0.4, 0.5, 0.05), PAL.ivory, { matrix: trs(0, 1.0, 0.27, 0, 0.18), variation: 0.04 });
      const geo = b.build();
      this.geometries.push(geo);
      const root = new THREE.Group();
      root.name = `villager-${i}`;
      const body = new THREE.Mesh(geo, this.material);
      body.castShadow = true;
      root.add(body);
      const legs: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(legGeo, this.material), new THREE.Mesh(legGeo, this.material)];
      const arms: [THREE.Mesh, THREE.Mesh] = [new THREE.Mesh(armGeo, this.material), new THREE.Mesh(armGeo, this.material)];
      legs.forEach((leg, k) => {
        leg.position.set(k ? 0.11 : -0.11, 0.74, 0);
        leg.castShadow = true;
        root.add(leg);
      });
      arms.forEach((arm, k) => {
        arm.position.set(k ? 0.31 : -0.31, 1.48, 0);
        root.add(arm);
      });
      this.colour(legs, PAL.barkDeep);
      this.colour(arms, tunic);
      root.scale.setScalar(tall);
      this.group.add(root);
      const [sx, sz] = this.site.street[(i * 3) % this.site.street.length];
      const v: Villager = {
        id: i,
        root,
        body: null,
        legs,
        arms,
        x: this.site.x + sx,
        z: this.site.z + sz,
        yaw: rnd() * TAU,
        tx: 0,
        tz: 0,
        mode: 'idle',
        timer: rnd() * 3,
        phase: rnd() * TAU,
        speed: 1.3 + rnd() * 0.4,
        hp: 100,
        rnd,
        // One in four stays out and likes it.
        hardy: i % 4 === 3,
      };
      this.list.push(v);
      this.place(v, 0);
    }
    legGeo.computeBoundingSphere();
    this.geometries.push(legGeo, armGeo);
  }

  /** Box geometries carry no colours: give each limb mesh a flat tint via a shared vertex-coloured clone. */
  private colour(meshes: THREE.Mesh[], hex: number): void {
    const c = new THREE.Color(hex);
    for (const mesh of meshes) {
      const g = (mesh.geometry as THREE.BufferGeometry).clone();
      const n = g.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(col, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      mesh.geometry = g;
      this.geometries.push(g);
    }
  }

  /** #124: everyone gets an anime body; one `make` has none for keeps the block figure. */
  adopt(make: (id: number) => VillagerBody | null): void {
    for (const v of this.list) {
      if (v.body) continue;
      const body = make(v.id);
      if (!body) continue;
      for (const child of v.root.children) child.visible = false;
      body.root.removeFromParent();
      v.root.scale.setScalar(1);
      v.root.add(body.root);
      v.body = body;
    }
  }

  /** Something loud happened here (a break, a crater, a Hollow): everyone near runs. */
  alarm(threats: readonly Threat[]): void {
    for (const t of threats) {
      if (Math.hypot(t.x - this.site.x, t.z - this.site.z) > this.site.radius + 12) continue;
      this.calm = 0;
      this.alarmed = true;
      for (const v of this.list) {
        if (Math.hypot(v.x - t.x, v.z - t.z) > ALARM_RADIUS && v.mode !== 'flee' && v.mode !== 'hide') continue;
        if (v.mode === 'flee' || v.mode === 'hide') continue;
        // Run to the refuge on the far side from the trouble.
        let best = this.site.refuges[0];
        let far = -1;
        for (const r of this.site.refuges) {
          const d = Math.hypot(this.site.x + r[0] - t.x, this.site.z + r[1] - t.z);
          if (d > far) {
            far = d;
            best = r;
          }
        }
        v.mode = 'flee';
        v.tx = this.site.x + best[0] + (v.rnd() - 0.5) * 3;
        v.tz = this.site.z + best[1] + (v.rnd() - 0.5) * 5;
      }
    }
  }

  update(dt: number, elapsed: number, focus: THREE.Vector3, rain = 0): void {
    this.rain = rain;
    this.asked = false;
    // Far away: nothing to animate.
    const near = Math.hypot(focus.x - this.site.x, focus.z - this.site.z) < 150;
    this.group.visible = near;
    if (!near) return;
    if (this.alarmed) {
      this.calm += dt;
      if (this.calm > CALM_AFTER) {
        this.alarmed = false;
        for (const v of this.list) {
          if (v.mode !== 'flee' && v.mode !== 'hide') continue;
          v.mode = 'return';
          this.pickStreet(v);
        }
      }
    }
    this.focus.copy(focus);
    for (const v of this.list) this.step(v, dt, elapsed);
  }

  private pickStreet(v: Villager): void {
    const { x, z, hub } = this.site;
    const out = Math.hypot(v.x - x, v.z - z);
    if (hub && out > hub * 4.4) {
      v.tx = x + ((v.x - x) / out) * hub * 3.2;
      v.tz = z + ((v.z - z) / out) * hub * 3.2;
      return;
    }
    const [sx, sz] = this.site.street[Math.floor(v.rnd() * this.site.street.length)];
    v.tx = this.site.x + sx + (v.rnd() - 0.5) * 2;
    v.tz = this.site.z + sz + (v.rnd() - 0.5) * 2;
  }

  /** #139: off to a dry place, one of them a frame (it takes some rays); who finds none near walks on and asks again. */
  private seekDry(v: Villager): boolean {
    if (this.asked || !this.dry || v.hardy || this.rain < RAIN.in) return false;
    this.asked = true;
    const spot = this.dry(v.x, v.z, this.list.filter((o) => o !== v && (o.mode === 'shelter' || o.mode === 'dry')).map((o) => ({ x: o.tx, z: o.tz })));
    if (!spot) return false;
    v.mode = 'shelter';
    v.tx = spot.x;
    v.tz = spot.z;
    return true;
  }

  private step(v: Villager, dt: number, elapsed: number): void {
    let moving = false;
    let speed = v.speed;
    if (v.mode === 'dry') {
      // Out again one after the other once it eases.
      if (this.rain < RAIN.out) v.timer -= dt;
      if (v.timer <= 0) {
        v.mode = 'return';
        this.pickStreet(v);
      }
    } else if (v.mode === 'idle' || v.mode === 'hide') {
      v.timer -= dt;
      if (v.mode === 'idle' && v.timer <= 0 && !this.seekDry(v)) {
        v.mode = 'walk';
        this.pickStreet(v);
      }
    } else {
      // Not all at once: each looks up in their own time.
      if (v.mode === 'walk' && v.rnd() < dt * 0.35) this.seekDry(v);
      if (v.mode === 'flee') speed = 4.6 + v.speed;
      else if (v.mode === 'shelter') speed *= RAIN.hurry;
      let dx = v.tx - v.x;
      let dz = v.tz - v.z;
      const d = Math.hypot(dx, dz);
      const hub = this.site.hub ?? 0;
      const [rx, rz] = [v.x - this.site.x, v.z - this.site.z];
      const r = Math.hypot(rx, rz);
      if (r < hub && r > 0.01 && dx * rx + dz * rz < 0) {
        // Along its rim, the shorter way round, easing outward.
        const turn = dz * rx - dx * rz >= 0 ? d / r : -d / r;
        dx = -rz * turn + (rx / r) * d * (1 - r / hub);
        dz = rx * turn + (rz / r) * d * (1 - r / hub);
      }
      if (d < (v.mode === 'shelter' ? 0.12 : 0.4)) {
        // Under a roof they turn round and look out at it.
        if (v.mode === 'shelter') v.yaw += Math.PI;
        v.mode = v.mode === 'flee' ? 'hide' : v.mode === 'shelter' ? 'dry' : 'idle';
        v.timer = 2 + v.rnd() * 5;
      } else {
        const s = Math.min(d, speed * dt);
        v.x += (dx / d) * s;
        v.z += (dz / d) * s;
        const want = Math.atan2(dx, dz);
        let delta = want - v.yaw;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        v.yaw += delta * Math.min(1, dt * 8);
        moving = true;
      }
    }
    if (v.body) {
      v.body.update(dt, elapsed, { moving, speed: moving ? speed : 0, distance: Math.hypot(v.x - this.focus.x, v.z - this.focus.z) });
      this.place(v, 0);
      return;
    }
    // Walk cycle; fleeing folk throw their arms up.
    v.phase += dt * (moving ? speed * 3.2 : 0);
    const swing = moving ? Math.sin(v.phase) * Math.min(0.9, 0.35 + speed * 0.1) : 0;
    v.legs[0].rotation.x = damp(v.legs[0].rotation.x, swing, 14, dt);
    v.legs[1].rotation.x = damp(v.legs[1].rotation.x, -swing, 14, dt);
    const panic = v.mode === 'flee' ? -2.6 + Math.sin(elapsed * 14 + v.id) * 0.3 : -swing * 0.8;
    v.arms[0].rotation.x = damp(v.arms[0].rotation.x, panic, 12, dt);
    v.arms[1].rotation.x = damp(v.arms[1].rotation.x, v.mode === 'flee' ? panic : swing * 0.8, 12, dt);
    this.place(v, moving ? Math.abs(Math.sin(v.phase)) * 0.06 : Math.sin(elapsed * 1.6 + v.id) * 0.01);
  }

  private place(v: Villager, bob: number): void {
    v.root.position.set(v.x, this.heightAt(v.x, v.z) + bob, v.z);
    v.root.rotation.y = v.yaw;
  }

  /** Back to the street (a new journey, a restore). */
  reset(): void {
    this.alarmed = false;
    this.calm = CALM_AFTER;
    this.list.forEach((v, i) => {
      const [sx, sz] = this.site.street[(i * 3) % this.site.street.length];
      v.x = this.site.x + sx;
      v.z = this.site.z + sz;
      v.mode = 'idle';
      v.timer = v.rnd() * 3;
      this.place(v, 0);
    });
  }

  /** Who stands nearest within `reach` and is at ease. */
  nearest(x: number, z: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    for (const v of this.list) {
      if (v.mode === 'flee' || v.mode === 'hide') continue;
      const distance = Math.hypot(v.x - x, v.z - z);
      if (distance < (best?.distance ?? reach)) best = { id: v.id, distance };
    }
    return best;
  }

  /** The middle of somebody's face, world; false while they run or hide. */
  face(id: number, out: THREE.Vector3): boolean {
    const v = this.list[id];
    if (!v || v.mode === 'flee' || v.mode === 'hide') return false;
    v.head ??= v.body?.root.getObjectByName('Head') ?? v.body?.root.getObjectByName('J_Bip_C_Head') ?? null;
    if (v.head) {
      v.head.getWorldPosition(out);
      out.y += 0.06;
    } else out.set(v.x, this.heightAt(v.x, v.z) + 1.5, v.z);
    return true;
  }

  /** Spoken to: they stop, turn to whoever it is, and stay a while. */
  greet(id: number, x: number, z: number): void {
    const v = this.list[id];
    if (!v || v.mode === 'flee' || v.mode === 'hide') return;
    if (v.mode !== 'dry') {
      v.mode = 'idle';
      v.timer = 7;
    }
    v.yaw = Math.atan2(x - v.x, z - v.z);
  }

  /** Debug/test view: where everyone is and how they are. */
  state(): Array<{ id: number; x: number; z: number; mode: Mode; hp: number }> {
    return this.list.map((v) => ({ id: v.id, x: v.x, z: v.z, mode: v.mode, hp: v.hp }));
  }

  get count(): number {
    return this.list.length;
  }

  dispose(): void {
    for (const v of this.list) v.body?.dispose();
    this.material.dispose();
    for (const g of this.geometries) g.dispose();
    this.group.removeFromParent();
  }
}
