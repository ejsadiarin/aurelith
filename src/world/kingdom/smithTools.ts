import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FORGE } from './smithWork';

/** What Borin works with (#285): hammer, tongs, mug, his block, tub and keg, and what flies when the hammer lands. */
type Part = [geometry: THREE.BufferGeometry, colour: number, at?: readonly [number, number, number], turn?: readonly [number, number, number], shine?: number];

const WOOD = 0x8a5e3a, OAK = 0x5b3d29, IRON = 0x565c69, STEEL = 0xaab2bf, BRASS = 0xcf9a3f, HIDE = 0x4c2c20;

/** One mesh with the attributes of the weapons' cel surface (`CelKit.look`): a colour, and how much it shines. */
function welded(parts: readonly Part[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const e = new THREE.Euler();
  const ready = parts.map(([source, colour, at = [0, 0, 0], turn = [0, 0, 0], shine = 0]) => {
    const g = source.index ? source.toNonIndexed() : source;
    if (g !== source) source.dispose();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e.set(...turn)).setPosition(...at));
    const n = g.getAttribute('position').count;
    c.set(colour);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_v, i) => [c.r, c.g, c.b][i % 3]), 3));
    g.setAttribute('aForge', new THREE.BufferAttribute(new Float32Array(n * 2).map((_v, i) => (i % 2 ? 0 : shine)), 2));
    return g;
  });
  const out = mergeGeometries(ready)!;
  for (const g of ready) g.dispose();
  return out;
}
const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
const rod = (top: number, low: number, h: number, n = 10): THREE.BufferGeometry => new THREE.CylinderGeometry(top, low, h, n);

/** From the grip (0) up its handle to the head; its faces look along ±z. */
export const HAMMER = 0.4;
export const hammer = (): THREE.BufferGeometry => welded([
  [rod(0.015, 0.018, HAMMER + 0.1, 8), WOOD, [0, HAMMER / 2 - 0.05, 0]],
  [rod(0.0205, 0.0205, 0.13, 8), HIDE, [0, 0, 0]],
  [box(0.07, 0.074, 0.1), IRON, [0, HAMMER, 0], [0, 0, 0], 0.6],
  [rod(0.042, 0.036, 0.05, 8), STEEL, [0, HAMMER, 0.072], [Math.PI / 2, 0, 0], 0.9],
  [rod(0.036, 0.042, 0.05, 8), STEEL, [0, HAMMER, -0.072], [Math.PI / 2, 0, 0], 0.9],
  [rod(0.02, 0.02, 0.012, 8), BRASS, [0, HAMMER + 0.043, 0], [0, 0, 0], 0.7],
]);

/** Tongs from the hand along +y; the iron they hold is a mesh of its own, `BAR` of it before their jaws. */
export const TONGS = 0.36;
export const BAR = 0.3;
export const tongs = (): THREE.BufferGeometry => welded([
  [rod(0.007, 0.008, TONGS, 6), IRON, [0.012, TONGS / 2 - 0.06, 0], [0, 0, 0.05], 0.4],
  [rod(0.007, 0.008, TONGS, 6), IRON, [-0.012, TONGS / 2 - 0.06, 0], [0, 0, -0.05], 0.4],
  [rod(0.013, 0.013, 0.03, 8), IRON, [0, TONGS * 0.62, 0], [Math.PI / 2, 0, 0], 0.4],
  [box(0.014, 0.12, 0.02), IRON, [0.013, TONGS * 0.84, 0], [0, 0, -0.04], 0.4],
  [box(0.014, 0.12, 0.02), IRON, [-0.013, TONGS * 0.84, 0], [0, 0, 0.04], 0.4],
]);
/** A blade to be: from its tang in the jaws to a point. */
export function bar(): THREE.BufferGeometry {
  const g = box(0.036, BAR, 0.012);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.45);
  g.translate(0, TONGS * 0.86 + BAR / 2, 0);
  return g;
}
export const mug = (): THREE.BufferGeometry => welded([
  [rod(0.05, 0.058, 0.13, 12), WOOD, [0, 0.03, 0]],
  [rod(0.056, 0.056, 0.014, 12), BRASS, [0, 0.075, 0], [0, 0, 0], 0.7],
  [rod(0.061, 0.061, 0.014, 12), BRASS, [0, -0.015, 0], [0, 0, 0], 0.7],
  [rod(0.043, 0.043, 0.012, 12), 0xf6ead0, [0, 0.095, 0]],
  [new THREE.TorusGeometry(0.036, 0.009, 6, 12), WOOD, [0, 0.03, 0.075], [0, Math.PI / 2, 0]],
]);

