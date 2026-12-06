import { describe, expect, it } from 'vitest';
import { COMBOS, COMBO_TUNING, ComboTracker } from '../src/combat/Combo';
import { cycleLockTarget, pickLockTarget } from '../src/combat/Targeting';

const step = (tracker: ComboTracker, seconds: number, ready = true, dt = 1 / 60): number => {
  let fired = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    tracker.update(dt);
    if (tracker.wantsFire(ready)) {
      tracker.fire();
      fired++;
    }
  }
  return fired;
};

describe('ComboTracker (#15)', () => {
  it('chains every class through its four steps', () => {
    for (const chain of Object.values(COMBOS)) {
      const tracker = new ComboTracker(chain);
      const kinds: string[] = [];
      for (let i = 0; i < 4; i++) {
        tracker.press(false);
        tracker.update(1 / 60);
        expect(tracker.wantsFire(true)).toBe(true);
        const fire = tracker.fire();
        kinds.push(fire.step.kind);
        expect(fire.index).toBe(i);
        expect(fire.finisher).toBe(i === 3);
        step(tracker, 0.3, false);
      }
      expect(kinds).toEqual(chain.map((s) => s.kind));
      // After the finisher the chain starts over.
      tracker.press(false);
      tracker.update(1 / 60);
      expect(tracker.fire().index).toBe(0);
    }
  });

  it('buffers a press made during cooldown for 0.25 s', () => {
    const tracker = new ComboTracker(COMBOS.warrior);
    tracker.press(false);
    tracker.update(1 / 60);
    tracker.fire();
    // Pressed while not ready: fires when ready within the buffer…
    tracker.press(false);
    step(tracker, 0.15, false);
    expect(step(tracker, 0.05, true)).toBe(1);
    expect(tracker.index).toBe(1);
    // …but a press older than the buffer is dropped.
    tracker.press(false);
    step(tracker, COMBO_TUNING.buffer + 0.05, false);
    expect(step(tracker, 0.1, true)).toBe(0);
  });

  it('closes the chain after the combo window', () => {
    const tracker = new ComboTracker(COMBOS.mage);
    tracker.press(false);
    tracker.update(1 / 60);
    tracker.fire();
    tracker.press(false);
    tracker.update(1 / 60);
    tracker.fire();
    step(tracker, COMBO_TUNING.window + 0.1);
    expect(tracker.nextIndex()).toBe(0);
    tracker.press(false);
    tracker.update(1 / 60);
    expect(tracker.fire().step.kind).toBe('bolt');
    expect(tracker.index).toBe(0);
  });

  it('holds the finisher for the charged variant and fires it on release', () => {
    const tracker = new ComboTracker(COMBOS.ranger);
    for (let i = 0; i < 3; i++) {
      tracker.press(false);
      tracker.update(1 / 60);
      tracker.fire();
    }
    expect(tracker.nextIsFinisher()).toBe(true);
    tracker.press(true);
    // Held past the buffer: still waiting.
    expect(step(tracker, 0.4)).toBe(0);
    tracker.release();
    tracker.update(1 / 60);
    expect(tracker.wantsFire(true)).toBe(true);
    const fire = tracker.fire();
    expect(fire.finisher).toBe(true);
    expect(fire.charged).toBe(true);
    expect(fire.step.kind).toBe('pierce');
  });

  it('a tapped finisher is not charged; a held one fires by itself at holdMax', () => {
    const tap = new ComboTracker(COMBOS.warrior);
    for (let i = 0; i < 3; i++) {
      tap.press(false);
      tap.update(1 / 60);
      tap.fire();
    }
    tap.press(true);
    tap.update(0.05);
    tap.release();
    tap.update(1 / 60);
    expect(tap.fire().charged).toBe(false);

    const held = new ComboTracker(COMBOS.warrior);
    for (let i = 0; i < 3; i++) {
      held.press(false);
      held.update(1 / 60);
      held.fire();
    }
    held.press(true);
    let fired = 0;
    let t = 0;
    while (fired === 0 && t < 2) {
      held.update(1 / 60);
      t += 1 / 60;
      if (held.wantsFire(true)) {
        expect(held.fire().charged).toBe(true);
        fired++;
      }
    }
    expect(t).toBeGreaterThanOrEqual(COMBO_TUNING.holdMax - 0.02);
    expect(t).toBeLessThan(COMBO_TUNING.holdMax + 0.05);
  });
});

describe('lock-on targeting (#15)', () => {
  const hero = { x: 0, z: 0 };
  const view = { x: 0, z: 1 };
  it('prefers what the camera looks at over the nearest behind', () => {
    const id = pickLockTarget(
      [
        { id: 1, x: 0, z: -4 }, // behind, nearest
        { id: 2, x: 1, z: 12 }, // ahead
        { id: 3, x: 9, z: 9 }, // ahead-right, off-axis
      ],
      hero,
      view,
    );
    expect(id).toBe(2);
  });
  it('falls back to the nearest when nothing is in view; ignores out of range', () => {
    expect(pickLockTarget([{ id: 1, x: 0, z: -4 }, { id: 2, x: 0, z: -40 }], hero, view)).toBe(1);
    expect(pickLockTarget([{ id: 2, x: 0, z: 40 }], hero, view)).toBeNull();
  });
  it('cycles by bearing and wraps', () => {
    const cands = [
      { id: 1, x: -5, z: 10 },
      { id: 2, x: 0, z: 10 },
      { id: 3, x: 5, z: 10 },
    ];
    const seen = [2];
    let current: number | null = 2;
    for (let i = 0; i < 3; i++) {
      current = cycleLockTarget(cands, hero, view, current, 1);
      seen.push(current!);
    }
    expect(new Set(seen.slice(0, 3)).size).toBe(3);
    expect(seen[3]).toBe(2);
    expect(cycleLockTarget(cands, hero, view, 2, -1)).not.toBe(cycleLockTarget(cands, hero, view, 2, 1));
  });
});
