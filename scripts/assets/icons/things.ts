/**
 * Pictures of things for the icon sheet: node --import tsx scripts/assets/icons/things.ts [names…]
 * Decodes the weapon models, then headless Blender (assets-src/blender/icons/render.py) renders them and the
 * worn things, food and finds to .cache/icons/. `build-icons.ts` calls `renderThings` for whatever is missing there;
 * delete .cache/icons (or name a thing here) after changing a model.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createIO } from '../io';

export const OUT = '.cache/icons';
export const WEAPONS = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
export const THINGS = [...WEAPONS, 'offhand', 'robe', 'circlet', 'charm', 'draught', 'fish', 'meat', 'apple', 'glass', 'shell', 'mooncap'];
/** Weapons that arts show, upright. */
export const IN_ARTS = ['katana', 'longsword', 'greataxe', 'spear'];

export async function renderThings(names: readonly string[]): Promise<void> {
  if (!names.length) return;
  mkdirSync(`${OUT}/glb`, { recursive: true });
  const io = await createIO();
  for (const name of names.filter((n) => WEAPONS.includes(n))) {
    const document = await io.read(`public/assets/models/weapons/${name}.glb`);
    // Blender reads neither meshopt nor quantized vertices.
    const { dequantize } = await import('@gltf-transform/functions');
    await document.transform(dequantize());
    for (const extension of document.getRoot().listExtensionsUsed()) if (/meshopt|quantization/i.test(extension.extensionName)) extension.dispose();
    await io.write(`${OUT}/glb/${name}.glb`, document);
  }
  execFileSync('blender', ['-b', '--factory-startup', '-P', 'assets-src/blender/icons/render.py', '--', ...names, '--glb', `${OUT}/glb`, '--out', OUT], { stdio: ['ignore', 'pipe', 'inherit'] });
}

export const missingThings = (): string[] => THINGS.filter((n) => !existsSync(`${OUT}/${n}.png`) || (IN_ARTS.includes(n) && !existsSync(`${OUT}/art-${n}.png`)));

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await renderThings(process.argv.length > 2 ? process.argv.slice(2) : THINGS);
