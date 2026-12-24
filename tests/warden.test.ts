import { describe, expect, it } from 'vitest';
import { insideMark, wardenChoices, WardenMind, type Mark, type WardenHost } from '../src/game/ai/warden';
import { gait, MOVES, STANCE } from '../src/visuals/boss/moves';
import { AT, POSE_SIZE, samplePose, type Move } from '../src/visuals/boss/pose';

const at = (move: Move, t: number): Float32Array => samplePose(move.keys, t, new Float32Array(POSE_SIZE));

describe('the Hollow Warden (#152)', () => {
  it('no move jumps: nothing on it goes faster than its fastest blow', () => {
    for (const [name, move] of Object.entries(MOVES) as Array<[string, Move]>) {
      let last = at(move, 0);
      for (let t = 1 / 120; t <= move.length; t += 1 / 120) {
        const now = at(move, t);
        const step = Math.hypot(...[0, 1, 2].map((i) => now[AT.handR + i] - last[AT.handR + i]));
        expect(step, `${name} at ${t.toFixed(2)}`).toBeLessThan(0.75);
        last = now;
      }
    }
  });

  it('every move of the fight begins and ends in its stance', () => {
    for (const name of ['reap', 'fell', 'erupt', 'cast', 'pour', 'roar', 'leap', 'reel', 'broken'] as const) {
      expect(Array.from(at(MOVES[name], 0))).toEqual(Array.from(STANCE));
      expect(Array.from(at(MOVES[name], MOVES[name].length))).toEqual(Array.from(STANCE));
    }
  });

  it('rises to a sword that points at the sky', () => {
    const p = at(MOVES.rise, MOVES.rise.hit);
    expect(p[AT.blade + 1]).toBeGreaterThan(0.95);
    expect(p[AT.handR + 1]).toBeGreaterThan(9);
    expect(at(MOVES.rise, 0)[AT.hip + 1]).toBeLessThan(-2);
  });

  it('keeps a foot on the ground as it walks', () => {
    const p = new Float32Array(POSE_SIZE);
    for (let i = 0; i < 100; i++) {
      gait(i / 100, 1, 0, 0, p);
      expect(Math.min(p[AT.footR + 1], p[AT.footL + 1])).toBeLessThan(0.12);
    }
  });

  it('marks hold who stands in them and nobody else', () => {
    const lane = { shape: 'lane', x: 0, z: 0, yaw: Math.PI / 2, radius: 10, width: 2 } as const;
    expect(insideMark(lane, 5, 0.8)).toBe(true);
    expect(insideMark(lane, 5, 1.2)).toBe(false);
    expect(insideMark(lane, -1, 0)).toBe(false);
    const fan = { shape: 'fan', x: 0, z: 0, yaw: 0, radius: 8, half: 1 } as const;
    expect(insideMark(fan, 0, 7)).toBe(true);
    expect(insideMark(fan, 0, -3)).toBe(false);
    const ring = { shape: 'ring', x: 0, z: 0, inner: 5, radius: 9 } as const;
    expect(insideMark(ring, 0, 7)).toBe(true);
    expect(insideMark(ring, 0, 3)).toBe(false);
  });

  it('warns at least 0.6 s before anything hurts, and always finds something to do', () => {
    for (const phase of [1, 2, 3]) for (let d = 1; d < 45; d += 2) expect(wardenChoices(d, phase).some(([, w]) => w > 0)).toBe(true);
    let seed = 7;
    const marks: Mark[] = [];
    const moves = new Set<string>();
    const host: WardenHost = { act: (m) => moves.add(m), mark: (m) => marks.push(m), beat: () => {}, pour: () => {}, summon: () => {}, rand: () => (seed = (seed * 16807) % 2147483647) / 2147483647 };
    const mind = new WardenMind();
    const self = { pos: { x: 0, z: 0 }, facing: 0, airHeight: 0 };
    for (let i = 0; i < 60 * 120; i++) {
      const a = i / 400;
      mind.update(self, 1 / 60, { x: Math.sin(a) * 18, z: Math.cos(a) * 18 }, 1 - i / 7200, 1, host);
      expect(Number.isFinite(self.pos.x + self.pos.z + self.airHeight)).toBe(true);
    }
    expect(marks.length).toBeGreaterThan(30);
    expect(Math.min(...marks.map((m) => m.delay))).toBeGreaterThan(0.6);
    expect(moves.size).toBeGreaterThanOrEqual(6);
  });
});
