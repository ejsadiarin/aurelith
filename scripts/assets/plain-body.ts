/** A VRM of ours as a plain GLB with PNG textures, for Blender (concept pictures): npx tsx scripts/assets/plain-body.ts <in.vrm> <out.glb> */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const [from, to] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(from);
for (const t of doc.getRoot().listTextures()) {
  t.setImage(new Uint8Array(await sharp(t.getImage()!).png().toBuffer())).setMimeType('image/png');
}
await doc.transform(dequantize());
for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|webp|quantization/i.test(e.extensionName)) e.dispose();
await io.write(to, doc);
