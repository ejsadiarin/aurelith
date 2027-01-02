import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { type MeshShape, type Physics } from '../../physics/Physics';
import { AMBER, amberRim, wallShare } from '../amberfall';
import { mulberry32, smoothstep } from '../noise';
import { grown, loadSurfaces } from './grown';
import { leafage, leafShade, loadLeaves, tellLeaves, type Leafage } from './leafage';
import { LAMPS, MOOD, mood } from './moods';
import { MOOD_GLSL } from './light';
import { overlayUniforms, OVERLAY_GLSL } from './WaterPass';
import { unpack, type Piece } from './Places';

/** Where a thing stands, how it is turned (about y; then leaning), how large. */
export type Stand = [x: number, y: number, z: number, yaw: number, scale: number, tilt?: number];

/** What grows in Amberfall, by the name of its piece. Pure and seeded: the same wood for everybody. */
export function amberPlants(height: (x: number, z: number) => number): Record<string, Stand[]> {
  const rnd = mulberry32(299);
  const out: Record<string, Stand[]> = {};
  const add = (name: string, x: number, z: number, scale: number, sink = 0, yaw = rnd() * 6.283, tilt = 0): void => void (out[name] ??= []).push([x, height(x, z) - sink, z, yaw, scale, tilt]);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const range = (a: number, b: number): number => a + rnd() * (b - a);
  /** Open to the eye from the gate to the water; the gate tree's own ground. */
  const open = (x: number, z: number, spare: number): boolean => Math.abs(x - AMBER.pool.x - (z - AMBER.pool.z) * 0.04) < spare && z < AMBER.pool.z + 12;
  const byGate = (x: number, z: number, r: number): boolean => Math.hypot(x - AMBER.gate.x, z - AMBER.gate.z) < r;
  const wet = (x: number, z: number, r: number): boolean => Math.hypot(x - AMBER.pool.x, z - AMBER.pool.z) < AMBER.pool.radius + r;
  const taken: Array<[number, number, number]> = [];
  const free = (x: number, z: number, r: number): boolean => taken.every(([a, b, c]) => Math.hypot(a - x, b - z) > r + c);
  /** Somewhere in the glen's box, rim between `from` and `to`. */
  const spots = (tries: number, from: number, to: number, put: (x: number, z: number, rim: number) => void): void => {
    for (let i = 0; i < tries; i++) {
      const x = AMBER.x + range(-1, 1) * (AMBER.rx + 32);
      const z = AMBER.z + range(-1, 1) * (AMBER.rz + 32);
      const rim = amberRim(x, z);
      if (rim > from && rim < to) put(x, z, rim);
    }
  };

  // The giants: a few in the grass where the picture wants them, then a wood of them all round.
  const giants: Array<[number, number, number]> = [[-522, 141, 1.25], [-571, 158, 1.15], [-524.5, 176, 1.05], [-566, 121, 1], [-519, 118, 1.1]];
  for (const [x, z, k] of giants) taken.push([x, z, 3.4 * k]);
  spots(900, 2, AMBER.wood, (x, z) => {
    if (byGate(x, z, 15) || wet(x, z, 9) || wallShare(x, z) > 0.45 && amberRim(x, z) < 11 || open(x, z, 10)) return;
    const k = range(0.8, 1.3);
    if (!free(x, z, 3.6 * k)) return;
    taken.push([x, z, 2.5 * k]);
    giants.push([x, z, k]);
  });
  giants.forEach(([x, z, k], i) => add(i % 3 === 1 ? 'giant-b' : 'giant-a', x, z, k, 0.35));

  // Shelves as broad as a room climb the nearest trunks; they look into the clearing.
  const shelf = (name: string, x: number, y: number, z: number, scale: number, toward: [number, number]): void => void (out[name] ??= []).push([x, y, z, -Math.atan2(toward[1] - z, toward[0] - x), scale, 0]);
  for (const [x, z, k] of giants) {
    const rim = amberRim(x, z);
    if (rim > 15) continue;
    const ground = height(x, z);
    const eye: [number, number] = [AMBER.x + range(-9, 9), AMBER.z - 18 + range(-14, 14)];
    if (rim < 3) {
      shelf('shelf-a', x, ground + range(4.5, 6), z, k * range(1.15, 1.35), eye);
      shelf('shelf-c', x, ground + range(1.6, 2.6), z, k * 1.3, [eye[0] + 14, eye[1]]);
    } else if (rnd() < 0.72) shelf(pick(['shelf-a', 'shelf-b', 'shelf-b', 'shelf-c']), x, ground + range(2.5, 8), z, k * range(1, 1.5), eye);
  }

  // The wall: pieces of rock shoulder to shoulder round the water, a few more above them.
  const cliffs: Array<[number, number, number]> = [];
  for (let i = -4; i <= 4; i++) {
    const a = Math.PI / 2 + i * 0.245 + 0.03;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    let d = 20;
    while (amberRim(AMBER.x + c * d, AMBER.z + s * d) < 3.4 + (Math.abs(i) % 2) * 1.2) d += 0.5;
    const [x, z] = [AMBER.x + c * d, AMBER.z + s * d];
    const k = range(0.92, 1.12) * (1 - 0.06 * Math.abs(i));
    cliffs.push([x, z, k]);
    // Faces look north (+z of the piece) into the glen.
    (out[`cliff-${'abc'[(i + 9) % 3]}`] ??= []).push([x, AMBER.floor[1] - 1.2, z, Math.atan2(-c, -s), k, 0]);
  }
  for (const [x, z] of cliffs) {
    const [dx, dz] = [AMBER.x - x, AMBER.z - z];
    const l = Math.hypot(dx, dz);
    for (let j = 0; j < 2; j++) {
      if (Math.abs(x - AMBER.pool.x) < 5 && j === 0) continue;
      const [px, pz] = [x + (-dz / l) * range(-5, 5), z + (dx / l) * range(-5, 5)];
      shelf(pick(['shelf-a', 'shelf-b', 'shelf-a']), px - (dx / l) * 1.1, AMBER.floor[1] + range(2.5, 13), pz - (dz / l) * 1.1, range(1.2, 1.9), [px + dx, pz + dz]);
      (out.ivy ??= []).push([px + (dx / l) * 1.3, AMBER.floor[1] + range(3, 15), pz + (dz / l) * 1.3, Math.atan2(dx, dz), range(1.4, 2.6), 0]);
    }
    for (let j = 0; j < 4; j++) {
      const [px, pz] = [x + (-dz / l) * range(-7, 7) + (dx / l) * range(-0.5, 2), z + (dx / l) * range(-7, 7) + (dz / l) * range(-0.5, 2)];
      (out.vine ??= []).push([px, AMBER.floor[1] + range(13, 20), pz, rnd() * 6.28, range(0.6, 1.3), 0]);
    }
  }

  // Stones at the water and sunk into the banks.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.283;
    const d = AMBER.pool.radius * range(0.98, 1.3);
    const [x, z] = [AMBER.pool.x + Math.cos(a) * d * 1.05, AMBER.pool.z + Math.sin(a) * d * 0.92];
    if (Math.sin(a) < -0.55 && rnd() < 0.6) continue;
    add(`rock-${pick(['a', 'b', 'c', 'c'])}`, x, z, range(0.5, 1.35), 0.35);
  }
  spots(260, -4, 20, (x, z) => {
    if (byGate(x, z, 9) || open(x, z, 7) || !free(x, z, 0.6)) return;
    if (rnd() < 0.3) add(`rock-${pick(['a', 'b', 'c'])}`, x, z, range(0.5, 1.7), 0.4);
  });

  // Fallen trunks: one across the left of the view, one by the water.
  out.log = [];
  for (const [x, z, yaw, k] of [[-561, 129, 0.5, 1.15], [-528, 168, 2.3, 0.95], [-553, 176, -0.4, 0.7]] as const) {
    add('log', x, z, k, 0.16, yaw);
    taken.push([x, z, 2.2]);
    for (let i = 0; i < 4; i++) {
      const t = range(-3.4, 3.4) * k;
      const [px, pz] = [x + Math.cos(yaw) * t, z - Math.sin(yaw) * t];
      (out['toad-b'] ??= []).push([px, height(x, z) + 1.18 * k, pz, rnd() * 6.28, range(0.8, 1.5), 0]);
      add(pick(['fern', 'fern-b', 'toad-a']), px + range(-1.4, 1.4), pz + range(-1.4, 1.4), range(0.8, 1.2));
    }
  }
  for (const [x, z, k] of [[-556, 151, 1.15], [-529.5, 156, 0.95], [-558.5, 166, 0.8]] as const) add('parasol', x, z, k * 1.35);
  for (const [x, z, k] of [[-556.5, 117, 1], [-531, 127, 1.2], [-564, 142, 0.8], [-527, 186, 1]] as const) add('toad-big', x, z, k, 0.08);

  // Under them: firs on the banks, small maples at the rim, thickets, ferns, and flowers in broad stands.
  spots(420, 3, AMBER.wood, (x, z) => {
    if (byGate(x, z, 11) || wet(x, z, 7) || open(x, z, 9) || !free(x, z, 1.5)) return;
    taken.push([x, z, 1.1]);
    add(pick(['fir-a', 'fir-b', 'fir-b']), x, z, range(0.75, 1.3), 0.2);
  });
  spots(170, -3, 7, (x, z) => {
    if (byGate(x, z, 12) || wet(x, z, 3) || open(x, z, 9) || !free(x, z, 1.9)) return;
    taken.push([x, z, 1.5]);
    add(pick(['maple-a', 'maple-b']), x, z, range(0.8, 1.2), 0.1);
  });
  spots(1100, -4, 22, (x, z, rim) => {
    if (byGate(x, z, 8) || wet(x, z, 1.5) || open(x, z, 6.5) || rnd() > 0.62 - rim * 0.012 || !free(x, z, 0.5)) return;
    taken.push([x, z, 0.75]);
    add(pick(['shrub-a', 'shrub-b', 'shrub-c', 'shrub-a']), x, z, range(0.7, 1.7), 0.1);
  });
  spots(2600, -9, 24, (x, z, rim) => {
    if (open(x, z, 4.2) || wet(x, z, 0.2) || rnd() > smoothstep(-9, 1, rim) * 0.75) return;
    add(pick(['fern', 'fern-b', 'fern']), x, z, range(0.6, 1.45), 0.04);
  });
  const bed = (name: string | readonly string[], cx: number, cz: number, rx: number, rz: number, count: number, size: [number, number]): void => {
    for (let i = 0; i < count; i++) {
      const a = rnd() * 6.283;
      const d = Math.sqrt(rnd());
      // Its edge frays.
      const fray = 0.72 + 0.28 * Math.sin(a * 3 + cx) * Math.sin(a * 5 + cz);
      const [x, z] = [cx + Math.cos(a) * d * rx * fray, cz + Math.sin(a) * d * rz * fray];
      if (wet(x, z, 0.3) || open(x, z, 2.4)) continue;
      add(typeof name === 'string' ? name : pick(name), x, z, range(size[0], size[1]) * (1.1 - 0.3 * d), 0.05);
    }
  };
  bed(['coral', 'coral-b'], -532, 133, 6.5, 8.5, 210, [0.8, 1.35]);
  bed(['coral', 'coral-b'], -534, 163, 5, 6, 110, [0.7, 1.2]);
  bed(['gold', 'gold-b'], -560, 139, 5, 7, 130, [0.7, 1.2]);
  bed(['gold', 'gold-b'], -553.5, 181, 4, 4, 60, [0.6, 1.1]);
  bed(['lupin', 'rose'], -558, 161, 5.5, 7, 150, [0.7, 1.25]);
  bed(['lupin'], -532, 181, 4, 4.5, 80, [0.7, 1.2]);
  bed(['lupin', 'rose'], -554, 109, 3, 4, 45, [0.6, 1]);
  spots(900, -40, 2, (x, z) => {
    if (!wet(x, z, 0.4) && rnd() < 0.55) add(pick(['seed', 'sedge', 'sedge', 'daisy', 'daisy']), x, z, range(0.6, 1.25), 0.04);
  });
  spots(300, -14, 12, (x, z) => {
    if (!open(x, z, 3) && !wet(x, z, 0.6) && rnd() < 0.3) add(pick(['toad-a', 'toad-b', 'toad-a']), x, z, range(0.7, 1.5), 0.03);
  });

  // Small lights lead through the dark under the gate tree and out on the other side.
  for (let i = 0; i < 46; i++) {
    const z = range(73, 111);
    const side = rnd() < 0.5 ? -1 : 1;
    const x = AMBER.gate.x + side * range(0.75, z > 82 && z < 102 ? 2.1 : 4.6);
    add(pick(['lamp-a', 'lamp-b']), x, z, range(0.75, 1.35), 0.02);
  }
  spots(260, -6, 14, (x, z) => {
    if (!open(x, z, 4) && rnd() < 0.16) add(pick(['lamp-a', 'lamp-b']), x, z, range(0.8, 1.4), 0.02);
  });
  add('gate', AMBER.gate.x, AMBER.gate.z, 1, 0.5, 0);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * 6.283;
    const d = range(4.5, 9);
    (out.vine ??= []).push([AMBER.gate.x + Math.cos(a) * d * 0.45, height(AMBER.gate.x, AMBER.gate.z + 9) + range(6.2, 9.5), AMBER.gate.z + Math.sign(Math.sin(a)) * range(6.8, 9), rnd() * 6.28, range(0.55, 1.1), 0]);
  }
  for (const [x, z, k] of giants) if (amberRim(x, z) < 12) for (let i = 0; i < 3; i++) {
    const a = rnd() * 6.283;
    (out.vine ??= []).push([x + Math.cos(a) * range(2.5, 5), height(x, z) + range(10, 14) * k, z + Math.sin(a) * range(2.5, 5), rnd() * 6.28, range(0.6, 1.2), 0]);
  }
  return out;
}

