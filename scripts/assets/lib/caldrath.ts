/**
 * The people of Caldrath (#264): a city guard, an officer, two pupils of the academy in the uniform "Oath", two wealthy
 * citizens. Same CC0 bodies and one-sheet build as `enemies.ts`; what is theirs: clothes and steel painted in the body's own
 * space with soft drawn lines (`Suit`), and cloth cut to the body's measured trunk (`Fit`), so nothing floats or cuts in.
 */
import { readFileSync } from 'node:fs';
import type { Grade, Joints, Recipe, Rgb, Stop, Suit, Tile } from '../build-vrm';
import { smooth, type Shape, type V3 } from './reshape';
import type { Tailor, UvRect, Weights } from './tailor';
import { COAT_UV, keep, place, sheet, skull, swatch, F_COAT, F_DRESS, M_BASE, M_HAIR, type Look, type Paint, type Rect } from './enemies';

/* ---- drawing -------------------------------------------------------------- */

// `enemies.ts` imports this file and the other way round: what is needed while loading is written here.
const rgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
const MAN_FACE = { eyeY: 1.602, eyeX: 0.046, eyes: [1.02, 0.86] as [number, number], jaw: 1.16, chin: 0.94, cheeks: 0.96 };
const tint = (c: Rgb, by: Rgb, k: number): Rgb => c.map((v, i) => Math.round(v + (by[i] - v) * k)) as Rgb;
/** A soft-edged line: 1 on it. */
const stroke = (d: number, w = 0.002): number => 1 - smooth(w * 0.5, w * 1.6, Math.abs(d));
/** 1 inside `half` of the middle, soft at the edge. */
const band = (d: number, half: number, soft = 0.0018): number => 1 - smooth(half - soft, half + soft, Math.abs(d));
const draw = (at: (u: number, v: number) => Rgb): Grade => (data, w, h) => {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(at((x + 0.5) / w, (y + 0.5) / h), (y * w + x) * 4);
};

const INKED = rgb('#3a3446');
const GOLD = rgb('#e0ae55');
const GOLD_DEEP = rgb('#a8722e');

/** The country's white dragon, traced (crest.json): 1 inside; x to the right, y up, about one unit tall. */
const CREST = JSON.parse(readFileSync(new URL('../../../assets-src/blender/world/crest.json', import.meta.url), 'utf8')) as Array<Array<Array<[number, number]>>>;
const crestAt = (x: number, y: number): boolean => {
  let odd = false;
  for (const shape of CREST) for (const ring of shape) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
    const [[xi, yi], [xk, yk]] = [ring[i], ring[k]];
    if (yi > y !== yk > y && x < ((xk - xi) * (y - yi)) / (yk - yi) + xi) odd = !odd;
  }
  return odd;
};
/** The same with soft edges: how much of a small square lies inside. */
const crest = (x: number, y: number, e: number): number => {
  let n = 0;
  for (const dx of [-0.33, 0, 0.33]) for (const dy of [-0.33, 0, 0.33]) if (crestAt(x + dx * e, y + dy * e)) n++;
  return n / 9;
};

interface Steel { light: Rgb; mid: Rgb; dark: Rgb }
const STEEL: Steel = { light: rgb('#e9edf5'), mid: rgb('#b1b8c8'), dark: rgb('#7a8199') };
/** Polished plate the drawn way: three tones by the way the surface turns. */
const plated = (s: Steel, round: number): Rgb => {
  const k = Math.cos(round);
  return tint(tint(s.mid, s.dark, 1 - smooth(-0.25, 0.1, k)), s.light, smooth(0.8, 0.9, k) * (1 - smooth(0.985, 0.997, k) * 0.5));
};

/* ---- the body's measures ---------------------------------------------------- */

type Row = [y: number, half: number, front: number, back: number];
interface Body { joints: Record<string, V3>; trunk: Row[] }
/** Joints and trunk of the two bases as they come, m. */
const MAN: Body = {
  joints: { Hips: [0, 1.008, -0.01], Spine: [0, 1.149, -0.011], Chest: [0, 1.228, -0.006], UpperChest: [0, 1.305, -0.002], Neck: [0, 1.456, 0.008] },
  trunk: [[0.85, 0.15, -0.09, 0.075], [0.9, 0.151, -0.091, 0.075], [1.0, 0.147, -0.1, 0.085], [1.1, 0.124, -0.113, 0.062], [1.2, 0.113, -0.118, 0.054], [1.3, 0.134, -0.115, 0.066], [1.4, 0.14, -0.083, 0.065], [1.46, 0.06, -0.055, 0.05]],
};
const LADY_COAT: Body = {
  joints: { Hips: [0, 1.021, -0.009], Spine: [0, 1.074, -0.019], Chest: [0, 1.188, -0.033], UpperChest: [0, 1.318, -0.019], Neck: [0, 1.433, 0.015] },
  trunk: [[0.85, 0.15, -0.082, 0.078], [0.9, 0.154, -0.084, 0.078], [1.0, 0.15, -0.093, 0.085], [1.1, 0.118, -0.113, 0.055], [1.2, 0.091, -0.118, 0.03], [1.3, 0.116, -0.123, 0.055], [1.4, 0.139, -0.073, 0.056], [1.44, 0.055, -0.045, 0.055]],
};
const LADY_DRESS: Body = {
  joints: { Hips: [0, 0.944, -0.006], Spine: [0, 0.997, -0.016], Chest: [0, 1.111, -0.03], UpperChest: [0, 1.235, -0.016], Neck: [0, 1.35, 0.017] },
  trunk: [[0.8, 0.15, -0.08, 0.075], [0.9, 0.151, -0.087, 0.087], [1.0, 0.124, -0.11, 0.078], [1.1, 0.089, -0.116, 0.026], [1.2, 0.113, -0.129, 0.054], [1.3, 0.139, -0.073, 0.064], [1.35, 0.055, -0.045, 0.055]],
};

/** The reshaped trunk: how wide and deep it is at a height, and where its shoulders run. */
class Fit {
  readonly hips: V3;
  readonly spine: V3;
  readonly chest: V3;
  readonly upper: V3;
  readonly neck: V3;
  readonly arm: V3;
  private readonly rows: Row[];

  constructor(readonly t: Tailor, body: Body, shape: Shape, private readonly rise = 0.058) {
    const at = (n: string): V3 => t.joint(n).at;
    [this.hips, this.spine, this.chest, this.upper, this.neck, this.arm] = ['C_Hips', 'C_Spine', 'C_Chest', 'C_UpperChest', 'C_Neck', 'L_UpperArm'].map(at) as [V3, V3, V3, V3, V3, V3];
    const order = ['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck'];
    this.rows = body.trunk.map(([y, half, front, back]) => {
      const name = [...order].reverse().find((n) => y >= body.joints[n][1]) ?? 'Hips';
      const s = shape.parts[name]?.scale ?? [1, 1, 1];
      const [from, to] = [body.joints[name], at(`C_${name}`)];
      return [to[1] + s[1] * (y - from[1]), s[0] * half, to[2] + s[2] * (front - from[2]), to[2] + s[2] * (back - from[2])];
    });
  }

  /** Half width, front and back at height `y`. */
  at(y: number): { half: number; front: number; back: number } {
    const { rows } = this;
    let i = 0;
    while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
    const [a, b] = [rows[i], rows[i + 1]];
    const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
    const mix = (c: number): number => a[c] + (b[c] - a[c]) * k;
    return { half: mix(1), front: mix(2), back: mix(3) };
  }

  /** A ring round the trunk, `pad` off it. */
  ring(y: number, pad: number, extra = 0): { at: V3; a: V3; b: V3 } {
    const { half, front, back } = this.at(y);
    return { at: [0, y, (front + back) / 2], a: [half + pad + extra, 0, 0], b: [0, 0, (back - front) / 2 + pad] };
  }

  /** Depth of the chest or back beside the middle at `x`. */
  surface(x: number, y: number, side: 1 | -1, wide: number): number {
    const { front, back } = this.at(y);
    const middle = (front + back) / 2;
    const r = (back - front) / 2;
    return middle + side * r * Math.sqrt(Math.max(0.06, 1 - (x / wide) ** 2));
  }

  /** The line of the shoulders from the neck out. */
  ridge(x: number): number {
    const k = Math.min(1.3, Math.max(0, (Math.abs(x) - 0.05) / (Math.abs(this.arm[0]) - 0.05)));
    return this.neck[1] - 0.004 + (this.arm[1] + this.rise - this.neck[1]) * k - 0.02 * Math.max(0, k - 0.9);
  }
}

/* ---- pieces ------------------------------------------------------------------ */

const within = (r: UvRect, u: number, v: number): [number, number] => [r[0] + u * r[2], r[1] + v * r[3]];

/**
 * Cloth laid over the shoulders: a back piece across both, and two fronts. `wide` half width at the shoulders; hems as heights;
 * `gap` between the fronts at their hem. A square collar, a short cape and a long cloak are all this.
 */
function drape(fit: Fit, uv: { back: UvRect; front?: UvRect }, o: { wide: number; back: number; front?: number; gap?: number; pad: number; flare?: number; fold?: number; away?: number; rows?: number; neck?: number; nape?: number }): void {
  const { t } = fit;
  const n = o.neck ?? 0.066;
  const [upper, hips, spine] = ['C_UpperChest', 'C_Hips', 'C_Spine'].map((j) => t.joint(j).node);
  const legs = ['L_UpperLeg', 'R_UpperLeg'].map((j) => t.joint(j).node);
  const claviclesOf = ['L_Shoulder', 'R_Shoulder'].map((j) => t.joint(j).node);
  const weigh = (p: V3): Weights => {
    const out = smooth(0.09, 0.2, Math.abs(p[0]));
    const high = smooth(fit.chest[1], fit.upper[1] + 0.05, p[1]);
    const low = 1 - smooth(fit.hips[1] - 0.05, fit.chest[1], p[1]);
    const leg = 0.66 * (1 - smooth(fit.hips[1] * 0.55, fit.hips[1], p[1]));
    const left = Math.min(1, Math.max(0, 0.5 - p[0] / 0.3));
    const w: Weights = [[claviclesOf[p[0] < 0 ? 0 : 1], out * high * 0.45], [upper, 1 - low - out * high * 0.45], [spine, low * (1 - low)], [hips, low * low * (1 - leg)], [legs[0], low * low * leg * left], [legs[1], low * low * leg * (1 - left)]];
    return w.filter(([, k]) => k > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4);
  };
  const over = (x: number, v: number, side: 1 | -1, hem: number): V3 => {
    const wide = o.wide * 1.28;
    const top = fit.ridge(x) + o.pad;
    // Off the shoulder first, then straight down.
    const y = top + (hem - top) * Math.pow(v, 1.25);
    const out = 1 - Math.pow(1 - Math.min(1, v * (top - hem) / 0.13), 2.2);
    // Below the shoulder blades cloth hangs, it does not follow the waist.
    const from = Math.max(y, fit.upper[1] - 0.02);
    const z = fit.surface(x, from, side, wide) + side * (o.pad + (o.away ?? 0) * smooth(0.15, 1, v));
    const ridge = fit.upper[2] + 0.006;
    const spread = 1 + (o.flare ?? 0) * v;
    const wave = (o.fold ?? 0) * v * Math.sin(x * 62 + Math.sin(x * 23) * 1.4);
    return [x * spread, y, ridge + (z - ridge) * out + wave];
  };
  const cols = 21;
  const rows = o.rows ?? 9;
  t.grid(rows, cols, (r, c) => {
    const x = ((c / (cols - 1)) * 2 - 1) * o.wide;
    const v = r / (rows - 1);
    const p = over(x, v, 1, o.back);
    if (Math.abs(x) < n) {
      // Behind the neck instead of over it.
      const k = 1 - smooth(0, o.nape ? 0.7 : 0.3, v);
      const nape = fit.neck[2] + (o.nape ?? 0.062) * Math.sqrt(1 - (x / n) ** 2);
      p[1] = p[1] * (1 - k) + Math.min(p[1], fit.neck[1] - (o.nape ? 0.014 : 0.004)) * k;
      p[2] = Math.max(p[2], nape * k + p[2] * (1 - k));
    }
    return p;
  }, (r, c) => within(uv.back, c / (cols - 1), r / (rows - 1)), (_r, _c, p) => weigh(p), () => [0, fit.chest[1], fit.chest[2] - 1]);
  if (o.front === undefined || !uv.front) return;
  const hem = o.front;
  const face = uv.front;
  t.both((_s, f) => t.grid(8, 8, (r, c) => {
    const v = r / 7;
    const inner = n + ((o.gap ?? 0.02) - n) * smooth(0, 1, v);
    return f(over(-(inner + (o.wide - inner) * (c / 7)), v, -1, hem));
  }, (r, c) => within(face, c / 7, r / 7), (_r, _c, p) => weigh(p), () => [0, fit.chest[1], fit.chest[2] + 1]));
}

