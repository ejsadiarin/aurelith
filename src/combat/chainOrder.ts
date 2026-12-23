/**
 * #127: the order in which a skill passes from one body to the next (Silence).
 * It starts at `first` (the locked enemy, −1 for none), then always goes on to
 * the nearest one left; whoever carries a charge comes before those who don't.
 */
export interface ChainBody {
  x: number;
  z: number;
  charged: boolean;
}

export function chainOrder(bodies: readonly ChainBody[], from: { x: number; z: number }, most: number, range: number, first = -1): number[] {
  const out: number[] = [];
  const left = bodies.map((_, i) => i);
  let at = from;
  const take = (k: number): void => {
    const [i] = left.splice(k, 1);
    out.push(i);
    at = bodies[i];
  };
  if (first >= 0 && first < bodies.length && most > 0) take(first);
  while (left.length > 0 && out.length < most) {
    let best = 0;
    let least = Infinity;
    left.forEach((i, k) => {
      const b = bodies[i];
      const d = Math.hypot(b.x - at.x, b.z - at.z) - (b.charged ? range : 0);
      if (d < least) {
        least = d;
        best = k;
      }
    });
    take(best);
  }
  return out;
}
