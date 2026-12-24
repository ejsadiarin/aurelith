/**
 * Turns the plain animal bodies into ones that bear a close look (#140):
 * reshapes them bone by bone (a cat and a shiba out of the fox, on the fox's
 * own skeleton, so its clips fit), rounds them by Loop subdivision, paints
 * their markings, says how long the fur grows where, and gives them eyes.
 *
 * What it writes per vertex:
 * - COLOR_0: how much of the dark, light and marking colour lies over the
 *   base coat, and the shade of folds;
 * - _GROOM: fur length (0–1), what it is when it isn't fur (`PART`), and how
 *   much the feather pattern shows.
 */
export const PART = { fur: 0, nose: 1, iris: 2, pupil: 3, glint: 4, lid: 5, mouth: 6, horn: 7, beak: 8, skin: 9, mane: 10 } as const;

type V3 = [number, number, number];
export interface Source {
  positions: ArrayLike<number>;
  index: ArrayLike<number>;
  joints: ArrayLike<number>;
  weights: ArrayLike<number>;
  /** Nearest palette key per vertex. */
  keys: ArrayLike<number>;
  bones: string[];
}
export interface Groomed {
  positions: Float32Array;
  normals: Float32Array;
  joints: Uint8Array;
  weights: Float32Array;
  color: Uint8Array;
  groom: Uint8Array;
  index: Uint32Array;
}

/** What a point wears: shares of dark, light, mark; folds; fur; part; feathers. */
interface Wear {
  dark: number;
  light: number;
  mark: number;
  fold: number;
  fur: number;
  part: number;
  feather: number;
}

/** Scale and shift the space round `at`, as far as these bones move it. */
interface Bend {
  bones: RegExp;
  at: V3;
  scale: V3;
  move?: V3;
  /** Mirrored for the right side (x < 0). */
  mirror?: boolean;
}

interface Style {
  bends: Bend[];
  /** p: the point on the source body; on(bones): how much of it hangs on them; key: its palette key's share. */
  wear(p: V3, on: (bones: RegExp) => number, key: (k: number) => number): Wear;
  /** Centre of the left eye on the source body, its size, turn outward, and slit (1 round … 0.3 cat). */
  eye?: { at: V3; r: number; turn: number; slit: number; up: number };
  /** Source eyes to flatten away: key and box. */
  levels: number;
}

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const step = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Soft value noise, about −1 … 1. */
function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  let n = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    n += hash(i + a, j + b, k + d) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (d ? f[2] : 1 - f[2]);
  }
  return n * 2 - 1;
}

const HEAD = /^(head|nose|mouth|head_tip|mouth_tip)$/;
const MUZZLE = /^(nose|mouth|head_tip|mouth_tip)$/;
const EAR = /^ear/;
const TAIL = /^tail/;
const LEG = /leg_(lower|ankle|foot|toe|tip)/;
const THIGH = /leg_(upper|shoulder|pelvis)/;
const TRUNK = /^(hips|spine|stomach)|shoulder|pelvis/;

/** Fur on something that goes on four legs, by where it is. */
function coatLength(p: V3, on: (b: RegExp) => number): number {
  let l = 0.5 + 0.18 * noise(p[0] * 5, p[1] * 5, p[2] * 5);
  // Chest and neck ruff, breeches.
  l += 0.42 * step(0.45, 0.85, p[2]) * step(1.35, 0.95, p[1]) * (1 - on(HEAD)) * (1 - on(LEG));
  l = l * (1 - on(TAIL)) + 1 * on(TAIL);
  l = l * (1 - on(LEG)) + 0.16 * on(LEG);
  l = l * (1 - on(HEAD)) + 0.3 * on(HEAD);
  l = l * (1 - on(MUZZLE)) + 0.07 * on(MUZZLE);
  return l * (1 - on(EAR)) + 0.2 * on(EAR);
}

/** Inside of the ear: it opens forward. */
const innerEar = (p: V3, on: (b: RegExp) => number): number => on(EAR) * step(1.045, 1.075, p[2]) * step(1.5, 1.55, p[1]);

const plain = (): Wear => ({ dark: 0, light: 0, mark: 0, fold: 0, fur: 0, part: PART.fur, feather: 0 });

