import { describe, expect, it } from 'vitest';
import { ActionTimeline, actionLength, keyedTime, poseAt, type ActionAnim } from '../src/combat/AnimEvents';
import { ACTION_ANIMS, BASIC_ANIMS } from '../src/combat/abilityAnims';

const spec: ActionAnim = { clip: 'Swing', from: 0.1, layer: 'upper', windup: 0.2, active: 0.1, recovery: 0.3, cancelableAfter: 0.3, events: { trail: 0.25 } };

function run(timeline: ActionTimeline, seconds: number, fps = 60): void {
  for (let i = 0; i < Math.round(seconds * fps); i++) timeline.update(1 / fps);
}

describe('AnimEvents action timeline (#12)', () => {
  it('fires release exactly when the pose crosses the windup, in order with other markers', () => {
    const timeline = new ActionTimeline();
    const log: string[] = [];
    timeline.start('swing', spec, { release: () => log.push(`release@${timeline.time.toFixed(3)}`), trail: () => log.push('trail'), end: () => log.push('end') });
    run(timeline, 0.18);
    expect(log).toEqual([]);
    expect(timeline.phase).toBe('windup');
    run(timeline, 0.04);
    const at = Number(log[0]?.split('@')[1]);
    expect(at).toBeGreaterThanOrEqual(0.2 - 1e-6);
    expect(at).toBeLessThan(0.2 + 1 / 60 + 1e-6);
    run(timeline, 0.1);
    expect(log).toContain('trail');
    run(timeline, 0.5);
    expect(log[log.length - 1]).toBe('end');
    expect(timeline.id).toBeNull();
  });

  it('is framerate independent: the same markers fire at 30 and 144 fps', () => {
    for (const fps of [30, 144]) {
      const timeline = new ActionTimeline();
      let released = -1;
      let frames = 0;
      timeline.start('swing', spec, { release: () => (released = frames / fps) });
      while (timeline.id && frames < 1000) {
        frames++;
        timeline.update(1 / fps);
      }
      expect(released).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(released).toBeLessThan(0.2 + 1 / fps + 1e-9);
    }
  });

  it('flushes a pending release when a new action starts (spent focus always lands)', () => {
    const timeline = new ActionTimeline();
    const log: string[] = [];
    timeline.start('a', spec, { release: () => log.push('a') });
    run(timeline, 0.05);
    timeline.start('b', spec, { release: () => log.push('b') });
    expect(log).toEqual(['a']);
    run(timeline, 0.3);
    expect(log).toEqual(['a', 'b']);
  });

  it('only lets dash/jump cancel after cancelableAfter', () => {
    const timeline = new ActionTimeline();
    timeline.start('swing', spec, {});
    run(timeline, 0.1);
    expect(timeline.tryCancel()).toBe(false);
    run(timeline, 0.25);
    expect(timeline.tryCancel()).toBe(true);
    expect(timeline.id).toBeNull();
  });

  it('abort drops pending markers (death)', () => {
    const timeline = new ActionTimeline();
    let fired = false;
    timeline.start('swing', spec, { release: () => (fired = true) });
    timeline.abort();
    run(timeline, 1);
    expect(fired).toBe(false);
  });

  it('root-locks only through windup and active', () => {
    const timeline = new ActionTimeline();
    timeline.start('purple', { ...spec, rootLock: true });
    expect(timeline.rootLocked).toBe(true);
    run(timeline, 0.35);
    expect(timeline.rootLocked).toBe(false);
  });

  it('poses a lead-in stage before the main clip', () => {
    const staged: ActionAnim = { ...spec, pre: { clip: 'Cross', from: 0.4, duration: 0.2 }, speed: 2 };
    const lead = poseAt(staged, 0.1);
    expect(lead.clip).toBe('Cross');
    expect(lead.time).toBeCloseTo(0.5);
    const main = poseAt(staged, 0.3);
    expect(main.clip).toBe('Swing');
    expect(main.time).toBeCloseTo(0.3);
  });

  it('every ability anim is well formed', () => {
    const all = [...Object.values(ACTION_ANIMS), ...Object.values(BASIC_ANIMS).flat()];
    for (const anim of all) {
      expect(anim.windup).toBeGreaterThan(0);
      expect(anim.cancelableAfter).toBeGreaterThanOrEqual(anim.windup);
      expect(anim.cancelableAfter).toBeLessThanOrEqual(actionLength(anim));
    }
  });

  it('pose keys (#76) are ordered, hit every key and never run backwards', () => {
    for (const [id, anim] of [...Object.entries(ACTION_ANIMS), ...Object.values(BASIC_ANIMS).flat().map((a, i) => [`basic ${i}`, a] as const)]) {
      const keys = anim.keys;
      if (!keys) continue;
      for (let i = 1; i < keys.length; i++) {
        expect(keys[i][0], id).toBeGreaterThan(keys[i - 1][0]);
        expect(keys[i][1], id).toBeGreaterThanOrEqual(keys[i - 1][1]);
      }
      for (const [t, clip] of keys) expect(keyedTime(keys, t)).toBeCloseTo(clip, 6);
      let last = -Infinity;
      for (let t = 0; t <= actionLength(anim); t += 0.005) {
        const at = keyedTime(keys, t);
        expect(at, `${id} at ${t}`).toBeGreaterThanOrEqual(last - 1e-9);
        last = at;
      }
    }
  });

  it('the pose timing of #76 left every gameplay time alone', () => {
    // windup / active / recovery / cancel window / root lock, as gameplay was tuned (#12–#65).
    const row = (a: ActionAnim): string => [a.windup, a.active, a.recovery, +a.cancelableAfter.toFixed(3), a.rootLock ? 'lock' : ''].join(' ').trim();
    expect(Object.fromEntries(Object.entries(ACTION_ANIMS).map(([id, a]) => [id, row(a)]))).toMatchSnapshot();
    expect(Object.fromEntries(Object.entries(BASIC_ANIMS).map(([id, list]) => [id, list.map(row)]))).toMatchSnapshot();
  });

  it('a flip turns the body once and brings it back to the ground', () => {
    const flip: ActionAnim = { ...spec, flip: { from: 0.1, to: 0.5, hop: 0.6 } };
    expect(poseAt(flip, 0.05)).toMatchObject({ turn: 0, hop: 0 });
    expect(poseAt(flip, 0.3).turn).toBeCloseTo(Math.PI, 5);
    expect(poseAt(flip, 0.3).hop).toBeCloseTo(0.6, 5);
    expect(poseAt(flip, 0.6).turn).toBeCloseTo(Math.PI * 2, 5);
    expect(poseAt(flip, 0.6).hop).toBeCloseTo(0, 5);
  });
});
