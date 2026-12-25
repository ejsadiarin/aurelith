import * as THREE from 'three';

/**
 * Over the head of whoever is stunned: a swirl that turns, lying tilted like a
 * plate, and four gold stars going round its rim. It winds itself up as the
 * stun runs out. One draw for all of them.
 */
const CAPACITY = 80;
const STARS = 4;
const EACH = STARS + 1;
/** How flat the swirl lies: its height over its width. */
const TILT = 0.42;

const VERTEX = /* glsl */ `
attribute vec4 aAt; // where, and how large
attribute vec4 aTurn; // its own spin, how bright, a swirl (1) or a star (0), how far a swirl is unwound
varying vec2 vP; varying float vBright; varying vec3 vSwirl;
void main() {
  vP = uv * 2.0 - 1.0; vBright = aTurn.y; vSwirl = aTurn.xzw;
  float c = cos(aTurn.x), s = sin(aTurn.x);
  vec4 v = viewMatrix * vec4(aAt.xyz, 1.0);
  // The swirl keeps its plate still and turns in it.
  v.xy += (aTurn.z > 0.5 ? vP * vec2(1.0, ${TILT.toFixed(2)}) : mat2(c, s, -s, c) * vP) * aAt.w;
  gl_Position = projectionMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vP; varying float vBright; varying vec3 vSwirl;
void main() {
  if (vSwirl.y > 0.5) {
    // Two arms wound round the middle, thick outside and running to a point; dark edges, so it reads on snow too.
    float q = length(vP), arm = abs(fract(atan(vP.y, vP.x) / 6.2831853 * 2.0 + q * 2.6 - vSwirl.x) - 0.5) * 2.0;
    float thick = mix(0.2, 0.52, q), aa = fwidth(arm) * 1.2;
    float lit = smoothstep(1.0 - thick - aa, 1.0 - thick + aa, arm);
    float edge = smoothstep(1.0 - thick - 0.2 - aa, 1.0 - thick - 0.2 + aa, arm);
    float in_ = smoothstep(vSwirl.z, vSwirl.z - 0.06, q) * smoothstep(0.03, 0.1, q);
    vec3 c = mix(vec3(0.32, 0.17, 0.03), mix(vec3(1.0, 0.98, 0.86), vec3(1.0, 0.8, 0.28), q), lit);
    float alpha = max(lit, edge * 0.75) * in_ * vBright;
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(c, alpha);
    return;
  }
  float a = atan(vP.x, vP.y), r = length(vP), w = 1.2566371;
  float t = abs(mod(a + w * 0.5, w) - w * 0.5);
  // A five-pointed star: the straight edge from a tip to the notch beside it.
  vec2 p = r * vec2(cos(t), sin(t)), tip = vec2(0.86, 0.0), notch = 0.42 * vec2(cos(w * 0.5), sin(w * 0.5));
  // Below nought inside: how far the point is past the edge, along its outward normal.
  vec2 e = notch - tip, out_ = normalize(vec2(e.y, -e.x));
  float d = dot(p - tip, out_);
  float body = smoothstep(0.02, -0.02, d), rim = smoothstep(-0.13, -0.06, d) * body;
  float shade = smoothstep(-0.7, 0.7, vP.y);
  vec3 gold = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.93, 0.55), shade);
  vec3 c = mix(gold, vec3(0.30, 0.15, 0.02), rim);
  float alpha = body * vBright;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(c, alpha);
}`;

export class StunStars {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly turn = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private count = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('aAt', this.at);
    g.setAttribute('aTurn', this.turn);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'stun-stars', vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false }));
    this.mesh.name = 'stun-stars';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 41;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** Swirl and stars over a head at (x, y, z), `wide` m across; `left`: seconds of the stun still to come. */
  add(x: number, y: number, z: number, wide: number, time: number, left: number): void {
    if (this.count + EACH > CAPACITY) return;
    const bright = Math.min(1, left / 0.25);
    y += wide * 0.45;
    this.at.setXYZW(this.count, x, y, z, wide * 1.25);
    this.turn.setXYZW(this.count, time * 1.5, bright, 1, 0.35 + 0.65 * Math.min(1, left / 0.6));
    this.count++;
    for (let i = 0; i < STARS; i++) {
      const a = time * 4.2 + (i / STARS) * Math.PI * 2;
      this.at.setXYZW(this.count, x + Math.cos(a) * wide * 1.3, y + Math.sin(a + 0.8) * wide * 0.3, z + Math.sin(a) * wide * 1.3, 0.12 + wide * 0.12);
      this.turn.setXYZW(this.count, time * 2.5 + i, bright, 0, 0);
      this.count++;
    }
  }

  end(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (this.count) this.at.needsUpdate = this.turn.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
