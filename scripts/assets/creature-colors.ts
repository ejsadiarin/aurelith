/** The palette a Mesh2Motion body uses, by share of its triangles: npx tsx scripts/assets/creature-colors.ts <glb>… */
import sharp from 'sharp';
import { createIO } from './io';

const io = await createIO();
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const count = new Map<string, number>();
  let low = [9, 9, 9];
  let high = [-9, -9, -9];
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0');
    const at = p.getAttribute('POSITION')!;
    low = at.getMinNormalized([]).map((v, i) => Math.min(v, low[i]));
    high = at.getMaxNormalized([]).map((v, i) => Math.max(v, high[i]));
    const image = p.getMaterial()?.getBaseColorTexture()?.getImage();
    if (!uv || !image) continue;
    const { data, info } = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < uv.getCount(); i++) {
      const [u, v] = uv.getElement(i, []);
      const x = Math.min(info.width - 1, Math.floor((((u % 1) + 1) % 1) * info.width));
      const y = Math.min(info.height - 1, Math.floor((((v % 1) + 1) % 1) * info.height));
      const o = (y * info.width + x) * 3;
      const hex = [data[o], data[o + 1], data[o + 2]].map((c) => c.toString(16).padStart(2, '0')).join('');
      count.set(hex, (count.get(hex) ?? 0) + 1);
    }
  }
  console.log(file.split('mesh2motion/')[1], low.map((v) => v.toFixed(2)), high.map((v) => v.toFixed(2)), [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([h, n]) => `${h}:${n}`).join(' '), count.size, 'colours');
}
