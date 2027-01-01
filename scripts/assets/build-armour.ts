/**
 * #295: suits of armour. Blender makes the plates and their pictures (assets-src/blender/armour/<suit>.py), this packs them:
 * a quantized, meshopt-packed GLB and three WebP pictures in public/assets/models/armour/.
 *   npx tsx scripts/assets/build-armour.ts [grey] [size of the pictures, 2048] [--packed: only pack what is there]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { dedup, meshopt, quantize, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { createIO } from './io';

const [suit = 'grey', size = '2048'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const RAW = resolve('.cache/armour', suit);
const OUT = `public/assets/models/armour/${suit}`;
mkdirSync('.cache/armour', { recursive: true });
mkdirSync('public/assets/models/armour', { recursive: true });
if (!process.argv.includes('--packed')) {
  const log = execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', `assets-src/blender/armour/${suit}.py`, '--', RAW, size], { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
  console.log(log.split('\n').filter((l) => /texels|triangles/.test(l)).join('\n'));
}
await MeshoptEncoder.ready;
const io = await createIO();
const doc = await io.read(`${RAW}.glb`);
await doc.transform(dedup(), weld(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
await io.write(`${OUT}.glb`, doc);
// Normals hold on to their fine lines: their colours are not thinned out, and little is lost.
for (const [what, options] of [['color', { quality: 86, smartSubsample: true }], ['normal', { quality: 92, smartSubsample: true }], ['orm', { quality: 84, smartSubsample: true }]] as const) await sharp(`${RAW}-${what}.png`).webp({ ...options, effort: 6 }).toFile(`${OUT}-${what}.webp`);
for (const f of ['.glb', '-color.webp', '-normal.webp', '-orm.webp']) console.log(`${OUT}${f} ${(statSync(OUT + f).size / 1024).toFixed(0)} KB`);
