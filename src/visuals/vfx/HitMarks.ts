import * as THREE from 'three';

/**
 * #223, #230: the sign that a blow landed, the same for every skill: a thin sliver of light where it went in, lying the
 * way it went, hot in the middle and in the skill's colour towards its edge, torn away from behind in a quarter of a
 * second. No outline and no star: what flies off it is matter (`hitArts`). A critical one is crossed by a second.
 */
const CAPACITY = 32;
const LIFE = 0.27;

const VERTEX = /* glsl */ `
attribute vec4 aAt;    // where, and how large
attribute vec4 aMark;  // age 0…1, turn, critical (0 or 1), seed
attribute vec3 aColor;
varying vec2 vP; varying vec4 vMark; varying vec3 vColor;
void main() {
  vP = uv * 2.0 - 1.0; vMark = aMark; vColor = aColor;
  vec4 v = viewMatrix * vec4(aAt.xyz, 1.0);
  // Far away it stays as large on the screen as at eleven metres.
  float size = aAt.w * max(1.0, -v.z / 11.0);
  float c = cos(aMark.y), s = sin(aMark.y);
  v.xy += mat2(c, s, -s, c) * vP * size;
  gl_Position = projectionMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vP; varying vec4 vMark; varying vec3 vColor;
float hash(float n) { return fract(sin(n * 91.7 + vMark.w * 17.3) * 43758.5); }
float grain(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
/** x: the hot middle, y: the coloured body, z: the soft dark round it that carries it on a pale floor. */
vec3 sliver(vec2 p, float reach, float t) {
  float x = p.x / reach;
  float along = max(0.0, 1.0 - x * x);
  float y = p.y - 0.09 * (x * x - 0.35);
  // It thins as it ages, and comes apart from where the blow came in.
  float torn = smoothstep(-0.12, 0.12, grain(p.x * 11.0) * 0.55 + (x + 1.0) * 0.5 + 0.45 - t * 1.75);
  float w = 0.105 * along * mix(1.0, 0.35, t) * mix(0.72, 1.0, grain(p.x * 7.0 + 4.0)) * torn;
  float d = abs(y), aa = fwidth(p.y) * 1.2;
  return vec3(1.0 - smoothstep(w * 0.42 - aa, w * 0.42 + aa, d), 1.0 - smoothstep(w - aa, w + aa, d), exp(-d * d / max(1e-5, w * w * 5.0))) * step(0.004, w);
}
void main() {
  float t = vMark.x;
  float grown = 1.0 - exp(-t * 16.0 - 1.1);
  vec3 s = sliver(vP, 0.96 * grown, t);
  if (vMark.z > 0.5) {
    vec2 q = mat2(0.42, 0.907, -0.907, 0.42) * vP;
    s = max(s, sliver(q, 0.6 * grown, t));
  }
  float flash = exp(-dot(vP, vP) * 26.0) * max(0.0, 1.0 - t * 3.6);
  float fade = 1.0 - smoothstep(0.7, 1.0, t);
  float a = max(max(s.y, s.z * 0.34), flash * 0.7) * fade;
  if (a < 0.01) discard;
  vec3 deep = vColor * vColor * 0.55;
  vec3 c = mix(deep, vColor, max(s.y, flash));
  c = mix(c, mix(vColor, vec3(1.0, 0.99, 0.95), 0.86), max(s.x, flash * flash));
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

export class HitMarks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly mark = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly color = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private next = 0;
  private live = 0;
  /** Shown so far (harness). */
  shown = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('aAt', this.at);
    g.setAttribute('aMark', this.mark);
    g.setAttribute('aColor', this.color);
    g.instanceCount = CAPACITY;
    for (let i = 0; i < CAPACITY; i++) this.mark.setX(i, 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'hit-marks',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    this.mesh.name = 'hit-marks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  /** `size` is its radius in metres, `turn` the way the blow went across the screen. */
  show(at: THREE.Vector3, color: number, size: number, turn: number, crit = false): void {
    const i = this.next;
    this.next = (i + 1) % CAPACITY;
    this.at.setXYZW(i, at.x, at.y, at.z, size);
    this.mark.setXYZW(i, 0, turn, crit ? 1 : 0, (this.shown * 0.37) % 1);
    _color.set(color);
    this.color.setXYZ(i, _color.r, _color.g, _color.b);
    this.at.needsUpdate = this.mark.needsUpdate = this.color.needsUpdate = true;
    this.live = LIFE;
    this.shown++;
  }

  update(dt: number): void {
    if (this.live <= 0) return;
    this.live -= dt;
    for (let i = 0; i < CAPACITY; i++) {
      const age = this.mark.getX(i);
      if (age >= 1) continue;
      const next = Math.min(1, age + dt / LIFE);
      this.mark.setX(i, next);
      if (next >= 1) this.at.setW(i, 0);
    }
    this.at.needsUpdate = this.mark.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const _color = new THREE.Color();
