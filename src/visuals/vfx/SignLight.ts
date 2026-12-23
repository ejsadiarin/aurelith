import * as THREE from 'three';
import { vfxNoise } from './kit/noise';

/**
 * Signs and auras of light for the guards (#104, docs/ART_BIBLE.md → Magic
 * guards). `SignLight` draws our own signs: the Hollow Sun (a ring left open at
 * the top like the Crownless Arch, nine rays, the three Halo Stones round an
 * empty middle) and the six-armed frost star. `AuraLight` is the light that
 * stands round a whole body.
 */
export type SignKind = 'sun' | 'frost';

const SIGNS = 4;
const STAMPS = 14;
const CAPACITY = SIGNS + STAMPS;

const SIGN_VERT = /* glsl */ `
  attribute vec4 aLook;
  attribute vec3 aTint;
  varying vec2 vP;
  varying vec4 vLook;
  varying vec3 vTint;
  void main() {
    vP = position.xy * 1.35;
    vLook = aLook;
    vTint = aTint;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vP, 0.0, 1.0);
  }
`;

const SIGN_FRAG = /* glsl */ `
  varying vec2 vP;
  varying vec4 vLook;
  varying vec3 vTint;
  const float TAU = 6.2831853;
  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ab = b - a;
    return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
  }
  /** Distance to the sign's lines; negative inside them. */
  float sun(vec2 p) {
    float r = length(p);
    float a = atan(p.x, p.y);
    // The ring, open at the top, its two ends rounded.
    float gap = 0.36;
    float ring = abs(a) < gap ? length(vec2(abs(p.x), p.y) - 0.62 * vec2(sin(gap), cos(gap))) : abs(r - 0.62);
    float d = ring - 0.052;
    d = min(d, abs(r - 0.47) - 0.013);
    // Nine rays, every third one long; none stands in the opening.
    float k = TAU / 9.0;
    float at = a + k * 0.5;
    float id = floor(at / k);
    float f = at - (id + 0.5) * k;
    float tall = mod(id + 9.0, 3.0) < 0.5 ? 1.08 : 0.88;
    vec2 q = r * vec2(sin(f), cos(f));
    float ray = max(abs(q.x) - 0.062 * clamp((tall - q.y) / 0.36, 0.0, 1.0), max(0.72 - q.y, q.y - tall));
    d = min(d, ray);
    // Three stones about an empty middle.
    float s = TAU / 3.0;
    float g = mod(a + s * 0.5, s) - s * 0.5;
    vec2 st = r * vec2(sin(g), cos(g)) - vec2(0.0, 0.25);
    d = min(d, (abs(st.x) * 1.5 + abs(st.y) - 0.135) * 0.6);
    return d;
  }
  float frost(vec2 p) {
    float r = length(p);
    float s = TAU / 6.0;
    float a = mod(atan(p.x, p.y) + s * 0.5, s) - s * 0.5;
    vec2 q = r * vec2(abs(sin(a)), cos(a));
    float d = segment(q, vec2(0.0, 0.12), vec2(0.0, 1.02)) - 0.024;
    d = min(d, segment(q, vec2(0.0, 0.42), vec2(0.2, 0.6)) - 0.02);
    d = min(d, segment(q, vec2(0.0, 0.66), vec2(0.17, 0.83)) - 0.017);
    d = min(d, segment(q, vec2(0.0, 0.3), vec2(0.17, 0.3)) - 0.016);
    return d;
  }
  void main() {
    float r = length(vP);
    float d = vLook.x < 0.5 ? sun(vP) : frost(vP);
    float aa = fwidth(r) * 1.2;
    float line = smoothstep(aa, -aa, d);
    float spill = exp(-max(d, 0.0) * 11.0) * 0.42 + exp(-max(d, 0.0) * 3.2) * 0.1;
    // It is drawn from the middle outward, with a hot front.
    float front = vLook.z * 1.45;
    float shown = smoothstep(front, front - 0.12, r);
    float hot = smoothstep(0.22, 0.0, abs(r - front)) * step(vLook.z, 0.995);
    float wave = 0.0;
    if (vLook.w >= 0.0) {
      float u = (r - vLook.w * 1.5) / 0.13;
      wave = exp(-u * u) * (1.0 - vLook.w);
    }
    float bound = smoothstep(1.32, 1.1, r);
    float light = ((line * 1.5 + spill) * shown * (1.0 + hot * 2.0) + wave * (0.8 + line * 3.0)) * vLook.y * bound;
    if (light < 0.004) discard;
    vec3 color = mix(vTint, vec3(1.0), clamp(line * 0.16 + wave * 0.45, 0.0, 1.0)) * light;
    gl_FragColor = vec4(color, clamp(line * shown * vLook.y * 0.6, 0.0, 0.8) * bound);
  }
`;

