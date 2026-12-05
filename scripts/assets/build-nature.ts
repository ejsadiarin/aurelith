/**
 * Bake the nature kit (#20) from KayKit Forest Nature Pack 1.0 (CC0):
 * trees, bushes and rocks → `public/assets/models/nature/kit.bin`.
 *
 * KayKit colours every model from one gradient atlas with three ramps
 * (foliage green, bark orange, stone grey; light at the top of each band).
 * Each triangle keeps only which ramp it used and how far down it sits, so
 * the game can repaint the kit in the ART_BIBLE palette with one material.
 * LOD1 and LOD2 are meshoptimizer simplifications (about 35 % and 8 %).
 *
 *   npx tsx scripts/assets/build-nature.ts [source dir]
 *   (source: .cache/assets-src/kaykit-forest/x/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf,
 *    fetched with scripts/assets/itch-download.ts https://kaylousberg.itch.io/kaykit-forest)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { createIO } from './io';
import {
  encodeKit,
  KIT_PATH,
  RAMP_BARK,
  RAMP_FOLIAGE,
  RAMP_STONE,
  type KitAsset,
  type KitHeader,
  type KitKind,
} from '../../src/world/scatter/kitFormat';

const SRC = process.argv[2] ?? '.cache/assets-src/kaykit-forest/x/KayKit_Forest_Nature_Pack_1.0_FREE/Assets/gltf';
const OUT = join('public', KIT_PATH);

/**
 * A curated set: every model is one instanced draw per LOD in the game, so
 * the kit stays small (21 models) while still giving each region variety.
 */
const SOURCES: Array<{ kind: KitKind; names: string[] }> = [
  {
    kind: 'tree',
    names: ['Tree_1_A', 'Tree_1_C', 'Tree_2_A', 'Tree_2_D', 'Tree_3_A', 'Tree_3_B', 'Tree_4_A', 'Tree_4_B', 'Tree_Bare_1_A', 'Tree_Bare_2_A'],
  },
  { kind: 'bush', names: ['Bush_1_A', 'Bush_1_E', 'Bush_2_D', 'Bush_3_A', 'Bush_4_D'] },
  { kind: 'rock', names: ['Rock_1_G', 'Rock_2_B', 'Rock_2_E', 'Rock_3_C', 'Rock_3_I', 'Rock_3_O'] },
];

interface Source {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/** Flatten every primitive of a file into one indexed, world-space mesh. */
async function readSource(file: string): Promise<Source> {
  const io = await createIO();
  const doc = await io.read(file);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const m = new Matrix4();
  const v = new Vector3();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    m.fromArray(node.getWorldMatrix());
    for (const prim of mesh.listPrimitives()) {
      const p = prim.getAttribute('POSITION');
      const t = prim.getAttribute('TEXCOORD_0');
      if (!p || !t) continue;
      const base = pos.length / 3;
      const pe: number[] = [];
      const te: number[] = [];
      for (let i = 0; i < p.getCount(); i++) {
        p.getElement(i, pe);
        t.getElement(i, te);
        v.set(pe[0], pe[1], pe[2]).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        uv.push(te[0], te[1]);
      }
      const ind = prim.getIndices();
      if (ind) for (let i = 0; i < ind.getCount(); i++) idx.push(base + ind.getScalar(i));
      else for (let i = 0; i < p.getCount(); i++) idx.push(base + i);
    }
  }
  return { positions: new Float32Array(pos), uvs: new Float32Array(uv), indices: new Uint32Array(idx) };
}

/** Atlas lookup: which ramp a UV falls in and how far down it (0 light … 1 dark). */
function rampOf(u: number, v: number): { ramp: number; shade: number } {
  const band = Math.min(3, Math.max(0, Math.floor(v * 4)));
  const shade = Math.min(1, Math.max(0, v * 4 - band));
  const ramp = band === 0 ? RAMP_FOLIAGE : band === 1 ? RAMP_BARK : RAMP_STONE;
  return { ramp, shade: u > 0.125 ? 0.5 : shade };
}

/** Bake non-indexed triangles with their paint (ramp, shade, sway) per face. */
function bake(src: Source, indices: Uint32Array, kind: KitKind, height: number, outPos: number[], outPaint: number[]): number {
  const { positions, uvs } = src;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    const u = (uvs[a * 2] + uvs[b * 2] + uvs[c * 2]) / 3;
    const w = (uvs[a * 2 + 1] + uvs[b * 2 + 1] + uvs[c * 2 + 1]) / 3;
    const { ramp, shade } = rampOf(u, w);
    for (const k of [a, b, c]) {
      const x = positions[k * 3];
      const y = positions[k * 3 + 1];
      const z = positions[k * 3 + 2];
      outPos.push(x, y, z);
      const h = Math.max(0, Math.min(1, y / Math.max(0.01, height)));
      const sway = kind === 'rock' ? 0 : ramp === RAMP_FOLIAGE ? Math.pow(h, 1.2) : Math.pow(h, 2) * 0.35;
      outPaint.push(Math.round(shade * 255), ramp, Math.round(sway * 255), 255);
    }
  }
  return indices.length;
}

async function main(): Promise<void> {
  await MeshoptSimplifier.ready;
  const outPos: number[] = [];
  const outPaint: number[] = [];
  const assets: KitAsset[] = [];
  for (const group of SOURCES) {
    for (const name of group.names) {
      const src = await readSource(join(SRC, `${name}_Color1.gltf`));
      let minY = Infinity;
      let maxY = -Infinity;
      let radius = 0;
      for (let i = 0; i < src.positions.length; i += 3) {
        minY = Math.min(minY, src.positions[i + 1]);
        maxY = Math.max(maxY, src.positions[i + 1]);
        radius = Math.max(radius, Math.hypot(src.positions[i], src.positions[i + 2]));
      }
      // Seat every model on its pivot.
      for (let i = 1; i < src.positions.length; i += 3) src.positions[i] -= minY;
      const height = maxY - minY;
      const lods = [];
      const targets = group.kind === 'rock' ? [1, 0.5, 0.25] : [1, 0.35, 0.08];
      for (const target of targets) {
        let indices = src.indices;
        if (target < 1) {
          const want = Math.max(12, Math.floor((src.indices.length * target) / 3) * 3);
          [indices] = MeshoptSimplifier.simplify(src.indices, src.positions, 3, want, 0.08, ['Prune']);
          if (indices.length < 12) [indices] = MeshoptSimplifier.simplifySloppy(src.indices, src.positions, 3, null, want, 0.2);
        }
        const start = outPos.length / 3;
        const count = bake(src, indices, group.kind, height, outPos, outPaint);
        lods.push({ start, count });
      }
      const id = name.toLowerCase().replace(/_/g, '-');
      assets.push({ id, kind: group.kind, height: +height.toFixed(3), radius: +radius.toFixed(3), lods });
      console.log(`${id.padEnd(16)} ${group.kind.padEnd(4)} h ${height.toFixed(2)} r ${radius.toFixed(2)} tris ${lods.map((l) => l.count / 3).join(' / ')}`);
    }
  }
  const header: KitHeader = { version: 1, vertices: outPos.length / 3, assets };
  const bytes = encodeKit(header, new Float32Array(outPos), new Uint8Array(outPaint));
  mkdirSync(join('public', 'assets/models/nature'), { recursive: true });
  writeFileSync(OUT, bytes);
  console.log(`nature kit: ${assets.length} assets, ${header.vertices} vertices, ${(bytes.length / 1024).toFixed(0)} KB → ${OUT}`);
}

void main();
