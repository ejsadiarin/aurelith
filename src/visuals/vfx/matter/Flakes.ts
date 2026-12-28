import * as THREE from 'three';
import { PAL, SUN_DIR } from '../../../world/palette';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';
import { vfxNoise } from '../kit/noise';

/**
 * Small solid things skills throw about (#83): petals and reed leaves that ride
 * the air, chips and slabs of broken stone. Lit by the sun like the world; one
 * program, one instanced draw per shape.
 */
export type FlakeKind = 'petal' | 'reed' | 'stone';

export interface FlakeSpawn {
  kind: FlakeKind;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  size: number;
  /** Seconds it lives, the shrinking end included. */
  life: number;
  delay?: number;
  color: number;
  /** Turn round a point on the ground instead of flying: the point, how far out, radians per second. */
  orbit?: { x: number; z: number; r: number; speed: number; angle: number };
}

/** A slab levered up out of the ground: it stands, then settles back. */
export interface SlabSpawn {
  x: number;
  z: number;
  /** Way it leans (unit), and how far from upright (radians). */
  dx: number;
  dz: number;
  lean: number;
  height: number;
  width: number;
  delay?: number;
  stand?: number;
  color: number;
}

interface Flake {
  active: boolean;
  slab: boolean;
  t: number;
  delay: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  sz: number;
  floor: number;
  seed: number;
  rested: boolean;
  orbit: boolean;
  ox: number;
  oz: number;
  or: number;
  os: number;
  oa: number;
  q: THREE.Quaternion;
  spin: THREE.Vector3;
  color: THREE.Color;
}

const CAPACITY: Record<FlakeKind, number> = { petal: 280, reed: 110, stone: 170 };
/** How each shape falls: gravity, drag, and how much it flutters. */
const FALL: Record<FlakeKind, readonly [gravity: number, drag: number, flutter: number]> = {
  petal: [1.9, 1.7, 1.5],
  reed: [3, 1.5, 1.1],
  stone: [20, 0.05, 0],
};
const RISE = 0.09;

