import { describe, expect, it } from 'vitest';
import { CLASH, ClashState, clashRates } from '../src/combat/beamClash';
import { ART_ELEMENTS, ECLIPSE_POWER, powerOf } from '../src/combat/elements/table';
import { ClashField, elementEdge, pairReaction, resolveClash, shotStrength, type LaunchSpec } from '../src/combat/elements/clash';
import { bastionArc, COVER, CoverField } from '../src/combat/elements/CoverField';
import type { ClashOutcome, ElementId } from '../src/combat/elements/types';

const flat = (): number => 0;
const spec = (over: Partial<LaunchSpec> = {}): LaunchSpec => ({ art: 'test', kind: 'orb', element: 'aether', team: 'dawn', owner: 0, power: 4, radius: 0.5, ...over });

function field() {
  const cover = new CoverField();
  const log: Array<{ outcome: ClashOutcome; reaction: string | null }> = [];
  const clash = new ClashField(cover, {
    onClash: (v) => log.push({ outcome: v.outcome, reaction: v.reaction }),
    onWall: (outcome) => log.push({ outcome, reaction: null }),
  });
  /** One 60 Hz frame. */
  const frame = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      clash.advance(1 / 60);
      clash.resolve();
    }
  };
  const wall = (z = 0): void => {
    cover.raise('stone', bastionArc(0, z, 0, 1), 0, 'dawn', flat);
    for (let i = 0; i < 60; i++) cover.update(1 / 60);
  };
  return { cover, clash, log, frame, wall };
}

describe('resolveClash', () => {
  it('equals burst; the stronger flies on, weakened', () => {
    expect(resolveClash({ power: 4, element: 'aether' }, { power: 4, element: 'void' })).toMatchObject({ outcome: 'burst', a: 0, b: 0 });
    const v = resolveClash({ power: 8, element: 'void' }, { power: 2, element: 'gale' });
    expect(v.outcome).toBe('overpower');
    expect(v.a).toBeCloseTo(0.75);
    expect(v.b).toBe(0);
  });

  it('is symmetric for every pair of elements', () => {
    const all: ElementId[] = ['solar', 'tide', 'frost', 'storm', 'gale', 'void', 'stone', 'aether'];
    for (const a of all) {
      for (const b of all) {
        const ab = { ...resolveClash({ power: 5, element: a }, { power: 3, element: b }) };
        const ba = { ...resolveClash({ power: 3, element: b }, { power: 5, element: a }) };
        expect(ab.outcome).toBe(ba.outcome);
        expect(ab.a).toBeCloseTo(ba.b);
        expect(pairReaction(a, b)).toBe(pairReaction(b, a));
      }
    }
  });

  it('water has the better of fire: they react, and equal power is not equal', () => {
    expect(elementEdge('tide', 'solar')).toBeGreaterThan(1);
    const v = resolveClash({ power: 4, element: 'tide' }, { power: 4, element: 'solar' });
    expect(v).toMatchObject({ outcome: 'react', reaction: 'steam', b: 0 });
    expect(v.a).toBeGreaterThan(0);
  });
});

