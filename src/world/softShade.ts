import * as THREE from 'three';
import { groundPaint } from './anime/ground';
import { FAR, SPAN, UNDER, softShade, type SoftOptions, type SoftShade } from './softSoup';

export { CREASE, softShade, type SoftOptions, type SoftShade } from './softSoup';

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
  return wearShade(geometry, softShade(position.array as Float32Array, (geometry.userData.parts as Int32Array | undefined) ?? null, options));
}

/** Hand a geometry the shading worked out for its corners. */
export function wearShade(geometry: THREE.BufferGeometry, s: SoftShade): THREE.BufferGeometry {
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
