import * as THREE from 'three';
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
export const foliageUniforms = { uLeafTime: { value: 0 }, uLeafWind: { value: 1 }, uLeafTex: { value: null as THREE.Texture | null }, uLeafCells: { value: new THREE.Vector2(1, 1) } };

/** One drawn spray (no assets): R tone, G half, B random, A cover, like the atlas. */
function sprayTexture(): THREE.Texture {
  const n = 256;
  const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = canvas.getContext('2d')!;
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
      c.fillStyle = `rgb(${t},${k === 1 ? 160 : 90},${Math.round((i * 97) % 256)})`;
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

/** The painted atlas (assets-src/blender/world/textures.py); the drawn spray above stands in until it loads. */
function loadSprays(): void {
  if (foliageUniforms.uLeafTex.value || typeof document === 'undefined') return;
  foliageUniforms.uLeafTex.value = sprayTexture();
  new THREE.TextureLoader().load(`${import.meta.env.BASE_URL ?? '/'}assets/world/sprays.webp`, (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    foliageUniforms.uLeafTex.value?.dispose();
    foliageUniforms.uLeafTex.value = t;
    foliageUniforms.uLeafCells.value.set(4, 2);
  });
}

/**
 * Open the sprays in a material's shader. Chains after an existing patch.
 * A material that defines `LEAF_SPRAY` (GLSL) picks the spray itself;
 * otherwise it is the whole part of `aLeaf.w`.
 */
export function withLeaves<T extends THREE.MeshStandardMaterial>(material: T): T {
  loadSprays();
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  // Sun behind a crown shines through its leaves (anime/light.ts).
  material.defines = { ...material.defines, ANIME_THROUGH: 'leafK * 0.9', ANIME_EDGE: 'vec2(0.02, 0.5)', ANIME_OPEN: 'leafOpen', ANIME_WARM: 'leafWarm' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, foliageUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLeaf;
attribute vec3 aLeafN;
uniform float uLeafTime;
uniform float uLeafWind;
varying vec4 vLeaf;
varying float vLeafSeed;
varying float vLeafFlat;
varying vec3 vLeafN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  float leafIs = aLeaf.z == 0.0 ? 0.0 : 1.0;
  #ifdef LEAF_SPRAY
    float leafKind = LEAF_SPRAY;
  #else
    float leafKind = floor(aLeaf.w);
  #endif
  vLeaf = vec4(aLeaf.xy, leafIs, leafKind);
  vLeafN = vec3(0.0, 1.0, 0.0);
  vLeafSeed = 0.0;
  vLeafFlat = aLeaf.z < 0.0 && leafKind > 6.5 ? 1.0 : 0.0;
  if (leafIs > 0.5) {
    mat3 leafM = mat3(modelMatrix);
    #ifdef USE_INSTANCING
      leafM = leafM * mat3(instanceMatrix);
    #endif
    vLeafN = normalize(leafM * aLeafN);
    if (aLeaf.z > 0.0) {
      vec2 leafP = (modelMatrix * vec4(transformed, 1.0)).xz;
      #ifdef USE_INSTANCING
        leafP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
      #endif
      float seed = fract(aLeaf.w);
      float gust = sin(uLeafTime * 1.1 + leafP.x * 0.21 + leafP.y * 0.17) * 0.6 + sin(uLeafTime * 2.7 + seed * 9.0) * 0.4;
      float turn = seed * 6.2832;
      if (leafKind > 3.5 && leafKind < 6.5) turn = (seed - 0.5) * 0.5;
      turn += gust * 0.12 * uLeafWind;
      vec2 open = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * aLeaf.xy;
      open.x += gust * 0.09 * uLeafWind;
      float leafS = aLeaf.z * length(leafM[0]);
      // Stand clear of the solid canopy on the side we see.
      vec3 leafView = (viewMatrix * vec4(vLeafN, 0.0)).xyz;
      mvPosition.xyz += normalize(-mvPosition.xyz) * leafS * 0.7 * smoothstep(-0.35, 0.25, leafView.z);
      mvPosition.xy += open * leafS;
      gl_Position = projectionMatrix * mvPosition;
    } else {
      // A twig stands as it grew; its tip trembles in the wind.
      float seed = fract(aLeaf.w);
      float tremble = sin(uLeafTime * 1.3 + position.x * 0.9 + position.z * 0.7) * 0.6 + sin(uLeafTime * 3.1 + seed * 40.0) * 0.4;
      mvPosition.xy += vec2(tremble, -0.6 * abs(tremble)) * 0.05 * uLeafWind * -aLeaf.z * (aLeaf.y * 0.5 + 0.5);
      gl_Position = projectionMatrix * mvPosition;
    }
    vLeafSeed = fract(aLeaf.w * 7.13);
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLeafFlat;\nvarying float vLeafSeed;\nvarying vec4 vLeaf;\nvarying vec3 vLeafN;\nuniform sampler2D uLeafTex;\nuniform vec2 uLeafCells;\nfloat leafK;\nfloat leafOpen;\nfloat leafWarm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 leafN = normalize(vLeafN);
  leafK = vLeaf.z;
  leafOpen = 1.0;
  leafWarm = 0.0;
  if (leafK > 0.5) {
    float kind = floor(vLeaf.w + 0.5);
    vec2 at = clamp(vLeaf.xy * 0.5 + 0.5, 0.004, 0.996);
    // Atlas rows count from the top; its first four sprays share the upper one.
    vec2 cell = uLeafCells.y > 1.5 ? vec2(mod(kind, 4.0), 1.0 - floor(kind / 4.0)) : vec2(0.0);
    vec2 uv = (cell + at) / uLeafCells;
    vec4 leafT = texture2D(uLeafTex, uv);
    // Far off the mip levels thin out: hold the cover.
    vec2 px = fwidth(vLeaf.xy) * 256.0;
    float cover = leafT.a * (1.0 + (kind == 7.0 ? 0.16 : 0.32) * max(0.0, log2(max(max(px.x, px.y), 1.0))));
    if (cover < 0.42) discard;
    // A twig seen along its own plane is a line, not a leaf.
    if (vLeafFlat > 0.5 && abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))) < 0.24) discard;
    bool twig = kind == 7.0;
    vec3 leafC = diffuseColor.rgb * (0.7 + leafT.r * 0.5 + (leafT.g - 0.5) * 0.16);
    float hue = kind == 1.0 ? 0.1 : 0.34;
    leafC = mix(leafC, leafC * vec3(1.25, 1.02, 0.7), max(leafT.b * 2.0 - 1.0, 0.0) * hue);
    if (twig) {
      // Every twig has a green of its own: some to yellow, some to blue; its leaves are pale at the tip, the stem is wood.
      leafC *= mix(vec3(0.8, 0.97, 1.16), vec3(1.2, 1.05, 0.72), vLeafSeed) * (0.8 + 0.42 * smoothstep(0.35, 0.95, leafT.r));
      leafC = mix(leafC, vec3(0.06, 0.045, 0.035), step(leafT.r, 0.3));
    }
    diffuseColor.rgb = mix(leafC, leafC * vec3(0.82, 0.98, 1.2), max(1.0 - leafT.b * 2.0, 0.0) * hue);
    leafWarm = kind == 1.0 ? 1.0 : 0.0;
    leafOpen = 0.9 + 0.12 * smoothstep(-0.7, 0.5, leafN.y);
  } else {
    diffuseColor.rgb *= LEAF_CORE;
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (leafK > 0.5) normal = normalize((viewMatrix * vec4(leafN, 0.0)).xyz);`)
      // Mixed geometry (scatter) colours its own crown core.
      .replace('LEAF_CORE', /attribute vec4 aPaint/.test(shader.vertexShader) ? 'vec3(1.0)' : 'vec3(0.62, 0.62, 0.72)');
  };
  material.customProgramCacheKey = () => `${key}|leaves5`;
  return material;
}

/** #240: the shadow of a crown has the outline of its leaves. For instanced kit geometry (`aLeaf`, `aTint`). */
export function leafShadow(leafSpray: string, declare: string, uniforms: Record<string, THREE.IUniform>): THREE.MeshDepthMaterial {
  loadSprays();
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, foliageUniforms, uniforms);
    shader.vertexShader = `attribute vec4 aLeaf;\n${declare}\nvarying vec4 vLeaf;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
  vLeaf = vec4(aLeaf.xy, aLeaf.z == 0.0 ? 0.0 : 1.0, ${leafSpray});`);
    shader.fragmentShader = `varying vec4 vLeaf;\nuniform sampler2D uLeafTex;\nuniform vec2 uLeafCells;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
  if (vLeaf.z > 0.5) {
    float kind = floor(vLeaf.w + 0.5);
    vec2 cell = uLeafCells.y > 1.5 ? vec2(mod(kind, 4.0), 1.0 - floor(kind / 4.0)) : vec2(0.0);
    if (texture2D(uLeafTex, (cell + clamp(vLeaf.xy * 0.5 + 0.5, 0.004, 0.996)) / uLeafCells).a < 0.3) discard;
  }`);
  };
  m.customProgramCacheKey = () => 'aurelith-leaf-shadow-1';
  return m;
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
      const turn = rnd() * 0.98;
      const v = pos.length / 3;
      // Cooler and deeper under the crown, warm and pale where it meets the sun.
      const lift = Math.min(1, Math.max(0, n.y * 0.55 + 0.42 + (rnd() - 0.5) * 0.2));
      const c0 = [C.getX(t), C.getY(t), C.getZ(t)];
      const pink = c0[0] > c0[1] * 1.12 && c0[2] > c0[1] * 0.72;
      const spray = pink ? 1 : 0;
      const tone = pink ? [0.86 + 0.14 * lift, 0.36 + 0.42 * lift, 0.52 + 0.32 * lift] : c0.map((v0, i) => v0 * ([0.62, 0.8, 0.95][i] + lift * [1.05, 0.62, 0.25][i]));
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        pos.push(p.x, p.y, p.z);
        col.push(tone[0], tone[1], tone[2]);
        leaf.push(x, y, s, spray + turn);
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
    for (let i = parts[k]; i < parts[k] + BLOB; i++) C.setXYZ(i, C.getX(i) * 0.62, C.getY(i) * 0.62, C.getZ(i) * 0.7);
  }
  C.needsUpdate = true;
  const mesh = new THREE.Mesh(g, leafMaterial());
  mesh.name = 'foliage';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

function leafMaterial(): THREE.MeshStandardMaterial {
  return (cardMaterial ??= withLeaves(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, dithering: true, side: THREE.DoubleSide })));
}

/** What a felled crown wears, by the exact colour its soup carries for the inside of the crown. */
interface CrownWear {
  r: number;
  g: number;
  b: number;
  lo: THREE.Color;
  mid: THREE.Color;
  hi: THREE.Color;
  spray: number;
}
const wears: CrownWear[] = [];

/** The colour that stands for the inside of a crown in a tree's soup; pieces that show it grow leaves (`pieceLeaves`). */
export function crownColor(look: { lo: number; mid: number; hi: number; spray: number }, out: THREE.Color): THREE.Color {
  out.set(look.lo).multiplyScalar(0.62);
  if (!wears.some((w) => w.r === out.r && w.g === out.g && w.b === out.b && w.spray === look.spray)) {
    wears.push({ r: out.r, g: out.g, b: out.b, lo: new THREE.Color(look.lo), mid: new THREE.Color(look.mid), hi: new THREE.Color(look.hi), spray: look.spray });
  }
  return out;
}

const _sum = new Float32Array(4096);
const _tri = new Int32Array(4096);

/** Leaves over what a cut or felled piece still has of its crown; null when it has none. Positions are the piece's own. */
export function pieceLeaves(P: Float32Array, C: Float32Array, seed: number): THREE.Mesh | null {
  let wear: CrownWear | null = null;
  let n = 0;
  let area = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < P.length && n < _tri.length; i += 9) {
    if (wear ? Math.abs(C[i] - wear.r) + Math.abs(C[i + 1] - wear.g) + Math.abs(C[i + 2] - wear.b) > 1e-4 : false) continue;
    if (!wear) {
      wear = wears.find((w) => Math.abs(C[i] - w.r) + Math.abs(C[i + 1] - w.g) + Math.abs(C[i + 2] - w.b) < 1e-4) ?? null;
      if (!wear) continue;
    }
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
    const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    const a = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5;
    area += a;
    cx += P[i] * a;
    cy += P[i + 1] * a;
    cz += P[i + 2] * a;
    _tri[n] = i;
    _sum[n++] = area;
  }
  if (!wear || area < 0.4 || typeof document === 'undefined') return null;
  cx /= area;
  cy /= area;
  cz /= area;
  const count = Math.min(300, Math.max(10, Math.round(area * 2.2)));
  const size = Math.min(1, 0.5 * Math.sqrt((5 * area) / count));
  const pos = new Float32Array(count * 12);
  const col = new Float32Array(count * 12);
  const nor = new Float32Array(count * 12);
  const leaf = new Float32Array(count * 16);
  const idx = new Uint16Array(count * 6);
  const rnd = mulberry32(seed);
  for (let q = 0; q < count; q++) {
    const pick = rnd() * area;
    let a = 0;
    let b = n - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (_sum[m] < pick) a = m + 1;
      else b = m;
    }
    const i = _tri[a];
    const s = Math.sqrt(rnd());
    const t = rnd();
    const at = [0, 1, 2].map((k) => P[i + k] * (1 - s) + P[i + 3 + k] * s * (1 - t) + P[i + 6 + k] * s * t);
    let nx = at[0] - cx, ny = at[1] - cy, nz = at[2] - cz;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const out = size * (rnd() * 0.5);
    const tone = Math.min(1, Math.max(0, 0.42 + ny * 0.42 + (rnd() - 0.5) * 0.4));
    const [c0, c1, k] = tone < 0.5 ? [wear.lo, wear.mid, tone * 2] : [wear.mid, wear.hi, tone * 2 - 1];
    const w = size * (0.78 + rnd() * 0.45);
    const turn = wear.spray + rnd() * 0.98;
    for (let v = 0; v < 4; v++) {
      const o = q * 12 + v * 3;
      pos[o] = at[0] + nx * out;
      pos[o + 1] = at[1] + ny * out;
      pos[o + 2] = at[2] + nz * out;
      nor[o] = nx;
      nor[o + 1] = ny;
      nor[o + 2] = nz;
      col[o] = c0.r + (c1.r - c0.r) * k;
      col[o + 1] = c0.g + (c1.g - c0.g) * k;
      col[o + 2] = c0.b + (c1.b - c0.b) * k;
      leaf.set([v & 1 ? 1 : -1, v > 1 ? 1 : -1, w, turn], q * 16 + v * 4);
    }
    idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2], q * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 4));
  g.setAttribute('aLeafN', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.boundingSphere!.radius += size * 1.5;
  const mesh = new THREE.Mesh(g, leafMaterial());
  mesh.name = 'foliage';
  mesh.receiveShadow = true;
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

/**
 * A flora-kit level as one geometry: its solid part, then its leaves (four
 * corners each). `leaf` rows are centre, size, seed, side, up (floraFormat.ts);
 * a leaf with a side and an up is laid out here, the others open in the shader.
 */
export function withKitLeaves(solid: THREE.BufferGeometry, leaf: Float32Array, light: Int8Array, height: number): THREE.BufferGeometry {
  const F = 11;
  const total = solid.getAttribute('position').count;
  const n = leaf.length / F;
  const size = total + n * 4;
  const grow = <A extends Float32Array | Uint8Array | Int8Array | Uint16Array>(name: string, out: A): A => {
    out.set(solid.getAttribute(name).array as ArrayLike<number>);
    return out;
  };
  const pos = grow('position', new Float32Array(size * 3));
  const normal = grow('normal', new Float32Array(size * 3));
  const paint = grow('aPaint', new Uint8Array(size * 4));
  const soft = grow('aSoft', new Int8Array(size * 4));
  const edge = grow('aEdge', new Uint16Array(size * 4).fill(65535));
  const card = new Float32Array(size * 4);
  const cardN = new Int8Array(size * 4);
  // The solid part has a corner of its own per face; a leaf's two faces share theirs.
  const index = size > 65535 ? new Uint32Array(total + n * 6) : new Uint16Array(total + n * 6);
  for (let i = 0; i < total; i++) index[i] = i;
  let v = total;
  for (let i = 0; i < n; i++) {
    const o = i * F;
    const s = leaf[o + 3];
    const flat = leaf[o + 5] !== 0 || leaf[o + 6] !== 0 || leaf[o + 7] !== 0;
    const shade = 255 - light[i * 4 + 3] * 2;
    const sway = Math.min(255, Math.max(0, Math.round((leaf[o + 1] / height) ** 1.5 * 140)));
    index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], total + i * 6);
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      for (let k = 0; k < 3; k++) {
        pos[v * 3 + k] = leaf[o + k] + (flat ? (leaf[o + 5 + k] * x + leaf[o + 8 + k] * y) * s : 0);
        normal[v * 3 + k] = light[i * 4 + k] / 127;
        cardN[v * 4 + k] = light[i * 4 + k];
      }
      // A bough starts in the dark under the one above and ends in the light.
      paint.set([flat ? Math.min(255, Math.max(0, shade + (y < 0 ? 92 : -34))) : shade, 0, sway, 255], v * 4);
      card.set([x, y, flat ? -s : s, leaf[o + 4] * 0.98], v * 4);
      v++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4, true));
  g.setAttribute('aSoft', new THREE.BufferAttribute(soft, 4, true));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 4, true));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(card, 4));
  g.setAttribute('aLeafN', new THREE.BufferAttribute(cardN, 4, true));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
