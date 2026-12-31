import * as THREE from 'three';
import type { MeshShape, Physics } from '../../physics/Physics';
import { masonry } from '../anime/masonry';
import { waterMaterial } from '../anime/WaterPass';
import { fountainSpray } from './spray';
import type { Person } from './people';
import { lawnsOf, type Lawns } from './lawns';
import { FloorMap } from './FloorMap';
import { ASCENT, AXIS, faceOf, FACE, FINISHED, KINGDOM, kingdomPlan, LAID, TONE, type Flight, type Block, type Paving, type Royal, type Shape, type Stand } from './plan';

const CELL = 128;

/** The finished street, the castle with its landing, the great stair: metres toward the gate, half as wide. */
const FLOORED = [FINISHED, { from: -31, to: 60.2, half: 16 }, { from: 60.2, to: ASCENT.line[0][0], half: ASCENT.half + 2 }];

/** Unit shapes standing on y = 0, one metre each way. */
function unit(shape: Shape): THREE.BufferGeometry {
  if (shape === 'box') return new THREE.BoxGeometry(1, 1, 1).toNonIndexed().translate(0, 0.5, 0);
  if (shape === 'round') return new THREE.CylinderGeometry(0.5, 0.5, 1, 14).toNonIndexed().translate(0, 0.5, 0);
  if (shape === 'cone') return new THREE.ConeGeometry(0.5, 1, 12).toNonIndexed().translate(0, 0.5, 0);
  // A gable, its ridge along x.
  const [a, b, c, d, e, f] = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 1, 0]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([d, c, f, d, f, e, b, a, e, b, e, f, a, d, e, c, b, f, a, b, c, a, c, d].flat(), 3));
  return g;
}

