import * as THREE from 'three';

/**
 * Specks of light that a skill leaves in the air when it is over: they wake one
 * after another, drift, rise a little, twinkle and go. One draw call; they move
 * in the vertex shader, so a speck costs nothing after it is spawned.
 */
const CAPACITY = 900;

const VERTEX = /* glsl */ `
attribute vec3 aVel; attribute vec4 aLife; attribute vec3 aTint; // aLife: wakes at, lives, size, seed
uniform float uTime; uniform float uPixels;
varying vec3 vTint; varying float vBright;
void main() {
  float t = uTime - aLife.x, u = t / max(aLife.y, 0.001);
  if (t < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float s = aLife.w * 6.2831853;
  vec3 p = position + aVel * (1.0 - exp(-2.2 * t)) / 2.2 + vec3(sin(t * 1.7 + s), 0.0, cos(t * 1.4 + s * 1.7)) * 0.09 * t;
  p.y += 0.22 * t * t;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  float twinkle = 0.72 + 0.28 * sin(t * (7.0 + 5.0 * aLife.w) + s);
  vBright = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.55, 1.0, u)) * twinkle;
  vTint = aTint;
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(aLife.z * (1.0 - 0.45 * u) * 4.0 * projectionMatrix[1][1] * uPixels / max(-v.z, 0.1), 1.5, 64.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vTint; varying float vBright;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  float core = smoothstep(0.42, 0.12, r), halo = pow(1.0 - r, 2.4);
  gl_FragColor = vec4((vec3(1.7) * core + vTint * halo * 1.5) * vBright, clamp(core + halo * 0.5, 0.0, 1.0) * vBright);
}`;

export interface Mote { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; size: number; life: number; delay?: number; color: number }

const _c = new THREE.Color();
const _size = new THREE.Vector2();

export class LightMotes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly vel = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly life = new THREE.BufferAttribute(new Float32Array(CAPACITY * 4).fill(-1), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly tint = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private next = 0;
  private time = 0;
  /** When the last of them is gone. */
  private until = 0;

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.at);
    g.setAttribute('aVel', this.vel);
    g.setAttribute('aLife', this.life);
    g.setAttribute('aTint', this.tint);
    const material = new THREE.ShaderMaterial({
      name: 'light-motes',
      uniforms: { uTime: { value: 0 }, uPixels: { value: 450 } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, material);
    this.points.name = 'light-motes';
    this.points.frustumCulled = false;
    this.points.renderOrder = 27;
    this.points.visible = false;
    this.points.onBeforeRender = (renderer) => {
      material.uniforms.uPixels.value = renderer.getDrawingBufferSize(_size).y * 0.5;
    };
    scene.add(this.points);
  }

  spawn(o: Mote): void {
    const i = this.next;
    this.next = (i + 1) % CAPACITY;
    const wakes = this.time + (o.delay ?? 0);
    this.at.setXYZ(i, o.x, o.y, o.z);
    this.vel.setXYZ(i, o.vx ?? 0, o.vy ?? 0, o.vz ?? 0);
    this.life.setXYZW(i, wakes, o.life, o.size, Math.random());
    _c.setHex(o.color);
    this.tint.setXYZ(i, _c.r, _c.g, _c.b);
    for (const a of [this.at, this.vel, this.life, this.tint]) a.needsUpdate = true;
    this.until = Math.max(this.until, wakes + o.life);
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.points.visible) return;
    this.time += dt;
    this.points.material.uniforms.uTime.value = this.time;
    if (this.time > this.until) this.points.visible = false;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.points.removeFromParent();
  }
}
