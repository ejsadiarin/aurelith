import * as THREE from 'three';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';
import { vfxNoise } from '../kit/noise';

/**
 * What steel gives off (#109): hot sparks that fly, fall and bounce, thin lines
 * of light (a glint running up a blade, the star where two edges meet, torn air
 * behind an arrow), and the scars a blow leaves in the ground. Two instanced
 * draws, nothing allocated per blow.
 */
const STREAKS = 640;
const SCARS = 220;
const GLINTS = 8;
/** Metres of scar per laid piece, so it follows the ground. */
const PIECE = 0.45;

const SPARK = 1;
const LINE = 2;

export interface LineSpawn {
  /** Tail and head at birth. */
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** … and at the end (default: where they were). */
  ax1?: number;
  ay1?: number;
  az1?: number;
  bx1?: number;
  by1?: number;
  bz1?: number;
  /** Half width (m) at the tail and at the head; 0 is a point. */
  tail: number;
  head: number;
  life: number;
  delay?: number;
  color: number;
  /** Brightness (1 = as painted, over 1 burns). */
  heat?: number;
  /** 0 light on top of what is there … 1 covers it. */
  cover?: number;
}

export interface ScarSpawn {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Half width (m). */
  width: number;
  life: number;
  /** Seconds until the far end is reached (it is cut, not stamped). */
  run?: number;
  delay?: number;
  /** Sideways bow of the line (m), left of its way. */
  bow?: number;
  /** How dark the cut is, 0–1. */
  depth?: number;
  /** One stretch of a longer furrow: no pointed ends. How far along the whole it begins (m, at least 2). */
  open?: number;
}

interface Streak {
  kind: number;
  t: number;
  life: number;
  delay: number;
  a0: THREE.Vector3;
  b0: THREE.Vector3;
  a1: THREE.Vector3;
  b1: THREE.Vector3;
  tail: number;
  head: number;
  cover: number;
  floor: number;
  color: THREE.Color;
}

interface Scar {
  live: boolean;
  t: number;
  life: number;
  delay: number;
}

interface Glint {
  grip: THREE.Object3D | null;
  tip: THREE.Object3D | null;
  t: number;
  life: number;
  width: number;
  star: number;
  heat: number;
  color: THREE.Color;
}

const STREAK_VERT = /* glsl */ `
  attribute vec4 iA;    // tail, half width there
  attribute vec4 iB;    // head, half width there
  attribute vec4 iTint; // rgb, cover
  uniform vec4 uView;
  varying float vAcross;
  varying float vViewZ;
  flat varying vec4 vTint;
  void main() {
    vTint = iTint;
    vAcross = position.y;
    vec3 a = (viewMatrix * vec4(iA.xyz, 1.0)).xyz;
    vec3 b = (viewMatrix * vec4(iB.xyz, 1.0)).xyz;
    vec3 p = mix(a, b, position.x);
    vec2 way = b.xy / max(0.1, -b.z) - a.xy / max(0.1, -a.z);
    float l = length(way);
    way = l > 1e-5 ? way / l : vec2(1.0, 0.0);
    float w = mix(iA.w, iB.w, position.x);
    // Never thinner than a pixel, or it crawls.
    float px = -p.z * uView.y / projectionMatrix[1][1];
    if (max(iA.w, iB.w) > 0.0) w = max(w, px * 0.55);
    p.xy += vec2(-way.y, way.x) * w * position.y;
    vViewZ = -p.z;
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`;

const STREAK_FRAG = /* glsl */ `
  varying float vAcross;
  varying float vViewZ;
  flat varying vec4 vTint;
  ${MATTER_DEPTH_GLSL}
  void main() {
    if (sceneGap(vViewZ) < 0.0) discard;
    float in_ = 1.0 - abs(vAcross);
    float body = smoothstep(0.0, 0.55, in_);
    vec3 color = vTint.rgb * (0.55 + 0.75 * in_ * in_);
    gl_FragColor = vec4(color * body, vTint.a * body);
  }
`;