/** A band round the neck. `tall` m, `lean` how much wider its top is; `open` half angle left open in front. */
function collar(fit: Fit, uv: UvRect, o: { tall: number; r?: number; lean?: number; open?: number; drop?: number }): void {
  const { t } = fit;
  const [neck, upper] = [t.joint('C_Neck').node, t.joint('C_UpperChest').node];
  const r = o.r ?? 0.062;
  const y = fit.neck[1] - 0.012 - (o.drop ?? 0);
  // Lower in front than behind.
  const ring = (k: number): { at: V3; a: V3; b: V3; uv: number } => ({ at: [0, y + o.tall * k, fit.neck[2] - 0.004 - 0.006 * k], a: [r + (o.lean ?? 0) * k, 0, 0], b: [0, 0.014, (r + (o.lean ?? 0) * k) * 1.02], uv: k });
  const open = o.open ?? 0;
  t.loft([ring(0), ring(0.5), ring(1)], [[neck, 0.55], [upper, 0.45]], uv, { cols: 21, from: -Math.PI / 2 + open, to: Math.PI * 1.5 - open });
}

/** A belt cut to the waist, with its buckle and, if asked, the loose end hanging from it. */
function girdle(fit: Fit, rect: Rect, y: number, o: { half?: number; pad?: number; tongue?: number; color?: number } = {}): void {
  const { t } = fit;
  const w: Weights = [[t.joint('C_Hips').node, 0.65], [t.joint('C_Spine').node, 0.35]];
  const h = o.half ?? 0.021;
  const pad = o.pad ?? 0.016;
  t.loft([fit.ring(y + h, pad - 0.006), fit.ring(y + h * 0.85, pad), fit.ring(y - h * 0.85, pad), fit.ring(y - h, pad - 0.006)], w, swatch(rect, o.color ?? 5), { cols: 25 });
  const front = fit.at(y).front - pad;
  t.plate([0, y, front + 0.004], [0.03, h * 1.35, 0.014], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.001, 1.5], w, swatch(rect, 1), 5);
  if (!o.tongue) return;
  const leg = t.joint('L_UpperLeg').node;
  t.grid(5, 3, (r, c) => [-0.062 + (c - 1) * 0.013 - r * 0.004, y - (o.tongue as number) * (r / 4), front - 0.012 - Math.sin((r / 4) * 2.4) * 0.012], (r, c) => within(swatch(rect, 5), c / 2, r / 4), (r) => [[w[0][0], 1 - r * 0.14], [leg, r * 0.14]], () => [0, y, 1]);
}

/** A panel hanging from the belt before or behind the legs. */
function apron(fit: Fit, uv: UvRect, o: { top: number; hem: number; half: number; flare?: number; side?: 1 | -1; pad?: number; point?: number }): void {
  const { t } = fit;
  const side = o.side ?? -1;
  const at = fit.at(o.top);
  const [hips, l, r] = ['C_Hips', 'L_UpperLeg', 'R_UpperLeg'].map((n) => t.joint(n).node);
  const z0 = (side < 0 ? at.front : at.back) + side * (o.pad ?? 0.018);
  t.grid(9, 9, (row, col) => {
    const v = row / 8;
    const u = (col / 8) * 2 - 1;
    const x = u * o.half * (1 + (o.flare ?? 0.15) * v);
    return [x, o.top + (o.hem - o.top) * v - (o.point ?? 0) * v * (1 - Math.abs(u)), z0 + side * (0.05 * Math.sin(Math.min(1, v * 1.5) * 1.5) + 0.035 * v * v - 0.02 * u * u * (1 - v) + 0.006 * v * Math.sin(u * 7))];
  }, (row, col) => within(uv, col / 8, row / 8), (row, _c, p) => {
    const k = 0.62 * Math.min(1, (row / 8) * 1.5);
    const left = Math.min(1, Math.max(0, 0.5 - p[0] / 0.3));
    return [[hips, 1 - k], [l, k * left], [r, k * (1 - left)]];
  }, () => [0, o.top, -side * 2]);
}

/** A cuff of leather or steel round a limb, following it, wider at one end. */
function sleeve(t: Tailor, from: string, to: string, span: [number, number], r: [number, number], uv: UvRect, trim?: UvRect, deep = 1.04): void {
  t.both((side) => {
    const [a, b] = [t.joint(`${side}_${from}`), t.joint(`${side}_${to}`)];
    const leg = /Leg|Foot/.test(from + to);
    const ring = (u: number, q: number): { at: V3; a: V3; b: V3 } => ({ at: [0, 1, 2].map((k) => a.at[k] + (b.at[k] - a.at[k]) * u) as V3, a: leg ? [q, 0, 0] : [0, q, 0], b: [0, 0, q * deep] });
    const w: Weights = [[a.node, 1]];
    const [u0, u1] = span;
    const [r0, r1] = r;
    t.loft([ring(u0 + 0.008, r0 * 0.9), ring(u0, r0), ring(u0 + (u1 - u0) * 0.5, (r0 + r1) / 2 + 0.002), ring(u1, r1), ring(u1 - 0.008, r1 * 0.9)], w, uv, { cols: 15 });
    if (trim) t.loft([ring(u0 - 0.004, r0 * 1.03), ring(u0 + 0.045, r0 * 1.045)], w, trim, { cols: 15 });
  });
}

/** Shoulder steel: a dome on the joint and `lames` below it, that turn with the arm. */
function shoulders(t: Tailor, plate: UvRect, trim: UvRect, size: number, lames: number): void {
  t.both((side, f) => {
    const [arm, clav, elbow] = [t.joint(`${side}_UpperArm`), t.joint(`${side}_Shoulder`), t.joint(`${side}_LowerArm`)];
    const long = Math.abs(elbow.at[0] - arm.at[0]);
    const x = Math.abs(arm.at[0]);
    const w: Weights = [[arm.node, 0.5], [clav.node, 0.5]];
    const c = f([-(x + 0.012), arm.at[1] - 0.008, arm.at[2]]);
    const r: V3 = [0.1 * size, 0.088 * size, 0.084 * size];
    const pole = f([-0.35, 1, 0]);
    t.plate(c, r, pole, [0, 0, 1], [0, Math.PI * 2], [0.02, 1.3], w, plate, 8);
    t.plate(c, [r[0] * 1.03, r[1] * 1.03, r[2] * 1.03], pole, [0, 0, 1], [0, Math.PI * 2], [1.19, 1.32], w, trim, 8);
    for (let k = 0; k < lames; k++) {
      const u = 0.2 + 0.13 * k;
      const ring = (d: number, q: number): { at: V3; a: V3; b: V3 } => ({ at: f([-(x + long * (u + d)), arm.at[1], arm.at[2]]), a: [0, q, 0], b: [0, 0, q] });
      const q = (0.071 - 0.005 * k) * size;
      t.loft([ring(0, q * 0.93), ring(0.07, q), ring(0.16, q * 1.05), ring(0.165, q * 0.95)], [[arm.node, 1]], plate, { cols: 13 });
    }
  });
}

/** Knee or elbow cops: small domes. */
function cops(t: Tailor, joint: string, r: number, out: V3, plate: UvRect): void {
  t.both((side, f) => {
    const j = t.joint(`${side}_${joint}`);
    const upper = t.joint(`${side}_${joint === 'LowerLeg' ? 'UpperLeg' : 'UpperArm'}`);
    const o = f(out);
    t.plate([j.at[0] + o[0] * 0.006, j.at[1] + o[1] * 0.006, j.at[2] + o[2] * 0.006], [r, r * 1.15, r], o, Math.abs(o[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0], [0, Math.PI * 2], [0.01, 1.35], [[j.node, 0.5], [upper.node, 0.5]], plate, 7);
  });
}

/** A sword in its sheath on the left hip. */
function sideSword(fit: Fit, rect: Rect): void {
  const { t } = fit;
  const [hips, leg] = [t.joint('C_Hips').node, t.joint('L_UpperLeg').node];
  const { half } = fit.at(fit.hips[1] + 0.04);
  const w: Weights = [[hips, 0.72], [leg, 0.28]];
  const root: V3 = [-(half + 0.05), fit.hips[1] + 0.035, fit.hips[2] - 0.045];
  const d: V3 = [-0.13, -0.9, 0.42];
  const at = (s: number): V3 => [root[0] + d[0] * s, root[1] + d[1] * s, root[2] + d[2] * s];
  t.spike([at(0), at(0.02), at(0.35), at(0.68), at(0.72)], (u) => (u < 0.01 || u > 0.99 ? 0.012 : 0.019), w, swatch(rect, 5), 7);
  t.spike([at(-0.005), at(0.05)], () => 0.0225, w, swatch(rect, 1), 7);
  t.spike([at(0.64), at(0.7), at(0.75)], (u) => 0.0225 * (1 - u * 0.75), w, swatch(rect, 1), 7);
  t.spike([at(-0.15), at(-0.01)], () => 0.0115, w, swatch(rect, 6), 6);
  t.plate(at(-0.165), [0.019, 0.019, 0.019], [0, 1, 0], [1, 0, 0], [0, Math.PI * 2], [0.01, 3.1], w, swatch(rect, 1), 5);
  // The guard, across the hip.
  const g = at(-0.015);
  t.spike([[g[0], g[1] - 0.04, g[2] - 0.085], g, [g[0], g[1] + 0.04, g[2] + 0.085]], (u) => 0.0105 + 0.004 * Math.abs(u - 0.5), w, swatch(rect, 1), 6);
}

/** A wooden practice sword in the right fist, its blade low before the leg when the arm hangs. */
function practiceSword(t: Tailor, rect: Rect, size: number): void {
  const hand = t.joint('R_Hand');
  // Palm down in the bind pose, fingers along +X, the thumb's side −Z; hanging, +X is down and +Y away from the leg.
  const grip: V3 = [hand.at[0] + 0.058 * size, hand.at[1] - 0.024 * size, hand.at[2] - 0.004];
  const l = Math.hypot(0.86, 0.1, 0.5);
  const d: V3 = [0.86 / l, 0.1 / l, -0.5 / l];
  const at = (s: number): V3 => [grip[0] + d[0] * s, grip[1] + d[1] * s, grip[2] + d[2] * s];
  const w: Weights = [[hand.node, 1]];
  const [wood, hide] = [swatch(rect, 7), swatch(rect, 6)];
  const flat: V3 = [0.5 / l, 0, 0.86 / l];
  // Flat, with a ridge; the edge lies in the plane of the stroke.
  const ring = (s: number, wide: number, thick: number): { at: V3; a: V3; b: V3 } => ({ at: at(s), a: [flat[0] * wide, 0, flat[2] * wide], b: [0, thick, 0] });
  t.loft([ring(0.075, 0.004, 0.003), ring(0.076, 0.02, 0.0085), ring(0.4, 0.0185, 0.008), ring(0.66 * size, 0.016, 0.007), ring(0.72 * size, 0.0015, 0.002)], w, wood, { cols: 9 });
  t.spike([at(-0.075), at(0.08)], () => 0.0125, w, hide, 7);
  t.spike([at(-0.105), at(-0.09), at(-0.07)], (u) => 0.012 + 0.008 * Math.sin(Math.PI * u), w, wood, 7);
  const g = at(0.075);
  t.spike([[g[0] - flat[0] * 0.07, g[1], g[2] - flat[2] * 0.07], [g[0], g[1], g[2]], [g[0] + flat[0] * 0.07, g[1], g[2] + flat[2] * 0.07]], () => 0.011, w, wood, 7);
}

/** A flat, tapered strand of hair along `path`, on the hair's own part of the sheet. */
function strand(t: Tailor, uv: UvRect, path: V3[], width: number, thick: number, w: (p: V3) => Weights, wideAt = 0.35, out: V3 = [0, 0, 1]): void {
  const steps = (path.length - 1) * 3;
  const spline = (u: number): V3 => {
    const i = Math.min(path.length - 2, Math.floor(u));
    const f = u - i;
    const [a, b, c, d] = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(path.length - 1, i + 2)]];
    return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as V3;
  };
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  t.loft(Array.from({ length: steps + 1 }, (_, i) => {
    const s = i / steps;
    const u = s * (path.length - 1);
    const p = spline(u);
    const [q0, q1] = [spline(Math.max(0, u - 0.1)), spline(Math.min(path.length - 1, u + 0.1))];
    const along = unit([q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]]);
    const side = unit(cross(along, out));
    const face = cross(side, along);
    const k = s < wideAt ? 0.45 + 0.55 * smooth(0, wideAt, s) : Math.pow(Math.max(0, 1 - ((s - wideAt) / (1 - wideAt)) ** 2), 0.7);
    return { at: p, a: side.map((v) => v * (width * k + 0.0006)) as V3, b: face.map((v) => v * (thick * k + 0.0005)) as V3, uv: s };
  }), w, uv, { cols: 9 });
}

