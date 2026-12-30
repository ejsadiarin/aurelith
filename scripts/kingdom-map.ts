/** The kingdom's plan seen from above (#264), drawn from its own numbers: npx tsx scripts/kingdom-map.ts → .shots/kingdom/map.jpg */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { inland } from '../src/world/atlas';
import { brookAt, GLOW_BROOK, VALLEY_LAYOUT } from '../src/world/Terrain';
import { faceOf, FACE, KINGDOM, kingdomPlan, LOT, SQUARES, VILLAGES } from '../src/world/kingdom/plan';

const [X0, X1, Z0, Z1, K] = [-2900, -440, -420, 1260, 1.15];
const [W, H] = [Math.round((X1 - X0) * K), Math.round((Z1 - Z0) * K)];
const g = VALLEY_LAYOUT.rawHeight;
const px = (x: number): string => ((x - X0) * K).toFixed(1);
const pz = (z: number): string => ((z - Z0) * K).toFixed(1);
const S = 4;
const land = Buffer.alloc(Math.ceil(W / S) * Math.ceil(H / S) * 3);
const cols = Math.ceil(W / S);
for (let j = 0; j < Math.ceil(H / S); j++) {
  for (let i = 0; i < cols; i++) {
    const [x, z] = [X0 + (i * S) / K, Z0 + (j * S) / K];
    const h = g(x, z);
    const wet = inland(x, z) < 0 || (brookAt(GLOW_BROOK, x, z, [0]) < 5 && z < 790);
    const lit = Math.max(-0.35, Math.min(0.35, (g(x + 4, z + 4) - h) * -0.08));
    const c = wet ? [96, 160, 190] : (h > 60 ? [205, 203, 196] : [140 + h * 1.3, 176 + h * 0.5, 108 + h * 1.6]).map((v) => v * (1 + lit));
    for (let k = 0; k < 3; k++) land[(j * cols + i) * 3 + k] = Math.max(0, Math.min(255, c[k]));
  }
}
const plan = kingdomPlan(g, 'ribs');
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
const paving = plan.paving.map((p) => 'r' in p ? `<circle cx="${px(p.x)}" cy="${pz(p.z)}" r="${p.r * K}" fill="#f1e8d2"/>`
  : `<polyline points="${p.pts.map(([x, z]) => `${px(x)},${pz(z)}`).join(' ')}" fill="none" stroke="${p.half > 5 ? '#f3d58a' : '#eee4cc'}" stroke-width="${p.half * 2 * K}" stroke-linejoin="round"/>`).join('');
const pools = plan.pools.map((p) => p.inner ? `<circle cx="${px(p.x)}" cy="${pz(p.z)}" r="${((p.r + p.inner) / 2) * K}" fill="none" stroke="#4f9dbd" stroke-width="${(p.r - p.inner) * K}"/>` : `<circle cx="${px(p.x)}" cy="${pz(p.z)}" r="${p.r * K}" fill="#4f9dbd"/>`);
const shapes = plan.blocks.filter((b) => b.w > 1.5 && b.d > 1).sort((a, b) => a.y + a.h - b.y - b.h).map((b) => b.shape === 'box' || b.shape === 'roof'
  ? `<rect x="${(-b.w / 2) * K}" y="${(-b.d / 2) * K}" width="${b.w * K}" height="${b.d * K}" transform="translate(${px(b.x)} ${pz(b.z)}) rotate(${(-b.yaw * 180) / Math.PI})" fill="${hex(b.tone)}" stroke="#2a2a33" stroke-width="${faceOf(b.tone) === FACE.plain ? 0 : 0.35}"/>`
  : `<circle cx="${px(b.x)}" cy="${pz(b.z)}" r="${(b.w / 2) * K}" fill="${hex(b.tone)}"/>`).join('');
const houses = plan.city.map((s) => s.name in LOT ? `<rect x="${(-LOT[s.name].w / 2) * K}" y="${-LOT[s.name].back * K}" width="${LOT[s.name].w * K}" height="${(LOT[s.name].front + LOT[s.name].back) * K}" transform="translate(${px(s.x)} ${pz(s.z)}) rotate(${(-s.yaw * 180) / Math.PI})" fill="${s.name === 'cd-noble' ? '#3f5596' : '#5f6f8c'}" stroke="#2a2a33" stroke-width="0.35"/>` : s.name.startsWith('cd-tree') ? `<circle cx="${px(s.x)}" cy="${pz(s.z)}" r="${2.2 * K}" fill="${s.name.endsWith('c') ? '#f0b7c6' : '#6fa04a'}"/>` : '').join('');
const label = (x: number, z: number, text: string, size = 26): string => `<text x="${px(x)}" y="${pz(z)}" font-size="${size}" text-anchor="middle" font-family="DejaVu Sans" font-weight="700" fill="#1b2030" stroke="#fffbe8" stroke-width="6" paint-order="stroke">${text}</text>`;
const { capital } = KINGDOM;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${paving}${pools[0]}${shapes}${houses}${pools.slice(1).join('')}
${label(-580, 520, 'New bridge', 22)}${label(-790, 640, 'Highbell: the gateway', 22)}${label(-880, 530, 'First view', 20)}${label(-1170, 545, "King's Road", 22)}${label(capital.x, capital.z + 8, 'Royal castle', 30)}${label(capital.x, capital.z - capital.r - 22, 'THE CAPITAL', 40)}
${SQUARES.map((s) => label(s.at[0], s.at[1] + 5, s.name.replace("'", '&#39;'), 19)).join('')}${VILLAGES.map((v) => label(v.x, v.z - v.r - 14, v.name.replace("'", '&#39;'), 26)).join('')}
<rect x="${W - 330}" y="${H - 46}" width="${200 * K}" height="8" fill="#1b2030"/><text x="${W - 330}" y="${H - 54}" font-size="22" font-family="DejaVu Sans" fill="#1b2030">200 m</text></svg>`;
mkdirSync('.shots/kingdom', { recursive: true });
const base = await sharp(land, { raw: { width: cols, height: Math.ceil(H / S), channels: 3 } }).resize(W, H, { fit: 'fill' }).png().toBuffer();
await sharp(base).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toFile('.shots/kingdom/map.jpg');
console.log(`${plan.houses[0]} houses in the capital, ${plan.houses[1]} in the villages, ${plan.blocks.length} blocks`);
