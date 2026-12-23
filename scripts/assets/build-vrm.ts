/**
 * Build the VRM stand-in heroes (#75) from VRoid's CC0 sample avatars.
 *
 *   npx tsx scripts/assets/build-vrm.ts [--only seraphine|elian]
 *
 * Sources (gitignored, see ASSETS.md for the URLs) live in
 * `.cache/assets-src/vrm/x/`. gltf-transform drops the VRM extensions it does
 * not know, so this works on the GLB directly and keeps `extensions.VRM`:
 *
 *  1. refuse any source whose embedded VRM meta is not CC0;
 *  2. regrade the textures to the ART_BIBLE palette;
 *  3. pack them into one atlas per material class (skin, face overlay, cloth,
 *     hair) and merge the primitives: 15 materials and 60+ primitives → 4 and 5;
 *  4. drop triangles hidden behind cut-out texels, unused morph targets,
 *     normal maps, matcaps and the thumbnail;
 *  5. WebP textures, quantized normals/weights, meshopt-compressed buffers.
 *
 * Output: public/assets/models/vrm/<hero>.vrm
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { reshapeMesh, reshapeSkeleton, type Shape, type V3 } from './lib/reshape';
import { Tailor, type UvRect } from './lib/tailor';
import { enemyRecipes } from './lib/enemies';

export type Rgb = [number, number, number];
export type Stop = [at: number, color: string];
/** Recolours one decoded RGBA image in place. */
export type Grade = (data: Uint8Array, width: number, height: number) => void;

export interface Tile {
  /** Matches the source material name; absent for a tile painted here. */
  material?: RegExp;
  /** #126: draws the tile (cloth for tailored parts) at its own size. */
  paint?: Grade;
  /** Atlas rectangle, px. */
  rect: [x: number, y: number, w: number, h: number];
  grade?: Grade;
  /** Class outfits: the same tile regraded, written as `<hero>-<class>.webp`. */
  outfits?: Partial<Record<'warrior' | 'ranger', Grade>>;
  /** Outline strength of this tile, 0..1 (the face keeps its own mask). */
  outline?: number;
}

interface Sheet {
  /** Output material name; keeps VRoid's suffix so the runtime can classify it. */
  name: string;
  size: [number, number];
  tiles: Tile[];
  blend?: boolean;
  doubleSided?: boolean;
  shade: Rgb;
  shadeShift: number;
  outlineWidth: number;
  quality: number;
}

export interface Recipe {
  source: string;
  out: string;
  title: string;
  sheets: Sheet[];
  /** Triangle budget for the hair mesh (simplified down to it). */
  hairTriangles: number;
  /** #126: the body's proportions and face, reshaped in the bind pose. */
  shape?: Shape;
  /** Sews clothes onto the reshaped body; `rect` turns a sheet rectangle in pixels into UVs of sheet `CLOTH`. */
  tailor?: (t: Tailor, rect: (x: number, y: number, w: number, h: number) => UvRect) => void;
  /** #124: an enemy: no face morphs or cloth simulation; share of the source's triangles kept, by material. */
  enemy?: { keep: (material: string) => number };
  /** Triangles to leave out, by source material and the name of the bone that carries them. */
  drop?: (material: string, bone: string, at: V3) => boolean;
}

/* ------------------------------------------------------------------ */
/* Colour                                                               */
/* ------------------------------------------------------------------ */

const hex = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;

/** Map luminance through a gradient, keeping `keep` of the original colour. */
const ramp = (stops: Stop[], keep = 0): Grade => {
  const table = stops.map(([at, c]) => [at, hex(c)] as const);
  return (data) => {
    for (let i = 0; i < data.length; i += 4) {
      const l = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
      let k = 0;
      while (k < table.length - 2 && l > table[k + 1][0]) k++;
      const [a, ca] = table[k];
      const [b, cb] = table[k + 1];
      const t = Math.min(1, Math.max(0, (l - a) / (b - a)));
      for (let c = 0; c < 3; c++) data[i + c] = Math.round((ca[c] + (cb[c] - ca[c]) * t) * (1 - keep) + data[i + c] * keep);
    }
  };
};

const multiply = (color: string): Grade => {
  const m = hex(color).map((v) => v / 255);
  return (data) => {
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * m[c]);
  };
};

/** Skin tone for pixels brighter than the painted stockings, which get `dark` instead. */
const skinAndCloth = (skin: string, dark: Stop[]): Grade => {
  const m = hex(skin).map((v) => v / 255);
  const cloth = ramp(dark);
  return (data, w, h) => {
    const original = Uint8Array.from(data);
    cloth(data, w, h);
    for (let i = 0; i < data.length; i += 4) {
      const l = (original[i] * 0.299 + original[i + 1] * 0.587 + original[i + 2] * 0.114) / 255;
      const t = Math.min(1, Math.max(0, (l - 0.3) / 0.25));
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - t) + original[i + c] * m[c] * t);
    }
  };
};

interface Patch {
  /** Rectangle in thousandths of the texture. */
  rect: [x0: number, y0: number, x1: number, y1: number];
  /** Recolour through a ramp of the original luminance. */
  paint?: Stop[];
  /** Cut the area away (its triangles are dropped). */
  cut?: boolean;
  /** Smooth over a painted detail by bridging its left and right edges. */
  bridge?: boolean;
}

/** A grade followed by painted details: trims, a tabard, a belt. */
const tailored = (grade: Grade, patches: Patch[]): Grade => (data, w, h) => {
  const original = Uint8Array.from(data);
  const each = (p: Patch, visit: (i: number, x: number, x0: number, x1: number, y: number) => void): void => {
    const [x0, y0, x1, y1] = [p.rect[0] * w, p.rect[1] * h, p.rect[2] * w, p.rect[3] * h].map((v) => Math.round(v / 1000));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) visit((y * w + x) * 4, x, x0, x1, y);
  };
  for (const p of patches.filter((q) => q.bridge)) {
    each(p, (i, x, x0, x1, y) => {
      const t = (x - x0) / (x1 - x0);
      for (let c = 0; c < 3; c++) original[i + c] = data[i + c] = Math.round(data[(y * w + x0 - 2) * 4 + c] * (1 - t) + data[(y * w + x1 + 1) * 4 + c] * t);
    });
  }
  grade(data, w, h);
  for (const p of patches) {
    if (p.cut) each(p, (i) => { data[i + 3] = 0; });
    if (!p.paint) continue;
    const painted = Uint8Array.from(original);
    ramp(p.paint)(painted, w, h);
    each(p, (i) => { for (let c = 0; c < 3; c++) data[i + c] = painted[i + c]; });
  }
};

/* ------------------------------------------------------------------ */
/* Recipes                                                              */
/* ------------------------------------------------------------------ */

const SKIN_SHADE: Rgb = [0.96, 0.74, 0.7];
const CLOTH_SHADE: Rgb = [0.66, 0.6, 0.82];

const GOLD: Stop[] = [
  [0, '#3a1f12'],
  [0.3, '#8a5524'],
  [0.65, '#e7b65f'],
  [1, '#fff0c4'],
];

