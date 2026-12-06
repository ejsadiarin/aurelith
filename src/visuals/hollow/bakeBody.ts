/**
 * #60: bake a Hollow's body, as posed this frame, into a world-space soup the
 * Slicer can cut (`src/destruction/Slicer.ts`).
 *
 * - Every visible, opaque-enough mesh under the root is read in world space.
 *   Skinned meshes go through their bones (`SkinnedMesh.getVertexPosition`), so
 *   the halves keep the pose of the killing frame.
 * - The Slicer caps each *part* with the convex hull of its cut points, so a
 *   part should be near-convex. A procedural model's meshes are primitives (one
 *   part each); a skinned body is split by each triangle's dominant bone, which
 *   gives limb segments, ribcage, skull.
 * - Colours are linear vertex colours: the material colour × the texture texel
 *   at the vertex UV (when the image can be read) × any vertex colour.
 */
import * as THREE from 'three';
import type { Soup } from '../../destruction/Slicer';

interface Texels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Readable texel copies of textures, null for one that can't be read (compressed, no DOM). */
const texelCache = new WeakMap<THREE.Texture, Texels | null>();

function texelsOf(texture: THREE.Texture): Texels | null {
  const cached = texelCache.get(texture);
  if (cached !== undefined) return cached;
  let texels: Texels | null = null;
  try {
    const image = texture.image as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (image && image.width > 0 && image.height > 0 && typeof OffscreenCanvas !== 'undefined') {
      // A small copy is plenty for per-vertex colour on a palette atlas.
      const width = Math.min(256, image.width);
      const height = Math.min(256, image.height);
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(image, 0, 0, width, height);
        texels = { width, height, data: ctx.getImageData(0, 0, width, height).data };
      }
    }
  } catch {
    texels = null;
  }
  texelCache.set(texture, texels);
  return texels;
}

const _p = new THREE.Vector3();
const _uv = new THREE.Vector2();
const _c = new THREE.Color();
const _t = new THREE.Color();
const _base = new THREE.Color();

interface Bucket {
  positions: number[];
  colors: number[];
}

/** Opaque-looking surfaces only: glow shells, additive motes and faint glass are skipped. */
function solidMaterial(material: THREE.Material): material is THREE.Material & { color?: THREE.Color; map?: THREE.Texture | null } {
  if (!material.visible) return false;
  if (material.blending === THREE.AdditiveBlending) return false;
  if (material.transparent && material.opacity < 0.45) return false;
  return true;
}

/**
 * The posed body under `root` as one world-space soup, or null when nothing
 * solid is visible. `maxTriangles` caps the work on a very dense model (it
 * keeps every n-th triangle of each part).
 */
export function bakeBody(root: THREE.Object3D, maxTriangles = 12000): Soup | null {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  let total = 0;
  root.traverseVisible((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!material || !solidMaterial(material)) return;
    const geometry = mesh.geometry;
    if (!geometry.getAttribute('position')) return;
    meshes.push(mesh);
    total += (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
  });
  if (meshes.length === 0 || total === 0) return null;
  const stride = Math.max(1, Math.ceil(total / maxTriangles));

  const buckets: Bucket[] = [];
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material & {
      color?: THREE.Color;
      map?: THREE.Texture | null;
    };
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const vertexColor = (material as { vertexColors?: boolean }).vertexColors ? (geometry.getAttribute('color') as THREE.BufferAttribute | undefined) : undefined;
    const map = material.map ?? null;
    const texels = map && uv ? texelsOf(map) : null;
    _base.copy(material.color ?? _c.setRGB(1, 1, 1));
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
    const skinIndex = skinned ? (geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined) : undefined;
    const skinWeight = skinned ? (geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined) : undefined;
    const index = geometry.index;
    const count = index ? index.count : position.count;

    // World positions and colours per vertex, computed once.
    const vertices = position.count;
    const world = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 3);
    for (let v = 0; v < vertices; v++) {
      if (skinned) skinned.getVertexPosition(v, _p);
      else _p.fromBufferAttribute(position, v);
      _p.applyMatrix4(mesh.matrixWorld);
      world[v * 3] = _p.x;
      world[v * 3 + 1] = _p.y;
      world[v * 3 + 2] = _p.z;
      _c.copy(_base);
      if (texels && uv && map) {
        _uv.fromBufferAttribute(uv, v);
        map.transformUv(_uv);
        const x = Math.min(texels.width - 1, Math.max(0, Math.floor(_uv.x * texels.width)));
        const y = Math.min(texels.height - 1, Math.max(0, Math.floor(_uv.y * texels.height)));
        const o = (y * texels.width + x) * 4;
        _t.setRGB(texels.data[o] / 255, texels.data[o + 1] / 255, texels.data[o + 2] / 255, THREE.SRGBColorSpace);
        _c.multiply(_t);
      }
      if (vertexColor) _c.multiply(_t.fromBufferAttribute(vertexColor, v));
      colors[v * 3] = _c.r;
      colors[v * 3 + 1] = _c.g;
      colors[v * 3 + 2] = _c.b;
    }

    // Parts: the dominant bone of a triangle's first vertex (skinned), else the whole mesh.
    const local = new Map<number, Bucket>();
    let tri = 0;
    for (let i = 0; i + 2 < count; i += 3, tri++) {
      if (tri % stride !== 0) continue;
      const a = index ? index.getX(i) : i;
      const b = index ? index.getX(i + 1) : i + 1;
      const c = index ? index.getX(i + 2) : i + 2;
      let key = 0;
      if (skinIndex && skinWeight) {
        let best = -1;
        for (let k = 0; k < 4; k++) {
          const w = skinWeight.getComponent(a, k);
          if (w > best) {
            best = w;
            key = skinIndex.getComponent(a, k);
          }
        }
      }
      let bucket = local.get(key);
      if (!bucket) {
        bucket = { positions: [], colors: [] };
        local.set(key, bucket);
      }
      for (const v of [a, b, c]) {
        bucket.positions.push(world[v * 3], world[v * 3 + 1], world[v * 3 + 2]);
        bucket.colors.push(colors[v * 3], colors[v * 3 + 1], colors[v * 3 + 2]);
      }
    }
    for (const bucket of local.values()) if (bucket.positions.length >= 9) buckets.push(bucket);
  }
  if (buckets.length === 0) return null;

  let floats = 0;
  for (const bucket of buckets) floats += bucket.positions.length;
  const positions = new Float32Array(floats);
  const colors = new Float32Array(floats);
  const parts = new Int32Array(buckets.length * 2);
  let o = 0;
  buckets.forEach((bucket, i) => {
    positions.set(bucket.positions, o);
    colors.set(bucket.colors, o);
    parts[i * 2] = o / 3;
    parts[i * 2 + 1] = bucket.positions.length / 3;
    o += bucket.positions.length;
  });
  return { positions, colors, parts };
}
