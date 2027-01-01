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
import { reshapeMesh, reshapeSkeleton, smooth, type Rebuilt, type Shape, type V3 } from './lib/reshape';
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
  outfits?: Partial<Record<string, Grade>>;
  /** #149: the body's skin painted by place: `was` is the graded texel, or null where the source left the body out (under clothes). */
  skin?: (joint: Joints) => (p: V3, was: Rgb | null) => Rgb;
  /** Outline strength of this tile, 0..1 (the face keeps its own mask). */
  outline?: number;
  /** #129: a garment cut from the body's own surface and painted by place (`Suit`). */
  suit?: Suit;
  suits?: Partial<Record<string, Suit>>;
  /** How far the garment stands off the skin, m (default `SUIT_THICKNESS`). */
  thick?: number;
}

/** Joint positions after the reshape, by VRoid name without prefix. */
export type Joints = (name: string) => V3;
/** Colour of the garment at a point of the reshaped body, or null where it leaves the skin bare. */
export type Suit = (joint: Joints) => (p: V3) => Rgb | null;
/** Thickness of a suit, m. */
const SUIT_THICKNESS = 0.0045;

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
  /** #277: pixels drawn for one of `size` (default 1; only for bodies on one sheet): the layout, and with it what the game reads out by place, stays. */
  fine?: number;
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
  /** #149: room the legs ask of cloth that hangs round them. */
  stride?: number;
  /** Triangles to leave out, by source material, the name of the bone that carries them, the place, and which piece of its mesh (a strand of hair is one). */
  drop?: (material: string, bone: string, at: V3, piece: number) => boolean;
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

/* ------------------------------------------------------------------ */
/* Recipes                                                              */
/* ------------------------------------------------------------------ */

const SKIN_SHADE: Rgb = [0.93, 0.77, 0.735];
const CLOTH_SHADE: Rgb = [0.66, 0.6, 0.82];

const GOLD: Stop[] = [
  [0, '#3a1f12'],
  [0.3, '#8a5524'],
  [0.65, '#e7b65f'],
  [1, '#fff0c4'],
];

/** Cloth for a tailored coat: inked folds that widen toward the hem, a trim down both edges and round the hem. */
const coatCloth = (dark: string, mid: string, light: string, trim: string, lining = dark, panels = false): Grade => {
  const [d, m, l, t, n] = [dark, mid, light, trim, lining].map(hex);
  return (data, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const v = y / (h - 1);
      const half = w / 2;
      const side = panels ? Math.min(x % half, half - 1 - (x % half)) : Math.min(u, 1 - u) * w;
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

const bell = (x: number, at: number, r: number): number => Math.exp(-(((x - at) / r) ** 2));

/** #129: an hourglass: bust, a thin waist, full hips. */
const womanly = (p: V3): V3 => {
  let [x, y, z] = p;
  const side = Math.sign(x) || 1;
  const body = 1 - smooth(0.12, 0.17, y > 1.2 ? Math.abs(x) : 0);
  const waist = bell(y, 1.125, 0.075) * body;
  const hips = bell(y, 0.945, 0.1);
  const bust = Math.exp(-(((Math.abs(x) - 0.064) / 0.062) ** 2 + ((y - 1.282) / 0.062) ** 2)) * smooth(0.02, 0.07, -z) * body;
  const seat = Math.exp(-(((Math.abs(x) - 0.068) / 0.07) ** 2 + ((y - 0.925) / 0.075) ** 2)) * smooth(0.0, 0.07, z);
  x *= 1 - 0.13 * waist + 0.14 * hips;
  z = -0.02 + (z + 0.02) * (1 - 0.1 * waist);
  z += -0.036 * bust + 0.03 * seat;
  x += side * 0.007 * bust;
  y -= 0.004 * bust;
  return [x, y, z];
};

/** #129: a fighter: a flat, firm chest over a thin waist, shoulders that are broad but not padded. */
const manly = (p: V3): V3 => {
  let [x, y, z] = p;
  const side = Math.sign(x) || 1;
  const w = Math.abs(x);
  const torso = 1 - smooth(0.14, 0.28, w);
  const waist = bell(y, 1.1, 0.085) * (1 - smooth(0.2, 0.3, w));
  const chest = Math.exp(-(((w - 0.07) / 0.078) ** 2 + ((y - 1.335) / 0.075) ** 2)) * smooth(1.235, 1.3, y) * smooth(0.0, 0.06, -z);
  const back = bell(y, 1.34, 0.1) * smooth(0.0, 0.06, z) * torso;
  x += side * Math.min(w, 0.15) * (0.13 * bell(y, 1.33, 0.09) * torso - 0.11 * waist);
  z *= 1 - 0.08 * waist;
  z += -0.012 * chest + 0.01 * back;
  // Deltoids, upper arms and forearms.
  const round = y > 1.25 ? 0.13 * bell(w, 0.18, 0.05) + 0.1 * bell(w, 0.265, 0.05) + 0.08 * bell(w, 0.42, 0.05) : 0;
  y = 1.4 + (y - 1.4) * (1 + round);
  z *= 1 + round;
  return [x, y, z];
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
  sculpt: womanly,
  face: { eyeY: 1.566, eyeX: 0.044, eyes: [0.93, 0.84], jaw: 1.13, chin: 0.97, cheeks: 0.985 },
};

/** #126: a grown man: broad shoulders, a strong neck and jaw, narrow eyes. */
const MAN: Shape = {
  parts: {
    Hips: { scale: [1.0, 1.02, 1.03] },
    Spine: { scale: [1.0, 1.04, 1.04] },
    Chest: { scale: [1.07, 1.04, 1.03] },
    UpperChest: { scale: [1.16, 1.04, 1.03] },
    Neck: { scale: [1.14, 1.08, 1.14] },
    Head: { scale: [0.93, 0.95, 0.95] },
    Shoulder: { scale: [1.38, 1.04, 1.1] },
    UpperArm: { scale: [1.07, 1.18, 1.19] },
    LowerArm: { scale: [1.07, 1.14, 1.15] },
    Hand: { scale: [1.12, 1.12, 1.12] },
    UpperLeg: { scale: [1.06, 1.1, 1.08] },
    LowerLeg: { scale: [1.06, 1.12, 1.08] },
    Foot: { scale: [1.08, 1, 1.12] },
  },
  sculpt: manly,
  face: { eyeY: 1.602, eyeX: 0.046, eyes: [0.96, 0.84], jaw: 1.16, chin: 1.07, cheeks: 1 },
};

/** Fine woven tone, so a large panel isn't one flat colour. */
const weave = (c: Rgb, p: V3): Rgb => {
  const k = 1 + 0.035 * Math.sin(p[1] * 90 + Math.sin(p[0] * 40) * 2) * Math.sin(p[0] * 70 + p[2] * 60);
  return c.map((v) => Math.min(255, Math.round(v * k))) as Rgb;
};

/** #129, Seraphine: a high-necked bodice over a laced corset, fitted sleeves, trousers in thigh-high boots. */
const bodice = (cloth: string, deep: string, panel: string, corset: string, trim: string, boots: string): Suit => (joint) => {
  const [c, d, f, l, t, b] = [cloth, deep, panel, corset, trim, boots].map(hex);
  const [waist, chest, neck, hip, knee] = [joint('C_Spine')[1] + 0.055, joint('C_UpperChest')[1], joint('C_Neck')[1], joint('L_UpperLeg')[1], joint('L_LowerLeg')[1]];
  const [arm, elbow, hand] = ['L_UpperArm', 'L_LowerArm', 'L_Hand'].map((n) => Math.abs(joint(n)[0]));
  const under = chest - 0.075;
  const armY = joint('L_UpperArm')[1];
  return (p) => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < 0;
    if (y > armY - 0.052 && x > arm - 0.004) {
      if (x > hand - 0.012) return null;
      const u = (x - elbow) / (hand - elbow);
      // The seam runs over the shoulder, not through the armpit.
      if (x < arm + 0.006 && y > neck - 0.075) return t;
      if (u > 0.9 || Math.abs(u - 0.3) < 0.022) return t;
      if (u > 0.3) return Math.abs(Math.sin(u * 34)) < 0.12 ? d : l;
      return weave(c, p);
    }
    if (y > neck + 0.045) return null;
    if (y > neck + 0.036) return t;
    if (y > under) {
      const half = 0.016 + 0.05 * smooth(under, neck - 0.03, y);
      if (front && x < half) return x > half - 0.0055 ? t : Math.abs(p[0]) < 0.0022 ? d : weave(f, p);
      if (!front && x < 0.0025) return d;
      return weave(c, p);
    }
    const seam = under - 0.006 - 0.012 * Math.cos(Math.min(1, x / 0.13) * Math.PI);
    if (y > seam - 0.012 && y <= under) return y > seam - 0.004 ? weave(c, p) : t;
    if (y > waist) {
      // Boning, and laces down the front.
      if (front && x < 0.014) return Math.abs(Math.sin((y + (p[0] > 0 ? 1 : -1) * p[0] * 0.9) * 190)) < 0.45 ? t : d;
      if (front && x < 0.018) return d;
      const a = Math.atan2(p[0], -p[2]);
      return Math.abs(Math.sin(a * 5 + 0.7)) < 0.09 ? d : l;
    }
    const top = hip - (hip - knee) * 0.45;
    if (y > top) return weave(d, p);
    if (y > top - 0.014) return t;
    const cuff = top - 0.05;
    if (y > cuff) return b.map((v) => Math.min(255, v * 1.25)) as Rgb;
    if (Math.abs(y - knee) < 0.006) return t;
    return b;
  };
};

/** #129, Elian: a fitted jerkin with a leather harness, close sleeves and bare hands. */
const jerkin = (cloth: string, deep: string, side: string, leather: string, trim: string): Suit => (joint) => {
  const [c, d, s, l, t] = [cloth, deep, side, leather, trim].map(hex);
  const [hips, chest, neck] = [joint('C_Hips')[1], joint('C_UpperChest')[1], joint('C_Neck')[1]];
  const [arm, elbow, hand] = ['L_UpperArm', 'L_LowerArm', 'L_Hand'].map((n) => Math.abs(joint(n)[0]));
  return (p) => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < 0;
    if (y < hips - 0.02) return null;
    if (x > arm + 0.01 && y > chest - 0.1) {
      if (x > hand - 0.012) return null;
      const u = (x - arm) / (elbow - arm);
      if (Math.abs(u - 0.62) < 0.035 || Math.abs(u - 0.74) < 0.02) return l;
      return weave(s, p);
    }
    if (y > neck + 0.03) return null;
    if (y > neck + 0.02) return t;
    // Straps from the shoulders to the sides, under the chest and round the ribs.
    const strap = y - (chest - 0.075 + 0.03 * smooth(0, 0.14, x));
    if (Math.abs(strap) < 0.013) return Math.abs(Math.abs(strap) - 0.011) < 0.0018 ? d : l;
    const brace = x - (0.062 + 0.35 * Math.max(0, y - chest - 0.02));
    if (y > chest - 0.075 && Math.abs(brace) < 0.013) return Math.abs(Math.abs(brace) - 0.011) < 0.0018 ? d : l;
    if (front && x < 0.0035) return d;
    if (front && x < 0.0085) return t;
    // The chest's lower edge and the muscles of the belly, inked.
    if (front && y < chest - 0.09) {
      const v = (chest - 0.09 - y) / 0.055;
      if (x < 0.07 && Math.abs(v - Math.round(v)) < 0.035 && Math.round(v) > 0) return d;
      if (Math.abs(x - 0.072) < 0.0022) return d;
    }
    if (x > 0.105 + 0.02 * smooth(chest, neck, y) && y < chest + 0.02) return weave(s, p);
    return weave(c, p);
  };
};