/** Seraphine's coat: cloth in four tones, everything bright in the source (cravat, buckles) ivory. */
const coat = (deep: string, dark: string, mid: string, light: string): Grade =>
  ramp([[0, deep], [0.05, dark], [0.14, mid], [0.27, light], [0.45, '#b59c82'], [0.7, '#e4d3b4'], [1, '#fff8ea']]);

const TRIM: Stop[] = [[0.2, '#5c4022'], [0.6, '#a98350'], [0.9, '#dcbc80'], [1, '#f2dcaa']];
const DARK_BELT: Stop[] = [[0.2, '#120f14'], [0.7, '#2b252c'], [1, '#4a424a']];
const SILVER: Stop[] = [[0.2, '#3a4258'], [0.6, '#8e9ab4'], [0.9, '#c6cfe0'], [1, '#e8eef8']];

/** Elian's hooded sweater becomes a tunic: no drawstrings or pockets, a tabard, a belt and gold trim. */
const tunic = (cloth: [string, string, string, string], tabard: [string, string], TRIM: Stop[], BELT: Stop[] = DARK_BELT): Grade =>
  tailored(ramp([[0.1, cloth[0]], [0.45, cloth[1]], [0.75, cloth[2]], [1, cloth[3]]]), [
    { rect: [338, 415, 364, 632], cut: true },
    { rect: [636, 415, 662, 632], cut: true },
    { rect: [355, 750, 412, 872], bridge: true },
    { rect: [588, 750, 645, 872], bridge: true },
    // Tabard, front and back, edged in gold.
    ...([[415, 585], [100, 178], [822, 902]] as const).flatMap(([a, b]): Patch[] => [
      { rect: [a, 480, b, 910], paint: [[0.2, tabard[0]], [1, tabard[1]]] },
    ]),
    { rect: [407, 480, 419, 910], paint: TRIM },
    { rect: [581, 480, 593, 910], paint: TRIM },
    { rect: [174, 480, 184, 910], paint: TRIM },
    { rect: [816, 480, 826, 910], paint: TRIM },
    { rect: [100, 778, 902, 822], paint: BELT },
    { rect: [478, 772, 522, 828], paint: TRIM },
    { rect: [488, 784, 512, 816], paint: BELT },
    { rect: [98, 912, 904, 930], paint: TRIM },
    { rect: [0, 394, 304, 408], paint: TRIM },
    { rect: [696, 394, 1000, 408], paint: TRIM },
    // The hood's opening edge.
    { rect: [235, 117, 765, 129], paint: TRIM },
  ]);

/** Cloth for a tailored coat: inked folds that widen toward the hem, a trim down both edges and round the hem. */
const coatCloth = (dark: string, mid: string, light: string, trim: string, lining = dark): Grade => {
  const [d, m, l, t, n] = [dark, mid, light, trim, lining].map(hex);
  return (data, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const v = y / (h - 1);
      const side = Math.min(u, 1 - u) * w;
      const fold = Math.sin((u - 0.5) * 58 + Math.sin(v * 2.2 + u * 9) * 0.8) * (0.35 + v * 0.65);
      const edge = side < w * 0.011 || v > 0.965;
      const line = !edge && ((side > w * 0.017 && side < w * 0.021) || (v > 0.935 && v < 0.945));
      const c = edge || line ? t : fold < -0.5 ? d : fold > 0.62 ? l : m;
      const k = v < 0.04 ? 0.8 : 1;
      const i = (y * w + x) * 4;
      for (let q = 0; q < 3; q++) data[i + q] = Math.round((c[q] * 0.94 + n[q] * 0.06) * k);
    }
  };
};

/** Flat colours for plates, collars and horns, 8 across. */
const swatches = (...colors: string[]): Grade => (data, w, h) => {
  const list = colors.map(hex);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = list[Math.min(list.length - 1, Math.floor((x / w) * 8))];
    const i = (y * w + x) * 4;
    // A soft light along the top of each swatch, so a plate isn't one flat tone.
    const k = 1.08 - 0.22 * (y / h);
    for (let q = 0; q < 3; q++) data[i + q] = Math.min(255, Math.round(c[q] * k));
  }
};

/** #126: a grown woman: long legs, a small head, a waist; the face longer, the eyes calmer. */
const WOMAN: Shape = {
  parts: {
    Hips: { scale: [1.05, 1.02, 1.03] },
    Spine: { scale: [0.98, 1.03, 0.98] },
    Chest: { scale: [1.02, 1.02, 1.02] },
    UpperChest: { scale: [1.06, 1.02, 1.03] },
    Neck: { scale: [0.98, 1.14, 0.98] },
    Head: { scale: [0.89, 0.9, 0.9] },
    Shoulder: { scale: [1.12, 1, 1.02] },
    UpperArm: { scale: [1.07, 1.02, 1.02] },
    LowerArm: { scale: [1.07, 1.03, 1.03] },
    Hand: { scale: [1.08, 1.06, 1.06] },
    UpperLeg: { scale: [1.06, 1.1, 1.06] },
    LowerLeg: { scale: [1.06, 1.12, 1.06] },
    Foot: { scale: [1.06, 1, 1.1] },
    'J_Sec_*Skirt*': { scale: [1.04, 1.3, 1.04] },
  },
  face: { eyeY: 1.566, eyeX: 0.044, eyes: [0.93, 0.84], jaw: 1.13, chin: 0.97, cheeks: 0.985 },
};

/** #126: a grown man: broad shoulders, a strong neck and jaw, narrow eyes. */
const MAN: Shape = {
  parts: {
    Hips: { scale: [1.0, 1.02, 1.03] },
    Spine: { scale: [1.0, 1.04, 1.04] },
    Chest: { scale: [1.07, 1.04, 1.08] },
    UpperChest: { scale: [1.12, 1.04, 1.12] },
    Neck: { scale: [1.14, 1.08, 1.14] },
    Head: { scale: [0.93, 0.95, 0.95] },
    Shoulder: { scale: [1.16, 1.02, 1.08] },
    UpperArm: { scale: [1.07, 1.12, 1.14] },
    LowerArm: { scale: [1.07, 1.08, 1.1] },
    Hand: { scale: [1.12, 1.12, 1.12] },
    UpperLeg: { scale: [1.06, 1.1, 1.08] },
    LowerLeg: { scale: [1.06, 1.12, 1.08] },
    Foot: { scale: [1.08, 1, 1.12] },
  },
  face: { eyeY: 1.602, eyeX: 0.046, eyes: [0.96, 0.84], jaw: 1.16, chin: 1.07, cheeks: 1 },
};

