import * as THREE from 'three';
import { BELL } from '../highbell';
import { mulberry32, noise2, smoothstep } from '../noise';
import { AIR_GLSL, WAKE_GLSL, wakeUniforms } from './breeze';

/**
 * What stands out of the grass along the Bell Coast's road (#239): banks of
 * lavender, feathery seed plumes, tall white flowers. Placed once, drawn by
 * cells near the eye; they sway with the grass and part for whoever walks.
 */
type Kind = 'lavender' | 'plume' | 'star';

const CELL = 32;
const SEEN: Record<Kind, number> = { lavender: 210, plume: 120, star: 90 };

export interface VergeHost {
  ground(x: number, z: number): number;
  /** Metres from the edge of the nearest road (negative on it). */
  road(x: number, z: number): number;
  /** 0 on dry land. */
  water(x: number, z: number): number;
  wind: { uTime: { value: number } };
  focus: THREE.IUniform<THREE.Vector4>;
}

class Mesher {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly nor: number[] = [];

  tri(a: number[], b: number[], c: number[], ca: THREE.Color, cc = ca, up = 0.75): void {
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    // Lit like the meadow they stand in: mostly from above.
    n.lerp(new THREE.Vector3(0, 1, 0), up).normalize();
    this.pos.push(...a, ...b, ...c);
    for (const k of [ca, ca, cc]) this.col.push(k.r, k.g, k.b);
    for (let i = 0; i < 3; i++) this.nor.push(n.x, n.y, n.z);
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

function lavender(): THREE.BufferGeometry {
  const m = new Mesher();
  const rnd = mulberry32(31);
  const stem = new THREE.Color(0x5f7f3c);
  const tones = [0x6a3fc4, 0x7f52da, 0x9a72ee, 0x5630a4].map((c) => new THREE.Color(c));
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * Math.PI * 2 + rnd() * 0.6;
    const out = 0.1 + rnd() * 0.24;
    const high = 0.72 + rnd() * 0.42;
    const [bx, bz] = [Math.cos(a) * out * 0.4, Math.sin(a) * out * 0.4];
    const [tx, tz] = [Math.cos(a) * out * 1.6, Math.sin(a) * out * 1.6];
    m.tri([bx - 0.012, 0, bz], [bx + 0.012, 0, bz], [tx, high * 0.6, tz], stem);
    m.tri([bx - 0.05, 0, bz + 0.02], [bx + 0.05, 0, bz - 0.02], [bx * 2.6, 0.34 + rnd() * 0.16, bz * 2.6], stem);
    const rows = 7;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const y = high * (0.42 + 0.58 * t);
      const k = y / high;
      const [cx, cz] = [bx + (tx - bx) * k, bz + (tz - bz) * k];
      const w = 0.078 * (1 - t * 0.72);
      for (let q = 0; q < 3; q++) {
        const b = q * 2.094 + r * 0.9;
        const tone = tones[Math.floor(rnd() * 4)];
        const [px, pz] = [Math.cos(b) * w, Math.sin(b) * w];
        m.tri([cx - pz * 0.7, y, cz + px * 0.7], [cx + pz * 0.7, y, cz - px * 0.7], [cx + px * 1.5, y + 0.1, cz + pz * 1.5], tone, tones[2], 0.5);
      }
    }
  }
  return m.done();
}

function plume(): THREE.BufferGeometry {
  const m = new Mesher();
  const rnd = mulberry32(77);
  const stem = new THREE.Color(0x8c9a4c);
  const pale = new THREE.Color(0xe6d9b4);
  const tip = new THREE.Color(0xfff6da);
  // #240: five to a tuft, all laid over the same way by the wind, broad feathers.
  for (let s = 0; s < 5; s++) {
    const a = 0.4 + (rnd() - 0.5) * 1.5;
    const high = 0.72 + rnd() * 0.62;
    const lean = 0.3 + rnd() * 0.24;
    const at = (t: number): number[] => [Math.cos(a) * lean * t * t * 1.5, high * (t - 0.36 * t * t), Math.sin(a) * lean * t * t * 1.5];
    const [b, e] = [at(0), at(0.62)];
    m.tri([b[0] - 0.011, 0, b[2]], [b[0] + 0.011, 0, b[2]], e, stem);
    // Barbs both sides of the stalk, long in the middle.
    const [sx, sz] = [-Math.sin(a + 0.5), Math.cos(a + 0.5)];
    for (let r = 0; r < 7; r++) {
      const t = 0.54 + (r / 7) * 0.42;
      const w = 0.12 * Math.sin(((r + 1.3) / 8.4) * Math.PI) + 0.014;
      const p = at(t);
      const q = at(Math.min(1.14, t + 0.15));
      for (const g of [-1, 1]) m.tri(p, at(t + 0.1), [q[0] + sx * g * w, q[1] - 0.012, q[2] + sz * g * w], pale, tip, 0.6);
    }
  }
  return m.done();
}