/** #129: Seraphine's hair falls to her waist, with a lock before each shoulder. */
function longHair(t: Tailor): void {
  const head = t.joint('C_Head').at;
  const chest = t.joint('C_UpperChest').at;
  const spine = t.joint('C_Spine').at;
  const c: V3 = [0, head[1] + 0.075, head[2] + 0.004];
  const uv: UvRect = [0, 0.03, 1, 0.44];
  const n = 11;
  const chains: number[][] = [];
  for (const layer of [0, 1]) for (let k = 0; k < n - layer; k++) {
    // 0 is behind, ±1 beside the ears.
    const s = ((k + layer * 0.5) / (n - 1)) * 2 - 1;
    const a = s * 1.25;
    const dir: V3 = [Math.sin(a), 0, Math.cos(a)];
    const r = 0.088 - layer * 0.008;
    const long = spine[1] + 0.03 + 0.09 * s * s + 0.035 * Math.sin(k * 2.4) + layer * 0.05;
    const back = chest[2] + 0.112 - layer * 0.012;
    const at = (y: number, w: number, z: number): V3 => [s * w, y, z];
    const path: V3[] = [
      [dir[0] * r * 0.72, c[1] + 0.05, c[2] + dir[2] * r * 0.72],
      [dir[0] * r, c[1] - 0.02, c[2] + dir[2] * r],
      [Math.sin(s * 0.95) * r * 0.92, c[1] - 0.09, c[2] + Math.cos(s * 0.95) * r * 0.96 + 0.004],
      at(chest[1] + 0.085, 0.082, back - 0.014 * s * s - 0.004),
      at(chest[1] - 0.03, 0.108, back - 0.02 * s * s + 0.006),
      at((chest[1] + long) / 2 - 0.02, 0.105, back - 0.028 * s * s + 0.002),
      at(long, 0.085, back - 0.03 * s * s + 0.008),
    ];
    // The layer beneath rides on the chains of the one above.
    const chain = t.lock(`LongHair${k}`, path, path.map((_, i): V3 => (i < 3 ? dir : [s * 0.45, 0, 1])), (u) => (0.031 + 0.012 * layer) * Math.min(1, 0.45 + u * 2.2) * Math.pow(Math.max(0, 1 - u ** 5), 0.8) + 0.0006, (u) => 0.0095 * Math.pow(Math.max(0, 1 - u ** 4), 0.7) + 0.0004, 2, uv, layer ? chains[k] : undefined);
    chains.push(chain);
  }
  t.both((side, m) => {
    for (const [i, dx, len] of [[0, -0.012, 0], [1, 0.006, 0.05]] as const) {
      const x = 0.079 + dx * 0.4;
      const path: V3[] = [
        m([-x * 0.82, c[1] + 0.045, c[2] - 0.055]), m([-x - 0.004, c[1] - 0.02, c[2] - 0.06]), m([-x - 0.002, c[1] - 0.09, c[2] - 0.062]),
        m([-0.07 - dx, chest[1] + 0.1, chest[2] - 0.08]), m([-0.086 - dx, chest[1] + 0.0, chest[2] - 0.15]), m([-0.084 - dx, chest[1] - 0.1 + len, chest[2] - 0.15]),
      ];
      t.lock(`FrontHair${side}${i}`, path, path.map((_, q): V3 => (q < 3 ? m([-1, 0, -0.35]) : m([-0.3, 0, -1]))), (u) => 0.017 * Math.min(1, 0.5 + u * 2) * Math.pow(Math.max(0, 1 - u ** 4), 0.8) + 0.0005, (u) => 0.0065 * Math.pow(Math.max(0, 1 - u ** 4), 0.7) + 0.0004, 2, uv);
    }
  });
}

/* #149: ink and the seaside ------------------------------------------ */

/** A drawn line: 1 on it, 0 beside it. `d` is the distance from it, `w` its half width, m. */
const stroke = (d: number, w = 0.0016): number => 1 - smooth(w * 0.55, w * 1.7, Math.abs(d));
/** Distance from a curve y = f(x) … only between `from` and `to`, thinning toward both ends. */
const between = (v: number, from: number, to: number): number => {
  const t = (v - from) / (to - from);
  return t <= 0 || t >= 1 ? 0 : Math.min(1, 4.5 * Math.min(t, 1 - t));
};
const tint = (c: Rgb, by: Rgb, k: number): Rgb => c.map((v, i) => Math.round(v + (by[i] - v) * k)) as Rgb;

const INK_FAIR = hex('#a8604f');
const INK_TAN = hex('#8a4a36');

/** A fold drawn as an animator does: a line, and a soft shade on its lower side. */
const crease = (d: number, w = 0.0015): number => Math.max(stroke(d, w), 0.34 * smooth(-0.0002, 0.0012, d) * (1 - smooth(0.0035, 0.0095, d)));

/**
 * #149: folds where cloth pulls: from the armpit over chest and shoulder, at
 * the bend of the elbow and above the cuff, at the waist, from the crotch over
 * the thighs, and round the ankles of the boots. Each in a darker tone of what
 * it lies on; leather and trims take them more faintly by their own colour.
 */
