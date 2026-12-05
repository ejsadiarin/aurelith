/**
 * Terrain splat layers (#18): pack six CC0 ambientCG 1K sets into two
 * vertical-strip WebPs (layer i = rows i·S…(i+1)·S) plus their mean linear
 * luminance, which the shader uses to keep the photo detail around 1.0.
 *
 *   npm run assets:terrain        # sources in .cache/assets-src/terrain/<id>/
 *
 * Fetch the sources first (CC0, no login):
 *   curl -L -o .cache/assets-src/terrain/<id>.zip "https://ambientcg.com/get?file=<id>_1K-JPG.zip"
 *
 * KTX2 needs `toktx`, which isn't available here; WebP is the #4 pipeline's
 * documented fallback. The runtime decodes the strips into array textures.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** Layer order matches TerrainTextures.LAYER. */
export const TERRAIN_LAYERS = [
  { id: 'Grass004', role: 'meadow grass' },
  { id: 'Grass005', role: 'dry grass' },
  { id: 'Ground102', role: 'dirt path' },
  { id: 'Rock030', role: 'rock' },
  { id: 'Ground080', role: 'sand / riverbank' },
  { id: 'Ground106', role: 'fresh earth' },
] as const;

const SRC = '.cache/assets-src/terrain';
const OUT = 'public/assets/terrain';
const SIZE = Number(process.env.TERRAIN_TEX_SIZE ?? 1024);

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

async function strip(kind: 'Color' | 'NormalGL', size: number): Promise<{ buffer: Buffer; means: number[] }> {
  const tiles: Buffer[] = [];
  const means: number[] = [];
  for (const layer of TERRAIN_LAYERS) {
    const file = `${SRC}/${layer.id}/${layer.id}_1K-JPG_${kind}.jpg`;
    const { data, info } = await sharp(file).resize(size, size, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    tiles.push(data);
    if (kind === 'Color') {
      let sum = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        sum += 0.299 * srgbToLinear(data[i]) + 0.587 * srgbToLinear(data[i + 1]) + 0.114 * srgbToLinear(data[i + 2]);
      }
      means.push(Number((sum / (data.length / info.channels)).toFixed(4)));
    }
  }
  const raw = Buffer.concat(tiles);
  const buffer = await sharp(raw, { raw: { width: size, height: size * TERRAIN_LAYERS.length, channels: 3 } })
    .webp({ quality: kind === 'Color' ? 80 : 88, effort: 5 })
    .toBuffer();
  return { buffer, means };
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const albedo = await strip('Color', SIZE);
  // Normals are a subtle perturbation: half resolution is plenty.
  const normal = await strip('NormalGL', SIZE / 2);
  writeFileSync(`${OUT}/terrain-albedo.webp`, albedo.buffer);
  writeFileSync(`${OUT}/terrain-normal.webp`, normal.buffer);
  const meta = {
    size: SIZE,
    normalSize: SIZE / 2,
    layers: TERRAIN_LAYERS.map((layer, i) => ({ ...layer, mean: albedo.means[i] })),
    license: 'CC0 1.0 (ambientCG)',
  };
  writeFileSync(`${OUT}/terrain-layers.json`, `${JSON.stringify(meta, null, 2)}\n`);
  console.log(
    `terrain-albedo.webp ${(albedo.buffer.length / 1024).toFixed(0)} KB · terrain-normal.webp ${(normal.buffer.length / 1024).toFixed(0)} KB · means ${albedo.means.join(', ')}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
