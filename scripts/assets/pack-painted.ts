/**
 * Pack a character built from model sheets (assets-src/characters) for the game: npx tsx scripts/assets/pack-painted.ts <in.vrm> <hero>
 * → public/assets/models/vrm/<hero>.vrm, and <hero>-warrior.webp, <hero>-ranger.webp: her clothes in the other colours. Where the builder
 *   painted other colours itself (<in>.<dye>.png beside the model), those are packed instead.
 *
 * The same picture and the same shapes, smaller: quantized normals and weights, meshopt buffers, a WebP sheet, and only the
 * morph targets an expression uses. Triangles go where neither the outline nor the paint would move by a hair's breadth.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { parseGlb, readAccessor, Writer } from './build-vrm';

const [from, hero] = process.argv.slice(2);
const DIR = 'public/assets/models/vrm';
/** #155: a part of a created hero (scripts/assets/build-created.ts). Its garments share one number of triangles; there are no other colours. */
const CREATED = hero.startsWith('created/');
const CLOTHES = 12500;

/** How many triangles each material may keep, and how far its surface may move, m: the game allows a hero 45,000 with a weapon in hand. */
const WARDROBE: Record<string, Array<[RegExp, number, number]>> = {
  field: [[/Liner/, 2900, 0.006], [/HAIR/, 9000, 0.002], [/Skin_SKIN/, 4300, 0.001], [/_CLOTH/, 12300, 0.002]],
  town: [[/Liner/, 5000, 0.006], [/HAIR/, 8700, 0.002], [/Skin_SKIN/, 4300, 0.001], [/_CLOTH/, 10500, 0.002]],
  // Elian from his sheets (elian.py): steel on his shoulders, skirts and a cape whose linings keep every triangle.
  elian: [[/Liner/, 4000, 0.006], [/HAIR/, 8300, 0.0025], [/Skin_SKIN/, 3600, 0.0015], [/Steel/, 1400, 0.0012], [/Gold/, 300, 0.002], [/_CLOTH/, 9000, 0.0025]],
  // Darius (king.py): plate on plate. He is met, not played, but keeps to the same number.
  king: [[/Liner/, 1500, 0.006], [/Painted_HAIR/, 9500, 0.003], [/Skin_SKIN/, 600, 0.002], [/RegalCrown/, 3000, 0.0012], [/RegalRobe/, 1500, 0.004], [/RegalMantle/, 2200, 0.003], [/Gold/, 900, 0.002], [/White/, 260, 0.003], [/Crimson/, 600, 0.004], [/Steel/, 9600, 0.0022], [/_CLOTH/, 4500, 0.003]],
  // Sebastian (sebastian.py) stands beside the throne and is never played: half of a hero.
  sebastian: [[/Liner/, 900, 0.02], [/Painted_HAIR/, 6000, 0.012], [/Skin_SKIN/, 400, 0.02], [/Wire/, 1000, 0.0012], [/Cool_CLOTH/, 9500, 0.0035], [/Cloth_CLOTH/, 2600, 0.008], [/_CLOTH/, 2000, 0.008]],
  // Borin (smith.py) at his forge, met face to face: most of it is his beard.
  smith: [[/Liner/, 1100, 0.02], [/Painted_HAIR/, 13500, 0.003], [/Skin_SKIN/, 2600, 0.003], [/Brass/, 2300, 0.0012], [/Hide_CLOTH/, 6500, 0.0035], [/Pale_CLOTH/, 4500, 0.004], [/_CLOTH/, 1500, 0.006]],
  ritual: [[/Liner/, 4000, 0.006], [/HAIR/, 8200, 0.002], [/Skin_SKIN/, 4200, 0.001], [/_CLOTH/, 11000, 0.002]],
};
const BUDGET: Array<[RegExp, number, number]> = [
  // A face is cut finer than its flat cheeks need (kit.rounder): what is left keeps its outline to a fifth of a millimetre.
  [/Face_SKIN/, 1700, 0.0002],
  // Behind all the rest: it may lose points along its edge too.
  [/Under_HAIR/, 900, 0.0025],
  ...(WARDROBE[hero.split('-')[1] ?? hero] ?? (hero.endsWith('-seaside')
  // More skin shows at the beach, bare feet with their toes, and there is less cloth.
  ? [[/Liner/, 4650, 0.006], [/HAIR/, 9950, 0.002], [/Skin_SKIN/, 7300, 0.003], [/Pale_CLOTH/, 3000, 0.003], [/_CLOTH/, 4300, 0.004]]
  : [[/Liner/, 2400, 0.006], [/HAIR/, 9950, 0.002], [/Skin_SKIN/, 4500, 0.001], [/_CLOTH/, 11500, 0.002]]))];