const FERN: Leafage = { lo: 0x1a3a14, mid: 0x4f7a22, hi: 0xb9cf52, through: 1.2 };
const FIR: Leafage = { lo: 0x0c1f16, mid: 0x1f4224, hi: 0x6f8c3c, through: 0.7 };
const LOOKS: Record<string, Leafage> = {
  'giant-a': FIR, 'giant-b': FIR, 'giant-a-lite': FIR, 'giant-b-lite': FIR, gate: FIR, 'fir-a': { ...FIR, mid: 0x28502a, hi: 0x86a048 }, 'fir-b': { ...FIR, mid: 0x24503a, hi: 0x7aa05a },
  'maple-a': { lo: 0x7a4a10, mid: 0xc98a1c, hi: 0xffd65a, through: 1.5 }, 'maple-b': { lo: 0x7a2f10, mid: 0xc9621c, hi: 0xffae4a, through: 1.5 },
  'shrub-a': { lo: 0x15330f, mid: 0x4a7420, hi: 0xbccf4e, through: 1.1 }, 'shrub-b': { lo: 0x10301c, mid: 0x2f6434, hi: 0x8fb858, through: 0.9 }, 'shrub-c': { lo: 0x2c3610, mid: 0x7d8a26, hi: 0xdfd25c, through: 1.2 },
  fern: FERN, 'fern-b': { lo: 0x12331c, mid: 0x36682c, hi: 0x9cc452, through: 1.1 },
  coral: { ...FERN, petal: [0xc8402a, 0xffb28a], through: 1.5 }, 'coral-b': { ...FERN, petal: [0xe0603a, 0xffd0a0], through: 1.5 },
  gold: { ...FERN, petal: [0xc98a12, 0xffe27a], through: 1.4 }, 'gold-b': { ...FERN, petal: [0xd8a020, 0xfff0a0], through: 1.4 },
  lupin: { ...FERN, petal: [0x4a2c9a, 0xb79cff], through: 1.2, glow: 0.25 }, rose: { ...FERN, petal: [0x8a2c8a, 0xf0a0f0], through: 1.3, glow: 0.2 },
  seed: { lo: 0x3a4a18, mid: 0x93953c, hi: 0xe6d98a, petal: [0xb08a44, 0xf6e6ae], through: 1.2 }, sedge: { lo: 0x34481a, mid: 0x86943a, hi: 0xdcd884, through: 1.2 },
  daisy: { ...FERN, petal: [0xd8c8a0, 0xfffbe8] }, vine: { lo: 0x0e240c, mid: 0x2c5020, hi: 0x86a446, through: 1.2 }, ivy: { lo: 0x10280f, mid: 0x325a22, hi: 0x8cb04a, through: 0.7 },
};
/** Plants that share a model with another. */
const MODEL: Record<string, string> = { coral: 'plume', 'coral-b': 'plume-b', gold: 'plume-b', 'gold-b': 'plume', rose: 'lupin' };
/** Drawn no farther than this from the eye (m); big things always. */
const REACH: Record<string, number> = { fern: 46, 'fern-b': 46, seed: 34, sedge: 34, daisy: 30, 'toad-a': 50, 'toad-b': 50, 'lamp-a': 60, 'lamp-b': 60, 'rock-c': 70 };
/** From here on the light version stands in. */
const LITE_FROM = 46;
const SOLID = new Set(['gate', 'log', 'cliff-a', 'cliff-b', 'cliff-c', 'rock-a', 'rock-b', 'giant-a', 'giant-b', 'toad-big']);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ball = new THREE.Sphere();
const _v = new THREE.Vector3();