const RECIPES: Record<string, Recipe> = {
  // Seraphine, the Dawnsworn: ivory-blonde hair, plum coat, gold trim, aether eyes.
  seraphine: {
    source: '.cache/assets-src/vrm/x/avatarsample_d_darkness/AvatarSample_D_Darkness.vrm',
    out: 'public/assets/models/vrm/seraphine.vrm',
    title: 'AURELITH Seraphine (reshaped; VRoid AvatarSample_D, CC0)',
    shape: WOMAN,
    hairTriangles: 16500,
    sheets: [
      {
        name: 'Seraphine_Skin_00_SKIN',
        size: [2048, 1536],
        shade: SKIN_SHADE,
        shadeShift: -0.35,
        outlineWidth: 0.075,
        quality: 90,
        tiles: [
          { material: /_Face_00_SKIN/, rect: [0, 0, 1024, 1024], grade: multiply('#ffead9') },
          {
            material: /_Body_00_SKIN/,
            rect: [1024, 0, 1024, 1024],
            grade: skinAndCloth('#ffead9', [
              [0, '#1d1524'],
              [0.12, '#33253f'],
              [0.3, '#5a4666'],
              [1, '#5a4666'],
            ]),
          },
          { material: /FaceMouth/, rect: [0, 1024, 512, 512], outline: 0, grade: multiply('#ffe2d6') },
          { material: /EyeWhite/, rect: [512, 1024, 1024, 512], outline: 0, grade: multiply('#fff6ee') },
        ],
      },
      {
        name: 'Seraphine_Overlay_00_FACE',
        size: [2048, 1024],
        blend: true,
        doubleSided: true,
        shade: [1, 1, 1],
        shadeShift: 0,
        outlineWidth: 0,
        quality: 94,
        tiles: [
          {
            material: /EyeIris/,
            rect: [0, 0, 1024, 512],
            grade: ramp([
              [0, '#0c1524'],
              [0.16, '#123a55'],
              [0.34, '#1b7f8f'],
              [0.55, '#4fd6c8'],
              [0.78, '#c4fff0'],
              [1, '#ffffff'],
            ]),
          },
          { material: /EyeHighlight/, rect: [0, 512, 1024, 512] },
          { material: /FaceEyeline/, rect: [1024, 0, 1024, 256], grade: ramp([[0, '#1a0f16'], [0.4, '#5b3327'], [1, '#a56b45']], 0.15) },
          { material: /FaceBrow/, rect: [1024, 256, 1024, 256], grade: ramp([[0, '#6d4a2c'], [0.6, '#a97b48'], [1, '#c79a5e']]) },
          { material: /EyeExtra/, rect: [1024, 512, 512, 256] },
        ],
      },
      {
        name: 'Seraphine_Coat_01_CLOTH',
        size: [2048, 2048],
        doubleSided: true,
        shade: CLOTH_SHADE,
        shadeShift: -0.1,
        outlineWidth: 0.075,
        quality: 88,
        tiles: [
          {
            material: /_Tops_01_CLOTH/,
            rect: [0, 0, 2048, 1536],
            grade: coat('#24141f', '#4a2438', '#74405a', '#9c6a76'),
            outfits: {
              warrior: coat('#260f12', '#5a1c22', '#96343a', '#bb6a5c'),
              ranger: coat('#101c18', '#24443a', '#3f6e58', '#7c9a7a'),
            },
          },
          {
            material: /_Shoes_01_CLOTH/,
            rect: [0, 1536, 512, 512],
            grade: ramp([
              [0, '#1f1822'],
              [0.16, '#3a2c3c'],
              [0.45, '#8f7058'],
              [0.75, '#d9be8c'],
              [1, '#fbf0d4'],
            ]),
          },
          { material: /_HAIR_02/, rect: [1024, 1536, 256, 512], grade: ramp(GOLD) },
        ],
      },
      {
        name: 'Seraphine_Hair_00_HAIR',
        // The strands wrap around in U, so they take the sheet's full width.
        size: [1024, 2048],
        doubleSided: true,
        shade: [0.8, 0.64, 0.62],
        shadeShift: -0.1,
        outlineWidth: 0.05,
        quality: 90,
        tiles: [
          { material: /HairBack/, rect: [0, 1024, 1024, 1024], outline: 0, grade: ramp([[0, '#a08468'], [0.45, '#d0b896'], [0.8, '#efe3c8'], [1, '#fbf4e4']]) },
          {
            material: /_HAIR_01/,
            rect: [0, 0, 1024, 1024],
            grade: ramp([
              [0.35, '#a08468'],
              [0.6, '#d8c3a2'],
              [0.8, '#f2e8d0'],
              [1, '#fffbf2'],
            ]),
          },
        ],
      },
    ],
  },
  // Elian (#126): black hair, a long dark coat with silver trim over dark trousers.
  elian: {
    source: '.cache/assets-src/vrm/x/hairsample_male/HairSample_Male.vrm',
    out: 'public/assets/models/vrm/elian.vrm',
    title: 'AURELITH Elian (reshaped; VRoid HairSample_Male, CC0)',
    shape: MAN,
    // The sweater's strings go; its hood lies on the shoulders of the coat.
    drop: (material, bone) => /Tops/.test(material) && /HoodString/.test(bone),
    tailor: (t, rect) => {
      const swatch = (k: number): UvRect => rect(768 + 160 * k + 24, 1920 + 20, 112, 88);
      const hips = t.joint('C_Hips');
      t.coat({ name: 'Coat', top: hips.at[1] + 0.07, hem: 0.36, waist: [0.158, 0.128], skirt: [0.3, 0.29], z: hips.at[2] + 0.002, front: 0.34, back: 0.05, uv: rect(768, 1280, 1280, 640) });
      t.both((side, m) => {
        const s = t.joint(`${side}_UpperArm`);
        const arm = t.joint(`${side}_LowerArm`);
        const hand = t.joint(`${side}_Hand`);
        const shoulder = t.joint(`${side}_Shoulder`);
        // Two layered shoulder plates.
        for (const [k, dx, r, col] of [[0, 0.035, 0.105, 2], [1, 0, 0.098, 2]] as const) {
          t.plate([s.at[0] - m([dx, 0, 0])[0], s.at[1] - 0.012 - k * 0.0, s.at[2]], [r * 1.05, r * 0.86, r], m([-0.5, 0.86, 0]), [0, 0, 1], [0, Math.PI * 2], [0.02, 1.15], [[s.node, 0.55], [shoulder.node, 0.45]], swatch(col));
        }
        // Bracers.
        const along = (f: number): V3 => [arm.at[0] + (hand.at[0] - arm.at[0]) * f, arm.at[1] + (hand.at[1] - arm.at[1]) * f, arm.at[2] + (hand.at[2] - arm.at[2]) * f];
        const cuff = (f: number, r: number): { at: V3; a: V3; b: V3 } => ({ at: along(f), a: [0, r, 0], b: [0, 0, r * 1.05] });
        t.loft([cuff(0.36, 0.063), cuff(0.42, 0.066), cuff(0.7, 0.056), cuff(0.94, 0.05)], [[arm.node, 1]], swatch(3));
        t.loft([cuff(0.35, 0.068), cuff(0.4, 0.069)], [[arm.node, 1]], swatch(1));
        t.loft([cuff(0.9, 0.053), cuff(0.95, 0.054)], [[arm.node, 1]], swatch(1));
      });
    },
    hairTriangles: 9000,
    sheets: [
      {
        name: 'Elian_Skin_00_SKIN',
        size: [2048, 1536],
        shade: SKIN_SHADE,
        shadeShift: -0.35,
        outlineWidth: 0.075,
        quality: 90,
        tiles: [
          { material: /_Face_00_SKIN/, rect: [0, 0, 1024, 1024] },
          { material: /_Body_00_SKIN/, rect: [1024, 0, 1024, 1024] },
          { material: /FaceMouth/, rect: [0, 1024, 512, 512], outline: 0 },
          { material: /EyeWhite/, rect: [512, 1024, 1024, 512], outline: 0 },
        ],
      },
      {
        name: 'Elian_Overlay_00_FACE',
        size: [2048, 1024],
        blend: true,
        doubleSided: true,
        shade: [1, 1, 1],
        shadeShift: 0,
        outlineWidth: 0,
        quality: 94,
        tiles: [
          { material: /EyeIris/, rect: [0, 0, 1024, 512], grade: ramp([[0, '#0b0f18'], [0.2, '#1c2f4c'], [0.45, '#3f6fa0'], [0.7, '#8fc4e6'], [1, '#ffffff']]) },
          { material: /EyeHighlight/, rect: [0, 512, 1024, 512] },
          { material: /FaceEyeline/, rect: [1024, 0, 1024, 256], grade: ramp([[0, '#0b0b10'], [1, '#2c2a36']]) },
          { material: /FaceBrow/, rect: [1024, 256, 1024, 256], grade: ramp([[0, '#12121a'], [1, '#2e2d3a']]) },
          { material: /EyeExtra/, rect: [1024, 512, 512, 256] },
        ],
      },
      {
        name: 'Elian_Tunic_01_CLOTH',
        size: [2048, 2048],
        doubleSided: true,
        shade: CLOTH_SHADE,
        shadeShift: -0.1,
        outlineWidth: 0.075,
        quality: 88,
        tiles: [
          {
            material: /_Tops_01_CLOTH/,
            rect: [0, 0, 1280, 1280],
            grade: tunic(['#0e111b', '#1a2032', '#2a3350', '#46527a'], ['#0c0f18', '#38425e'], SILVER),
            outfits: {
              warrior: tunic(['#17090b', '#30101a', '#561a26', '#7e3038'], ['#14080b', '#4a1c26'], TRIM),
              ranger: tunic(['#0b1411', '#172a24', '#294639', '#456652'], ['#17100b', '#5a4230'], TRIM),
            },
          },
          {
            material: /_Bottoms_01_CLOTH/,
            rect: [1280, 0, 768, 1280],
            grade: ramp([[0, '#0d0d13'], [0.08, '#17171f'], [0.2, '#2a2a35'], [0.4, '#444452'], [1, '#8d8c98']]),
          },
          {
            material: /_Shoes_01_CLOTH/,
            rect: [0, 1280, 768, 768],
            grade: ramp([[0, '#0c0b10'], [0.12, '#1d1a20'], [0.3, '#3a333a'], [1, '#a59a8c']]),
          },
          {
            paint: coatCloth('#151a29', '#1b2134', '#222a42', '#b9c3d6'),
            rect: [768, 1280, 1280, 640],
            outfits: {
              warrior: coatCloth('#2c0d15', '#3a121c', '#481824', '#d2ac62'),
              ranger: coatCloth('#14251f', '#1b3029', '#233d33', '#b08c56'),
            },
          },
          {
            paint: swatches('#1b2134', '#b9c3d6', '#5b6684', '#241f28'),
            rect: [768, 1920, 1280, 128],
            outfits: {
              warrior: swatches('#3a121c', '#d2ac62', '#6b6e7a', '#2a1a1a'),
              ranger: swatches('#1b3029', '#b08c56', '#5f4630', '#3a291d'),
            },
          },
        ],
      },
      {
        name: 'Elian_Hair_00_HAIR',
        size: [1024, 1024],
        doubleSided: true,
        shade: [0.62, 0.6, 0.72],
        shadeShift: -0.1,
        outlineWidth: 0.05,
        quality: 90,
        tiles: [
          {
            material: /_HAIR$/,
            rect: [0, 0, 1024, 1024],
            grade: ramp([
              [0.06, '#0c0c13'],
              [0.14, '#171722'],
              [0.24, '#262635'],
              [0.4, '#4a4b63'],
              [1, '#a9adc6'],
            ]),
          },
        ],
      },
    ],
  },
};

