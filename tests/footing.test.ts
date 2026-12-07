import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/Terrain';
import { FOOTING_INNER, RING_INNER, RING_OUTER, ringAround, spareCraterRadius } from '../src/world/Destruction';

/** Projectiles and beams never dig out the ground under the caster's feet. */
describe('caster footing', () => {
  it('a trench fired from the hero starts in front of it, not under it', () => {
    const plain = new Terrain();
    const spared = new Terrain();
    const hero = { x: -150, z: 200 };
    const points = [hero, { x: hero.x + 34, z: hero.z }];
    const ground = plain.heightAt(hero.x, hero.z);
    expect(plain.carveCut(points, 3.1, 0.95)).toBe(true);
    expect(spared.carveCut(points, 3.1, 0.95, { ...hero, inner: 1.6, outer: 4 })).toBe(true);
    // Without the footing the hero's own spot sinks; with it, it holds.
    expect(ground - plain.heightAt(hero.x, hero.z)).toBeGreaterThan(0.3);
    expect(spared.heightAt(hero.x, hero.z)).toBeCloseTo(ground, 3);
    expect(spared.heightAt(hero.x + 1, hero.z + 0.5)).toBeCloseTo(plain.baseHeightAt(hero.x + 1, hero.z + 0.5), 3);
    // Past the outer radius the trench is the same depth as ever.
    expect(spared.heightAt(hero.x + 12, hero.z)).toBeCloseTo(plain.heightAt(hero.x + 12, hero.z), 4);
  });

  it('replays the footing from the edit log (save + reload)', () => {
    const a = new Terrain();
    const hero = { x: -150, z: 200 };
    a.carveCut([hero, { x: hero.x + 20, z: hero.z }], 3.1, 0.95, { ...hero, inner: 1.6, outer: 4 });
    const saved = JSON.parse(JSON.stringify(a.edits));
    expect(saved[0].spare).toEqual([hero.x, hero.z, 1.6, 4]);
    const b = new Terrain();
    expect(b.applyEdits(saved)).toBe(1);
    for (const dx of [0, 1, 3, 8]) expect(b.heightAt(hero.x + dx, hero.z)).toBeCloseTo(a.heightAt(hero.x + dx, hero.z), 5);
    // A malformed footing is dropped; the trench still replays.
    const c = new Terrain();
    expect(c.applyEdits([{ ...saved[0], spare: [1, 2, 'x', 4] }])).toBe(1);
  });

  it('a crater landing near the hero shrinks clear of its feet, or is skipped', () => {
    const feet = { x: 0, y: 0, z: 0 };
    expect(spareCraterRadius(undefined, 1, 0, 3)).toBe(3);
    expect(spareCraterRadius(feet, 20, 0, 3)).toBe(3);
    const r = spareCraterRadius(feet, 5, 0, 3);
    expect(r).toBeGreaterThan(1.2);
    expect(r).toBeLessThan(3);
    // Its lip stays outside the footing.
    expect(5 - r * 1.3).toBeGreaterThanOrEqual(FOOTING_INNER - 1e-9);
    expect(spareCraterRadius(feet, 1, 0, 3)).toBe(0);
  });

  it('a blast centred on the hero digs a ring around its feet, and replays', () => {
    const feet = { x: -150, y: 0, z: 200 };
    const ring = ringAround(feet, feet.x + 0.2, feet.z)!;
    expect(ring).not.toBeNull();
    expect([ring.inner, ring.outer]).toEqual([RING_INNER, RING_OUTER]);
    // Off-centre (a projectile landing 3 m away) is not a ring.
    expect(ringAround(feet, feet.x + 3, feet.z)).toBeNull();
    const t = new Terrain();
    const ground = t.heightAt(feet.x, feet.z);
    const out = t.heightAt(feet.x + 3, feet.z);
    expect(t.carveCrater(feet.x, feet.z, 3.5, 0.7, ring)).toBe(true);
    expect(t.heightAt(feet.x, feet.z)).toBeCloseTo(ground, 4);
    expect(out - t.heightAt(feet.x + 3, feet.z)).toBeGreaterThan(0.25);
    const saved = JSON.parse(JSON.stringify(t.edits));
    expect(saved[0].spare).toEqual([feet.x, feet.z, RING_INNER, RING_OUTER]);
    const b = new Terrain();
    expect(b.applyEdits(saved)).toBe(1);
    for (const dx of [0, 1, 2, 3]) expect(b.heightAt(feet.x + dx, feet.z)).toBeCloseTo(t.heightAt(feet.x + dx, feet.z), 5);
  });
});
