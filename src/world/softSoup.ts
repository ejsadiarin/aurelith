/**
 * The arithmetic of soft scenery (see `softShade.ts`), free of three.js and of
 * the world, so a worker can do it too: a severed mountain top is shaded where
 * it is meshed (#260).
 */

/** `aEdge` is stored in 16 bits over this many metres; `w` starts this far under the ground. */
export const SPAN = 80;
export const UNDER = 16;
export const FAR = 65535;

export interface SoftOptions {
  /** Facets meeting at less than this angle (degrees) become one surface. */
  crease?: number;
  /** rgb per vertex, averaged over each smooth surface in place. */
  colors?: Float32Array;
  /** Kit paint (4 bytes per vertex): the first byte is averaged in place. */
  paint?: Uint8Array;
  /** Vertex ranges (start, count) of fresh cuts: never melted, never worn. */
  caps?: Int32Array;
}

export interface SoftShade {
  normals: Float32Array;
  soft: Int8Array;
  edge: Uint16Array;
}

/** Facets of rock and bark; carpentry wants its shallow roof ridges kept. */
export const CREASE = { rock: 64, built: 40 } as const;

export function softShade(P: Float32Array, parts: Int32Array | null, options: SoftOptions = {}): SoftShade {
  const count = P.length / 3;
  const tris = count / 3;
  const limit = Math.cos(((options.crease ?? CREASE.rock) * Math.PI) / 180);
  const normals = new Float32Array(count * 3);
  const soft = new Int8Array(count * 4);
  const edge = new Uint16Array(count * 4).fill(FAR);

  // Face normals, and each corner's angle (the weight that ignores how a quad was split).
  const F = new Float32Array(tris * 3);
  const W = new Float32Array(count);
  for (let t = 0; t < tris; t++) {
    const i = t * 9;
    const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2];
    const vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    F[t * 3] = nx / l;
    F[t * 3 + 1] = ny / l;
    F[t * 3 + 2] = nz / l;
    const a = Math.atan2(l, ux * vx + uy * vy + uz * vz);
    const wx = vx - ux, wy = vy - uy, wz = vz - uz;
    const b = Math.atan2(l, -(ux * wx + uy * wy + uz * wz));
    W[t * 3] = a;
    W[t * 3 + 1] = b;
    W[t * 3 + 2] = Math.max(0, Math.PI - a - b);
  }
  const cut = new Uint8Array(tris);
  const caps = options.caps;
  if (caps) for (let i = 0; i < caps.length; i += 2) cut.fill(1, Math.floor(caps[i] / 3), Math.floor((caps[i] + caps[i + 1]) / 3));

  // Weld corners (1 mm) within a part, and fresh cuts apart from the skin.
  let bits = 4;
  while (1 << bits < count * 2) bits++;
  const mask = (1 << bits) - 1;
  const table = new Int32Array(1 << bits).fill(-1);
  const id = new Int32Array(count);
  const next = new Int32Array(count).fill(-1);
  const group = new Int32Array(count);
  const spans = parts && parts.length > 0 ? parts : Int32Array.from([0, count]);
  for (let s = 0; s < spans.length; s += 2) {
    for (let i = spans[s]; i < spans[s] + spans[s + 1]; i++) {
      const x = Math.round(P[i * 3] * 1000), y = Math.round(P[i * 3 + 1] * 1000), z = Math.round(P[i * 3 + 2] * 1000);
      const g = s * 2 + cut[(i / 3) | 0];
      group[i] = g;
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(g + 1, 2654435761 | 0);
      h = (h ^ (h >>> 15)) & mask;
      let head = table[h];
      while (head >= 0) {
        if (group[head] === g && Math.round(P[head * 3] * 1000) === x && Math.round(P[head * 3 + 1] * 1000) === y && Math.round(P[head * 3 + 2] * 1000) === z) break;
        h = (h + 1) & mask;
        head = table[h];
      }
      if (head < 0) {
        table[h] = i;
        id[i] = i;
      } else {
        id[i] = head;
        next[i] = next[head];
        next[head] = i;
      }
    }
  }

  const { colors, paint } = options;
  const mixed = colors ? new Float32Array(colors.length) : null;
  const shade = paint ? new Uint8Array(count) : null;
  for (let i = 0; i < count; i++) {
    const t = ((i / 3) | 0) * 3;
    const fx = F[t], fy = F[t + 1], fz = F[t + 2];
    let nx = 0, ny = 0, nz = 0, sx = 0, sy = 0, sz = 0, r = 0, g = 0, b = 0, p = 0, w = 0;
    for (let j = id[i]; j >= 0; j = next[j]) {
      const u = ((j / 3) | 0) * 3;
      const k = W[j];
      sx += F[u] * k;
      sy += F[u + 1] * k;
      sz += F[u + 2] * k;
      if (u !== t && F[u] * fx + F[u + 1] * fy + F[u + 2] * fz < limit) continue;
      nx += F[u] * k;
      ny += F[u + 1] * k;
      nz += F[u + 2] * k;
      w += k;
      if (colors) {
        r += colors[j * 3] * k;
        g += colors[j * 3 + 1] * k;
        b += colors[j * 3 + 2] * k;
      }
      if (paint) p += paint[j * 4] * k;
    }
    const l = Math.hypot(nx, ny, nz);
    normals[i * 3] = l > 1e-6 ? nx / l : fx;
    normals[i * 3 + 1] = l > 1e-6 ? ny / l : fy;
    normals[i * 3 + 2] = l > 1e-6 ? nz / l : fz;
    const m = Math.hypot(sx, sy, sz);
    if (m > 1e-6 && cut[(i / 3) | 0] === 0) {
      soft[i * 4] = Math.round((sx / m) * 127);
      soft[i * 4 + 1] = Math.round((sy / m) * 127);
      soft[i * 4 + 2] = Math.round((sz / m) * 127);
    }
    if (mixed && colors) {
      mixed[i * 3] = w > 0 ? r / w : colors[i * 3];
      mixed[i * 3 + 1] = w > 0 ? g / w : colors[i * 3 + 1];
      mixed[i * 3 + 2] = w > 0 ? b / w : colors[i * 3 + 2];
    }
    if (shade && paint) shade[i] = w > 0 ? Math.round(p / w) : paint[i * 4];
  }
  if (mixed && colors) colors.set(mixed);
  if (shade && paint) for (let i = 0; i < count; i++) paint[i * 4] = shade[i];

  // Some parts are wound inside out (drawn two-sided): their corners point the other way.
  const turned = new Int8Array(tris).fill(1);
  for (let s = 0; s < spans.length; s += 2) {
    const from = Math.floor(spans[s] / 3);
    const to = Math.floor((spans[s] + spans[s + 1]) / 3);
    const ox = P[from * 9], oy = P[from * 9 + 1], oz = P[from * 9 + 2];
    let volume = 0;
    for (let t = from; t < to; t++) {
      const i = t * 9;
      const ax = P[i] - ox, ay = P[i + 1] - oy, az = P[i + 2] - oz;
      const bx = P[i + 3] - ox, by = P[i + 4] - oy, bz = P[i + 5] - oz;
      const cx = P[i + 6] - ox, cy = P[i + 7] - oy, cz = P[i + 8] - oz;
      volume += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    if (volume < 0) turned.fill(-1, from, to);
  }

  // Outward corners: how far each vertex stands from the side opposite it.
  for (let t = 0; t < tris; t++) {
    if (cut[t] === 1 || W[t * 3] === 0) continue;
    const fx = F[t * 3], fy = F[t * 3 + 1], fz = F[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const a = t * 3 + ((k + 1) % 3);
      const b = t * 3 + ((k + 2) % 3);
      let hard = false;
      for (let j = id[a]; j >= 0 && !hard; j = next[j]) {
        const u = (j / 3) | 0;
        if (u === t) continue;
        const o = u * 3;
        const far = id[o] === id[b] ? 0 : id[o + 1] === id[b] ? 1 : id[o + 2] === id[b] ? 2 : -1;
        if (far < 0 || F[o] * fx + F[o + 1] * fy + F[o + 2] * fz >= limit) continue;
        // Its third corner lies behind this face: the corner points outward.
        const third = o + 3 - far - (j - o);
        hard = ((P[third * 3] - P[a * 3]) * fx + (P[third * 3 + 1] - P[a * 3 + 1]) * fy + (P[third * 3 + 2] - P[a * 3 + 2]) * fz) * turned[t] < 0;
      }
      if (!hard) continue;
      const c = t * 3 + k;
      const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const height = Math.hypot(vy * ez - vz * ey, vz * ex - vx * ez, vx * ey - vy * ex) / (Math.hypot(ex, ey, ez) || 1);
      for (let v = 0; v < 3; v++) edge[(t * 3 + v) * 4 + k] = v === k ? Math.min(FAR, Math.round((height / SPAN) * FAR)) : 0;
    }
  }
  return { normals, soft, edge };
}
