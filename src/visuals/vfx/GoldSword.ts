import * as THREE from 'three';
import type { LightMotes } from './LightMotes';

/**
 * Verdict's sword: solid gold, four times as tall as a man. It gathers out of light high
 * up, falls point first, stands in the ground for a while and goes up in motes.
 */
/** Seconds it stands before it goes, and how long it takes to go. */
export const SWORD_STANDS = 3;
const GOES = 0.95;
const HIGH = 25;
/** How deep the point goes in (m). */
const DEEP = 0.8;
const TALL = 9.8;
/** The model is drawn at this scale: some seven metres. */
const SCALE = 0.74;

const VERTEX = /* glsl */ `
varying vec3 vP; varying vec3 vW;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAGMENT = /* glsl */ `
varying vec3 vP; varying vec3 vW;
uniform float uGone;   // 0 whole … 1 gone, from the pommel down
uniform float uHeat;   // white-hot while it forms, falls and lands
uniform float uTime;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  // What is left: it goes from the top down, in ragged flecks.
  float keep = (1.0 - vP.y / ${TALL.toFixed(1)}) * 0.62 + noise(vP * 3.4) * 0.38 - uGone * 1.12 + 0.06;
  if (uGone > 0.0 && keep < 0.0) discard;
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(cameraPosition - vW), l = normalize(vec3(0.45, 0.75, 0.35));
  float day = max(dot(n, l), 0.0), up = n.y * 0.5 + 0.5, rim = pow(1.0 - abs(dot(n, v)), 3.0);
  // Gold: a band of sky and a band of ground in it, and the sun hard on its edges.
  vec3 r = reflect(-v, n);
  float sky = smoothstep(-0.15, 0.55, r.y + 0.12 * sin(vP.y * 1.3 + vP.x * 5.0));
  vec3 c = mix(vec3(0.36, 0.15, 0.02), vec3(1.15, 0.72, 0.2), sky) * (0.45 + 0.65 * day + 0.2 * up);
  c += vec3(1.5, 1.15, 0.55) * pow(max(dot(r, l), 0.0), 26.0) + vec3(1.2, 0.75, 0.25) * rim * 0.7;
  // Light down the middle of the blade.
  float blade = step(vP.y, 7.1);
  float vein = blade * smoothstep(0.1, 0.02, abs(vP.x)) * (0.75 + 0.25 * sin(uTime * 5.0 - vP.y * 2.0));
  c += vec3(2.0, 1.45, 0.6) * vein * 0.8;
  c = mix(c, vec3(2.6, 2.1, 1.1), uHeat * 0.8);
  if (uGone > 0.0) c += vec3(3.4, 2.3, 0.8) * smoothstep(0.12, 0.0, keep);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Point at the origin, pommel up; the flat of the blade faces z. */
