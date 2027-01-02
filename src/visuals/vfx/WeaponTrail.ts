/**
 * Weapon trails (#13): a ribbon between two sockets (grip-side and tip)
 * sampled every frame into a preallocated ring buffer, Catmull-Rom smoothed
 * so arcs stay round even at 30 fps. The shader fades by age, scrolls a
 * procedural noise along the trail and keeps a soft bright core, tinted by
 * the art's school colour. Zero per-frame allocations: fixed buffers,
 * DynamicDrawUsage and an update range.
 */
import * as THREE from 'three';
import { FEEL } from '../../combat/feel';

/** Raw samples kept (one per frame). */
const SAMPLES = 10;
/** Smoothed points between two samples. */
const SUBDIV = 3;
const POINTS = (SAMPLES - 1) * SUBDIV + 1;

const VERTEX = /* glsl */ `
attribute float age;
attribute float edge;
varying float vAge;
varying float vEdge;
void main() {
  vAge = age;
  vEdge = edge;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 color;
uniform float life;
uniform float time;
varying float vAge;
varying float vEdge;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float fade = pow(max(0.0, 1.0 - vAge), 1.8);
  // Brightest toward the blade edge, a soft core band near it.
  float core = smoothstep(0.55, 0.95, vEdge);
  float streak = 0.55 + 0.45 * noise(vec2(vAge * 9.0 - time * 6.0, vEdge * 3.0));
  float a = life * fade * (0.08 + 0.62 * vEdge * vEdge) * streak;
  vec3 c = mix(color, vec3(1.0), core * 0.55 * fade);
  gl_FragColor = vec4(c, a);
}`;

const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _p3 = new THREE.Vector3();
const _out = new THREE.Vector3();

function catmull(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
  const t2 = t * t;
  const t3 = t2 * t;
  return out.set(
    0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  );
}

export class WeaponTrail {
  readonly mesh: THREE.Mesh;
  private readonly base: Float32Array = new Float32Array(SAMPLES * 3);
  private readonly tip: Float32Array = new Float32Array(SAMPLES * 3);
  private readonly positions: Float32Array = new Float32Array(POINTS * 2 * 3);
  private readonly ages: Float32Array = new Float32Array(POINTS * 2);
  private readonly material: THREE.ShaderMaterial;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly ageAttr: THREE.BufferAttribute;
  private count = 0;
  private life = 0;

  constructor() {
    const edge = new Float32Array(POINTS * 2);
    const indices: number[] = [];
    for (let i = 0; i < POINTS; i++) {
      edge[i * 2] = 0;
      edge[i * 2 + 1] = 1;
      if (i < POINTS - 1) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.ageAttr = new THREE.BufferAttribute(this.ages, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positionAttr);
    geometry.setAttribute('age', this.ageAttr);
    geometry.setAttribute('edge', new THREE.BufferAttribute(edge, 1));
    geometry.setIndex(indices);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { color: { value: new THREE.Color(0xffe8b0) }, life: { value: 0 }, time: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'weapon-trail';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** Start a fresh trail in the school colour. */
  begin(color: THREE.ColorRepresentation): void {
    this.material.uniforms.color.value.set(color);
    this.count = 0;
    this.life = 1;
  }

  /** Record this frame's sockets (world space). */
  push(base: THREE.Vector3, tip: THREE.Vector3): void {
    this.base.copyWithin(3, 0, (SAMPLES - 1) * 3);
    this.tip.copyWithin(3, 0, (SAMPLES - 1) * 3);
    _out.lerpVectors(tip, base, FEEL.trailSize).toArray(this.base, 0);
    tip.toArray(this.tip, 0);
    this.count = Math.min(SAMPLES, this.count + 1);
    this.life = 1;
  }

  update(dt: number, emitting: boolean, time: number): void {
    if (!emitting) this.life = Math.max(0, this.life - dt * 6);
    this.mesh.visible = this.life > 0.01 && this.count > 1;
    if (!this.mesh.visible) return;
    this.material.uniforms.life.value = this.life * FEEL.trailLight;
    this.material.uniforms.time.value = time;
    this.rebuild(this.base, 0);
    this.rebuild(this.tip, 1);
    const used = ((this.count - 1) * SUBDIV + 1) * 2;
    for (let i = 0; i < POINTS * 2; i++) {
      const point = Math.floor(i / 2);
      this.ages[i] = point * 2 < used ? point / Math.max(1, used / 2 - 1) : 1;
    }
    this.positionAttr.clearUpdateRanges();
    this.positionAttr.addUpdateRange(0, used * 3);
    this.positionAttr.needsUpdate = true;
    this.ageAttr.needsUpdate = true;
  }

  /** Smooth one socket's samples into every other vertex of the strip. */
  private rebuild(samples: Float32Array, side: 0 | 1): void {
    const n = this.count;
    const at = (i: number, out: THREE.Vector3): THREE.Vector3 => out.fromArray(samples, Math.max(0, Math.min(n - 1, i)) * 3);
    let k = 0;
    for (let i = 0; i < n - 1; i++) {
      at(i - 1, _p0);
      at(i, _p1);
      at(i + 1, _p2);
      at(i + 2, _p3);
      for (let s = 0; s < SUBDIV; s++) {
        catmull(_p0, _p1, _p2, _p3, s / SUBDIV, _out).toArray(this.positions, (k * 2 + side) * 3);
        k++;
      }
    }
    at(n - 1, _out).toArray(this.positions, (k * 2 + side) * 3);
    k++;
    // Collapse the unused tail onto the last point.
    for (; k < POINTS; k++) _out.toArray(this.positions, (k * 2 + side) * 3);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.removeFromParent();
  }
}
