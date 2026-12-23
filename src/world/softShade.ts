import * as THREE from 'three';
import { groundPaint } from './anime/ground';

/**
 * Soft scenery (#128). The world is built from few, large triangles; shaded
 * flat, each one shows. This gives any triangle soup:
 *
 * - `normal`: facets that meet at less than the crease angle melt into one
 *   rounded surface (their paint too), real corners stay corners;
 * - `aSoft`: the normal rounded over everything, corners included;
 * - `aEdge`: how far a pixel is from each side of its triangle that is a real
 *   corner, and (w) how high it stands over the ground.
 *
 * `withSoftEdges` turns the last two into worn, rounded corners and a foot
 * that takes the colour of the ground. No triangle is added, and a fresh cut
 * keeps its sharp rim (`caps`).
 */

/** `aEdge` is stored in 16 bits over this many metres; `w` starts this far under the ground. */
const SPAN = 80;
const UNDER = 16;
const FAR = 65535;

export interface SoftOptions {
  /** Facets meeting at less than this angle (degrees) become one surface. */
  crease?: number;
  /** rgb per vertex, averaged over each smooth surface in place. */
  colors?: Float32Array;
  /** Kit paint (4 bytes per vertex): the first byte is averaged in place. */
  paint?: Uint8Array;
  /** Vertex ranges (start, count) of fresh cuts: never melted, never worn. */
  caps?: Int32Array;
}

export interface SoftShade {
  normals: Float32Array;
  soft: Int8Array;
  edge: Uint16Array;
}

/** Facets of rock and bark; carpentry wants its shallow roof ridges kept. */
export const CREASE = { rock: 64, built: 40 } as const;

