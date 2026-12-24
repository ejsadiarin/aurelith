/**
 * Creatures (#140): animal bodies and clips of Mesh2Motion (CC0) →
 * public/assets/models/creatures/<kind>.glb.
 *
 *   git clone https://github.com/Mesh2Motion/mesh2motion-app, copy static/assets/{bird,fox,horse,shark}
 *   to .cache/assets-src/mesh2motion/   (see issue #140 for the commit)
 *   npx tsx scripts/assets/build-creatures.ts [kind…]
 *
 * One body and the clips the game plays on one skeleton. `groom.ts` reshapes
 * and rounds the body and marks where each pigment lies; the colours are the
 * game's (`COATS`), so one fox is red, white or a pale spirit.
 */
import { mkdirSync, statSync } from 'node:fs';
import { Document, type Animation, type Node } from '@gltf-transform/core';
import { dedup, meshopt, prune, resample, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { groom, STYLES } from './groom';
import { createIO } from './io';
import { SCULPTED, type Sculpted } from './sculpted';

const SRC = '.cache/assets-src/mesh2motion';
const OUT = 'public/assets/models/creatures';

interface Kind {
  body: string;
  clips: Record<string, string>;
  /** Source colours, by key. A vertex takes the nearest. */
  keys: string[];
}

const BIRD = { idle: 'idle', walk: 'walk', hop: 'hop', rise: 'take-off', flap: 'flap', glide: 'glide', land: 'land' };
const FOX = { idle: 'idle', alert: 'idle-alert', walk: 'walk', trot: 'trot', run: 'run', sit: 'sit', sleep: 'sleep', scratch: 'scratch-ear', bow: 'play-bow', shake: 'shake-off' };

const FOX_KEYS = ['db8729', '533410', 'fffaf2', '252525', '433f1e'];

export const KINDS: Record<string, Kind> = {
  gull: { body: 'bird/variations/seagull', clips: BIRD, keys: ['e5e5e5', 'f8b83c', 'bfbfbf', '000000', 'f36e35', '616161', '8d5109'] },
  eagle: { body: 'bird/variations/eagle', clips: { flap: 'flap', glide: 'glide' }, keys: ['67001f', 'e5e5e5', 'e18313', 'f8b83c', 'f27b68', '000000'] },
  fox: { body: 'fox/variations/base', clips: FOX, keys: FOX_KEYS },
  // Their own bodies are cartoons; these are sculpted from the fox (groom.ts).
  cat: { body: 'fox/variations/base', clips: FOX, keys: FOX_KEYS },
  dog: { body: 'fox/variations/base', clips: FOX, keys: FOX_KEYS },
  wolf: { body: 'fox/variations/base', clips: { ...FOX, howl: 'howl' }, keys: FOX_KEYS },
  deer: { body: 'horse/model', clips: { idle: 'idle', graze: 'eating', walk: 'walk', run: 'run' }, keys: ['8d5109'] },
  doe: { body: 'horse/model', clips: { idle: 'idle', graze: 'eating', walk: 'walk', run: 'run' }, keys: ['8d5109'] },
  whale: { body: 'shark/variations/whale', clips: { flap: 'swim-vertical', glide: 'swim-vertical' }, keys: ['000000'] },
  horse: { body: 'horse/model', clips: { idle: 'idle', graze: 'eating', walk: 'walk', trot: 'trot', run: 'run', rear: 'rear' }, keys: ['8d5109', 'ffb963', '000000', 'e1c37d', '543005', 'b3162b', 'd7604d'] },
};

const rgb = (hex: string): number[] => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));

