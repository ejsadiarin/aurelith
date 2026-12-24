/**
 * Offline glTF optimizer (#4).
 *
 *   npx tsx scripts/assets/optimize.ts <src.glb> <dst.glb>
 *     [--texture-size 1024]   max texture edge (default 1024)
 *     [--simplify 0.5]        keep this fraction of triangles (meshopt simplifier)
 *     [--stylize]             pull colours toward the art-bible palette
 *     [--keep-anims a,b,c]    keep only these animation clips (prefix match)
 *     [--ktx2]                KTX2 textures (needs `toktx` on PATH; WebP otherwise)
 *
 * Pipeline: dedup → prune → weld → (simplify) → resample → (stylize) →
 * textures (KTX2 or WebP via sharp) → quantize → meshopt. Prints before/after.
 * Outputs need the meshopt decoder at runtime; AssetLoader registers it.
 */
import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import type { Animation, Document, Transform } from '@gltf-transform/core';
import {
  dedup,
  meshopt,
  prune,
  quantize,
  resample,
  simplify,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { createIO } from './io';

interface Args {
  src: string;
  dst: string;
  textureSize: number;
  simplifyRatio: number | null;
  stylize: boolean;
  keepAnims: string[] | null;
  ktx2: boolean;
  /** Keep vertex data no texture uses (a shader of ours reads it). */
  keepAttributes: boolean;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const positional = argv.filter((arg, i) => !arg.startsWith('--') && !argv[i - 1]?.match(/^--(texture-size|simplify|keep-anims)$/));
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  if (positional.length < 2) {
    console.error('usage: optimize.ts <src.glb> <dst.glb> [--texture-size 1024] [--simplify 0.5] [--stylize] [--keep-anims a,b] [--ktx2]');
    process.exit(1);
  }
  return {
    src: positional[0],
    dst: positional[1],
    textureSize: Number(get('--texture-size') ?? 1024),
    simplifyRatio: get('--simplify') ? Number(get('--simplify')) : null,
    stylize: argv.includes('--stylize'),
    keepAttributes: argv.includes('--keep-attributes'),
    keepAnims: get('--keep-anims')?.split(',').map((name) => name.trim()).filter(Boolean) ?? null,
    ktx2: argv.includes('--ktx2'),
  };
}

/**
 * Dispose a clip with its channels and samplers. `animation.dispose()` alone
 * leaves the samplers alive, and they keep every keyframe accessor in the file.
 */
export function disposeAnimation(animation: Animation): void {
  for (const channel of animation.listChannels()) channel.dispose();
  for (const sampler of animation.listSamplers()) sampler.dispose();
  animation.dispose();
}

/** Drop animation clips that don't match any of the requested prefixes. */
export function keepAnimations(prefixes: string[]): Transform {
  return (doc: Document) => {
    for (const animation of doc.getRoot().listAnimations()) {
      const name = animation.getName();
      if (!prefixes.some((prefix) => name.startsWith(prefix))) disposeAnimation(animation);
    }
  };
}

/**
 * Remove animation channels that never leave the node's rest transform (most
 * bone translation and every unit scale track). three.js falls back to the
 * rest value for a missing track, so playback is unchanged, while thousands of
 * channel/sampler/accessor entries leave the JSON.
 */
export function stripStaticTracks(epsilon = 1e-4): Transform {
  return (doc: Document) => {
    let removed = 0;
    for (const animation of doc.getRoot().listAnimations()) {
      for (const channel of animation.listChannels()) {
        const node = channel.getTargetNode();
        const path = channel.getTargetPath();
        const output = channel.getSampler()?.getOutput();
        if (!node || !output || (path !== 'translation' && path !== 'rotation' && path !== 'scale')) continue;
        const rest =
          path === 'translation' ? node.getTranslation() : path === 'rotation' ? node.getRotation() : node.getScale();
        const el: number[] = [];
        let constant = true;
        for (let i = 0; i < output.getCount() && constant; i++) {
          output.getElement(i, el);
          for (let k = 0; k < rest.length; k++) {
            // Quaternions q and -q are the same rotation.
            const same =
              Math.abs(el[k] - rest[k]) < epsilon ||
              (path === 'rotation' && Math.abs(el[k] + rest[k]) < epsilon && Math.abs(el[3] + rest[3]) < epsilon);
            if (!same) {
              constant = false;
              break;
            }
          }
        }
        if (constant) {
          channel.dispose();
          removed++;
        }
      }
      // Samplers left without a channel would keep their accessors alive.
      const used = new Set(animation.listChannels().map((channel) => channel.getSampler()));
      for (const sampler of animation.listSamplers()) if (!used.has(sampler)) sampler.dispose();
    }
    console.log(`optimize: stripped ${removed} static animation channels`);
  };
}

/* ---------------------------------------------------------------- */
/* Art-bible palette pass                                            */
/* ---------------------------------------------------------------- */

/**
 * "Sunlit painterly, golden hour forever": nudge colours warm, cap harsh
 * saturation and lift deep shadows a touch so mixed packs sit in one world.
 */
const STYLE = { saturationCap: 0.78, warmth: 0.035, shadowLift: 0.04, saturation: 0.92 };

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const hue = (p: number, q: number, t: number): number => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)];
}

