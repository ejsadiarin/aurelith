import * as THREE from 'three';

/**
 * #223: the sign that a blow landed, the same for every skill: a drawn burst at the point of contact, white in the
 * middle, in the skill's colour outside and inked round its edge, so it reads on pale floor and dark cloth alike.
 * Whole at once, then it opens from the inside and is gone in a third of a second. Always in front, one draw for all.
 */
const CAPACITY = 32;
const LIFE = 0.36;

const VERTEX = /* glsl */ `
attribute vec4 aAt;    // where, and how large
attribute vec4 aMark;  // age 0…1, turn, how many points, seed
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
void main() {
  float t = vMark.x;
  float r = length(vP);
  float turn = atan(vP.y, vP.x) / 6.2831853 + 0.5;
  float cell = turn * vMark.z;
  float id = mod(floor(cell), vMark.z);
  float toMid = 1.0 - abs(fract(cell) - 0.5) * 2.0;
  // Two long points lie across from each other: the way the blow went.
  float lengthwise = pow(abs(cos((turn - 0.5) * 6.2831853)), 6.0);
  float reach = mix(0.42 + 0.3 * hash(id), 0.96, lengthwise);
  float grown = 1.0 - pow(1.0 - min(t * 3.2 + 0.55, 1.0), 3.0);
  float edge = mix(0.27, reach, pow(toMid, 1.7)) * grown;
  // It opens from the middle.
  float hollow = smoothstep(0.34, 1.0, t) * 1.02;
  float inner = hollow * reach;
  float aa = fwidth(r) * 1.3;
  float ink = (1.0 - smoothstep(edge + 0.045, edge + 0.045 + aa, r)) * smoothstep(inner - 0.05 - aa, inner - 0.05, r);
  float body = (1.0 - smoothstep(edge, edge + aa, r)) * smoothstep(inner - aa, inner, r);
  float core = 1.0 - smoothstep(edge * 0.6, edge * 0.6 + aa, r);
  float a = ink * 0.8 * (1.0 - smoothstep(0.7, 1.0, t));
  if (a < 0.01) discard;
  vec3 c = mix(vec3(0.10, 0.05, 0.07), mix(vColor, vec3(1.0, 0.99, 0.95), core), body);
  gl_FragColor = vec4(c, max(a, body * (1.0 - smoothstep(0.75, 1.0, t))));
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
  show(at: THREE.Vector3, color: number, size: number, turn: number, points = 9): void {
    const i = this.next;
    this.next = (i + 1) % CAPACITY;
    this.at.setXYZW(i, at.x, at.y, at.z, size);
    this.mark.setXYZW(i, 0, turn, points, (this.shown * 0.37) % 1);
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
