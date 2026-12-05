import type * as THREE from 'three';
import { LAYER_COUNT, arrayTexture } from './TerrainTextures';

/**
 * CC0 splat layers (#18): two vertical-strip WebPs (six 1K ambientCG albedos,
 * six half-size normals) decoded once into array textures and shared by every
 * terrain (valley and Training Grounds). Missing files keep the procedural
 * layers, so the game still boots with `public/assets/` absent.
 */

export interface TerrainLayerSet {
  albedo: THREE.DataArrayTexture;
  normal: THREE.DataArrayTexture;
  /** Mean linear luminance per layer (the shader normalises detail by it). */
  means: number[];
}

interface LayerMeta {
  size: number;
  normalSize: number;
  layers: Array<{ id: string; mean: number }>;
}

let pending: Promise<TerrainLayerSet | null> | null = null;

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${path}`;
}

async function decodeStrip(url: string, size: number, srgb: boolean): Promise<THREE.DataArrayTexture | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const blob = await response.blob();
  const height = size * LAYER_COUNT;
  const bitmap = await createImageBitmap(blob, {
    resizeWidth: size,
    resizeHeight: height,
    resizeQuality: 'high',
    colorSpaceConversion: srgb ? 'default' : 'none',
    premultiplyAlpha: 'none',
  });
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, height) : Object.assign(document.createElement('canvas'), { width: size, height });
  const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) {
    bitmap.close();
    return null;
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = context.getImageData(0, 0, size, height).data;
  return arrayTexture(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), size, srgb);
}

/** Load (once) the CC0 layer arrays; resolves null when the files are absent. */
export function loadTerrainLayers(maxSize = 1024): Promise<TerrainLayerSet | null> {
  if (pending) return pending;
  pending = (async () => {
    try {
      if (typeof fetch === 'undefined' || typeof createImageBitmap === 'undefined') return null;
      const metaResponse = await fetch(assetUrl('assets/terrain/terrain-layers.json'));
      if (!metaResponse.ok) return null;
      const meta = (await metaResponse.json()) as LayerMeta;
      if (!Array.isArray(meta.layers) || meta.layers.length !== LAYER_COUNT) return null;
      const size = Math.min(maxSize, meta.size);
      const [albedo, normal] = await Promise.all([
        decodeStrip(assetUrl('assets/terrain/terrain-albedo.webp'), size, true),
        decodeStrip(assetUrl('assets/terrain/terrain-normal.webp'), Math.min(size, meta.normalSize), false),
      ]);
      if (!albedo || !normal) {
        albedo?.dispose();
        normal?.dispose();
        return null;
      }
      return { albedo, normal, means: meta.layers.map((layer) => layer.mean) };
    } catch {
      return null;
    }
  })();
  return pending;
}
