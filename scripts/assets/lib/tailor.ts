/**
 * Clothes and armour sewn onto a VRoid body in its bind pose (#126, #124):
 * lofted coats with their own spring bones, collars, plates, horns, masks.
 * Everything lands in the body's own mesh, so it costs no draw call.
 *
 * Space: the (reshaped) bind pose; the character faces −Z, its left is −X.
 */
import type { V3 } from './reshape';

/** A rectangle of the sheet, 0..1. */
export type UvRect = [x: number, y: number, w: number, h: number];
export type Weights = Array<[node: number, weight: number]>;

export interface NewBone {
  name: string;
  parent: number;
  at: V3;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface Coat {
  name: string;
  /** Heights of the waist and the hem, half widths (x) and half depths (z) there. */
  top: number;
  hem: number;
  waist: [number, number];
  skirt: [number, number];
  /** Middle of the body's depth at the waist. */
  z: number;
  /** Half angle left open in front and behind (radians). */
  front: number;
  back?: number;
  /** Torn hem: how far it runs up in places (m). */
  torn?: number;
  chains?: number;
  /** No bones of its own: it follows the legs (enemies, who have no cloth simulation). */
  still?: boolean;
  uv: UvRect;
}

export class Tailor {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  /** Up to four node/weight pairs per vertex. */
  readonly skin: Weights[] = [];
  readonly index: number[] = [];
  readonly bones: NewBone[] = [];
  /** Chains by their first new bone, for the spring simulation. */
  readonly springs: number[] = [];

  constructor(
    private readonly nodeCount: number,
    /** Joint positions by VRoid name without prefix, e.g. `C_Hips`, `L_UpperArm`. */
    readonly joint: (name: string) => { node: number; at: V3 },
  ) {}

  private vertex(p: V3, uv: [number, number], w: Weights): number {
    this.position.push(...p);
    this.normal.push(0, 0, 0);
    this.uv.push(...uv);
    this.skin.push(w);
    return this.skin.length - 1;
  }

  private at(i: number): V3 {
    return [this.position[i * 3], this.position[i * 3 + 1], this.position[i * 3 + 2]];
  }

