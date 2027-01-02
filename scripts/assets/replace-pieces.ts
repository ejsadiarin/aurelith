/**
 * Puts single pieces of a freshly built world file into the one the game has, and leaves everything else in it alone:
 *   npx tsx scripts/assets/replace-pieces.ts <raw.glb> <game.glb> <name or prefix*> …
 * For files whose scripts are ahead of the game: caldrath-castle.glb holds the royal hall, which caldrath_castle.py no longer makes (#282).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [raw, game, ...names] = process.argv.slice(2);
if (!raw || !game || !names.length) throw new Error('replace-pieces.ts <raw.glb> <game.glb> <name or prefix*> …');
const wanted = (name: string): boolean => names.some((n) => (n.endsWith('*') ? name.startsWith(n.slice(0, -1)) : name === n));

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const folder = mkdtempSync(join(tmpdir(), 'pieces-'));
try {
  // The new pieces alone, packed the way the game's file is.
  const part = await io.read(raw);
  for (const node of part.getRoot().listNodes()) if (!wanted(node.getName())) node.dispose();
  await part.transform(prune());
  const found = part.getRoot().listNodes().map((n) => n.getName());
  if (!found.length) throw new Error(`nothing in ${raw} is called ${names.join(', ')}`);
  await io.write(join(folder, 'raw.glb'), part);
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', join(folder, 'raw.glb'), join(folder, 'packed.glb')], { stdio: 'ignore' });

  const into = await io.read(game);
  const scene = into.getRoot().listScenes()[0];
  const before = into.getRoot().listNodes().length;
  for (const node of into.getRoot().listNodes()) if (found.includes(node.getName())) node.dispose();
  mergeDocuments(into, await io.read(join(folder, 'packed.glb')));
  for (const other of into.getRoot().listScenes().slice(1)) {
    for (const node of other.listChildren()) scene.addChild(node);
    other.dispose();
  }
  await into.transform(prune({ keepAttributes: true }), unpartition());
  into.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(game, into);
  console.log(`${found.length} pieces: ${found.join(', ')}\n${before} → ${into.getRoot().listNodes().length} nodes, ${game} ${statSync(game).size} bytes`);
} finally {
  rmSync(folder, { recursive: true });
}
