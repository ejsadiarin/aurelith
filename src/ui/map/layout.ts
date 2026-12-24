/**
 * Who gets written where (#137), pure: marks and names are placed best first,
 * each at the first of its spots that covers nothing placed before it.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Wanted {
  id: string;
  rank: number;
  /** Candidate boxes (screen px), best first. */
  spots: Box[];
}

export const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const within = (box: Box, bounds: Box): boolean => box.x >= bounds.x && box.y >= bounds.y && box.x + box.w <= bounds.x + bounds.w && box.y + box.h <= bounds.y + bounds.h;

/**
 * Place what fits. `taken` is ground already covered (it grows with what is
 * placed); with `bounds`, a box must lie wholly inside it.
 */
export function layout(wanted: readonly Wanted[], taken: Box[], bounds?: Box): Map<string, Box> {
  const out = new Map<string, Box>();
  for (const item of [...wanted].sort((a, b) => b.rank - a.rank)) {
    const spot = item.spots.find((s) => (!bounds || within(s, bounds)) && !taken.some((t) => overlaps(s, t)));
    if (!spot) continue;
    out.set(item.id, spot);
    taken.push(spot);
  }
  return out;
}
