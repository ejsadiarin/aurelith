/**
 * Build props from their Blender scripts:
 *
 *   npm run assets:blender -- crate      # one or more names; none = all
 *
 * assets-src/blender/props/<name>.py → headless Blender → raw GLB and preview
 * PNG in .cache/assets-src/blender/ (gitignored) → optimize.ts → the shipped
 * public/assets/models/props/<name>.glb. Fails when a model breaks its
 * triangle budget or has a part that isn't closed (the slicer needs closed
 * parts). Needs `blender` on PATH, or BLENDER=/path/to/blender.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createIO } from './io';

const SRC = 'assets-src/blender/props';
const RAW = '.cache/assets-src/blender';
const OUT = 'public/assets/models/props';

/** Triangle budgets (docs/ART_BIBLE.md); a prop not listed is `small`. */
const BUDGET = { small: 500, large: 3000, building: 12000 } as const;
const CLASS: Record<string, keyof typeof BUDGET> = { crate: 'small', sunshell: 'small', mooncap: 'large' };

/** Triangles, parts (`_PART`) and the parts that aren't closed, corners welded by position. */
async function audit(file: string): Promise<{ parts: number; triangles: number; open: number[] }> {
  const doc = await (await createIO()).read(file);
  let triangles = 0;
  const edges = new Map<number, Map<string, number>>();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute('POSITION')!;
      const part = prim.getAttribute('_PART');
      if (!part) throw new Error(`${file}: no _PART attribute`);
      const indices = prim.getIndices();
      const count = indices ? indices.getCount() : position.getCount();
      triangles += count / 3;
      for (let i = 0; i < count; i += 3) {
        const v = [0, 1, 2].map((k) => (indices ? indices.getScalar(i + k) : i + k));
        const id = Math.round(part.getScalar(v[0]));
        const own = edges.get(id) ?? new Map<string, number>();
        edges.set(id, own);
        const t = v.map((j) => position.getElement(j, []).map((c) => c.toFixed(5)).join());
        for (let e = 0; e < 3; e++) {
          const forward = t[e] < t[(e + 1) % 3];
          const edge = forward ? `${t[e]}|${t[(e + 1) % 3]}` : `${t[(e + 1) % 3]}|${t[e]}`;
          own.set(edge, (own.get(edge) ?? 0) + (forward ? 1 : -1));
        }
      }
    }
  }
  const open = [...edges].filter(([, own]) => [...own.values()].some((n) => n !== 0)).map(([id]) => id);
  return { parts: edges.size, triangles, open };
}

async function main(): Promise<void> {
  const blender = process.env.BLENDER ?? 'blender';
  const all = readdirSync(SRC).filter((f) => f.endsWith('.py')).map((f) => f.slice(0, -3));
  const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : all;
  mkdirSync(RAW, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  for (const name of names) {
    const script = `${SRC}/${name}.py`;
    if (!existsSync(script)) throw new Error(`${script} not found (have: ${all.join(', ')})`);
    const raw = resolve(RAW, `${name}.glb`);
    const preview = resolve(RAW, `${name}.png`);
    execFileSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', '--out', raw, '--preview', preview], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const dst = `${OUT}/${name}.glb`;
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', raw, dst], { stdio: 'inherit' });

    const { parts, triangles, open } = await audit(dst);
    const budget = BUDGET[CLASS[name] ?? 'small'];
    console.log(`${name}: ${parts} parts · ${triangles}/${budget} triangles · ${(statSync(dst).size / 1024).toFixed(1)} KB · preview ${preview}`);
    if (open.length > 0) throw new Error(`${name}: parts not closed after optimizing: ${open.join(', ')}`);
    if (triangles > budget) throw new Error(`${name}: over its ${budget}-triangle budget`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
