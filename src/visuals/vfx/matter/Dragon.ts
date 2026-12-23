import * as THREE from 'three';
import { PAL, SUN_DIR } from '../../../world/palette';
import { vfxNoise } from '../kit/noise';
import { matterUniforms } from './MatterPass';
import { WATER_SURFACE } from './Water';

/**
 * A dragon of water (#116): one body with scales, a crest, a mane, horns, jaws,
 * whiskers, claws and a fanned tail, drawn along a path. Built once; each frame
 * its vertices are carried to where the body is on the path, nothing allocates.
 */

/** Metres from the tip of the nose to the tip of the tail. */
export const DRAGON_LENGTH = 21;
const HEAD = 2.3;
const STATIONS = 150;
const PATH = 200;

/** What a vertex is made of: it decides how much foam, and the glow of the eyes. */
const SKIN = 0;
const FOAM = 1;
const EYE = 2;
const HORN = 3;

interface Parts {
  /** x right, y up, z forward, about the point `s` metres behind the nose. */
  local: number[];
  normal: number[];
  s: number[];
  kind: number[];
  /** 1: hangs on the lower jaw. 2: a whisker or the mane, which sways. */
  move: number[];
  uv: number[];
  index: number[];
}

function vertex(p: Parts, x: number, y: number, z: number, n: THREE.Vector3, s: number, kind: number, move: number, u: number, v: number): number {
  p.local.push(x, y, z);
  p.normal.push(n.x, n.y, n.z);
  p.s.push(s);
  p.kind.push(kind);
  p.move.push(move);
  p.uv.push(u, v);
  return p.s.length - 1;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Vector3();

/** Rings joined into a skin. Each: z, y of its middle, half width, half height above and below. */
function loft(p: Parts, rings: ReadonlyArray<readonly [number, number, number, number, number]>, sides: number, s: number, kind: number, move: number): void {
  const start = p.s.length;
  for (const [z, y, w, up, down] of rings) {
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const d = Math.sin(a);
      const h = d > 0 ? up : down;
      _n.set(c / Math.max(w, 0.01), d / Math.max(h, 0.01), 0).normalize();
      vertex(p, c * w, y + d * h, z, _n, s, kind, move, z * 0.9, j / sides);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = start + i * (sides + 1) + j;
    const b = a + sides + 1;
    p.index.push(a, b, a + 1, b, b + 1, a + 1);
  }
}

/** A tapering spike from `from` to `to`; `flat` squeezes it into a blade. */
function spike(p: Parts, from: readonly [number, number, number], to: readonly [number, number, number], r0: number, r1: number, s: number, kind: number, move = 0, flat = 1, sides = 5): void {
  _v.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
  _w.set(0, 1, 0);
  if (Math.abs(_v.y) > 0.9) _w.set(0, 0, 1);
  _w.addScaledVector(_v, -_w.dot(_v)).normalize();
  _q.crossVectors(_v, _w);
  const start = p.s.length;
  for (let i = 0; i < 2; i++) {
    const at = i ? to : from;
    const r = i ? r1 : r0;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      _n.set(0, 0, 0).addScaledVector(_w, Math.cos(a)).addScaledVector(_q, Math.sin(a) * flat);
      const x = at[0] + _n.x * r;
      const y = at[1] + _n.y * r;
      const z = at[2] + _n.z * r;
      vertex(p, x, y, z, _n.normalize(), s, kind, move, i, j / sides);
    }
  }
  for (let j = 0; j < sides; j++) p.index.push(start + j, start + j + sides + 1, start + j + 1, start + j + sides + 1, start + j + sides + 2, start + j + 1);
}

/** Half thickness of the body `s` metres behind the nose. */
function girth(s: number): number {
  const u = Math.min(1, Math.max(0, (s - HEAD) / (DRAGON_LENGTH - HEAD)));
  return (0.42 + 0.14 * Math.sin(Math.min(1, u * 2.6) * Math.PI * 0.5)) * (1 - Math.pow(u, 2.2) * 0.93);
}