async function build(name: string, kind: Kind): Promise<void> {
  const io = await createIO();
  const doc = await io.read(`${SRC}/${kind.body}.glb`);
  const root = doc.getRoot();
  root.listAnimations().forEach((a) => a.dispose());
  const buffer = root.listBuffers()[0];
  const nodes = new Map<string, Node>(root.listNodes().map((n) => [n.getName(), n]));

  // The palette as a key per vertex, then the groomer's work.
  const palette = kind.keys.map(rgb);
  const skin = root.listSkins()[0];
  const bones = skin.listJoints().map((b) => b.getName());
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0');
    const image = p.getMaterial()?.getBaseColorTexture()?.getImage();
    const count = p.getAttribute('POSITION')!.getCount();
    const keys = new Uint8Array(count);
    if (uv && image) {
      const { data, info } = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < count; i++) {
        const [u, v] = uv.getElement(i, []);
        const x = Math.min(info.width - 1, Math.floor((((u % 1) + 1) % 1) * info.width));
        const y = Math.min(info.height - 1, Math.floor((((v % 1) + 1) % 1) * info.height));
        const o = (y * info.width + x) * info.channels;
        let near = Infinity;
        palette.forEach((k, j) => {
          const d = (k[0] - data[o]) ** 2 + (k[1] - data[o + 1]) ** 2 + (k[2] - data[o + 2]) ** 2;
          if (d < near) [near, keys[i]] = [d, j];
        });
      }
    }
    const all = (semantic: string, size: number): number[] => {
      const a = p.getAttribute(semantic)!;
      return Array.from({ length: count }, (_, i) => a.getElement(i, []).slice(0, size)).flat();
    };
    const body = groom({ positions: all('POSITION', 3), index: p.getIndices()!.getArray()!, joints: all('JOINTS_0', 4), weights: all('WEIGHTS_0', 4), keys, bones }, STYLES[name]);
    for (const semantic of p.listSemantics()) p.setAttribute(semantic, null);
    const put = (semantic: string, type: 'VEC3' | 'VEC4', array: Float32Array | Uint8Array, normalized = false): void => {
      p.setAttribute(semantic, doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setNormalized(normalized).setBuffer(buffer));
    };
    put('POSITION', 'VEC3', body.positions);
    put('NORMAL', 'VEC3', body.normals);
    put('JOINTS_0', 'VEC4', body.joints);
    put('WEIGHTS_0', 'VEC4', body.weights);
    put('COLOR_0', 'VEC4', body.color, true);
    put('_GROOM', 'VEC4', body.groom, true);
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(body.index as Uint32Array<ArrayBuffer>).setBuffer(buffer));
    p.setMaterial(null);
  }

  // Clips live in files of their own, on the same bones.
  for (const [as, file] of Object.entries(kind.clips)) {
    const from = await io.read(`${SRC}/${kind.body.split('/')[0]}/animations/${file}.glb`);
    const source: Animation | undefined = from.getRoot().listAnimations()[0];
    if (!source) throw new Error(`${name}: no clip in ${file}`);
    const clip = doc.createAnimation(as);
    for (const channel of source.listChannels()) {
      const target = nodes.get(channel.getTargetNode()?.getName() ?? '');
      const sampler = channel.getSampler();
      if (!target || !sampler || channel.getTargetPath() === 'scale') continue;
      const copy = (a: ReturnType<typeof sampler.getInput>): ReturnType<typeof doc.createAccessor> => doc.createAccessor().setType(a!.getType()).setArray(a!.getArray()!.slice()).setNormalized(a!.getNormalized()).setBuffer(buffer);
      const own = doc.createAnimationSampler().setInput(copy(sampler.getInput())).setOutput(copy(sampler.getOutput())).setInterpolation(sampler.getInterpolation());
      clip.addSampler(own).addChannel(doc.createAnimationChannel().setTargetNode(target).setTargetPath(channel.getTargetPath()).setSampler(own));
    }
  }
  await doc.transform(weld(), resample(), dedup(), prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = `${OUT}/${name}.glb`;
  await io.write(out, doc);
  const tris = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(`${name.padEnd(6)} ${tris} triangles, ${root.listAnimations().length} clips, ${(statSync(out).size / 1024).toFixed(0)} KB`);
}

