import { describe, expect, it } from 'vitest';
import { DodgeCharges, isPerfectGuard, PACE, Rhythm, StunGuard } from '../src/combat/pace';

describe('pace (#81)', () => {
  it('an art right after a landed basic is woven; later it is not', () => {
    const r = new Rhythm();
    r.basicLanded(10);
    expect(r.peek(10.3)).toMatchObject({ woven: true, strain: 0, windupFactor: PACE.weaveWindup });
    expect(r.peek(10.4).woven).toBe(false);
  });

  it('arts back to back strain more each time, and a landed basic clears it', () => {
    const r = new Rhythm();
    expect(r.art(0).strain).toBe(0);
    expect(r.art(0.8).strain).toBe(1);
    expect(r.art(1.6).strain).toBe(2);
    expect(r.art(2.4).strain).toBe(2);
    r.basicLanded(3);
    expect(r.art(3.2)).toMatchObject({ woven: true, strain: 0 });
    expect(r.art(3.9).strain).toBe(1);
  });

  it('waiting out the window clears strain', () => {
    const r = new Rhythm();
    r.art(0);
    expect(r.art(PACE.strainWindow + 0.1).strain).toBe(0);
  });

  it('a masher pays far more Focus per art than a weaver', () => {
    const masher = new Rhythm();
    const weaver = new Rhythm();
    let mash = 0;
    let weave = 0;
    for (let i = 0; i < 12; i++) {
      mash += masher.art(i * 0.9).costFactor;
      weaver.basicLanded(i * 0.9 - 0.2);
      weave += weaver.art(i * 0.9).costFactor;
    }
    expect(mash / weave).toBeGreaterThan(2);
  });

  it('dodge charges run out and come back one at a time', () => {
    const d = new DodgeCharges(2);
    expect(d.spend(0)).toBe(true);
    expect(d.spend(0.5)).toBe(true);
    expect(d.spend(1)).toBe(false);
    expect(d.available(4)).toBe(1);
    expect(d.available(7.9)).toBe(1);
    expect(d.available(8)).toBe(2);
  });

  it('repeated stuns shorten to nothing, then recover', () => {
    const s = new StunGuard();
    expect(s.take(2, 0)).toBe(2);
    expect(s.take(2, 1)).toBe(1);
    expect(s.take(2, 2)).toBe(0);
    expect(s.take(2, 1 + PACE.stun.window + 0.1)).toBe(2);
  });

  it('a perfect guard is raised just before the blow, not held', () => {
    expect(isPerfectGuard(5, 5.1)).toBe(true);
    expect(isPerfectGuard(5, 5.3)).toBe(false);
  });
});