const SCAR_VERT = /* glsl */ `
  attribute vec4 iP0;   // where it begins, half width
  attribute vec4 iP1;   // where it ends, strength
  attribute vec4 iPart; // along the scar at both ends (0..1), seed, depth
  attribute vec4 iSide; // the way across at both ends (x, z), how far across it climbs at both
  varying vec2 vUv;
  varying float vViewZ;
  flat varying vec4 vPart;
  flat varying float vStrength;
  void main() {
    float u = position.x;
    vUv = vec2(mix(iPart.x, iPart.y, u), position.y);
    vPart = iPart;
    vStrength = iP1.w;
    vec3 p = mix(iP0.xyz, iP1.xyz, u);
    vec2 across = mix(iSide.xy, vec2(iSide.x, iSide.y), u);
    p.xz += across * iP0.w * position.y;
    p.y += mix(iSide.z, iSide.w, u) * iP0.w * position.y + 0.035;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vViewZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const SCAR_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  varying vec2 vUv;
  varying float vViewZ;
  flat varying vec4 vPart;
  flat varying float vStrength;
  ${MATTER_DEPTH_GLSL}
  void main() {
    float gap = sceneGap(vViewZ);
    // Laid on the ground: a little under or over it still counts, a body in front hides it.
    if (gap < -0.16 || gap > 0.5) discard;
    float n = texture2D(uNoise, vec2(vUv.x * 2.3 + vPart.z, vUv.y * 0.21 + vPart.z * 3.1)).r;
    float ends = vUv.x > 1.5 ? 0.9 : pow(max(0.0, sin(3.14159 * clamp(vUv.x, 0.0, 1.0))), 0.45);
    float d = abs(vUv.y + (n - 0.5) * 0.34) / max(0.02, ends);
    float cut = smoothstep(0.52, 0.2, d);
    float lip = smoothstep(1.0, 0.62, d) * (1.0 - cut) * (0.55 + 0.9 * n);
    float a = max(cut * vPart.w, lip * 0.6) * vStrength;
    if (a < 0.01) discard;
    vec3 behind = texture2D(uSceneColor, gl_FragCoord.xy * uView.xy).rgb;
    // Fresh earth: dark in the cut, thrown up pale beside it.
    vec3 color = mix(behind * vec3(1.32, 1.24, 1.12), behind * vec3(0.24, 0.2, 0.17), cut);
    gl_FragColor = vec4(color * a, a);
  }
`;

const PREMULTIPLIED = {
  transparent: true,
  premultipliedAlpha: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  depthWrite: false,
  side: THREE.DoubleSide,
} as const;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const _star: LineSpawn = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, tail: 0, head: 0, life: 0, color: 0 };
const _scar = { x: 0, z: 0 };
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

const strip = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  return g;
};

export class Steel {
  readonly group = new THREE.Group();
  groundAt: (x: number, z: number) => number = () => 0;
  /** Everything ever struck (harness). */
  spawned = 0;
  private readonly streaks: Streak[] = [];
  private readonly scars: Scar[] = [];
  private readonly glints: Glint[] = [];
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly scarMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly tailAt: THREE.InstancedBufferAttribute;
  private readonly headAt: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly p0: THREE.InstancedBufferAttribute;
  private readonly p1: THREE.InstancedBufferAttribute;
  private readonly part: THREE.InstancedBufferAttribute;
  private readonly side: THREE.InstancedBufferAttribute;
  /** The scars as laid; the attributes hold only the live ones, packed. */
  private readonly laid = new Float32Array(SCARS * 16);
  private cursor = 0;
  private scarCursor = 0;
  private live = 0;

