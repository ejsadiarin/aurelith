/**
 * The royal hall of Caldrath in numbers (#282), all in the castle's space: x to the side, y over the hall's floor, +z out of the gate. The same
 * as in assets-src/blender/world/caldrath_hall.py (its y is -z here): change both.
 */

/** The dais the throne stands on (`UP`): everything that belongs to the throne is this much higher than the throne's own steps. */
export const THRONE_UP = 1.8;

/** The gate: its leaves hang at ±`hinge`, `half` metres from the middle; shut they lie in the plane `z`. */
export const GATE = { z: 23.25, hinge: 10.7, top: 37.5, thick: 0.45, wide: (72 * Math.PI) / 180 } as const;
/** So near it opens for somebody outside and for somebody inside (m from its middle), and so much farther it falls shut. */
const COMES = { outside: 24, inside: 17, more: 3 } as const;
/** Seconds it takes to open, and to fall shut. */
export const SWING = { open: 2.9, shut: 3.8 } as const;

/** Half the nave; half the nave with its aisles; where the rooms beside them end. */
const NAVE = 16.4;
const AISLES = 26;
const ROOMS = 43;

/** Does the gate stand open for somebody there? */
export function gateOpens(x: number, y: number, z: number, open: boolean): boolean {
  if (y < -3 || y > 30) return false;
  const reach = (z > GATE.z ? COMES.outside : COMES.inside) + (open ? COMES.more : 0);
  return Math.hypot(x, z - GATE.z) < reach && (z > GATE.z || Math.abs(x) < AISLES);
}

/** How far a leaf has turned, for how much of its time has passed: heavy to move, and it comes to rest softly. */
export const turned = (k: number): number => GATE.wide * k * k * (3 - 2 * k);

/** Inside the hall, its aisles, its two rooms or the dragon's court. `spare` metres around count too. */
export function inHall(x: number, y: number, z: number, spare = 0): boolean {
  const side = Math.abs(x) - spare;
  if (z > GATE.z + spare || z < -31 - spare || y < -1.5) return false;
  if (side < NAVE) return y < 30;
  if (side < AISLES) return y < 14.5 && z < 21.5 + spare && z > -30.5 - spare;
  return side < ROOMS && y < 10.5 && Math.abs(z - 9.25) < 5.9 + spare;
}

/**
 * The narrow box of a leaf that has turned by `turn`, as it stands on the floor: four corners [x, z]. `side` -1: the left one seen from the throne's
 * place toward -x.
 */
export function leafCorners(side: -1 | 1, turn: number): Array<[number, number]> {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const long = GATE.hinge;
  return ([[0, -1], [long, -1], [long, 1], [0, 1]] as const).map(([u, v]) => {
    // Along the leaf, from its hinge to its edge; across it.
    const [x, z] = [u * c - v * GATE.thick * s, -u * s - v * GATE.thick * c];
    return [side * (GATE.hinge - x), GATE.z + z];
  });
}