/** What the plum, the violets and the lavender become: hue of the plum, hue of the violets, how strong, how light. */
const DYES: Record<string, [number, number, number, number]> = { warrior: [354, 344, 1.0, 1.0], ranger: [152, 166, 0.72, 0.86] };

function dye(data: Uint8Array, [plum, violet, strong, light]: [number, number, number, number]): Uint8Array {
  const out = Uint8Array.from(data);
  for (let i = 0; i < out.length; i += 4) {
    const [r, g, b] = [out[i], out[i + 1], out[i + 2]];
    const v = Math.max(r, g, b);
    const c = v - Math.min(r, g, b);
    if (c < 6) continue;
    const h = (v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
    // Skin, hair and gold lie on the warm side and stay.
    const on = Math.min(Math.max((h - 236) / 10, 0), 1) * Math.min(Math.max((346 - h) / 8, 0), 1);
    if (on <= 0) continue;
    const k = Math.min(Math.max((h - 278) / 36, 0), 1);
    const to = (violet + (plum - violet) * k) / 60;
    const s = (c / v) * strong;
    const value = v * light;
    const f = (n: number): number => {
      const q = (n + to) % 6;
      return value - value * s * Math.max(0, Math.min(q, 4 - q, 1));
    };
    [f(5), f(3), f(1)].forEach((x, j) => (out[i + j] = Math.round(out[i + j] + (x - out[i + j]) * on)));
  }
  return out;
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const { json, bin } = parseGlb(await readFile(from));
const vrm = json.extensions.VRM;
const writer = new Writer();
const view = json.bufferViews[json.images[0].bufferView];
const picture = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);

const used: number[] = [];
for (const group of vrm.blendShapeMaster.blendShapeGroups) {
  group.binds = group.binds.filter((b: { weight: number }) => b.weight > 0);
  for (const bind of group.binds) if (!used.includes(bind.index)) used.push(bind.index);
}
for (const group of vrm.blendShapeMaster.blendShapeGroups) for (const bind of group.binds) bind.index = used.indexOf(bind.index);

let triangles = 0;
const count = (at: number): number => json.accessors[at].count / 3;
const cloth = json.meshes.flatMap((m: { primitives: any[] }) => m.primitives).filter((p: any) => /(?<!Liner)_CLOTH/.test(json.materials[p.material].name)).reduce((n: number, p: any) => n + count(p.indices), 0);
for (const mesh of json.meshes) {
  for (const primitive of mesh.primitives) {
    const read = (at: number): Float32Array => readAccessor(json, bin, at).array;
    const a = primitive.attributes;
    let index = Uint32Array.from(readAccessor(json, bin, primitive.indices).array);
    const material = json.materials[primitive.material];
    const was = index.length / 3;
    if (!primitive.targets?.length) {
      const [p, normal, uv] = [read(a.POSITION), read(a.NORMAL), read(a.TEXCOORD_0)];
      const extra = new Float32Array((p.length / 3) * 5);
      for (let i = 0; i < p.length / 3; i++) extra.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
      // What is seen from nearest, the strands before her face, stays as it was made.
      const still = new Uint8Array(p.length / 3);
      for (const [a0, a1, count] of (hero === 'king' ? [] : primitive.extras?.keep) ?? []) {
        if (count) {
          // A part with a number of its own is made simpler by itself first.
          const part = index.filter((_v, i) => index[i - (i % 3)] >= a0 && index[i - (i % 3)] < a1);
          const rest = index.filter((_v, i) => index[i - (i % 3)] < a0 || index[i - (i % 3)] >= a1);
          const [less] = MeshoptSimplifier.simplifyWithAttributes(part, p, 3, extra, 5, [0.3, 0.3, 0.3, 4, 4], null, count * 3, 0.004, ['LockBorder', 'ErrorAbsolute']);
          index = Uint32Array.from([...rest, ...less]);
        }
        still.fill(1, a0, a1);
      }
      delete primitive.extras;
      const [, most, move] = BUDGET.find(([name]) => name.test(material.name))!;
      [index] = MeshoptSimplifier.simplifyWithAttributes(index, p, 3, extra, 5, [0.15, 0.15, 0.15, 24, 24], still, Math.min(index.length / 3, CREATED && /(?<!Liner)_CLOTH/.test(material.name) ? Math.max(Math.round((CLOTHES * was) / cloth), 60) : most) * 3, move, /Under_HAIR/.test(material.name) ? ['ErrorAbsolute'] : ['LockBorder', 'ErrorAbsolute']);
    } else if (/Face_SKIN/.test(material.name)) {
      // Its expressions count as its shape: the eight that move it most go in beside its paint, in metres.
      const [p, normal, uv] = [read(a.POSITION), read(a.NORMAL), read(a.TEXCOORD_0)];
      const moves = used.map((t) => read(primitive.targets[t].POSITION)).map((d) => ({ d, far: d.reduce((m, x) => Math.max(m, Math.abs(x)), 0) }));
      const eight = moves.sort((x, y) => y.far - x.far).slice(0, 8).map((x) => x.d);
      const wide = 5 + eight.length * 3;
      const extra = new Float32Array((p.length / 3) * wide);
      for (let i = 0; i < p.length / 3; i++) extra.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], uv[i * 2], uv[i * 2 + 1], ...eight.flatMap((d) => [d[i * 3], d[i * 3 + 1], d[i * 3 + 2]])], i * wide);
      const [, most, move] = BUDGET.find(([name]) => name.test(material.name))!;
      [index] = MeshoptSimplifier.simplifyWithAttributes(index, p, 3, extra, wide, [0.002, 0.002, 0.002, 0.02, 0.02, ...eight.flatMap(() => [1, 1, 1])], null, Math.min(index.length / 3, most) * 3, move, ['LockBorder', 'ErrorAbsolute']);
    }
    console.log(`  ${material.name}: ${was} → ${index.length / 3}`);
    // Only the points that are still in use.
    const kept = [...new Set(index)];
    const at = new Map(kept.map((v, i) => [v, i]));
    index = index.map((v) => at.get(v)!);
    const n = kept.length;
    let order = Uint32Array.from(kept);
    // Cards that blend keep their order; the rest is laid out as the graphics card likes it.
    if (material.alphaMode !== 'BLEND') {
      const [remap] = MeshoptEncoder.reorderMesh(index, true, true);
      order = new Uint32Array(n);
      remap.forEach((to, i) => (order[to] = kept[i]));
    }
    const take = <T extends { [i: number]: number }>(all: ArrayLike<number>, size: number, into: T): T => {
      order.forEach((v, i) => {
        for (let c = 0; c < size; c++) into[i * size + c] = all[v * size + c];
      });
      return into;
    };
    const normal = read(a.NORMAL);
    const nq = new Int8Array(n * 4);
    const weights = read(a.WEIGHTS_0);
    const wq = new Uint16Array(n * 4);
    order.forEach((v, i) => {
      const l = Math.hypot(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) nq[i * 4 + c] = Math.round((normal[v * 3 + c] / l) * 127);
      const w = [0, 1, 2, 3].map((c) => weights[v * 4 + c]);
      const sum = w.reduce((x, y) => x + y, 0) || 1;
      const q = w.map((x) => Math.round((x / sum) * 65535));
      q[q.indexOf(Math.max(...q))] += 65535 - q.reduce((x, y) => x + y, 0);
      wq.set(q, i * 4);
    });
    const joints = readAccessor(json, bin, a.JOINTS_0).array as Uint16Array;
    if (joints.some((j) => j > 255)) throw new Error('a point follows a joint past the 256th');
    const targets = primitive.targets?.length ? used.map((t) => ({ POSITION: writer.accessor(take(read(primitive.targets[t].POSITION), 3, new Float32Array(n * 3)), 'VEC3', 5126, { bounds: true, float: 12 }) })) : undefined;
    primitive.attributes = {
      POSITION: writer.accessor(take(read(a.POSITION), 3, new Float32Array(n * 3)), 'VEC3', 5126, { bounds: true, float: 15 }),
      NORMAL: writer.accessor(nq, 'VEC3', 5120, { normalized: true, stride: 4 }),
      TEXCOORD_0: writer.accessor(take(read(a.TEXCOORD_0), 2, new Float32Array(n * 2)), 'VEC2', 5126, { float: 15 }),
      JOINTS_0: writer.accessor(take(joints, 4, new Uint8Array(n * 4)), 'VEC4', 5121),
      WEIGHTS_0: writer.accessor(wq, 'VEC4', 5123, { normalized: true }),
    };
    if (targets) primitive.targets = targets;
    primitive.indices = writer.accessor(n < 65536 ? Uint16Array.from(index) : index, 'SCALAR', n < 65536 ? 5123 : 5125, { indices: true });
    triangles += index.length / 3;
  }
  if (mesh.primitives[0].targets) mesh.extras = { targetNames: used.map((t) => `m${t}`) };
}
for (const skin of json.skins) skin.inverseBindMatrices = writer.accessor(readAccessor(json, bin, skin.inverseBindMatrices).array, 'MAT4', 5126);