/* ------------------------------------------------------------------ */
/* GLB                                                                  */
/* ------------------------------------------------------------------ */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

function parseGlb(buffer: Buffer): { json: Json; bin: Buffer } {
  if (buffer.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB');
  const length = buffer.readUInt32LE(12);
  return { json: JSON.parse(buffer.toString('utf8', 20, 20 + length)), bin: buffer.subarray(20 + length + 8) };
}

const ARRAYS: Record<number, any> = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(json: Json, bin: Buffer, index: number): { array: any; size: number; type: string } {
  const a = json.accessors[index];
  const v = json.bufferViews[a.bufferView];
  const size = SIZE[a.type];
  const T = ARRAYS[a.componentType];
  const stride = v.byteStride ?? size * T.BYTES_PER_ELEMENT;
  const out = new T(a.count * size);
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let i = 0; i < a.count; i++) {
    const row = bin.subarray(base + i * stride, base + i * stride + size * T.BYTES_PER_ELEMENT);
    out.set(new T(row.buffer.slice(row.byteOffset, row.byteOffset + row.byteLength)), i * size);
  }
  return { array: out, size, type: a.type };
}

/** Collects meshopt-compressed buffer views. */
class Writer {
  readonly bufferViews: Json[] = [];
  readonly accessors: Json[] = [];
  private readonly chunks: Uint8Array[] = [];
  private length = 0;
  /** Size the decoded fallback buffer would have. */
  private decoded = 0;

  private push(bytes: Uint8Array): number {
    const offset = this.length;
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    this.chunks.push(bytes, new Uint8Array(pad));
    this.length += bytes.byteLength + pad;
    return offset;
  }

  raw(bytes: Uint8Array): number {
    this.bufferViews.push({ buffer: 0, byteOffset: this.push(bytes), byteLength: bytes.byteLength });
    return this.bufferViews.length - 1;
  }