const creased = (suit: Suit): Suit => (joint) => {
  const paint = suit(joint);
  const [armX, elbow, hand] = ['L_UpperArm', 'L_LowerArm', 'L_Hand'].map((n) => Math.abs(joint(n)[0]));
  const [armY, armZ] = [joint('L_UpperArm')[1], joint('L_LowerArm')[2]];
  const [hips, hip, knee, foot] = ['C_Hips', 'L_UpperLeg', 'L_LowerLeg', 'L_Foot'].map((n) => joint(n)[1]);
  const legX = Math.abs(joint('L_LowerLeg')[0]);
  return (p) => {
    const c = paint(p);
    if (!c) return c;
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < 0;
    let k = 0;
    const add = (v: number): void => { if (v > k) k = v; };
    if (x > armX + 0.012 && y > armY - 0.075) {
      const v = y - armY;
      // The bend of the elbow: short lines fanning from its inner side.
      if (p[2] < armZ + 0.012) for (const q of [-2, -1, 0, 1, 2]) add(crease((x - elbow - q * 0.013 - q * 0.75 * Math.abs(v + 0.004)) * (q < 0 ? -1 : 1), 0.0014) * between(v + 0.1, 0.066 + 0.006 * Math.abs(q), 0.13 - 0.007 * Math.abs(q)));
      // Cloth gathers above the cuff, and hangs a little under the upper arm.
      for (const q of [0, 1, 2]) add(0.75 * crease(x - (hand - 0.052 - q * 0.017) - 0.3 * v * (q % 2 ? 1 : -1), 0.0012) * between(v + 0.1, 0.07, 0.13));
      add(0.8 * crease(-(v + 0.02 + 0.1 * (x - armX)), 0.0013) * between(x, armX + 0.03, elbow - 0.045));
    }
    // From the armpit: over the chest in front, over the blade behind.
    const [ax, ay] = [x - (armX - 0.004), y - (armY - 0.062)];
    const r = Math.hypot(ax, ay);
    const a = Math.atan2(ay, -ax);
    if (y > hips + 0.1) for (const [at, from, to] of (front ? [[0.95, 0.018, 0.088], [0.52, 0.02, 0.07], [0.08, 0.022, 0.082], [-0.5, 0.02, 0.066]] : [[0.8, 0.02, 0.1], [0.3, 0.022, 0.085], [-0.35, 0.022, 0.1]]) as ReadonlyArray<readonly [number, number, number]>) add(crease(r * Math.sin(a - at) + 1.6 * (r - from) * (r - to), 0.0014) * between(r, from, to) * (Math.abs(a - at) < 1 ? 1 : 0));
    // At the waist, in from the sides.
    if (x < armX) for (const q of [0, 1, 2]) add(0.85 * crease(-(y - (hips + 0.062 + q * 0.024 + (q % 2 ? -0.22 : 0.26) * (x - 0.1))), 0.0013) * between(x, 0.052 + 0.012 * q, 0.15));
    // Over the thighs, from where the legs meet.
    if (front && y < hip + 0.05) for (const at of [0.5, 0.2, -0.15]) {
      const [tx, ty] = [x - 0.008, y - (hip - 0.035)];
      const d = Math.hypot(tx, ty);
      add(0.85 * crease(-d * Math.sin(Math.atan2(ty, tx) - at), 0.0013) * between(d, 0.022, 0.1 - 0.02 * Math.abs(at)) * (tx > 0 ? 1 : 0));
    }
    // The knee, and the ankle.
    if (y < hip - 0.1) {
      const w = x - legX;
      add(0.7 * crease(y - (knee - 0.03 + 5 * w * w), 0.0013) * between(w, -0.034, 0.034) * (front ? 1 : 0.6));
      add(0.6 * crease(-(y - (knee + 0.034 - 4 * w * w)), 0.0012) * between(w, -0.03, 0.03) * (front ? 0 : 1));
      const round = Math.atan2(w, -(p[2] - 0.02));
      for (const q of [0, 1, 2]) add(0.8 * crease(y - (foot + 0.028 + q * 0.019 + 0.006 * Math.sin(round * 2 + q * 2.3)), 0.0013) * (0.55 + 0.45 * Math.sin(round * 1.5 + q * 2)));
    }
    return k > 0 ? tint(c, [c[0] * 0.42 + 8, c[1] * 0.34 + 4, c[2] * 0.46 + 14], k * 0.85) : c;
  };
};

/** Seraphine's bare skin: even and fair, a flush on knees and elbows, a few fine lines as an animator draws them. */
const fairSkin = (joint: Joints) => {
  const [base, flush] = [hex('#fde4d6'), hex('#f6b8a4')];
  const [chest, neck, knee, foot] = ['C_UpperChest', 'C_Neck', 'L_LowerLeg', 'L_Foot'].map((n) => joint(n));
  const elbow = Math.abs(joint('L_LowerArm')[0]);
  const shoulder = Math.abs(joint('L_UpperArm')[0]);
  return (p: V3, was: Rgb | null): Rgb => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < chest[2] - 0.01;
    // Hands keep their painted nails and knuckles.
    const lit = was ? (was[0] * 0.3 + was[1] * 0.59 + was[2] * 0.11) / 255 : 0;
    const c = was && lit > 0.62 && x > elbow + 0.1 && y > 1 ? was : base;
    const legs = y < knee[1] + 0.12;
    let warm = 0.32 * bell(y, knee[1] - 0.012, 0.03) * (legs ? 1 : 0) + (y > 1 ? 0.28 * bell(x, elbow, 0.022) + 0.22 * bell(x, shoulder + 0.02, 0.03) : 0);
    if (y < foot[1]) warm += 0.18;
    let ink = 0;
    if (y > 1 && x < shoulder) {
      // Collar bones, and the hollow between the shoulder blades.
      if (front) ink = Math.max(ink, stroke(y - (neck[1] - 0.02 + 0.16 * (x - 0.02))) * between(x, 0.018, shoulder * 0.92));
      else {
        ink = Math.max(ink, stroke(p[0], 0.0013) * between(y, chest[1] - 0.05, neck[1] - 0.01));
        ink = Math.max(ink, stroke(x - (0.062 + 0.1 * (chest[1] + 0.06 - y) ** 2 * 9)) * between(y, chest[1] - 0.045, chest[1] + 0.075));
      }
    }
    if (legs && p[2] < knee[2]) ink = Math.max(ink, 0.7 * stroke(y - (knee[1] - 0.034 + 6 * (x - Math.abs(knee[0])) ** 2)) * between(x - Math.abs(knee[0]), -0.022, 0.022));
    return tint(tint(c, flush, Math.min(0.5, warm)), INK_FAIR, ink * 0.62);
  };
};

/** Elian's: the painted shorts and socks come off; a trained body's lines, drawn lightly. */
const trainedSkin = (joint: Joints) => {
  const [base, deep] = [hex('#f3d3b6'), hex('#dfa688')];
  const [chest, neck, hips, knee] = ['C_UpperChest', 'C_Neck', 'C_Hips', 'L_LowerLeg'].map((n) => joint(n));
  const [shoulder, elbow] = ['L_UpperArm', 'L_LowerArm'].map((n) => Math.abs(joint(n)[0]));
  const under = chest[1] - 0.088;
  return (p: V3, was: Rgb | null): Rgb => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < chest[2] - 0.008;
    const lit = was ? (was[0] * 0.3 + was[1] * 0.59 + was[2] * 0.11) / 255 : 0;
    let c = was && lit > 0.72 && y > knee[1] - 0.06 ? was : base;
    let ink = 0;
    let soft = 0;
    if (y > hips[1] - 0.02 && x < shoulder + 0.02) {
      if (front) {
        // Collar bones, chest, the line down the middle, three rows of belly, the flanks.
        ink = Math.max(ink, stroke(y - (neck[1] - 0.018 + 0.12 * (x - 0.02))) * between(x, 0.02, shoulder * 0.95));
        const pec = under + 0.034 * Math.min(1, Math.abs(x - 0.075) / 0.085) ** 2.4;
        ink = Math.max(ink, stroke(y - pec, 0.002) * between(x, 0.006, 0.158));
        soft = Math.max(soft, 0.55 * smooth(-0.022, 0, y - pec) * (y < pec ? 1 : 0) * between(x, 0.01, 0.15));
        ink = Math.max(ink, stroke(p[0], 0.0015) * between(y, hips[1] + 0.09, chest[1] + 0.05) * 0.85);
        for (const [k, at] of [[0, 0.052], [1, 0.104], [2, 0.155]] as const) ink = Math.max(ink, (0.75 - k * 0.1) * stroke(y - (under - at + 0.006 * Math.cos(x * 40))) * between(x, 0.006, 0.062));
        ink = Math.max(ink, 0.7 * stroke(x - (0.07 + 0.012 * Math.sin((under - y) * 16))) * between(y, hips[1] + 0.06, under - 0.02));
        // The hips' slant, into the waistband.
        ink = Math.max(ink, 0.8 * stroke(x - (0.05 + 0.95 * (y - hips[1] + 0.0))) * between(y, hips[1] + 0.012, hips[1] + 0.09));
        for (const at of [0.03, 0.058, 0.086]) ink = Math.max(ink, 0.5 * stroke(y - (under - at + 0.45 * (x - 0.12))) * between(x, 0.108, 0.136));
      } else {
        ink = Math.max(ink, stroke(p[0], 0.0019) * between(y, hips[1] + 0.03, neck[1]));
        ink = Math.max(ink, 0.9 * stroke(x - (0.08 + 5.5 * (chest[1] + 0.02 - y) ** 2)) * between(y, chest[1] - 0.075, chest[1] + 0.085));
        ink = Math.max(ink, 0.7 * stroke(x - (0.135 - 0.42 * (chest[1] - 0.1 - y))) * between(y, hips[1] + 0.1, chest[1] - 0.09));
        soft = Math.max(soft, 0.35 * bell(x, 0, 0.016) * smooth(hips[1], chest[1], y));
      }
    }
    if (y > 1.1 && x > shoulder) {
      // Shoulder cap, the arm's own line, the elbow.
      const u = (x - shoulder) / (elbow - shoulder);
      ink = Math.max(ink, 0.85 * stroke((x - (shoulder + 0.118 - 6 * (y - 1.4) ** 2)) * 0.8, 0.0018) * (front || p[2] > 0.02 ? 1 : 0.2));
      if (p[2] < chest[2]) ink = Math.max(ink, 0.55 * stroke(y - (joint('L_UpperArm')[1] - 0.012)) * between(u, 0.5, 0.92));
      soft = Math.max(soft, 0.3 * bell(x, elbow, 0.02));
    }
    if (y < knee[1] + 0.14 && p[2] < knee[2]) {
      const k = x - Math.abs(knee[0]);
      ink = Math.max(ink, 0.7 * stroke(y - (knee[1] - 0.036 + 7 * k * k)) * between(k, -0.028, 0.028));
      ink = Math.max(ink, 0.45 * stroke(y - (knee[1] + 0.036 - 7 * k * k)) * between(k, -0.026, 0.026));
    }
    c = tint(c, deep, soft);
    return tint(c, INK_TAN, ink * 0.66);
  };
};