describe('ClashField', () => {
  it('two hostile shots meet in the air even when each frame carries them past each other', () => {
    const { clash, log, frame } = field();
    const a = clash.launch(spec({ radius: 0.2 }), 0, 1, 0, 0, 1, 40, 0.4);
    const b = clash.launch(spec({ team: 'hollow', owner: 7, radius: 0.2 }), 0, 1, 40, 0, 1, 0, 0.4);
    frame(30);
    expect(log).toEqual([{ outcome: 'burst', reaction: null }]);
    expect(a.dead && b.dead).toBe(true);
    expect(a.stopped).toBe('clash');
    expect(a.z).toBeLessThan(26);
  });

  it('the same team never clashes, and shots that miss do not either', () => {
    const { clash, log, frame } = field();
    clash.launch(spec(), 0, 1, 0, 0, 1, 20, 0.5);
    clash.launch(spec(), 0, 1, 20, 0, 1, 0, 0.5);
    clash.launch(spec({ team: 'hollow' }), 9, 1, 20, 9, 1, 0, 0.5);
    frame(40);
    expect(log).toEqual([]);
    expect(clash.shots).toHaveLength(0);
  });

  it('a wall stops a bolt; enough of them break the block', () => {
    const { clash, cover, log, wall } = field();
    wall(5);
    const before = cover.covers[0].standing;
    const blow = (): number => clash.at(clash.launch(spec({ power: 1 }), 0, 1, 0, 0, 1, 12, 0.3), Infinity);
    expect(blow()).toBe(0);
    expect(log[0].outcome).toBe('blocked');
    for (let i = 0; i < COVER.stone.hp - 1; i++) blow();
    expect(cover.covers[0].standing).toBe(before - 1);
    // Through the gap now.
    expect(blow()).toBe(1);
  });

  it('a strong shot breaches the wall and carries on, weaker', () => {
    const { clash, log, wall } = field();
    wall(5);
    const shot = clash.launch(spec({ power: 14, element: 'void', radius: 2 }), 0, 1, 0, 0, 1, 30, 0.6);
    const left = clash.at(shot, 30);
    expect(log[0].outcome).toBe('breach');
    expect(left).toBeGreaterThan(0.5);
    expect(left).toBeLessThan(1);
  });

  it('damage scheduled before the wall still lands, after it does not', () => {
    const { clash, wall } = field();
    wall(10);
    const shot = clash.launch(spec({ power: 2 }), 0, 1, 0, 0, 1, 30, 0.6);
    expect(clash.at(shot, 5)).toBe(1);
    expect(clash.at(shot, 20)).toBe(0);
    expect(shot.stopped).toBe('wall');
    expect(shot.travelled).toBeLessThan(10.5);
  });

  it('a beam eats weak shots, stops at a wall and says how far it got', () => {
    const { clash, wall } = field();
    const arrow = clash.follow(spec({ team: 'hollow', power: 1 }), 0, 1, 4);
    const open = { ...clash.beam(spec({ power: 5, radius: 1 }), 0, 1, 0, 0, 1, 20) };
    expect(arrow.dead).toBe(true);
    expect(open.t).toBe(1);
    expect(open.strength).toBeCloseTo(0.8);
    wall(10);
    const shut = clash.beam(spec({ power: 5, radius: 1 }), 0, 1, 0, 0, 1, 20);
    expect(shut.t).toBeGreaterThan(0.4);
    expect(shut.t).toBeLessThan(0.55);
    expect(shut.strength).toBe(0);
  });

  it('a standing hostile beam is broken by a stronger one, holds against a weaker one', () => {
    const { clash } = field();
    const broken: number[] = [];
    clash.onBeamBroken = (owner) => broken.push(owner);
    const stand = (): void => clash.setStanding(3, 'hollow', 'void', 9, 0, 1.4, 20, 0, 1.4, -10, 1.4);
    stand();
    expect(clash.beam(spec({ power: 5 }), 0, 1.4, 0, 0, 1.4, 20).strength).toBe(0);
    expect(broken).toEqual([]);
    clash.clear();
    stand();
    clash.beam(spec({ power: 14 }), 0, 1.4, 0, 0, 1.4, 20);
    expect(broken).toEqual([3]);
  });
});

describe('beam tug-of-war rates', () => {
  const cannon = (charge: number) => ({ element: ART_ELEMENTS.cannon.element, power: powerOf(ART_ELEMENTS.cannon, charge) });
  const eclipse = { element: 'void' as const, power: ECLIPSE_POWER };
  it('a full Solar Cannon against the eclipse keeps the old numbers', () => {
    const r = clashRates(cannon(1), eclipse);
    expect(r.press).toBeCloseTo(CLASH.pressPush);
    expect(r.push).toBeCloseTo(CLASH.wardenPush);
  });
  it('a weaker beam presses less and gives more ground, and can still win', () => {
    const r = clashRates(cannon(0.32), eclipse);
    expect(r.press).toBeLessThan(CLASH.pressPush);
    expect(r.push).toBeGreaterThan(CLASH.wardenPush);
    const s = new ClashState(14, r);
    // Six presses a second.
    for (let f = 0; f < 60 * 8 && !s.result; f++) {
      if (f % 10 === 0) s.press();
      s.update(1 / 60);
    }
    expect(s.result).toBe('hero');
  });
});

