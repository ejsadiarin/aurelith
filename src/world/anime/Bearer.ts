import * as THREE from 'three';
import { cloudPicture } from '../cloudPicture';
import { MOOD_GLSL } from './light';
import { LAMPS, MOOD } from './moods';

/**
 * The Sunbearer (#232): a veiled colossus grown into rock beyond the northern
 * lake, the dead sun in its lap and the broken Halo behind its head. Sculpted
 * in assets-src/blender/world/bearer.py one unit tall; it stands on the
 * horizon, taller than the clouds round it, and comes a little nearer as you
 * walk toward it.
 */
const STAND = {
  /** Compass bearing from the valley's start (degrees), distance and scale (m). */
  bearing: -3, distance: 1640, scale: 940, sink: 60,
  /** How much of the eye's own way it follows: 1 would be a painted backdrop. */
  follow: 0.82,
};

const uniforms = (): Record<string, THREE.IUniform> => ({ uMood: { value: MOOD }, uLamp: { value: LAMPS } });

/** Its air: bluer than the near haze, thick at the foot, thin at the crown. `up`: 0 foot … 1 crown. */
const AIR = /* glsl */ `
  vec3 farAir(vec3 dir) {
    float toward = pow(max(dot(dir, M_SUN_DIR), 0.0), 5.0);
    return mix(mix(M_SKY, M_HAZE, 0.3), M_HAZE_SUN, toward * 0.7);
  }
  float farDim(float up) { return mix(0.84, 0.17, smoothstep(0.02, 0.6, up)); }
`;

const VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vP;
  varying vec3 vO;
  void main() {
    vC = color.rgb;
    vO = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const STONE = /* glsl */ `
  ${MOOD_GLSL}
  ${AIR}
  float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec4 a = mix(vec4(h31(i), h31(i + vec3(0, 1, 0)), h31(i + vec3(0, 0, 1)), h31(i + vec3(0, 1, 1))), vec4(h31(i + vec3(1, 0, 0)), h31(i + vec3(1, 1, 0)), h31(i + vec3(1, 0, 1)), h31(i + vec3(1, 1, 1))), f.x);
    vec2 b = mix(a.xz, a.yw, f.y);
    return mix(b.x, b.y, f.z);
  }
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vP;
  varying vec3 vO;
  void main() {
    vec3 n = normalize(vN);
    vec3 dir = normalize(vP);
    // Weather: hewn faces, beds, dark runs where rain comes down, growth on what lies flat.
    float broad = n3(vO * vec3(16.0, 7.0, 16.0));
    float hewn = n3(vO * vec3(52.0, 24.0, 52.0) + broad * 3.0);
    float runs = n3(vec3(vO.x * 95.0, vO.y * 5.0, vO.z * 95.0));
    n = normalize(n + (vec3(hewn, broad, n3(vO * 40.0 + 7.0)) - 0.5) * 0.75);
    float grain = (hewn - 0.5) * 0.3 + (broad - 0.5) * 0.22 - smoothstep(0.55, 0.85, runs) * 0.2 * (1.0 - max(n.y, 0.0));
    float tone = vC.r + grain;
    float green = clamp(vC.b + smoothstep(0.5, 0.75, broad * 0.7 + n.y * 0.45) * smoothstep(0.8, 0.55, vO.y) * 0.7, 0.0, 1.0);
    // vC: stone tone with its creases, open to the sky, green growth.
    float lit = smoothstep(0.1, 0.62, dot(n, M_SUN_DIR)) * smoothstep(0.15, 0.75, vC.g);
    vec3 stone = mix(mix(vec3(0.035, 0.05, 0.12), vec3(0.24, 0.25, 0.34), smoothstep(0.08, 0.5, tone)), vec3(0.8, 0.74, 0.68), smoothstep(0.42, 0.85, tone));
    stone = mix(stone, mix(vec3(0.1, 0.24, 0.16), vec3(0.42, 0.56, 0.22), lit), green * 0.85);
    vec3 shade = M_SHADE * (0.8 + 0.3 * n.y) * mix(0.75, 1.0, vC.g);
    vec3 col = stone * (mix(shade, M_SUN * 1.06, lit) + vec3(0.16, 0.05, 0.0) * lit * (1.0 - lit) * M_SUN);
    float up = vO.y / 1.2;
    col = mix(col, farAir(dir), farDim(up));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** The dead sun: black glass with the last fire in its cracks. */
const SUN = /* glsl */ `
  ${MOOD_GLSL}
  ${AIR}
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vP;
  varying vec3 vO;
  void main() {
    vec3 n = normalize(vN);
    vec3 dir = normalize(vP);
    float lit = smoothstep(0.0, 0.5, dot(n, M_SUN_DIR));
    vec3 col = vec3(0.13, 0.11, 0.2) * mix(M_SHADE, M_SUN * 1.5, lit);
    float rim = pow(1.0 - max(dot(n, -dir), 0.0), 2.5);
    col += M_SKY * rim * 0.4;
    col = mix(col, farAir(dir), 0.32);
    float breath = 0.75 + 0.25 * sin(M_TIME * 0.45 + vO.x * 9.0);
    col = mix(col, vec3(1.7, 0.92, 0.36), smoothstep(0.1, 0.9, vC.g) * breath);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const FALLS = /* glsl */ `
  ${MOOD_GLSL}
  ${AIR}
  varying vec3 vN;
  varying vec3 vC;
  varying vec3 vP;
  varying vec3 vO;
  float h1(float p) { return fract(sin(p * 127.1) * 43758.5453); }
  float strand(float x, float t) {
    float i = floor(x), f = fract(x);
    float s = 0.0;
    for (int k = 0; k <= 1; k++) {
      float id = i + float(k);
      float near = 1.0 - abs(f - float(k));
      s += near * (0.5 + 0.5 * sin(t * (5.0 + 5.0 * h1(id)) - M_TIME * (0.5 + 0.3 * h1(id + 3.0)) + h1(id + 7.0) * 40.0));
    }
    return s;
  }
  void main() {
    float down = vC.r;
    float side = abs(vC.g * 2.0 - 1.0);
    float s = strand(vC.g * 9.0 + vC.b * 90.0, down * 3.0) * 0.6 + strand(vC.g * 21.0 + vC.b * 50.0, down * 6.0) * 0.4;
    vec3 col = mix(mix(M_SHADE, M_CLOUD_MID, 0.6), M_CLOUD_HI * 1.02, smoothstep(0.25, 0.7, s));
    col = mix(col, farAir(normalize(vP)), farDim(vO.y / 1.2) * 0.75);
    float a = (1.0 - smoothstep(0.45, 1.0, side + (s - 0.5) * 0.4)) * mix(1.0, 0.35, down) * smoothstep(0.0, 0.03, down) * (1.0 - smoothstep(0.85, 1.0, down));
    gl_FragColor = vec4(col, a * (0.55 + 0.45 * s));
  }
`;

const CLOUD_VERT = /* glsl */ `
  ${MOOD_GLSL}
  attribute vec4 aAt;    // where, in the figure's own measure (z toward the eye); half width
  attribute vec4 aKind;  // sprite, flip, dim, drift
  varying vec2 vUv;
  varying vec4 vKind;    // sun side, sun behind, dim, amount
  void main() {
    vec3 at = aAt.xyz;
    at.x += sin(M_TIME * 0.006 * aKind.w + aAt.x * 9.0) * 0.05;
    vec3 c = (modelMatrix * vec4(at, 1.0)).xyz;
    float size = length(modelMatrix[0].xyz);
    vec3 f = normalize(vec3(c.x - cameraPosition.x, 0.0, c.z - cameraPosition.z));
    vec3 r = vec3(-f.z, 0.0, f.x);
    vec3 p = c + r * position.x * aAt.w * size + vec3(0.0, (position.y - 0.12) * aAt.w * 1.25 * size, 0.0);
    vec2 cell = vec2(mod(aKind.x, 4.0), floor(aKind.x / 4.0));
    float u = position.x * 0.5 + 0.5;
    u = mix(u, 1.0 - u, aKind.y);
    vUv = vec2((cell.x + mix(0.004, 0.996, u)) * 0.25, 1.0 - (cell.y + 1.0 - mix(0.004, 0.996, position.y)) * 0.5);
    float side = dot(M_SUN_DIR, r) * 0.5 + 0.5;
    float back = max(dot(M_SUN_DIR, f), 0.0);
    vKind = vec4(mix(side, 1.0 - side, aKind.y), back * back, aKind.z, 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const CLOUD_FRAG = /* glsl */ `
  ${MOOD_GLSL}
  ${AIR}
  uniform sampler2D uClouds;
  varying vec2 vUv;
  varying vec4 vKind;
  void main() {
    vec2 churn = vec2(sin(vUv.y * 70.0 + M_TIME * 0.21) + sin(vUv.x * 95.0 - M_TIME * 0.16), cos(vUv.x * 80.0 + M_TIME * 0.18)) * 0.0011;
    vec4 t = texture2D(uClouds, vUv + churn);
    float s = smoothstep(0.07, 0.62, mix(t.g, t.r, vKind.x) * 0.78 + t.b * 0.22);
    vec3 col = mix(mix(M_CLOUD_LO, M_CLOUD_MID, clamp(s * 2.0, 0.0, 1.0)), M_CLOUD_HI, clamp(s * 2.0 - 1.0, 0.0, 1.0));
    col += M_HAZE_SUN * smoothstep(0.95, 0.25, t.a) * vKind.y * 0.9 * M_GLOW;
    col = mix(col, mix(M_SKY, M_HAZE, 0.7), vKind.z);
    gl_FragColor = vec4(col, t.a * M_CLOUDS);
  }
`;

/** x, y, z, half width, sprite, flip, dim, drift. Figure measure: 0 its foot, 1 its crown. */
const BEHIND: number[][] = [
  [0.46, 0.62, -0.5, 0.46, 0, 0, 0.12, 0.7], [-0.62, 0.34, -0.5, 0.5, 4, 1, 0.14, 0.8], [0.16, 1.0, -0.4, 0.34, 2, 1, 0.1, 0.5], [0.95, 0.3, -0.5, 0.42, 5, 0, 0.2, 0.9], [-1.1, 0.16, -0.5, 0.44, 1, 0, 0.26, 0.7],
];
const BEFORE: number[][] = [
  [-0.55, 0.08, 0.7, 0.36, 5, 0, 0.22, 1.1], [0.6, 0.06, 0.7, 0.34, 0, 1, 0.24, 1.0], [0.02, -0.02, 0.75, 0.3, 4, 0, 0.34, 1.3], [-0.24, 0.0, 0.8, 0.26, 2, 1, 0.3, 1.4], [0.34, 0.3, 0.62, 0.13, 3, 0, 0.12, 1.8], [-0.36, 0.46, 0.62, 0.12, 7, 1, 0.1, 1.6],
];

export class Bearer {
  readonly group = new THREE.Group();
  private readonly clouds: THREE.Mesh[] = [];

  constructor(pieces: { stone: THREE.BufferGeometry; sun: THREE.BufferGeometry; falls: THREE.BufferGeometry }) {
    this.group.name = 'sunbearer';
    const far = (name: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ name, uniforms: uniforms(), vertexShader: VERT, fragmentShader, vertexColors: true, fog: false, toneMapped: false, ...more });
    const add = (geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial, order: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = material.name;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return mesh;
    };
    // Drawn after the sky and before the land, back to front.
    this.clouds.push(add(banks(BEHIND), this.cloudMaterial('bearer-clouds-behind'), -796));
    add(pieces.stone, far('bearer-stone', STONE), -794);
    add(pieces.sun, far('bearer-sun', SUN), -793);
    add(pieces.falls, far('bearer-falls', FALLS, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), -792);
    this.clouds.push(add(banks(BEFORE), this.cloudMaterial('bearer-clouds-before'), -791));
    for (const c of this.clouds) c.visible = false;
    void cloudPicture().then((t) => {
      if (!t) return;
      for (const c of this.clouds) {
        (c.material as THREE.ShaderMaterial).uniforms.uClouds.value = t;
        c.visible = true;
      }
    });
    this.group.scale.setScalar(STAND.scale);
    this.update(new THREE.Vector3());
  }

  private cloudMaterial(name: string): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ name, uniforms: { ...uniforms(), uClouds: { value: null } }, vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  }

  update(eye: THREE.Vector3): void {
    const a = (STAND.bearing * Math.PI) / 180;
    this.group.position.set(eye.x * STAND.follow + Math.sin(a) * STAND.distance, eye.y * 0.35 - STAND.sink, eye.z * STAND.follow - Math.cos(a) * STAND.distance);
    this.group.rotation.y = -a;
  }
}

function banks(rows: number[][]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.slice(0, 4))), 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.slice(4))), 4));
  g.instanceCount = rows.length;
  return g;
}