/** A body of our own: its skeleton, mesh and written clips into the same kind of file. */
async function buildSculpted(name: string, made: Sculpted): Promise<void> {
  const io = await createIO();
  const doc = new Document();
  const buffer = doc.createBuffer();
  const put = (type: 'SCALAR' | 'VEC3' | 'VEC4' | 'MAT4', array: Float32Array | Uint8Array | Uint32Array, normalized = false): ReturnType<typeof doc.createAccessor> => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setNormalized(normalized).setBuffer(buffer);
  const at = new Map(made.bones.map((b) => [b.name, b.at]));
  const nodes = new Map<string, Node>();
  const skin = doc.createSkin();
  const scene = doc.createScene();
  const inverse: number[] = [];
  for (const b of made.bones) {
    const from = b.parent ? at.get(b.parent)! : [0, 0, 0];
    const node = doc.createNode(b.name).setTranslation([b.at[0] - from[0], b.at[1] - from[1], b.at[2] - from[2]]);
    nodes.set(b.name, node);
    skin.addJoint(node);
    if (b.parent) nodes.get(b.parent)!.addChild(node);
    else scene.addChild(node);
    inverse.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.at[0], -b.at[1], -b.at[2], 1);
  }
  skin.setInverseBindMatrices(put('MAT4', Float32Array.from(inverse)));
  const body = groom({ ...made.raw }, made.style);
  const p = doc.createPrimitive()
    .setAttribute('POSITION', put('VEC3', body.positions)).setAttribute('NORMAL', put('VEC3', body.normals))
    .setAttribute('JOINTS_0', put('VEC4', body.joints)).setAttribute('WEIGHTS_0', put('VEC4', body.weights))
    .setAttribute('COLOR_0', put('VEC4', body.color, true)).setAttribute('_GROOM', put('VEC4', body.groom, true))
    .setIndices(put('SCALAR', body.index));
  scene.addChild(doc.createNode('body-mesh').setMesh(doc.createMesh(name).addPrimitive(p)).setSkin(skin));
  for (const [as, clip] of Object.entries(made.clips)) {
    const frames = Math.max(8, Math.round(clip.seconds * 24));
    const times = put('SCALAR', Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * clip.seconds));
    const poses = Array.from({ length: frames + 1 }, (_, i) => clip.pose((i / frames) * clip.seconds));
    const animation = doc.createAnimation(as);
    const channel = (bone: string, path: 'rotation' | 'translation' | 'scale', type: 'VEC3' | 'VEC4', values: number[]): void => {
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(put(type, Float32Array.from(values))).setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(nodes.get(bone)!).setTargetPath(path).setSampler(sampler));
    };
    // Every bone in every clip: what one leaves alone must not keep what the last one did.
    for (const b of made.bones) {
      const rest = nodes.get(b.name)!.getTranslation();
      channel(b.name, 'rotation', 'VEC4', poses.flatMap((q) => {
        const [x, y, z] = (q[b.name]?.r ?? [0, 0, 0]).map((v) => v / 2);
        const [cx, cy, cz, sx, sy, sz] = [Math.cos(x), Math.cos(y), Math.cos(z), Math.sin(x), Math.sin(y), Math.sin(z)];
        return [sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz + sx * sy * cz, cx * cy * cz - sx * sy * sz];
      }));
      if (poses.some((q) => q[b.name]?.m)) channel(b.name, 'translation', 'VEC3', poses.flatMap((q) => rest.map((v, k) => v + (q[b.name]?.m?.[k] ?? 0))));
      if (Object.values(made.clips).some((c) => c.pose(0)[b.name]?.s !== undefined)) channel(b.name, 'scale', 'VEC3', poses.flatMap((q) => Array<number>(3).fill(q[b.name]?.s ?? 1)));
      if (!poses.some((q) => q[b.name]?.m) && Object.values(made.clips).some((c) => c.pose(0)[b.name]?.m)) channel(b.name, 'translation', 'VEC3', poses.flatMap(() => [...rest]));
    }
  }
  await doc.transform(resample(), dedup(), prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = `${OUT}/${name}.glb`;
  await io.write(out, doc);
  console.log(`${name.padEnd(9)} ${body.index.length / 3} triangles, ${Object.keys(made.clips).length} clips, ${(statSync(out).size / 1024).toFixed(0)} KB; ${Object.entries(made.speeds).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')} m/s at size 1`);
}

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
for (const [name, kind] of Object.entries(KINDS)) if (!only.length || only.includes(name)) await build(name, kind);
for (const [name, make] of Object.entries(SCULPTED)) if (!only.length || only.includes(name)) await buildSculpted(name, make());
