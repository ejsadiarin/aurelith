import * as THREE from 'three';
import { SUN_DIR } from './palette';
import { mulberry32 } from './noise';

/**
 * Real foliage (#78): sprays of leaves grown over the solid canopies. The
 * faceted blobs stay underneath as the shaded inside, the shadow caster and
 * what the slicer cuts; the leaves give the crown its outline and light it as
 * one soft mass (normals point out of the crown, not out of each leaf).
 *
 * A leaf spray is a quad whose four vertices share one point; the vertex
 * shader opens it toward the camera. `aLeaf` = corner x, y, size (m), seed.
 * Solid vertices carry size 0, so one geometry can hold both (scatter).
 */
export const foliageUniforms = { uLeafTime: { value: 0 }, uLeafWind: { value: 1 }, uLeafTex: { value: null as THREE.Texture | null } };

/** R: coverage of a spray of pointed leaves · G: tone per leaf. */
function sprayTexture(): THREE.Texture {
  const n = 256;
  const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, n, n);
  const rnd = mulberry32(77);
  for (let i = 0; i < 64; i++) {
    const ring = i < 26 ? 0.68 : i < 48 ? 0.44 : 0.18;
    const a = rnd() * Math.PI * 2;
    const d = n * 0.5 * ring * (0.75 + rnd() * 0.45);
    const len = n * (0.095 + rnd() * 0.05);
    const tone = Math.round(90 + (i / 64) * 110 + rnd() * 55);
    c.save();
    c.translate(n / 2 + Math.cos(a) * d, n / 2 + Math.sin(a) * d);
    c.rotate(a + (rnd() - 0.5) * 1.7);
    for (const [k, t] of [[1, tone], [0.5, Math.max(40, tone - 45)]]) {
      c.fillStyle = `rgb(255,${t},0)`;
      c.beginPath();
      c.moveTo(-len * 0.5, 0);
      c.quadraticCurveTo(0, -len * 0.34 * k, len * 0.55, 0);
      c.quadraticCurveTo(0, k === 1 ? len * 0.34 : 0, -len * 0.5, 0);
      c.fill();
    }
    c.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Open the sprays in a material's shader. Chains after an existing patch. */
export function withLeaves<T extends THREE.MeshStandardMaterial>(material: T): T {
  if (typeof document !== 'undefined') foliageUniforms.uLeafTex.value ??= sprayTexture();
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const sun = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();
  const f = (v: number): string => v.toFixed(4);
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, foliageUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLeaf;
attribute vec3 aLeafN;
uniform float uLeafTime;
uniform float uLeafWind;
varying vec3 vLeaf;
varying vec3 vLeafN;
varying float vLeafSeed;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  vLeaf = vec3(aLeaf.xy, aLeaf.z > 0.0 ? 1.0 : 0.0);
  vLeafN = vec3(0.0, 1.0, 0.0);
  vLeafSeed = aLeaf.w;
  if (aLeaf.z > 0.0) {
    mat3 leafM = mat3(modelMatrix);
    #ifdef USE_INSTANCING
      leafM = leafM * mat3(instanceMatrix);
    #endif
    vLeafN = normalize(leafM * aLeafN);
    vec2 leafP = (modelMatrix * vec4(transformed, 1.0)).xz;
    #ifdef USE_INSTANCING
      leafP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
    #endif
    float gust = sin(uLeafTime * 1.1 + leafP.x * 0.21 + leafP.y * 0.17) * 0.6 + sin(uLeafTime * 2.7 + aLeaf.w * 9.0) * 0.4;
    float turn = aLeaf.w * 6.2832 + gust * 0.13 * uLeafWind;
    vec2 open = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * aLeaf.xy;
    open.x += gust * 0.09 * uLeafWind;
    float leafS = aLeaf.z * length(leafM[0]);
    // Stand clear of the solid canopy on the side we see.
    vec3 leafView = (viewMatrix * vec4(vLeafN, 0.0)).xyz;
    mvPosition.xyz += normalize(-mvPosition.xyz) * leafS * 1.05 * smoothstep(-0.35, 0.25, leafView.z);
    mvPosition.xy += open * leafS;
    gl_Position = projectionMatrix * mvPosition;
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;\nvarying vec3 vLeafN;\nvarying float vLeafSeed;\nuniform sampler2D uLeafTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 leafN = normalize(vLeafN);
  float leafK = vLeaf.z;
  if (leafK > 0.5) {
    vec2 leafT = texture2D(uLeafTex, vLeaf.xy * 0.5 + 0.5).rg;
    if (leafT.r < 0.45) discard;
    float tone = leafT.g / max(leafT.r, 0.01);
    // The underside of the crown sinks into cool shade, its top opens to the sky.
    diffuseColor.rgb *= mix(vec3(0.40, 0.46, 0.56), vec3(1.12, 1.08, 0.98), smoothstep(-0.75, 0.75, leafN.y)) * (0.58 + 0.66 * tone) * (0.88 + 0.24 * fract(vLeafSeed * 7.31));
  } else {
    diffuseColor.rgb *= LEAF_CORE;
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (leafK > 0.5) normal = normalize((viewMatrix * vec4(leafN, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (leafK > 0.5) {
    // Sun through thin leaves at the rim of the crown.
    vec3 leafEye = normalize(vViewPosition) * mat3(viewMatrix);
    float glow = pow(clamp(dot(-leafEye, vec3(${f(sun.x)}, ${f(sun.y)}, ${f(sun.z)})) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.92, 0.55) * glow * 0.55;
  }`)
      // Mixed geometry (scatter) must not darken trunks and rocks.
      .replace('LEAF_CORE', /attribute vec4 aPaint/.test(shader.vertexShader) ? 'mix(vec3(1.0), vec3(0.42, 0.46, 0.5), vFoliage)' : 'vec3(1.0)');
  };
  material.customProgramCacheKey = () => `${key}|leaves`;
  return material;
}

/** Vertices of one canopy blob in a MeshBuilder part (an icosahedron, detail 1). */
const BLOB = 240;

let cardMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * Leaves for the canopy blobs of a MeshBuilder geometry, as their own mesh to
 * hang under the solid one. `userData.parts` maps each source part to its
 * leaf vertices (empty for wood), so a felled tree can drop its own.
 */
export function leavesFor(geometry: THREE.BufferGeometry, perBlob = 60, seed = 1): THREE.Mesh | null {
  const parts = geometry.userData.parts as Int32Array | undefined;
  if (!parts || typeof document === 'undefined') return null;
  const P = geometry.getAttribute('position') as THREE.BufferAttribute;
  const C = geometry.getAttribute('color') as THREE.BufferAttribute;
  const rnd = mulberry32(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const leaf: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const out = new Int32Array(parts.length);
  const centre = new THREE.Vector3();
  const size = new THREE.Vector3();
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let k = 0; k < parts.length; k += 2) {
    const start = parts[k];
    out[k] = pos.length / 3;
    if (parts[k + 1] !== BLOB) continue;
    box.makeEmpty();
    for (let i = start; i < start + BLOB; i++) box.expandByPoint(p.fromBufferAttribute(P, i));
    box.getCenter(centre);
    box.getSize(size).multiplyScalar(0.5);
    const r = (size.x + size.y + size.z) / 3;
    for (let q = 0; q < perBlob; q++) {
      const t = start + Math.floor(rnd() * (BLOB / 3)) * 3;
      const a = Math.sqrt(rnd());
      const b = rnd();
      p.set(0, 0, 0);
      for (const [j, w] of [[0, 1 - a], [1, a * (1 - b)], [2, a * b]]) p.addScaledVector(n.fromBufferAttribute(P, t + j), w);
      n.copy(p).sub(centre).divide(size).normalize();
      p.addScaledVector(n, r * (rnd() * 0.16 - 0.04));
      const s = r * (0.34 + rnd() * 0.2);
      const turn = rnd();
      const v = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        pos.push(p.x, p.y, p.z);
        col.push(C.getX(t), C.getY(t), C.getZ(t));
        leaf.push(x, y, s, turn);
        nor.push(n.x, n.y, n.z);
      }
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    out[k + 1] = perBlob * 4;
  }
  if (pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 4));
  g.setAttribute('aLeafN', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 1.5;
  g.userData.leafParts = out;
  // What shows between the leaves is the shaded inside of the crown.
  for (let k = 0; k < parts.length; k += 2) {
    if (parts[k + 1] !== BLOB) continue;
    for (let i = parts[k]; i < parts[k] + BLOB; i++) C.setXYZ(i, C.getX(i) * 0.5, C.getY(i) * 0.52, C.getZ(i) * 0.58);
  }
  C.needsUpdate = true;
  cardMaterial ??= withLeaves(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, dithering: true, side: THREE.DoubleSide }));
  const mesh = new THREE.Mesh(g, cardMaterial);
  mesh.name = 'foliage';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * A nature-kit model with leaves mixed into its geometry (same draw call).
 * `aPaint.g` < 0.25 marks foliage. `count` sprays, sized for the model.
 */
export function leafyKit(source: THREE.BufferGeometry, count: number, scale: number, seed: number): THREE.BufferGeometry {
  const P = source.getAttribute('position') as THREE.BufferAttribute;
  const A = source.getAttribute('aPaint') as THREE.BufferAttribute;
  const paint = A.array as Uint8Array;
  const total = P.count;
  const faces: number[] = [];
  const areas: number[] = [];
  const centre = new THREE.Vector3();
  const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const box = new THREE.Box3();
  let sum = 0;
  for (let i = 0; i < total; i += 3) {
    if (paint[i * 4 + 1] >= 64) continue;
    a.fromBufferAttribute(P, i);
    b.fromBufferAttribute(P, i + 1);
    c.fromBufferAttribute(P, i + 2);
    box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    sum += n.subVectors(b, a).cross(c.clone().sub(a)).length();
    faces.push(i);
    areas.push(sum);
  }
  const extra = faces.length > 0 ? count : 0;
  const size = total + extra * 6;
  const pos = new Float32Array(size * 3);
  const pnt = new Uint8Array(size * 4);
  const leaf = new Float32Array(size * 4);
  const nor = new Float32Array(size * 3);
  pos.set(P.array as Float32Array);
  pnt.set(paint);
  box.getCenter(centre);
  centre.y -= (box.max.y - box.min.y) * 0.18;
  const spread = box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length() / 3;
  const rnd = mulberry32(seed);
  let v = total;
  for (let q = 0; q < extra; q++) {
    const pick = rnd() * sum;
    let lo = 0;
    let hi = areas.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (areas[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const f = faces[lo];
    const s = Math.sqrt(rnd());
    const t = rnd();
    a.fromBufferAttribute(P, f).multiplyScalar(1 - s).addScaledVector(b.fromBufferAttribute(P, f + 1), s * (1 - t)).addScaledVector(c.fromBufferAttribute(P, f + 2), s * t);
    n.copy(a).sub(centre).normalize();
    a.addScaledVector(n, spread * 0.02);
    const w = spread * scale * (0.75 + rnd() * 0.5);
    const turn = rnd();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) {
      pos.set([a.x, a.y, a.z], v * 3);
      pnt.set(paint.subarray(f * 4, f * 4 + 4), v * 4);
      leaf.set([x, y, w, turn], v * 4);
      nor.set([n.x, n.y, n.z], v * 3);
      v++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(pnt, 4, true));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 4));
  g.setAttribute('aLeafN', new THREE.BufferAttribute(nor, 3));
  // The solid part keeps its soft shading (#128); leaves have neither corners nor a foot.
  const solid = source.getAttribute('normal');
  if (solid) {
    const normal = nor.slice();
    normal.set(solid.array as Float32Array);
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    const soft = new Int8Array(size * 4);
    soft.set(source.getAttribute('aSoft').array as Int8Array);
    g.setAttribute('aSoft', new THREE.BufferAttribute(soft, 4, true));
    const edge = new Uint16Array(size * 4).fill(65535);
    edge.set(source.getAttribute('aEdge').array as Uint16Array);
    g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 4, true));
  }
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
