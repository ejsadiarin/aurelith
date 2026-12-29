import * as THREE from 'three';
import { WorldField } from './TerrainTextures';

/** Metres a side, metres a texel, and texels a block is filled by. */
const SPAN = 384;
const TEXEL = 0.75;
const BLOCK = 32;
const CELLS = SPAN / TEXEL;
const BLOCKS = CELLS / BLOCK;
const BLOCK_M = BLOCK * TEXEL;

/**
 * The fine path and water mask of an open world (#136): a square that goes
 * with the eye. The texture wraps, so walking on only fills the blocks that
 * come into reach, a few a frame.
 */
export class MaskWindow {
  readonly field = new WorldField(0, 0, SPAN, SPAN, TEXEL);
  /** Centre x, z, then where the window fades into the coarse mask (from, to; m). */
  readonly fade = new THREE.Vector4(0, 0, 138, 164);
  private readonly holds = new Int32Array(BLOCKS * BLOCKS * 2).fill(0x7fffffff);
  private readonly queue: Array<[number, number]> = [];
  private atX = Infinity;
  private atZ = Infinity;

  constructor(private readonly bake: (x: number, z: number, out: Uint8Array, at: number) => void) {
    this.field.texture.wrapS = this.field.texture.wrapT = THREE.RepeatWrapping;
  }

  update(x: number, z: number, all = false, perFrame = 3): void {
    this.fade.x = x;
    this.fade.y = z;
    const bx = Math.round(x / BLOCK_M);
    const bz = Math.round(z / BLOCK_M);
    if (bx !== this.atX || bz !== this.atZ) {
      this.atX = bx;
      this.atZ = bz;
      this.queue.length = 0;
      for (let j = bz - BLOCKS / 2; j < bz + BLOCKS / 2; j++) {
        for (let i = bx - BLOCKS / 2; i < bx + BLOCKS / 2; i++) {
          const k = this.slot(i, j) * 2;
          if (this.holds[k] !== i || this.holds[k + 1] !== j) this.queue.push([i, j]);
        }
      }
      const far = (b: [number, number]): number => Math.hypot((b[0] + 0.5) * BLOCK_M - x, (b[1] + 0.5) * BLOCK_M - z);
      this.queue.sort((a, b) => far(b) - far(a));
    }
    for (let n = all ? Infinity : perFrame; n > 0 && this.queue.length > 0; n--) this.fill(...this.queue.pop()!);
  }

  private slot(i: number, j: number): number {
    const wrap = (v: number): number => ((v % BLOCKS) + BLOCKS) % BLOCKS;
    return wrap(j) * BLOCKS + wrap(i);
  }

  private fill(i: number, j: number): void {
    const slot = this.slot(i, j);
    this.holds[slot * 2] = i;
    this.holds[slot * 2 + 1] = j;
    const column = (slot % BLOCKS) * BLOCK;
    const row = Math.floor(slot / BLOCKS) * BLOCK;
    const { data } = this.field;
    for (let r = 0; r < BLOCK; r++) {
      const at = ((row + r) * CELLS + column) * 4;
      data.fill(0, at, at + BLOCK * 4);
      for (let c = 0; c < BLOCK; c++) this.bake(i * BLOCK_M + (c + 0.5) * TEXEL, j * BLOCK_M + (r + 0.5) * TEXEL, data, at + c * 4);
    }
    this.field.commitRows(row, row + BLOCK - 1, column, column + BLOCK - 1);
  }

  dispose(): void {
    this.field.dispose();
  }
}
