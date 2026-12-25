import { describe, expect, it } from 'vitest';
import { needsWeapon, Stance, STANCE } from '../src/game/stance';
import { DEFAULT_BINDINGS, sanitizeBindings } from '../src/core/bindings';

const run = (s: Stance, seconds: number, engaged = false): void => {
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) s.update(1 / 60, engaged);
};
const rested = (): Stance => {
  const s = new Stance();
  s.reset();
  run(s, 1 / 60);
  return s;
};

describe('stance (#95)', () => {
  it('starts in hand for the menus, and at rest on a new journey', () => {
    expect(new Stance().state).toBe('ready');
    const s = rested();
    expect(s.state).toBe('rest');
    expect(s.weapon).toBe(0);
  });

  it('draws in a quarter second, the hand reaching first', () => {
    const s = rested();
    run(s, STANCE.draw / 2, true);
    expect(s.state).toBe('drawing');
    expect(s.reach).toBeGreaterThan(0.6);
    run(s, STANCE.draw, true);
    expect(s.state).toBe('ready');
    expect(s.weapon).toBe(1);
    expect(s.reach).toBe(0);
  });

  it('stays out 6 s after the fight, then puts away calmly', () => {
    const s = rested();
    run(s, 1, true);
    run(s, STANCE.linger - 0.1);
    expect(s.state).toBe('ready');
    run(s, 0.3);
    expect(s.state).toBe('sheathing');
    run(s, STANCE.sheathe);
    expect(s.state).toBe('rest');
  });

  it('is in the hand before the release of an attack from rest', () => {
    for (const release of [0.05, 0.1, 0.3, 1]) {
      const s = rested();
      s.act(release);
      run(s, Math.max(1 / 60, Math.floor(release * 60) / 60), true);
      expect(s.weapon, `release ${release}`).toBe(1);
      expect(s.state).toBe('ready');
    }
    const instant = rested();
    instant.act(0);
    expect(instant.weapon).toBe(1);
  });

  it('cancels a sheathe for an action or a fight, without a jump', () => {
    const s = rested();
    run(s, 1, true);
    run(s, STANCE.linger + STANCE.sheathe * 0.6);
    expect(s.state).toBe('sheathing');
    const from = s.weapon;
    s.act(0.2);
    expect(s.weapon).toBe(from);
    run(s, 0.1, true);
    expect(s.state).toBe('ready');
  });

  it('draws and puts away by hand', () => {
    const s = rested();
    s.toggle();
    run(s, 20);
    expect(s.state).toBe('ready');
    s.toggle();
    run(s, 1);
    expect(s.state).toBe('rest');
  });

  it('puts away by hand with enemies about, until it is used, struck or asked for', () => {
    const away = (): Stance => {
      const s = rested();
      run(s, 1, true);
      s.toggle();
      run(s, 30, true);
      expect(s.state).toBe('rest');
      return s;
    };
    const used = away();
    used.act(0.2);
    run(used, 5, true);
    expect(used.state).toBe('ready');
    const hit = away();
    hit.struck();
    run(hit, 1, true);
    expect(hit.state).toBe('ready');
    const asked = away();
    asked.toggle();
    run(asked, 1, true);
    expect(asked.state).toBe('ready');
    // The fight over, the next one draws it as ever.
    const next = away();
    run(next, 1);
    expect(next.state).toBe('rest');
    run(next, 1, true);
    expect(next.state).toBe('ready');
  });

  it('can be held by another system until an attack', () => {
    const s = rested();
    s.force('ready');
    run(s, 10);
    expect(s.state).toBe('ready');
    s.force('rest', true);
    run(s, 1, true);
    expect(s.state).toBe('rest');
    s.act(0.2);
    run(s, 0.2, true);
    expect(s.state).toBe('ready');
    expect(s.forced).toBeNull();
  });

  it('evades leave the weapon where it is', () => {
    expect(needsWeapon('roll')).toBe(false);
    expect(needsWeapon('blink')).toBe(false);
    expect(needsWeapon('basic')).toBe(true);
  });

  it('never takes a key a saved binding already uses', () => {
    const saved = { ...DEFAULT_BINDINGS, interact: 'KeyL' } as Record<string, string>;
    delete saved.sheathe;
    const out = sanitizeBindings(saved);
    expect(out.interact).toBe('KeyL');
    expect(out.sheathe).not.toBe('KeyL');
  });
});
