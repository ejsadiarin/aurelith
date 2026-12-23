import * as THREE from 'three';
import { vfxNoise } from './kit/noise';

/**
 * The veil and the wheel (#104): `VeilLight` is a standing curtain of falling
 * light and water, `WheelLight` the wind that circles a body. One mesh each,
 * made at boot; the rules are in `combat/wards`.
 */
const SHARED = {
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
} as const;
const HITS = 4;

const VEIL_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uUp;
  uniform vec3 uShape;
  varying vec2 vP;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float x = (uv.x - 0.5) * uShape.x;
    float u = abs(uv.x - 0.5) * 2.0;
    float a = x / uShape.z;
    float crest = 1.0 - 0.2 * u * u * u + 0.05 * sin(x * 2.7 + uTime * 2.1) + 0.03 * sin(x * 6.1 - uTime * 3.3);
    float y = uv.y * uShape.y * crest * uUp;
    float sway = 0.07 * sin(x * 1.6 + y * 1.9 + uTime * 2.4) * uv.y;
    // It leans out a little at the foot, where it lands.
    vec3 p = vec3(sin(a) * uShape.z, y, -uShape.z * (1.0 - cos(a)) + sway + 0.16 * pow(1.0 - uv.y, 4.0));
    vP = vec2(x, y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const VEIL_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uUp;
  uniform float uFade;
  uniform float uCharge;
  uniform vec4 uHits[${HITS}];
  varying vec2 vP;
  varying vec2 vUv;
  void main() {
    float fall = uTime * 0.95;
    // Threads of water, long and thin, at two depths.
    float a = texture2D(uNoise, vec2(vP.x * 0.62, vP.y * 0.11 + fall * 0.42)).r;
    float b = texture2D(uNoise, vec2(vP.x * 1.7 + 0.4, vP.y * 0.16 + fall * 0.8)).a;
    float threads = smoothstep(0.5, 0.78, a * 0.55 + b * 0.62);
    float drops = smoothstep(0.72, 0.8, texture2D(uNoise, vec2(vP.x * 2.6, vP.y * 0.5 + fall * 1.3)).b);
    float side = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
    float crest = smoothstep(0.86, 0.985, vUv.y);
    float foot = smoothstep(0.17, 0.0, vUv.y) * (0.5 + 0.8 * b);
    float ring = 0.0;
    for (int i = 0; i < ${HITS}; i++) {
      float t = uHits[i].z;
      if (t > 1.0) continue;
      float d = distance(vP, uHits[i].xy);
      float u = (d - t * 2.6) / 0.1;
      float w = (d - t * 1.7) / 0.08;
      ring += (exp(-u * u) + 0.6 * exp(-w * w) + exp(-d * d * 9.0) * (1.0 - t)) * (1.0 - t) * uHits[i].w;
    }
    vec3 deep = vec3(0.01, 0.13, 0.42);
    vec3 aqua = vec3(0.03, 0.62, 1.1);
    vec3 foam = vec3(0.82, 1.15, 1.35);
    vec3 color = deep * 0.55 + aqua * (0.28 + 0.8 * a * a) + foam * (threads * 0.62 + drops * 0.4 + crest * 1.15 + foot * 0.75 + ring * 1.3);
    // Storm in it: thin veins that jump from place to place.
    if (uCharge > 0.001) {
      float beat = floor(uTime * 16.0);
      vec2 q = vec2(vP.x * 0.34 + fract(sin(beat * 12.9) * 43.7), vP.y * 0.26 + fract(sin(beat * 7.7) * 91.3));
      float n = texture2D(uNoise, q).r;
      float n2 = texture2D(uNoise, q * 1.9 + 0.37).r;
      float vein = smoothstep(0.022, 0.0, abs(n - 0.5)) + 0.7 * smoothstep(0.024, 0.0, abs(n2 - 0.52));
      // The water darkens round them, so the yellow stands out.
      color = mix(color, color * vec3(0.5, 0.36, 0.3), uCharge) + (vec3(2.6, 1.7, 0.12) * vein + vec3(0.7, 0.46, 0.02) * crest) * uCharge;
    }
    float body = side * uFade;
    float cover = clamp(0.3 + threads * 0.16 + (crest + foot + ring) * 0.3, 0.0, 0.8);
    gl_FragColor = vec4(color * body, cover * body);
  }
`;

export class VeilLight {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 9, 0));
  private on = false;
  private warming = false;

  constructor(width: number, height: number, bend: number) {
    this.material = new THREE.ShaderMaterial({
      name: 'vfx-veil',
      uniforms: { uNoise: { value: vfxNoise() }, uTime: { value: 0 }, uUp: { value: 0 }, uFade: { value: 0 }, uCharge: { value: 0 }, uShape: { value: new THREE.Vector3(width, height, bend) }, uHits: { value: this.hits } },
      vertexShader: VEIL_VERT,
      fragmentShader: VEIL_FRAG,
      ...SHARED,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 40, 10), this.material);
    this.mesh.name = 'veil-light';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;
  }

  raise(x: number, y: number, z: number, yaw: number): void {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = yaw;
    this.on = true;
    this.mesh.visible = true;
    const u = this.material.uniforms;
    u.uUp.value = 0.02;
    u.uFade.value = 1;
    u.uCharge.value = 0;
    for (const h of this.hits) h.z = 9;
  }

  /** Something went through at (x along it, y up). */
  strike(x: number, y: number, strength = 1): void {
    let h = this.hits[0];
    for (const other of this.hits) if (other.z > h.z) h = other;
    h.set(x, y, 0, strength);
  }

  charge(share: number): void {
    this.material.uniforms.uCharge.value = share;
  }

  /** It falls; `at once` when it has become something else (steam, ice). */
  end(now = false): void {
    this.on = false;
    if (now) this.material.uniforms.uFade.value = Math.min(0.5, this.material.uniforms.uFade.value as number);
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    const u = this.material.uniforms;
    u.uTime.value += dt;
    for (const h of this.hits) h.z += dt * 1.6;
    if (this.on) u.uUp.value += (1 - u.uUp.value) * (1 - Math.exp(-11 * dt));
    else {
      // The water lets go: the crest sinks and it thins.
      u.uUp.value *= Math.exp(-5 * dt);
      u.uFade.value -= dt * 2.6;
      if (u.uFade.value <= 0) this.mesh.visible = false;
    }
  }

  warm(at: THREE.Vector3): void {
    this.warming = true;
    this.mesh.position.copy(at);
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = this.on = false;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}

/* ---- Galewheel ------------------------------------------------------------------- */

const WHEEL_VERT = /* glsl */ `
  attribute vec3 aBand;
  uniform float uUp;
  varying vec2 vUv;
  varying vec3 vBand;
  void main() {
    vUv = uv;
    vBand = aBand;
    vec3 p = position;
    p.xz *= 0.55 + 0.45 * uUp;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const WHEEL_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uUp;
  uniform float uHit;
  uniform vec3 uTint;
  uniform vec3 uCarry;
  uniform float uCarried;
  varying vec2 vUv;
  varying vec3 vBand;
  void main() {
    // Each band turns at its own pace; its air is drawn out into long streaks.
    float along = vUv.x + uTime * vBand.x;
    float n = texture2D(uNoise, vec2(along * 1.0, vUv.y * 0.55 + vBand.y)).b;
    float fine = texture2D(uNoise, vec2(along * 2.0, vUv.y * 1.6 + vBand.y * 3.0)).a;
    float gust = 0.5 + 0.5 * sin(along * 12.566 + vBand.y * 9.0 + n * 2.6 + vUv.y * 2.4);
    float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float streak = smoothstep(0.36, 0.7, n * 0.55 + fine * 0.3 + gust * 0.3 - 0.06) * smoothstep(0.0, 0.5, across);
    float edge = smoothstep(0.06, 0.0, abs(vUv.y - 0.5 - 0.3 * sin(along * 6.283 + vBand.y * 5.0))) * smoothstep(0.62, 0.95, gust);
    vec3 tint = mix(uTint, uCarry, uCarried * (0.55 + 0.45 * n));
    float light = (streak * 0.62 + edge * 1.5) * uUp * (1.0 + uHit) * vBand.z;
    if (light < 0.004) discard;
    gl_FragColor = vec4(mix(tint, vec3(1.0), edge * 0.3) * light, clamp((streak * 0.1 + edge * 0.3) * uUp, 0.0, 0.6));
  }
`;

/** Radius at foot and top, height above the feet, thickness, tilt, turns a second, brightness. */
const BANDS: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  [1.35, 1.85, 0.06, 0.85, 0.06, 0.95, 1],
  [1.8, 2.25, 0.5, 0.95, 0.17, 0.7, 0.9],
  [2.0, 1.9, 1.0, 0.8, -0.2, 0.85, 0.8],
  [1.6, 1.15, 1.6, 0.7, 0.12, 1.15, 0.6],
];

function wheelGeometry(): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const band: number[] = [];
  const index: number[] = [];
  const AROUND = 56;
  BANDS.forEach(([low, high, y, tall, tilt, speed, bright], b) => {
    const base = position.length / 3;
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2;
      for (let k = 0; k <= 1; k++) {
        const r = k ? high : low;
        position.push(Math.sin(a) * r, y + k * tall + Math.sin(a + b * 1.9) * tilt * r, Math.cos(a) * r);
        uv.push(i / AROUND, k);
        band.push(speed, b * 0.23, bright);
      }
      if (i < AROUND) {
        const o = base + i * 2;
        index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aBand', new THREE.Float32BufferAttribute(band, 3));
  g.setIndex(index);
  return g;
}

export class WheelLight {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private on = false;
  private up = 0;
  private hit = 0;
  private carried = 0;
  private carrying = 0;
  private warming = false;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      name: 'vfx-wheel',
      uniforms: { uNoise: { value: vfxNoise() }, uTime: { value: 0 }, uUp: { value: 0 }, uHit: { value: 0 }, uTint: { value: new THREE.Color(0x5cf5ae) }, uCarry: { value: new THREE.Color(0xff6a14) }, uCarried: { value: 0 } },
      vertexShader: WHEEL_VERT,
      fragmentShader: WHEEL_FRAG,
      ...SHARED,
    });
    this.mesh = new THREE.Mesh(wheelGeometry(), this.material);
    this.mesh.name = 'wheel-light';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.visible = false;
  }

  raise(): void {
    this.on = true;
    this.hit = 0.25;
    this.carried = this.carrying = 0;
    this.mesh.visible = true;
  }

  place(at: THREE.Vector3): void {
    this.mesh.position.copy(at);
  }

  /** It has taken something up: fire, water or cold. */
  carry(tint: number): void {
    (this.material.uniforms.uCarry.value as THREE.Color).setHex(tint);
    this.carrying = 1;
  }

  strike(strength = 1): void {
    this.hit = Math.max(this.hit, strength);
  }

  end(): void {
    this.on = false;
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    this.up += ((this.on ? 1 : 0) - this.up) * (1 - Math.exp(-(this.on ? 12 : 6) * dt));
    this.carried += (this.carrying - this.carried) * (1 - Math.exp(-5 * dt));
    this.hit *= Math.exp(-5 * dt);
    const u = this.material.uniforms;
    u.uTime.value += dt;
    u.uUp.value = this.up;
    u.uHit.value = this.hit;
    u.uCarried.value = this.carried;
    if (!this.on && this.up < 0.01) this.mesh.visible = false;
  }

  warm(at: THREE.Vector3): void {
    this.warming = true;
    this.mesh.position.copy(at);
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = this.on = false;
    this.up = this.hit = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
