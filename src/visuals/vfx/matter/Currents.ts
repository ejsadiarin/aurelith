import type { Volumes, VolumeParticle } from './Volumes';

/**
 * #105: what flies through steam, mist, smoke or standing fire takes it along.
 * Works on the particles that are already there (`airy`), so a cloud is torn
 * where the wind really passed, frame by frame. Looks only.
 */
interface At {
  x: number;
  y: number;
  z: number;
}

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** Beyond the blade's or the orb's own width, what is dragged along (m). */
const DRAG = { slit: 2.8, bore: 1.5 };

const sizeNow = (p: VolumeParticle): number => {
  const u = p.t / p.life;
  return p.s0 + (p.s1 - p.s0) * (1 - (1 - u) ** 3);
};

/** Goes on from the size it has: `to` times as big at the end of `left` seconds, thinning all the way. */
function release(p: VolumeParticle, scale: number, to: number, left: number): void {
  const now = sizeNow(p) * scale;
  p.life = p.t + left;
  const u = p.t / p.life;
  const out = 1 - (1 - u) ** 3;
  // Solve s0, s1 so the size is `now` here and `now · to` at the end.
  p.s1 = now * to;
  p.s0 = out < 0.98 ? Math.max(0.05, (now - p.s1 * out) / (1 - out)) : now;
  p.fadeOut = Math.max(0.15, 1 - u);
}

/** Wind from `a` to `b` this frame. Returns how many puffs of cloud it tore, and leaves their middle in `torn`. */
export function gale(v: Volumes, id: number, a: At, b: At, radius: number, shape: 'slit' | 'bore', torn: At): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dy, dz);
  const flat = Math.hypot(dx, dz) || 1;
  const ux = dx / flat;
  const uz = dz / flat;
  const reach = radius + DRAG[shape];
  let n = 0;
  torn.x = torn.y = torn.z = 0;
  for (const p of v.live) {
    if (p.airy === 0 || p.mark === id) continue;
    const px = p.x - a.x;
    const pz = p.z - a.z;
    const along = px * ux + pz * uz;
    if (along < -1 || along > flat + 0.2) continue;
    const side = px * uz - pz * ux;
    const high = p.y - (a.y + (dy * Math.max(0, along)) / Math.max(0.01, length));
    // A standing blade cuts all the way up; an orb only its own round.
    const off = shape === 'slit' ? Math.abs(side) : Math.hypot(side, high);
    if (off > reach) continue;
    p.mark = id;
    const near = 1 - off / reach;
    if (p.airy === 2) {
      // Fire leans over and streams downwind.
      p.ax += ux * (0.7 + near);
      p.az += uz * (0.7 + near);
      p.kx += ux * near * 3;
      p.kz += uz * near * 3;
      continue;
    }
    n++;
    torn.x += p.x;
    torn.y += p.y;
    torn.z += p.z;
    const way = side >= 0 ? 1 : -1;
    if (shape === 'slit') {
      const out = way * (3.6 + 6.4 * near);
      p.vx = uz * out + ux * 2;
      p.vz = -ux * out + uz * 2;
      p.vy = 0.8 + near * 1.6;
      p.drag = 1.7;
      // Outward, up and back over: the lips roll.
      p.roll = way * rnd(2.6, 4.2);
      // Some hurry, some lag: it comes apart into shreds instead of moving off whole.
      const wind = rnd(1.5, 7.5);
      p.kx = ux * wind;
      p.kz = uz * wind;
      release(p, off < 1.2 ? 0.4 : 0.58, rnd(1.3, 1.8), rnd(1, 1.9));
    } else {
      // Thrown off the axis and round it, the way the orb turns.
      const cs = side / Math.max(0.2, off);
      const sn = high / Math.max(0.2, off);
      const push = 2.6 + 4.6 * near;
      const turn = 5 * near;
      const out = cs * push - sn * turn;
      p.vx = uz * out + ux * 2.5;
      p.vz = -ux * out + uz * 2.5;
      p.vy = sn * push + cs * turn;
      p.drag = 2.4;
      release(p, 0.42, 1.4, rnd(0.8, 1.3));
    }
    p.rx = ux;
    p.rz = uz;
  }
  if (n > 0) {
    torn.x /= n;
    torn.y /= n;
    torn.z /= n;
  }
  return n;
}

/** Wind let go at a point: the cloud is thrown out and round, then carried off along (dx, dz). */
export function galeBurst(v: Volumes, x: number, y: number, z: number, r: number, dx: number, dz: number): void {
  for (const p of v.live) {
    if (p.airy === 0) continue;
    const px = p.x - x;
    const pz = p.z - z;
    const d = Math.hypot(px, pz);
    if (d > r || Math.abs(p.y - y) > r) continue;
    const ox = d > 0.1 ? px / d : dx;
    const oz = d > 0.1 ? pz / d : dz;
    const near = 1 - d / r;
    if (p.airy === 2) {
      p.ax += ox * (0.6 + near);
      p.az += oz * (0.6 + near);
      p.kx += ox * near * 2.5;
      p.kz += oz * near * 2.5;
      continue;
    }
    const push = 4 + 7 * near;
    p.vx = ox * push - oz * push * 0.8;
    p.vz = oz * push + ox * push * 0.8;
    p.vy = rnd(0.8, 2.4);
    p.drag = 2.1;
    p.roll = rnd(1.6, 2.8);
    p.rx = -oz;
    p.rz = ox;
    const wind = rnd(1.2, 6.5);
    p.kx = dx * wind;
    p.kz = dz * wind;
    release(p, 0.45, rnd(1.3, 1.9), rnd(1, 1.9));
  }
}

/** Void at (x, y, z): cloud and flame are drawn in and close to nothing. */
export function swallow(v: Volumes, x: number, y: number, z: number, r: number, pull: number): void {
  for (const p of v.live) {
    if (p.airy === 0) continue;
    const dx = x - p.x;
    const dy = y - p.y;
    const dz = z - p.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > r || d < 0.05) continue;
    if (p.mark !== -1) {
      p.mark = -1;
      p.gravity = 0;
      p.airy = 1;
      p.kx = p.kz = 0;
      release(p, 0.85, 0.12, rnd(0.35, 0.6));
    }
    p.vx = (dx / d) * pull;
    p.vy = (dy / d) * pull;
    p.vz = (dz / d) * pull;
    p.drag = 0;
  }
}

/** Water puts the fire out from under it: dark smoke near (x, z) turns pale and thins. */
export function quench(v: Volumes, x: number, z: number, r: number): void {
  for (const p of v.live) {
    if (p.airy !== 1 || p.mark === -2 || Math.hypot(p.x - x, p.z - z) > r || p.r > 0.2) continue;
    p.mark = -2;
    p.r = 0.36;
    p.g = 0.44;
    p.b = 0.5;
    release(p, 0.8, 1.25, rnd(0.6, 1.1));
  }
}