function foxFace(w: Wear, p: V3, on: (b: RegExp) => number, key: (k: number) => number): Wear {
  // The source's black: the tip of the nose (its eyes are replaced).
  if (key(3) > 0.5 && p[2] > 1.4) return { ...w, part: PART.nose, fur: 0 };
  // Inside the mouth.
  if (on(/^mouth|head_tip/) > 0.4 && Math.abs(p[0]) < 0.055 && p[1] > 1.1 && p[1] < 1.165 && p[2] > 1.12 && p[2] < 1.36) return { ...w, part: PART.mouth, fur: 0 };
  return w;
}

export const STYLES: Record<string, Style> = {
  fox: {
    levels: 1,
    bends: [
      { bones: TAIL, at: [0, 1.08, -1.4], scale: [1.18, 1.12, 1] },
      { bones: EAR, at: [0.17, 1.5, 1.02], scale: [1.08, 1.16, 1], mirror: true },
    ],
    eye: { at: [0.128, 1.4, 1.2], r: 0.05, turn: 0.72, slit: 0.55, up: 0.12 },
    wear(p, on, key) {
      const w = plain();
      const rough = 0.05 * noise(p[0] * 9, p[1] * 9, p[2] * 9);
      const socks = on(LEG) * step(0.62, 0.36, p[1] + rough);
      w.dark = Math.max(socks, on(EAR) * step(1.57, 1.63, p[1]) * step(1.07, 1.03, p[2]));
      const bib = step(1.2, 1.02, p[1] + rough * 1.6 + Math.abs(p[0]) * 0.5) * step(0.42, 0.72, p[2]) * (1 - on(LEG));
      const cheek = on(HEAD) * step(1.29, 1.23, p[1] + rough * 0.6 - Math.abs(p[0]) * 0.18);
      const belly = step(0.86, 0.76, p[1] + rough) * on(TRUNK);
      const tip = on(TAIL) * step(-1.76, -1.9, p[2] + rough * 2.4);
      w.light = clamp(Math.max(bib, cheek, belly, tip, innerEar(p, on) * 0.85, key(2) * 0.4 * (1 - on(TAIL))));
      // A darker saddle and a grizzled tail.
      w.mark = clamp(step(1.28, 1.42, p[1] + rough) * (1 - on(HEAD)) * 0.55 + on(TAIL) * (0.35 + 0.45 * noise(p[0] * 7, p[1] * 7, p[2] * 11)) * (1 - tip));
      w.fold = 0.4 * step(0.8, 0.7, p[1]) * on(THIGH);
      w.fur = coatLength(p, on);
      return foxFace(w, p, on, key);
    },
  },
  cat: {
    levels: 1,
    bends: [
      // A short, broad face on a round skull.
      { bones: MUZZLE, at: [0, 1.22, 1.19], scale: [1.18, 0.92, 0.36] },
      { bones: /^head$/, at: [0, 1.36, 1.12], scale: [1.02, 1.04, 1.02] },
      { bones: HEAD, at: [0, 1.3, 1.0], scale: [0.94, 0.94, 0.96] },
      { bones: EAR, at: [0.16, 1.49, 1.02], scale: [1.02, 1.12, 0.95], move: [-0.012, -0.03, 0], mirror: true },
      { bones: /^spine_[45]$/, at: [0, 1.24, 0.75], scale: [0.72, 0.74, 1] },
      { bones: /^(hips|spine_[123]|stomach)|shoulder|pelvis/, at: [0, 1.1, 0], scale: [0.8, 0.8, 1] },
      { bones: /leg_upper/, at: [0.15, 0.85, 0], scale: [0.84, 1, 0.9], mirror: true },
      { bones: LEG, at: [0.15, 0, 0], scale: [0.9, 1, 1], mirror: true },
      { bones: TAIL, at: [0, 1.08, -1.4], scale: [0.34, 0.34, 1.02] },
    ],
    eye: { at: [0.112, 1.372, 1.212], r: 0.058, turn: 0.5, slit: 0.4, up: 0.08 },
    wear(p, on, key) {
      const w = plain();
      const wob = noise(p[0] * 6, p[1] * 6, p[2] * 6);
      const body = 1 - on(HEAD) - on(EAR);
      // Mackerel stripes: hoops round the trunk, bars on legs, rings on the tail, an M on the brow.
      const hoop = step(0.15, 0.62, Math.sin(p[2] * 21 + wob * 1.7 + (p[1] - 1.1) * 2.4)) * step(0.82, 1.02, p[1]);
      const bars = step(0.2, 0.7, Math.sin(p[1] * 34 + wob)) * on(LEG);
      const rings = step(0, 0.5, Math.sin(p[2] * 24)) * on(TAIL);
      const brow = on(/^head$/) * step(1.42, 1.47, p[1]) * step(0.25, 0.75, Math.sin(Math.abs(p[0]) * 62 + 0.9));
      const cheekbar = on(/^head$/) * step(0.3, 0.8, Math.sin(p[1] * 58)) * step(0.13, 0.18, Math.abs(p[0]));
      const spine = step(0.05, 0.02, Math.abs(p[0])) * step(1.3, 1.38, p[1]) * body;
      w.mark = clamp(Math.max(hoop * clamp(body) * (1 - on(TAIL)) * (1 - on(LEG)), bars, rings, brow, cheekbar * 0.7, spine) * 0.92);
      w.dark = on(TAIL) * step(-1.9, -2.0, p[2]);
      const rough = 0.04 * wob;
      const bib = step(1.14, 0.98, p[1] + rough + Math.abs(p[0]) * 0.5) * step(0.46, 0.7, p[2]) * (1 - on(LEG));
      const chin = on(HEAD) * step(1.27, 1.2, p[1] + rough * 0.5) * step(1.08, 1.16, p[2]);
      const paws = on(LEG) * step(0.17, 0.1, p[1] + rough);
      w.light = clamp(Math.max(bib, chin, paws, step(0.84, 0.76, p[1]) * on(TRUNK), innerEar(p, on) * 0.5));
      if (innerEar(p, on) > 0.8) return { ...w, part: PART.skin, fur: 0.05 };
      w.mark *= 1 - w.light;
      w.fur = coatLength(p, on) * 0.62 + 0.1 * on(TAIL);
      return foxFace(w, p, on, key);
    },
  },
  dog: {
    levels: 1,
    bends: [
      { bones: MUZZLE, at: [0, 1.2, 1.17], scale: [1.34, 1.2, 0.66] },
      { bones: HEAD, at: [0, 1.32, 0.98], scale: [1.16, 1.14, 1.04] },
      { bones: EAR, at: [0.17, 1.5, 1.02], scale: [0.98, 0.94, 1.1], move: [0.012, 0.012, 0], mirror: true },
      { bones: /^spine_[45]$/, at: [0, 1.2, 0.75], scale: [1.08, 1.04, 1] },
      { bones: /leg_upper/, at: [0.15, 0.85, 0], scale: [1.08, 1, 1.08], mirror: true },
      { bones: LEG, at: [0.15, 0, 0], scale: [1.3, 1, 1.16], mirror: true },
      { bones: TAIL, at: [0, 1.08, -0.84], scale: [0.92, 0.92, 0.86] },
    ],
    eye: { at: [0.132, 1.4, 1.2], r: 0.044, turn: 0.62, slit: 0.95, up: 0.1 },
    wear(p, on, key) {
      const w = plain();
      const rough = 0.05 * noise(p[0] * 7, p[1] * 7, p[2] * 7);
      // Urajiro: the pale cheeks, chest, belly, legs' insides and tail's underside of a shiba.
      const cheek = on(HEAD) * step(1.31, 1.24, p[1] + rough * 0.5 - Math.abs(p[0]) * 0.25);
      const spots = on(/^head$/) * step(0.045, 0.028, Math.hypot(Math.abs(p[0]) - 0.085, p[1] - 1.475)) * step(1.05, 1.1, p[2]);
      const bib = step(1.22, 1.04, p[1] + rough * 1.4 + Math.abs(p[0]) * 0.6) * step(0.42, 0.7, p[2]) * (1 - on(LEG));
      const legs = on(LEG) * Math.max(step(0.36, 0.2, p[1] + rough), step(0.14, 0.11, Math.abs(p[0])));
      const under = on(TAIL) * step(1.06, 0.98, p[1] + rough);
      w.light = clamp(Math.max(cheek, spots, bib, legs, under, step(0.86, 0.76, p[1] + rough) * on(TRUNK), innerEar(p, on) * 0.8));
      w.mark = clamp((step(1.3, 1.44, p[1] + rough) * (1 - on(HEAD)) * 0.6 + on(/^head$/) * step(1.45, 1.54, p[1]) * 0.35) * (1 - w.light));
      w.fur = coatLength(p, on) * 0.9 + 0.12;
      if (on(LEG) > 0.5 || on(MUZZLE) > 0.5) w.fur *= 0.6;
      return foxFace(w, p, on, key);
    },
  },
  horse: {
    levels: 1,
    bends: [],
    wear(p, on, key) {
      const w = plain();
      const wob = noise(p[0] * 4, p[1] * 4, p[2] * 4);
      const hoof = on(/leaf|toe/) * step(0.075, 0.05, p[1]);
      if (hoof > 0.5) return { ...w, part: PART.horn };
      if (on(/^mouth/) > 0.5 && Math.abs(p[0]) < 0.045 && p[1] > 1.46) return { ...w, part: PART.mouth };
      const mane = Math.max(key(2) * (1 - on(/leg/)) * step(1.2, 1.3, p[1]), on(TAIL));
      if (mane > 0.5) return { ...w, part: PART.mane, fur: on(TAIL) > 0.5 ? 0.9 : 0.75 };
      w.dark = clamp(Math.max(on(/^(nose|mouth)/) * step(1.56, 1.48, p[1]), on(/leg_(ankle|foot|toe|leaf)|leg_lower/) * step(0.52, 0.34, p[1] + wob * 0.05)));
      // One white blaze, pale belly, soft dapples on the quarters.
      w.light = clamp(Math.max(on(/^(head|nose)$/) * step(0.032, 0.018, Math.abs(p[0])) * step(1.56, 1.62, p[1]) * step(1.2, 1.26, p[2]), 0.35 * step(1.0, 0.88, p[1]) * on(/^(spine|ribcage)/)));
      w.mark = clamp(0.5 * step(0.25, 0.65, noise(p[0] * 13, p[1] * 13, p[2] * 13)) * step(0.95, 1.2, p[1]) * step(0.1, -0.4, p[2]) + 0.3 * step(1.38, 1.5, p[1]));
      w.fold = 0.5 * step(1.0, 0.85, p[1]) * on(/^(spine|ribcage|hips)/);
      w.fur = 0.09;
      return w;
    },
    eye: { at: [0.098, 1.735, 1.245], r: 0.03, turn: 1.32, slit: 1, up: 0 },
  },
  gull: {
    levels: 1,
    bends: [{ bones: /^(head|mouth)/, at: [0, 0.55, 0.62], scale: [0.94, 0.94, 0.96] }],
    eye: { at: [0.083, 0.625, 0.77], r: 0.02, turn: 1.3, slit: 1, up: 0.05 },
    wear(p, on, key) {
      const w = plain();
      if (on(/^mouth/) > 0.45) return { ...w, part: PART.beak, mark: key(4) };
      if (on(/Leg|Foot|Toes/) > 0.5 && p[1] < 0.3) return { ...w, part: PART.skin };
      const wing = on(/^wing/);
      w.mark = clamp(wing * step(0.1, 0.24, Math.abs(p[0])));
      w.dark = clamp(wing * step(1.22, 1.42, Math.abs(p[0]) - p[2] * 0.25));
      w.feather = clamp(wing * 1.2 + on(TAIL)) * (1 - on(/^head/)) + 0.35 * on(/^(spine|hips)/);
      w.fold = 0.35 * step(0.42, 0.32, p[1]) * (1 - wing);
      return w;
    },
  },
  eagle: {
    levels: 1,
    bends: [],
    eye: { at: [0.088, 0.63, 0.86], r: 0.022, turn: 1.2, slit: 1, up: 0 },
    wear(p, on, key) {
      const w = plain();
      if (on(/^mouth/) > 0.45) return { ...w, part: PART.beak };
      if (on(/Leg|Foot|Toes/) > 0.5 && p[1] < 0.24) return { ...w, part: PART.skin };
      w.light = clamp(on(/^(head|spine_3)$/) + on(TAIL) * step(-0.5, -0.62, p[2]));
      w.mark = clamp(on(/^wing/) * 0.6 * step(0.3, 0.9, Math.abs(p[0])) + key(2) * 0.7);
      w.dark = clamp(on(/feather|tip/) * step(-0.05, -0.4, p[2]));
      w.feather = clamp(on(/^wing/) * 1.2 + on(TAIL) + 0.5 * on(/^(spine_[012]|hips)/));
      return w;
    },
  },
};