/** A round sheet, or a ring that drifts slowly about its middle; its points lie in the world's own measure, as `waterScene` wants them. */
function sheet({ x, y, z, r, inner }: { x: number; y: number; z: number; r: number; inner: number }): THREE.BufferGeometry {
  const n = inner ? 160 : 36;
  const pos: number[] = [];
  const flow: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    for (const [t, k] of [[a, inner], [b, r], [a, r], ...(inner ? [[a, inner], [b, inner], [b, r]] : [])]) {
      pos.push(x + Math.cos(t) * k, y, z + Math.sin(t) * k);
      flow.push(-Math.sin(t), Math.cos(t), inner ? 0.16 : 0.05, inner ? 1.1 : 0.8);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  g.computeBoundingSphere();
  return g;
}

/** The kingdom in grey blocks (#264): one solid mesh for every 90 m of it. Only a plan to walk through. */
export class KingdomBlocks {
  readonly group = new THREE.Group();
  /** What stands there for real, for `CapitalScene`. */
  readonly city: readonly Stand[];
  /** Who lives there, for `Crowd`. */
  readonly people: readonly Person[];
  private readonly ways: readonly Paving[];
  private readonly paving = masonry('ways');
  private readonly lawns: Lawns;
  readonly floor: FloorMap;
  /** Moat and basins: clear water like the world's own, for `waterScene`. */
  readonly water: readonly THREE.Mesh[];
  private readonly material = masonry('castle');

  constructor(physics: Physics, private readonly ground: (x: number, z: number) => number, royal: Royal) {
    this.group.name = 'kingdom-blocks';
    this.paving.side = THREE.DoubleSide;
    this.paving.polygonOffset = true;
    this.paving.polygonOffsetFactor = -2;
    this.paving.polygonOffsetUnits = -4;
    const shapes = { box: unit('box'), roof: unit('roof'), round: unit('round'), cone: unit('cone') };
    const cells = new Map<string, Block[]>();
    const plan = kingdomPlan(ground, royal);
    // To a lawn a stair is a street like any other.
    this.lawns = lawnsOf([...plan.paving, ...plan.stairs.map(({ x, z, yaw, half, long }): Paving => ({ pts: [[x, z], [x + Math.sin(yaw) * long, z + Math.cos(yaw) * long]], half: half + 0.4 }))], plan.city, ground);
    plan.city.push(...this.lawns.stands);
    this.city = plan.city;
    this.floor = new FloorMap(plan, this.lawns);
    this.stairs(plan.stairs, physics);
    this.people = plan.people;
    for (const b of plan.blocks) {
      const key = `${Math.floor(b.x / CELL)},${Math.floor(b.z / CELL)}`;
      const list = cells.get(key);
      if (list) list.push(b);
      else cells.set(key, [b]);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3();
    const tone = new THREE.Color();
    for (const blocks of cells.values()) {
      const position: number[] = [];
      const color: number[] = [];
      for (const b of blocks) {
        m.compose(new THREE.Vector3(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.w, b.h, b.d));
        tone.setHex(b.tone);
        const face = faceOf(b.tone);
        const src = shapes[b.shape].getAttribute('position');
        for (let i = 0; i < src.count; i++) {
          v.fromBufferAttribute(src, i).applyMatrix4(m);
          position.push(v.x, v.y, v.z);
          color.push(tone.r, tone.g, tone.b, face);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const { center, radius } = g.boundingSphere!;
      physics.addTrimeshLater({ x: center.x, z: center.z, r: radius }, (): MeshShape => ({ v: Float32Array.from(position), index: Uint32Array.from({ length: position.length / 3 }, (_, i) => i) }));
    }
    for (const s of Object.values(shapes)) s.dispose();
    this.ways = plan.paving;
    const clear = waterMaterial();
    const sheets = plan.pools.map((p) => new THREE.Mesh(sheet(p), clear));
    const spray = fountainSpray(plan.city);
    this.water = spray ? [...sheets, spray] : sheets;
    for (const mesh of sheets) mesh.name = 'kingdom-water';
  }

  /** Slabs laid on the land one walks on: only to look at. A step of its own, so that the title can draw in between. */
  pave(): void {
    const { ways: paving, ground } = this;
    const cells = new Map<string, number[]>();
    const { x: cx, z: cz } = KINGDOM.capital;
    const along = ([x, z]: readonly number[]): number => (x - cx) * AXIS.x + (z - cz) * AXIS.z;
    const beside = ([x, z]: readonly number[]): number => -(x - cx) * AXIS.z + (z - cz) * AXIS.x;
    /** The part of a convex piece on which `side` is not negative. */
    const cut = (shape: ReadonlyArray<readonly number[]>, side: (p: readonly number[]) => number): Array<readonly number[]> =>
      shape.flatMap((p, i) => {
        const q = shape[(i + 1) % shape.length];
        const [m, n] = [side(p), side(q)];
        const t = m / (m - n);
        const edge = m < 0 !== n < 0 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : [];
        return m < 0 ? edge : [p, ...edge];
      });
    /** Paves round what has a floor of its own: two floors at one height show through each other in torn seams. */
    const quad = (a: number[], b: number[], c: number[], d: number[]): void => around([a, b, c, d], 0);
    const around = (shape: ReadonlyArray<readonly number[]>, k: number): void => {
      if (shape.length < 3) return;
      if (k === FLOORED.length) return lay(shape);
      const { from, to, half } = FLOORED[k];
      const [f, s] = [shape.map(along), shape.map(beside)];
      if (Math.max(...f) <= from || Math.min(...f) >= to || Math.max(...s) <= -half || Math.min(...s) >= half) return around(shape, k + 1);
      around(cut(shape, (p) => from - along(p)), k + 1);
      around(cut(shape, (p) => along(p) - to), k + 1);
      const middle = cut(cut(shape, (p) => along(p) - from), (p) => to - along(p));
      around(cut(middle, (p) => beside(p) - half), k + 1);
      around(cut(middle, (p) => -half - beside(p)), k + 1);
    };
    const lay = (shape: ReadonlyArray<readonly number[]>): void => {
      const [a] = shape;
      const key = `${Math.floor(a[0] / (CELL * 2))},${Math.floor(a[1] / (CELL * 2))}`;
      let out = cells.get(key);
      if (!out) cells.set(key, (out = []));
      for (let i = 2; i < shape.length; i++) for (const [x, z] of [a, shape[i - 1], shape[i]]) out.push(x, ground(x, z) + LAID, z);
    };
    for (const p of paving) {
      if ('r' in p) {
        const from = p.hole ?? 0;
        const rings = Math.ceil((p.r - from) / 4);
        const n = Math.ceil(p.r * 1.4);
        for (let k = 0; k < rings; k++) {
          for (let i = 0; i < n; i++) {
            const far = (k_: number): number => from + ((p.r - from) * k_) / rings;
            const at = (k_: number, j: number): number[] => [p.x + Math.cos((j / n) * Math.PI * 2) * far(k_), p.z + Math.sin((j / n) * Math.PI * 2) * far(k_)];
            quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i));
          }
        }
        continue;
      }
      const across = p.half > 5 ? 6 : 2;
      const last = p.pts.length - 1;
      const ring = Math.hypot(p.pts[0][0] - p.pts[last][0], p.pts[0][1] - p.pts[last][1]) < 0.01;
      const way = (k: number): [number, number] => {
        const [a, b] = [p.pts[k - 1], p.pts[k]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      };
      /** The street's direction at the joint after piece k: halfway between both, so that a bend has no gap. A sharp corner stays one. */
      const joint = (k: number, own: [number, number]): [number, number] => {
        const next = k < 1 ? (ring ? last : 0) : k > last ? (ring ? 1 : 0) : k;
        if (!next) return own;
        const o = way(next);
        if (o[0] * own[0] + o[1] * own[1] < 0.88) return own;
        const long = Math.hypot(o[0] + own[0], o[1] + own[1]);
        return [(o[0] + own[0]) / long, (o[1] + own[1]) / long];
      };
      for (let k = 1; k < p.pts.length; k++) {
        const [[ax, az], [bx, bz]] = [p.pts[k - 1], p.pts[k]];
        const [from, to] = [joint(k - 1, way(k)), joint(k + 1, way(k))];
        const len = Math.hypot(bx - ax, bz - az);
        const [tx, tz] = [(bx - ax) / len, (bz - az) / len];
        const n = Math.ceil(len / 2.5);
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < across; j++) {
            const at = (u: number, v: number): number[] => {
              const [f, s] = [(u / n) * len, (v / across) * p.half * 2 - p.half];
              const [dx, dz] = [from[0] + ((to[0] - from[0]) * u) / n, from[1] + ((to[1] - from[1]) * u) / n];
              return [ax + tx * f - dz * s, az + tz * f + dx * s];
            };
            quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
          }
        }
      }
    }
    for (const piece of this.lawns.paved) around(piece, 0);
    this.kerbs();
    const tone = new THREE.Color(0xb3a58c);
    for (const position of cells.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, () => [tone.r, tone.g, tone.b, FACE.slabs]).flat(), 4));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.paving);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** The stairs between the city's terraces: steps, a sloping wall to each side, a pier at each end. One mesh; one collider a flight. */
  private stairs(flights: readonly Flight[], physics: Physics): void {
    const position: number[] = [];
    const color: number[] = [];
    const [step, wall, edge, front] = [0xc6bba4, 0xd6cab2, 0xe9e0cb, 0x9c907a].map((c) => new THREE.Color(c));
    for (const { x, z, y, yaw, half, long, steps } of flights) {
      const start = position.length;
      const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
      /** `f` down the flight, `s` to its side. */
      const at = (f: number, s: number, h: number): number[] => [x + fx * f + fz * s, h, z + fz * f - fx * s];
      const face = (tone: THREE.Color, kind: number, a: number[], b: number[], c: number[], d: number[]): void => {
        for (const v of [a, b, c, a, c, d]) {
          position.push(...v);
          color.push(tone.r, tone.g, tone.b, kind);
        }
      };
      const low = y - 4;
      const [rise, tread] = [(y - low) / steps, long / steps];
      for (let k = 0; k < steps; k++) {
        const [h, f0, f1] = [y - k * rise + LAID, k * tread, (k + 1) * tread];
        // The edge of each step stands out a little and is a shade lighter where feet have polished it.
        face(step, FACE.plain, at(f0, -half, h), at(f1 + 0.025, -half, h), at(f1 + 0.025, half, h), at(f0, half, h));
        face(edge, FACE.plain, at(f1 + 0.025, -half, h), at(f1 + 0.025, -half, h - 0.045), at(f1 + 0.025, half, h - 0.045), at(f1 + 0.025, half, h));
        face(front, FACE.plain, at(f1, -half, h - 0.045), at(f1, -half, h - rise), at(f1, half, h - rise), at(f1, half, h - 0.045));
      }
      /** A block between two places along the flight, its top following the slope. */
      const block = (f0: number, f1: number, s0: number, s1: number, h0: number, h1: number, foot0: number, foot1: number): void => {
        const [a, b, c, d] = [at(f0, s0, h0), at(f1, s0, h1), at(f1, s1, h1), at(f0, s1, h0)];
        const [e, g, i, j] = [at(f0, s0, foot0), at(f1, s0, foot1), at(f1, s1, foot1), at(f0, s1, foot0)];
        for (const [p, q, r, t] of [[a, b, c, d], [e, g, b, a], [j, d, c, i], [b, g, i, c], [a, d, j, e]]) face(wall, FACE.plain, p, q, r, t);
      };
      const walls = half > 4 ? [half, 8] : [half];
      for (const s of walls) {
        for (const side of [-1, 1]) {
          const [s0, s1] = side < 0 ? [-s - 0.32, -s] : [s, s + 0.32];
          block(0, long, s0, s1, y + 0.5, low + 0.5, y - 0.4, low - 0.4);
          block(0, long, s0 - 0.05, s1 + 0.05, y + 0.6, low + 0.6, y + 0.5, low + 0.5);
          for (const [f, h] of [[0, y], [long, low]]) {
            block(f - 0.26, f + 0.26, s0 - 0.1, s1 + 0.1, h + 1.05, h + 1.05, h - 0.4, h - 0.4);
            block(f - 0.32, f + 0.32, s0 - 0.16, s1 + 0.16, h + 1.17, h + 1.17, h + 1.05, h + 1.05);
          }
        }
      }
      const own = Float32Array.from(position.slice(start));
      physics.addTrimeshLater({ x: x + fx * long * 0.5, z: z + fz * long * 0.5, r: Math.hypot(long, half) + 3 }, (): MeshShape => ({ v: own, index: Uint32Array.from({ length: own.length / 3 }, (_, i) => i) }));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.name = 'city-stairs';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** A low course of pale stone along the market's lawns. */
  private kerbs(): void {
    const { ground } = this;
    const [wide, tall] = [0.26, 0.3];
    const position: number[] = [];
    const color: number[] = [];
    const tone = new THREE.Color(0xd2c5ac);
    for (const [a, b, na, nb] of this.lawns.kerbs) {
      const ring = ([x, z]: readonly [number, number], [nx, nz]: readonly [number, number]): number[][] => {
        const y = ground(x, z);
        const [ix, iz] = [x - nx * wide, z - nz * wide];
        return [[x, y - 0.1, z], [x, y + tall, z], [ix, y + tall, iz], [ix, y - 0.1, iz]];
      };
      const [p, q] = [ring(a, na), ring(b, nb)];
      // Its faces look outward whichever way round the two ends come.
      const turned = (b[0] - a[0]) * na[1] - (b[1] - a[1]) * na[0] > 0;
      for (let k = 0; k < 3; k++) {
        const face = [p[k], q[k], q[k + 1], p[k], q[k + 1], p[k + 1]];
        for (const v of turned ? face.reverse() : face) {
          position.push(...v);
          color.push(tone.r, tone.g, tone.b, FACE.plain);
        }
      }
    }
    if (position.length === 0) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  dispose(): void {
    this.group.traverse((o) => void (o instanceof THREE.Mesh && o.geometry.dispose()));
    this.material.dispose();
    this.paving.dispose();
    for (const mesh of this.water) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
