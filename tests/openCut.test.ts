import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/Terrain';

/** #100: a trench that opens as something travels is the same trench. */
describe('openCut', () => {
  const points = [{ x: -150, z: 200 }, { x: -130, z: 204 }, { x: -116, z: 200 }];
  const spare = { x: -150, z: 200, inner: 1.6, outer: 4 };
  const sample = (t: Terrain): number[] => {
    const out: number[] = [];
    for (let x = -158; x <= -108; x += 1.5) for (let z = 192; z <= 212; z += 1.5) out.push(t.heightAt(x, z));
    return out;
  };
  const same = (a: number[], b: number[]): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));

  it('in many steps ends as the one-piece cut, as one edit', () => {
    const whole = new Terrain();
    const grown = new Terrain();
    whole.carveCut(points, 3.8, 2, spare);
    const cut = grown.openCut(points, 3.8, 2, spare)!;
    for (let d = 2.5; d < cut.length + 2.5; d += 2.5) cut.carve(d);
    same(sample(grown), sample(whole));
    expect(grown.edits).toHaveLength(1);
    expect(grown.edits[0]).not.toHaveProperty('upTo');
  });

  it('leaves the ground ahead alone, and an unfinished one replays as far as it got', () => {
    const t = new Terrain();
    const cut = t.openCut(points, 3.8, 2)!;
    cut.carve(12);
    expect(t.heightAt(-142, 201.6)).toBeLessThan(t.baseHeightAt(-142, 201.6) - 0.5);
    expect(t.heightAt(-122, 202)).toBeCloseTo(t.baseHeightAt(-122, 202), 6);
    const b = new Terrain();
    expect(b.applyEdits(JSON.parse(JSON.stringify(t.edits)))).toBe(1);
    same(sample(b), sample(t));
  });
});