const sheet = await sharp(picture).webp({ quality: 88, alphaQuality: 100, smartSubsample: true, effort: 5 }).toBuffer();
json.images = [{ name: 'sheet', mimeType: 'image/webp', bufferView: writer.raw(sheet) }];
json.textures = [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }];
json.extensionsUsed = ['KHR_materials_unlit', 'KHR_mesh_quantization', 'EXT_texture_webp', 'EXT_meshopt_compression', 'VRM'];
json.extensionsRequired = ['KHR_mesh_quantization', 'EXT_texture_webp', 'EXT_meshopt_compression'];
json.asset.extras = { source: 'assets-src/characters', license: 'CC0-1.0 (body)', built: 'scripts/assets/pack-painted.ts' };
const out = writer.finish(json);
await writeFile(`${DIR}/${hero}.vrm`, out);
console.log(`${hero}.vrm: ${out.length >> 10} KB (sheet ${sheet.length >> 10}) · ${triangles} triangles · ${used.length} morph targets`);

if (CREATED) process.exit(0);

const small = (image: sharp.Sharp): Promise<Buffer> => image.removeAlpha().webp({ quality: 84, smartSubsample: true }).toBuffer();
const painted = ['ivory', 'lagoon', 'coral', 'midnight', 'warrior', 'ranger'].filter((name) => existsSync(`${from}.${name}.png`));
const colours: Array<[string, () => Promise<Buffer>]> = painted.map((name) => [name, () => small(sharp(`${from}.${name}.png`).resize(2048, 2048))]);
// Elian's navy lies outside the hues the dyes turn: his builder paints his other colours (DYES=1).
if (!painted.length && !hero.startsWith('elian') && hero !== 'king' && hero !== 'smith') {
  const { data, info } = await sharp(picture).resize(2048, 2048).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (const [name, to] of Object.entries(DYES)) colours.push([name, () => small(sharp(dye(data, to), { raw: { width: info.width, height: info.height, channels: 4 } }))]);
}
await Promise.all(colours.map(async ([name, make]) => {
  const webp = await make();
  await writeFile(`${DIR}/${hero}-${name}.webp`, webp);
  console.log(`${hero}-${name}.webp: ${webp.length >> 10} KB`);
}));