function starFlower(): THREE.BufferGeometry {
  const m = new Mesher();
  const rnd = mulberry32(5);
  const stem = new THREE.Color(0x5f8a3c);
  const white = new THREE.Color(0xffffff);
  const heart = new THREE.Color(0xf2c84a);
  const shade = new THREE.Color(0xdfe6f4);
  for (let s = 0; s < 4; s++) {
    const a = s * 1.7 + rnd();
    const high = 0.46 + rnd() * 0.24;
    const [x, z] = [Math.cos(a) * (0.1 + rnd() * 0.18), Math.sin(a) * (0.1 + rnd() * 0.18)];
    m.tri([x * 0.3 - 0.009, 0, z * 0.3], [x * 0.3 + 0.009, 0, z * 0.3], [x, high, z], stem);
    const r = 0.066 + rnd() * 0.024;
    // The face looks up and outward.
    const n = new THREE.Vector3(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize();
    const u = new THREE.Vector3(0, 0, 1).cross(n).normalize();
    const v = new THREE.Vector3().crossVectors(n, u);
    const at = (ang: number, d: number, lift: number): number[] => [x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * d + n.x * lift, high + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * d + n.y * lift, z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * d + n.z * lift];
    for (let p = 0; p < 5; p++) {
      const c = (p / 5) * Math.PI * 2;
      m.tri(at(c - 0.5, r * 0.62, 0.012), at(c + 0.5, r * 0.62, 0.012), at(c, r * 1.35, 0.03), white, shade, 0.85);
      m.tri(at(c - 0.5, r * 0.62, 0.012), at(c, 0, 0), at(c + 0.5, r * 0.62, 0.012), white, white, 0.85);
      m.tri(at(c, r * 0.24, 0.024), at(c + 1.26, r * 0.24, 0.024), at(0, 0, 0.034), heart, heart, 0.85);
    }
  }
  return m.done();
}

export class Verge {
  readonly group = new THREE.Group();
  private readonly cells: Array<{ mesh: THREE.InstancedMesh; x: number; z: number; far: number }> = [];

  constructor(host: VergeHost) {
    this.group.name = 'bell-verge';
    const materials: Record<Kind, THREE.Material> = { lavender: this.material(host, SEEN.lavender), plume: this.material(host, SEEN.plume), star: this.material(host, SEEN.star) };
    const shapes: Record<Kind, THREE.BufferGeometry> = { lavender: lavender(), plume: plume(), star: starFlower() };
    const rnd = mulberry32(2390);
    const by = new Map<string, Array<[number, number, number, number, number]>>();
    const put = (kind: Kind, x: number, z: number, scale: number): void => {
      if (host.water(x, z) > 0.01) return;
      const key = `${kind}:${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
      const list = by.get(key);
      const one: [number, number, number, number, number] = [x, host.ground(x, z) - 0.03, z, rnd() * 6.28, scale];
      if (list) list.push(one);
      else by.set(key, [one]);
    };
    const { hill } = BELL;
    for (let k = 0; k < 90000; k++) {
      const x = -540 + rnd() * 430;
      const z = 400 + rnd() * 370;
      const roll = rnd();
      const drift = noise2(x * 0.035 + 11, z * 0.035 - 4);
      const road = host.road(x, z);
      if (road < 0.7) continue;
      const top = Math.hypot(x - hill.x, z - hill.z);
      if (roll < 0.36) {
        // Banks beside the road, thick in their middle.
        if (road < 16 && drift > 0.56 && rnd() < 0.55 * smoothstep(0.58, 0.68, drift) * smoothstep(0.42, 0.6, noise2(x * 0.19, z * 0.19 + 8)) * (1 - smoothstep(9, 16, road))) put('lavender', x, z, 0.85 + rnd() * 0.6);
      } else if (roll < 0.74) {
        const thick = smoothstep(0.5, 0.75, noise2(x * 0.06 - 7, z * 0.06 + 3)) * (road < 9 ? 0.8 : 0.3) + (top < 26 ? 0.45 : 0);
        if (rnd() < thick) put('plume', x, z, 0.5 + rnd() * 0.32);
      } else if (rnd() < smoothstep(0.52, 0.8, noise2(x * 0.08 + 21, z * 0.08)) * (road < 8 ? 0.7 : 0.22) + (top < 24 ? 0.55 : 0)) put('star', x, z, 0.8 + rnd() * 0.5);
    }
    // The hilltop, where the journey's best view is.
    for (let k = 0; k < 900; k++) {
      const a = rnd() * 6.28;
      const r = 3 + 21 * Math.sqrt(rnd());
      put(rnd() < 0.55 ? 'star' : 'plume', hill.x + Math.cos(a) * r, hill.z + Math.sin(a) * r, 0.65 + rnd() * 0.4);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [key, list] of by) {
      const kind = key.split(':')[0] as Kind;
      const mesh = new THREE.InstancedMesh(shapes[kind], materials[kind], list.length);
      list.forEach(([x, y, z, yaw, s], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(s, s, s))));
      mesh.computeBoundingSphere();
      mesh.name = `verge-${kind}`;
      mesh.receiveShadow = true;
      mesh.visible = false;
      const c = mesh.boundingSphere!.center;
      this.cells.push({ mesh, x: c.x, z: c.z, far: SEEN[kind] + CELL * 0.7 });
      this.group.add(mesh);
    }
  }

  update(eye: THREE.Vector3): void {
    for (const c of this.cells) {
      const dx = c.x - eye.x;
      const dz = c.z - eye.z;
      c.mesh.visible = dx * dx + dz * dz < c.far * c.far;
    }
  }

  private material(host: VergeHost, far: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    m.name = 'verge';
    m.defines = { ...m.defines, ANIME_THROUGH: '0.5', ANIME_EDGE: 'vec2(-0.1, 0.35)' };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, wakeUniforms, { uVergeTime: host.wind.uTime, uVergeEye: host.focus, uFar: { value: far } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
uniform float uVergeTime;
uniform vec4 uVergeEye;
uniform float uFar;
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y) * 2.0 - 1.0;
}
${AIR_GLSL}
${WAKE_GLSL}`)
        .replace('#include <project_vertex>', `
  #ifdef USE_INSTANCING
  {
    vec2 root = instanceMatrix[3].xz;
    float h = max(position.y, 0.0);
    vec2 away = root - cameraPosition.xz;
    // They shrink into the grass at the end of their reach instead of popping.
    float gone = smoothstep(uFar * 0.72, uFar, length(away));
    // #240: nor do they stand before the lens.
    gone = max(gone, 1.0 - smoothstep(1.3, 3.4, length(vec3(root.x, instanceMatrix[3].y + 0.6, root.y) - cameraPosition)));
    vec3 air = airAt(root, uVergeTime);
    float own = gHash(root) * 6.28;
    vec2 lean = air.xy * 0.42 + 0.05 * vec2(sin(uVergeTime * 1.9 + own), cos(uVergeTime * 1.5 + own)) * (0.4 + air.z);
    lean += wakeAt(root, uVergeEye.xz) * 0.55;
    transformed *= 1.0 - gone;
    mat3 turn = mat3(instanceMatrix);
    vec3 world = vec3(lean.x, -0.22 * dot(lean, lean), lean.y) * h * h * (1.0 - gone);
    transformed += transpose(turn) * world / dot(turn[0], turn[0]);
  }
  #endif
  #include <project_vertex>`);
    };
    m.customProgramCacheKey = () => 'aurelith-verge-2';
    return m;
  }
}
