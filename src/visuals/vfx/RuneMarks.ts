import * as THREE from 'three';

/**
 * The runes Zoltraak and its kin leave on whoever they strike: small ones
 * circling the body, a sign each, one after another. One draw for all of them;
 * the last seconds before they go, they fade.
 */
const CAPACITY = 80;

const VERTEX = /* glsl */ `
attribute vec4 aAt;   // where, and how large
attribute vec3 aSign; // which sign, how bright, how fresh
varying vec2 vP; varying vec3 vSign;
void main() {
  vP = uv * 2.0 - 1.0; vSign = aSign;
  vec4 v = viewMatrix * vec4(aAt.xyz, 1.0);
  v.xy += vP * aAt.w * (1.0 + aSign.z * 0.9);
  gl_Position = projectionMatrix * v;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vP; varying vec3 vSign;
float line(float d, float w) { float a = fwidth(d) * 1.2; return 1.0 - smoothstep(w, w + a, abs(d)); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
void main() {
  float r = length(vP); if (r > 1.0) discard;
  int k = int(vSign.x + 0.5);
  // A stem, and what tells one from the next.
  float d = seg(vP, vec2(0.0, -0.5), vec2(0.0, 0.5));
  if (k == 0) d = min(d, seg(vec2(abs(vP.x), vP.y), vec2(0.0, 0.5), vec2(0.3, 0.12)));
  else if (k == 1) d = min(d, seg(vP, vec2(-0.3, -0.05), vec2(0.3, 0.2)));
  else if (k == 2) d = min(d, abs(length(vP - vec2(0.0, 0.15)) - 0.24));
  else if (k == 3) d = min(d, min(seg(vP, vec2(0.0, 0.5), vec2(0.3, 0.25)), seg(vP, vec2(0.0, 0.05), vec2(0.3, -0.2))));
  else d = min(d, seg(vec2(abs(vP.x), vP.y), vec2(0.0, -0.05), vec2(0.32, -0.42)));
  float lit = max(line(d, 0.055), line(r - 0.78, 0.035));
  float glow = exp(-d * 7.0) * 0.6 + exp(-abs(r - 0.78) * 12.0) * 0.5;
  vec3 c = vec3(0.10, 0.07, 1.0) * glow + vec3(0.86, 0.90, 1.25) * lit * (1.1 + vSign.z);
  float a = clamp(lit + glow * 0.7 + 0.45 * (1.0 - smoothstep(0.76, 0.82, r)), 0.0, 1.0) * smoothstep(1.0, 0.9, r);
  gl_FragColor = vec4(c * vSign.y * smoothstep(1.0, 0.9, r), a * vSign.y);
}`;

export class RuneMarks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly sign = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private count = 0;

  constructor(scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('aAt', this.at);
    g.setAttribute('aSign', this.sign);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'rune-marks',
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.name = 'rune-marks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 26;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** A new frame: `ring` for each body, then `end`. */
  begin(): void {
    this.count = 0;
  }

  /** `n` runes round a body standing at (x, y, z). `fresh` (1 → 0): the last one was just written; `fade`: how much of them is left. */
  ring(x: number, y: number, z: number, radius: number, height: number, n: number, time: number, fresh: number, fade: number): void {
    for (let i = 0; i < n && this.count < CAPACITY; i++) {
      const a = time * 1.5 + (i / n) * Math.PI * 2;
      const r = radius + 0.42;
      this.at.setXYZW(this.count, x + Math.cos(a) * r, y + height * 0.62 + Math.sin(time * 2.1 + i * 1.9) * 0.07, z + Math.sin(a) * r, n === 5 ? 0.2 : 0.165);
      this.sign.setXYZ(this.count, i, fade, i === n - 1 ? fresh : n === 5 ? 0.25 + 0.25 * Math.sin(time * 7) : 0);
      this.count++;
    }
  }

  end(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (!this.count) return;
    this.at.needsUpdate = true;
    this.sign.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