  accessor(
    array: ArrayLike<number> & { buffer: ArrayBufferLike; byteOffset: number; byteLength: number; BYTES_PER_ELEMENT: number },
    type: string,
    componentType: number,
    options: { normalized?: boolean; bounds?: boolean; indices?: boolean; float?: number; stride?: number } = {},
  ): number {
    const size = SIZE[type];
    const stride = options.stride ?? size * array.BYTES_PER_ELEMENT;
    const count = array.length / (stride / array.BYTES_PER_ELEMENT);
    let bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    let filter: string | undefined;
    if (options.float) {
      bytes = MeshoptEncoder.encodeFilterExp(array as Float32Array, count, stride, options.float, 'SharedVector');
      filter = 'EXPONENTIAL';
    }
    const mode = options.indices ? 'TRIANGLES' : 'ATTRIBUTES';
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
    const decodedOffset = this.decoded;
    this.decoded += Math.ceil((count * stride) / 4) * 4;
    this.bufferViews.push({
      buffer: 1,
      byteOffset: decodedOffset,
      byteLength: count * stride,
      ...(options.indices ? {} : { byteStride: stride }),
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: this.push(packed), byteLength: packed.byteLength, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } },
    });
    const accessor: Json = { bufferView: this.bufferViews.length - 1, componentType, count, type };
    if (options.normalized) accessor.normalized = true;
    if (options.bounds) {
      accessor.min = Array.from({ length: size }, (_, c) => Infinity);
      accessor.max = Array.from({ length: size }, (_, c) => -Infinity);
      for (let i = 0; i < array.length; i++) {
        const c = i % size;
        accessor.min[c] = Math.min(accessor.min[c], array[i]);
        accessor.max[c] = Math.max(accessor.max[c], array[i]);
      }
    }
    this.accessors.push(accessor);
    return this.accessors.length - 1;
  }

  finish(json: Json): Buffer {
    json.bufferViews = this.bufferViews;
    json.accessors = this.accessors;
    json.buffers = [
      { byteLength: this.length },
      { byteLength: this.decoded, extensions: { EXT_meshopt_compression: { fallback: true } } },
    ];
    let text = Buffer.from(JSON.stringify(json), 'utf8');
    if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)]);
    const bin = Buffer.concat(this.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
    const head = Buffer.alloc(20);
    head.write('glTF', 0, 'ascii');
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
    head.writeUInt32LE(text.length, 12);
    head.write('JSON', 16, 'ascii');
    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(bin.length, 0);
    binHead.write('BIN\0', 4, 'ascii');
    return Buffer.concat([head, text, binHead, bin]);
  }
}

/* ------------------------------------------------------------------ */
/* Build                                                                */
/* ------------------------------------------------------------------ */

interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
}

async function pixels(json: Json, bin: Buffer, texture: number): Promise<Pixels> {
  const view = json.bufferViews[json.images[json.textures[texture].source].bufferView];
  const png = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

/** True when no sampled texel of the triangle passes the alpha cut-off. */
function hidden(tex: Pixels, uv: Float32Array, a: number, b: number, c: number, cutoff: number): boolean {
  const n = 10;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n - i; j++) {
      const k = n - i - j;
      const u = (uv[a * 2] * i + uv[b * 2] * j + uv[c * 2] * k) / n;
      const v = (uv[a * 2 + 1] * i + uv[b * 2 + 1] * j + uv[c * 2 + 1] * k) / n;
      const x = Math.min(tex.width - 1, Math.floor((u - Math.floor(u)) * tex.width));
      const y = Math.min(tex.height - 1, Math.floor((v - Math.floor(v)) * tex.height));
      if (tex.data[(y * tex.width + x) * 4 + 3] > cutoff) return false;
    }
  }
  return true;
}