interface Point {
  /** Where it was on the source body, and where it is now. */
  from: V3;
  p: V3;
  /** Weights by bone. */
  w: Map<number, number>;
  key: Map<number, number>;
}

const mixPoints = (list: Array<[Point, number]>): Point => {
  const out: Point = { from: [0, 0, 0], p: [0, 0, 0], w: new Map(), key: new Map() };
  for (const [q, k] of list) {
    for (let c = 0; c < 3; c++) {
      out.from[c] += q.from[c] * k;
      out.p[c] += q.p[c] * k;
    }
    for (const [b, v] of q.w) out.w.set(b, (out.w.get(b) ?? 0) + v * k);
    for (const [b, v] of q.key) out.key.set(b, (out.key.get(b) ?? 0) + v * k);
  }
  return out;
};

/** One round of Loop subdivision; open edges keep their line. */
function loop(points: Point[], tris: number[]): { points: Point[]; tris: number[] } {
  const n = points.length;
  const edges = new Map<number, { a: number; b: number; far: number[]; id: number }>();
  const near: Array<Set<number>> = points.map(() => new Set());
  const key = (a: number, b: number): number => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [tris[t + k], tris[t + ((k + 1) % 3)], tris[t + ((k + 2) % 3)]];
      near[a].add(b);
      near[b].add(a);
      const e = edges.get(key(a, b));
      if (e) e.far.push(c);
      else edges.set(key(a, b), { a, b, far: [c], id: 0 });
    }
  }
  const rim: number[][] = points.map(() => []);
  for (const e of edges.values()) if (e.far.length !== 2) {
    rim[e.a].push(e.b);
    rim[e.b].push(e.a);
  }
  const out: Point[] = points.map((q, i) => {
    if (rim[i].length === 2) return mixPoints([[q, 0.75], [points[rim[i][0]], 0.125], [points[rim[i][1]], 0.125]]);
    if (rim[i].length > 0) return q;
    const ring = [...near[i]];
    const beta = ring.length === 3 ? 3 / 16 : 3 / (8 * ring.length);
    return mixPoints([[q, 1 - ring.length * beta], ...ring.map((j): [Point, number] => [points[j], beta])]);
  });
  for (const e of edges.values()) {
    e.id = out.length;
    out.push(e.far.length === 2 ? mixPoints([[points[e.a], 0.375], [points[e.b], 0.375], [points[e.far[0]], 0.125], [points[e.far[1]], 0.125]]) : mixPoints([[points[e.a], 0.5], [points[e.b], 0.5]]));
  }
  const next: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
    const [ab, bc, ca] = [edges.get(key(a, b))!.id, edges.get(key(b, c))!.id, edges.get(key(c, a))!.id];
    next.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  return { points: out, tris: next };
}

