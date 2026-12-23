import * as THREE from 'three';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';
import { vfxNoise } from '../kit/noise';

/**
 * Cuts and cores (#78). A blade is a crescent of compressed air: it bends the
 * scene, carries fine streaks and burns only along its leading edge. An orb is
 * either a void (a black heart that drags the light around it into a ring) or
 * a gale (wind wound tight). Both are one instanced draw.
 */
const BLADES = 48;
const ORBS = 12;

export interface BladeSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  roll?: number;
  /** Radius of the crescent (m) at birth and at the end. */
  size: number;
  grow?: number;
  life: number;
  delay?: number;
  /** Fraction of the life over which it sweeps open. */
  sweep?: number;
  color: number;
  /** Heat of the edge (1 = normal). */
  edge?: number;
  /** Forward speed along the yaw (m/s). */
  speed?: number;
}

interface Blade {
  active: boolean;
  t: number;
  delay: number;
  life: number;
  sweep: number;
  s0: number;
  s1: number;
  speed: number;
  dx: number;
  dz: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  color: THREE.Color;
  edge: number;
}

function crescent(): THREE.BufferGeometry {
  const n = 40;
  const span = 2.5;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = -span / 2 + span * u;
    // Pointed tips: the inner edge meets the outer one at both ends.
    const inner = 1 - 0.36 * Math.pow(Math.sin(Math.PI * u), 0.8);
    pos.push(Math.sin(a) * inner, 0, Math.cos(a) * inner, Math.sin(a), 0, Math.cos(a));
    uv.push(u, 0, u, 1);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const BLADE_VERT = /* glsl */ `
  attribute vec4 iTint;  // rgb, edge heat
  attribute vec4 iState; // sweep, life, seed, 0
  varying vec2 vUv;
  varying float vViewZ;
  flat varying vec4 vTint;
  flat varying vec4 vState;
  void main() {
    vUv = uv;
    vTint = iTint;
    vState = iState;
    vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.0);
    vViewZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const BLADE_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  varying vec2 vUv;
  varying float vViewZ;
  flat varying vec4 vTint;
  flat varying vec4 vState;
  ${MATTER_DEPTH_GLSL}
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0 || vUv.x > vState.x) discard;
    float ends = pow(max(0.0, sin(3.14159 * vUv.x)), 0.5);
    float fade = 1.0 - vState.y;
    float streak = texture2D(uNoise, vec2(vUv.x * 1.6 - uTime * 1.4 + vState.z, vUv.y * 2.6)).r;
    float fine = texture2D(uNoise, vec2(vUv.x * 0.7 - uTime * 0.9, vUv.y * 2.2 + vState.z)).r;
    // It tears from the trailing side as it dies.
    float body = smoothstep(0.0, 0.5, vUv.y) * ends;
    float keep = smoothstep(vState.y * 1.1 - 0.1, vState.y * 1.1 + 0.12, vUv.y * 0.75 + streak * 0.4);
    float mask = body * keep;
    if (mask < 0.01) discard;
    vec2 screen = gl_FragCoord.xy * uView.xy;
    vec2 g = vec2(dFdx(vUv.y), dFdy(vUv.y));
    g /= max(length(g), 1e-5);
    vec3 behind = texture2D(uSceneColor, clamp(screen - g * (0.012 + 0.03 * streak) * mask * clamp(12.0 / vViewZ, 0.3, 1.5), 0.002, 0.998)).rgb;
    float head = smoothstep(vState.x - 0.14, vState.x, vUv.x) * step(vState.x, 0.999);
    float line = smoothstep(0.86, 0.955, vUv.y) * smoothstep(1.0, 0.975, vUv.y) * ends;
    float hair = smoothstep(0.45, 0.85, fine) * vUv.y * vUv.y * 0.22;
    vec3 tint = vTint.rgb;
    vec3 color = behind * mix(vec3(1.0), 0.55 + 0.6 * tint, mask * 0.75);
    color += tint * (hair * 1.3 + mask * vUv.y * vUv.y * 0.35) * fade;
    color += mix(tint * 2.4, vec3(3.0), 0.55) * line * (0.55 + 0.8 * fade + head * 1.6) * vTint.a;
    float soft = clamp(gap / 0.35, 0.0, 1.0);
    float a = clamp(mask * 1.6, 0.0, 1.0) * soft * smoothstep(0.0, 0.25, fade);
    gl_FragColor = vec4(color * a, a);
  }
`;

const ORB_VERT = /* glsl */ `
  attribute vec4 iOrb; // kind, phase, 0, 0
  varying vec3 vN;
  varying vec3 vEye;
  varying vec3 vP;
  varying float vViewZ;
  flat varying vec4 vOrb;
  void main() {
    vOrb = iOrb;
    vec4 world = instanceMatrix * vec4(position, 1.0);
    vN = normalize(mat3(instanceMatrix) * normal);
    vP = position;
    vEye = cameraPosition - world.xyz;
    vec4 mv = viewMatrix * world;
    vViewZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const ORB_FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vEye;
  varying vec3 vP;
  varying float vViewZ;
  flat varying vec4 vOrb;
  ${MATTER_DEPTH_GLSL}
  float wrap(vec3 p, vec2 k, vec2 s) {
    vec3 d = normalize(p);
    return texture2D(uNoise, vec2(atan(d.z, d.x) * 0.15915 * k.x, d.y * k.y) + s).r;
  }
  void main() {
    if (sceneGap(vViewZ) < 0.0) discard;
    vec3 eye = normalize(vEye);
    float c = clamp(dot(normalize(vN), eye), 0.0, 1.0);
    float r = sqrt(1.0 - c * c); // 0 centre → 1 limb
    vec2 dir = (viewMatrix * vec4(normalize(vN), 0.0)).xy / max(r, 1e-3);
    vec2 screen = gl_FragCoord.xy * uView.xy;
    float near = clamp(12.0 / vViewZ, 0.3, 1.6);
    float t = uTime;
    if (vOrb.x < 0.5) {
      // Void: heart to 0.6, a burning ring, then light pulled round it.
      float pull = smoothstep(1.0, 0.6, r);
      float ang = pull * pull * 1.4;
      vec2 turned = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * dir;
      vec3 behind = texture2D(uSceneColor, clamp(screen + turned * pull * 0.11 * near, 0.002, 0.998)).rgb;
      float swirl = texture2D(uNoise, vec2(atan(dir.y, dir.x) * 0.3183 + r * 0.9 - t * 0.35, r * 1.3 + t * 0.2)).r;
      float disc = smoothstep(0.98, 0.62, r) * smoothstep(0.54, 0.64, r);
      vec3 color = behind * (1.0 - 0.72 * pull);
      color += vec3(0.62, 0.16, 1.7) * disc * smoothstep(0.42, 0.72, swirl) * 1.1;
      color += vec3(2.3, 1.2, 3.6) * smoothstep(0.045, 0.0, abs(r - 0.615)) * (0.55 + 0.7 * swirl);
      color = mix(color, vec3(0.004, 0.0, 0.010), smoothstep(0.612, 0.585, r));
      float a = smoothstep(1.0, 0.93, r);
      gl_FragColor = vec4(color * a, a);
    } else {
      // Gale: threads of wind wound round a pale core.
      vec2 bend = dir * r * r * 0.05 * near;
      vec3 behind = texture2D(uSceneColor, clamp(screen + bend, 0.002, 0.998)).rgb;
      float a1 = wrap(vP.xyz, vec2(1.0, 1.4), vec2(-t * 1.9 + vP.y * 1.2, 0.2));
      float a2 = wrap(vP.zxy, vec2(1.0, 1.7), vec2(t * 2.3 + vP.x * 1.4, 0.6));
      float thread = smoothstep(0.52, 0.72, a1) + smoothstep(0.55, 0.74, a2) * 0.8;
      vec3 color = behind * vec3(0.62, 0.84, 0.98);
      color += vec3(0.30, 0.68, 1.15) * thread * (0.45 + 0.55 * r);
      color += vec3(0.85, 1.25, 1.6) * pow(c, 5.0) * (0.7 + 0.5 * a1);
      color += vec3(0.5, 0.95, 1.5) * smoothstep(0.86, 0.97, r) * 0.7;
      float a = smoothstep(1.0, 0.95, r);
      gl_FragColor = vec4(color * a, a);
    }
  }
`;

const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

const PREMULTIPLIED = {
  transparent: true,
  premultipliedAlpha: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  depthWrite: false,
  side: THREE.DoubleSide,
} as const;

export class Edges {
  readonly group = new THREE.Group();
  private readonly blades: Blade[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly state: THREE.InstancedBufferAttribute;
  private readonly orbMesh: THREE.InstancedMesh;
  private readonly orbInfo: THREE.InstancedBufferAttribute;
  private orbs = 0;
  /** Air blades ever cut (harness). */
  spawned = 0;
  private cursor = 0;
  private live = 0;

  constructor() {
    const g = crescent();
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(BLADES * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(BLADES * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iTint', this.tint);
    g.setAttribute('iState', this.state);
    const uniforms = { ...matterUniforms, uNoise: { value: vfxNoise() } };
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ name: 'matter-blade', uniforms, vertexShader: BLADE_VERT, fragmentShader: BLADE_FRAG, ...PREMULTIPLIED }), BLADES);
    const s = new THREE.SphereGeometry(1, 40, 24);
    this.orbInfo = new THREE.InstancedBufferAttribute(new Float32Array(ORBS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    s.setAttribute('iOrb', this.orbInfo);
    this.orbMesh = new THREE.InstancedMesh(s, new THREE.ShaderMaterial({ name: 'matter-orb', uniforms, vertexShader: ORB_VERT, fragmentShader: ORB_FRAG, ...PREMULTIPLIED, side: THREE.FrontSide }), ORBS);
    for (const [mesh, order] of [[this.orbMesh, 11], [this.mesh, 12]] as const) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.renderOrder = order;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
    for (let i = 0; i < BLADES; i++) {
      this.blades.push({ active: false, t: 0, delay: 0, life: 1, sweep: 0, s0: 1, s1: 1, speed: 0, dx: 0, dz: 1, p: new THREE.Vector3(), q: new THREE.Quaternion(), color: new THREE.Color(), edge: 1 });
    }
  }

  blade(o: BladeSpawn): void {
    let b = this.blades[this.cursor];
    for (let i = 0; i < BLADES && b.active; i++) {
      this.cursor = (this.cursor + 1) % BLADES;
      b = this.blades[this.cursor];
    }
    this.cursor = (this.cursor + 1) % BLADES;
    this.spawned++;
    b.active = true;
    b.t = 0;
    b.delay = o.delay ?? 0;
    b.life = o.life;
    b.sweep = o.sweep ?? 0;
    b.s0 = o.size;
    b.s1 = o.grow ?? o.size;
    b.speed = o.speed ?? 0;
    b.dx = Math.sin(o.yaw);
    b.dz = Math.cos(o.yaw);
    b.p.set(o.x, o.y, o.z);
    b.q.setFromEuler(_e.set(o.pitch ?? 0, o.yaw, o.roll ?? 0, 'YXZ'));
    b.color.setHex(o.color);
    b.edge = o.edge ?? 1;
  }

  /** Draw an orb this frame; call every frame while it exists. `r` is the visible core. */
  orb(kind: 'void' | 'gale', x: number, y: number, z: number, r: number): void {
    if (this.orbs >= ORBS) return;
    const size = kind === 'void' ? r / 0.6 : r;
    this.orbMesh.setMatrixAt(this.orbs, _m.compose(_p.set(x, y, z), _q.identity(), _s.setScalar(size)));
    this.orbInfo.setXYZW(this.orbs, kind === 'void' ? 0 : 1, 0, 0, 0);
    this.orbs++;
  }

  get active(): number {
    return this.live;
  }

  update(dt: number): void {
    let n = 0;
    for (const b of this.blades) {
      if (!b.active) continue;
      if (b.delay > 0) {
        b.delay -= dt;
        if (b.delay > 0) continue;
      }
      b.t += dt;
      const u = b.t / b.life;
      if (u >= 1) {
        b.active = false;
        continue;
      }
      b.p.x += b.dx * b.speed * dt;
      b.p.z += b.dz * b.speed * dt;
      const e = 1 - (1 - u) * (1 - u);
      this.mesh.setMatrixAt(n, _m.compose(b.p, b.q, _s.setScalar(b.s0 + (b.s1 - b.s0) * e)));
      this.tint.setXYZW(n, b.color.r, b.color.g, b.color.b, b.edge);
      const open = b.sweep > 0 ? Math.min(1, u / b.sweep) : 1;
      this.state.setXYZW(n, 1 - (1 - open) * (1 - open), Math.max(0, (u - 0.35) / 0.65), (b.life * 37.1) % 1, 0);
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) this.mesh.instanceMatrix.needsUpdate = this.tint.needsUpdate = this.state.needsUpdate = true;
    this.orbMesh.count = this.orbs;
    this.orbMesh.visible = this.orbs > 0;
    if (this.orbs > 0) this.orbMesh.instanceMatrix.needsUpdate = this.orbInfo.needsUpdate = true;
    this.live = n + this.orbs;
    this.orbs = 0;
  }

  clear(): void {
    for (const b of this.blades) b.active = false;
    this.orbs = 0;
  }

  dispose(): void {
    for (const mesh of [this.mesh, this.orbMesh]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