const VERT = /* glsl */ `
  attribute vec4 iTint; // rgb, seed
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec3 vP;
  varying float vViewZ;
  flat varying vec4 vTint;
  #include <fog_pars_vertex>
  void main() {
    vTint = iTint;
    vP = position;
    vec4 world = instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    mat3 basis = mat3(instanceMatrix);
    vN = normalize(basis * (normal / vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]))));
    vec4 mvPosition = viewMatrix * world;
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uStone;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec3 vP;
  varying float vViewZ;
  flat varying vec4 vTint;
  ${MATTER_DEPTH_GLSL}
  #include <fog_pars_fragment>
  void main() {
    if (sceneGap(vViewZ) < 0.0) discard;
    vec3 n = normalize(vN);
    vec3 eye = normalize(cameraPosition - vWorld);
    if (dot(n, eye) < 0.0) n = -n;
    float lambert = dot(n, uSunDir);
    vec3 sky = mix(vec3(0.42, 0.36, 0.27), vec3(0.42, 0.55, 0.74), n.y * 0.5 + 0.5);
    vec3 tint = vTint.rgb;
    vec3 color;
    if (uStone > 0.5) {
      vec3 p = vP * 1.7 + vTint.w;
      float grain = texture2D(uNoise, p.xy * 0.8 + p.z * 0.4).r;
      float fine = texture2D(uNoise, p.zy * 2.7 - p.x).g;
      // Fresh break: paler, with darker seams.
      tint *= 0.62 + 0.5 * grain + 0.35 * (fine - 0.5);
      tint = mix(tint, tint * 0.45, smoothstep(0.08, 0.0, abs(grain - 0.5)) * 0.6);
      color = tint * (sky * 0.62 + uSunColor * max(lambert, 0.0) * 0.8);
    } else {
      // Thin enough for the sun to come through; a midrib and a darker root.
      float rib = smoothstep(0.05, 0.0, abs(vP.x)) * 0.14;
      tint *= 0.86 + 0.22 * vP.y - rib;
      float through = max(-lambert, 0.0) * 0.55 + pow(max(dot(-eye, uSunDir), 0.0), 3.0) * 0.35;
      color = tint * (sky * 0.7 + uSunColor * (max(lambert, 0.0) * 0.62 + through));
    }
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

/** A cupped petal, notched at the tip: x across, y root to tip. */
function petalGeometry(): THREE.BufferGeometry {
  return leaf([[0, 0.04], [0.2, 0.27], [0.48, 0.42], [0.76, 0.38], [0.94, 0.2]], 0.24, 0.86);
}

/** A torn reed leaf: long, narrow, bent. */
function reedGeometry(): THREE.BufferGeometry {
  return leaf([[0, 0.05], [0.25, 0.11], [0.6, 0.09], [1, 0.004]], 0.16, 1);
}

/** Rows of (height, half width), cupped by `cup`; `notch` is the height of the middle of the last row. */
function leaf(rows: Array<[number, number]>, cup: number, notch: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  rows.forEach(([y, w], i) => {
    const lift = Math.sin(y * Math.PI * 0.8) * cup;
    pos.push(-w, y - 0.5, lift + w * cup * 0.9, 0, (i === rows.length - 1 ? notch : y) - 0.5, lift, w, y - 0.5, lift + w * cup * 0.9);
    if (i > 0) {
      const a = (i - 1) * 3;
      for (const k of [0, 1]) idx.push(a + k, a + k + 1, a + k + 3, a + k + 1, a + k + 4, a + k + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A broken block, unit high from its foot, flat faces. */
function stoneGeometry(): THREE.BufferGeometry {
  const ring = (y: number, k: number, turn: number): THREE.Vector3[] =>
    [0.1, 1.25, 2.5, 3.6, 4.9].map((a, i) => new THREE.Vector3(Math.cos(a + turn) * k * (0.42 + (i % 2) * 0.12), y + (y > 0.6 ? Math.sin(a * 1.7 + 1) * 0.16 : 0), Math.sin(a + turn) * k * (0.4 + ((i * 3) % 4) * 0.04)));
  const levels = [ring(-0.15, 0.9, 0), ring(0.35, 1.08, 0.12), ring(0.84, 0.72, 0.3)];
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => void pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let l = 0; l < 2; l++) {
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      tri(levels[l][i], levels[l + 1][i], levels[l][j]);
      tri(levels[l][j], levels[l + 1][i], levels[l + 1][j]);
    }
  }
  for (const [ends, flip] of [[levels[2], false], [levels[0], true]] as const) {
    const mid = ends.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(5);
    for (let i = 0; i < 5; i++) tri(mid, flip ? ends[i] : ends[(i + 1) % 5], flip ? ends[(i + 1) % 5] : ends[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

class Pool {
  readonly mesh: THREE.InstancedMesh;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly list: Flake[] = [];
  private cursor = 0;
  count = 0;

  constructor(
    private readonly kind: FlakeKind,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ) {
    const n = CAPACITY[kind];
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iTint', this.tint);
    this.mesh = new THREE.InstancedMesh(geometry, material, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = `matter-${kind}`;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    for (let i = 0; i < n; i++) {
      this.list.push({
        active: false, slab: false, t: 0, delay: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sx: 1, sy: 1, sz: 1, floor: 0, seed: 0, rested: false,
        orbit: false, ox: 0, oz: 0, or: 0, os: 0, oa: 0, q: new THREE.Quaternion(), spin: new THREE.Vector3(), color: new THREE.Color(),
      });
    }
  }

  take(): Flake {
    for (let i = 0; i < this.list.length; i++) {
      this.cursor = (this.cursor + 1) % this.list.length;
      if (!this.list[this.cursor].active) break;
    }
    const f = this.list[this.cursor];
    f.active = true;
    f.slab = false;
    f.orbit = false;
    f.rested = false;
    f.t = 0;
    f.seed = Math.random() * 9;
    return f;
  }

  update(dt: number, groundAt: (x: number, z: number) => number): void {
    const [gravity, drag, flutter] = FALL[this.kind];
    let n = 0;
    for (const f of this.list) {
      if (!f.active) continue;
      if (f.delay > 0) {
        f.delay -= dt;
        if (f.delay > 0) continue;
      }
      f.t += dt;
      if (f.t >= f.life) {
        f.active = false;
        continue;
      }
      const left = f.life - f.t;
      let k = Math.min(1, left / 0.4);
      let sink = 0;
      if (f.slab) {
        // Out in a couple of frames, a little too far, then it stands; at the end it settles back.
        const u = Math.min(1, f.t / RISE);
        const out = u < 1 ? 1.12 * (1 - (1 - u) * (1 - u)) : 1 + 0.12 * Math.exp(-(f.t - RISE) * 18);
        sink = 1 - out * Math.min(1, left / 0.7);
        k = 1;
      } else if (f.orbit) {
        f.oa += f.os * dt;
        f.x = f.ox + Math.sin(f.oa) * f.or;
        f.z = f.oz + Math.cos(f.oa) * f.or;
        f.y = f.floor + Math.abs(Math.sin(f.t * 3.1 + f.seed)) * 0.22;
        k = Math.min(k, f.t / 0.12);
        this.turn(f, dt);
      } else if (!f.rested) {
        const slow = Math.exp(-drag * dt);
        f.vx *= slow;
        f.vz *= slow;
        f.vy = f.vy * slow - gravity * dt;
        const w = flutter * Math.min(1, f.t * 2);
        f.x += (f.vx + Math.sin(f.t * 4.3 + f.seed * 5) * w * 0.55) * dt;
        f.y += (f.vy + Math.cos(f.t * 5.1 + f.seed * 3) * w * 0.35) * dt;
        f.z += (f.vz + Math.cos(f.t * 3.7 + f.seed * 4) * w * 0.55) * dt;
        this.turn(f, dt);
        if (f.y < f.floor + 0.6) f.floor = groundAt(f.x, f.z);
        if (f.y <= f.floor + 0.02 && f.vy < 0) {
          f.y = f.floor + 0.02;
          if (this.kind === 'stone' && f.vy < -3) {
            f.vy *= -0.28;
            f.vx *= 0.5;
            f.vz *= 0.5;
            f.spin.multiplyScalar(0.45);
          } else {
            f.rested = true;
            // Leaves come to lie flat.
            if (this.kind !== 'stone') f.q.setFromEuler(_e.set(-Math.PI / 2 + rnd(-0.25, 0.25), 0, f.seed));
          }
        }
      }
      _p.set(f.x, f.y, f.z);
      if (sink > 0) _p.addScaledVector(_s.set(0, 1, 0).applyQuaternion(f.q), -sink * f.sy * 1.1);
      this.mesh.setMatrixAt(n, _m.compose(_p, f.q, _s.set(f.sx * k, f.sy * k, f.sz * k)));
      this.tint.setXYZW(n, f.color.r, f.color.g, f.color.b, f.seed);
      n++;
    }
    this.count = this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.clearUpdateRanges();
    this.tint.addUpdateRange(0, n * 4);
    this.tint.needsUpdate = true;
  }

  private turn(f: Flake, dt: number): void {
    f.q.premultiply(_q.setFromEuler(_e.set(f.spin.x * dt, f.spin.y * dt, f.spin.z * dt)));
  }

  clear(): void {
    for (const f of this.list) f.active = false;
  }
}

export class Flakes {
  readonly group = new THREE.Group();
  /** Everything ever thrown (harness). */
  spawned = 0;
  groundAt: (x: number, z: number) => number = () => 0;
  private readonly pools: Record<FlakeKind, Pool>;
  private readonly materials: THREE.ShaderMaterial[];

  constructor() {
    const material = (stone: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        name: 'matter-flake',
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          ...matterUniforms,
          uNoise: { value: vfxNoise() },
          uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
          uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.9) },
          uStone: { value: stone },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        fog: true,
        side: THREE.DoubleSide,
      });
    const leafy = material(0);
    const stony = material(1);
    this.materials = [leafy, stony];
    this.pools = { petal: new Pool('petal', petalGeometry(), leafy), reed: new Pool('reed', reedGeometry(), leafy), stone: new Pool('stone', stoneGeometry(), stony) };
    for (const pool of Object.values(this.pools)) this.group.add(pool.mesh);
  }

  spawn(o: FlakeSpawn): void {
    const f = this.pools[o.kind].take();
    this.spawned++;
    f.delay = o.delay ?? 0;
    f.life = o.life;
    f.x = o.x;
    f.y = o.y;
    f.z = o.z;
    f.vx = o.vx ?? 0;
    f.vy = o.vy ?? 0;
    f.vz = o.vz ?? 0;
    f.sx = f.sy = f.sz = o.size;
    if (o.kind === 'stone') {
      f.sx *= rnd(0.7, 1.2);
      f.sz *= rnd(0.6, 1);
    }
    f.floor = this.groundAt(o.x, o.z);
    f.color.setHex(o.color).multiplyScalar(rnd(0.86, 1.1));
    f.q.setFromEuler(_e.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)));
    const s = o.kind === 'stone' ? 14 : 7;
    f.spin.set(rnd(-s, s), rnd(-s, s), rnd(-s, s));
    if (o.orbit) {
      f.orbit = true;
      f.ox = o.orbit.x;
      f.oz = o.orbit.z;
      f.or = o.orbit.r;
      f.os = o.orbit.speed;
      f.oa = o.orbit.angle;
    }
  }

  /** #231: the world does not break: no ground stands up. */
  firm = false;

  slab(o: SlabSpawn): void {
    if (this.firm) return;
    const f = this.pools.stone.take();
    this.spawned++;
    f.slab = true;
    f.delay = o.delay ?? 0;
    f.life = (o.stand ?? 1.6) + 0.7;
    f.x = o.x;
    f.z = o.z;
    f.y = this.groundAt(o.x, o.z) - 0.1;
    f.sx = o.width;
    f.sy = o.height;
    f.sz = o.width * rnd(0.55, 0.85);
    f.color.setHex(o.color).multiplyScalar(rnd(0.85, 1.1));
    f.q.setFromAxisAngle(_s.set(o.dz, 0, -o.dx).normalize(), o.lean).multiply(_q.setFromAxisAngle(_up, rnd(0, 6)));
    f.spin.set(0, 0, 0);
  }

  get active(): number {
    return this.pools.petal.count + this.pools.reed.count + this.pools.stone.count;
  }

  update(dt: number): void {
    for (const pool of Object.values(this.pools)) pool.update(dt, this.groundAt);
  }

  clear(): void {
    for (const pool of Object.values(this.pools)) pool.clear();
  }

  dispose(): void {
    for (const pool of Object.values(this.pools)) {
      pool.mesh.geometry.dispose();
      pool.mesh.dispose();
    }
    for (const m of this.materials) m.dispose();
  }
}
