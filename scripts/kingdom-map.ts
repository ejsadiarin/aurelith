/** The kingdom's plan seen from above (#264), drawn from its own numbers: npx tsx scripts/kingdom-map.ts → .shots/kingdom/map.jpg */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { inland } from '../src/world/atlas';
import { brookAt, GLOW_BROOK, VALLEY_LAYOUT } from '../src/world/Terrain';
import { KINGDOM, kingdomBlocks, SQUARES, STREETS } from '../src/world/kingdom/plan';

const [X0, X1, Z0, Z1, K] = [-1290, -470, 290, 750, 2.6];
const [W, H] = [Math.round((X1 - X0) * K), Math.round((Z1 - Z0) * K)];
const g = VALLEY_LAYOUT.rawHeight;
const px = (x: number): string => ((x - X0) * K).toFixed(1);
const pz = (z: number): string => ((z - Z0) * K).toFixed(1);
const S = 3;
const land = Buffer.alloc(Math.ceil(W / S) * Math.ceil(H / S) * 3);
const cols = Math.ceil(W / S);
for (let j = 0; j < Math.ceil(H / S); j++) {
  for (let i = 0; i < cols; i++) {
    const [x, z] = [X0 + (i * S) / K, Z0 + (j * S) / K];
    const h = g(x, z);
    const wet = inland(x, z) < 0 || (brookAt(GLOW_BROOK, x, z, [0]) < 5 && z < 740);
    const lit = Math.max(-0.35, Math.min(0.35, (g(x + 2, z + 2) - h) * -0.12));
    const c = wet ? [96, 160, 190] : [150 + h * 1.6, 178 + h * 0.8, 120 + h * 1.8].map((v) => v * (1 + lit));
    for (let k = 0; k < 3; k++) land[(j * cols + i) * 3 + k] = Math.max(0, Math.min(255, c[k]));
  }
}
const street = (pts: ReadonlyArray<readonly [number, number]>, half: number, tone: string): string =>
  `<polyline points="${pts.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ')}" fill="none" stroke="${tone}" stroke-width="${half * 2 * K}" stroke-linejoin="round" stroke-linecap="round"/>`;
const blocks = kingdomBlocks(g, (x, z) => brookAt(GLOW_BROOK, x, z, [0]), 'ribs').filter((b) => b.w > 1);
const houses = blocks.filter((b) => b.shape === 'roof' && b.w > 6).length;
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const shapes = blocks.sort((a, b) => a.y + a.h - b.y - b.h).map((b) => b.shape === 'box' || b.shape === 'roof'
  ? `<rect x="${(-b.w / 2) * K}" y="${(-b.d / 2) * K}" width="${b.w * K}" height="${b.d * K}" transform="translate(${px(b.x)} ${pz(b.z)}) rotate(${(-b.yaw * 180) / Math.PI})" fill="${hex(b.tone)}" stroke="#2a2a33" stroke-width=".6"/>`
  : `<circle cx="${px(b.x)}" cy="${pz(b.z)}" r="${(b.w / 2) * K}" fill="${hex(b.tone)}" stroke="#2a2a33" stroke-width=".6"/>`).join('');
const label = (x: number, z: number, text: string, size = 24): string => `<text x="${px(x)}" y="${pz(z)}" font-size="${size}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" fill="#1b2030" stroke="#fffbe8" stroke-width="6" paint-order="stroke">${text}</text>`;
const { way, crag } = KINGDOM;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
${STREETS.map((s) => street(s, 3.5, '#e8dfc8')).join('')}${SQUARES.map((q) => `<circle cx="${px(q.x)}" cy="${pz(q.z)}" r="${q.r * K}" fill="#efe6cf"/>`).join('')}${street(way.pts, way.half, '#f3d58a')}${shapes}
${label(-580, 532, 'New bridge, 160 m')}${label(-705, 622, 'Court')}${label(-812, 545, 'Highbell: the gateway', 22)}${label(-880, 600, 'First view', 22)}${label(-1030, 541, 'Market')}${label(-1108, 476, 'Five ranks', 22)}${label(-1010, 416, 'Lists')}${label(-1152, 582, 'Noble houses')}${label(-1010, 694, 'Harbour gate', 22)}${label(crag.x + 14, crag.z + 4, 'Royal castle', 26)}${label(-1068, 528, "King's Way", 20)}
<rect x="${W - 290}" y="${H - 46}" width="${100 * K}" height="8" fill="#1b2030"/><text x="${W - 290}" y="${H - 54}" font-size="22" font-family="DejaVu Sans" fill="#1b2030">100 m</text></svg>`;
mkdirSync('.shots/kingdom', { recursive: true });
const base = await sharp(land, { raw: { width: cols, height: Math.ceil(H / S), channels: 3 } }).resize(W, H, { fit: 'fill' }).png().toBuffer();
await sharp(base).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toFile('.shots/kingdom/map.jpg');
console.log(`${houses} houses, ${blocks.length} blocks`);
