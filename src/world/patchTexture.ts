import * as THREE from 'three';

/**
 * Sends only the changed rectangle of a data texture to the card (#245). three's own update ranges send one row a call and
 * hand the whole array over each time: harmless in Chromium, but Firefox copies all of it, 8 MB a frame in a fight, and
 * its frames went from 12 to 55 ms. Queued with `patchTexture`, sent by `flushPatches` before the frame is drawn.
 */
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** More pieces than this of one texture are sent as one. */
const MOST = 4;
const queued = new Map<THREE.DataTexture, Rect[]>();
const _region = new THREE.Box2();
const _at = new THREE.Vector2();

type Pixels = Uint8Array | Float32Array | Uint16Array;
/** One packed carrier per kind of number; never bound itself, only read by `copyTextureToTexture`. */
const carriers = new Map<string, { texture: THREE.DataTexture; pixels: Pixels }>();

const area = (r: Rect): number => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);

function join(a: Rect, b: Rect): void {
  a.x0 = Math.min(a.x0, b.x0);
  a.y0 = Math.min(a.y0, b.y0);
  a.x1 = Math.max(a.x1, b.x1);
  a.y1 = Math.max(a.y1, b.y1);
}

/** Texels x0…x1, y0…y1 (inclusive) of a four-channel texture have changed. */
export function patchTexture(texture: THREE.DataTexture, x0: number, y0: number, x1: number, y1: number): void {
  let list = queued.get(texture);
  if (!list) queued.set(texture, (list = []));
  const fresh: Rect = { x0, y0, x1, y1 };
  for (const r of list) {
    const both: Rect = { ...r };
    join(both, fresh);
    if (area(both) > (area(r) + area(fresh)) * 1.25) continue;
    join(r, fresh);
    return;
  }
  list.push(fresh);
  if (list.length <= MOST) return;
  for (let i = 1; i < list.length; i++) join(list[0], list[i]);
  list.length = 1;
}

/** The rectangle, packed row on row, four numbers a texel. */
export function packRect(from: Pixels, width: number, r: Rect, into: Pixels): void {
  const w = (r.x1 - r.x0 + 1) * 4;
  for (let y = r.y0, o = 0; y <= r.y1; y++, o += w) {
    const start = (y * width + r.x0) * 4;
    into.set(from.subarray(start, start + w), o);
  }
}

/** The texture is gone. */
export function dropPatches(texture: THREE.DataTexture): void {
  queued.delete(texture);
}

export function pendingPatches(texture: THREE.DataTexture): readonly Rect[] {
  return queued.get(texture) ?? [];
}

export function flushPatches(renderer: THREE.WebGLRenderer): void {
  if (queued.size === 0) return;
  for (const [texture, list] of queued) {
    const from = texture.image.data as unknown as Pixels;
    const width = texture.image.width;
    for (const r of list) {
      const w = r.x1 - r.x0 + 1;
      const h = r.y1 - r.y0 + 1;
      const kind = from.constructor as { new (n: number): Pixels; name: string };
      let carrier = carriers.get(kind.name);
      if (!carrier || carrier.pixels.length < w * h * 4) {
        const pixels = new kind(Math.max(w * h * 4, 64 * 64 * 4));
        carrier = { texture: new THREE.DataTexture(pixels as never, 1, 1), pixels };
        carriers.set(kind.name, carrier);
      }
      packRect(from, width, r, carrier.pixels);
      carrier.texture.image = { data: carrier.pixels.subarray(0, w * h * 4) as never, width: w, height: h };
      _region.min.set(0, 0);
      _region.max.set(w, h);
      renderer.copyTextureToTexture(carrier.texture, texture, _region, _at.set(r.x0, r.y0));
    }
  }
  queued.clear();
}