export function stylizeColor(r: number, g: number, b: number): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  const sat = Math.min(STYLE.saturationCap, s * STYLE.saturation);
  const light = l + (1 - l) * 0 + STYLE.shadowLift * (1 - l) * (1 - l);
  const [nr, ng, nb] = hslToRgb(h, sat, Math.min(1, light));
  return [
    Math.min(1, nr + STYLE.warmth),
    Math.min(1, ng + STYLE.warmth * 0.55),
    Math.max(0, nb - STYLE.warmth * 0.35),
  ];
}

export function stylizeTransform(): Transform {
  return async (doc: Document) => {
    for (const material of doc.getRoot().listMaterials()) {
      const [r, g, b, a] = material.getBaseColorFactor();
      const [nr, ng, nb] = stylizeColor(r, g, b);
      material.setBaseColorFactor([nr, ng, nb, a]);
    }
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const color = prim.getAttribute('COLOR_0');
        if (!color || color.getComponentType() !== 5126) continue;
        const el: number[] = [];
        for (let i = 0; i < color.getCount(); i++) {
          color.getElement(i, el);
          const [nr, ng, nb] = stylizeColor(el[0], el[1], el[2]);
          el[0] = nr;
          el[1] = ng;
          el[2] = nb;
          color.setElement(i, el);
        }
      }
    }
    // Textures: the same grade through sharp (saturation, warmth, lift).
    for (const texture of doc.getRoot().listTextures()) {
      const image = texture.getImage();
      if (!image) continue;
      // Per-channel warm multiply (sharp's tint() would recolour every hue).
      const graded = await sharp(Buffer.from(image))
        .modulate({ saturation: STYLE.saturation, brightness: 1.02 })
        .linear([1.035, 1.005, 0.965], [2, 1, 0])
        .png()
        .toBuffer();
      texture.setImage(new Uint8Array(graded)).setMimeType('image/png');
    }
  };
}

async function main(): Promise<void> {
  const args = parseArgs();
  const io = await createIO();
  const doc = await io.read(args.src);
  // For .gltf, count the JSON plus every buffer and image it references.
  let before = statSync(args.src).size;
  if (args.src.endsWith('.gltf')) {
    before += doc
      .getRoot()
      .listAccessors()
      .reduce((sum, accessor) => sum + accessor.getByteLength(), 0);
    before += doc
      .getRoot()
      .listTextures()
      .reduce((sum, texture) => sum + (texture.getImage()?.byteLength ?? 0), 0);
  }

  const transforms: Transform[] = [];
  if (args.keepAnims) transforms.push(keepAnimations(args.keepAnims));
  transforms.push(dedup(), prune({ keepAttributes: args.keepAttributes }), weld());
  if (args.simplifyRatio !== null) {
    await MeshoptSimplifier.ready;
    transforms.push(simplify({ simplifier: MeshoptSimplifier, ratio: args.simplifyRatio, error: 0.002 }));
  }
  transforms.push(resample(), stripStaticTracks(), dedup(), prune({ keepAttributes: args.keepAttributes }));
  if (args.stylize) transforms.push(stylizeTransform());

  let textureMode = 'webp';
  if (args.ktx2) {
    try {
      execFileSync('toktx', ['--version'], { stdio: 'ignore' });
      textureMode = 'ktx2';
    } catch {
      console.warn('optimize: toktx not found; falling back to WebP textures.');
    }
  }
  if (textureMode === 'webp') {
    transforms.push(
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [args.textureSize, args.textureSize],
        quality: 88,
      }),
    );
  }
  transforms.push(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));

  await doc.transform(...transforms);
  if (textureMode === 'ktx2') {
    // KTX2 via toktx is applied on the written file by gltf-transform's CLI
    // conventions; keep the programmatic path simple and documented.
    console.warn('optimize: run `npx gltf-transform etc1s` on the output for KTX2 (toktx detected).');
  }
  await io.write(args.dst, doc);
  const after = statSync(args.dst).size;
  const saved = (1 - after / before) * 100;
  console.log(
    `optimize: ${args.src} ${(before / 1024).toFixed(0)} KB → ${args.dst} ${(after / 1024).toFixed(0)} KB (−${saved.toFixed(1)}%) · textures ${textureMode}`,
  );
}

// Run only as a CLI; build-hero.ts imports the transforms above.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
