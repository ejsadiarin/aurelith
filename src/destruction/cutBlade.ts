/**
 * The shape of a cut (#102): what a slash leaves in the world is the plane of
 * the blade you see, as tall as it is, and only as strong as it is. Pure.
 */
export interface CutBlade {
  /** Tilt of the blade's line about the way it goes, radians: 0 level, π/2 upright, positive high on its right. */
  roll: number;
  /** How far over the ground it reaches (m); nothing above it is cut. */
  top: number;
  /** Strong enough for rock and masonry; otherwise it only cuts timber and leaves (rock is scratched). */
  rock: boolean;
}

/** Steeper than this a cut stands upright: halves part sideways instead of a top sliding off. */
const UPRIGHT = 0.2;

/**
 * The plane of a blade going (dx, dz) through (x, y, z), its normal towards the
 * part that comes loose: up, or for an upright cut the side `loose` points to.
 */
export function bladePlane(blade: CutBlade, dx: number, dz: number, x: number, y: number, z: number, loose: { x: number; z: number }): { nx: number; ny: number; nz: number; d: number } {
  const c = Math.cos(blade.roll);
  const s = Math.sin(blade.roll);
  // Along the blade: its right (−dz, dx) and up. Across way and blade is the normal.
  const lx = -dz * c;
  const ly = s;
  const lz = dx * c;
  let nx = -dz * ly;
  let ny = dz * lx - dx * lz;
  let nz = dx * ly;
  const flip = Math.abs(ny) > UPRIGHT ? ny < 0 : nx * loose.x + nz * loose.z < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  return { nx, ny, nz, d: nx * x + ny * y + nz * z };
}

export const isUpright = (blade: CutBlade): boolean => Math.abs(Math.cos(blade.roll)) <= UPRIGHT;