/** Blossoms strewn over a cloth: `u`, `v` in metres. Null where the ground shows. */
const blossoms = (u: number, v: number, cell: number, petal: Rgb, heart: Rgb, whole: (u: number, v: number) => boolean = () => true): Rgb | null => {
  const [i, j] = [Math.floor(u / cell), Math.floor(v / cell)];
  const rnd = (k: number): number => {
    const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  if (rnd(1) < 0.24) return null;
  // Only where all of it fits.
  if (!whole((i + 0.5 + (rnd(2) - 0.5) * 0.3) * cell, (j + 0.5 + (rnd(3) - 0.5) * 0.3) * cell)) return null;
  const x = u / cell - i - 0.5 - (rnd(2) - 0.5) * 0.3;
  const y = v / cell - j - 0.5 - (rnd(3) - 0.5) * 0.3;
  const r = Math.hypot(x, y) / (0.27 + 0.12 * rnd(4));
  const a = Math.atan2(y, x) + rnd(5) * 6;
  const edge = 0.72 + 0.28 * Math.abs(Math.cos(a * 2.5));
  if (r > edge) return null;
  if (r < 0.2) return heart;
  return Math.abs(Math.sin(a * 2.5)) > 0.985 && r > 0.25 ? tint(petal, heart, 0.35) : petal;
};
const round = (p: V3, z: number, r: number): number => Math.atan2(p[0], -(p[2] - z)) * r;

/** Her seaside colours: swimsuit, its fine lines, side panel, trim; sarong above and at the hem, its folds, blossoms and their hearts. */
type HerSea = Record<'suit' | 'line' | 'panel' | 'trim' | 'top' | 'low' | 'fold' | 'petal' | 'heart', string>;
const HER_SEA: Record<string, HerSea> = {
  // The owner's favourite: ivory, with gold seams so it reads as cloth in the lowest sun.
  ivory: { suit: '#fbf6ec', line: '#e4d9d2', panel: '#f4ece2', trim: '#d9ab55', top: '#5cc4b8', low: '#1f6f9e', fold: '#1a4f78', petal: '#fbf4ee', heart: '#f0b860' },
  lagoon: { suit: '#24689a', line: '#174a74', panel: '#3fb5ae', trim: '#e6c070', top: '#5cc4b8', low: '#1f6f9e', fold: '#1a4f78', petal: '#fbf4ee', heart: '#f0b860' },
  coral: { suit: '#d9584f', line: '#a83a3c', panel: '#f08a62', trim: '#f0cc80', top: '#ffc27a', low: '#d9506a', fold: '#8f2f56', petal: '#fff4ea', heart: '#f6c65a' },
  midnight: { suit: '#2a2750', line: '#17152f', panel: '#54459a', trim: '#cfd4ea', top: '#7a68c4', low: '#241f52', fold: '#120f30', petal: '#e6dcff', heart: '#f2d68a' },
};
/** His: shirt, its edges, blossoms and hearts; shorts, their gathers, cord and hems. */
type HisSea = Record<'shirt' | 'edge' | 'petal' | 'heart' | 'shorts' | 'gather' | 'cord', string>;
const HIS_SEA: Record<string, HisSea> = {
  lagoon: { shirt: '#2c7f9c', edge: '#1d5c78', petal: '#f4f1ea', heart: '#f0c070', shorts: '#28344f', gather: '#1a2237', cord: '#f1ede4' },
  ivory: { shirt: '#f3ead8', edge: '#c9b48c', petal: '#3f9db0', heart: '#f0c070', shorts: '#2c5f7c', gather: '#1d445c', cord: '#f1ede4' },
  coral: { shirt: '#c9483f', edge: '#8f2c30', petal: '#f8ead6', heart: '#f6c65a', shorts: '#3a3440', gather: '#25212b', cord: '#f3e6d4' },
  midnight: { shirt: '#23233a', edge: '#121222', petal: '#b9a6e8', heart: '#f2d68a', shorts: '#4a4e66', gather: '#33364a', cord: '#d8daea' },
};
const dyed = <P, T>(palettes: Record<string, P>, first: string, make: (p: P) => T): { base: T; others: Record<string, T> } => ({
  base: make(palettes[first]),
  others: Object.fromEntries(Object.entries(palettes).filter(([id]) => id !== first).map(([id, p]) => [id, make(p)])),
});

/** Seraphine: a one-piece with a high halter neck, gold edges and seams, and a panel down each side. */
const onePiece = (c: HerSea): Suit => (joint) => {
  const [cloth, deep, sea, gold] = [c.suit, c.line, c.panel, c.trim].map(hex);
  const lining = hex(c.top);
  const [hip, chest, neck, waist] = [joint('L_UpperLeg'), joint('C_UpperChest'), joint('C_Neck'), joint('C_Spine')];
  const [arm, armY] = [Math.abs(joint('L_UpperArm')[0]), joint('L_UpperArm')[1]];
  return (p) => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < chest[2];
    // Above the armpit this far out is arm; below it, the side of the chest.
    if (x > arm - 0.004 && y > armY - 0.052) return null;
    // Out of the garment by this much (m, negative inside): neck, armholes, back, legs.
    let out: number;
    if (y > chest[1] - 0.03) {
      const half = 0.175 - 0.057 * smooth(chest[1] - 0.03, chest[1] + 0.012, y) - 0.074 * smooth(chest[1] - 0.01, neck[1] + 0.02, y);
      out = front ? Math.max(x - half, y - neck[1] - 0.026) : y - (chest[1] - 0.028);
      // The halter closes behind the neck.
      if (!front && y > neck[1] - 0.002 && y < neck[1] + 0.026) out = Math.abs(y - neck[1] - 0.012) - 0.014;
    } else {
      // Cut like short trousers: the sarong opens over cloth.
      out = hip[1] - 0.125 - y;
    }
    if (out > 0) return null;
    if (out > -0.0055) return gold;
    if (y < hip[1] + 0.03) return weave(lining, p);
    if (y < chest[1] - 0.05) {
      // By the angle round the body: a line at a fixed width smears where the side turns away.
      const turn = Math.atan2(x, Math.abs(p[2] - waist[2])) - 1.02;
      if (Math.abs(turn) * 0.11 < 0.0022) return gold;
      if (turn > 0) return weave(sea, p);
    }
    // Two seams run from the neck to the waist: pale cloth needs them to read as cloth in a low sun.
    if (front && c === HER_SEA.ivory) {
      const seam = 0.034 + 0.03 * bell(y, chest[1] - 0.06, 0.07) - 0.012 * bell(y, waist[1] + 0.03, 0.06);
      if (Math.abs(x - seam) < 0.0021) return gold;
    }
    // A few soft folds where it gathers at the neck.
    if (front && y > chest[1] - 0.05 && Math.abs(Math.sin(p[0] * 150 * (1 + (y - chest[1]) * 2))) < 0.09) return deep;
    return weave(cloth, p);
  };
};

/** Her sarong: sea-green sinking into deep blue at the hem, white blossoms, a gold edge. */
const sarongCloth = (c: HerSea): Grade => (data, w, h) => {
  const [top, low, white, heart, gold, dark] = [c.top, c.low, c.petal, c.heart, c.trim, c.fold].map(hex);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    const v = y / (h - 1);
    const fold = Math.sin((u - 0.5) * 60 + Math.sin(v * 2.4 + u * 8) * 0.9) * (0.4 + 0.6 * v);
    let o = tint(top, low, smooth(0.1, 0.95, v));
    o = tint(o, fold < -0.45 ? dark : hex('#ffffff'), fold < -0.45 ? 0.24 : fold > 0.7 ? 0.14 : 0);
    if (v > 0.3) o = blossoms(u * 1.3, v * 0.62, 0.085 + 0.02 * v, white, heart) ?? o;
    const side = Math.min(u, 1 - u) * w;
    if (v > 0.972 || side < w * 0.008) o = gold;
    data.set(o, (y * w + x) * 4);
  }
};

/** Elian: an open shirt with white blossoms over deep-water shorts. */
const beachShirt = (c: HisSea): Suit => (joint) => {
  const [ground, deep, white, heart, shorts, shortsDeep, cord] = [c.shirt, c.edge, c.petal, c.heart, c.shorts, c.gather, c.cord].map(hex);
  const [hips, chest, neck, knee] = ['C_Hips', 'C_UpperChest', 'C_Neck', 'L_LowerLeg'].map((n) => joint(n));
  const [arm, elbow] = ['L_UpperArm', 'L_LowerArm'].map((n) => Math.abs(joint(n)[0]));
  const band = hips[1] + 0.03;
  const leg = hips[1] - (hips[1] - knee[1]) * 0.5;
  return (p) => {
    const x = Math.abs(p[0]);
    const y = p[1];
    const front = p[2] < chest[2];
    if (y <= band) {
      if (y < leg) return null;
      if (y < leg + 0.008) return cord;
      if (y > band - 0.03) {
        if (front && x > 0.006 && x < 0.011) return cord;
        return Math.abs(Math.sin(round(p, hips[2], 0.13) * 260)) < 0.22 ? shortsDeep : shorts;
      }
      return weave(shorts, p);
    }
    const sleeve = x > arm - 0.004 && y > chest[1] - 0.12;
    if (sleeve) {
      const u = (x - arm) / (elbow - arm);
      if (u > 0.66) return null;
      if (u > 0.62) return deep;
      return blossoms(x + 2, Math.atan2(p[2] - joint('L_UpperArm')[2], y - joint('L_UpperArm')[1]) * 0.055 + 3, 0.062, white, heart) ?? weave(ground, p);
    }
    if (y > neck[1] + 0.012) return null;
    if (front) {
      const open = 0.05 + 0.055 * smooth(chest[1] + 0.03, hips[1] + 0.05, y) - 0.012 * smooth(chest[1], neck[1], y);
      if (x < open) return null;
      if (x < open + 0.013) return deep;
    }
    // Over the shoulders the print lies flat, seen from above.
    if (y > chest[1] + 0.04) return blossoms(p[0] + 1, p[2] + 2, 0.066, white, heart, (_, v) => Math.abs(v - 2 - chest[2]) < 0.03) ?? weave(ground, p);
    return blossoms(round(p, chest[2], 0.14) + 1, y, 0.066, white, heart, (u, v) => v < chest[1] + 0.012 && (!front || Math.abs(u - 1) > 0.115)) ?? weave(ground, p);
  };
};