/** What stands about for him: in the shop's own space. */
export function furniture(): THREE.BufferGeometry {
  const { anvil, back, block, floor, tub, keg } = FORGE;
  const [bx, bz] = [anvil.x - back * Math.sin(anvil.turn), anvil.z - back * Math.cos(anvil.turn)];
  const parts: Part[] = [];
  const turned = (x: number, z: number): [number, number] => [bx + x * Math.cos(anvil.turn) + z * Math.sin(anvil.turn), bz - x * Math.sin(anvil.turn) + z * Math.cos(anvil.turn)];
  // The block: three thick planks on two sleepers, bound in iron, a step at its back.
  for (const x of [-0.31, 0, 0.31]) {
    const [px, pz] = turned(x, -0.08);
    parts.push([box(0.298, 0.09, 0.78), x ? WOOD : 0x7c5434, [px, floor + block - 0.045, pz], [0, anvil.turn, 0]]);
  }
  for (const z of [-0.36, 0.2]) {
    const [px, pz] = turned(0, z);
    parts.push([box(0.9, block - 0.09, 0.16), OAK, [px, floor + (block - 0.09) / 2, pz], [0, anvil.turn, 0]]);
  }
  for (const x of [-0.45, 0.45]) {
    const [px, pz] = turned(x, -0.08);
    parts.push([box(0.02, 0.07, 0.8), IRON, [px, floor + block - 0.05, pz], [0, anvil.turn, 0], 0.4]);
  }
  const [sx, sz] = turned(0, -0.64);
  parts.push([box(0.8, block / 2, 0.32), OAK, [sx, floor + block / 4, sz], [0, anvil.turn, 0]]);
  const staves = (x: number, z: number, high: number, r: number, belly: number, top: number): void => {
    const g = new THREE.CylinderGeometry(r, r * 0.94, high, 14, 4);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const k = 1 + belly * (1 - (p.getY(i) / (high / 2)) ** 2);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    parts.push([g, WOOD, [x, floor + high / 2, z]]);
    for (const y of [0.16, 0.84]) parts.push([rod(r * (1 + belly * 0.62), r * (1 + belly * 0.62), 0.035, 14), IRON, [x, floor + high * y, z], [0, 0, 0], 0.4]);
    parts.push([rod(r * 0.88, r * 0.88, 0.02, 14), top, [x, floor + high + 0.002, z]]);
  };
  staves(tub.x, tub.z, tub.high, 0.3, 0.07, 0x31586f);
  staves(keg.x, keg.z, keg.high, 0.25, 0.1, OAK);
  return welded(parts);
}

/** The shop is modelled with a hot bar and a hammer lying on its anvil (`smith()` in caldrath_shops.py): both are in his hands now. `shop`: whatever holds its meshes. */
export function clearAnvil(shop: THREE.Object3D): void {
  const { anvil, top } = FORGE;
  shop.traverse((o) => {
    const low = o.name === 'cd-shop-smith-glass' ? top - 0.02 : o.name === 'cd-shop-smith' ? top + 0.012 : null;
    const { geometry } = o as THREE.Mesh;
    const index = geometry?.getIndex();
    if (low === null || !index) return;
    const p = geometry.getAttribute('position');
    const lies = (i: number): boolean => {
      const v = index.getX(i);
      return p.getY(v) > low && p.getY(v) < top + 0.3 && Math.abs(p.getX(v) - anvil.x) < 1.1 && Math.abs(p.getZ(v) - anvil.z) < 0.65;
    };
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) if (!(lies(i) && lies(i + 1) && lies(i + 2))) kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    if (kept.length < index.count) geometry.setIndex(kept);
  });
}

const SPARKS = 56;
const PUFFS = 12;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
const _turn = new THREE.Quaternion();

