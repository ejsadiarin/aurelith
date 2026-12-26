import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';

/** The Frost set as matter (#101): ice that is there (`Crystals`), and the cold round it. */
const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const COLD = 0xb9cfe2;

const breath = (m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, opacity = 0.32): void => {
  m.volumes.spawn({ sheet: 'puff', x, y, z, vx, vy, vz, drag: 2, size: size * 0.5, grow: size * rnd(1.1, 1.6), life, from: 0.25, snap: 1.3, fadeIn: 0.1, fadeOut: 0.7, opacity, smoke: COLD, heat: 0, airy: 1 });
};

/* ---- Ice Spears ------------------------------------------------------------- */

/** One takes shape: cold drawn in to where it hangs. */
export function spearForm(m: Matter, x: number, y: number, z: number): void {
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + rnd(-0.4, 0.4);
    breath(m, x + Math.cos(a) * 0.6, y + rnd(-0.4, 0.4), z + Math.sin(a) * 0.6, -Math.cos(a) * 2, 0, -Math.sin(a) * 2, 0.55, 0.5);
  }
  m.crystals.shards(x, y, z, 2, 1.4, 0.07);
}

/** It leaves: a ring of cold behind it. */
export function spearThrow(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  for (let i = 0; i < 3; i++) breath(m, x, y, z, -dx * rnd(1, 4) + rnd(-1, 1), -dy * 2 + rnd(-0.6, 1), -dz * rnd(1, 4) + rnd(-1, 1), 0.7, 0.55, 0.4);
  m.edges.blade({ x, y, z, yaw: Math.atan2(dx, dz), roll: rnd(-1.4, 1.4), size: 0.4, grow: 1, life: 0.16, color: 0xcfeefc, edge: 0.7 });
}

/** Its wake, once a step. */
export function spearWake(m: Matter, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  m.volumes.spawn({ sheet: 'jet', x: x - dx * 0.5, y: y - dy * 0.5, z: z - dz * 0.5, vx: dx * 5, vy: dy * 5, vz: dz * 5, drag: 3, align: 'along', ax: dx, ay: dy, az: dz, size: 0.9, grow: 1.7, aspect: 0.22, life: 0.32, fadeIn: 0.1, fadeOut: 0.6, opacity: 0.42, smoke: 0xd6ebf6, heat: 0, fps: 60 });
}

/** It goes in: chips fly back out, cold runs from it. */
export function spearStick(m: Matter, x: number, y: number, z: number, dx: number, dz: number, ground: boolean): void {
  m.crystals.shards(x, y, z, ground ? 7 : 5, 4.2, 0.13, -dx * 0.4, -dz * 0.4);
  for (let i = 0; i < 3; i++) breath(m, x, y, z, -dx * 2 + rnd(-1.6, 1.6), rnd(0.2, 1.4), -dz * 2 + rnd(-1.6, 1.6), 0.8, rnd(0.6, 0.9), 0.4);
  if (!ground) return;
  m.ground.stamp('ice', x, z, 1.1, 0.8);
  for (let i = 0; i < 4; i++) {
    const a = rnd(0, TAU);
    m.crystals.spawn({ x: x + Math.cos(a) * 0.3, y: y - 0.05, z: z + Math.sin(a) * 0.3, dx: Math.cos(a) * 0.8, dy: 0.8, dz: Math.sin(a) * 0.8, length: rnd(0.25, 0.55), width: rnd(0.12, 0.2), delay: rnd(0, 0.08), stand: rnd(1.6, 2.4) });
  }
}

/* ---- Frostbreak --------------------------------------------------------------- */

/** One row of it breaks out of the ground, along (dx, dz): tall in the middle, leaning on the way it runs. */
export function frostRow(m: Matter, x: number, z: number, dx: number, dz: number, half: number, u: number, ground: (x: number, z: number) => number, stand: number): void {
  for (let i = -2; i <= 2; i++) {
    const side = (i / 2) * half * 0.85 + rnd(-0.25, 0.25);
    const on = rnd(-0.4, 0.4);
    const px = x - dz * side + dx * on;
    const pz = z + dx * side + dz * on;
    const mid = 1 - Math.abs(i) * 0.28;
    m.crystals.spawn({ x: px, y: ground(px, pz) - 0.12, z: pz, dx: dx * rnd(0.35, 0.7) - dz * i * 0.24, dy: 1, dz: dz * rnd(0.35, 0.7) + dx * i * 0.24, length: (1.15 + u * 0.9) * mid * rnd(0.85, 1.25), width: rnd(0.3, 0.5) * (0.7 + mid * 0.5), delay: Math.abs(i) * 0.025, stand: stand + rnd(0, 0.3) });
  }
  const y = ground(x, z);
  m.crystals.shards(x, y + 0.4, z, 3, 4, 0.12, dx * 0.6, dz * 0.6);
  for (const side of [-1, 1]) breath(m, x - dz * side * half * 0.6, y + 0.35, z + dx * side * half * 0.6, dx * 3 - dz * side * 2, 0.7, dz * 3 + dx * side * 2, 1.5, rnd(0.8, 1.3), 0.42);
  m.ground.stamp('ice', x, z, half + 0.4);
}

