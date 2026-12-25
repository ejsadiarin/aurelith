/**
 * #127: the order in which a skill passes from one body to the next (Silence).
 * It starts at `first` (the locked enemy, −1 for none), then always goes on to
 * the nearest one left who carries a charge and stands within `leap`: without a
 * charge on them it ends at the first.
 */
export interface ChainBody {
  x: number;
  z: number;
  charged: boolean;
}

export function chainOrder(bodies: readonly ChainBody[], from: { x: number; z: number }, most: number, leap: number, first = -1): number[] {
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
    let best = -1;
    let least = Infinity;
    left.forEach((i, k) => {
      const b = bodies[i];
      const d = Math.hypot(b.x - at.x, b.z - at.z);
      // The first may be anyone, a charged one before the rest; after that only the charge leads on.
      if (out.length > 0 && (!b.charged || d > leap)) return;
      const rank = d - (b.charged ? 1000 : 0);
      if (rank < least) {
        least = rank;
        best = k;
      }
    });
    if (best < 0) break;
    take(best);
  }
  return out;
}
