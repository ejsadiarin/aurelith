/**
 * The nature kit's file format (#20), shared by `scripts/assets/build-nature.ts`
 * and the runtime loader: a length-prefixed JSON header, then every LOD's
 * non-indexed triangles as float32 positions and an RGBA8 "paint" attribute:
 *
 *   r = shade along the source ramp (0 light … 255 dark)
 *   g = ramp: 0 foliage, 128 bark, 255 stone
 *   b = sway weight (0 rooted … 255 canopy tip)
 *
 * The scatter material maps (ramp, shade) onto the ART_BIBLE palette, tinted
 * per instance, so the kit carries no textures and shares one material.
 */

export type KitKind = 'tree' | 'bush' | 'rock';

export interface KitLod {
  /** First vertex in the shared arrays. */
  start: number;
  /** Vertex count (a multiple of 3). */
  count: number;
}

export interface KitAsset {
  id: string;
  kind: KitKind;
  /** Height above the pivot (m). */
  height: number;
  /** Largest horizontal reach from the pivot (m). */
  radius: number;
  /** LOD0 full, LOD1 simplified, LOD2 far proxy. */
  lods: KitLod[];
}

export interface KitHeader {
  version: 1;
  vertices: number;
  assets: KitAsset[];
}

export const KIT_PATH = 'assets/models/nature/kit.bin';

export const RAMP_FOLIAGE = 0;
export const RAMP_BARK = 128;
export const RAMP_STONE = 255;

export interface KitData {
  header: KitHeader;
  positions: Float32Array;
  paint: Uint8Array;
}

export function encodeKit(header: KitHeader, positions: Float32Array, paint: Uint8Array): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(header));
  // Pad the header so the float data starts 4-byte aligned.
  const headerBytes = 4 + json.length;
  const pad = (4 - (headerBytes % 4)) % 4;
  const out = new Uint8Array(headerBytes + pad + positions.byteLength + paint.byteLength);
  new DataView(out.buffer).setUint32(0, json.length + pad, true);
  out.set(json, 4);
  out.fill(0x20, 4 + json.length, headerBytes + pad);
  out.set(new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength), headerBytes + pad);
  out.set(paint, headerBytes + pad + positions.byteLength);
  return out;
}

export function decodeKit(buffer: ArrayBuffer): KitData {
  const view = new DataView(buffer);
  const length = view.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as KitHeader;
  if (header.version !== 1) throw new Error(`nature kit: unsupported version ${String(header.version)}`);
  const base = 4 + length;
  const positions = new Float32Array(buffer, base, header.vertices * 3);
  const paint = new Uint8Array(buffer, base + header.vertices * 12, header.vertices * 4);
  return { header, positions, paint };
}