/** One wisp of steam: soft at its rim, uneven within. */
function wisp(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  for (const [x, y, r, a] of [[32, 32, 30, 0.5], [22, 28, 18, 0.4], [42, 36, 18, 0.45], [34, 20, 14, 0.35], [28, 44, 15, 0.35]]) {
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, `rgba(255,255,255,${a})`);
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Sparks off the anvil and steam off the tub: two small pools, no light of their own. World space. */
export class ForgeAir {
  readonly group = new THREE.Group();
  private readonly sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), SPARKS);
  private readonly steam = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xe9eef4, map: wisp(), transparent: true, opacity: 0.4, depthWrite: false }), PUFFS);
  private readonly at = new Float32Array(SPARKS * 3);
  private readonly by = new Float32Array(SPARKS * 3);
  /** Seconds still to live, of how many. */
  private readonly left = new Float32Array(SPARKS);
  private readonly of = new Float32Array(SPARKS);
  private readonly puffs = Array.from({ length: PUFFS }, () => ({ at: new THREE.Vector3(), age: 9, size: 0 }));
  private next = 0;
  private nextPuff = 0;
  private due = 0;
  /** How the eye stood when it last saw the steam: every wisp faces it. */
  private readonly eye = new THREE.Quaternion();
  /** Where sparks come to rest. */
  floor = 0;

  constructor() {
    this.group.name = 'forge-air';
    this.steam.onBeforeRender = (_r, _s, camera) => void camera.getWorldQuaternion(this.eye);
    for (const mesh of [this.sparks, this.steam]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    for (let i = 0; i < SPARKS; i++) this.sparks.setColorAt(i, _c.setRGB(3, 2, 1));
    this.update(0);
  }

  burst(at: THREE.Vector3, many: number, hot: number): void {
    for (let n = 0; n < many; n++) {
      const i = (this.next = (this.next + 1) % SPARKS);
      const a = Math.random() * Math.PI * 2;
      const v = 1.3 + Math.random() * 2.6;
      this.at.set([at.x, at.y, at.z], i * 3);
      this.by.set([Math.cos(a) * v, 0.5 + Math.random() * 2.3, Math.sin(a) * v], i * 3);
      this.left[i] = this.of[i] = (0.3 + Math.random() * 0.45) * (0.6 + 0.4 * hot);
    }
  }

  /** Steam from there as long as it is called. */
  puff(at: THREE.Vector3, dt: number): void {
    this.due -= dt;
    if (this.due > 0) return;
    this.due = 0.13;
    const p = this.puffs[(this.nextPuff = (this.nextPuff + 1) % PUFFS)];
    p.at.copy(at).x += (Math.random() - 0.5) * 0.24;
    p.at.z += (Math.random() - 0.5) * 0.24;
    p.age = 0;
    p.size = 0.13 + Math.random() * 0.1;
  }

  update(dt: number): void {
    const fall = Math.exp(-1.6 * dt);
    for (let i = 0; i < SPARKS; i++) {
      this.left[i] = Math.max(0, this.left[i] - dt);
      const j = i * 3;
      const k = this.of[i] > 0 ? this.left[i] / this.of[i] : 0;
      this.by[j] *= fall;
      this.by[j + 2] *= fall;
      this.by[j + 1] -= 9 * dt;
      for (let c = 0; c < 3; c++) this.at[j + c] += this.by[j + c] * dt;
      if (this.at[j + 1] < this.floor) {
        this.at[j + 1] = this.floor;
        this.by[j + 1] *= -0.3;
      }
      _v.fromArray(this.by, j);
      const v = _v.length();
      const thin = 0.0045 * Math.min(1, k * 2.5);
      _m.compose(_s.fromArray(this.at, j), v > 1e-3 ? _q.setFromUnitVectors(UP, _v.divideScalar(v)) : _q.identity(), _v.set(thin, thin + 0.011 * v * Math.min(1, k * 2), thin));
      this.sparks.setMatrixAt(i, _m);
      this.sparks.setColorAt(i, _c.setRGB(3.2, 0.5 + 2.1 * k, 0.1 + 0.9 * k * k));
    }
    this.sparks.instanceMatrix.needsUpdate = true;
    this.sparks.instanceColor!.needsUpdate = true;
    this.puffs.forEach((p, i) => {
      p.age += dt;
      const k = p.age / 1.9;
      p.at.y += dt * (0.62 - 0.2 * Math.min(1, k));
      const r = k < 1 ? p.size * (0.9 + 2.2 * k) * Math.min(1, (1 - k) * 2.2) : 0;
      this.steam.setMatrixAt(i, _m.compose(p.at, _q.copy(this.eye).multiply(_turn.setFromAxisAngle(AHEAD, i * 1.7 + p.age * 0.4)), _s.set(r, r, r)));
    });
    this.steam.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.sparks, this.steam]) {
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}