function swordGeometry(): THREE.BufferGeometry {
  const out: number[] = [];
  const tri = (...p: number[][]): void => p.forEach((q) => out.push(q[0], q[1], q[2]));
  /** Rings of four points, wide in x and thick in z. */
  const loft = (rings: readonly (readonly [y: number, w: number, t: number, x?: number])[]): void => {
    const ring = ([y, w, t, x = 0]: readonly [number, number, number, number?]): number[][] => [[x + w, y, 0], [x, y, t], [x - w, y, 0], [x, y, -t]];
    for (let i = 0; i + 1 < rings.length; i++) {
      const a = ring(rings[i]);
      const b = ring(rings[i + 1]);
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        tri(a[k], b[k], a[j]);
        tri(a[j], b[k], b[j]);
      }
    }
  };
  loft([[0, 0.001, 0.001], [1.35, 0.56, 0.15], [2.6, 0.6, 0.17], [6.3, 0.72, 0.2], [6.75, 0.95, 0.22], [7.1, 0.5, 0.24]]);
  // The guard: two wings swept toward the point.
  for (const s of [1, -1]) {
    const wing = [[0, 7.35, 0.36, 0.34], [0.9, 7.3, 0.27, 0.26], [1.7, 7.0, 0.2, 0.18], [2.25, 6.45, 0.02, 0.02]] as const;
    for (let i = 0; i + 1 < wing.length; i++) {
      const end = ([x, y, h, t]: readonly [number, number, number, number]): number[][] => [[s * x, y + h, 0], [s * x, y, t], [s * x, y - h, 0], [s * x, y, -t]];
      const a = end(wing[i]);
      const b = end(wing[i + 1]);
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4;
        tri(a[k], a[j], b[k]);
        tri(a[j], b[j], b[k]);
      }
    }
  }
  loft([[7.55, 0.2, 0.2], [8.2, 0.16, 0.16], [8.95, 0.2, 0.2]]);
  loft([[8.9, 0.12, 0.12], [9.3, 0.42, 0.34], [TALL, 0.001, 0.001]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
  g.computeVertexNormals();
  return g;
}

interface Sword { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; phase: 'off' | 'fall' | 'stand' | 'go'; t: number; shed: number }

export class GoldSword {
  private readonly geometry = swordGeometry();
  private readonly swords: Sword[] = [];
  private next = 0;

  constructor(scene: THREE.Scene, private readonly motes: LightMotes) {
    for (let i = 0; i < 2; i++) {
      const material = new THREE.ShaderMaterial({ name: 'gold-sword', uniforms: { uGone: { value: 0 }, uHeat: { value: 0 }, uTime: { value: 0 } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.name = 'gold-sword';
      mesh.scale.setScalar(SCALE);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.swords.push({ mesh, phase: 'off', t: 0, shed: 0 });
      scene.add(mesh);
    }
  }

  /** A new one, high over its mark; `place` it every step until `land`. */
  call(yaw: number): number {
    const id = this.next;
    this.next = (id + 1) % this.swords.length;
    const s = this.swords[id];
    s.phase = 'fall';
    s.t = s.shed = 0;
    s.mesh.rotation.set(0, yaw, 0);
    s.mesh.visible = true;
    s.mesh.material.uniforms.uGone.value = 1;
    s.mesh.position.y = -500;
    return id;
  }

  /** `formed` 0–1 while it gathers, then `u` 0–1 of its fall onto (x, y, z). */
  place(id: number, x: number, y: number, z: number, formed: number, u: number): void {
    const s = this.swords[id];
    if (s.phase !== 'fall') return;
    s.mesh.position.set(x, y - DEEP * u + HIGH * (1 - u ** 2.3), z);
    s.mesh.material.uniforms.uGone.value = Math.max(0, 1 - formed * 1.15);
    s.mesh.material.uniforms.uHeat.value = 1 - formed * 0.55;
  }

  land(id: number): void {
    const s = this.swords[id];
    s.phase = 'stand';
    s.t = 0;
    s.mesh.material.uniforms.uGone.value = 0;
  }

  update(dt: number, elapsed: number): void {
    for (const s of this.swords) {
      if (s.phase === 'off') continue;
      s.t += dt;
      const u = s.mesh.material.uniforms;
      u.uTime.value = elapsed;
      const p = s.mesh.position;
      if (s.phase === 'fall') {
        // Called and never landed (the run ended).
        if (s.t > 2.5) this.off(s);
        continue;
      }
      if (s.phase === 'stand') {
        u.uHeat.value = 0.85 * Math.exp(-s.t * 7);
        // It rings in the ground.
        s.mesh.rotation.z = 0.035 * Math.exp(-s.t * 5) * Math.sin(s.t * 46);
        if (s.t < SWORD_STANDS) continue;
        s.phase = 'go';
        s.t = 0;
      }
      const gone = Math.min(1, s.t / GOES);
      u.uGone.value = Math.max(0.001, gone);
      u.uHeat.value = gone * 0.5;
      const want = Math.floor(gone * 120);
      for (; s.shed < want; s.shed++) {
        const y = TALL * (1 - gone) + (Math.random() - 0.3) * 1.6;
        const side = (Math.random() - 0.5) * (y > 6.3 && y < 7.7 ? 4 : 0.9);
        const yaw = s.mesh.rotation.y;
        this.motes.spawn({ x: p.x + Math.cos(yaw) * side, y: p.y + Math.max(DEEP, y * SCALE), z: p.z - Math.sin(yaw) * side, vx: (Math.random() - 0.5) * 1.6, vy: 0.5 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 1.6, size: 0.05 + Math.random() * 0.09, life: 0.8 + Math.random() * 1.1, color: Math.random() < 0.3 ? 0xfff2cc : 0xffb93a });
      }
      if (gone >= 1) this.off(s);
    }
  }

  clear(): void {
    for (const s of this.swords) this.off(s);
  }

  private off(s: Sword): void {
    s.phase = 'off';
    s.mesh.visible = false;
    s.mesh.rotation.z = 0;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const s of this.swords) {
      s.mesh.material.dispose();
      s.mesh.removeFromParent();
    }
  }
}