interface Sign {
  live: boolean;
  t: number;
  /** Seconds since it was let go; −1 while it stands. */
  ending: number;
  burst: boolean;
  kind: number;
  size: number;
  bright: number;
  rippleT: number;
  ripple: number;
  /** Lying on the ground, for this long (0: held up until `end`). */
  life: number;
  yaw: number;
  readonly pos: THREE.Vector3;
  readonly tint: THREE.Color;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

const LIGHT = {
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
} as const;

export class SignLight {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly signs: Sign[] = [];
  private warming = false;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aLook', this.look);
    quad.setAttribute('aTint', this.tint);
    this.material = new THREE.ShaderMaterial({ name: 'vfx-sign', vertexShader: SIGN_VERT, fragmentShader: SIGN_FRAG, ...LIGHT, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.mesh = new THREE.InstancedMesh(quad, this.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'sign-light';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 17;
    this.mesh.visible = false;
    for (let i = 0; i < CAPACITY; i++) {
      this.signs.push({ live: false, t: 0, ending: -1, burst: false, kind: 0, size: 1, bright: 1, rippleT: 99, ripple: 0, life: 0, yaw: 0, pos: new THREE.Vector3(), tint: new THREE.Color() });
    }
  }

  private start(i: number, kind: SignKind, tint: number, size: number, bright: number, life: number): void {
    const s = this.signs[i];
    s.live = true;
    s.t = 0;
    s.ending = -1;
    s.kind = kind === 'sun' ? 0 : 1;
    s.size = size;
    s.bright = bright;
    s.life = life;
    s.rippleT = 99;
    s.tint.setHex(tint);
    this.mesh.visible = true;
  }

  /** A sign held up before someone: `place` it every frame, `end` it. */
  raise(kind: SignKind, tint: number, size: number, bright = 1): number {
    let i = 0;
    for (let k = 0; k < SIGNS; k++) {
      if (!this.signs[k].live) {
        i = k;
        break;
      }
      if (this.signs[k].t > this.signs[i].t) i = k;
    }
    this.start(i, kind, tint, size, bright, 0);
    return i;
  }

  place(i: number, x: number, y: number, z: number, yaw: number): void {
    const s = this.signs[i];
    if (!s) return;
    s.pos.set(x, y, z);
    s.yaw = yaw;
  }

  /** A blow runs through it from the middle out. */
  strike(i: number, strength = 1): void {
    const s = this.signs[i];
    if (!s?.live) return;
    s.rippleT = 0;
    s.ripple = strength;
  }

  /** `burst`: thrown wide and gone; otherwise it dims. */
  end(i: number, burst = false): void {
    const s = this.signs[i];
    if (!s?.live || s.ending >= 0) return;
    s.ending = 0;
    s.burst = burst;
  }

  /** A sign left lying on the ground for `life` seconds. */
  stamp(kind: SignKind, x: number, y: number, z: number, yaw: number, size: number, life: number, tint: number, bright = 1): void {
    let i = SIGNS;
    for (let k = SIGNS; k < CAPACITY; k++) {
      if (!this.signs[k].live) {
        i = k;
        break;
      }
      if (this.signs[k].t / this.signs[k].life > this.signs[i].t / this.signs[i].life) i = k;
    }
    this.start(i, kind, tint, size, bright, life);
    this.signs[i].pos.set(x, y, z);
    this.signs[i].yaw = yaw;
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    let n = 0;
    for (const s of this.signs) {
      if (!s.live) continue;
      s.t += dt;
      s.rippleT += dt;
      if (s.ending >= 0) s.ending += dt;
      let bright = s.bright;
      let size = s.size;
      if (s.life > 0) {
        const u = s.t / s.life;
        if (u >= 1) s.live = false;
        bright *= (1 - u) * (1 - u);
      } else if (s.ending >= 0) {
        const u = s.ending / (s.burst ? 0.34 : 0.26);
        if (u >= 1) s.live = false;
        bright *= (1 - u) * (s.burst ? 1.6 : 1);
        size *= s.burst ? 1 + u * 1.1 : 1 - u * 0.12;
      } else bright *= 0.9 + 0.1 * Math.sin(s.t * 5);
      if (!s.live) continue;
      const wave = s.rippleT / 0.42;
      if (wave < 1) {
        bright *= 1 + s.ripple * (1 - wave) * 0.9;
        size *= 1 + s.ripple * (1 - wave) * 0.08;
      }
      _e.set(s.life > 0 ? -Math.PI / 2 : 0, s.yaw, 0);
      this.mesh.setMatrixAt(n, _m.compose(s.pos, _q.setFromEuler(_e), _s.setScalar(size)));
      this.look.setXYZW(n, s.kind, bright, Math.min(1, s.t / 0.2), wave < 1 && s.ripple > 0 ? wave : -1);
      this.tint.setXYZ(n, s.tint.r, s.tint.g, s.tint.b);
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
  }

  warm(at: THREE.Vector3): void {
    this.warming = true;
    this.mesh.setMatrixAt(0, _m.makeScale(0.05, 0.05, 0.05).setPosition(at));
    this.look.setXYZW(0, 0, 1, 1, -1);
    this.mesh.count = 1;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = false;
    for (const s of this.signs) s.live = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

/* ---- the aura ------------------------------------------------------------------- */

const AURA_VERT = /* glsl */ `
  varying vec2 vP;
  void main() {
    // Upright, turned to the camera, a little behind the body so the body stays clear.
    vec3 foot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 away = foot - cameraPosition;
    away.y = 0.0;
    away = normalize(away);
    vP = vec2(position.x * 1.5, position.y * 3.4 - 0.35);
    vec3 at = foot + away * 0.18 + vec3(-away.z, 0.0, away.x) * vP.x + vec3(0.0, vP.y, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`;

const AURA_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uUp;
  uniform float uHit;
  uniform vec3 uTint;
  varying vec2 vP;
  void main() {
    // The body, as an upright capsule.
    vec2 q = vec2(vP.x, vP.y - clamp(vP.y, 0.35, 1.5));
    float d = length(q) - 0.36;
    float n = texture2D(uNoise, vec2(vP.x * 0.42 + 0.3, vP.y * 0.3 - uTime * 0.62)).r;
    float n2 = texture2D(uNoise, vec2(vP.x * 0.9 - 0.2, vP.y * 0.5 - uTime * 1.15)).b;
    float high = smoothstep(0.2, 2.3, vP.y);
    // Flames lick upward and lengthen over the head and shoulders.
    float lick = d - (n * 0.42 + n2 * 0.2 - 0.12) * (0.35 + 1.15 * high) * uUp - uHit * 0.16;
    // Brightest against the body, thinning out to torn tongues above it.
    float thin = 1.0 - 0.6 * smoothstep(1.1, 2.7, vP.y);
    float body = smoothstep(0.12, -0.4, lick) * thin;
    float rim = smoothstep(0.1, 0.0, abs(lick + 0.02)) * (0.35 + 0.65 * n2) * thin;
    float glow = exp(-max(lick, 0.0) * 3.6) * smoothstep(-0.25, 0.1, lick) * thin;
    float streak = pow(texture2D(uNoise, vec2(vP.x * 2.6, vP.y * 0.12 - uTime * 0.5)).a, 3.0) * body;
    float foot = smoothstep(-0.3, 0.12, vP.y);
    float bound = smoothstep(1.45, 1.05, abs(vP.x)) * smoothstep(3.0, 2.5, vP.y) * foot;
    float light = (rim * 0.95 + body * (0.75 + 0.8 * n2) + glow * 0.55 + streak * 1.5) * uUp * bound * (1.0 + uHit * 1.5);
    if (light < 0.004) discard;
    vec3 color = mix(uTint, vec3(1.0, 0.97, 0.88), clamp(rim * 0.2 + uHit * 0.35, 0.0, 0.7)) * light;
    gl_FragColor = vec4(color, clamp((body * 0.14 + rim * 0.12) * uUp * bound, 0.0, 0.5));
  }
`;

export class AuraLight {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private on = false;
  private up = 0;
  private hit = 0;
  private warming = false;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    this.material = new THREE.ShaderMaterial({
      name: 'vfx-aura',
      uniforms: { uNoise: { value: vfxNoise() }, uTime: { value: 0 }, uUp: { value: 0 }, uHit: { value: 0 }, uTint: { value: new THREE.Color(0xffc45a) } },
      vertexShader: AURA_VERT,
      fragmentShader: AURA_FRAG,
      ...LIGHT,
    });
    this.mesh = new THREE.Mesh(quad, this.material);
    this.mesh.name = 'aura-light';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 16;
    this.mesh.visible = false;
  }

  raise(tint: number): void {
    (this.material.uniforms.uTint.value as THREE.Color).setHex(tint);
    this.on = true;
    this.hit = 0.8;
    this.mesh.visible = true;
  }

  place(at: THREE.Vector3): void {
    this.mesh.position.copy(at);
  }

  strike(strength = 1): void {
    this.hit = Math.max(this.hit, strength);
  }

  end(): void {
    this.on = false;
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    this.up += ((this.on ? 1 : 0) - this.up) * (1 - Math.exp(-(this.on ? 14 : 9) * dt));
    this.hit *= Math.exp(-6 * dt);
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uUp.value = this.up;
    u.uHit.value = this.hit;
    if (!this.on && this.up < 0.01) this.mesh.visible = false;
  }

  warm(at: THREE.Vector3): void {
    this.warming = true;
    this.mesh.position.copy(at);
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = false;
    this.on = false;
    this.up = this.hit = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