/** The same shirt's loose tails. */
const shirtCloth = (p: HisSea): Grade => (data, w, h) => {
  const [ground, deep, white, heart] = [p.shirt, p.edge, p.petal, p.heart].map(hex);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = [x / (w - 1), y / (h - 1)];
    const fold = Math.sin(u * 44 + v * 3);
    let c = blossoms(u * 0.86, v * 0.2, 0.066, white, heart) ?? tint(ground, deep, fold < -0.5 ? 0.5 : 0);
    if (v > 0.95 || Math.min(u, 1 - u) < 0.01) c = deep;
    data.set(c, (y * w + x) * 4);
  }
};

/** A five-petalled flower facing `out`. */
function flower(t: Tailor, at: V3, out: V3, size: number, petal: UvRect, heart: UvRect, node: number): void {
  const l = Math.hypot(...out);
  const n = out.map((v) => v / l) as V3;
  const side: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2] / Math.hypot(n[0], n[2]), 0, n[0] / Math.hypot(n[0], n[2])];
  const up: V3 = [n[1] * side[2] - n[2] * side[1], n[2] * side[0] - n[0] * side[2], n[0] * side[1] - n[1] * side[0]];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    const d = side.map((v, i) => v * Math.cos(a) + up[i] * Math.sin(a)) as V3;
    const c = at.map((v, i) => v + d[i] * size * 0.58) as V3;
    const lean = n.map((v, i) => v - d[i] * 0.42) as V3;
    t.plate(c, [size * 0.5, size * 0.5, size * 0.5], lean, d, [0, Math.PI * 2], [0.001, 0.95], [[node, 1]], petal, 5);
  }
  t.plate(at.map((v, i) => v + n[i] * size * 0.16) as V3, [size * 0.24, size * 0.24, size * 0.24], n, side, [0, Math.PI * 2], [0.001, 1.5], [[node, 1]], heart, 5);
}

/** A ring round a limb. */
function band(t: Tailor, at: V3, along: V3, r: number, wide: number, node: number, uv: UvRect, squash = 1): void {
  const l = Math.hypot(...along);
  const d = along.map((v) => v / l) as V3;
  const a: V3 = Math.abs(d[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
  const b: V3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const ring = (k: number, q: number): { at: V3; a: V3; b: V3 } => ({ at: at.map((v, i) => v + d[i] * k) as V3, a: a.map((v) => v * q) as V3, b: b.map((v) => v * q * squash) as V3 });
  t.loft([ring(-wide, r), ring(-wide * 0.6, r + 0.003), ring(wide * 0.6, r + 0.003), ring(wide, r)], [[node, 1]], uv, { cols: 17 });
}

/** The same person, dressed for the sea. */
function seaside(from: Recipe, who: 'seraphine' | 'elian'): Recipe {
  const woman = who === 'seraphine';
  const her = {
    suit: dyed(HER_SEA, 'ivory', onePiece),
    sarong: dyed(HER_SEA, 'ivory', sarongCloth),
    trims: dyed(HER_SEA, 'ivory', (c) => swatches(c.top, c.trim, '#fff6f2', '#f3a0b4', c.heart, c.suit)),
  };
  const his = {
    suit: dyed(HIS_SEA, 'lagoon', beachShirt),
    tails: dyed(HIS_SEA, 'lagoon', shirtCloth),
    trims: dyed(HIS_SEA, 'lagoon', (c) => swatches(c.shirt, c.edge, c.shorts, c.cord, '#6b4a32', '#c6cfe0')),
  };
  const sheets = from.sheets.map((sheet): Sheet => {
    if (/SKIN/.test(sheet.name)) return { ...sheet, tiles: sheet.tiles.map((tile) => (tile.material?.source.includes('_Body_00_SKIN') ? { ...tile, grade: undefined, skin: woman ? fairSkin : trainedSkin } : tile)) };
    if (!/CLOTH/.test(sheet.name)) return sheet;
    return {
      ...sheet,
      // Light cloth in the sun: a paler shade than wool and leather.
      shade: [0.8, 0.76, 0.9],
      tiles: woman
        ? [
            { suit: her.suit.base, suits: her.suit.others, rect: [0, 0, 1280, 1280], thick: 0.0035 },
            { paint: her.sarong.base, outfits: her.sarong.others, rect: [0, 1280, 1280, 640] },
            { paint: her.trims.base, outfits: her.trims.others, rect: [0, 1920, 1280, 128] },
            { material: /_HAIR_02/, rect: [1280, 512, 256, 512], grade: ramp(GOLD) },
          ]
        : [
            { suit: his.suit.base, suits: his.suit.others, rect: [0, 0, 1280, 1280], thick: 0.008 },
            { paint: his.tails.base, outfits: his.tails.others, rect: [0, 1280, 1280, 640] },
            { paint: his.trims.base, outfits: his.trims.others, rect: [0, 1920, 1280, 128] },
          ],
    };
  });
  return {
    ...from,
    out: from.out.replace('.vrm', '-seaside.vrm'),
    title: `${from.title} · seaside`,
    stride: woman ? 1.3 : 1,
    drop: (material) => /Tops|Shoes|Bottoms/.test(material),
    sheets,
    tailor: (t, rect) => {
      const swatch = (k: number): UvRect => rect(160 * k + 24, 1920 + 20, 112, 88);
      const hips = t.joint('C_Hips');
      const z = hips.at[2] + 0.004;
      if (woman) {
        // The sarong is tied on her left hip and opens there when she strides.
        const top = hips.at[1] + 0.045;
        t.coat({ name: 'Sarong', arc: [0.62, Math.PI * 2 + 0.44], chains: 10, top, hem: 0.24, waist: [0.15, 0.128], skirt: [0.235, 0.228], z, front: 0, flare: (u) => 0.62 * smooth(0, 0.2, u) + 0.38 * u, uv: rect(0, 1280, 1280, 640) });
        const wrap = (y: number, a: number, b: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y, z], a: [a, 0, 0], b: [0, 0, b] });
        t.loft([wrap(top + 0.014, 0.143, 0.121), wrap(top + 0.005, 0.152, 0.13), wrap(top - 0.013, 0.157, 0.135), wrap(top - 0.024, 0.153, 0.131)], [[hips.node, 1]], swatch(0), { cols: 33 });
        const knot: V3 = [-0.09, top - 0.004, z - 0.117];
        flower(t, knot, [-0.55, 0.12, -0.8], 0.034, swatch(2), swatch(4), hips.node);
        const head = t.joint('C_Head');
        flower(t, [-0.083, head.at[1] + 0.135, head.at[2] - 0.028], [-0.86, 0.22, -0.42], 0.034, swatch(2), swatch(4), head.node);
        flower(t, [-0.092, head.at[1] + 0.102, head.at[2] - 0.004], [-0.95, 0.0, -0.2], 0.022, swatch(3), swatch(4), head.node);
        t.both((side, m) => {
          const [upper, arm, hand, foot, knee] = ['UpperArm', 'LowerArm', 'Hand', 'Foot', 'LowerLeg'].map((n) => t.joint(`${side}_${n}`));
          const mix = (a: V3, b: V3, k: number): V3 => a.map((v, i) => v + (b[i] - v) * k) as V3;
          if (side === 'L') band(t, mix(upper.at, arm.at, 0.52), m([1, 0, 0]), 0.0395, 0.006, upper.node, swatch(1));
          band(t, mix(arm.at, hand.at, 0.9), m([1, 0, 0]), 0.0265, 0.004, arm.node, swatch(1));
          if (side === 'R') band(t, mix(knee.at, foot.at, 0.9), [0, 1, 0], 0.037, 0.003, knee.node, swatch(1), 1.12);
        });
        longHair(t);
        return;
      }
      const spine = t.joint('C_Spine');
      t.coat({ name: 'Shirt', arc: [0.86, Math.PI * 2 - 0.86], chains: 6, top: spine.at[1] + 0.03, hem: hips.at[1] - 0.045, waist: [0.137, 0.115], skirt: [0.183, 0.163], z, front: 0, flare: (u) => u, uv: rect(0, 1280, 1280, 640) });
      const [neck, chest] = [t.joint('C_Neck'), t.joint('C_UpperChest')];
      const ring = (y: number, a: number, b: number, dz: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y, neck.at[2] + dz], a: [a, 0, 0], b: [0, 0, b] });
      // An open collar, turned down.
      t.loft([ring(neck.at[1] - 0.012, 0.08, 0.076, 0.004), ring(neck.at[1] + 0.03, 0.078, 0.072, 0.008), ring(neck.at[1] + 0.012, 0.104, 0.09, 0.008)], [[neck.node, 0.35], [chest.node, 0.65]], swatch(1), { from: -Math.PI / 2 + 0.8, to: Math.PI * 1.5 - 0.8, cols: 25 });
      t.both((side) => {
        // Loose legs over the shorts.
        const [thigh, knee] = [t.joint(`${side}_UpperLeg`), t.joint(`${side}_LowerLeg`)];
        const s = side === 'L' ? -1 : 1;
        const at = (k: number, r: number): { at: V3; a: V3; b: V3 } => ({ at: [thigh.at[0] + (knee.at[0] - thigh.at[0]) * k + s * 0.012, thigh.at[1] + (knee.at[1] - thigh.at[1]) * k, thigh.at[2] + (knee.at[2] - thigh.at[2]) * k + 0.004], a: [r, 0, 0], b: [0, 0, r * 1.06] });
        t.loft([at(0.16, 0.088), at(0.34, 0.096), at(0.5, 0.1), at(0.6, 0.103)], [[thigh.node, 1]], swatch(2), { cols: 21 });
        t.loft([at(0.585, 0.105), at(0.61, 0.105)], [[thigh.node, 1]], swatch(3), { cols: 21 });
      });
      const [arm, hand] = [t.joint('R_LowerArm'), t.joint('R_Hand')];
      band(t, arm.at.map((v, i) => v + (hand.at[i] - v) * 0.88) as V3, [1, 0, 0], 0.034, 0.007, arm.node, swatch(4));
    },
  };
}