/* ---- shapes ------------------------------------------------------------------- */

const HAIR_UV = (rect: Rect): UvRect => rect(784, 142, 224, 112);

const YOUTH: Shape = {
  parts: {
    Hips: { scale: [0.98, 1.02, 1.02] }, Spine: { scale: [0.99, 1.04, 1] }, Chest: { scale: [1.04, 1.03, 1.02] }, UpperChest: { scale: [1.09, 1.03, 1.03] },
    Neck: { scale: [0.98, 1.06, 0.98] }, Head: { scale: [0.94, 0.95, 0.95] }, Shoulder: { scale: [1.2, 1.02, 1.04] },
    UpperArm: { scale: [1.07, 1.08, 1.08] }, LowerArm: { scale: [1.07, 1.05, 1.05] }, Hand: { scale: [1.08, 1.06, 1.06] },
    UpperLeg: { scale: [1.05, 1.1, 1.05] }, LowerLeg: { scale: [1.05, 1.11, 1.05] }, Foot: { scale: [1.05, 1, 1.08] },
  },
  face: { ...MAN_FACE, eyes: [1, 0.92], jaw: 1.1, chin: 0.97, cheeks: 0.98 },
};
const GROWN: Shape = {
  parts: {
    ...YOUTH.parts, Chest: { scale: [1.09, 1.05, 1.08] }, UpperChest: { scale: [1.17, 1.05, 1.1] }, Neck: { scale: [1.12, 1.02, 1.12] }, Head: { scale: [0.92, 0.94, 0.94] },
    Shoulder: { scale: [1.34, 1.03, 1.08] }, UpperArm: { scale: [1.09, 1.16, 1.17] }, LowerArm: { scale: [1.09, 1.13, 1.14] }, Hand: { scale: [1.14, 1.13, 1.13] },
    UpperLeg: { scale: [1.08, 1.13, 1.09] }, LowerLeg: { scale: [1.08, 1.14, 1.09] }, Foot: { scale: [1.12, 1, 1.14] },
  },
  face: { ...MAN_FACE, eyes: [0.96, 0.85], chin: 1.05 },
};
const woman = (eyeY: number, eyes: [number, number]): Shape => ({
  parts: {
    Hips: { scale: [1.04, 1.02, 1.03] }, Spine: { scale: [0.99, 1.03, 0.99] }, Chest: { scale: [1.02, 1.02, 0.98] }, UpperChest: { scale: [1.06, 1.02, 1] },
    Neck: { scale: [0.96, 1.16, 0.96] }, Head: { scale: [0.89, 0.9, 0.9] }, Shoulder: { scale: [1.12, 1, 1.02] },
    UpperArm: { scale: [1.07, 1.03, 1.03] }, LowerArm: { scale: [1.07, 1.02, 1.02] }, Hand: { scale: [1.07, 1.03, 1.03] },
    UpperLeg: { scale: [1.05, 1.11, 1.05] }, LowerLeg: { scale: [1.05, 1.12, 1.05] }, Foot: { scale: [1.05, 1, 1.08] },
  },
  face: { eyeY, eyeX: 0.044, eyes, jaw: 1.12, chin: 0.97, cheeks: 0.99 },
});

/** Cloth is wider than the skin: thighs, knees over the boot, and sleeves, in the source's own space. */
const loose = (man: boolean, hips: number, o: { thigh: number; boot: number; sleeve: number }) => (p: V3): V3 => {
  let [x, y, z] = p;
  const side = x < 0 ? -1 : 1;
  const f = hips / 1.008;
  const bell = (v: number, at: number, r: number): number => Math.exp(-(((v - at) / r) ** 2));
  if (y < hips - 0.06) {
    const cx = side * (0.07 - 0.02 * smooth(0.9, 0.2, y / f));
    const k = 1 + o.thigh * bell(y / f, 0.74, 0.14) * smooth(hips - 0.05, hips - 0.14, y) + o.boot * bell(y / f, 0.5, 0.075);
    // Never through the other leg.
    x = cx + (x - cx) * (1 + (k - 1) * (side * (x - cx) > 0 ? 1 : 0.35));
    z = 0.01 + (z - 0.01) * k;
  } else if (Math.abs(x) > (man ? 0.17 : 0.13) && y > hips + 0.2) {
    const w = Math.abs(x);
    const armY = (man ? 1.398 : 1.302 + (hips > 1 ? 0.082 : 0));
    const k = 1 + o.sleeve * (bell(w, man ? 0.27 : 0.23, 0.07) + 0.9 * bell(w, man ? 0.4 : 0.35, 0.035));
    y = armY + (y - armY) * k;
    z *= k;
  }
  return [x, y, z];
};

/* ---- cuts ----------------------------------------------------------------------- */

const heights = (joint: Joints): Record<'hips' | 'spine' | 'chest' | 'upper' | 'neck' | 'arm', number> => ({
  hips: joint('C_Hips')[1], spine: joint('C_Spine')[1], chest: joint('C_Chest')[1], upper: joint('C_UpperChest')[1], neck: joint('C_Neck')[1], arm: Math.abs(joint('L_UpperArm')[0]),
});

/** Folds across a sleeve or a trouser leg: few, slanted, soft. */
const folds = (u: number, round: number, at: number[]): number => at.reduce((k, v, i) => Math.max(k, stroke(u - v - 0.018 * Math.sin(round + i * 2.1), 0.0075) * smooth(-0.5, 0.35, Math.cos(round - 0.6 - i * 1.3))), 0);

/** A whole harness of plate: `trim` in gold where the rank allows it. */
const harness = (o: { steel: Steel; under: string; trim: number; waist: number; yoke?: number }): Suit => (joint) => {
  const at = place(joint);
  const h = heights(joint);
  const under = rgb(o.under);
  const deep = tint(under, INKED, 0.45);
  const line = tint(o.steel.dark, INKED, 0.62);
  const edge = (c: Rgb, d: number, w = 0.0055): Rgb => tint(tint(c, o.trim > 0 ? GOLD : o.steel.light, band(d, w)), line, stroke(Math.abs(d) - w, 0.0014) * 0.9);
  return (p) => {
    const { part, u, round } = at(p);
    if (p[1] > h.neck + 0.05) return null;
    if (part === 'hand') {
      const c = plated(o.steel, round - 1.2);
      return tint(c, line, 0.85 * Math.max(stroke(u - 1.06, 0.004), stroke(u - 1.13, 0.004), stroke(u - 1.2, 0.004), stroke(u - 1.27, 0.004)));
    }
    if (part === 'arm') {
      // Padding shows at the elbow's bend.
      if (u > 0.42 && u < 0.56) return tint(under, deep, stroke(((u * 60) % 1) - 0.5, 0.16));
      let c = plated(o.steel, round - 1.25);
      c = edge(c, (u - 0.41) * 0.5);
      c = edge(c, (u - 0.57) * 0.5);
      return tint(c, line, Math.max(stroke(u - 0.985, 0.006), stroke(u - 0.32, 0.004) * 0.8));
    }
    if (part === 'leg') {
      const c = plated(o.steel, round - Math.PI + 0.35);
      if (u > 0.47 && u < 0.54 && Math.cos(round) > -0.1) return tint(under, deep, stroke(((u * 90) % 1) - 0.5, 0.16));
      const seam = Math.max(stroke(u - 0.4, 0.004), stroke(u - 0.62, 0.004), stroke(u - 0.95, 0.004) * 0.8);
      return tint(edge(c, (u - 0.6) * 0.85, 0.0045), line, seam);
    }
    if (o.yoke && p[1] > o.yoke && Math.abs(p[0]) < h.arm + 0.02) return rgb('#b3243a');
    // The cuirass: a keel down the breast, a pointed lower edge, shoulder straps.
    const front = p[2] < fitMiddle(p[1], h);
    const x = Math.abs(p[0]);
    if (p[1] < h.hips - 0.02) return tint(under, deep, 0.25 + 0.3 * stroke(((p[1] * 28) % 1) - 0.5, 0.2));
    let c = plated(o.steel, front ? (p[0] > 0 ? 0.62 : 0.2) + x * 5.2 : 1.5 + x * 5);
    if (front) c = tint(tint(c, o.steel.light, stroke(x - 0.003, 0.0035)), line, stroke(p[0] + 0.0045, 0.0016) * 0.5);
    else c = tint(c, line, 0.6 * stroke(x, 0.0018));
    const waist = o.waist + (front ? -0.045 * (1 - smooth(0, 0.12, x)) : 0) + 0.075;
    c = edge(c, p[1] - waist, 0.0045);
    // A second plate over the belly.
    c = tint(c, line, 0.8 * stroke(p[1] - waist + 0.034, 0.0018));
    // Neck and arm holes.
    const throat = Math.hypot(p[0] * 0.95, (p[1] - h.neck - 0.012) * 1.1);
    c = edge(c, throat - 0.082, 0.005);
    if (throat < 0.077) return tint(under, deep, 0.3 * stroke(((p[1] * 70) % 1) - 0.5, 0.2));
    c = edge(c, x - (h.arm - 0.006) + 0.4 * Math.max(0, h.upper - p[1] + 0.02), 0.005);
    if (front) {
      // The country's sign, small on the breast: a dragon with raised wings.
      const [sx, sy] = [x / 0.034, (p[1] - (h.upper + 0.008)) / 0.034];
      const wing = band(sy - 0.55 * Math.pow(sx, 0.7) - 0.1 + Math.max(0, sx - 0.7) * 1.4, 0.2 - 0.08 * sx, 0.06) * (sx < 1.1 ? 1 : 0);
      const body = band(sx, 0.17 - 0.08 * Math.abs(sy), 0.05) * (sy > -1.15 && sy < 0.95 ? 1 : 0);
      c = tint(c, GOLD_DEEP, Math.max(wing, body));
    }
    return c;
  };
};
/** The trunk's middle, in depth: what lies before it is the front. */
const fitMiddle = (_y: number, _h: ReturnType<typeof heights>): number => -0.012;