export function groom(source: Source, style: Style): Groomed {
  // One point per place: seams of the old texture must not split the round.
  const at = new Map<string, number>();
  const points: Point[] = [];
  const to: number[] = [];
  const count = source.positions.length / 3;
  for (let i = 0; i < count; i++) {
    const p: V3 = [source.positions[i * 3], source.positions[i * 3 + 1], source.positions[i * 3 + 2]];
    const id = p.map((v) => Math.round(v * 5000)).join();
    let k = at.get(id);
    if (k === undefined) {
      k = points.length;
      at.set(id, k);
      const w = new Map<number, number>();
      for (let c = 0; c < 4; c++) if (source.weights[i * 4 + c] > 0) w.set(source.joints[i * 4 + c], (w.get(source.joints[i * 4 + c]) ?? 0) + source.weights[i * 4 + c]);
      points.push({ from: p, p: [...p], w, key: new Map([[source.keys[i], 1]]) });
    }
    to.push(k);
  }
  let tris: number[] = [];
  for (let t = 0; t < source.index.length; t += 3) {
    const [a, b, c] = [to[source.index[t]], to[source.index[t + 1]], to[source.index[t + 2]]];
    if (a !== b && b !== c && c !== a) tris.push(a, b, c);
  }
  const share = (q: Point, bones: RegExp): number => {
    let s = 0;
    let all = 0;
    for (const [b, v] of q.w) {
      all += v;
      if (bones.test(source.bones[b])) s += v;
    }
    return all > 0 ? s / all : 0;
  };
  const bent = (p: V3, on: (bones: RegExp) => number, side: number): V3 => {
    const out: V3 = [...p];
    for (const b of style.bends) {
      const k = on(b.bones);
      if (k <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const mid = c === 0 && b.mirror ? b.at[0] * side : b.at[c];
        const move = (b.move?.[c] ?? 0) * (c === 0 && b.mirror ? side : 1);
        out[c] += ((out[c] - mid) * (b.scale[c] - 1) + move) * k;
      }
    }
    return out;
  };
  for (const q of points) q.p = bent(q.p, (bones) => share(q, bones), q.p[0] < 0 ? -1 : 1);
  let shape = { points, tris };
  for (let i = 0; i < style.levels; i++) shape = loop(shape.points, shape.tris);
  tris = shape.tris;

  const wears = shape.points.map((q) => {
    let all = 0;
    for (const v of q.key.values()) all += v;
    return style.wear(q.from, (bones) => share(q, bones), (k) => (q.key.get(k) ?? 0) / (all || 1));
  });
  // Eyes of their own: a ball with lid, iris, pupil and a glint, on the head.
  const head = source.bones.indexOf('head');
  if (style.eye && head >= 0) {
    const { at: e, r, turn, slit, up } = style.eye;
    const [cols, rows] = [18, 12];
    for (const side of [1, -1]) {
      const c = bent([e[0] * side, e[1], e[2]], (bones) => (bones.test('head') ? 1 : 0), side);
      const first = shape.points.length;
      const out: V3 = [Math.sin(turn) * side * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)];
      const right: V3 = [out[2], 0, -out[0]].map((v) => v / Math.hypot(out[0], out[2])) as V3;
      const top: V3 = [out[1] * right[2], out[2] * right[0] - out[0] * right[2], -out[1] * right[0]];
      for (let j = 0; j <= rows; j++) {
        // From the middle of the gaze outward; the back half stays in the head.
        const a = (j / rows) * 1.75;
        for (let i = 0; i < cols; i++) {
          const t = (i / cols) * Math.PI * 2;
          const [u, v, d] = [Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)];
          const p = [0, 1, 2].map((k) => c[k] + (right[k] * u + top[k] * v * 0.92 + out[k] * d * 0.62) * r) as V3;
          const round = Math.hypot(u / slit, v);
          const glint = Math.hypot(u + 0.24 * side, v - 0.32) < 0.17;
          const part = glint ? PART.glint : round < 0.46 ? PART.pupil : Math.hypot(u, v) < 0.8 && a < 1.2 ? PART.iris : PART.lid;
          shape.points.push({ from: p, p, w: new Map([[head, 1]]), key: new Map() });
          // The iris is darker under the lid.
          wears.push({ ...plain(), part, fold: part === PART.iris ? clamp(0.5 + v * 0.8) : 0 });
        }
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const [a, b] = [first + j * cols + i, first + j * cols + ((i + 1) % cols)];
        const [d, f] = [a + cols, b + cols];
        tris.push(a, d, b, b, d, f);
      }
    }
  }

  const n = shape.points.length;
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const joints = new Uint8Array(n * 4);
  const weights = new Float32Array(n * 4);
  const color = new Uint8Array(n * 4);
  const groomed = new Uint8Array(n * 4);
  shape.points.forEach((q, i) => {
    positions.set(q.p, i * 3);
    const top = [...q.w].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const all = top.reduce((s, [, v]) => s + v, 0) || 1;
    top.forEach(([b, v], k) => {
      joints[i * 4 + k] = b;
      weights[i * 4 + k] = v / all;
    });
    const w = wears[i];
    color.set([w.dark, w.light, w.mark, w.fold].map((v) => Math.round(clamp(v) * 255)), i * 4);
    groomed.set([Math.round(clamp(w.fur) * 255), w.part * 20, Math.round(clamp(w.feather) * 255), 255], i * 4);
  });
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t] * 3, tris[t + 1] * 3, tris[t + 2] * 3];
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
    const v = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) normals[o + k] += m[k];
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[i * 3 + k] /= l;
  }
  return { positions, normals, joints, weights, color, groom: groomed, index: Uint32Array.from(tris) };
}