export function softShade(P: Float32Array, parts: Int32Array | null, options: SoftOptions = {}): SoftShade {
  const count = P.length / 3;
  const tris = count / 3;
  const limit = Math.cos(((options.crease ?? CREASE.rock) * Math.PI) / 180);
  const normals = new Float32Array(count * 3);
  const soft = new Int8Array(count * 4);
  const edge = new Uint16Array(count * 4).fill(FAR);

  // Face normals, and each corner's angle (the weight that ignores how a quad was split).
  const F = new Float32Array(tris * 3);
  const W = new Float32Array(count);
  for (let t = 0; t < tris; t++) {
    const i = t * 9;
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
    const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    F[t * 3] = nx / l;
    F[t * 3 + 1] = ny / l;
    F[t * 3 + 2] = nz / l;
    const a = Math.atan2(l, ux * vx + uy * vy + uz * vz);
    const wx = vx - ux, wy = vy - uy, wz = vz - uz;
    const b = Math.atan2(l, -(ux * wx + uy * wy + uz * wz));
    W[t * 3] = a;
    W[t * 3 + 1] = b;
    W[t * 3 + 2] = Math.max(0, Math.PI - a - b);
  }
  const cut = new Uint8Array(tris);
  const caps = options.caps;
  if (caps) for (let i = 0; i < caps.length; i += 2) cut.fill(1, Math.floor(caps[i] / 3), Math.floor((caps[i] + caps[i + 1]) / 3));

  // Weld corners (1 mm) within a part, and fresh cuts apart from the skin.
  let bits = 4;
  while (1 << bits < count * 2) bits++;
  const mask = (1 << bits) - 1;
  const table = new Int32Array(1 << bits).fill(-1);
  const id = new Int32Array(count);
  const next = new Int32Array(count).fill(-1);
  const group = new Int32Array(count);
  const spans = parts && parts.length > 0 ? parts : Int32Array.from([0, count]);
  for (let s = 0; s < spans.length; s += 2) {
    for (let i = spans[s]; i < spans[s] + spans[s + 1]; i++) {
      const x = Math.round(P[i * 3] * 1000), y = Math.round(P[i * 3 + 1] * 1000), z = Math.round(P[i * 3 + 2] * 1000);
      const g = s * 2 + cut[(i / 3) | 0];
      group[i] = g;
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(g + 1, 2654435761 | 0);
      h = (h ^ (h >>> 15)) & mask;
      let head = table[h];
      while (head >= 0) {
        if (group[head] === g && Math.round(P[head * 3] * 1000) === x && Math.round(P[head * 3 + 1] * 1000) === y && Math.round(P[head * 3 + 2] * 1000) === z) break;
        h = (h + 1) & mask;
        head = table[h];
      }
      if (head < 0) {
        table[h] = i;
        id[i] = i;
      } else {
        id[i] = head;
        next[i] = next[head];
        next[head] = i;
      }
    }
  }

  const { colors, paint } = options;
  const mixed = colors ? new Float32Array(colors.length) : null;
  const shade = paint ? new Uint8Array(count) : null;
  for (let i = 0; i < count; i++) {
    const t = ((i / 3) | 0) * 3;
    const fx = F[t], fy = F[t + 1], fz = F[t + 2];
    let nx = 0, ny = 0, nz = 0, sx = 0, sy = 0, sz = 0, r = 0, g = 0, b = 0, p = 0, w = 0;
    for (let j = id[i]; j >= 0; j = next[j]) {
      const u = ((j / 3) | 0) * 3;
      const k = W[j];
      sx += F[u] * k;
      sy += F[u + 1] * k;
      sz += F[u + 2] * k;
      if (u !== t && F[u] * fx + F[u + 1] * fy + F[u + 2] * fz < limit) continue;
      nx += F[u] * k;
      ny += F[u + 1] * k;
      nz += F[u + 2] * k;
      w += k;
      if (colors) {
        r += colors[j * 3] * k;
        g += colors[j * 3 + 1] * k;
        b += colors[j * 3 + 2] * k;
      }
      if (paint) p += paint[j * 4] * k;
    }
    const l = Math.hypot(nx, ny, nz);
    normals[i * 3] = l > 1e-6 ? nx / l : fx;
    normals[i * 3 + 1] = l > 1e-6 ? ny / l : fy;
    normals[i * 3 + 2] = l > 1e-6 ? nz / l : fz;
    const m = Math.hypot(sx, sy, sz);
    if (m > 1e-6 && cut[(i / 3) | 0] === 0) {
      soft[i * 4] = Math.round((sx / m) * 127);
      soft[i * 4 + 1] = Math.round((sy / m) * 127);
      soft[i * 4 + 2] = Math.round((sz / m) * 127);
    }
    if (mixed && colors) {
      mixed[i * 3] = w > 0 ? r / w : colors[i * 3];
      mixed[i * 3 + 1] = w > 0 ? g / w : colors[i * 3 + 1];
      mixed[i * 3 + 2] = w > 0 ? b / w : colors[i * 3 + 2];
    }
    if (shade && paint) shade[i] = w > 0 ? Math.round(p / w) : paint[i * 4];
  }
  if (mixed && colors) colors.set(mixed);
  if (shade && paint) for (let i = 0; i < count; i++) paint[i * 4] = shade[i];

  // Some parts are wound inside out (drawn two-sided): their corners point the other way.
  const turned = new Int8Array(tris).fill(1);
  for (let s = 0; s < spans.length; s += 2) {
    const from = Math.floor(spans[s] / 3);
    const to = Math.floor((spans[s] + spans[s + 1]) / 3);
    const ox = P[from * 9], oy = P[from * 9 + 1], oz = P[from * 9 + 2];
    let volume = 0;
    for (let t = from; t < to; t++) {
      const i = t * 9;
      const ax = P[i] - ox, ay = P[i + 1] - oy, az = P[i + 2] - oz;
      const bx = P[i + 3] - ox, by = P[i + 4] - oy, bz = P[i + 5] - oz;
      const cx = P[i + 6] - ox, cy = P[i + 7] - oy, cz = P[i + 8] - oz;
      volume += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (volume < 0) turned.fill(-1, from, to);
  }

  // Outward corners: how far each vertex stands from the side opposite it.
  for (let t = 0; t < tris; t++) {
    if (cut[t] === 1 || W[t * 3] === 0) continue;
    const fx = F[t * 3], fy = F[t * 3 + 1], fz = F[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const a = t * 3 + ((k + 1) % 3);
      const b = t * 3 + ((k + 2) % 3);
      let hard = false;
      for (let j = id[a]; j >= 0 && !hard; j = next[j]) {
        const u = (j / 3) | 0;
        if (u === t) continue;
        const o = u * 3;
        const far = id[o] === id[b] ? 0 : id[o + 1] === id[b] ? 1 : id[o + 2] === id[b] ? 2 : -1;
        if (far < 0 || F[o] * fx + F[o + 1] * fy + F[o + 2] * fz >= limit) continue;
        // Its third corner lies behind this face: the corner points outward.
        const third = o + 3 - far - (j - o);
        hard = ((P[third * 3] - P[a * 3]) * fx + (P[third * 3 + 1] - P[a * 3 + 1]) * fy + (P[third * 3 + 2] - P[a * 3 + 2]) * fz) * turned[t] < 0;
      }
      if (!hard) continue;
      const c = t * 3 + k;
      const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const height = Math.hypot(vy * ez - vz * ey, vz * ex - vx * ez, vx * ey - vy * ex) / (Math.hypot(ex, ey, ez) || 1);
      for (let v = 0; v < 3; v++) edge[(t * 3 + v) * 4 + k] = v === k ? Math.min(FAR, Math.round((height / SPAN) * FAR)) : 0;
    }
  }
  return { normals, soft, edge };
}

/**
 * Round a soup's outline: each chosen triangle becomes four whose new corners
 * swell onto the curve its neighbours suggest (`bulge` 0–1). Neighbours agree
 * on every new corner, so the surface stays closed as long as they are chosen
 * together. `carry` gets, per output vertex, two source vertices to average.
 */
export function roundSoup(P: Float32Array, bulge = 0.5, chosen?: (triangle: number) => boolean): { positions: Float32Array; carry: Uint32Array } {
  const { soft } = softShade(P, null, { crease: 180 });
  const pos: number[] = [];
  const carry: number[] = [];
  const at = (v: number): void => {
    pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    carry.push(v, v);
  };
  const middle = (a: number, b: number): void => {
    const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2];
    const ka = (dx * soft[a * 4] + dy * soft[a * 4 + 1] + dz * soft[a * 4 + 2]) / 127;
    const kb = (dx * soft[b * 4] + dy * soft[b * 4 + 1] + dz * soft[b * 4 + 2]) / 127;
    // The mean of the midpoint seen from each end's tangent plane.
    const k = (bulge * 0.25) / 127;
    pos.push(
      (P[a * 3] + P[b * 3]) / 2 + (kb * soft[b * 4] - ka * soft[a * 4]) * k,
      (P[a * 3 + 1] + P[b * 3 + 1]) / 2 + (kb * soft[b * 4 + 1] - ka * soft[a * 4 + 1]) * k,
      (P[a * 3 + 2] + P[b * 3 + 2]) / 2 + (kb * soft[b * 4 + 2] - ka * soft[a * 4 + 2]) * k,
    );
    carry.push(a, b);
  };
  for (let v = 0; v < P.length / 3; v += 3) {
    if (chosen && !chosen(v / 3)) {
      at(v); at(v + 1); at(v + 2);
      continue;
    }
    at(v); middle(v, v + 1); middle(v + 2, v);
    middle(v, v + 1); at(v + 1); middle(v + 1, v + 2);
    middle(v + 2, v); middle(v + 1, v + 2); at(v + 2);
    middle(v, v + 1); middle(v + 1, v + 2); middle(v + 2, v);
  }
  return { positions: new Float32Array(pos), carry: Uint32Array.from(carry) };
}

