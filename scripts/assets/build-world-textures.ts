/** Packs the painted sources (assets-src/textures/world) for the game: public/assets/world/*.webp. */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const OUT = 'public/assets/world';
mkdirSync(OUT, { recursive: true });
for (const [name, quality, alphaQuality] of [['clouds', 90, 95], ['sprays', 92, 95], ['strokes', 90, 90]] as const) {
  // `exact`: colour under transparent texels is data (bled out for the mip levels).
  const info = await sharp(`assets-src/textures/world/${name}.png`).webp({ quality, alphaQuality, exact: true, effort: 5 }).toFile(`${OUT}/${name}.webp`);
  console.log(`${name}.webp ${info.width}×${info.height} ${(info.size / 1024).toFixed(0)} KB`);
}
