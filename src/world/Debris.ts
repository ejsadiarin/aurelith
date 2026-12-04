import * as THREE from 'three';
import type { Terrain } from './Terrain';
import { rockGeometry } from './geometry';

export const DEBRIS_CAPACITY = 180;

export interface DebrisSpawn {
  x: number;
  y: number;
  z: number;
  count: number;
  colors: number[];
  speed?: number;
  up?: number;
  size?: number;
  spread?: number;
  height?: number;
  life?: number;
  /** Elongated splinters and leaf cards read better than round stones. */
  splinter?: number;
}

interface DebrisBody {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  wx: number;
  wy: number;
  wz: number;
  sx: number;
  sy: number;
  sz: number;
  size: number;
  r: number;
  g: number;
  b: number;
  age: number;
  life: number;
  bounces: number;
  settled: boolean;
  groundY: number;
}

const _matrix = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const GRAVITY = 25;

function makeBody(): DebrisBody {
  return {
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    size: 0.2,
    r: 1,
    g: 1,
    b: 1,
    age: 0,
    life: 1,
    bounces: 0,
    settled: false,
    groundY: 0,
  };
}

/**
 * A fixed-size, allocation-free debris field. One InstancedMesh draws every
 * splinter, leaf and stone chunk; bodies bounce against the live heightfield,
 * settle, then shrink away. Used by the destruction manager and the VFX layer.
 */
export class DebrisField {
  readonly mesh: THREE.InstancedMesh;
  private readonly terrain: Terrain;
  private readonly bodies: DebrisBody[] = [];
  private readonly free: number[] = [];
  private quality = 1;
  private active = 0;
  /** Settings → Physics debris cap (#9); bounded by the pool capacity. */
  private maxActive = DEBRIS_CAPACITY;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    const geometry = rockGeometry(481, 0, 0.52);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.015,
      dithering: true,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, DEBRIS_CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'DestructionDebris';