/** Shade an unindexed geometry; its `color` (or `aPaint`) attribute is melted along with it. */
export function soften(geometry: THREE.BufferGeometry, options: SoftOptions = {}): THREE.BufferGeometry {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const s = softShade(position.array as Float32Array, (geometry.userData.parts as Int32Array | undefined) ?? null, options);
  geometry.setAttribute('normal', new THREE.BufferAttribute(s.normals, 3));
  geometry.setAttribute('aSoft', new THREE.BufferAttribute(s.soft, 4, true));
  geometry.setAttribute('aEdge', new THREE.BufferAttribute(s.edge, 4, true));
  return geometry;
}

const _v = new THREE.Vector3();

/** Tell a standing object how high each of its corners is over the ground, so its foot can take the ground's colour. */
export function seatFoot(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 | null, groundAt: (x: number, z: number) => number): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const edge = geometry.getAttribute('aEdge') as THREE.BufferAttribute | undefined;
  if (!edge) return;
  const E = edge.array as Uint16Array;
  for (let i = 0; i < position.count; i++) {
    _v.fromBufferAttribute(position, i);
    if (matrix) _v.applyMatrix4(matrix);
    const h = _v.y - groundAt(_v.x, _v.z);
    E[i * 4 + 3] = Math.round((Math.min(SPAN, Math.max(0, h + UNDER)) / SPAN) * FAR);
  }
  edge.needsUpdate = true;
}

