import { touch } from '../touch';
import * as THREE from 'three';
import { PAL, SUN_DIR } from '../../../world/palette';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';
import { vfxNoise } from '../kit/noise';

/**
 * Ice as solid crystal (#78): irregular six-sided spikes that snap out of the
 * ground, bend the scene behind them, glint in the sun and can shatter into
 * tumbling shards. One instanced draw for every spike and shard on screen.
 */
export interface CrystalSpawn {
  x: number;
  y: number;
  z: number;
  /** Direction it grows (unit). */
  dx: number;
  dy: number;
  dz: number;
  length: number;
  width: number;
  /** Seconds before it erupts. */
  delay?: number;
  /** Seconds it stands before it sinks or melts; Infinity stays until `shatter`. */
  stand?: number;
  group?: number;
}

interface Crystal {
  active: boolean;
  shard: boolean;
  group: number;
  t: number;
  delay: number;
  stand: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  length: number;
  width: number;
  seed: number;
  q: THREE.Quaternion;
  spin: THREE.Vector3;
  floor: number;
  rested: number;
  held: boolean;
}

/** #101 a spear of ice its owner moves (root at x, y, z) until it lets go of it. */
export interface HeldCrystal {
  readonly active: boolean;
  x: number;
  y: number;
  z: number;
}

const CAPACITY = 420;
const GROW = 0.11;
const MELT = 0.9;
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** A unit spike along +Y: uneven hexagon, shoulder at 0.62, off-centre tip. `edge` marks real edges. */
function spikeGeometry(): THREE.BufferGeometry {
  const angles = [0.1, 1.02, 2.2, 3.1, 4.35, 5.3];
  const radii = [0.5, 0.42, 0.5, 0.44, 0.52, 0.4];
  const rings = [
    { y: -0.12, k: 0.92 },
    { y: 0.28, k: 1 },
    { y: 0.66, k: 0.74 },
  ];
  const at = (r: number, i: number): THREE.Vector3 => {
    const a = angles[i % 6];
    const ring = rings[r];
    return new THREE.Vector3(Math.cos(a) * radii[i % 6] * ring.k, ring.y + (r === 2 ? Math.sin(a * 2 + 0.6) * 0.07 : 0), Math.sin(a) * radii[i % 6] * ring.k);
  };
  const tip = new THREE.Vector3(0.09, 1, -0.05);
  const pos: number[] = [];
  const bary: number[] = [];
  // Barycentric with diagonals pushed out, so only true edges light up.
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, skip: number): void => {
    const rows = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    [a, b, c].forEach((v, i) => {
      pos.push(v.x, v.y, v.z);
      bary.push(...rows[i].map((w, k) => (k === skip ? 1 : w)));
    });
  };
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 6; i++) {
      const a = at(r, i);
      const b = at(r, i + 1);
      const c = at(r + 1, i);
      const d = at(r + 1, i + 1);
      tri(a, c, b, 0); // edge c–b is the diagonal (opposite a)
      tri(b, c, d, 2); // edge b–c is the diagonal (opposite d)
    }
  }
  for (let i = 0; i < 6; i++) tri(at(2, i), tip, at(2, i + 1), -1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bary', new THREE.Float32BufferAttribute(bary, 3));
  g.computeVertexNormals();
  return g;
}