/** The academy's uniform "Oath": ivory quilted jacket, two pine straps, pine trousers, brown boots. */
const oath = (o: { ivory: string; pine: string; boot: string; waist: number; bootAt: number; skirt: number; square: { wide: number; front: number; back: number } }): Suit => (joint) => {
  const at = place(joint);
  const h = heights(joint);
  const [ivory, pine, boot] = [o.ivory, o.pine, o.boot].map(rgb);
  const seam = tint(ivory, rgb('#a3825e'), 0.6);
  const dark = tint(pine, rgb('#0c1a18'), 0.55);
  const lit = tint(pine, rgb('#8db48a'), 0.22);
  const hide = tint(boot, rgb('#1e0f0c'), 0.6);
  const quilt = (a: number, b: number): number => 0.42 * Math.max(stroke((((a + b) % 1) + 1) % 1 - 0.5, 0.045), stroke((((a - b) % 1) + 1) % 1 - 0.5, 0.045));
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || p[1] > h.neck + 0.045) return null;
    if (part === 'arm') {
      if (u > 0.97) return null;
      if (u > 0.56) {
        // Laced bracers.
        const c = tint(boot, tint(boot, [255, 214, 160], 0.35), smooth(0.7, 0.95, Math.cos(round - 1.2)));
        const lace = Math.cos(round + 0.35) > 0.86 ? 0.7 * stroke((((u * 26 + Math.sin(round * 9) * 0.45) % 1) + 1) % 1 - 0.5, 0.14) : 0;
        return tint(c, hide, Math.max(lace, stroke(u - 0.575, 0.007), stroke(u - 0.95, 0.006)));
      }
      return tint(ivory, seam, Math.max(quilt(u * 7.5, round * 1.27), 0.5 * folds(u, round, [0.47, 0.52]), 0.8 * stroke(u - 0.02, 0.006)));
    }
    // Under the jacket's skirt the body is ivory as well, so that nothing green can come through it.
    if (p[1] < o.waist - o.skirt) {
      if (part === 'leg' && u > o.bootAt) {
        const c = tint(boot, tint(boot, [255, 214, 160], 0.38), smooth(0.75, 0.95, Math.cos(round - Math.PI + 0.5)));
        return tint(c, hide, Math.max(stroke(u - o.bootAt - 0.012, 0.006), 0.6 * folds(u, round, [0.83, 0.88, 0.93])));
      }
      const c = tint(pine, lit, smooth(0.55, 0.9, Math.cos(round - Math.PI + 0.55)));
      const outer = part === 'leg' ? stroke(round - Math.PI / 2, 0.05) * 0.7 : 0;
      return tint(c, dark, Math.max(outer, 0.75 * folds(u, round, [0.06, 0.4, 0.46, 0.52])));
    }
    const front = p[2] < -0.012;
    const x = Math.abs(p[0]);
    let c = tint(ivory, seam, quilt(p[1] * 17, p[0] * 17 + (front ? 0 : 0.5)));
    if (front) {
      c = tint(c, seam, stroke(p[0] - 0.012, 0.0016));
      const button = Math.hypot(p[0], ((((p[1] - o.waist) / 0.052) % 1) - 0.5) * 0.052);
      c = tint(tint(c, GOLD_DEEP, 1 - smooth(0.0065, 0.0082, button)), GOLD, 1 - smooth(0.0045, 0.006, button));
    }
    // Two straps from the right shoulder down to the left side, and up behind.
    const run = p[1] - (h.chest + 0.052) - p[0] * (front ? 0.62 : -0.3) - (front ? 0 : 0.012);
    for (const off of [0.03, -0.03]) {
      const d = run - off;
      const hold = band(d, 0.0155);
      c = tint(tint(c, pine, hold), dark, Math.max(stroke(Math.abs(d) - 0.0155, 0.0016), 0.45 * stroke(Math.abs(d) - 0.0112, 0.0009)));
      if (front && hold > 0.5) {
        const bx = Math.abs(p[0] - (off > 0 ? 0.052 : 0.03));
        if (bx < 0.0145) c = bx > 0.008 || Math.abs(d) > 0.0105 ? GOLD : hide;
      }
    }
    // The same colour under the square collar.
    if (x > 0.05 && x < o.square.wide - 0.02 && p[1] > (front ? o.square.front : o.square.back) + 0.022) return pine;
    return tint(c, seam, 0.8 * stroke(x - h.arm + 0.004, 0.0022));
  };
};

/** A gentleman's coat over a waistcoat: gold along its edges, breeches and high boots. */
const courtly = (o: { coat: string; vest: string; linen: string; breeches: string; boot: string; bootAt: number; hem: number }): Suit => (joint) => {
  const at = place(joint);
  const h = heights(joint);
  const [coat, vest, linen, breeches, boot] = [o.coat, o.vest, o.linen, o.breeches, o.boot].map(rgb);
  const deep = tint(coat, [8, 6, 24], 0.55);
  const lit = tint(coat, [150, 170, 235], 0.2);
  return (p) => {
    const { part, u, round } = at(p);
    if (part === 'hand' || p[1] > h.neck + 0.045) return null;
    if (part === 'arm') {
      if (u > 1.0) return null;
      if (u > 0.955) return tint(linen, INKED, 0.35 * stroke(((round * 3) % 1) - 0.5, 0.12));
      const c = tint(tint(coat, lit, smooth(0.6, 0.9, Math.cos(round - 1.2))), deep, 0.8 * folds(u, round, [0.06, 0.45, 0.5, 0.56]));
      // Turned-back cuffs.
      const trim = Math.max(band((u - 0.79) * 0.5, 0.0045), band((u - 0.945) * 0.5, 0.003));
      return tint(tint(c, GOLD, trim), deep, stroke((u - 0.775) * 0.5, 0.0018));
    }
    if (part === 'leg' || p[1] < h.hips - 0.02) {
      if (part === 'leg' && u > o.bootAt) {
        const c = tint(boot, [190, 170, 180], 0.42 * smooth(0.78, 0.94, Math.cos(round - Math.PI + 0.5)));
        return tint(c, GOLD, band((u - o.bootAt - 0.02) * 0.85, 0.004));
      }
      // Beneath the coat's skirts the thigh is of the coat's colour: a knee that touches the cloth never shows through it.
      const under = p[1] > h.hips * o.hem + 0.05 && (p[2] > 0.02 || Math.abs(p[0]) > (part === 'leg' ? 0.105 : 0.09));
      if (under) return coat;
      return tint(breeches, INKED, 0.42 * Math.max(folds(u, round, [0.08, 0.4, 0.45]), stroke(round - Math.PI / 2, 0.04)));
    }
    const front = p[2] < -0.012;
    const x = Math.abs(p[0]);
    if (front) {
      const open = 0.034 + 0.05 * smooth(h.spine, h.upper + 0.06, p[1]);
      if (x < open - 0.006) {
        const tie = 0.028 + 0.5 * Math.max(0, p[1] - h.upper - 0.01);
        if (p[1] > h.upper - 0.012 && x < tie) return tint(linen, INKED, 0.3 * stroke(((x * 130) % 1) - 0.5, 0.16));
        const damask = 0.3 * stroke(Math.hypot((((p[1] * 26) % 1) + 1) % 1 - 0.5, ((x * 40) % 1) - 0.5) - 0.28, 0.05);
        const button = Math.hypot(p[0], ((((p[1] - h.hips) / 0.04) % 1) - 0.5) * 0.04);
        return tint(tint(vest, GOLD_DEEP, damask), GOLD, 1 - smooth(0.004, 0.0056, button));
      }
      if (x < open + 0.005) return tint(GOLD, GOLD_DEEP, stroke(x - open + 0.005, 0.0012));
      const second = Math.hypot(x - open - 0.024, ((((p[1] - h.hips) / 0.058) % 1) - 0.5) * 0.058);
      const c = tint(tint(coat, lit, smooth(0.05, 0.1, x) * (1 - smooth(0.11, 0.13, x))), deep, 0.7 * stroke(x - h.arm + 0.002, 0.0022));
      return p[1] < h.upper + 0.03 ? tint(c, GOLD, 1 - smooth(0.0055, 0.0072, second)) : c;
    }
    return tint(coat, deep, 0.7 * Math.max(stroke(x, 0.0018), stroke(x - 0.075 - 0.25 * Math.max(0, p[1] - h.chest), 0.0018)));
  };
};

/* ---- sheets ------------------------------------------------------------------------ */

/** The sheet of `enemies.ts` with a wider suit, and what no trousers need free for drawn cloth and steel (256 × 448). */
const ART = (rect: Rect, y: number, h: number): UvRect => rect(771, 387 + y, 250, h - 6);
const drawn = (p: Paint, name: string, look: Look, art: Array<[y: number, h: number, paint: Grade]>): Recipe['sheets'] => {
  const [one] = sheet(p, name, look);
  const kept = one.tiles.filter((t) => !t.material?.test('X_Bottoms_01_CLOTH')).map((t): Tile => (t.suit ? { ...t, rect: [0, 384, 768, 448] } : t));
  // A few strands of the samples have a second texture, and without them the forehead shows through the fringe: they
  // share the first one's place, drawn before it so that its pixels stay.
  const tiles: Tile[] = kept.flatMap((t): Tile[] => (t.material?.test('X_Hair_00_HAIR_01') ? [{ ...t, material: /Hair_00_HAIR_02$/ }, t] : [t]));
  for (const [y, h, paint] of art) tiles.push({ paint, rect: [768, 384 + y, 256, h] });
  return [{ ...one, tiles, quality: 88 }];
};

/** Cloth with a gold hem: `sides` of the piece that carry it, folds that fade upward, and the dragon if it is a banner. */
const hem = (cloth: string, o: { aspect: number; folds?: number; crest?: number; edge?: number; both?: boolean; lines?: Rgb; deep?: string }): ((u: number, v: number) => Rgb) => {
  const c = rgb(cloth);
  const deep = o.deep ? rgb(o.deep) : tint(c, [30, 6, 34], 0.45);
  const lit = tint(c, [255, 190, 150], 0.18);
  const trim = o.lines ?? GOLD;
  const e = o.edge ?? 0.045;
  return (u, v) => {
    const side = Math.min(u, 1 - u);
    const down = (1 - v) * o.aspect;
    const wave = Math.sin((u - 0.5) * (o.folds ?? 12) + Math.sin(v * 2.5) * 0.6);
    let k = tint(tint(c, deep, smooth(0.35, 0.6, -wave) * (0.3 + 0.7 * v)), lit, smooth(0.7, 0.9, wave));
    const d = o.both === false ? down : Math.min(side, down);
    k = tint(k, trim, band(d - e * 0.55, e * 0.42, e * 0.12));
    k = tint(k, trim, 0.9 * band(d - e * 1.75, e * 0.14, e * 0.1));
    if (o.crest !== undefined) {
      const tall = 0.86;
      const [x, y] = [(u - 0.5) / tall, ((o.crest - v) * o.aspect) / tall];
      if (Math.abs(x) < 0.6 && Math.abs(y) < 0.6) k = tint(k, [250, 243, 232], crest(x, y, 0.012));
    }
    return k;
  };
};
const hemmed = (...args: Parameters<typeof hem>): Grade => draw(hem(...args));
/** Two cloths side by side on one strip, and where each lies on it. */
const SPLIT = 0.7;
const beside = (a: (u: number, v: number) => Rgb, b: (u: number, v: number) => Rgb): Grade => draw((u, v) => (u < SPLIT ? a(u / SPLIT, v) : b((u - SPLIT) / (1 - SPLIT), v)));
const LEFT = ([x, y, w, h]: UvRect): UvRect => [x, y, w * SPLIT - 0.004, h];
const RIGHT = ([x, y, w, h]: UvRect): UvRect => [x + w * SPLIT + 0.004, y, w * (1 - SPLIT) - 0.004, h];

