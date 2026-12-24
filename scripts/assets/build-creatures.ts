/**
 * Creatures (#140): animal bodies and clips of Mesh2Motion (CC0) →
 * public/assets/models/creatures/<kind>.glb.
 *
 *   git clone https://github.com/Mesh2Motion/mesh2motion-app, copy static/assets/{bird,fox,horse,shark}
 *   to .cache/assets-src/mesh2motion/   (see issue #140 for the commit)
 *   npx tsx scripts/assets/build-creatures.ts [kind…]
 *
 * One body and the clips the game plays on one skeleton. Their flat palette
 * becomes a number per vertex (COLOR_0.r = key / 255); `paints.ts` says what
 * colour each key wears, so one fox is red, white or a pale spirit.
 */
import { mkdirSync, statSync } from 'node:fs';
import type { Animation, Node } from '@gltf-transform/core';
import { dedup, meshopt, prune, resample, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { createIO } from './io';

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

export const KINDS: Record<string, Kind> = {
  gull: { body: 'bird/variations/seagull', clips: BIRD, keys: ['e5e5e5', 'f8b83c', 'bfbfbf', '000000', 'f36e35', '616161', '8d5109'] },
  eagle: { body: 'bird/variations/eagle', clips: { flap: 'flap', glide: 'glide' }, keys: ['67001f', 'e5e5e5', 'e18313', 'f8b83c', 'f27b68', '000000'] },
  fox: { body: 'fox/variations/base', clips: FOX, keys: ['db8729', '533410', 'fffaf2', '252525', '433f1e'] },
  cat: { body: 'fox/variations/cat', clips: FOX, keys: ['e7a04d', 'f4c162', '9e5783', 'ffffff', '252525'] },
  dog: { body: 'fox/variations/dog', clips: FOX, keys: ['ffdfbe', '914347', '4c4c4c', '8f695d', 'b07049'] },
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

  // The palette as a key per vertex.
  const keys = kind.keys.map(rgb);
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0');
    const image = p.getMaterial()?.getBaseColorTexture()?.getImage();
    const count = p.getAttribute('POSITION')!.getCount();
    const paint = new Uint8Array(count * 4).fill(255);
    if (uv && image) {
      const { data, info } = await sharp(Buffer.from(image)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < count; i++) {
        const [u, v] = uv.getElement(i, []);
        const x = Math.min(info.width - 1, Math.floor((((u % 1) + 1) % 1) * info.width));
        const y = Math.min(info.height - 1, Math.floor((((v % 1) + 1) % 1) * info.height));
        const o = (y * info.width + x) * info.channels;
        let best = 0;
        let near = Infinity;
        keys.forEach((k, j) => {
          const d = (k[0] - data[o]) ** 2 + (k[1] - data[o + 1]) ** 2 + (k[2] - data[o + 2]) ** 2;
          if (d < near) [near, best] = [d, j];
        });
        paint[i * 4] = best;
      }
    } else paint.fill(0);
    for (const semantic of p.listSemantics()) if (/^(TEXCOORD|COLOR|TANGENT)/.test(semantic)) p.setAttribute(semantic, null);
    p.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(paint).setNormalized(true).setBuffer(buffer));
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

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
for (const [name, kind] of Object.entries(KINDS)) if (!only.length || only.includes(name)) await build(name, kind);