  private tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
    const n = cross(sub(this.at(b), this.at(a)), sub(this.at(c), this.at(a)));
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) this.normal[v * 3 + k] += n[k];
  }

  /** A grid of points, `rows` × `cols`; `closed` joins the last column to the first. */
  grid(rows: number, cols: number, point: (r: number, c: number) => V3, uv: (r: number, c: number) => [number, number], weights: (r: number, c: number, p: V3) => Weights, inside: (r: number) => V3): void {
    const first = this.skin.length;
    // The outline hull and the light need every surface wound outward.
    let out = 0;
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
      const a = point(r, c);
      const n = cross(sub(point(r + 1, c), a), sub(point(r, c + 1), a));
      const away = sub(a, inside(r));
      out += n[0] * away[0] + n[1] * away[1] + n[2] * away[2];
    }
    const flip = out < 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const p = point(r, c);
      this.vertex(p, uv(r, c), weights(r, c, p));
    }
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
      const a = first + r * cols + c;
      const [b, d, e] = [a + 1, a + cols, a + cols + 1];
      if (flip) {
        this.tri(a, b, d);
        this.tri(b, e, d);
      } else {
        this.tri(a, d, b);
        this.tri(b, d, e);
      }
    }
    // Weld the normals of a grid that closes on itself.
    for (let r = 0; r < rows; r++) {
      const a = first + r * cols;
      const b = a + cols - 1;
      if (Math.hypot(...sub(this.at(a), this.at(b))) > 1e-5) continue;
      for (let k = 0; k < 3; k++) {
        const n = this.normal[a * 3 + k] + this.normal[b * 3 + k];
        this.normal[a * 3 + k] = this.normal[b * 3 + k] = n;
      }
    }
  }

  bone(name: string, parent: number, at: V3): number {
    this.bones.push({ name, parent, at });
    return this.nodeCount + this.bones.length - 1;
  }

  /** A coat's skirts from the waist down, on spring chains. */
  coat(o: Coat): void {
    const hips = this.joint('C_Hips').node;
    const chains = o.chains ?? 10;
    const back = o.back ?? 0;
    // θ 0 is the front (−Z); it runs over the left side to the back and round.
    const from = o.front;
    const to = Math.PI * 2 - o.front;
    const ring = (theta: number, t: number, pad = 0): V3 => {
      const flare = Math.pow(t, 0.82);
      const rx = lerp(o.waist[0], o.skirt[0], flare) + pad;
      const rz = lerp(o.waist[1], o.skirt[1], flare) + pad;
      const fold = Math.sin(theta * 9 + 0.6) * 0.016 * t + Math.sin(theta * 5) * 0.012 * t;
      const tear = o.torn ? o.torn * t * Math.max(0, Math.sin(theta * 7.3 + 1) * 0.6 + Math.sin(theta * 17.1) * 0.55) : 0;
      return [-Math.sin(theta) * (rx + fold), lerp(o.top, o.hem, t) + tear, o.z - Math.cos(theta) * (rz + fold)];
    };
    const angle = (u: number): number => {
      const theta = lerp(from, to, u);
      // A vent behind: push the columns off the middle.
      if (!back) return theta;
      const off = theta - Math.PI;
      return Math.PI + Math.sign(off || 1) * Math.max(back * 0.5, Math.abs(off));
    };
    const roots: Array<[number, number, number]> = [];
    const thighs = [this.joint('L_UpperLeg').node, this.joint('R_UpperLeg').node];
    for (let k = 0; k < (o.still ? 0 : chains); k++) {
      const theta = angle(k / (chains - 1));
      const a = this.bone(`J_Sec_${o.name}${k}_0`, hips, ring(theta, 0.08));
      const b = this.bone(`J_Sec_${o.name}${k}_1`, a, ring(theta, 0.4));
      const c = this.bone(`J_Sec_${o.name}${k}_2`, b, ring(theta, 0.72));
      this.bone(`J_Sec_${o.name}${k}_end`, c, ring(theta, 1));
      this.springs.push(a);
      roots.push([a, b, c]);
    }
    const rows = 9;
    const cols = 45;
    const [ux, uy, uw, uh] = o.uv;
    const weights = (r: number, c: number, p: V3): Weights => {
      const t = r / (rows - 1);
      if (o.still) {
        const legs = 0.72 * Math.min(1, t * 1.6);
        const left = Math.min(1, Math.max(0, 0.5 - p[0] / (o.waist[0] * 1.2)));
        return [[hips, 1 - legs], [thighs[0], legs * left], [thighs[1], legs * (1 - left)]];
      }
      const u = (c / (cols - 1)) * (chains - 1);
      const k = Math.min(chains - 2, Math.floor(u));
      const f = u - k;
      // Down the chain: the waist sits on the hips.
      const d = t < 0.12 ? null : Math.min(1.999, Math.max(0, (t - 0.24) / 0.32));
      if (d === null) return [[hips, 1]];
      const s = Math.floor(d);
      const g = d - s;
      const out: Weights = [];
      for (const [chain, w] of [[k, 1 - f], [k + 1, f]] as const) {
        out.push([roots[chain][s], w * (1 - g)]);
        if (s < 2) out.push([roots[chain][s + 1], w * g]);
      }
      return out.filter(([, w]) => w > 1e-3);
    };
    const uv = (r: number, c: number): [number, number] => [ux + (c / (cols - 1)) * uw, uy + (r / (rows - 1)) * uh];
    this.grid(rows, cols, (r, c) => ring(angle(c / (cols - 1)), r / (rows - 1)), uv, weights, (r) => [0, lerp(o.top, o.hem, r / (rows - 1)), o.z]);
  }

  /** A band around a limb or the neck: rings of [offset along, half x/across, half z], given a frame. */
  loft(rings: Array<{ at: V3; a: V3; b: V3; uv?: number }>, weights: Weights | ((p: V3) => Weights), rect: UvRect, options: { from?: number; to?: number; cols?: number } = {}): void {
    const cols = options.cols ?? 17;
    const from = options.from ?? 0;
    const to = options.to ?? Math.PI * 2;
    const skin = typeof weights === 'function' ? weights : (): Weights => weights;
    const point = (r: number, c: number): V3 => {
      const theta = lerp(from, to, c / (cols - 1));
      const ring = rings[r];
      return add(add(ring.at, ring.a, Math.cos(theta)), ring.b, Math.sin(theta));
    };
    this.grid(rings.length, cols, point, (r, c) => [rect[0] + (c / (cols - 1)) * rect[2], rect[1] + (rings[r].uv ?? r / Math.max(1, rings.length - 1)) * rect[3]], (_r, _c, p) => skin(p), (r) => rings[r].at);
  }

  /** A tapering, curving horn or spike along `path`. */
  spike(path: V3[], radius: (t: number) => number, weights: Weights, rect: UvRect, cols = 7): void {
    const rings = path.map((at, i) => {
      const next = path[Math.min(path.length - 1, i + 1)];
      const prev = path[Math.max(0, i - 1)];
      const d = unit(sub(next, prev));
      const side = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(d, side);
      const r = radius(i / (path.length - 1));
      return { at, a: side.map((v) => v * r) as V3, b: up.map((v) => v * r) as V3 };
    });
    this.loft(rings, weights, rect, { cols });
  }

  /** A domed plate: an ellipsoid patch around `c`, `span` radians across and `drop` down from its pole. */
  plate(c: V3, r: V3, pole: V3, side: V3, span: [number, number], drop: [number, number], weights: Weights, rect: UvRect, res = 9): void {
    const n = unit(pole);
    const s = unit(add(side, n, -(side[0] * n[0] + side[1] * n[1] + side[2] * n[2])));
    const f = cross(n, s);
    this.grid(res, res + 4, (i, k) => {
      const phi = lerp(drop[0], drop[1], i / (res - 1));
      const theta = lerp(span[0], span[1], k / (res + 3));
      const d: V3 = add(add([n[0] * Math.cos(phi), n[1] * Math.cos(phi), n[2] * Math.cos(phi)], s, Math.sin(phi) * Math.cos(theta)), f, Math.sin(phi) * Math.sin(theta));
      return [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]];
    }, (i, k) => [rect[0] + (k / (res + 3)) * rect[2], rect[1] + (i / (res - 1)) * rect[3]], () => weights, () => c);
  }

  /** Build a piece for the left side (−X), then mirrored for the right. */
  both(build: (side: 'L' | 'R', m: (p: V3) => V3) => void): void {
    build('L', (p) => p);
    build('R', (p) => [-p[0], p[1], p[2]]);
  }

  /** Unit normals. */
  finish(): void {
    for (let v = 0; v < this.skin.length; v++) {
      const n = unit([this.normal[v * 3], this.normal[v * 3 + 1], this.normal[v * 3 + 2]]);
      for (let k = 0; k < 3; k++) this.normal[v * 3 + k] = n[k];
    }
  }
}