const steelArt = (s: Steel, trim: boolean): Grade => draw((u, v) => {
  const c = plated(s, (u - 0.32) * Math.PI * 2);
  const line = tint(s.dark, INKED, 0.6);
  const low = tint(c, trim ? GOLD : s.light, smooth(0.8, 0.84, v));
  return tint(low, line, Math.max(stroke(v - 0.79, 0.018), smooth(0.965, 0.99, v)) * 0.9);
});

/** A knight's long cloak: a broad gold hem, folds that open downward. */
const hem2 = (cloth: string): Grade => hemmed(cloth, { aspect: 1.9, folds: 30, edge: 0.05 });

/** A crest of dyed horsehair from the brow over the helmet, down behind. */
function plume(t: Tailor, uv: UvRect, s: number): void {
  const { c, r, w } = skull(t, s);
  const n = 13;
  t.both((_side, f) => t.grid(n, 4, (i, k) => {
    const u = i / (n - 1);
    const a = 0.75 + u * 2.35;
    const tall = 1.13 + (0.12 + 0.36 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.08)) + (i % 2 ? 0.025 : 0)) * (k / 3);
    return f([-0.013 * Math.sin((k / 3) * Math.PI * 0.8 + 0.35), c[1] + Math.sin(a) * r[1] * tall - 0.02 * u * (k / 3), c[2] - Math.cos(a) * r[2] * 1.16 * tall]);
  }, (i, k) => within(uv, i / (n - 1), k / 3), () => w, () => [0.05, c[1], c[2]]));
}

/* ---- helmet -------------------------------------------------------------------------- */

/** Height of the slit and the helmet's ends, in half heights of the skull from its middle. */
const HELM = { low: -1.2, high: 1.13, slit: -0.27, half: 0.062 };
const helmV = (y: number): number => (HELM.high - y) / (HELM.high - HELM.low);
const helmArt = (s: Steel): Grade => draw((u, v) => {
  const y = HELM.high - v * (HELM.high - HELM.low);
  const a = Math.abs(u - 0.5) * Math.PI * 2;
  const line = tint(s.dark, INKED, 0.7);
  let c = plated(s, (u - 0.5) * Math.PI * 2 + 0.55);
  // The visor's outline: over the brow, round to the pivot at the temple.
  const visor = 0.13 - 0.2 * smooth(0.9, 1.5, a);
  if (a < 1.55) c = tint(c, line, 0.85 * stroke(y - visor, 0.03));
  c = tint(c, line, 0.85 * stroke(a - 1.5, 0.018) * (y < visor && y > -1 ? 1 : 0));
  const pivot = Math.hypot((a - 1.42) * 0.8, y + 0.1);
  c = tint(tint(c, line, 1 - smooth(0.15, 0.18, pivot)), GOLD, 1 - smooth(0.11, 0.14, pivot));
  // Breaths: two rows of short slots each side of the keel.
  if (a > 0.16 && a < 0.72) for (const row of [-0.55, -0.7]) c = tint(c, line, 0.95 * band(y - row - (a - 0.16) * 0.1, 0.022, 0.012) * band((((a - 0.16) / 0.14) % 1) - 0.5, 0.3, 0.08));
  if (Math.abs(y - HELM.slit) < HELM.half * 1.15 && a < 1.02) return [16, 13, 20];
  c = tint(c, line, 0.8 * stroke(a, 0.012) * (y < HELM.slit ? 1 : 0));
  return tint(c, GOLD, band(y + 1.08, 0.045, 0.015));
});

function helmet(t: Tailor, uv: UvRect, trim: UvRect, s: number): void {
  const { c, r, w } = skull(t, s);
  const e = HELM.half;
  const rows: Array<[y: number, width: number, keel: number, inset: number]> = [
    [HELM.high, 0.01, 0, 0], [1.08, 0.3, 0, 0], [0.95, 0.56, 0, 0], [0.72, 0.8, 0.004, 0], [0.42, 0.96, 0.008, 0], [0.13, 1.02, 0.012, 0],
    [HELM.slit + e + 0.012, 1.03, 0.022, 0], [HELM.slit + e, 1.03, 0.018, 0.016], [HELM.slit - e, 1.03, 0.018, 0.016], [HELM.slit - e - 0.012, 1.03, 0.03, 0],
    [-0.55, 1.0, 0.032, 0], [-0.8, 0.92, 0.022, 0], [-1.02, 0.8, 0.008, 0], [HELM.low, 0.76, 0, 0],
  ];
  const cols = 33;
  const [rx, rz] = [r[0] * 1.17, r[2] * 1.16];
  t.grid(rows.length, cols, (i, k) => {
    const [y, width, keel, inset] = rows[i];
    const a = ((k / (cols - 1)) * 2 - 1) * Math.PI;
    const fore = Math.max(0, 1 - Math.abs(a) / 0.95);
    const q = -inset * smooth(1.12, 0.95, Math.abs(a));
    const [x, z] = [Math.sin(a) * (rx * width + q), Math.cos(a) * (rz * width + q) + keel * fore * fore * (3 - 2 * fore) + (y < -0.4 ? 0.006 : 0)];
    return [-x, c[1] + y * r[1], c[2] - z];
  }, (i, k) => within(uv, k / (cols - 1), helmV(rows[i][0])), () => w, (i) => [0, c[1] + rows[i][0] * r[1] * 0.8, c[2]]);
  // A low comb from brow to nape.
  const comb = Array.from({ length: 9 }, (_, i): V3 => {
    const a = 0.45 + (i / 8) * 2.0;
    return [0, c[1] + Math.sin(a) * r[1] * 1.12, c[2] - Math.cos(a) * rz * 1.0];
  });
  t.spike(comb, (u) => 0.0035 + 0.0085 * Math.sin(Math.PI * u), w, trim, 6);
}

/* ---- people ---------------------------------------------------------------------------- */