export interface EdgeOptions {
  /** Metres over which a corner is rounded off. */
  radius: number;
  /** How much paler a worn corner is. */
  wear: number;
  /** Strength of the ground's colour at the foot (0 = none). */
  foot?: number;
  /** Metres it climbs. */
  climb?: number;
}

/** Worn corners and a settled foot for a soft-shaded material. Chains after an existing patch. */
export function withSoftEdges<T extends THREE.MeshStandardMaterial>(material: T, o: EdgeOptions): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const foot = o.foot ?? 0;
  const f = (v: number): string => v.toFixed(4);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const land = groundPaint();
    Object.assign(shader.uniforms, { uLandC: { value: land.turf }, uLandT: { value: land.transform } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSoft;\nattribute vec4 aEdge;\nvarying vec3 vSoft;\nvarying vec4 vEdge;\nvarying vec3 vSoftW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec3 softN = aSoft.xyz;
  #ifdef USE_INSTANCING
    mat3 softM = mat3(instanceMatrix);
    softN = softM * (softN / vec3(dot(softM[0], softM[0]), dot(softM[1], softM[1]), dot(softM[2], softM[2])));
  #endif
  vSoft = dot(aSoft.xyz, aSoft.xyz) > 0.25 ? normalize(normalMatrix * softN) : vec3(0.0);
  vEdge = aEdge * ${f(SPAN)};
  vec4 softW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    softW = instanceMatrix * softW;
  #endif
  vSoftW = (modelMatrix * softW).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoft;\nvarying vec4 vEdge;\nvarying vec3 vSoftW;\nuniform sampler2D uLandC;\nuniform vec4 uLandT;\nfloat softWorn;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // After every patch that paints the surface.
  softWorn = 0.0;
  if (dot(vSoft, vSoft) > 0.05) {
    float softD = min(vEdge.x, min(vEdge.y, vEdge.z));
    softWorn = 1.0 - smoothstep(0.0, clamp(fwidth(softD) * 1.5, ${f(o.radius)}, ${f(o.radius * 2.5)}), softD);
    diffuseColor.rgb *= 1.0 + ${f(o.wear)} * softWorn;${foot > 0 ? `
    // The land climbs the foot, unevenly; where snow lies it lies on top of things too.
    vec4 land = texture2D(uLandC, (vSoftW.xz - uLandT.xy) * uLandT.z);
    float footH = vEdge.w - ${f(UNDER)};
    float footN = 0.5 + 0.25 * sin(vSoftW.x * 1.9 + vSoftW.z * 0.7) + 0.25 * sin(vSoftW.z * 2.7 - vSoftW.x * 1.3);
    float footK = 1.0 - smoothstep(0.02, ${f(o.climb ?? 0.5)} * (0.5 + footN), footH);
    diffuseColor.rgb = mix(diffuseColor.rgb, land.rgb * 0.82, footK * ${f(foot)});
    // Snow light: stone stands cool there.
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) * vec3(0.92, 1.1, 1.55), land.a * 0.7);
    vec3 softUp = normalize(cross(dFdx(vSoftW), dFdy(vSoftW)));
    diffuseColor.rgb = mix(diffuseColor.rgb, land.rgb, smoothstep(0.62, 0.86, abs(softUp.y) + 0.08 * (footN - 0.5)) * land.a * 0.94);` : ''}
  }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  if (softWorn > 0.0) normal = normalize(mix(normal, normalize(vSoft) * faceDirection, softWorn * 0.85));`);
  };
  material.customProgramCacheKey = () => `${key}|soft-${o.radius}-${o.wear}-${foot}-${o.climb ?? 0.5}-land2`;
  material.flatShading = false;
  return material;
}