const RECIPES: Record<string, Recipe> = {
  // Seraphine, the Dawnsworn: ivory-blonde hair, plum coat, gold trim, aether eyes.
  seraphine: {
    source: '.cache/assets-src/vrm/x/avatarsample_d_darkness/AvatarSample_D_Darkness.vrm',
    out: 'public/assets/models/vrm/seraphine.vrm',
    title: 'AURELITH Seraphine (reshaped; VRoid AvatarSample_D, CC0)',
    shape: WOMAN,
    // #129: her wide coat goes; bodice, corset and boots follow the body, a split tail hangs from the belt.
    drop: (material) => /Tops/.test(material),
    tailor: (t, rect) => {
      const swatch = (k: number): UvRect => rect(160 * k + 24, 1920 + 20, 112, 88);
      const hips = t.joint('C_Hips');
      const spine = t.joint('C_Spine');
      const waist = spine.at[1] + 0.05;
      const z = hips.at[2] + 0.004;
      // Two tails, so a leg that swings back passes between them.
      for (const [k, arc] of [[0, [1.0, Math.PI - 0.6]], [1, [Math.PI + 0.6, Math.PI * 2 - 1.0]]] as Array<[number, [number, number]]>) t.coat({ name: `Coat${'LR'[k]}`, arc, chains: 5, top: waist - 0.004, hem: 0.36, waist: [0.112, 0.098], skirt: [0.2, 0.21], z, front: 1.12, flare: (u) => 0.72 * smooth(0, 0.27, u) + 0.28 * u, uv: rect(640 * k, 1280, 640, 640) });
      const ring = (y: number, a: number, b: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y, z - 0.004], a: [a, 0, 0], b: [0, 0, b] });
      t.loft([ring(waist + 0.02, 0.113, 0.1), ring(waist, 0.117, 0.104), ring(waist - 0.02, 0.122, 0.108)], [[spine.node, 0.6], [hips.node, 0.4]], swatch(3), { cols: 33 });
      t.loft([ring(waist + 0.024, 0.115, 0.102), ring(waist + 0.017, 0.117, 0.104)], [[spine.node, 0.6], [hips.node, 0.4]], swatch(1), { cols: 33 });
      t.loft([ring(waist - 0.017, 0.125, 0.111), ring(waist - 0.024, 0.126, 0.112)], [[spine.node, 0.6], [hips.node, 0.4]], swatch(1), { cols: 33 });
      t.plate([0, waist, z - 0.108], [0.019, 0.019, 0.01], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.5], [[spine.node, 0.6], [hips.node, 0.4]], swatch(1), 6);
      longHair(t);
    },
    // Her own bob is mostly under the long hair now.
    hairTriangles: 14000,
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
            suit: creased(bodice('#86476a', '#33203a', '#4a2c52', '#52304f', '#dcb468', '#3a2738')),
            rect: [0, 0, 1280, 1280],
            suits: {
              warrior: creased(bodice('#a5353c', '#2c1820', '#47202a', '#5a1f28', '#e0b660', '#3a2022')),
              ranger: creased(bodice('#4b8265', '#1f2c28', '#2b4a3c', '#5c4128', '#c9a05a', '#42301f')),
            },
          },
          {
            paint: coatCloth('#5c3150', '#743d5e', '#8f5276', '#dcb468', undefined, true),
            rect: [0, 1280, 1280, 640],
            outfits: {
              warrior: coatCloth('#6f1f28', '#8f2c34', '#ad4246', '#e0b660', undefined, true),
              ranger: coatCloth('#2b5240', '#3a6a52', '#4f8468', '#c9a05a', undefined, true),
            },
          },
          {
            paint: swatches('#743d5e', '#dcb468', '#b9c0d0', '#3a2738'),
            rect: [0, 1920, 1280, 128],
            outfits: {
              warrior: swatches('#8f2c34', '#e0b660', '#b9c0d0', '#3a2022'),
              ranger: swatches('#3a6a52', '#c9a05a', '#8a6a45', '#42301f'),
            },
          },
          {
            material: /_Shoes_01_CLOTH/,
            rect: [1280, 0, 512, 512],
            grade: ramp([
              [0, '#1f1822'],
              [0.2, '#33242f'],
              [0.6, '#4a3644'],
              [0.85, '#8a6a4a'],
              [1, '#dcb468'],
            ]),
          },
          { material: /_HAIR_02/, rect: [1280, 512, 256, 512], grade: ramp(GOLD) },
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
    // #129: the loose sweater goes; the jerkin follows the chest.
    drop: (material) => /Tops/.test(material),
    tailor: (t, rect) => {
      const swatch = (k: number): UvRect => rect(768 + 160 * k + 24, 1920 + 20, 112, 88);
      const hips = t.joint('C_Hips');
      for (const [k, arc] of [[0, [0.34, Math.PI - 0.2]], [1, [Math.PI + 0.2, Math.PI * 2 - 0.34]]] as Array<[number, [number, number]]>) t.coat({ name: `Coat${'LR'[k]}`, arc, chains: 5, top: hips.at[1] + 0.075, hem: 0.36, waist: [0.142, 0.118], skirt: [0.3, 0.29], z: hips.at[2] + 0.002, front: 0.34, uv: rect(768 + 640 * k, 1280, 640, 640) });
      const spine = t.joint('C_Spine');
      const neck = t.joint('C_Neck');
      const chest = t.joint('C_UpperChest');
      const mid = hips.at[2];
      const ring = (y: number, a: number, b: number, z = mid): { at: V3; a: V3; b: V3 } => ({ at: [0, y, z], a: [a, 0, 0], b: [0, 0, b] });
      const waistY = hips.at[1] + 0.085;
      t.loft([ring(waistY + 0.028, 0.143, 0.119), ring(waistY, 0.147, 0.123), ring(waistY - 0.028, 0.151, 0.127)], [[hips.node, 0.7], [spine.node, 0.3]], swatch(3), { cols: 33 });
      t.plate([0, waistY, mid - 0.121], [0.03, 0.025, 0.012], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.5], [[hips.node, 0.7], [spine.node, 0.3]], swatch(1), 6);
      // A standing collar, open at the throat (θ −π/2 is the front).
      t.loft([ring(neck.at[1] - 0.012, 0.082, 0.078, neck.at[2] + 0.002), ring(neck.at[1] + 0.03, 0.074, 0.07, neck.at[2] + 0.002), ring(neck.at[1] + 0.066, 0.08, 0.076, neck.at[2] + 0.004)], [[neck.node, 0.5], [chest.node, 0.5]], swatch(0), { from: -Math.PI / 2 + 0.55, to: Math.PI * 1.5 - 0.55, cols: 25 });
      t.both((side, m) => {
        const s = t.joint(`${side}_UpperArm`);
        const arm = t.joint(`${side}_LowerArm`);
        const hand = t.joint(`${side}_Hand`);
        const shoulder = t.joint(`${side}_Shoulder`);
        // Two layered shoulder plates.
        for (const [k, dx, r, col] of [[0, 0.03, 0.112, 2], [1, -0.012, 0.102, 2]] as const) {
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
            suit: creased(jerkin('#33405f', '#121622', '#232b42', '#4a3a34', '#c6cfe0')),
            rect: [0, 0, 1280, 1280],
            suits: {
              warrior: creased(jerkin('#6e2430', '#1c0c10', '#43161f', '#4a2f26', '#d2ac62')),
              ranger: creased(jerkin('#3a6350', '#101c18', '#5a4230', '#38271b', '#c39a5c')),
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
            paint: coatCloth('#151a29', '#1b2134', '#222a42', '#b9c3d6', undefined, true),
            rect: [768, 1280, 1280, 640],
            outfits: {
              warrior: coatCloth('#2c0d15', '#3a121c', '#481824', '#d2ac62', undefined, true),
              ranger: coatCloth('#14251f', '#1b3029', '#233d33', '#b08c56', undefined, true),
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

export function parseGlb(buffer: Buffer): { json: Json; bin: Buffer } {
  if (buffer.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a GLB');
  const length = buffer.readUInt32LE(12);
  return { json: JSON.parse(buffer.toString('utf8', 20, 20 + length)), bin: buffer.subarray(20 + length + 8) };
}

const ARRAYS: Record<number, any> = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readAccessor(json: Json, bin: Buffer, index: number): { array: any; size: number; type: string } {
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
export class Writer {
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

  const names: string[] = json.nodes.map((n: Json) => n.name);
  const sourceNodes = names.length;
  const rebuilt = reshapeSkeleton(json, recipe.shape ?? { parts: {} });
  const jointAt: Joints = (name) => {
    const node = names.indexOf(`J_Bip_${name}`);
    if (node < 0) throw new Error(`${id}: no bone ${name}`);
    return rebuilt.after[node];
  };
  const suitTile = recipe.sheets.flatMap((sheet, i) => sheet.tiles.filter((t) => t.suit).map((tile) => ({ sheet: i, tile })))[0];
  const fine = recipe.sheets[0].fine ?? 1;
  const finer = <T extends number[]>(px: T): T => px.map((v) => v * fine) as T;
  // What is painted here is drawn at twice a finer sheet's size and scaled down: its lines are hard, and would show their steps.
  const soft = fine > 1 ? 2 : 1;
  const suitMap = suitTile ? bodyMap(json, bin, materialNames, rebuilt, recipe, suitTile.tile.rect.map((v) => v * fine * soft) as Tile['rect']) : null;
  let suitPixels: Pixels | null = null;
  // The cut follows the layout's own pixels, so that a finer sheet changes no triangle.
  const cutMap = suitTile && fine > 1 ? bodyMap(json, bin, materialNames, rebuilt, recipe, suitTile.tile.rect) : suitMap;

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
  for (const coarse of recipe.sheets) {
    const sheet: Sheet = fine === 1 ? coarse : { ...coarse, size: finer(coarse.size), tiles: coarse.tiles.map((t) => ({ ...t, rect: finer(t.rect) })) };
    const [W, H] = sheet.size;
    const layers: sharp.OverlayOptions[] = [];
    const masks: sharp.OverlayOptions[] = [];
    let masked = false;
    for (const tile of sheet.tiles) {
      if (tile.suit && suitMap) {
        const [x, y, w, h] = tile.rect;
        const painted = (suit: Suit, map: { on: Uint8Array; at: Float32Array }, width: number, height: number): Pixels => {
          const at = suit(jointAt);
          const data = new Uint8Array(width * height * 4);
          for (let i = 0; i < width * height; i++) {
            if (!map.on[i]) continue;
            const c = at([map.at[i * 3], map.at[i * 3 + 1], map.at[i * 3 + 2]]);
            if (c) data.set([...c, 255], i * 4);
          }
          return { data, width, height };
        };
        const drawn = (suit: Suit): Pixels => (soft === 1 ? painted(suit, suitMap, w, h) : seamed(halved(painted(suit, suitMap, w * soft, h * soft).data, w, h), suitMap.on));
        const png = (t: Pixels): Promise<Buffer> => sharp(bleed(t), { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
        suitPixels = painted(tile.suit, cutMap ?? suitMap, w / fine, h / fine);
        layers.push({ input: await png(fine === 1 ? suitPixels : drawn(tile.suit)), left: x, top: y });
        for (const [classId, suit] of Object.entries(tile.suits ?? {})) if (suit) outfits.push({ name: classId, layers: [{ input: await png(drawn(suit)), left: x, top: y }], size: sheet.size, quality: sheet.quality });
        masks.push({ input: { create: { width: w / 4, height: h / 4, channels: 4, background: '#fff' } }, left: x / 4, top: y / 4 });
        continue;
      }
      if (tile.paint) {
        const [x, y, w, h] = tile.rect;
        const drawn = async (grade: Grade): Promise<Buffer> => {
          const data = new Uint8Array(w * h * soft * soft * 4).fill(255);
          grade(data, w * soft, h * soft);
          return sharp(soft === 1 ? data : halved(data, w, h).data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
        };
        layers.push({ input: await drawn(tile.paint), left: x, top: y });
        for (const [classId, grade] of Object.entries(tile.outfits ?? {})) if (grade) outfits.push({ name: classId, layers: [{ input: await drawn(grade), left: x, top: y }], size: sheet.size, quality: sheet.quality });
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
      if (tile.skin) {
        const map = bodyMap(json, bin, materialNames, rebuilt, recipe, [0, 0, tex.width, tex.height]);
        const paint = tile.skin(jointAt);
        for (let i = 0; i < tex.width * tex.height; i++) {
          if (!map.on[i]) continue;
          const was = shape.data[i * 4 + 3] > 127 ? ([tex.data[i * 4], tex.data[i * 4 + 1], tex.data[i * 4 + 2]] as Rgb) : null;
          tex.data.set([...paint([map.at[i * 3], map.at[i * 3 + 1], map.at[i * 3 + 2]], was), 255], i * 4);
          shape.data[i * 4 + 3] = 255;
        }
      }
      for (let i = 3; i < shape.data.length; i += 4) shape.data[i] = Math.min(shape.data[i], tex.data[i]);
      // Bleed colour under transparent texels so filtering never pulls in black.
      const input = await sharp(bleed(tex), { raw: { width: tex.width, height: tex.height, channels: 4 } }).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
      layers.push({ input, left: x, top: y, blend: 'over' });
      for (const [classId, grade] of Object.entries(tile.outfits ?? {})) {
        if (!grade) continue;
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

  const tailor = new Tailor(sourceNodes, (name) => {
    const node = names.indexOf(`J_Bip_${name}`);
    if (node < 0) throw new Error(`${id}: no bone ${name}`);
    return { node, at: rebuilt.after[node] };
  });
  const clothSheet = recipe.sheets.findIndex((s) => /CLOTH/.test(s.name));
  const [clothW, clothH] = recipe.sheets[clothSheet].size;
  recipe.tailor?.(tailor, (x, y, w, h) => [x / clothW, y / clothH, w / clothW, h / clothH]);
  tailor.finish();
  // Joint numbers take 8 bits: chain ends, which no vertex follows, and the bones of clothes left out don't get one.
  const barren = /_end$|Hood|Sleeve|Skirt/;
  const allJoints: number[][] = json.skins.map((s: Json) => [...s.joints]);
  if (recipe.drop?.('_Tops_01_CLOTH', '', [0, 0, 0], 0)) for (const skin of json.skins) skin.joints = skin.joints.filter((node: number) => !barren.test(names[node]));
  addBones(json, tailor, recipe.stride ?? 1);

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
    const skinIndex: number = json.nodes.find((n: Json) => n.mesh === json.meshes.indexOf(mesh)).skin;
    const skinJoints: number[] = json.skins[skinIndex].joints;
    const from = allJoints[skinIndex];
    const source = Float32Array.from(position);
    reshapeMesh({ position, normal, joints, weights, targets: morphs }, from, rebuilt, /^Face/.test(mesh.name) ? (recipe.shape?.face ?? null) : null, /^Body/.test(mesh.name) ? (recipe.shape?.sculpt ?? null) : null);
    const slot = from.map((node) => skinJoints.indexOf(node)).map((at) => (at < 0 ? 0xffff : at));
    for (let i = 0; i < joints.length; i++) joints[i] = weights[i] > 0 ? slot[joints[i]] : 0;
    // The tailored parts join the body's own mesh, and after them the suit's copies of its skin.
    const isBody = /^Body/.test(mesh.name);
    const sewn = isBody ? tailor.skin.length : 0;
    const worn = isBody && suitMap && suitPixels ? cutSuit(json, bin, mesh, materialNames, uv, suitPixels) : null;
    const copies = worn?.from ?? [];
    const vertices = sourceVertices + sewn + copies.length;
    if (sewn + copies.length > 0) {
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
      const pick = (from: ArrayLike<number>, size: number, grow = 0): number[] => copies.flatMap((v) => Array.from({ length: size }, (_, c) => from[v * size + c] + (grow ? (normal[v * 3 + c] / (Math.hypot(normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]) || 1)) * grow : 0)));
      position = join(position, pick(position, 3, suitTile?.tile.thick ?? SUIT_THICKNESS));
      normal = join(normal, pick(normal, 3));
      joints = join(joints, pick(joints, 4));
      weights = join(weights, pick(weights, 4));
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
        if (worn?.covered.has(`${a},${b},${c}`)) continue;
        if (recipe.drop) {
          let best = 0;
          for (let k = 1; k < 4; k++) if (weights[a * 4 + k] > weights[a * 4 + best]) best = k;
          if (recipe.drop(materialNames[primitive.material], names[skinJoints[joints[a * 4 + best]]] ?? '', [source[a * 3], source[a * 3 + 1], source[a * 3 + 2]], mesh.primitives.indexOf(primitive))) continue;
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
    if (sewn > 0 && tailor.hairIndex.length > 0) parts[recipe.sheets.length - 1].push({ order: 99, list: tailor.hairIndex.map((v) => v + sourceVertices) });
    if (worn && suitTile) {
      const [W, H] = recipe.sheets[suitTile.sheet].size;
      const [x, y, w, h] = suitTile.tile.rect;
      copies.forEach((v, i) => outUv.set([(x + uv[v * 2] * w) / W, (y + uv[v * 2 + 1] * h) / H], (sourceVertices + sewn + i) * 2));
      let list = worn.index.map((v) => v + sourceVertices + sewn);
      const keep = recipe.enemy?.keep('_Tops') ?? 1;
      if (keep < 1) {
        const attributes = new Float32Array(vertices * 5);
        for (let v = 0; v < vertices; v++) attributes.set([normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2], outUv[v * 2], outUv[v * 2 + 1]], v * 5);
        list = Array.from(MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(list), position, 3, attributes, 5, [0.3, 0.3, 0.3, 0.6, 0.6], null, Math.floor((list.length * keep) / 3) * 3, 0.05)[0]);
      }
      parts[suitTile.sheet].push({ order: 98, list });
    }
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
    if (kept.some((v) => [0, 1, 2, 3].some((c) => weights[v * 4 + c] > 0 && joints[v * 4 + c] > 255))) throw new Error(`${id}: a vertex follows a joint past the 256th, or one that was left out`);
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
function addBones(json: Json, tailor: Tailor, stride = 1): void {
  if (tailor.bones.length === 0) return;
  const base = json.nodes.length;
  const at = (node: number): V3 => (node >= base ? tailor.bones[node - base].at : tailor.joint(json.nodes[node].name.replace(/^J_Bip_/, '')).at);
  tailor.bones.forEach((bone, i) => {
    const p = at(bone.parent);
    json.nodes.push({ name: bone.name, translation: [bone.at[0] - p[0], bone.at[1] - p[1], bone.at[2] - p[2]] });
    const parent = json.nodes[bone.parent];
    parent.children = [...(parent.children ?? []), base + i];
    if (!/_end$/.test(bone.name)) for (const skin of json.skins) skin.joints.push(base + i);
  });
  const physics = json.extensions.VRM.secondaryAnimation;
  // The bones of the clothes that were left out have nothing to swing.
  for (const group of physics.boneGroups) group.bones = group.bones.filter((b: number) => !/Skirt|Sleeve|Hood/.test(json.nodes[b].name));
  physics.boneGroups = physics.boneGroups.filter((g: Json) => g.bones.length > 0);
  const groups: number[] = [];
  for (const side of ['L', 'R']) {
    const hip = tailor.joint(`${side}_UpperLeg`);
    const knee = tailor.joint(`${side}_LowerLeg`);
    const foot = tailor.joint(`${side}_Foot`);
    for (const [from, to, radius] of [[hip, knee, 0.095], [knee, foot, 0.07]] as const) {
      const colliders = [0, 0.33, 0.66, 1].map((t) => ({ offset: { x: (to.at[0] - from.at[0]) * t, y: (to.at[1] - from.at[1]) * t, z: (to.at[2] - from.at[2]) * t }, radius: radius * stride * (1 - (t * 0.2) / stride) }));
      groups.push(physics.colliderGroups.length);
      physics.colliderGroups.push({ node: from.node, colliders });
    }
  }
  if (tailor.hairSprings.length > 0) {
    // Long hair rests on the back and shoulders.
    const rest = (name: string, spheres: Array<[number, number, number, number]>): number => {
      physics.colliderGroups.push({ node: tailor.joint(name).node, colliders: spheres.map(([x, y, z, radius]) => ({ offset: { x, y, z }, radius })) });
      return physics.colliderGroups.length - 1;
    };
    physics.boneGroups.push({
      comment: 'LongHair', stiffiness: 0.16, gravityPower: 0.55, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.35, center: -1, hitRadius: 0.018,
      bones: tailor.hairSprings,
      colliderGroups: [
        rest('C_Chest', [[0.045, 0.04, 0.02, 0.095], [-0.045, 0.04, 0.02, 0.095]]),
        rest('C_UpperChest', [[0.05, 0.03, 0.02, 0.1], [-0.05, 0.03, 0.02, 0.1], [0.055, 0.075, 0.025, 0.095], [-0.055, 0.075, 0.025, 0.095], [0, 0.085, 0.025, 0.09], [0.1, 0.07, 0.02, 0.07], [-0.1, 0.07, 0.02, 0.07]]),
        rest('C_Hips', [[0.05, 0.0, 0.01, 0.1], [-0.05, 0.0, 0.01, 0.1]]),
      ],
    });
  }
  if (tailor.springs.length > 0) physics.boneGroups.push({
    comment: 'Coat', stiffiness: 0.55, gravityPower: 0, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.2, center: -1, hitRadius: 0.02,
    bones: tailor.springs, colliderGroups: groups,
  });
}

const BODY_SKIN = /_Body_00_SKIN/;

/** Every texel of a suit's tile that lies on the body: where on the reshaped body it is. */
function bodyMap(json: Json, bin: Buffer, materials: string[], rebuilt: Rebuilt, recipe: Recipe, [, , w, h]: Tile['rect']): { on: Uint8Array; at: Float32Array } {
  const on = new Uint8Array(w * h);
  const at = new Float32Array(w * h * 3);
  const mesh = json.meshes.find((m: Json) => /^Body/.test(m.name));
  const { attributes } = mesh.primitives[0];
  const read = (name: string): any => readAccessor(json, bin, attributes[name]).array;
  const [position, normal, uv] = [read('POSITION'), read('NORMAL'), read('TEXCOORD_0')];
  reshapeMesh({ position, normal, joints: read('JOINTS_0'), weights: read('WEIGHTS_0'), targets: [] }, json.skins[json.nodes.find((n: Json) => n.mesh === json.meshes.indexOf(mesh)).skin].joints, rebuilt, null, recipe.shape?.sculpt ?? null);
  for (const primitive of mesh.primitives) {
    if (!BODY_SKIN.test(materials[primitive.material])) continue;
    const index = readAccessor(json, bin, primitive.indices).array as Uint32Array;
    for (let i = 0; i < index.length; i += 3) {
      const t = [index[i], index[i + 1], index[i + 2]];
      const [ax, bx, cx] = t.map((v) => uv[v * 2] * w - 0.5);
      const [ay, by, cy] = t.map((v) => uv[v * 2 + 1] * h - 0.5);
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
          const b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
          const c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          const a = 1 - b - c;
          const inside = Math.min(a, b, c);
          // A rim round each triangle, so no texel at a seam stays empty.
          if (inside < -0.08 || (inside < 0 && on[y * w + x])) continue;
          on[y * w + x] = 1;
          for (let k = 0; k < 3; k++) at[(y * w + x) * 3 + k] = position[t[0] * 3 + k] * a + position[t[1] * 3 + k] * b + position[t[2] * 3 + k] * c;
        }
      }
    }
  }
  return { on, at };
}

/** The body triangles a suit covers: copies for the garment, and which skin needs no drawing under it. */
function cutSuit(json: Json, bin: Buffer, mesh: Json, materials: string[], uv: Float32Array, suit: Pixels): { from: number[]; index: number[]; covered: Set<string> } {
  const inverse: Pixels = { ...suit, data: Uint8Array.from(suit.data) };
  for (let i = 3; i < inverse.data.length; i += 4) inverse.data[i] = 255 - inverse.data[i];
  const copy = new Map<number, number>();
  const from: number[] = [];
  const index: number[] = [];
  const covered = new Set<string>();
  for (const primitive of mesh.primitives) {
    if (!BODY_SKIN.test(materials[primitive.material])) continue;
    const list = readAccessor(json, bin, primitive.indices).array as Uint32Array;
    for (let i = 0; i < list.length; i += 3) {
      const t = [list[i], list[i + 1], list[i + 2]];
      if (hidden(suit, uv, t[0], t[1], t[2], 127)) continue;
      if (hidden(inverse, uv, t[0], t[1], t[2], 127)) covered.add(t.join(','));
      for (const v of t) {
        if (!copy.has(v)) {
          copy.set(v, from.length);
          from.push(v);
        }
        index.push(copy.get(v) as number);
      }
    }
  }
  return { from, index, covered };
}

/** Half the size: the mean of the drawn ones among each four, and how many they are as its alpha: a cut runs smoothly between texels. */
function halved(from: Uint8Array, w: number, h: number): Pixels {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sum = [0, 0, 0];
    let n = 0;
    for (const k of [0, 1, w * 2, w * 2 + 1]) {
      const i = (y * w * 4 + x * 2 + k) * 4;
      if (from[i + 3] === 0) continue;
      n++;
      for (let c = 0; c < 3; c++) sum[c] += from[i + c];
    }
    if (n > 0) data.set([...sum.map((v) => Math.round(v / n)), Math.round((n / 4) * 255)], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

/** Where a suit ends because the body's map does (`on`, twice the size), not because it is cut there, it runs on for two texels: no gap at a seam. */
function seamed(tex: Pixels, on: Uint8Array): Pixels {
  const { data, width: w, height: h } = tex;
  for (let pass = 0; pass < 2; pass++) {
    const was = Uint8Array.from(data);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (y * w + x) * 4;
      if (was[at + 3] === 255) continue;
      const k = y * w * 4 + x * 2;
      if (on[k] && on[k + 1] && on[k + w * 2] && on[k + w * 2 + 1]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, ny] = [x + dx, y + dy];
        const i = (ny * w + nx) * 4;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || was[i + 3] !== 255) continue;
        data.set(was.subarray(i, i + 4), at);
        break;
      }
    }
  }
  return tex;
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
  const recipes = { ...RECIPES, 'seraphine-seaside': seaside(RECIPES.seraphine, 'seraphine'), 'elian-seaside': seaside(RECIPES.elian, 'elian'), ...enemyRecipes({ ramp, multiply, swatches, coatCloth }) };
  // Both heroes are built from their model sheets now (assets-src/characters): their older recipes run only when named.
  for (const [id, recipe] of Object.entries(recipes)) if ((!only && !id.startsWith('seraphine') && !id.startsWith('elian')) || only?.includes(id) || (only?.[0] === 'enemies' && recipe.enemy)) await build(id, recipe);
}

if (process.argv[1]?.endsWith('build-vrm.ts')) main().catch((error) => {
  console.error(error);
  process.exit(1);
});