interface Kind {
  meshes: THREE.InstancedMesh[];
  lite: THREE.InstancedMesh[];
  at: THREE.Matrix4[];
  where: Float32Array;
  reach: number;
}

export interface AmberfallHost {
  ground(x: number, z: number): number;
  physics: Physics;
  fall: THREE.Material;
  waterScene: THREE.Object3D;
  base: string;
}

/** The glen's picture (#299). Models: `assets-src/blender/world/deepwood.py`; where it lies: `amberfall.ts`. */
export class AmberfallScene {
  readonly group = new THREE.Group();
  /** Drawn over the finished frame: the fall and its mist. */
  readonly over = new THREE.Group();
  private readonly kinds: Kind[] = [];
  private readonly solid = grown();
  private readonly eye = new THREE.Vector3(Infinity, 0, 0);
  private readonly mist: THREE.ShaderMaterial;

  constructor(gltf: GLTF, private readonly host: AmberfallHost) {
    this.group.name = 'amberfall';
    void loadSurfaces(host.base);
    loadLeaves(host.base);
    const pieces = unpack(gltf, true);
    for (const [name, at] of Object.entries(amberPlants(host.ground))) this.plant(pieces, name, at);
    this.mist = this.falls();
    host.waterScene.add(this.over);
  }

  private plant(pieces: ReadonlyMap<string, Piece>, name: string, at: readonly Stand[]): void {
    const model = `dw-${MODEL[name] ?? name}`;
    const matrices = at.map(([x, y, z, yaw, k, tilt = 0]) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt, yaw, 0, 'YXZ')), _s.set(k, k, k)));
    const make = (tag: string, count: number): THREE.InstancedMesh[] => {
      const made: THREE.InstancedMesh[] = [];
      for (const part of [model + tag, `${model}${tag}-leaf`]) {
        const piece = pieces.get(part);
        if (!piece) continue;
        const leaf = part.endsWith('-leaf');
        const mesh = new THREE.InstancedMesh(piece.geometry, leaf ? this.leaves(name) : this.solid, count);
        mesh.name = part;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (leaf) mesh.customDepthMaterial = leafShade();
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        this.group.add(mesh);
        made.push(mesh);
      }
      return made;
    };
    const kind: Kind = { meshes: make('', at.length), lite: make('-lite', at.length), at: matrices, where: new Float32Array(at.flatMap(([x, , z]) => [x, z])), reach: REACH[name] ?? Infinity };
    this.kinds.push(kind);
    // Nothing this low throws a shadow worth its price.
    if (kind.reach < 40) for (const mesh of kind.meshes) mesh.castShadow = false;
    if (SOLID.has(name)) {
      const body = pieces.get(`${model}-lite`) ?? pieces.get(model);
      if (body) for (const m of matrices) this.collide(body.geometry, m);
    }
    if (name.startsWith('lamp')) at.forEach(([x, y, z], i) => {
      if (i % 2 === 0) mood.lamps.push({ x, y: y + 0.5, z, reach: 3.4, color: new THREE.Color(0xffb45a), power: 0.34 });
    });
  }

  private readonly looks = new Map<Leafage, THREE.MeshStandardMaterial>();
  private leaves(name: string): THREE.MeshStandardMaterial {
    const look = LOOKS[name] ?? FERN;
    let m = this.looks.get(look);
    if (!m) this.looks.set(look, (m = leafage(look)));
    return m;
  }

  private collide(g: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    if (!g.boundingSphere) g.computeBoundingSphere();
    const ball = _ball.copy(g.boundingSphere!).applyMatrix4(matrix);
    this.host.physics.addTrimeshLater({ x: ball.center.x, z: ball.center.z, r: ball.radius }, (): MeshShape => {
      const src = g.getAttribute('position').array as Float32Array;
      const v = new Float32Array(src.length);
      for (let i = 0; i < v.length; i += 3) _v.fromArray(src, i).applyMatrix4(matrix).toArray(v, i);
      return { v, index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: v.length / 3 }, (_, i) => i) };
    });
  }

  /** Three veils over the wall, and the mist they stand in. */
  private falls(): THREE.ShaderMaterial {
    const { pool, floor } = AMBER;
    for (const [dx, dz, top, wide] of [[0.4, 11.2, 19.5, 3.6], [-3.6, 10.9, 17, 1.7], [3.9, 11, 15.5, 1.3], [-1.9, 11.6, 20, 1.1]] as const) {
      const foot = pool.level - 0.3;
      const tall = floor[1] + top - foot;
      const shape = new THREE.PlaneGeometry(wide, tall, 6, 16);
      const pos = shape.getAttribute('position');
      const uv = shape.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) {
        const down = tall / 2 - pos.getY(i);
        uv.setY(i, down);
        pos.setZ(i, Math.sqrt(Math.max(0, down)) * 0.62 + Math.cos((pos.getX(i) / wide) * 3) * 0.3);
        pos.setX(i, pos.getX(i) * (1 + down * 0.022));
      }
      const mesh = new THREE.Mesh(shape, this.host.fall);
      mesh.position.set(pool.x + dx, foot + tall / 2, pool.z + dz);
      mesh.rotation.y = Math.PI;
      mesh.name = 'amber-fall';
      mesh.renderOrder = 3;
      this.over.add(mesh);
    }
    const puffs = 34;
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const rnd = mulberry32(5);
    const at = new Float32Array(puffs * 4);
    for (let i = 0; i < puffs; i++) at.set([pool.x + (rnd() - 0.5) * 15, pool.level + 0.5 + rnd() ** 2 * 7, pool.z + 9.5 - rnd() * 9, 2.6 + rnd() * 3.4], i * 4);
    quad.setAttribute('aPuff', new THREE.InstancedBufferAttribute(at, 4));
    quad.instanceCount = puffs;
    const material = new THREE.ShaderMaterial({
      name: 'amber-mist',
      uniforms: { ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, uClock: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aPuff;
        uniform float uClock;
        varying vec2 vQ;
        varying vec3 vP;
        varying float vOwn;
        void main() {
          vQ = position.xy;
          vOwn = fract(aPuff.x * 7.3 + aPuff.z);
          vec3 c = aPuff.xyz;
          // It rises and drifts out over the water, and begins again.
          float t = fract(uClock * (0.035 + 0.03 * vOwn) + vOwn);
          c.y += t * 2.4;
          c.z -= t * 3.2;
          vP = c;
          vec4 v = viewMatrix * vec4(c, 1.0);
          v.xy += position.xy * aPuff.w * (0.7 + 0.6 * t);
          vOwn = sin(t * 3.1416);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        ${OVERLAY_GLSL}
        varying vec2 vQ;
        varying vec3 vP;
        varying float vOwn;
        uniform float uClock;
        void main() {
          float gap = overlayGap();
          if (gap < 0.0) discard;
          float r = length(vQ);
          vec2 q = vQ * 2.1 + vP.xz * 0.37;
          float n = 0.5 + 0.25 * (sin(q.x * 2.3 + 1.7 * sin(q.y * 1.9 + uClock * 0.35)) + sin(q.y * 2.9 - 1.3 * sin(q.x * 1.6 - uClock * 0.27)));
          float a = smoothstep(1.0, 0.1, r + 0.35 * (n - 0.5));
          a *= a * vOwn * 0.15 * (0.4 + 1.2 * n) * smoothstep(0.0, 2.6, gap);
          vec3 ray = vP - cameraPosition;
          float toward = pow(max(dot(normalize(ray), M_SUN_DIR), 0.0), 2.0);
          vec3 col = mix(M_SHADE * 1.5 + 0.1, M_SUN * 1.05, 0.4 + 0.45 * toward);
          vec4 air = moodHaze(ray, cameraPosition.y);
          gl_FragColor = vec4(mix(col, air.rgb, air.a * 0.7), a);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(quad, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.name = 'amber-mist';
    this.over.add(mesh);
    return material;
  }

  /** Before a frame: what stands near is drawn in full, what stands far in few strokes or not at all. */
  update(eye: THREE.Vector3, time: number): void {
    const far = Math.hypot(eye.x - AMBER.x, eye.z - AMBER.z);
    this.group.visible = far < 420;
    this.over.visible = far < 200;
    if (!this.group.visible) return;
    tellLeaves(time);
    this.mist.uniforms.uClock.value = time;
    if (this.eye.distanceToSquared(eye) < 4) return;
    this.eye.copy(eye);
    for (const kind of this.kinds) {
      let [full, light] = [0, 0];
      for (let i = 0; i < kind.at.length; i++) {
        const d = Math.hypot(kind.where[i * 2] - eye.x, kind.where[i * 2 + 1] - eye.z);
        if (d > kind.reach) continue;
        if (kind.lite.length && d > LITE_FROM) {
          for (const mesh of kind.lite) mesh.setMatrixAt(light, kind.at[i]);
          light++;
        } else {
          for (const mesh of kind.meshes) mesh.setMatrixAt(full, kind.at[i]);
          full++;
        }
      }
      for (const [list, count] of [[kind.meshes, full], [kind.lite, light]] as const) for (const mesh of list) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
