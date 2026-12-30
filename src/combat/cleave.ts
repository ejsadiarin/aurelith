/**
 * #257: Cleave between fighters. A straight line is drawn on the screen within
 * a short window, hangs in the world where everybody sees it, then flies as one
 * slash with the tilt it was drawn with. Pure: numbers, the line's shape in the
 * world, and whom it meets.
 */
export const CLEAVE = {
  /** Seconds to draw, from the press of the Ultimate key. */
  window: 2,
  /** The line hangs in the world for this long before it flies (s). */
  tell: 0.5,
  /** Metres a second, and how far. */
  speed: 45,
  range: 40,
  /** Length of the slash (m), at the least and at the most. In between it is as long as the line looked on the screen. */
  shortest: 4,
  longest: 40,
  /** Height of a level slash over the ground (m): low enough to be jumped. */
  low: 0.75,
  /** A slanted one crosses the one it is aimed at about here (m). */
  chest: 1.2,
  /** Half the thickness of what it hits (m). */
  thick: 0.15,
  /** Where the line hangs, in front of the hero (m). */
  ahead: 1.8,
  /** Of the spell power. */
  damage: 9,
} as const;

export interface Slash {
  /** Tilt: 0 level, π/2 upright, positive when its right end (seen by the caster) is up. */
  roll: number;
  half: number;
  /** Half metres it gains with every metre it flies: from where it was drawn it keeps the size of the line. */
  grow: number;
}

/** Half its length after `head` metres. */
export const halfAt = (s: Slash, head: number): number => Math.min(CLEAVE.longest / 2, s.half + s.grow * head);

/** How the screen sees the world: its height in pixels, tan of half the field of view, and how far from the eye the line will hang (m). */
export interface Sight {
  height: number;
  tan: number;
  depth: number;
}

/**
 * The slash a straight stroke on the screen stands for (pixels, y down); null
 * when it is too short to mean anything. It is as large in the world as the
 * line was on the screen, and grows on its way so that it stays so (#257).
 */
export function slashOf(a: { x: number; y: number }, b: { x: number; y: number }, sight: Sight, minPixels: number): Slash | null {
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  if (px < minPixels || sight.height <= 0) return null;
  let roll = Math.atan2(a.y - b.y, b.x - a.x);
  // A line has no direction: drawn from the left or from the right, it is the same slash.
  if (roll > Math.PI / 2) roll -= Math.PI;
  else if (roll <= -Math.PI / 2) roll += Math.PI;
  // Half the line's length for every metre from the eye.
  const grow = (px / sight.height) * sight.tan;
  return { roll, grow, half: Math.min(CLEAVE.longest, Math.max(CLEAVE.shortest, grow * 2 * sight.depth)) / 2 };
}

/**
 * Height of its middle over the ground: a tilted one stands on its lower end,
 * but never so high that it passes over the head of whoever it was aimed at;
 * then its lower end runs through the ground.
 */
export function slashHeight(s: Slash): number {
  const sin = Math.abs(Math.sin(s.roll));
  const cos = Math.max(1e-3, Math.cos(s.roll));
  return Math.min(CLEAVE.low + sin * s.half * 0.9, CLEAVE.chest + (0.4 * sin) / cos);
}

/**
 * Does the slash go through somebody it passes? `side` is how far to the right
 * of its middle they stand, `radius` their body, `feet` and `head` their
 * heights against the middle of the slash.
 */
export function slashMeets(s: Slash, side: number, radius: number, feet: number, head: number): boolean {
  const cos = Math.cos(s.roll);
  const sin = Math.sin(s.roll);
  // The part of the line over their body, as a stretch along the line…
  let from = -s.half;
  let to = s.half;
  if (cos > 1e-4) {
    from = Math.max(from, (side - radius - CLEAVE.thick) / cos);
    to = Math.min(to, (side + radius + CLEAVE.thick) / cos);
  } else if (Math.abs(side) > radius + CLEAVE.thick) return false;
  if (from > to) return false;
  // …and its heights there.
  const y0 = Math.min(from * sin, to * sin) - CLEAVE.thick;
  const y1 = Math.max(from * sin, to * sin) + CLEAVE.thick;
  return y1 >= feet && y0 <= head;
}