async function build(id: string, recipe: Recipe): Promise<void> {
  const { json, bin } = parseGlb(await readFile(recipe.source));
  const vrm = json.extensions.VRM;
  if (vrm.meta.licenseName !== 'CC0') throw new Error(`${recipe.source}: embedded licence is "${vrm.meta.licenseName}", not CC0`);

  const materialNames: string[] = json.materials.map((m: Json) => m.name);
  const place = (material: number): { sheet: number; tile: Tile } | null => {
    for (let s = 0; s < recipe.sheets.length; s++) {
      const tile = recipe.sheets[s].tiles.find((t) => t.material?.test(materialNames[material]));
      if (tile) return { sheet: s, tile };
    }
    return null;
  };
  const mainTex = (material: number): number => vrm.materialProperties[material].textureProperties._MainTex;

  const writer = new Writer();
  const images: Json[] = [];
  const textures: Json[] = [];
  const addImage = async (name: string, raw: Uint8Array, w: number, h: number, quality: number): Promise<number> => {
    const webp = await sharp(raw, { raw: { width: w, height: h, channels: 4 } }).webp({ quality, alphaQuality: 95, effort: 6, smartSubsample: true }).toBuffer();
    images.push({ name, mimeType: 'image/webp', bufferView: writer.raw(new Uint8Array(webp)) });
    textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: images.length - 1 } } });
    console.log(`  ${name}: ${w}×${h} ${(webp.length / 1024).toFixed(0)} KB`);
    return textures.length - 1;
  };

  // Atlases, with one outline-width mask per outlined sheet that needs one.
  const outfits: Array<{ name: string; layers: sharp.OverlayOptions[]; size: [number, number]; quality: number }> = [];
  const sheetTextures: Array<{ main: number; outline: number | null }> = [];
  const sources = new Map<number, Pixels>();
  for (const sheet of recipe.sheets) {
    const [W, H] = sheet.size;
    const layers: sharp.OverlayOptions[] = [];
    const masks: sharp.OverlayOptions[] = [];
    let masked = false;
    for (const tile of sheet.tiles) {
      if (tile.paint) {
        const [x, y, w, h] = tile.rect;
        const drawn = async (grade: Grade): Promise<Buffer> => {
          const data = new Uint8Array(w * h * 4).fill(255);
          grade(data, w, h);
          return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
        };
        layers.push({ input: await drawn(tile.paint), left: x, top: y });
        for (const [classId, grade] of Object.entries(tile.outfits ?? {})) outfits.push({ name: classId, layers: [{ input: await drawn(grade), left: x, top: y }], size: sheet.size, quality: sheet.quality });
        const v = Math.round((tile.outline ?? 1) * 255);
        masks.push({ input: { create: { width: w / 4, height: h / 4, channels: 4, background: { r: v, g: v, b: v, alpha: 1 } } }, left: x / 4, top: y / 4 });
        continue;
      }
      const material = materialNames.findIndex((name) => tile.material?.test(name));
      if (material < 0 && recipe.enemy) continue;
      if (material < 0) throw new Error(`${id}: no material matches ${tile.material}`);
      const tex = await pixels(json, bin, mainTex(material));
      sources.set(material, { ...tex, data: Uint8Array.from(tex.data) });
      tile.grade?.(tex.data, tex.width, tex.height);
      const [x, y, w, h] = tile.rect;
      // A cut in the grade also hides triangles.
      const shape = sources.get(material) as Pixels;
      for (let i = 3; i < shape.data.length; i += 4) shape.data[i] = Math.min(shape.data[i], tex.data[i]);
      // Bleed colour under transparent texels so filtering never pulls in black.
      const input = await sharp(bleed(tex), { raw: { width: tex.width, height: tex.height, channels: 4 } }).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
      layers.push({ input, left: x, top: y, blend: 'over' });
      for (const [classId, grade] of Object.entries(tile.outfits ?? {})) {
        const variant = await pixels(json, bin, mainTex(material));
        grade(variant.data, variant.width, variant.height);
        const layer = await sharp(bleed(variant), { raw: { width: variant.width, height: variant.height, channels: 4 } }).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
        outfits.push({ name: classId, layers: [{ input: layer, left: x, top: y, blend: 'over' }], size: sheet.size, quality: sheet.quality });
      }
      const own = vrm.materialProperties[material].textureProperties._OutlineWidthTexture;
      if (own !== undefined || tile.outline !== undefined) masked = true;
      const [mx, my, mw, mh] = tile.rect.map((v) => v / 4);
      if (own !== undefined) {
        const m = await pixels(json, bin, own);
        masks.push({ input: await sharp(m.data, { raw: { width: m.width, height: m.height, channels: 4 } }).resize(mw, mh, { fit: 'fill' }).png().toBuffer(), left: mx, top: my });
      } else {
        const v = Math.round((tile.outline ?? 1) * 255);
        masks.push({ input: { create: { width: mw, height: mh, channels: 4, background: { r: v, g: v, b: v, alpha: 1 } } }, left: mx, top: my });
      }
    }
    const canvas = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).raw().toBuffer();
    // One file per class, whatever number of tiles it changes.
    const perClass = new Map<string, (typeof outfits)[number]>();
    for (const outfit of outfits.splice(0)) {
      const known = perClass.get(outfit.name);
      if (known) known.layers.push(...outfit.layers);
      else perClass.set(outfit.name, outfit);
    }
    for (const outfit of perClass.values()) {
      const file = recipe.out.replace(/\.vrm$/, `-${outfit.name}.webp`);
      const webp = await sharp(canvas, { raw: { width: W, height: H, channels: 4 } }).composite(outfit.layers).webp({ quality: outfit.quality, alphaQuality: 95, effort: 6, smartSubsample: true }).toBuffer();
      await mkdir('public/assets/models/vrm', { recursive: true });
      await writeFile(file, webp);
      console.log(`  ${file}: ${(webp.length / 1024).toFixed(0)} KB`);
    }
    const main = await addImage(sheet.name, new Uint8Array(canvas), W, H, sheet.quality);
    let outline: number | null = null;
    if (masked && sheet.outlineWidth > 0) {
      const mask = await sharp({ create: { width: W / 4, height: H / 4, channels: 4, background: '#fff' } }).composite(masks).raw().toBuffer();
      outline = await addImage(`${sheet.name}_outline`, new Uint8Array(mask), W / 4, H / 4, 80);
    }
    sheetTextures.push({ main, outline });
  }

  // Morph targets the expressions use, in order.
  const usedTargets: number[] = [];
  if (recipe.enemy) {
    vrm.blendShapeMaster.blendShapeGroups = [];
    for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.targets;
  }
  for (const group of vrm.blendShapeMaster.blendShapeGroups) {
    group.binds = group.binds.filter((b: Json) => b.weight > 0);
    for (const bind of group.binds) if (!usedTargets.includes(bind.index)) usedTargets.push(bind.index);
  }

  const names: string[] = json.nodes.map((n: Json) => n.name);
  const sourceNodes = names.length;
  const rebuilt = reshapeSkeleton(json, recipe.shape ?? { parts: {} });
  const tailor = new Tailor(sourceNodes, (name) => {
    const node = names.indexOf(`J_Bip_${name}`);
    if (node < 0) throw new Error(`${id}: no bone ${name}`);
    return { node, at: rebuilt.after[node] };
  });
  const clothSheet = recipe.sheets.findIndex((s) => /CLOTH/.test(s.name));
  const [clothW, clothH] = recipe.sheets[clothSheet].size;
  recipe.tailor?.(tailor, (x, y, w, h) => [x / clothW, y / clothH, w / clothW, h / clothH]);
  tailor.finish();
  addBones(json, tailor);

  let total = 0;
  const skinKeys = new Map<string, number>();
  for (const mesh of json.meshes) {
    const first = mesh.primitives[0];
    const uv = readAccessor(json, bin, first.attributes.TEXCOORD_0).array as Float32Array;
    let position = readAccessor(json, bin, first.attributes.POSITION).array as Float32Array;
    let normal = readAccessor(json, bin, first.attributes.NORMAL).array as Float32Array;
    let joints = readAccessor(json, bin, first.attributes.JOINTS_0).array as Uint16Array;
    let weights = readAccessor(json, bin, first.attributes.WEIGHTS_0).array as Float32Array;
    const sourceVertices = position.length / 3;
    const morphs: Float32Array[] = first.targets ? usedTargets.map((t) => readAccessor(json, bin, first.targets[t].POSITION).array as Float32Array) : [];
    const skinJoints: number[] = json.skins[json.nodes.find((n: Json) => n.mesh === json.meshes.indexOf(mesh)).skin].joints;
    const source = Float32Array.from(position);
    reshapeMesh({ position, normal, joints, weights, targets: morphs }, skinJoints, rebuilt, /^Face/.test(mesh.name) ? (recipe.shape?.face ?? null) : null);
    // The tailored parts join the body's own mesh.
    const sewn = /^Body/.test(mesh.name) ? tailor.skin.length : 0;
    const vertices = sourceVertices + sewn;
    if (sewn > 0) {
      const join = <T extends Float32Array | Uint16Array>(a: T, b: ArrayLike<number>): T => {
        const out = new (a.constructor as new (n: number) => T)(a.length + b.length);
        out.set(a);
        out.set(b, a.length);
        return out;
      };
      const four = (pick: (w: [number, number]) => number): number[] => tailor.skin.flatMap((list) => {
        const top = [...list].sort((a, b) => b[1] - a[1]).slice(0, 4);
        return [0, 1, 2, 3].map((k) => (top[k] ? pick(top[k]) : 0));
      });
      position = join(position, tailor.position);
      normal = join(normal, tailor.normal);
      joints = join(joints, four(([node]) => {
        const at = skinJoints.indexOf(node);
        if (at < 0) throw new Error(`${id}: node ${node} is no joint of ${mesh.name}`);
        return at;
      }));
      weights = join(weights, four(([, w]) => w));
    }

    // Triangles per output sheet, in tile order (overlays blend in that order).
    const owner = new Int32Array(vertices).fill(-1);
    const parts = recipe.sheets.map(() => [] as Array<{ order: number; list: number[] }>);
    for (const primitive of mesh.primitives) {
      const at = place(primitive.material);
      if (!at) continue;
      const index = readAccessor(json, bin, primitive.indices).array as Uint32Array;
      const texels = sources.get(primitive.material) as Pixels;
      const cutoff = recipe.sheets[at.sheet].blend ? 2 : 127;
      const list: number[] = [];
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
        if (hidden(texels, uv, a, b, c, cutoff)) continue;
        if (recipe.drop) {
          let best = 0;
          for (let k = 1; k < 4; k++) if (weights[a * 4 + k] > weights[a * 4 + best]) best = k;
          if (recipe.drop(materialNames[primitive.material], names[skinJoints[joints[a * 4 + best]]], [source[a * 3], source[a * 3 + 1], source[a * 3 + 2]])) continue;
        }
        for (const v of [a, b, c]) {
          if (owner[v] !== -1 && owner[v] !== primitive.material) throw new Error(`${mesh.name}: vertex ${v} is shared by two materials`);
          owner[v] = primitive.material;
        }
        list.push(a, b, c);
      }
      const keep = recipe.enemy?.keep(materialNames[primitive.material]) ?? 1;
      if (keep < 1 && list.length > 300) {
        const attributes = new Float32Array(sourceVertices * 5);
        for (let v = 0; v < sourceVertices; v++) attributes.set([normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2], uv[v * 2], uv[v * 2 + 1]], v * 5);
        const [simple] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(list), position.subarray(0, sourceVertices * 3), 3, attributes, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, Math.floor((list.length * keep) / 3) * 3, 0.05);
        parts[at.sheet].push({ order: recipe.sheets[at.sheet].tiles.indexOf(at.tile), list: Array.from(simple) });
        continue;
      }
      parts[at.sheet].push({ order: recipe.sheets[at.sheet].tiles.indexOf(at.tile), list });
    }

    // Atlas UVs; the tailored parts have theirs already.
    const outUv = new Float32Array(vertices * 2);
    outUv.set(uv);
    outUv.set(sewn > 0 ? tailor.uv : [], sourceVertices * 2);
    if (sewn > 0) parts[clothSheet].push({ order: 99, list: tailor.index.map((v) => v + sourceVertices) });
    for (let v = 0; v < sourceVertices; v++) {
      if (owner[v] < 0) continue;
      const at = place(owner[v]);
      if (!at) continue;
      const [W, H] = recipe.sheets[at.sheet].size;
      const [x, y, w, h] = at.tile.rect;
      // An enemy's hair shares its sheet: strands that run past their tile are folded back into it.
      const fold = (t: number): number => (recipe.enemy ? 0.01 + 0.98 * (1 - Math.abs(1 - (((t % 2) + 2) % 2))) : t);
      outUv[v * 2] = (x + fold(uv[v * 2]) * w) / W;
      outUv[v * 2 + 1] = (y + fold(uv[v * 2 + 1]) * h) / H;
    }

    const primitives: Json[] = [];
    const lists = parts.map((p) => p.sort((a, b) => a.order - b.order).flatMap((e) => e.list));
    const hairSheet = recipe.sheets.length - 1;
    if (lists[hairSheet].length / 3 > recipe.hairTriangles) {
      // Attributes steer the collapse: strands keep their normals and UV flow.
      const attributes = new Float32Array(vertices * 5);
      for (let v = 0; v < vertices; v++) {
        attributes.set([normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2], uv[v * 2], uv[v * 2 + 1]], v * 5);
      }
      const [simple, error] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(lists[hairSheet]), position, 3, attributes, 5, [0.4, 0.4, 0.4, 0.3, 0.3], null, recipe.hairTriangles * 3, 0.02);
      console.log(`  hair: ${lists[hairSheet].length / 3} → ${simple.length / 3} triangles (error ${error.toFixed(4)})`);
      lists[hairSheet] = Array.from(simple);
    }

    // Compact the vertices that survived.
    const remap = new Int32Array(vertices).fill(-1);
    const kept: number[] = [];
    for (const list of lists) {
      for (const v of list) {
        if (remap[v] >= 0) continue;
        remap[v] = kept.length;
        kept.push(v);
      }
    }
    const gather = <T extends { [i: number]: number }>(from: T, size: number, into: T): T => {
      kept.forEach((v, i) => {
        for (let c = 0; c < size; c++) into[i * size + c] = from[v * size + c];
      });
      return into;
    };
    const n = kept.length;
    const p = gather(position, 3, new Float32Array(n * 3));
    const nq = new Int8Array(n * 4);
    kept.forEach((v, i) => {
      const l = Math.hypot(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) nq[i * 4 + c] = Math.round((normal[v * 3 + c] / l) * 127);
    });
    const jq = Uint8Array.from(gather(joints, 4, new Uint16Array(n * 4)));
    const wq = new Uint16Array(n * 4);
    kept.forEach((v, i) => {
      const w = [0, 1, 2, 3].map((c) => weights[v * 4 + c]);
      const sum = w.reduce((a, b) => a + b, 0) || 1;
      const q = w.map((x) => Math.round((x / sum) * 65535));
      q[q.indexOf(Math.max(...q))] += 65535 - q.reduce((a, b) => a + b, 0);
      wq.set(q, i * 4);
    });
    const attributes = {
      POSITION: writer.accessor(p, 'VEC3', 5126, { bounds: true, float: 15 }),
      NORMAL: writer.accessor(nq, 'VEC3', 5120, { normalized: true, stride: 4 }),
      TEXCOORD_0: writer.accessor(gather(outUv, 2, new Float32Array(n * 2)), 'VEC2', 5126, { float: 14 }),
      JOINTS_0: writer.accessor(jq, 'VEC4', 5121),
      WEIGHTS_0: writer.accessor(wq, 'VEC4', 5123, { normalized: true }),
    };
    const targets = first.targets
      ? morphs.map((target) => ({
          POSITION: writer.accessor(gather(target, 3, new Float32Array(n * 3)), 'VEC3', 5126, { bounds: true, float: 12 }),
        }))
      : undefined;
    lists.forEach((list, sheet) => {
      if (list.length === 0) return;
      total += list.length / 3;
      // Overlays keep their draw order; opaque parts may be reordered freely.
      const index = Uint32Array.from(list, (v) => remap[v]);
      const small = n < 65536 ? Uint16Array.from(index) : index;
      primitives.push({
        attributes,
        ...(targets ? { targets } : {}),
        indices: writer.accessor(small, 'SCALAR', n < 65536 ? 5123 : 5125, { indices: true }),
        material: sheet,
        mode: 4,
      });
    });
    mesh.primitives = primitives;
    if (targets) mesh.extras = { targetNames: usedTargets.map((t) => `m${t}`) };
    delete mesh.weights;
  }
  for (const group of vrm.blendShapeMaster.blendShapeGroups) for (const bind of group.binds) bind.index = usedTargets.indexOf(bind.index);

  // Skins that differ only by their accessor share one skeleton.
  const skins: Json[] = [];
  const skinOf = json.skins.map((skin: Json) => {
    // VRoid's bind pose is unrotated: the inverse is a translation back.
    const ibm = Float32Array.from(skin.joints.flatMap((node: number) => {
      const at = node < sourceNodes ? rebuilt.after[node] : tailor.bones[node - sourceNodes].at;
      return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1];
    }));
    const key = JSON.stringify([skin.joints, Array.from(ibm, (v) => v.toFixed(4))]);
    const known = skinKeys.get(key);
    if (known !== undefined) return known;
    skins.push({ joints: skin.joints, skeleton: skin.skeleton, inverseBindMatrices: writer.accessor(ibm, 'MAT4', 5126) });
    skinKeys.set(key, skins.length - 1);
    return skins.length - 1;
  });
  for (const node of json.nodes) if (node.skin !== undefined) node.skin = skinOf[node.skin];

  // Materials: glTF base plus the VRM 0.x MToon properties.
  json.materials = recipe.sheets.map((sheet, i) => ({
    name: sheet.name,
    pbrMetallicRoughness: { baseColorTexture: { index: sheetTextures[i].main }, metallicFactor: 0, roughnessFactor: 0.9 },
    alphaMode: sheet.blend ? 'BLEND' : 'MASK',
    ...(sheet.blend ? {} : { alphaCutoff: 0.5 }),
    ...(sheet.doubleSided ? { doubleSided: true } : {}),
    extensions: { KHR_materials_unlit: {} },
  }));
  vrm.materialProperties = recipe.sheets.map((sheet, i) => {
    const { main, outline } = sheetTextures[i];
    const outlined = sheet.outlineWidth > 0;
    return {
      name: sheet.name,
      renderQueue: sheet.blend ? 3000 : 2450,
      shader: 'VRM/MToon',
      floatProperties: {
        _Cutoff: 0.5, _BumpScale: 1, _ReceiveShadowRate: 1, _ShadingGradeRate: 1,
        _ShadeShift: sheet.shadeShift, _ShadeToony: 0.85, _LightColorAttenuation: 0, _IndirectLightIntensity: 0.1,
        _OutlineWidth: sheet.outlineWidth, _OutlineScaledMaxDistance: 4.63, _OutlineLightingMix: 1, _DebugMode: 0,
        _BlendMode: sheet.blend ? 2 : 1, _OutlineWidthMode: outlined ? 1 : 0, _OutlineColorMode: 0,
        _CullMode: sheet.doubleSided ? 0 : 2, _OutlineCullMode: 1, _SrcBlend: sheet.blend ? 5 : 1, _DstBlend: sheet.blend ? 10 : 0, _ZWrite: sheet.blend ? 0 : 1,
      },
      vectorProperties: { _Color: [1, 1, 1, 1], _ShadeColor: [...sheet.shade, 1], _EmissionColor: [0, 0, 0, 1], _OutlineColor: [0.27, 0.12, 0.12, 1] },
      textureProperties: { _MainTex: main, _ShadeTexture: main, ...(outline !== null ? { _OutlineWidthTexture: outline } : {}) },
      keywordMap: {
        ...(sheet.blend ? { _ALPHABLEND_ON: true } : { _ALPHATEST_ON: true }),
        ...(outlined ? { MTOON_OUTLINE_WIDTH_WORLD: true, MTOON_OUTLINE_COLOR_FIXED: true } : {}),
      },
      tagMap: { RenderType: sheet.blend ? 'Transparent' : 'TransparentCutout' },
    };
  });
  // The licence stays in the file, with a note of what changed.
  if (recipe.enemy) vrm.secondaryAnimation = { boneGroups: [], colliderGroups: [] };
  delete vrm.meta.texture;
  vrm.meta.title = recipe.title;
  json.images = images;
  json.textures = textures;
  json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  json.skins = skins;
  delete json.animations;
  json.extensionsUsed = ['KHR_materials_unlit', 'KHR_mesh_quantization', 'EXT_texture_webp', 'EXT_meshopt_compression', 'VRM'];
  json.extensionsRequired = ['KHR_mesh_quantization', 'EXT_texture_webp', 'EXT_meshopt_compression'];
  json.asset.extras = { source: recipe.source.split('/').pop(), license: 'CC0-1.0', built: 'scripts/assets/build-vrm.ts' };

  const out = writer.finish(json);
  await mkdir(recipe.out.replace(/\/[^/]+$/, ''), { recursive: true });
  await writeFile(recipe.out, out);
  console.log(`${recipe.out}: ${(out.length / 1024).toFixed(0)} KB · ${total} triangles · ${json.materials.length} materials · ${usedTargets.length} morph targets`);
}