function build(): Parts {
  const p: Parts = { local: [], normal: [], s: [], kind: [], move: [], uv: [], index: [] };
  // The body: rings that each ride their own place on the path.
  const rings = 120;
  const sides = 14;
  const start = p.s.length;
  for (let i = 0; i <= rings; i++) {
    const s = HEAD - 0.45 + (DRAGON_LENGTH - HEAD + 0.45) * (i / rings);
    const r = girth(s);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      _n.set(Math.cos(a), Math.sin(a), 0);
      vertex(p, _n.x * r, _n.y * r * 1.12, 0, _n, s, SKIN, 0, s, j / sides);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = start + i * (sides + 1) + j;
    const b = a + sides + 1;
    p.index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  // The crest: blades leaning back, largest over the shoulders.
  for (let s = HEAD + 0.2; s < DRAGON_LENGTH - 0.8; s += 0.4) {
    const r = girth(s);
    const h = 0.16 + r * 0.9;
    spike(p, [0, r * 0.95, 0.16], [0, r + h, -0.5 - h * 0.35], 0.24, 0.015, s, FOAM, 0, 0.22, 4);
  }
  // The tail opens into a fan.
  for (let i = -3; i <= 3; i++) spike(p, [0, 0, 0.2], [i * 0.05, i * 0.42, -1.7 + Math.abs(i) * 0.2], 0.16, 0.01, DRAGON_LENGTH - 0.25, FOAM, 0, 0.35, 4);
  // Two pairs of legs, drawn back in flight, three claws and a spur on each.
  for (const s of [HEAD + 3, HEAD + 10.5]) for (const side of [-1, 1]) {
    const r = girth(s);
    spike(p, [side * r * 0.7, -r * 0.35, 0.1], [side * (r + 0.4), -r - 0.2, -0.45], 0.22, 0.13, s, SKIN, 0, 1, 7);
    spike(p, [side * (r + 0.4), -r - 0.18, -0.48], [side * (r + 0.5), -r - 0.5, 0.12], 0.13, 0.09, s, SKIN, 0, 1, 7);
    for (const k of [-1, 0, 1]) spike(p, [side * (r + 0.5) + k * 0.08, -r - 0.5, 0.1], [side * (r + 0.52) + k * 0.2, -r - 0.72, 0.5], 0.075, 0.008, s, HORN);
    spike(p, [side * (r + 0.4), -r - 0.2, -0.5], [side * (r + 0.6), -r - 0.1, -1.15], 0.13, 0.01, s, FOAM, 0, 0.4, 4);
  }
  // The head is rigid: all of it hangs on one place.
  const h = HEAD;
  loft(p, [[-0.62, 0, 0.42, 0.46, 0.44], [-0.2, 0.05, 0.52, 0.5, 0.4], [0.25, 0.08, 0.53, 0.47, 0.24], [0.62, 0.05, 0.42, 0.36, 0.17], [1.05, 0, 0.31, 0.24, 0.13], [1.6, -0.02, 0.29, 0.22, 0.12], [1.95, -0.05, 0.24, 0.17, 0.1], [2.16, -0.08, 0.1, 0.07, 0.05]], 14, h, SKIN, 0);
  loft(p, [[-0.1, -0.24, 0.36, 0.1, 0.2], [0.5, -0.28, 0.31, 0.06, 0.18], [1.1, -0.27, 0.23, 0.05, 0.14], [1.7, -0.25, 0.18, 0.05, 0.11], [1.92, -0.24, 0.07, 0.03, 0.05]], 12, h, SKIN, 1);
  for (const side of [-1, 1]) {
    // Brow, eye, nostril.
    spike(p, [side * 0.3, 0.36, 0.95], [side * 0.52, 0.62, -0.1], 0.07, 0.13, h, HORN, 0, 1.3);
    loft(p, [[0.42, 0.27, 0.001, 0.001, 0.001], [0.5, 0.27, 0.1, 0.09, 0.09], [0.6, 0.27, 0.13, 0.1, 0.1], [0.7, 0.26, 0.1, 0.08, 0.08], [0.78, 0.26, 0.001, 0.001, 0.001]].map(([z, y, w, a, b]) => [z, y, w, a, b] as const), 8, h, EYE, 0);
    // The loft above is centred: move the eye out to its side.
    for (let i = p.s.length - 45; i < p.s.length; i++) p.local[i * 3] = p.local[i * 3] * 0.8 + side * 0.4;
    spike(p, [side * 0.17, 0.12, 1.9], [side * 0.22, 0.3, 1.72], 0.09, 0.03, h, HORN);
    // Antlers: back and up, with two tines.
    spike(p, [side * 0.27, 0.42, -0.1], [side * 0.5, 0.95, -0.75], 0.12, 0.085, h, HORN, 0, 1, 7);
    spike(p, [side * 0.5, 0.95, -0.75], [side * 0.62, 1.2, -1.65], 0.085, 0.015, h, HORN, 0, 1, 7);
    spike(p, [side * 0.42, 0.78, -0.55], [side * 0.72, 1.38, -0.62], 0.065, 0.01, h, HORN, 0, 1, 6);
    spike(p, [side * 0.53, 1, -0.95], [side * 0.86, 1.5, -1.3], 0.055, 0.01, h, HORN, 0, 1, 6);
    // Ears and the fins at the jaw.
    spike(p, [side * 0.44, 0.22, -0.2], [side * 1.05, 0.42, -0.95], 0.2, 0.01, h, FOAM, 0, 0.3, 4);
    for (let i = 0; i < 3; i++) spike(p, [side * 0.42, -0.1 - i * 0.12, -0.25], [side * (0.95 - i * 0.14), -0.3 - i * 0.28, -1.05], 0.16, 0.01, h, FOAM, 0, 0.3, 4);
    // Teeth: fangs in front, smaller ones behind.
    for (let i = 0; i < 6; i++) {
      const z = 1.9 - i * 0.24;
      const w = 0.13 + Math.min(0.13, i * 0.05);
      const long = i === 0 ? 0.32 : i === 3 ? 0.2 : 0.13;
      spike(p, [side * w, -0.1, z], [side * w, -0.1 - long, z + 0.03], 0.045, 0.004, h, HORN, 0, 1, 4);
      if (i < 5) spike(p, [side * (w - 0.03), -0.21, z - 0.13], [side * (w - 0.02), -0.21 + long * 0.75, z - 0.11], 0.038, 0.004, h, HORN, 1, 1, 4);
    }
    // Whiskers trail along the body.
    let from: [number, number, number] = [side * 0.24, 0, 1.75];
    for (let i = 1; i <= 9; i++) {
      const u = i / 9;
      const to: [number, number, number] = [side * (0.24 + Math.sin(u * 2.2) * 1.05), 0.1 + Math.sin(u * 5) * 0.28, 1.75 - u * 4.2];
      spike(p, from, to, 0.055 * (1.15 - u), 0.055 * (1.05 - u), h, FOAM, 2, 1, 5);
      from = to;
    }
  }
  // The mane, all round the back of the skull and down the neck; a beard under the jaw.
  for (let row = 0; row < 4; row++) for (let i = 0; i < 13; i++) {
    const a = -0.6 + (i / 12) * (Math.PI + 1.2);
    const r = 0.42 - row * 0.01;
    const long = 1.15 - row * 0.12 + (i % 3) * 0.16;
    const c = Math.cos(a);
    const d = Math.sin(a);
    spike(p, [c * r, d * r, 0.1], [c * (r + 0.42 + (i % 2) * 0.12), d * (r + 0.42), 0.1 - long], 0.15, 0.01, h + 0.3 + row * 0.5, FOAM, 2, 0.4, 4);
  }
  for (const x of [-0.12, 0, 0.12]) spike(p, [x, -0.36, 1.2], [x * 2, -1, 0.35], 0.1, 0.01, h, FOAM, 1, 0.5, 4);
  return p;
}

const VERT = /* glsl */ `
  attribute float kind;
  attribute vec2 skin;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vSkin;
  varying float vKind;
  varying float vViewZ;
  #include <fog_pars_vertex>
  void main() {
    vWorld = position;
    vN = normal;
    vSkin = skin;
    vKind = kind;
    vec4 mvPosition = viewMatrix * vec4(position, 1.0);
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform float uFade;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vSkin;
  varying float vKind;
  varying float vViewZ;
  ${WATER_SURFACE}
  #include <fog_pars_fragment>
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0) discard;
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 n = normalize(vN);
    if (dot(n, eye) < 0.0) n = -n;
    float a = texture2D(uNoise, vec2(vSkin.x * 0.35 - uTime * 0.9, vSkin.y * 2.0)).r;
    float b = texture2D(uNoise, vWorld.xy * 0.4 + vWorld.z * 0.31 - uTime * 0.4).b;
    if (a * 0.5 + b * 0.5 < uFade * 1.25 - 0.12) discard;
    float foam = 0.0;
    float thick = 1.05;
    if (vKind < 0.5) {
      // Scales: rows of overlapping arcs, each with a bright rim, big on the back.
      vec2 cell = vec2(vSkin.x * 4.6, vSkin.y * 16.0);
      cell.y += mod(floor(cell.x), 2.0) * 0.5;
      vec2 f = vec2(fract(cell.x), fract(cell.y) - 0.5);
      float arc = length(vec2(f.x * 0.9, f.y * 1.25));
      float rim = smoothstep(0.62, 0.78, arc) * (1.0 - smoothstep(0.86, 0.98, arc));
      n = normalize(n + vec3(f.y, 0.0, f.x - 0.4) * 0.35 + (vec3(a, b, a) - 0.5) * 0.35);
      foam = rim * 0.3 + smoothstep(0.62, 0.8, a * 0.6 + b * 0.45) * 0.45;
      // A pale belly.
      foam += smoothstep(0.12, 0.02, abs(vSkin.y - 0.75)) * 0.35;
    } else if (vKind < 1.5) {
      foam = 0.5 + b * 0.5;
      thick = 0.8;
    } else if (vKind > 2.5) {
      foam = 0.86;
    }
    foam += smoothstep(0.3, 0.0, gap) * 0.6;
    vec3 color = waterColor(n, eye, vViewZ, thick, foam);
    if (vKind > 1.5 && vKind < 2.5) color = vec3(2.6, 2.1, 0.7);
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _p = new THREE.Vector3();

export class Dragon {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Dragons ever called (harness). */
  spawned = 0;
  /** The point the path is drawn about: move it and the dragon goes along. */
  readonly offset = new THREE.Vector3();
  /** Called as it flies: the head, its way, and how open the jaws are. */
  onFly: ((x: number, y: number, z: number, dx: number, dy: number, dz: number, dt: number) => void) | null = null;
  private readonly parts = build();
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly path: THREE.Vector3[] = Array.from({ length: PATH }, () => new THREE.Vector3());
  private readonly at = new Float32Array(PATH);
  private count = 0;
  private t = 0;
  private flight = 1;
  private rest = 0.6;
  private live = false;
  /** Where each station of the body is, and its frame: 12 numbers each (place, right, up, forward). */
  private readonly frames = new Float32Array((STATIONS + 1) * 12);

  constructor() {
    const g = new THREE.BufferGeometry();
    const n = this.parts.s.length;
    this.position = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.parts.kind, 1));
    g.setAttribute('skin', new THREE.Float32BufferAttribute(this.parts.uv, 2));
    g.setIndex(this.parts.index);
    const material = new THREE.ShaderMaterial({
      name: 'matter-dragon',
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...matterUniforms,
        uNoise: { value: vfxNoise() },
        uBend: { value: 0.05 },
        uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.8) },
        uDeep: { value: new THREE.Color(0x0b4c86) },
        uShallow: { value: new THREE.Color(0x3fbfe0) },
        uFoam: { value: new THREE.Color(0xf4fbff) },
        uFade: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'matter-dragon';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  get active(): number {
    return this.live ? 1 : 0;
  }

  /** Flies `points[0..count)` in `flight` seconds; then its body runs out into the ground there. */
  fly(points: ArrayLike<THREE.Vector3>, count: number, flight: number, rest = 0.6): void {
    this.count = Math.min(PATH, count);
    for (let i = 0; i < this.count; i++) {
      this.path[i].copy(points[i]);
      this.at[i] = i ? this.at[i - 1] + this.path[i].distanceTo(this.path[i - 1]) : 0;
    }
    this.t = 0;
    this.flight = flight;
    this.rest = rest;
    this.offset.set(0, 0, 0);
    this.live = true;
    this.spawned++;
  }

  clear(): void {
    this.live = false;
    this.mesh.visible = false;
  }

  /** The point `d` metres along the path; past either end, straight on. */
  private point(d: number, out: THREE.Vector3): THREE.Vector3 {
    const n = this.count;
    if (d <= 0) return out.subVectors(this.path[0], this.path[1]).normalize().multiplyScalar(-d).add(this.path[0]);
    const total = this.at[n - 1];
    if (d >= total) return out.subVectors(this.path[n - 1], this.path[n - 2]).normalize().multiplyScalar(d - total).add(this.path[n - 1]);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at[mid] <= d) lo = mid;
      else hi = mid;
    }
    return out.lerpVectors(this.path[lo], this.path[hi], (d - this.at[lo]) / (this.at[hi] - this.at[lo] || 1));
  }

  update(dt: number): void {
    if (!this.live) return;
    this.t += dt;
    const total = this.at[this.count - 1];
    const speed = total / this.flight;
    if (this.t > this.flight + this.rest) {
      this.clear();
      return;
    }
    this.mesh.visible = true;
    const nose = this.t * speed;
    this.mesh.material.uniforms.uFade.value = Math.max(0, (this.t - this.flight - this.rest * 0.35) / (this.rest * 0.65));
    this.lay(nose);
    this.place(this.t);
    if (this.onFly && this.t < this.flight) {
      const f = this.frames;
      this.onFly(f[0], f[1], f[2], f[9] * speed, f[10] * speed, f[11] * speed, dt);
    }
  }

  private lay(nose: number): void {
    const f = this.frames;
    for (let i = 0; i <= STATIONS; i++) {
      const d = nose - (i / STATIONS) * DRAGON_LENGTH;
      this.point(d + 0.35, _fwd).sub(this.point(d - 0.35, _p)).normalize();
      this.point(d, _p).add(this.offset);
      // Back up, belly down; diving straight it keeps the side it had.
      if (i === 0 || Math.abs(_fwd.y) < 0.93) _right.set(-_fwd.z, 0, _fwd.x);
      _right.addScaledVector(_fwd, -_right.dot(_fwd));
      if (_right.lengthSq() < 1e-5) _right.set(1, 0, 0);
      _right.normalize();
      _up.crossVectors(_right, _fwd);
      const k = i * 12;
      f[k] = _p.x; f[k + 1] = _p.y; f[k + 2] = _p.z;
      f[k + 3] = _right.x; f[k + 4] = _right.y; f[k + 5] = _right.z;
      f[k + 6] = _up.x; f[k + 7] = _up.y; f[k + 8] = _up.z;
      f[k + 9] = _fwd.x; f[k + 10] = _fwd.y; f[k + 11] = _fwd.z;
    }
  }

  private place(time: number): void {
    const { local, normal, s, move } = this.parts;
    const f = this.frames;
    const pos = this.position.array as Float32Array;
    const nor = this.normal.array as Float32Array;
    // The jaws: half open, and wide for the dive.
    const open = 0.3 + 0.35 * Math.min(1, Math.max(0, (time / this.flight - 0.66) / 0.14));
    const jc = Math.cos(open);
    const js = Math.sin(open);
    for (let i = 0; i < s.length; i++) {
      const j = i * 3;
      let x = local[j];
      let y = local[j + 1];
      let z = local[j + 2];
      if (move[i] === 1) {
        const dy = y + 0.16;
        y = -0.16 + dy * jc - z * js;
        z = dy * js + z * jc;
      } else if (move[i] === 2) {
        const loose = Math.max(0, 0.2 - z) * 0.16;
        x += Math.sin(time * 9 + z * 1.7 + y * 2) * loose;
        y += Math.cos(time * 7.5 + z * 1.4 + x) * loose;
      }
      const k = Math.min(STATIONS - 0.001, (s[i] / DRAGON_LENGTH) * STATIONS);
      const a = Math.floor(k) * 12;
      const u = k - Math.floor(k);
      const v = 1 - u;
      const rx = f[a + 3] * v + f[a + 15] * u;
      const ry = f[a + 4] * v + f[a + 16] * u;
      const rz = f[a + 5] * v + f[a + 17] * u;
      const ux = f[a + 6] * v + f[a + 18] * u;
      const uy = f[a + 7] * v + f[a + 19] * u;
      const uz = f[a + 8] * v + f[a + 20] * u;
      const fx = f[a + 9] * v + f[a + 21] * u;
      const fy = f[a + 10] * v + f[a + 22] * u;
      const fz = f[a + 11] * v + f[a + 23] * u;
      pos[j] = f[a] * v + f[a + 12] * u + rx * x + ux * y + fx * z;
      pos[j + 1] = f[a + 1] * v + f[a + 13] * u + ry * x + uy * y + fy * z;
      pos[j + 2] = f[a + 2] * v + f[a + 14] * u + rz * x + uz * y + fz * z;
      const nx = normal[j];
      const ny = normal[j + 1];
      const nz = normal[j + 2];
      nor[j] = rx * nx + ux * ny + fx * nz;
      nor[j + 1] = ry * nx + uy * ny + fy * nz;
      nor[j + 2] = rz * nx + uz * ny + fz * nz;
    }
    this.position.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