const VERT = /* glsl */ `
  attribute vec3 bary;
  attribute vec4 iInfo; // seed, frost (0..1), melt (0..1), shard
  varying vec3 vBary;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vN;
  varying float vViewZ;
  flat varying vec4 vInfo;
  #include <fog_pars_vertex>
  void main() {
    vBary = bary;
    vInfo = iInfo;
    vLocal = position;
    vec4 world = instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    mat3 basis = mat3(instanceMatrix);
    vN = normalize(basis * (normal / vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]))));
    vec4 mvPosition = viewMatrix * world;
    vViewZ = -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeep;
  uniform vec3 uPale;
  uniform float uTime;
  varying vec3 vBary;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vN;
  varying float vViewZ;
  flat varying vec4 vInfo;
  ${MATTER_DEPTH_GLSL}
  #include <fog_pars_fragment>
  vec3 sky(vec3 d) {
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 c = mix(vec3(0.34, 0.33, 0.24), vec3(1.15, 0.86, 0.58), smoothstep(0.3, 0.52, h));
    return mix(c, vec3(0.2, 0.42, 0.78), smoothstep(0.52, 0.85, h));
  }
  void main() {
    if (sceneGap(vViewZ) < 0.0) discard;
    vec3 n = normalize(vN);
    vec3 eye = normalize(cameraPosition - vWorld);
    if (dot(n, eye) < 0.0) n = -n;
    float facing = clamp(dot(n, eye), 0.0, 1.0);

    // Veins and trapped bubbles, sampled deeper than the surface for parallax.
    vec3 inside = vLocal * vec3(1.0, 1.6, 1.0) - eye * 0.18 + vInfo.x;
    float veil = texture2D(uNoise, inside.xy * 0.55 + inside.z * 0.31).r;
    float cells = texture2D(uNoise, inside.zy * 0.8 - inside.x * 0.4).g;
    float crack = smoothstep(0.1, 0.0, abs(veil - 0.5) - 0.012) * smoothstep(0.35, 0.8, cells);

    // The scene behind, bent by the facet and split a little at the edges.
    vec2 screen = gl_FragCoord.xy * uView.xy;
    vec3 vn = normalize((viewMatrix * vec4(n, 0.0)).xyz);
    vec2 bend = vn.xy * (0.055 + 0.03 * veil) * clamp(9.0 / vViewZ, 0.25, 1.6);
    vec3 behind = vec3(
      texture2D(uSceneColor, clamp(screen - bend * 0.92, 0.002, 0.998)).r,
      texture2D(uSceneColor, clamp(screen - bend, 0.002, 0.998)).g,
      texture2D(uSceneColor, clamp(screen - bend * 1.1, 0.002, 0.998)).b);

    // Thicker toward the root and where we look along a face: more blue.
    float thick = clamp((1.15 - vLocal.y) * 0.62 + (1.0 - facing) * 0.45 + (veil - 0.5) * 0.5, 0.05, 1.3);
    vec3 body = behind * mix(vec3(0.7, 0.92, 1.0), uDeep * 1.5, clamp(thick, 0.0, 1.0));
    // Light scattered inside: the sun through the crystal, strongest near the tip.
    float through = pow(clamp(dot(-eye, uSunDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    float lambert = clamp(dot(n, uSunDir), 0.0, 1.0);
    vec3 scatter = mix(uDeep, uPale, clamp(vLocal.y * 0.62 - 0.12 + lambert * 0.3 + through * 0.35, 0.0, 1.0));
    vec3 color = mix(body, scatter * (0.3 + lambert * 0.7 + through * 0.5), 0.36 + 0.26 * thick);
    color += uPale * crack * (0.25 + lambert) * 0.55;

    float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
    vec3 r = reflect(-eye, n);
    color = mix(color, sky(r), clamp(fresnel * 0.9 + 0.06, 0.0, 1.0));
    float glint = pow(clamp(dot(r, uSunDir), 0.0, 1.0), 220.0);
    color += uSunColor * (glint * 5.0 + pow(clamp(dot(r, uSunDir), 0.0, 1.0), 18.0) * 0.22);

    // Ground-off edges catch the light.
    vec3 d = fwidth(vBary);
    vec3 e = smoothstep(d * 0.2, d * 1.15, vBary);
    float line = 1.0 - min(min(e.x, e.y), e.z);
    color += uPale * line * (0.1 + lambert * 0.42);

    // Rime where it broke out of the ground, and all over while it forms.
    float rime = clamp(smoothstep(0.3, -0.08, vLocal.y + (veil - 0.5) * 0.5) + vInfo.y, 0.0, 1.0) * (1.0 - vInfo.w);
    vec3 snow = vec3(0.86, 0.93, 1.0) * (0.42 + lambert * 0.95);
    color = mix(color, snow, rime * (0.5 + 0.5 * cells));

    // Melting eats it away from the thin parts.
    if (vInfo.z > 0.0 && veil * 0.6 + (1.0 - vLocal.y) * 0.5 < vInfo.z * 1.15) discard;
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

export class Crystals {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly info: THREE.InstancedBufferAttribute;
  private readonly list: Crystal[] = [];
  /** Ice ever grown or thrown (harness). */
  spawned = 0;
  private cursor = 0;
  private count = 0;
  /** World height under a falling shard. */
  groundAt: (x: number, z: number) => number = () => 0;

  constructor() {
    const geometry = spikeGeometry();
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iInfo', this.info);
    this.material = new THREE.ShaderMaterial({
      name: 'matter-ice',
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...matterUniforms,
        uNoise: { value: vfxNoise() },
        uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(1.7) },
        uDeep: { value: new THREE.Color(0x1763c4) },
        uPale: { value: new THREE.Color(0xa9dcff) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'matter-ice';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    for (let i = 0; i < CAPACITY; i++) {
      this.list.push({ active: false, shard: false, group: 0, t: 0, delay: 0, stand: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, length: 1, width: 1, seed: 0, q: new THREE.Quaternion(), spin: new THREE.Vector3(), floor: 0, rested: 0, held: false });
    }
  }

  private take(): Crystal {
    for (let i = 0; i < CAPACITY; i++) {
      this.cursor = (this.cursor + 1) % CAPACITY;
      if (!this.list[this.cursor].active) break;
    }
    // All in use: the next one gives way, unless someone is moving it.
    while (this.list[this.cursor].active && this.list[this.cursor].held) this.cursor = (this.cursor + 1) % CAPACITY;
    const c = this.list[this.cursor];
    c.held = false;
    this.spawned++;
    c.active = true;
    c.t = 0;
    c.rested = 0;
    c.seed = Math.random() * 7;
    return c;
  }

  spawn(o: CrystalSpawn): void {
    const c = this.take();
    c.shard = false;
    c.group = o.group ?? 0;
    c.delay = o.delay ?? 0;
    c.stand = o.stand ?? 2.4;
    c.x = o.x;
    c.y = o.y;
    c.z = o.z;
    c.length = o.length;
    c.width = o.width;
    touch(o.x, o.y, o.z, 0.5 + o.length * 0.4);
    c.q.setFromUnitVectors(_up, _v.set(o.dx, o.dy, o.dz).normalize());
    _q.setFromAxisAngle(_up, Math.random() * Math.PI * 2);
    c.q.multiply(_q);
  }

  /** #101: ice held in the air. `point` turns it; `letGo` leaves it standing where it is. */
  hold(x: number, y: number, z: number, length: number, width: number): HeldCrystal {
    this.spawn({ x, y, z, dx: 0, dy: 1, dz: 0, length, width, stand: Infinity });
    const c = this.list[this.cursor];
    c.held = true;
    return c;
  }

  point(held: HeldCrystal, dx: number, dy: number, dz: number): void {
    (held as Crystal).q.setFromUnitVectors(_up, _v.set(dx, dy, dz).normalize());
  }

  letGo(held: HeldCrystal, stand: number): void {
    const c = held as Crystal;
    if (!c.active || !c.held) return;
    c.held = false;
    c.stand = c.t + stand;
  }

  /** Blocks of raised ice (`CoverBodies`), drawn with the same ice where that mesh has them. */
  private blocks: THREE.InstancedMesh | null = null;
  private blockSource: THREE.InstancedMesh | null = null;

  adopt(source: THREE.InstancedMesh): THREE.InstancedMesh {
    const n = source.instanceMatrix.count;
    const info = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) info[i * 4] = (i * 1.37) % 7;
    source.geometry.setAttribute('iInfo', new THREE.InstancedBufferAttribute(info, 4));
    const mesh = new THREE.InstancedMesh(source.geometry, this.material, n);
    mesh.instanceMatrix = source.instanceMatrix;
    mesh.name = 'matter-glacier';
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 1;
    this.blocks = mesh;
    this.blockSource = source;
    return mesh;
  }

  /** Loose shards thrown from a point. */
  shards(x: number, y: number, z: number, n: number, speed: number, size: number, dirX = 0, dirZ = 0): void {
    for (let i = 0; i < n; i++) {
      const c = this.take();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      c.shard = true;
      c.group = 0;
      c.delay = 0;
      c.stand = 1.6 + Math.random() * 1.6;
      c.x = x + Math.cos(a) * size;
      c.y = y + Math.random() * size * 2;
      c.z = z + Math.sin(a) * size;
      c.vx = Math.cos(a) * s * 0.7 + dirX * speed;
      c.vz = Math.sin(a) * s * 0.7 + dirZ * speed;
      c.vy = s * (0.5 + Math.random() * 0.9);
      const k = size * (0.25 + Math.random() * Math.random() * 1.1);
      c.length = k * (1.1 + Math.random() * 1.2);
      c.width = k * (0.7 + Math.random() * 0.5);
      c.q.setFromEuler(_e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      c.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
      c.floor = this.groundAt(c.x + c.vx * 0.5, c.z + c.vz * 0.5);
    }
  }

  /** Break the standing spikes of a group (or within a radius) into shards. Returns how many broke. */
  shatter(x: number, z: number, radius: number, group = -1, speed = 6): number {
    let broke = 0;
    for (const c of this.list) {
      if (!c.active || c.shard || c.held || c.delay > 0) continue;
      if (group >= 0 ? c.group !== group : Math.hypot(c.x - x, c.z - z) > radius) continue;
      c.active = false;
      broke++;
      _v.set(0, 1, 0).applyQuaternion(c.q);
      const pieces = Math.min(7, 2 + Math.round(c.length * 1.6));
      for (let i = 0; i < pieces; i++) {
        const u = ((i + 0.5) / pieces) * c.length * 0.8;
        this.shards(c.x + _v.x * u, c.y + _v.y * u, c.z + _v.z * u, 1, speed, Math.max(0.1, c.width * 0.75));
      }
    }
    return broke;
  }

  get active(): number {
    return this.count + (this.blocks?.count ?? 0);
  }

  update(dt: number): void {
    if (this.blocks && this.blockSource) this.blocks.count = this.blockSource.count;
    let n = 0;
    for (const c of this.list) {
      if (!c.active) continue;
      if (c.delay > 0) {
        c.delay -= dt;
        if (c.delay > 0) continue;
      }
      c.t += dt;
      let grow = 1;
      let frost = 0;
      let melt = 0;
      if (c.shard) {
        if (c.rested === 0) {
          c.vy -= 19 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          _q.setFromEuler(_e.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt));
          c.q.premultiply(_q);
          const rest = c.floor + c.width * 0.22;
          if (c.y < rest && c.vy < 0) {
            c.y = rest;
            if (c.vy < -3.2) {
              c.vy *= -0.32;
              c.vx *= 0.55;
              c.vz *= 0.55;
              c.spin.multiplyScalar(0.5);
            } else c.rested = 1;
          }
        }
        melt = Math.max(0, (c.t - c.stand) / MELT);
      } else {
        // Snaps out past its length, then settles.
        const u = Math.min(1, c.t / GROW);
        grow = u < 1 ? 1.12 * (1 - (1 - u) * (1 - u)) : 1 + 0.12 * Math.exp(-(c.t - GROW) * 22) * Math.cos((c.t - GROW) * 46);
        frost = Math.max(0, 1 - c.t / 0.35);
        melt = Math.max(0, (c.t - c.stand) / MELT);
      }
      if (melt >= 1) {
        c.active = false;
        continue;
      }
      _s.set(c.width * (0.7 + 0.3 * grow), Math.max(0.01, c.length * grow), c.width * (0.7 + 0.3 * grow));
      _p.set(c.x, c.y, c.z);
      this.mesh.setMatrixAt(n, _m.compose(_p, c.q, _s));
      this.info.setXYZW(n, c.seed, frost, melt, c.shard ? 1 : 0);
      n++;
    }
    this.count = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.info.clearUpdateRanges();
      this.info.addUpdateRange(0, n * 4);
      this.info.needsUpdate = true;
    }
  }

  clear(): void {
    for (const c of this.list) c.active = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