export function caldrathRecipes(p: Paint): Record<string, Recipe> {
  const out = (id: string): Pick<Recipe, 'out' | 'title' | 'hairTriangles'> => ({ out: `public/assets/models/enemies/${id}.vrm`, title: `AURELITH Caldrath ${id} (reshaped VRoid sample, CC0)`, hairTriangles: 99999 });
  const CRIMSON = '#b3243a';
  const night: Stop[] = [[0.05, '#15131d'], [0.2, '#262433'], [0.45, '#403d54'], [1, '#8a86a6']];
  const auburn: Stop[] = [[0.05, '#4a1c12'], [0.2, '#7d3320'], [0.45, '#b85732'], [1, '#f0a872']];
  const platinum: Stop[] = [[0.05, '#5a4638'], [0.2, '#8d7358'], [0.45, '#c0a47c'], [1, '#f3dfb4']];
  const chestnut: Stop[] = [[0.05, '#23120f'], [0.2, '#40221b'], [0.45, '#6b3c2c'], [1, '#bd8462']];
  const flax: Stop[] = [[0.05, '#6b4d28'], [0.2, '#a17c42'], [0.45, '#d6b36c'], [1, '#fbeab8']];
  const worn = (m: string): boolean => /Tops|Bottoms|Tie/.test(m);
  /** The sample's cat ears (pieces 0 to 5) and its two bunches (50 to 65). */
  const bunches = (m: string, piece: number): boolean => /Hair_00_HAIR/.test(m) && (piece < 6 || (piece > 49 && piece < 66));
  const boots = (dark: string, mid: string, light: string): Grade => p.ramp([[0, dark], [0.14, mid], [1, light]]);
  const armour = (dark: string): Grade => p.ramp([[0, dark], [0.12, '#7a8199'], [0.4, '#a4abbd'], [1, '#d5dae6']]);
  /** Hair that hangs from the head down over the back follows both. */
  const hanging = (t: Tailor, down: number) => (q: V3): Weights => {
    const [head, neck] = [t.joint('C_Head'), t.joint('C_Neck')];
    const k = Math.min(1, Math.max(0, (head.at[1] + 0.02 - q[1]) / 0.12)) * down;
    return [[head.node, 1 - k], [neck.node, k * 0.35], [t.joint('C_UpperChest').node, k * 0.65]];
  };

  const guardShape: Shape = { ...GROWN, parts: { ...GROWN.parts, Head: { scale: [0.9, 0.9, 0.9] }, UpperArm: { scale: [1.09, 1.2, 1.2] }, LowerArm: { scale: [1.09, 1.2, 1.2] }, Hand: { scale: [1.14, 1.2, 1.2] } } };
  const knightShape = woman(1.566, [0.94, 0.86]);
  const pupilShape: Shape = { ...YOUTH, sculpt: loose(true, 1.008, { thigh: 0.13, boot: 0.16, sleeve: 0.13 }) };
  const pupilfShape: Shape = { ...woman(1.478, [0.96, 0.9]), sculpt: loose(false, 0.944, { thigh: 0.12, boot: 0.17, sleeve: 0.17 }) };
  const nobleShape: Shape = { ...GROWN, sculpt: loose(true, 1.008, { thigh: 0.09, boot: 0.06, sleeve: 0.08 }) };
  const nobleLady = woman(1.478, [0.94, 0.86]);

  /** The square collar's two parts on the art tile: pine with two ivory lines. */
  const squareBack = hemmed('#22402f', { aspect: 0.62, folds: 0, edge: 0.05, lines: rgb('#f6efdc') });
  const squareFront = draw((u, v) => {
    const pine = rgb('#22402f');
    const d = Math.min((1 - u) * 0.75, 1 - v);
    return tint(pine, rgb('#f6efdc'), Math.max(band(d - 0.07, 0.028, 0.01), band(d - 0.17, 0.014, 0.01)));
  });
  const uniform = (id: 'pupil' | 'pupilf', source: string, shape: Shape, body: Body, look: Pick<Look, 'skin' | 'eyes' | 'hair'>, drop: NonNullable<Recipe['drop']>, waist: number, hairdo: (fit: Fit, rect: Rect) => void): Recipe => ({
    ...out(id), source, shape, drop, enemy: keep(0.42, 0.42),
    sheets: drawn(p, id, {
      folk: true, ...look,
      suit: (joint) => oath({ ivory: '#ecdcba', pine: '#22402f', boot: '#74452c', waist: joint('C_Hips')[1] + waist, bootAt: 0.56, skirt: id === 'pupil' ? 0.118 : 0.112, square: { wide: Math.abs(joint('L_UpperArm')[0]) + (id === 'pupil' ? 0.012 : 0.022), front: joint('C_UpperChest')[1] + 0.01, back: joint('C_UpperChest')[1] - 0.055 } })(joint),
      shoes: boots('#2c1610', '#5a3220', '#74452c'), coat: p.coatCloth('#cdbb9a', '#ecdcba', '#fff8e6', '#b89a72'),
      parts: ['#f6efdc', '#e0ae55', '#8a8f98', '#22402f', '#f6efdc', '#74452c', '#52301f', '#b98a55'],
    }, [[0, 160, squareBack], [160, 144, squareFront], [304, 144, hemmed('#ecdcba', { aspect: 1, folds: 16, edge: 0.06, both: false, lines: rgb('#c3a77e'), deep: '#c9b48f' })]]),
    tailor: (t, rect) => {
      const fit = new Fit(t, body, shape);
      const y = fit.hips[1] + waist;
      const man = id === 'pupil';
      const wide = Math.abs(fit.arm[0]) + (man ? 0.012 : 0.022);
      drape(fit, { back: ART(rect, 0, 160), front: ART(rect, 160, 144) }, { wide, back: fit.upper[1] - 0.055, front: fit.upper[1] + 0.01, gap: 0.026, pad: 0.022, rows: 8, nape: man ? undefined : 0.07 });
      collar(fit, swatch(rect, 0), { tall: 0.042, r: man ? 0.062 : 0.053, lean: 0.004, open: 0.16 });
      // The jacket's short skirt below the belt.
      const ring = fit.ring(y, 0.013);
      t.coat({ name: 'Hem', top: y + 0.004, hem: y - (man ? 0.145 : 0.125), waist: [ring.a[0], ring.b[2]], flare: (v) => Math.pow(v, 0.6), skirt: [fit.at(y - 0.13).half + 0.04, ring.b[2] + 0.035], z: ring.at[2], front: 0.09, still: true, uv: ART(rect, 304, 144) });
      girdle(fit, rect, y, { tongue: 0.13 });
      sleeve(t, 'LowerLeg', 'Foot', [0.1, 0.17], man ? [0.071, 0.068] : [0.063, 0.061], swatch(rect, 5));
      sleeve(t, 'LowerArm', 'Hand', [0.1, 0.17], man ? [0.05, 0.05] : [0.042, 0.042], swatch(rect, 6));
      practiceSword(t, rect, man ? 1 : 0.93);
      hairdo(fit, rect);
    },
  });

  /** #277: somebody on the road: a quilted coat, straps, high boots, a cloak with its hood down, a sword at the hip. */
  const rover = (id: 'rover' | 'roverf', source: string, shape: Shape, body: Body, look: Pick<Look, 'skin' | 'eyes' | 'hair'>, drop: NonNullable<Recipe['drop']>, waist: number, more: (fit: Fit, rect: Rect) => void): Recipe => ({
    ...out(id), source, shape, drop, enemy: keep(0.42, 0.42),
    sheets: drawn(p, id, {
      folk: true, ...look,
      suit: (joint) => oath({ ivory: id === 'rover' ? '#a88a68' : '#bfa07c', pine: '#4a3b34', boot: '#5e3a26', waist: joint('C_Hips')[1] + waist, bootAt: 0.5, skirt: 0.12, square: { wide: 0, front: 0, back: 0 } })(joint),
      shoes: boots('#20120d', '#43281b', '#5e3a26'), coat: hemmed('#8a3a34', { aspect: 1.1, folds: 30, edge: 0.03, lines: rgb('#d9b98a'), deep: '#4c1c20' }),
      parts: ['#8a3a34', '#c79a52', '#9aa0ac', '#6b4a34', '#d8c4a0', '#5e3a26', '#3d261c', '#a9805a'],
    }, [[0, 160, draw((u, v) => { const c = rgb('#7a5236'); const strap = Math.min(Math.abs(u - 0.3), Math.abs(u - 0.7)); return tint(tint(tint(c, [30, 16, 12], 0.5 * smooth(0.3, 1, v)), rgb('#3d261c'), band(strap, 0.035, 0.006)), GOLD, band(strap, 0.024, 0.004) * band(v - 0.62, 0.05, 0.01)); })], [304, 144, hemmed('#a88a68', { aspect: 1, folds: 16, edge: 0.05, both: false, lines: rgb('#5e3a26'), deep: '#7c6248' })]]),
    tailor: (t, rect) => {
      const fit = new Fit(t, body, shape);
      const y = fit.hips[1] + waist;
      const man = id === 'rover';
      const wide = Math.abs(fit.arm[0]) + (man ? 0.02 : 0.026);
      drape(fit, { back: LEFT(COAT_UV(rect)), front: RIGHT(COAT_UV(rect)) }, { wide, back: fit.hips[1] * (man ? 0.62 : 0.5), front: fit.upper[1] - 0.03, gap: 0.05, pad: 0.024, flare: 0.45, fold: 0.018, away: 0.13, rows: 13, nape: man ? undefined : 0.07 });
      // The hood lies in folds round the neck, deeper behind.
      const [neck, upper] = [t.joint('C_Neck').node, t.joint('C_UpperChest').node];
      const hood = (h: number, wideAt: number, deep: number): { at: V3; a: V3; b: V3 } => ({ at: [0, fit.neck[1] + h, fit.neck[2] + 0.012 + deep * 0.5], a: [wideAt, 0, 0], b: [0, -deep * 0.55, wideAt * 0.92 + deep * 0.5] });
      const k = man ? 1 : 0.87;
      t.loft([hood(-0.052, 0.112 * k, 0.03), hood(-0.02, 0.124 * k, 0.05), hood(0.012, 0.108 * k, 0.052), hood(0.022, 0.082 * k, 0.03), hood(0.0, 0.07 * k, 0.012)], [[upper, 0.7], [neck, 0.3]], LEFT(COAT_UV(rect)), { cols: 25 });
      t.plate([0, fit.neck[1] - 0.05, fit.at(fit.neck[1] - 0.06).front - 0.03], [0.017, 0.017, 0.01], [0, 0.3, -1], [1, 0, 0], [0, Math.PI * 2], [0.01, 1.5], [[upper, 1]], swatch(rect, 1), 6);
      const ring = fit.ring(y, 0.013);
      t.coat({ name: 'Hem', top: y + 0.004, hem: y - 0.17, waist: [ring.a[0], ring.b[2]], flare: (v) => Math.pow(v, 0.6), skirt: [fit.at(y - 0.13).half + 0.045, ring.b[2] + 0.04], z: ring.at[2], front: 0.1, still: true, uv: ART(rect, 304, 144) });
      girdle(fit, rect, y, { tongue: 0.13 });
      // Two pouches on the belt.
      const hips = t.joint('C_Hips').node;
      for (const x of [0.085, 0.13]) t.plate([x * k, y - 0.03, fit.at(y).front * (x > 0.1 ? 0.62 : 0.95) - 0.024], [0.024, 0.03, 0.017], [0.3, 0, -1], [0, 1, 0], [0, Math.PI * 2], [0.01, 1.6], [[hips, 1]], swatch(rect, 3), 7);
      sleeve(t, 'LowerLeg', 'Foot', [0.0, 0.09], man ? [0.077, 0.073] : [0.068, 0.065], swatch(rect, 5));
      sleeve(t, 'LowerArm', 'Hand', [0.12, 0.9], man ? [0.052, 0.041] : [0.044, 0.034], swatch(rect, 3), swatch(rect, 6));
      sideSword(fit, rect);
      more(fit, rect);
    },
  });

  return {
    /** #277: a knight of rank. Everything crimson on this sheet takes the rank's colour in the game (`RANK_TONES`, dye.ts). */
    ranked: {
      ...out('ranked'), source: M_BASE, shape: guardShape, enemy: keep(0.4, 0.5),
      drop: (m) => worn(m) || /HAIR|FACE|EYE|Face_00/.test(m),
      sheets: drawn(p, 'ranked', {
        folk: true, skin: '#ffe4d0', eyes: ['#2a1c12', '#6b4a2e'], hair: night,
        suit: (joint) => harness({ steel: STEEL, under: '#2f2c3a', trim: 1, waist: joint('C_Hips')[1] })(joint),
        shoes: armour('#4a4d60'), coat: hem2(CRIMSON),
        parts: ['#b3243a', '#e0ae55', '#b1b8c8', '#7a8199', '#e9edf5', '#4a4452', '#3a3642', '#b3243a'],
      }, [[0, 176, hemmed(CRIMSON, { aspect: 2.6, folds: 9, crest: 0.4, edge: 0.07 })], [176, 80, steelArt(STEEL, true)], [256, 192, helmArt(STEEL)]]),
      tailor: (t, rect) => {
        const fit = new Fit(t, MAN, guardShape);
        const plate = ART(rect, 176, 80);
        const y = fit.hips[1] + 0.07;
        helmet(t, ART(rect, 256, 192), swatch(rect, 1), 0.9);
        plume(t, swatch(rect, 0), 0.9);
        collar(fit, swatch(rect, 2), { tall: 0.082, r: 0.076, lean: 0.004, drop: 0.01 });
        // A cloak to the calves, clasped on both shoulders: the breastplate stays free.
        drape(fit, { back: COAT_UV(rect) }, { wide: 0.19, back: fit.hips[1] * 0.34, pad: 0.026, flare: 0.5, fold: 0.026, away: 0.24, rows: 15 });
        t.both((_s, f) => t.plate(f([-0.118, fit.ridge(0.118) + 0.012, fit.upper[2] - 0.075]), [0.024, 0.024, 0.013], f([-0.1, 0.5, -1]), [0, 1, 0], [0, Math.PI * 2], [0.01, 1.5], [[t.joint('C_UpperChest').node, 1]], swatch(rect, 1), 7));
        shoulders(t, plate, swatch(rect, 1), 1.26, 3);
        cops(t, 'LowerArm', 0.06, [0, 0.1, 1], plate);
        cops(t, 'LowerLeg', 0.078, [0, 0, -1], plate);
        sleeve(t, 'LowerArm', 'Hand', [0.16, 0.95], [0.067, 0.048], swatch(rect, 2), swatch(rect, 1));
        sleeve(t, 'LowerLeg', 'Foot', [0.1, 0.24], [0.084, 0.079], swatch(rect, 2), swatch(rect, 1));
        sleeve(t, 'LowerLeg', 'Foot', [0.88, 1.0], [0.05, 0.056], swatch(rect, 3));
        const waist = fit.ring(y, 0.014);
        const hoop = (d: number, k: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y - d, waist.at[2]], a: [waist.a[0] + k, 0, 0], b: [0, 0, waist.b[2] + k] });
        for (let k = 3; k >= 0; k--) t.loft([hoop(0.012 + 0.036 * k, 0.012 + 0.014 * k), hoop(0.056 + 0.036 * k, 0.027 + 0.014 * k), hoop(0.057 + 0.036 * k, 0.018 + 0.014 * k)], [[t.joint('C_Hips').node, 1]], plate, { cols: 29 });
        apron(fit, ART(rect, 0, 176), { top: y - 0.012, hem: fit.hips[1] * 0.5, half: 0.085, pad: 0.064, point: 0.06 });
        girdle(fit, rect, y, { pad: 0.022, color: 0 });
        sideSword(fit, rect);
      },
    },
    rover: rover('rover', M_HAIR, pupilShape, MAN, { skin: '#f0c8a6', eyes: ['#1c2a1c', '#5a7a4a'], hair: chestnut }, worn, 0.068, (fit, rect) => {
      // A pack over the cloak, a rolled blanket on it.
      const { t } = fit;
      const w: Weights = [[t.joint('C_UpperChest').node, 0.65], [t.joint('C_Chest').node, 0.35]];
      const back = fit.at(fit.upper[1] - 0.02).back + 0.032;
      const y = fit.upper[1] - 0.075;
      const box = (h: number, x: number, z: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y + h, back + 0.062], a: [x, 0, 0], b: [0, 0, z] });
      t.loft([box(-0.17, 0.03, 0.02), box(-0.168, 0.118, 0.066), box(-0.12, 0.13, 0.076), box(0.06, 0.124, 0.07), box(0.115, 0.1, 0.055), box(0.128, 0.02, 0.01)], w, ART(rect, 0, 160), { cols: 21 });
      t.spike([[-0.19, y + 0.158, back + 0.055], [-0.185, y + 0.158, back + 0.055], [0.185, y + 0.158, back + 0.055], [0.19, y + 0.158, back + 0.055]], (u) => (u < 0.01 || u > 0.99 ? 0.02 : 0.046), w, swatch(rect, 7), 10);
      for (const x of [-0.09, 0.09]) t.spike([[x - 0.011, y + 0.158, back + 0.055], [x + 0.011, y + 0.158, back + 0.055]], () => 0.05, w, swatch(rect, 6), 10);
      // Its straps come over the shoulders.
      t.both((_s, f) => t.spike([f([-0.088, fit.ridge(0.088) + 0.02, fit.upper[2] + 0.05]), f([-0.092, fit.ridge(0.092) + 0.034, fit.upper[2] - 0.02]), f([-0.096, fit.upper[1] + 0.04, fit.at(fit.upper[1] + 0.03).front - 0.034]), f([-0.11, fit.chest[1] + 0.02, fit.at(fit.chest[1]).front + 0.01])], () => 0.0135, w, swatch(rect, 6), 6));
    }),
    roverf: rover('roverf', F_DRESS, pupilfShape, LADY_DRESS, { skin: '#ffdfc8', eyes: ['#1a2c3c', '#4f8fb0'], hair: flax }, (m, _b, _at, piece) => worn(m) || bunches(m, piece), 0.078, (fit, rect) => {
      const { t } = fit;
      const { c, r } = skull(t, 0.9);
      // A long braid over the shoulder.
      const swing = hanging(t, 0.55);
      const top: V3 = [0.02, c[1] - r[1] * 0.35, c[2] + r[2] * 0.95];
      const down: V3[] = [top, [0.05, c[1] - r[1] * 0.95, c[2] + r[2] * 0.95], [0.088, fit.neck[1] - 0.02, fit.neck[2] + 0.02], [0.092, fit.upper[1] + 0.02, fit.at(fit.upper[1]).front - 0.035], [0.085, fit.chest[1] + 0.02, fit.at(fit.chest[1]).front - 0.04]];
      t.spike(down, (u) => (0.021 + 0.005 * Math.abs(Math.sin(u * 26))) * (1 - 0.35 * u), swing(top), HAIR_UV(rect), 8);
      t.spike([down[4], [down[4][0], down[4][1] - 0.014, down[4][2]]], () => 0.0165, [[t.joint('C_UpperChest').node, 1]], swatch(rect, 0), 7);
      t.spike([[down[4][0], down[4][1] - 0.01, down[4][2]], [down[4][0] - 0.002, down[4][1] - 0.04, down[4][2]], [down[4][0] - 0.004, down[4][1] - 0.075, down[4][2] + 0.004]], (u) => 0.015 * Math.sin(Math.PI * (0.3 + 0.7 * u)) + 0.001, [[t.joint('C_UpperChest').node, 1]], HAIR_UV(rect), 7);
      // A quiver on her back.
      const w: Weights = [[t.joint('C_UpperChest').node, 0.7], [t.joint('C_Chest').node, 0.3]];
      const z = fit.at(fit.upper[1]).back + 0.075;
      const [a, b]: [V3, V3] = [[0.1, fit.chest[1] - 0.08, z + 0.01], [-0.075, fit.neck[1] + 0.02, z - 0.005]];
      const at = (k: number, x = 0, d = 0): V3 => [a[0] + (b[0] - a[0]) * k + x, a[1] + (b[1] - a[1]) * k + x * 0.5, a[2] + (b[2] - a[2]) * k + d];
      t.spike([at(0), at(0.02), at(0.98), at(1)], (u) => (u < 0.01 || u > 0.99 ? 0.03 : 0.041), w, swatch(rect, 3), 9);
      for (const k of [0.1, 0.9]) t.spike([at(k - 0.03), at(k + 0.03)], () => 0.0445, w, swatch(rect, 1), 9);
      for (const [x, d] of [[-0.016, 0.01], [0.012, 0.014], [0, -0.016], [0.018, -0.008]]) {
        t.spike([at(0.95, x, d), at(1.28, x, d)], () => 0.0035, w, swatch(rect, 7), 4);
        t.spike([at(1.12, x, d), at(1.2, x, d), at(1.3, x, d)], (u) => 0.013 * Math.sin(Math.PI * (0.15 + 0.6 * u)), w, swatch(rect, 4), 4);
      }
    }),
    guard: {
      ...out('guard'), source: M_BASE, shape: guardShape, enemy: keep(0.4, 0.5),
      drop: (m) => worn(m) || /HAIR|FACE|EYE|Face_00/.test(m),
      sheets: drawn(p, 'guard', {
        folk: true, skin: '#ffe4d0', eyes: ['#2a1c12', '#6b4a2e'], hair: night,
        suit: (joint) => harness({ steel: STEEL, under: '#5a3040', trim: 0, waist: joint('C_Hips')[1], yoke: joint('C_UpperChest')[1] + 0.056 })(joint),
        shoes: armour('#4a4d60'), coat: beside(hem(CRIMSON, { aspect: 1.15, folds: 26, edge: 0.05 }), hem(CRIMSON, { aspect: 0.8, folds: 5, edge: 0.095, both: false })),
        parts: ['#b3243a', '#e0ae55', '#b1b8c8', '#7a8199', '#e9edf5', '#6a3a2c', '#3a2630', '#b3243a'],
      }, [[0, 176, hemmed(CRIMSON, { aspect: 2.6, folds: 9, crest: 0.42, edge: 0.07 })], [176, 80, steelArt(STEEL, false)], [256, 192, helmArt(STEEL)]]),
      tailor: (t, rect) => {
        const fit = new Fit(t, MAN, guardShape);
        const plate = ART(rect, 176, 80);
        const y = fit.hips[1] + 0.07;
        helmet(t, ART(rect, 256, 192), swatch(rect, 1), 0.9);
        collar(fit, swatch(rect, 2), { tall: 0.075, r: 0.074, lean: -0.004, drop: 0.01 });
        // The cape goes on first: the shoulder steel lies over it.
        drape(fit, { back: LEFT(COAT_UV(rect)), front: RIGHT(COAT_UV(rect)) }, { wide: 0.175, back: fit.hips[1] - 0.04, front: fit.upper[1] + 0.05, gap: 0.001, pad: 0.026, flare: 0.3, fold: 0.012, away: 0.05, rows: 11 });
        t.plate([0, fit.upper[1] + 0.082, fit.at(fit.upper[1] + 0.07).front - 0.022], [0.02, 0.02, 0.011], [0, 0.2, -1], [1, 0, 0], [0, Math.PI * 2], [0.01, 1.5], [[t.joint('C_UpperChest').node, 1]], swatch(rect, 1), 5);
        shoulders(t, plate, swatch(rect, 1), 1.12, 2);
        cops(t, 'LowerArm', 0.056, [0, 0.1, 1], plate);
        cops(t, 'LowerLeg', 0.074, [0, 0, -1], plate);
        sleeve(t, 'LowerArm', 'Hand', [0.2, 0.93], [0.062, 0.047], swatch(rect, 2), swatch(rect, 1));
        sleeve(t, 'LowerLeg', 'Foot', [0.88, 1.0], [0.05, 0.056], swatch(rect, 3));
        // Faulds: three hoops from the belt.
        const waist = fit.ring(y, 0.014);
        const hoop = (d: number, k: number): { at: V3; a: V3; b: V3 } => ({ at: [0, y - d, waist.at[2]], a: [waist.a[0] + k, 0, 0], b: [0, 0, waist.b[2] + k] });
        for (let k = 2; k >= 0; k--) t.loft([hoop(0.012 + 0.036 * k, 0.012 + 0.013 * k), hoop(0.056 + 0.036 * k, 0.026 + 0.013 * k), hoop(0.057 + 0.036 * k, 0.018 + 0.013 * k)], [[t.joint('C_Hips').node, 1]], plate, { cols: 29 });
        apron(fit, ART(rect, 0, 176), { top: y - 0.012, hem: fit.hips[1] * 0.57, half: 0.08, pad: 0.05, point: 0.05 });
        girdle(fit, rect, y, { pad: 0.022 });
        sideSword(fit, rect);
      },
    },
    knight: {
      ...out('knight'), source: F_COAT, shape: knightShape, enemy: keep(0.42, 0.24),
      drop: (m, _b, at) => worn(m) || (/Face_00_SKIN/.test(m) && Math.abs(at[0]) > 0.064 && at[2] > -0.026) || /HAIR_02/.test(m),
      sheets: drawn(p, 'knight', {
        folk: true, skin: '#ffe9dc', eyes: ['#16324a', '#4f8fc0'], hair: platinum,
        suit: (joint) => harness({ steel: STEEL, under: '#6b2338', trim: 1, waist: joint('C_Hips')[1] })(joint),
        shoes: armour('#4a4d60'), coat: hemmed(CRIMSON, { aspect: 1.9, folds: 34, edge: 0.05 }),
        parts: ['#b3243a', '#e0ae55', '#b1b8c8', '#7a8199', '#e9edf5', '#6a3a2c', '#3a2630', '#fbf3e4'],
      }, [[0, 176, hemmed(CRIMSON, { aspect: 2.6, folds: 9, crest: 0.42, edge: 0.07 })], [176, 80, steelArt(STEEL, true)], [256, 192, hemmed('#fbf3e4', { aspect: 1, folds: 26, edge: 0.05, deep: '#c9b9b4' })]]),
      tailor: (t, rect) => {
        const fit = new Fit(t, LADY_COAT, knightShape, 0.046);
        const plate = ART(rect, 176, 80);
        const y = fit.hips[1] + 0.075;
        collar(fit, swatch(rect, 2), { tall: 0.062, r: 0.062, lean: 0.002, drop: 0.014 });
        collar(fit, swatch(rect, 1), { tall: 0.008, r: 0.066, drop: 0.016 });
        drape(fit, { back: COAT_UV(rect) }, { wide: 0.15, back: 0.34, pad: 0.018, flare: 0.66, fold: 0.028, away: 0.33, rows: 15 });
        shoulders(t, plate, swatch(rect, 1), 0.86, 2);
        // The sample's fringe parts on her left and leaves the forehead bare up to the crown: two locks close it.
        const { c, r, w } = skull(t, 0.9);
        const on = (a: number, e: number, k: number): V3 => [-Math.sin(a) * Math.cos(e) * r[0] * k, c[1] + Math.sin(e) * r[1] * k, c[2] - Math.cos(a) * Math.cos(e) * r[2] * k];
        for (const [a, low, k, wide] of [[0.34, 0.2, 1.075, 0.021], [0.62, 0.02, 1.09, 0.019]] as const) strand(t, HAIR_UV(rect), [on(a * 0.5, 1.3, k - 0.03), on(a * 0.8, 0.95, k), on(a, 0.6, k + 0.01), on(a * 1.12, low, k + 0.015)], wide, 0.006, () => w, 0.4, [-Math.sin(a), 0.35, -Math.cos(a)]);
        cops(t, 'LowerArm', 0.046, [0, 0.1, 1], plate);
        cops(t, 'LowerLeg', 0.06, [0, 0, -1], plate);
        sleeve(t, 'LowerArm', 'Hand', [0.25, 0.92], [0.05, 0.038], swatch(rect, 2), swatch(rect, 1));
        const ring = fit.ring(y, 0.012);
        for (const arc of [[0.55, 2.45], [Math.PI * 2 - 2.45, Math.PI * 2 - 0.55]] as Array<[number, number]>) t.coat({ name: 'Skirt', top: y, hem: fit.hips[1] * 0.56, waist: [ring.a[0], ring.b[2]], skirt: [ring.a[0] + 0.11, ring.b[2] + 0.085], z: ring.at[2], front: 0, arc, flare: (v) => Math.pow(v, 0.65), still: true, uv: ART(rect, 256, 192) });
        apron(fit, ART(rect, 0, 176), { top: y - 0.012, hem: fit.hips[1] * 0.58, half: 0.07, pad: 0.024, point: 0.045 });
        girdle(fit, rect, y, { pad: 0.02 });
        sideSword(fit, rect);
      },
    },
    pupil: uniform('pupil', M_HAIR, pupilShape, MAN, { skin: '#f6d3b6', eyes: ['#2c1a10', '#7a5230'], hair: night }, worn, 0.068, (fit, rect) => {
      // A short tail at the nape, as in the painting.
      const { t } = fit;
      const { c, r } = skull(t, 0.95);
      const at: V3 = [0, c[1] - r[1] * 0.42, c[2] + r[2] * 0.98];
      t.plate(at, [0.02, 0.014, 0.02], [0, 0, 1], [1, 0, 0], [0, Math.PI * 2], [0.01, 2.4], [[t.joint('C_Head').node, 1]], swatch(rect, 3), 5);
      for (const [dx, len, wide] of [[0, 0.115, 0.024], [-0.016, 0.09, 0.017], [0.018, 0.1, 0.017]] as const) strand(t, HAIR_UV(rect), [at, [at[0] + dx * 0.7, at[1] + 0.004, at[2] + 0.03], [at[0] + dx * 1.6, at[1] - len * 0.5, at[2] + 0.042], [at[0] + dx * 1.2, at[1] - len, at[2] + 0.026]], wide, 0.014, hanging(t, 0.25));
    }),
    pupilf: uniform('pupilf', F_DRESS, pupilfShape, LADY_DRESS, { skin: '#ffe6d6', eyes: ['#3a2410', '#a06a34'], hair: auburn }, (m, _b, _at, piece) => worn(m) || bunches(m, piece), 0.078, (fit, rect) => {
      const { t } = fit;
      const { c, r, w } = skull(t, 0.9);
      const at: V3 = [0, c[1] + r[1] * 0.72, c[2] + r[2] * 0.82];
      t.plate(at, [0.026, 0.026, 0.022], [0, 0.55, 0.83], [1, 0, 0], [0, Math.PI * 2], [0.6, 2.2], w, swatch(rect, 3), 5);
      const swing = hanging(t, 0.45);
      for (const [dx, len, wide, thick, z] of [[0, 0.34, 0.05, 0.03, 0.075], [-0.035, 0.29, 0.03, 0.022, 0.06], [0.036, 0.31, 0.03, 0.022, 0.066], [-0.012, 0.25, 0.034, 0.02, 0.098]] as const) strand(t, HAIR_UV(rect), [at, [at[0] + dx * 0.6, at[1] + 0.035, at[2] + 0.05], [at[0] + dx * 1.3, at[1] - 0.04, at[2] + z + 0.012], [at[0] + dx * 1.7, at[1] - len * 0.6, at[2] + z], [at[0] + dx * 1.1, at[1] - len, at[2] + z - 0.03 + dx * 0.3]], wide, thick, swing);
    }),
    noble: {
      ...out('noble'), source: M_HAIR, shape: nobleShape, enemy: keep(0.42, 0.42), drop: worn,
      sheets: drawn(p, 'noble', {
        folk: true, skin: '#ffe2ce', eyes: ['#1a2c3c', '#5a86a0'], hair: flax,
        suit: courtly({ coat: '#1e2b54', vest: '#f0e4c8', linen: '#fffaf0', breeches: '#efe5d2', boot: '#3c2c34', bootAt: 0.54, hem: 0.53 }),
        shoes: boots('#160f14', '#33252c', '#3c2c34'), coat: p.coatCloth('#141d3c', '#1e2b54', '#2c3d70', '#e0ae55'),
        parts: ['#1e2b54', '#e0ae55', '#c3c8d4', '#141d3c', '#fffaf0', '#4a3036', '#1d1a2c', '#8a2440'],
      }, [[0, 224, hemmed('#1e2b54', { aspect: 0.7, folds: 14, edge: 0.05, deep: '#121a36' })], [224, 224, hemmed('#8a2440', { aspect: 0.7, folds: 18, edge: 0.05 })]]),
      tailor: (t, rect) => {
        const fit = new Fit(t, MAN, nobleShape);
        const y = fit.hips[1] + 0.085;
        const ring = fit.ring(y, 0.012);
        t.coat({ name: 'Tails', top: y + 0.01, hem: fit.hips[1] * 0.53, waist: [ring.a[0], ring.b[2]], flare: (v) => Math.pow(v, 0.62), skirt: [ring.a[0] + 0.13, ring.b[2] + 0.15], z: ring.at[2], front: 0.42, still: true, uv: COAT_UV(rect) });
        collar(fit, swatch(rect, 0), { tall: 0.076, r: 0.069, lean: 0.015, open: 0.62, drop: 0.016 });
        collar(fit, swatch(rect, 4), { tall: 0.045, r: 0.059 });
        // The cravat's fall and its pin.
        const w: Weights = [[t.joint('C_UpperChest').node, 0.8], [t.joint('C_Neck').node, 0.2]];
        const z = fit.at(fit.upper[1] + 0.05).front;
        t.spike([[0, fit.neck[1] - 0.012, fit.neck[2] - 0.062], [0, fit.upper[1] + 0.075, z - 0.012], [0, fit.upper[1] + 0.02, z - 0.02]], (u) => 0.018 + 0.012 * u, w, swatch(rect, 4), 9);
        t.plate([0, fit.neck[1] - 0.018, fit.neck[2] - 0.08], [0.011, 0.013, 0.009], [0, 0, -1], [1, 0, 0], [0, Math.PI * 2], [0.01, 1.5], w, swatch(rect, 7), 5);
        sleeve(t, 'LowerLeg', 'Foot', [0.05, 0.15], [0.074, 0.071], swatch(rect, 6), swatch(rect, 1));
        girdle(fit, rect, y, { pad: 0.015, half: 0.014, color: 7 });
        // Long hair in a ribbon, down between the shoulders.
        const { c, r } = skull(t, 0.93);
        const at: V3 = [0, c[1] - r[1] * 0.5, c[2] + r[2] * 0.98];
        t.plate(at, [0.021, 0.013, 0.021], [0, 0, 1], [1, 0, 0], [0, Math.PI * 2], [0.01, 2.4], [[t.joint('C_Head').node, 1]], swatch(rect, 7), 5);
        for (const [dx, len, wide] of [[0, 0.21, 0.024], [-0.013, 0.17, 0.017], [0.015, 0.19, 0.017]] as const) strand(t, HAIR_UV(rect), [at, [at[0] + dx * 0.7, at[1] - 0.004, at[2] + 0.024], [at[0] + dx * 1.5, at[1] - len * 0.5, at[2] + 0.052], [at[0] + dx, at[1] - len, at[2] + 0.05]], wide, 0.013, hanging(t, 0.6));
      },
    },
    noblef: {
      ...out('noblef'), source: F_DRESS, shape: { ...nobleLady, parts: { ...nobleLady.parts, 'J_Sec_*Skirt*': { scale: [0.96, 1.2, 0.96] } } }, enemy: keep(0.42, 0.45),
      drop: (m, bone, at, piece) => bunches(m, piece) || (/Tops/.test(m) && at[1] > 0.1 && (/Skirt/.test(bone) || at[1] < 0.95)),
      sheets: drawn(p, 'noblef', {
        folk: true, skin: '#ffeadd', eyes: ['#2a1a34', '#7c5a94'], hair: chestnut,
        tops: p.ramp([[0, '#1c0410'], [0.55, '#38091c'], [0.85, '#5c152c'], [1, '#8a3444']]), shoes: boots('#1c0810', '#3a0c1e', '#5c152c'),
        coat: hemmed('#6a1430', { aspect: 0.42, folds: 44, edge: 0.018, deep: '#430a20' }),
        parts: ['#6a1430', '#e0ae55', '#c3c8d4', '#4a0f28', '#fff4e2', '#e0ae55', '#3a1020', '#fff4e2'],
      }, [[0, 224, hemmed('#f6e9d2', { aspect: 1.1, folds: 26, edge: 0.034, both: false, deep: '#cdb7a4' })], [224, 112, hemmed('#f6e9d2', { aspect: 0.5, folds: 0, edge: 0.04 })], [336, 112, hemmed('#f6e9d2', { aspect: 1, folds: 0, edge: 0.09 })]]),
      tailor: (t, rect) => {
        const fit = new Fit(t, LADY_DRESS, nobleLady, 0.04);
        const y = fit.hips[1] + 0.09;
        const ring = fit.ring(y, 0.018);
        const skirt = (pad: number, front: number, uv: UvRect, low: number): void => {
          const from = t.position.length;
          t.coat({ name: 'Gown', top: y, hem: low, arc: front > 0 ? undefined : [-0.95, 0.95], waist: [ring.a[0] + pad, ring.b[2] + pad], skirt: [ring.a[0] + 0.19 + pad, ring.b[2] + 0.19 + pad], z: ring.at[2], front, still: true, uv, flare: (v) => Math.pow(v, 0.68) });
          // A short train: the heel that lifts behind stays under it.
          for (let i = from; i < t.position.length; i += 3) {
            const v = (y - t.position[i + 1]) / (y - low);
            t.position[i + 2] += 0.27 * Math.pow(Math.max(0, v), 1.25) * smooth(-0.05, 0.25, t.position[i + 2] - ring.at[2]);
          }
        };
        skirt(0, 0, ART(rect, 0, 224), 0.055);
        // Boots under it: no bare calf when the hem swings.
        sleeve(t, 'LowerLeg', 'Foot', [0.2, 0.97], [0.058, 0.043], swatch(rect, 6));
        skirt(0.014, 0.42, COAT_UV(rect), 0.05);
        girdle(fit, rect, y, { pad: 0.034, half: 0.015, color: 1 });
        drape(fit, { back: ART(rect, 224, 112), front: ART(rect, 336, 112) }, { wide: 0.118, back: fit.upper[1] - 0.01, front: fit.upper[1] + 0.02, gap: 0.012, pad: 0.027, rows: 9, neck: 0.062, nape: 0.084 });
        t.plate([0, fit.upper[1] + 0.055, fit.at(fit.upper[1] + 0.05).front - 0.026], [0.014, 0.017, 0.01], [0, 0.2, -1], [1, 0, 0], [0, Math.PI * 2], [0.01, 1.5], [[t.joint('C_UpperChest').node, 1]], swatch(rect, 1), 6);
        const { c, r, w } = skull(t, 0.9);
        // A chignon with a gold comb.
        const at: V3 = [0, c[1] + r[1] * 0.35, c[2] + r[2] * 1.12];
        t.plate(at, [0.05, 0.046, 0.036], [0, 0.2, 1], [1, 0, 0], [0, Math.PI * 2], [0.01, 2.6], w, HAIR_UV(rect), 9);
        const arc = Array.from({ length: 9 }, (_, i): V3 => { const a = (0.12 + (i / 8) * 0.76) * Math.PI; return [Math.cos(a) * 0.05, at[1] + Math.sin(a) * 0.046, at[2] - 0.004]; });
        t.spike(arc, (u) => 0.003 + 0.005 * Math.sin(Math.PI * u), w, swatch(rect, 1), 6);
      },
    },
  };
}