describe('CoverField', () => {
  it('Bastion is one unbroken arc that bows back to the caster', () => {
    const arc = bastionArc(0, 10, 0, 1);
    expect(arc).toHaveLength(COVER.stone.segments);
    expect(arc[(COVER.stone.segments - 1) / 2].z).toBeCloseTo(10);
    expect(arc[0].z).toBeLessThan(9.2);
    for (let i = 1; i < arc.length; i++) {
      const gap = Math.hypot(arc[i].x - arc[i - 1].x, arc[i].z - arc[i - 1].z);
      expect(gap).toBeLessThan(arc[i].halfWidth + arc[i - 1].halfWidth);
    }
  });

  it('blocks walkers’ and archers’ lines, not what flies over it, and rises from the ground', () => {
    const { cover } = field();
    cover.raise('stone', bastionArc(0, 5, 0, 1), 0, 'dawn', flat);
    expect(cover.blocks(0, 1.2, 0, 0, 1.2, 10)).toBe(false);
    for (let i = 0; i < 30; i++) cover.update(1 / 60);
    expect(cover.blocks(0, 1.2, 0, 0, 1.2, 10)).toBe(true);
    expect(cover.blocks(0, 6, 0, 0, 6, 10)).toBe(false);
    expect(cover.blocks(9, 1.2, 0, 9, 1.2, 10)).toBe(false);
  });

  it('keeps a limited number of walls, drops the oldest, and sinks back by itself', () => {
    const { cover } = field();
    for (let i = 0; i < COVER.maxStone + 2; i++) cover.raise('stone', bastionArc(i * 30, 0, 0, 1), 0, 'dawn', flat);
    expect(cover.activeCount).toBe(COVER.maxStone);
    expect(Math.min(...cover.covers.filter((c) => c.active).map((c) => c.x))).toBeGreaterThan(50);
    for (let i = 0; i < 60 * 18; i++) cover.update(1 / 60);
    expect(cover.activeCount).toBe(0);
  });

  it('finds the way around the nearer end', () => {
    const { cover } = field();
    cover.raise('stone', bastionArc(0, 5, 0, 1), 0, 'dawn', flat);
    for (let i = 0; i < 60; i++) cover.update(1 / 60);
    const out = { x: 0, z: 0 };
    expect(cover.detour(2, 12, 0, 0, 0.45, 20, 0, out)).toBe(true);
    expect(out.x).toBeGreaterThan(COVER.stone.width / 2);
    expect(cover.detour(-2, 12, 0, 0, 0.45, 20, 0, out)).toBe(true);
    expect(out.x).toBeLessThan(-COVER.stone.width / 2);
    // At most two more corners (swinging wide of the bulge, rounding the end), then the hero is in the open.
    let corners = 0;
    const at = { x: out.x, z: out.z };
    while (corners < 5 && cover.detour(at.x, at.z, 0, 0, 0.45, 20, 0, out)) {
      at.x = out.x;
      at.z = out.z;
      corners++;
    }
    expect(corners).toBeLessThanOrEqual(2);
    expect(cover.detour(20, 0, 30, 0, 0.45, 20, 0, out)).toBe(false);
  });

  it('a walker following the detour gets from behind the wall to the hero', () => {
    const { cover } = field();
    cover.raise('stone', bastionArc(0, 5, 0, 1), 0, 'dawn', flat);
    for (let i = 0; i < 60; i++) cover.update(1 / 60);
    for (const start of [[0.5, 9], [-3, 7], [4, 8], [0, 20]]) {
      let [x, z] = start;
      const way = { x: 0, z: 0 };
      let t = 0;
      while (Math.hypot(x, z) > 1.5 && t < 12) {
        const around = cover.detour(x, z, 0, 0, 0.45, 8, 0, way);
        const tx = around ? way.x : 0;
        const tz = around ? way.z : 0;
        const d = Math.hypot(tx - x, tz - z) || 1;
        const nx = x + ((tx - x) / d) * 3 * (1 / 60);
        const nz = z + ((tz - z) / d) * 3 * (1 / 60);
        // Walls are solid.
        if (!cover.sweep(x, 0.8, z, nx, 0.8, nz, 0.4)) [x, z] = [nx, nz];
        else cover.pushOut(Object.assign(way, { x, z }), 0.45) && ([x, z] = [way.x, way.z]);
        t += 1 / 60;
      }
      expect(Math.hypot(x, z), `from ${start}`).toBeLessThan(1.6);
    }
  });
});
