/**
 * Build the nine weapon models, the shield and the quiver from assets-src/blender/weapons/build.py:
 *
 *   node --import tsx scripts/assets/build-weapons.ts [names…] [--shots]     # no names = all
 *
 * Headless Blender → raw GLB in .cache/assets-src/weapons/ → optimize.ts →
 * public/assets/models/weapons/<family>.glb, then checks triangles, size and
 * material names and prints the bounds. `--shots` also renders each weapon to
 * .shots/weapons/ and, when all nine are built, lays out sheet.png.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { getBounds } from '@gltf-transform/functions';
import sharp from 'sharp';
import { createIO } from './io';

const FAMILIES = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
/** Worn beside a weapon, not held: the longsword's shield and the bow's quiver. */
const WORN = ['shield', 'quiver', 'kingsword', 'smithlong', 'smithkatana'];
const ALL = [...FAMILIES, ...WORN];
const MATERIALS = new Set(['steel', 'dark', 'gold', 'ivory', 'grip', 'accent', 'glow']);
const TRIANGLES = [3000, 9000] as const;
const MAX_KB = 400;
const RAW = '.cache/assets-src/weapons';
const OUT = 'public/assets/models/weapons';
const SHOTS = '.shots/weapons';

async function check(name: string): Promise<void> {
  const file = `${OUT}/${name}.glb`;
  const root = (await (await createIO()).read(file)).getRoot();
  let triangles = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) triangles += (prim.getIndices() ?? prim.getAttribute('POSITION')!).getCount() / 3;
  const materials = root.listMaterials().map((m) => m.getName()).sort();
  const { min, max } = getBounds(root.listScenes()[0]);
  const kb = statSync(file).size / 1024;
  const nodes = root.listNodes().filter((n) => n.getMesh()).map((n) => n.getName());
  const f = (v: number[]): string => v.map((c) => c.toFixed(3)).join(' ');
  console.log(`${name}: ${triangles} triangles · ${kb.toFixed(1)} KB · min ${f(min)} · max ${f(max)} · nodes ${nodes.join(', ')} · ${materials.join(', ')}`);
  const strange = materials.filter((m) => !MATERIALS.has(m));
  if (strange.length > 0) throw new Error(`${name}: unknown materials ${strange.join(', ')}`);
  if (triangles < TRIANGLES[0] || triangles > TRIANGLES[1]) throw new Error(`${name}: ${triangles} triangles, outside ${TRIANGLES.join('–')}`);
  if (kb > MAX_KB) throw new Error(`${name}: ${kb.toFixed(0)} KB, over ${MAX_KB}`);
}

/** Three by three: the whole weapon, its head close up in the corner. */
async function sheet(): Promise<void> {
  const cell = 720;
  const inset = 300;
  const layers: sharp.OverlayOptions[] = [];
  for (const [i, name] of FAMILIES.entries()) {
    const left = (i % 3) * cell;
    const top = Math.floor(i / 3) * cell;
    const label = Buffer.from(`<svg width="${cell}" height="60"><text x="24" y="42" font-family="sans-serif" font-size="28" fill="#33373f">${name}</text></svg>`);
    layers.push(
      { input: await sharp(`${SHOTS}/${name}.png`).resize(cell - 4, cell - 4).toBuffer(), left: left + 2, top: top + 2 },
      { input: await sharp(`${SHOTS}/${name}-near.png`).resize(inset, inset).extend({ top: 2, left: 2, background: '#ffffff' }).toBuffer(), left: left + cell - inset - 4, top: top + cell - inset - 4 },
      { input: label, left, top },
    );
  }
  await sharp({ create: { width: cell * 3, height: cell * 3, channels: 3, background: '#ffffff' } }).composite(layers).png().toFile(`${SHOTS}/sheet.png`);
  console.log(`sheet ${resolve(SHOTS, 'sheet.png')}`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const shots = argv.includes('--shots');
  const names = argv.filter((a) => !a.startsWith('--'));
  const unknown = names.filter((n) => !ALL.includes(n));
  if (unknown.length > 0) throw new Error(`unknown weapon ${unknown.join(', ')} (have: ${ALL.join(', ')})`);
  const list = names.length > 0 ? names : ALL;
  for (const dir of [RAW, OUT, SHOTS]) mkdirSync(dir, { recursive: true });
  execFileSync(
    process.env.BLENDER ?? 'blender',
    ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'assets-src/blender/weapons/build.py', '--', ...list, '--out', resolve(RAW), ...(shots ? ['--shots', resolve(SHOTS)] : [])],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  for (const name of list) {
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', `${RAW}/${name}.glb`, `${OUT}/${name}.glb`], { stdio: ['ignore', 'pipe', 'inherit'] });
    await check(name);
  }
  if (shots && FAMILIES.every((name) => list.includes(name))) await sheet();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
