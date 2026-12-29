import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader } from '../../assets/AssetLoader';
import type { MeshBuilder } from '../geometry';

/**
 * Props modelled in Blender (assets-src/blender/props, `npm run
 * assets:blender`). A model is one mesh whose `_PART` attribute numbers its
 * closed parts, so it feeds a `MeshBuilder` like the procedural props and the
 * slicer, fracture and colliders see the same kind of parts. Without the
 * asset, `propModel` is null and the caller builds its procedural stand-in.
 */
export interface PropPart {
  /** Unindexed triangles, metres, the prop's base at y = 0. */
  geometry: THREE.BufferGeometry;
  /** Linear RGB per face. */
  colors: Float32Array;
  /** Also a collision hull. */
  solid: boolean;
}

const PROP_ASSETS = { crate: 'prop-crate', sunshell: 'prop-sunshell', mooncap: 'prop-mooncap' } as const;
export type PropModelId = keyof typeof PROP_ASSETS;

const models = new Map<PropModelId, PropPart[]>();

export function propModel(id: PropModelId): readonly PropPart[] | null {
  return models.get(id) ?? null;
}

/** Load every Blender prop; returns the ids that arrived. */
export async function preparePropKit(assets: AssetLoader): Promise<PropModelId[]> {
  const ids = Object.keys(PROP_ASSETS) as PropModelId[];
  await Promise.all(
    ids.map(async (id) => {
      const gltf = await assets.load<GLTF>(PROP_ASSETS[id]);
      let mesh: THREE.Mesh | null = null;
      gltf?.scene.updateMatrixWorld(true);
      gltf?.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) mesh ??= o as THREE.Mesh;
      });
      if (!mesh) return;
      const { geometry, matrixWorld, userData } = mesh as THREE.Mesh;
      models.set(id, splitParts(geometry, matrixWorld, (userData.solid as number[] | undefined) ?? []));
    }),
  );
  return ids.filter((id) => models.has(id));
}

/** One geometry per `_part` id, dequantized by `matrix`. */
export function splitParts(source: THREE.BufferGeometry, matrix: THREE.Matrix4, solid: readonly number[]): PropPart[] {
  const position = source.getAttribute('position');
  const color = source.getAttribute('color');
  const part = source.getAttribute('_part');
  const index = source.index;
  const count = index ? index.count : position.count;
  const buckets = new Map<number, { p: number[]; c: number[] }>();
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const k = index ? index.getX(i) : i;
    const id = part ? Math.round(part.getX(k)) : 0;
    let bucket = buckets.get(id);
    if (!bucket) buckets.set(id, (bucket = { p: [], c: [] }));
    v.fromBufferAttribute(position, k).applyMatrix4(matrix);
    bucket.p.push(v.x, v.y, v.z);
    // Faces are one colour: the first corner speaks for the triangle.
    if (i % 3 === 0) bucket.c.push(color ? color.getX(k) : 1, color ? color.getY(k) : 1, color ? color.getZ(k) : 1);
  }
  return [...buckets]
    .sort(([a], [b]) => a - b)
    .map(([id, { p, c }]) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
      return { geometry, colors: new Float32Array(c), solid: solid.includes(id) };
    });
}

/** Add a whole model to a builder, keeping its own colours. */
export function addPropModel(builder: MeshBuilder, parts: readonly PropPart[], matrix: THREE.Matrix4): void {
  for (const { geometry, colors, solid } of parts) {
    let face = 0;
    builder.add(geometry, 0xffffff, { matrix, solid, painter: (c) => c.fromArray(colors, 3 * face++) });
  }
}
