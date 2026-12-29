import { describe, expect, it } from 'vitest';
import { tierGeometry } from '../src/world/Crags';

describe('mesa layers (#241)', () => {
  it('are closed all round: no side of a layer shows the sky through the rock', () => {
    const p = tierGeometry(12, 11, 7, 11, 2203, 2244, 0.09).getAttribute('position');
    const key = (i: number): string => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    const edges = new Map<string, number>();
    for (let t = 0; t < p.count; t += 3)
      for (let k = 0; k < 3; k++) {
        const e = `${key(t + k)}|${key(t + ((k + 1) % 3))}`;
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    // Watertight and turned the same way round: every edge is met once by its neighbour, the other way.
    for (const [e, n] of edges) {
      expect(n).toBe(1);
      expect(edges.get(e.split('|').reverse().join('|'))).toBe(1);
    }
  });
});