    _pos.set(0, -999, 0);
    _quat.identity();
    _scale.set(0, 0, 0);
    _matrix.compose(_pos, _quat, _scale);
    for (let i = 0; i < DEBRIS_CAPACITY; i++) {
      const body = makeBody();
      this.bodies.push(body);
      this.free.push(DEBRIS_CAPACITY - 1 - i);
      this.mesh.setMatrixAt(i, _matrix);
      this.mesh.setColorAt(i, _color.setRGB(0.2, 0.18, 0.16));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  get activeCount(): number {
    return this.active;
  }

  setQuality(scale: number): void {
    this.quality = THREE.MathUtils.clamp(scale, 0.45, 1);
  }

  setBudget(maxActive: number): void {
    this.maxActive = Math.max(8, Math.min(DEBRIS_CAPACITY, Math.round(maxActive)));
  }

  spawn(opts: DebrisSpawn): number {
    const cap = Math.round(opts.count * this.quality);
    const speed = opts.speed ?? 4.2;
    const up = opts.up ?? 4.6;
    const size = opts.size ?? 0.24;
    const spread = opts.spread ?? 0.42;
    const height = opts.height ?? 0.8;
    const life = opts.life ?? 9;
    const splinter = opts.splinter ?? 0.2;
    let spawned = 0;
    for (let n = 0; n < cap; n++) {
      if (this.active >= this.maxActive) break;
      const index = this.free.pop();
      if (index === undefined) break;
      const body = this.bodies[index];
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * spread;
      const lift = Math.random();
      body.active = true;
      body.x = opts.x + Math.cos(angle) * radius;
      body.y = opts.y + lift * height;
      body.z = opts.z + Math.sin(angle) * radius;
      const burst = speed * (0.45 + Math.random() * 0.9);
      body.vx = Math.cos(angle) * burst + (Math.random() - 0.5) * 1.2;
      body.vz = Math.sin(angle) * burst + (Math.random() - 0.5) * 1.2;
      body.vy = up * (0.35 + Math.random() * 0.95) + lift * 1.5;
      body.rx = Math.random() * Math.PI * 2;
      body.ry = Math.random() * Math.PI * 2;
      body.rz = Math.random() * Math.PI * 2;
      body.wx = (Math.random() - 0.5) * 15;
      body.wy = (Math.random() - 0.5) * 15;
      body.wz = (Math.random() - 0.5) * 15;
      const s = size * (0.38 + Math.random() * 0.95);
      const long = Math.random() < splinter ? 1.7 + Math.random() * 1.6 : 0.82 + Math.random() * 0.5;
      body.size = s;
      body.sx = s * long;
      body.sy = s * (0.42 + Math.random() * 0.62);
      body.sz = s * (0.55 + Math.random() * 0.7);
      const hex = opts.colors[(Math.random() * opts.colors.length) | 0] ?? 0x8a7a62;
      _color.setHex(hex);
      const shade = 0.72 + Math.random() * 0.5;
      body.r = _color.r * shade;
      body.g = _color.g * shade;
      body.b = _color.b * shade;
      body.age = 0;
      body.life = life * (0.72 + Math.random() * 0.55);
      body.bounces = 0;
      body.settled = false;
      body.groundY = this.terrain.heightAt(body.x, body.z);
      this.mesh.setColorAt(index, _color.setRGB(body.r, body.g, body.b));
      this.writeMatrix(index, body, 1);
      spawned++;
      this.active++;
    }
    if (spawned > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
    return spawned;
  }

  private writeMatrix(index: number, body: DebrisBody, fade: number): void {
    _pos.set(body.x, body.y, body.z);
    _euler.set(body.rx, body.ry, body.rz, 'YXZ');
    _quat.setFromEuler(_euler);
    _scale.set(body.sx * fade, body.sy * fade, body.sz * fade);
    _matrix.compose(_pos, _quat, _scale);
    this.mesh.setMatrixAt(index, _matrix);
  }

  update(dt: number): void {
    if (this.active === 0) return;
    const step = dt > 0.05 ? 0.05 : dt < 0 ? 0 : dt;
    if (step <= 0) return;

    for (let i = 0; i < DEBRIS_CAPACITY; i++) {
      const body = this.bodies[i];
      if (!body.active) continue;
      body.age += step;

      if (!body.settled) {
        const drag = Math.max(0, 1 - 0.42 * step);
        body.vx *= drag;
        body.vz *= drag;
        body.vy -= GRAVITY * step;
        body.x += body.vx * step;
        body.y += body.vy * step;
        body.z += body.vz * step;
        body.rx += body.wx * step;
        body.ry += body.wy * step;
        body.rz += body.wz * step;

        if ((body.age * 20) % 1 < 0.35) body.groundY = this.terrain.heightAt(body.x, body.z);
        const floor = body.groundY + body.sy * 0.35;
        if (body.y <= floor) {
          body.y = floor;
          if (body.vy < -1.1 && body.bounces < 2) {
            body.vy = -body.vy * 0.33;
            body.vx *= 0.55;
            body.vz *= 0.55;
            body.wx *= 0.58;
            body.wy *= 0.58;
            body.wz *= 0.58;
            body.bounces++;
          } else {
            body.vy = 0;
            body.vx *= 0.35;
            body.vz *= 0.35;
            body.wx *= 0.4;
            body.wy *= 0.4;
            body.wz *= 0.4;
            body.settled = true;
            body.groundY = this.terrain.heightAt(body.x, body.z);
            body.y = body.groundY + body.sy * 0.35;
          }
        }
      } else {
        // Settled chunks follow the ground if a later crater opens beneath them.
        if ((body.age * 8) % 1 < 0.12) body.groundY = this.terrain.heightAt(body.x, body.z);
        body.y = body.groundY + body.sy * 0.35;
      }

      const remain = body.life - body.age;
      const fade = remain < 0.9 ? Math.max(0, remain / 0.9) : 1;
      this.writeMatrix(i, body, fade);

      if (remain <= 0) {
        body.active = false;
        _pos.set(body.x, body.y, body.z);
        _quat.identity();
        _scale.set(0, 0, 0);
        _matrix.compose(_pos, _quat, _scale);
        this.mesh.setMatrixAt(i, _matrix);
        this.free.push(i);
        this.active--;
        if (this.active === 0) break;
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < DEBRIS_CAPACITY; i++) {
      const body = this.bodies[i];
      if (!body.active) continue;
      body.active = false;
      _pos.set(0, -999, 0);
      _quat.identity();
      _scale.set(0, 0, 0);
      _matrix.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _matrix);
    }
    this.free.length = 0;
    for (let i = DEBRIS_CAPACITY - 1; i >= 0; i--) this.free.push(i);
    this.active = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
