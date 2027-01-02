import { clamp, fbm2, lerp, noise2, smoothstep } from './noise';

/**
 * Amberfall (#299): a glen within Whisperwood that is only forest. One comes in from the west road through the foot of a
 * giant tree, looking south into the sun; grass lies in the middle, a wall of rock with a waterfall closes the far end.
 * Pure numbers: the land, the region, its plants and the map read them here. x east, z south.
 */
export const AMBER = {
  x: -545,
  z: 152,
  /** Half the clearing, across and along. */
  rx: 31,
  rz: 46,
  /** Its floor, by the gate and by the water. */
  floor: [8.6, 7.1],
  /** The tree one walks through, and half the width of the way. */
  gate: { x: -546, z: 92, half: 2.9 },
  pool: { x: -541, z: 190, radius: 8.5, level: 6.5 },
  /** How far its banks and woods reach beyond the clearing (m). */
  wood: 30,
} as const;

/** The path from the west road into the grass. */
export const AMBER_PATH: ReadonlyArray<readonly [number, number]> = [[-541.5, 61.5], [-545, 71], [-546.5, 81], [-546, 92], [-545.2, 103], [-544, 114], [-545, 124]];

const near = (x: number, z: number, spare: number): boolean => Math.abs(x - AMBER.x) < AMBER.rx + spare && Math.abs(z - AMBER.z) < AMBER.rz + spare;

/** Metres outside the clearing's rim (negative in it); Infinity far away. The rim wanders. */
export function amberRim(x: number, z: number): number {
  if (!near(x, z, 90)) return Infinity;
  const dx = x - AMBER.x;
  const dz = z - AMBER.z;
  const q = Math.hypot(dx / AMBER.rx, dz / AMBER.rz);
  const d = Math.hypot(dx, dz);
  const line = q < 1e-3 ? AMBER.rx : d / q;
  return d - line + (fbm2(x * 0.055 + 3, z * 0.055 - 8, 2) - 0.5) * 11;
}

/** Is this the glen's own land? */
export const inAmberfall = (x: number, z: number): boolean => near(x, z, AMBER.wood + 8) && amberRim(x, z) < AMBER.wood;

/** x of the way in at `z`. */
function wayAt(z: number): number {
  for (let i = 1; i < AMBER_PATH.length; i++) {
    const [[ax, az], [bx, bz]] = [AMBER_PATH[i - 1], AMBER_PATH[i]];
    if (z <= bz || i === AMBER_PATH.length - 1) return lerp(ax, bx, clamp((z - az) / (bz - az), 0, 1));
  }
  return AMBER.gate.x;
}

/** How much of the far wall stands in this direction: 1 behind the pool, 0 at the gate. */
export const wallShare = (x: number, z: number): number => smoothstep(0.3, 0.78, (z - AMBER.z) / Math.max(1, Math.hypot(x - AMBER.x, z - AMBER.z)));

/** The land as the glen wants it; `h` elsewhere. */
export function amberGround(x: number, z: number, h: number): number {
  const rim = amberRim(x, z);
  if (rim > 75) return h;
  const along = clamp((z - AMBER.z + AMBER.rz) / (2 * AMBER.rz), 0, 1);
  const floor = lerp(AMBER.floor[0], AMBER.floor[1], along) + (fbm2(x * 0.06, z * 0.06 + 20, 2) - 0.5) * 1.5 * smoothstep(3, -8, rim) + (noise2(x * 0.21, z * 0.21) - 0.5) * 0.22;
  let g = floor;
  if (rim > 0) {
    const wall = wallShare(x, z);
    const rough = (fbm2(x * 0.05 + 7, z * 0.05 + 2, 3) - 0.5) * 2;
    const top = lerp(7.5 + rough * 4, 19 + rough * 3, wall);
    const wide = lerp(19, 7, wall);
    // A bank one can look up, a wall one cannot climb.
    g = floor + top * smoothstep(lerp(0, 2, wall), wide, rim) + rough * 0.8 * smoothstep(4, 12, rim);
  }
  // The way in lies level between its banks.
  if (z < AMBER.z - 20) {
    const off = Math.abs(x - wayAt(z));
    const level = lerp(h, floor, smoothstep(64, 84, z));
    g = lerp(level, g, smoothstep(AMBER.gate.half, AMBER.gate.half + 7.5, off));
  }
  return lerp(g, h, smoothstep(AMBER.wood - 6, AMBER.wood + 36, rim));
}

/** How freely grass grows: not under the gate tree, thin on the steep banks. */
export function amberGrass(x: number, z: number): number {
  const rim = amberRim(x, z);
  if (rim > AMBER.wood) return 1;
  const gate = Math.hypot((x - AMBER.gate.x) / 9.5, (z - AMBER.gate.z) / 8);
  return smoothstep(0.75, 1.15, gate) * (1 - 0.55 * smoothstep(1, 9, rim));
}
