/**
 * The flora kit's file (#128), written by assets-src/blender/world/export_flora.py:
 * a length-prefixed JSON header, then
 *
 *   solid positions   float32 × 3 per vertex, unindexed triangles, y up
 *   solid paint       4 bytes: shade (0 light … 255 dark), ramp, sway, 255
 *   leaves            float16 × 11: centre, size, seed, side xyz, up xyz
 *                     (side and up are zero when the leaf opens toward the eye)
 *   leaf light        int8 × 4: soft normal, tone (0 low … 127 lit top)
 *
 * The scatter material maps (ramp, shade) onto a row of `looks.ts`, so the kit
 * carries no colours.
 */
import { DataUtils } from 'three';
import type { KitKind } from './kitFormat';

export interface FloraLod {
  start: number;
  count: number;
  leafStart: number;
  leafCount: number;
}

export interface FloraAsset {
  id: string;
  kind: KitKind;
  height: number;
  radius: number;
  /** Leaf spray it always wears (3 = pine); 0 = its look decides. */
  spray: number;
  lods: FloraLod[];
}

export interface FloraData {
  assets: FloraAsset[];
  positions: Float32Array;
  paint: Uint8Array;
  leaf: Float32Array;
  leafLight: Int8Array;
}

export const FLORA_PATH = 'assets/world/flora.bin';
export const LEAF_FLOATS = 11;
export const RAMP_GLOW = 64;
export const RAMP_SKIN = 192;

export function decodeFlora(buffer: ArrayBuffer): FloraData {
  const length = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as { version: number; vertices: number; leaves: number; assets: FloraAsset[] };
  if (header.version !== 3) throw new Error(`flora kit: unsupported version ${String(header.version)}`);
  let at = 4 + length;
  const positions = new Float32Array(buffer, at, header.vertices * 3);
  at += positions.byteLength;
  const paint = new Uint8Array(buffer, at, header.vertices * 4);
  at += paint.byteLength;
  const half = new Uint16Array(buffer, at, header.leaves * LEAF_FLOATS);
  at += half.byteLength;
  const leaf = new Float32Array(half.length);
  for (let i = 0; i < half.length; i++) leaf[i] = DataUtils.fromHalfFloat(half[i]);
  return { assets: header.assets, positions, paint, leaf, leafLight: new Int8Array(buffer, at, header.leaves * 4) };
}
