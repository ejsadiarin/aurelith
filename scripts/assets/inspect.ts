/**
 * Print what is inside a glTF/glb (#4) so agents can pick assets quickly:
 * size, meshes/triangles, materials, textures, skins/bones, animation clips.
 *
 *   npx tsx scripts/assets/inspect.ts path/to/model.glb [--json]
 */
import { statSync } from 'node:fs';
import { createIO } from './io';

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: inspect.ts <model.glb> [--json]');
    process.exit(1);
  }
  const io = await createIO();
  const doc = await io.read(file);
  const root = doc.getRoot();
  let triangles = 0;
  let vertices = 0;
  const meshes = root.listMeshes().map((mesh) => {
    let tris = 0;
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      const position = prim.getAttribute('POSITION');
      const count = indices ? indices.getCount() : (position?.getCount() ?? 0);
      tris += Math.floor(count / 3);
      vertices += position?.getCount() ?? 0;
    }
    triangles += tris;
    return { name: mesh.getName(), primitives: mesh.listPrimitives().length, triangles: tris };
  });
  const report = {
    file,
    bytes: statSync(file).size,
    triangles,
    vertices,
    meshes,
    materials: root.listMaterials().map((m) => ({
      name: m.getName(),
      baseColor: m.getBaseColorFactor().map((v) => +v.toFixed(3)),
      texture: m.getBaseColorTexture()?.getURI() || m.getBaseColorTexture()?.getName() || null,
    })),
    textures: root.listTextures().map((t) => ({
      name: t.getName() || t.getURI(),
      mime: t.getMimeType(),
      size: t.getSize(),
      bytes: t.getImage()?.byteLength ?? 0,
    })),
    skins: root.listSkins().map((s) => ({ name: s.getName(), joints: s.listJoints().length })),
    animations: root.listAnimations().map((a) => {
      let duration = 0;
      for (const sampler of a.listSamplers()) {
        const input = sampler.getInput();
        if (input) duration = Math.max(duration, input.getMax([0])[0]);
      }
      return { name: a.getName(), channels: a.listChannels().length, duration: +duration.toFixed(2) };
    }),
    extensions: root.listExtensionsUsed().map((e) => e.extensionName),
  };
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(`${report.file}  ${(report.bytes / 1024).toFixed(0)} KB`);
  console.log(`  ${report.triangles} triangles · ${report.vertices} vertices · ${report.meshes.length} meshes`);
  console.log(`  materials: ${report.materials.map((m) => m.name).join(', ') || '—'}`);
  console.log(
    `  textures: ${report.textures.map((t) => `${t.name} ${t.mime} ${t.size?.join('×')} ${(t.bytes / 1024).toFixed(0)}KB`).join(', ') || '—'}`,
  );
  console.log(`  skins: ${report.skins.map((s) => `${s.name} (${s.joints} joints)`).join(', ') || '—'}`);
  console.log(`  animations (${report.animations.length}): ${report.animations.map((a) => `${a.name} ${a.duration}s`).join(', ') || '—'}`);
  console.log(`  extensions: ${report.extensions.join(', ') || '—'}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