  constructor() {
    const attribute = (n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const uniforms = { ...matterUniforms, uNoise: { value: vfxNoise() } };
    const g = strip();
    g.setAttribute('iA', (this.tailAt = attribute(STREAKS)));
    g.setAttribute('iB', (this.headAt = attribute(STREAKS)));
    g.setAttribute('iTint', (this.tint = attribute(STREAKS)));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'matter-streak', uniforms, vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG, ...PREMULTIPLIED }));
    const s = strip();
    s.setAttribute('iP0', (this.p0 = attribute(SCARS)));
    s.setAttribute('iP1', (this.p1 = attribute(SCARS)));
    s.setAttribute('iPart', (this.part = attribute(SCARS)));
    s.setAttribute('iSide', (this.side = attribute(SCARS)));
    this.scarMesh = new THREE.Mesh(s, new THREE.ShaderMaterial({ name: 'matter-scar', uniforms, vertexShader: SCAR_VERT, fragmentShader: SCAR_FRAG, ...PREMULTIPLIED }));
    // Scars lie under all the rest; sparks fly over the dust.
    for (const [mesh, order] of [[this.scarMesh, 0], [this.mesh, 14]] as const) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.geometry.instanceCount = 0;
      mesh.renderOrder = order;
      this.group.add(mesh);
    }
    for (let i = 0; i < STREAKS; i++) {
      this.streaks.push({ kind: 0, t: 0, life: 1, delay: 0, a0: new THREE.Vector3(), b0: new THREE.Vector3(), a1: new THREE.Vector3(), b1: new THREE.Vector3(), tail: 0, head: 0, cover: 0, floor: 0, color: new THREE.Color() });
    }
    for (let i = 0; i < SCARS; i++) this.scars.push({ live: false, t: 0, life: 1, delay: 0 });
    for (let i = 0; i < GLINTS; i++) this.glints.push({ grip: null, tip: null, t: 0, life: 1, width: 0, star: 0, heat: 1, color: new THREE.Color() });
  }

  private take(): Streak {
    for (let i = 0; i < STREAKS; i++) {
      this.cursor = (this.cursor + 1) % STREAKS;
      if (this.streaks[this.cursor].kind === 0) break;
    }
    this.spawned++;
    const s = this.streaks[this.cursor];
    s.t = 0;
    return s;
  }

  /** One hot fleck of metal: it flies, falls, bounces and cools from white to red. */
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, width = 0.014): void {
    const s = this.take();
    s.kind = SPARK;
    s.life = life;
    s.delay = 0;
    // a0: where it is, b0: how it flies.
    s.a0.set(x, y, z);
    s.b0.set(vx, vy, vz);
    s.head = width;
    s.floor = this.groundAt(x, z);
  }

  /** A fan of sparks along (dx, dy, dz), as wide as `spread` (0 a jet, 1 a half globe). */
  fan(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, width = 0.014, life = 0.9): void {
    for (let i = 0; i < n; i++) {
      // Most crawl, a few race.
      const v = speed * (0.22 + 0.78 * Math.pow(Math.random(), 1.5));
      const sx = dx + rnd(-1, 1) * spread;
      const sy = dy + rnd(-0.75, 1) * spread;
      const sz = dz + rnd(-1, 1) * spread;
      const l = Math.hypot(sx, sy, sz) || 1;
      // Already on their way when first seen, or they are one white blob.
      const out = v * rnd(0.004, 0.028) / l;
      this.spark(x + sx * out, y + sy * out, z + sz * out, (sx / l) * v, (sy / l) * v, (sz / l) * v, life * rnd(0.35, 1.1), width * rnd(0.6, 1.25));
    }
  }

  line(o: LineSpawn): void {
    const s = this.take();
    s.kind = LINE;
    s.life = o.life;
    s.delay = o.delay ?? 0;
    s.a0.set(o.ax, o.ay, o.az);
    s.b0.set(o.bx, o.by, o.bz);
    s.a1.set(o.ax1 ?? o.ax, o.ay1 ?? o.ay, o.az1 ?? o.az);
    s.b1.set(o.bx1 ?? o.bx, o.by1 ?? o.by, o.bz1 ?? o.bz);
    s.tail = o.tail;
    s.head = o.head;
    s.cover = o.cover ?? 0;
    s.color.setHex(o.color).multiplyScalar(o.heat ?? 1);
  }

  /** One arm of a star: out from (x, y, z) along a direction, to a point. */
  private ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, reach: number, width: number, life: number, color: number, heat: number, delay: number): void {
    const o = _star;
    o.ax = x;
    o.ay = y;
    o.az = z;
    o.bx = x + dx * reach * 0.35;
    o.by = y + dy * reach * 0.35;
    o.bz = z + dz * reach * 0.35;
    o.ax1 = o.ay1 = o.az1 = undefined;
    o.bx1 = x + dx * reach;
    o.by1 = y + dy * reach;
    o.bz1 = z + dz * reach;
    o.tail = width;
    o.head = 0;
    o.life = life;
    o.delay = delay;
    o.color = color;
    o.heat = heat;
    o.cover = 0.75;
    this.line(o);
  }

  /**
   * The flare where steel meets: a cross of thin points standing across `yaw`,
   * turned by `roll`; the second arm is `cross` times as long as the first.
   */
  flare(x: number, y: number, z: number, yaw: number, roll: number, reach: number, width: number, life: number, color: number, heat = 2.4, cross = 0.6, delay = 0): void {
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (let i = 0; i < 2; i++) {
      const a = roll + (i * Math.PI) / 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const l = i ? reach * cross : reach;
      this.ray(x, y, z, rx * c, s, rz * c, l, width, life, color, heat, delay);
      this.ray(x, y, z, -rx * c, -s, -rz * c, l, width, life, color, heat, delay);
    }
  }

  /** A sharp hoop of driven air, standing across `yaw` (or flat on the ground with `flat`), out to `r1`. */
  hoop(x: number, y: number, z: number, yaw: number, r0: number, r1: number, width: number, life: number, color: number, heat = 1.2, flat = false, squash = 1): void {
    const n = 30;
    const o = _star;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const fx = flat ? Math.sin(yaw) : 0;
    const fy = flat ? 0 : 1;
    const fz = flat ? Math.cos(yaw) : 0;
    o.tail = o.head = width;
    o.life = life;
    o.color = color;
    o.heat = heat;
    o.cover = 0.35;
    o.delay = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a) * squash;
      const cb = Math.cos(b);
      const sb = Math.sin(b) * squash;
      o.ax = x + (rx * ca + fx * sa) * r0;
      o.ay = y + fy * sa * r0;
      o.az = z + (rz * ca + fz * sa) * r0;
      o.bx = x + (rx * cb + fx * sb) * r0;
      o.by = y + fy * sb * r0;
      o.bz = z + (rz * cb + fz * sb) * r0;
      o.ax1 = x + (rx * ca + fx * sa) * r1;
      o.ay1 = y + fy * sa * r1;
      o.az1 = z + (rz * ca + fz * sa) * r1;
      o.bx1 = x + (rx * cb + fx * sb) * r1;
      o.by1 = y + fy * sb * r1;
      o.bz1 = z + (rz * cb + fz * sb) * r1;
      this.line(o);
    }
  }

  /** The light runs up a blade that is moving, and stands on its point for a moment. */
  glint(grip: THREE.Object3D, tip: THREE.Object3D, life: number, width: number, color: number, heat = 2.6, star = 0.4): void {
    let g = this.glints[0];
    for (const other of this.glints) {
      if (!other.tip) {
        g = other;
        break;
      }
      if (other.t / other.life > g.t / g.life) g = other;
    }
    g.grip = grip;
    g.tip = tip;
    g.t = 0;
    g.life = life;
    g.width = width;
    g.star = star;
    g.heat = heat;
    g.color.setHex(color);
    this.spawned++;
  }

  /** #231: the world does not break: cuts in the ground close at once. */
  firm = false;

  /** A cut left in the ground, following it from one point to the other. */
  scar(o: ScarSpawn): void {
    const dx = o.x1 - o.x0;
    const dz = o.z1 - o.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const n = Math.min(40, Math.max(2, Math.ceil(len / PIECE)));
    const lx = dz / len;
    const lz = -dx / len;
    const bow = o.bow ?? 0;
    const seed = Math.random() * 7;
    const at = (u: number): typeof _scar => {
      const b = bow * 4 * u * (1 - u);
      _scar.x = o.x0 + dx * u + lx * b;
      _scar.z = o.z0 + dz * u + lz * b;
      return _scar;
    };
    /** How the ground climbs across the line there, per metre. */
    const slope = (x: number, z: number, sx: number, sz: number): number => (this.groundAt(x + sx * 0.3, z + sz * 0.3) - this.groundAt(x - sx * 0.3, z - sz * 0.3)) / 0.6;
    for (let i = 0; i < n; i++) {
      const u0 = i / n;
      const u1 = (i + 1) / n;
      const p = at(u0);
      const x0 = p.x;
      const z0 = p.z;
      at(u1);
      const x1 = p.x;
      const z1 = p.z;
      const l = Math.hypot(x1 - x0, z1 - z0) || 1;
      const sx = (z1 - z0) / l;
      const sz = -(x1 - x0) / l;
      this.scarCursor = (this.scarCursor + 1) % SCARS;
      const s = this.scars[this.scarCursor];
      s.live = true;
      s.t = 0;
      s.life = this.firm ? Math.min(1, o.life) : o.life;
      s.delay = (o.delay ?? 0) + (o.run ?? 0) * u0;
      this.laid.set([x0, this.groundAt(x0, z0), z0, o.width, x1, this.groundAt(x1, z1), z1, 1, o.open === undefined ? u0 : o.open + u0 * len * 0.4, o.open === undefined ? u1 : o.open + u1 * len * 0.4, o.open === undefined ? seed : 0.4, o.depth ?? 0.85, sx, sz, slope(x0, z0, sx, sz), slope(x1, z1, sx, sz)], this.scarCursor * 16);
    }
    this.spawned++;
  }

  get active(): number {
    return this.live;
  }

  /** `dt` world seconds. */
  update(dt: number): void {
    this.runGlints(dt);
    let n = 0;
    for (const s of this.streaks) {
      if (s.kind === 0) continue;
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay > 0) continue;
      }
      s.t += dt;
      const u = s.t / s.life;
      if (u >= 1) {
        s.kind = 0;
        continue;
      }
      if (s.kind === SPARK) this.fly(s, u, dt, n);
      else {
        const e = 1 - (1 - u) * (1 - u) * (1 - u);
        const thin = Math.pow(1 - u, 1.4);
        _a.lerpVectors(s.a0, s.a1, e);
        _b.lerpVectors(s.b0, s.b1, e);
        this.put(n, _a, _b, s.tail * thin, s.head * thin, s.color, (1 - u) * (0.4 + 0.6 * (1 - u)), s.cover);
      }
      n++;
    }
    for (const g of this.glints) if (g.tip && g.grip && n < STREAKS - 2) n = this.drawGlint(g, n);
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) for (const a of [this.tailAt, this.headAt, this.tint]) upload(a, n);
    this.live = n + this.lay(dt);
  }

  private put(n: number, a: THREE.Vector3, b: THREE.Vector3, tail: number, head: number, color: THREE.Color, light: number, cover: number): void {
    this.tailAt.setXYZW(n, a.x, a.y, a.z, tail);
    this.headAt.setXYZW(n, b.x, b.y, b.z, head);
    this.tint.setXYZW(n, color.r * light, color.g * light, color.b * light, cover * light);
  }

  private fly(s: Streak, u: number, dt: number, n: number): void {
    const p = s.a0;
    const v = s.b0;
    const slow = Math.exp(-1.1 * dt);
    v.x *= slow;
    v.z *= slow;
    v.y = v.y * slow - 15 * dt;
    p.addScaledVector(v, dt);
    if (p.y < s.floor + 0.8) s.floor = this.groundAt(p.x, p.z);
    if (p.y < s.floor + 0.02) {
      p.y = s.floor + 0.02;
      if (v.y < 0) {
        v.y *= -rnd(0.3, 0.52);
        v.x *= 0.6;
        v.z *= 0.6;
      }
    }
    // As long as it is fast.
    const speed = v.length();
    const long = Math.min(0.62, 0.035 + speed * 0.03);
    _b.copy(p).addScaledVector(v, -long / Math.max(0.2, speed));
    const hot = 1 - u;
    _c.setRGB(3.4 * Math.min(1, 0.25 + hot * 1.3), 3 * Math.pow(hot, 1.5) + 0.12, 1.9 * Math.pow(hot, 3.4) + 0.02);
    this.put(n, _b, p, 0, s.head * (0.45 + 0.55 * hot), _c, Math.min(1, hot * 3), 0.85);
  }

  private runGlints(dt: number): void {
    for (const g of this.glints) {
      if (!g.tip) continue;
      const before = g.t;
      g.t += dt;
      if (g.star > 0 && before < g.life * 0.78 && g.t >= g.life * 0.78) {
        g.tip.getWorldPosition(_b);
        const color = g.color.getHex();
        for (const roll of [0, Math.PI / 2]) this.flare(_b.x, _b.y, _b.z, roll, 0.5, g.star, g.width * 0.8, 0.2, color, g.heat, 0.8);
      }
      if (g.t >= g.life) g.tip = g.grip = null;
    }
  }

  private drawGlint(g: Glint, n: number): number {
    const u = Math.min(1, g.t / (g.life * 0.8));
    const at = u * u * (3 - 2 * u);
    (g.grip as THREE.Object3D).getWorldPosition(_a);
    (g.tip as THREE.Object3D).getWorldPosition(_b);
    const dx = _b.x - _a.x;
    const dy = _b.y - _a.y;
    const dz = _b.z - _a.z;
    const from = Math.max(0, at - 0.55);
    _b.set(_a.x + dx * at, _a.y + dy * at, _a.z + dz * at);
    _a.set(_a.x + dx * from, _a.y + dy * from, _a.z + dz * from);
    _c.copy(g.color).multiplyScalar(g.heat);
    this.put(n, _a, _b, 0, g.width, _c, 1 - 0.5 * u, 0.7);
    return n + 1;
  }

  private lay(dt: number): number {
    let n = 0;
    const { laid } = this;
    for (let i = 0; i < SCARS; i++) {
      const s = this.scars[i];
      if (!s.live) continue;
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay > 0) continue;
      }
      s.t += dt;
      const left = s.life - s.t;
      if (left <= 0) {
        s.live = false;
        continue;
      }
      const o = i * 16;
      this.p0.setXYZW(n, laid[o], laid[o + 1], laid[o + 2], laid[o + 3]);
      this.p1.setXYZW(n, laid[o + 4], laid[o + 5], laid[o + 6], Math.min(1, left / (s.life * 0.55)));
      this.part.setXYZW(n, laid[o + 8], laid[o + 9], laid[o + 10], laid[o + 11]);
      this.side.setXYZW(n, laid[o + 12], laid[o + 13], laid[o + 14], laid[o + 15]);
      n++;
    }
    this.scarMesh.geometry.instanceCount = n;
    this.scarMesh.visible = n > 0;
    if (n > 0) for (const a of [this.p0, this.p1, this.part, this.side]) upload(a, n);
    return n;
  }

  clear(): void {
    for (const s of this.streaks) s.kind = 0;
    for (const s of this.scars) s.live = false;
    for (const g of this.glints) g.tip = g.grip = null;
  }

  dispose(): void {
    for (const mesh of [this.mesh, this.scarMesh]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}

function upload(a: THREE.InstancedBufferAttribute, n: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * 4);
  a.needsUpdate = true;
}