/** New spring bones join the skeleton, every skin and VRM's physics, with the legs to swing against. */
function addBones(json: Json, tailor: Tailor): void {
  if (tailor.bones.length === 0) return;
  const base = json.nodes.length;
  const at = (node: number): V3 => (node >= base ? tailor.bones[node - base].at : tailor.joint(json.nodes[node].name.replace(/^J_Bip_/, '')).at);
  tailor.bones.forEach((bone, i) => {
    const p = at(bone.parent);
    json.nodes.push({ name: bone.name, translation: [bone.at[0] - p[0], bone.at[1] - p[1], bone.at[2] - p[2]] });
    const parent = json.nodes[bone.parent];
    parent.children = [...(parent.children ?? []), base + i];
    for (const skin of json.skins) skin.joints.push(base + i);
  });
  const physics = json.extensions.VRM.secondaryAnimation;
  const groups: number[] = [];
  for (const side of ['L', 'R']) {
    const hip = tailor.joint(`${side}_UpperLeg`);
    const knee = tailor.joint(`${side}_LowerLeg`);
    const foot = tailor.joint(`${side}_Foot`);
    for (const [from, to, radius] of [[hip, knee, 0.095], [knee, foot, 0.07]] as const) {
      const colliders = [0, 0.33, 0.66, 1].map((t) => ({ offset: { x: (to.at[0] - from.at[0]) * t, y: (to.at[1] - from.at[1]) * t, z: (to.at[2] - from.at[2]) * t }, radius: radius * (1 - t * 0.2) }));
      groups.push(physics.colliderGroups.length);
      physics.colliderGroups.push({ node: from.node, colliders });
    }
  }
  physics.boneGroups.push({
    comment: 'Coat', stiffiness: 0.55, gravityPower: 0, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.2, center: -1, hitRadius: 0.02,
    bones: tailor.springs, colliderGroups: groups,
  });
}

/** Spread edge colours a few texels into transparent areas. */
function bleed(tex: Pixels): Uint8Array {
  const { data, width, height } = tex;
  const filled = new Uint8Array(width * height);
  let front: number[] = [];
  for (let i = 0; i < width * height; i++) if (data[i * 4 + 3] > 8) filled[i] = 1;
  for (let i = 0; i < width * height; i++) if (filled[i]) front.push(i);
  if (front.length === 0 || front.length === width * height) return data;
  for (let pass = 0; pass < 12; pass++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % width;
      const y = (i / width) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const k = ny * width + nx;
        if (filled[k]) continue;
        filled[k] = 1;
        for (let c = 0; c < 3; c++) data[k * 4 + c] = data[i * 4 + c];
        next.push(k);
      }
    }
    front = next;
  }
  return data;
}

async function main(): Promise<void> {
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  const at = process.argv.indexOf('--only');
  const only = at >= 0 ? process.argv[at + 1].split(',') : null;
  const recipes = { ...RECIPES, ...enemyRecipes({ ramp, multiply, swatches, coatCloth }) };
  for (const [id, recipe] of Object.entries(recipes)) if (!only || only.includes(id) || (only[0] === 'enemies' && recipe.enemy)) await build(id, recipe);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