/** A row bursts: it is thrown up and out in pieces. */
export function frostBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, dx: number, dz: number, half: number): void {
  m.crystals.shatter(x, z, half + 0.7, -1, 8);
  for (const side of [-1, 0, 1]) {
    const px = x - dz * side * half * 0.6;
    const pz = z + dx * side * half * 0.6;
    m.crystals.shards(px, y + 0.7, pz, 7, 8.5, rnd(0.18, 0.42), dx * 0.4 - dz * side * 0.7, dz * 0.4 + dx * side * 0.7);
    // The ice is what is seen flying: only a little cold rolls off to the sides.
    if (side) breath(m, px, y + 0.35, pz, -dz * side * 4.5, rnd(0.5, 1.2), dx * side * 4.5, 1.3, rnd(0.6, 0.9), 0.26);
  }
  m.light(x, y + 1, z, 0xa9dcff, 4, 6, 0.2);
  kit.distort(x, y + 0.8, z, 0.18);
}

/* ---- Glacier ------------------------------------------------------------------- */

/** A block comes up: broken ice along its foot on both sides, and cold rolling off it. */
export function glacierRise(m: Matter, x: number, z: number, yaw: number, half: number, thick: number, ground: (x: number, z: number) => number, delay: number): void {
  const nx = Math.sin(yaw);
  const nz = Math.cos(yaw);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const along = rnd(-half, half);
      const px = x + nx * side * (thick + 0.05) + nz * along;
      const pz = z + nz * side * (thick + 0.05) - nx * along;
      m.crystals.spawn({ x: px, y: ground(px, pz) - 0.08, z: pz, dx: nx * side * rnd(0.35, 0.8), dy: 1, dz: nz * side * rnd(0.35, 0.8), length: rnd(0.4, 1.15), width: rnd(0.2, 0.4), delay: delay + rnd(0.05, 0.2), stand: rnd(9, 12) });
    }
    breath(m, x + nx * side, ground(x, z) + 0.4, z + nz * side, nx * side * 2.6, 0.5, nz * side * 2.6, 1.8, rnd(1.2, 1.8), 0.4);
  }
  m.ground.stamp('ice', x, z, half + 1.6);
}

/** Fire takes a block: it goes to water and steam where it stood. */
export function glacierMelt(m: Matter, x: number, y: number, z: number, height: number): void {
  m.water.spray(x, y + height * 0.6, z, 70, { speed: 3, spread: 1, size: 0.06, dy: 0.4, radius: 0.8 });
  for (let i = 0; i < 6; i++) breath(m, x + rnd(-0.7, 0.7), y + rnd(0.3, height), z + rnd(-0.7, 0.7), rnd(-1.4, 1.4), rnd(1.5, 3.6), rnd(-1.4, 1.4), 1.7, rnd(1, 1.6), 0.6);
  m.splash(x, y, z, 1.4);
}

/** Stone goes through it: the pieces fly on the way the blow went. */
export function glacierBurst(m: Matter, kit: VfxKit, x: number, y: number, z: number, dx: number, dz: number, blocks: number, reach: number): void {
  const speed = reach * 1.5;
  for (let i = 0; i < 5; i++) {
    const side = rnd(-1.3, 1.3);
    m.crystals.shards(x + dz * side, y + rnd(0.5, 2.7), z - dx * side, 5 + blocks * 2, speed * 0.45, rnd(0.18, 0.5), dx * 1.9, dz * 1.9);
    breath(m, x + dz * side, y + rnd(0.4, 2.5), z - dx * side, dx * speed * 0.8, rnd(0.3, 1.6), dz * speed * 0.8, 1.9, rnd(1, 1.5), 0.5);
  }
  m.light(x, y + 1.2, z, 0xc8ecff, 16, 10, 0.3);
  kit.distort(x, y + 1, z, 0.45);
}

/** Skates: ice dust off the heels of whoever slides. */
export function slideDust(m: Matter, x: number, y: number, z: number, vx: number, vz: number): void {
  const l = Math.hypot(vx, vz) || 1;
  m.crystals.shards(x, y + 0.03, z, 1, 1.5, 0.05, (-vx / l) * 0.7, (-vz / l) * 0.7);
  breath(m, x, y + 0.12, z, -vx * 0.1, 0.4, -vz * 0.1, 0.5, 0.5, 0.3);
}
