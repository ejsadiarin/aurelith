import { describe, expect, it } from 'vitest';
import { bladeGait, BLADE_MOVES, STANCE, type BladeMove } from '../src/visuals/boss/bladeMoves';
import { AT, performMove, POSE_SIZE, trackAt, type Move } from '../src/visuals/boss/pose';

const at = (move: Move, t: number): Float32Array => performMove(move, t, new Float32Array(POSE_SIZE));
const all = Object.entries(BLADE_MOVES) as Array<[BladeMove, Move]>;

describe('the Faceless Blade (#161)', () => {
  it('no move jumps: the sword hand never leaves its arc', () => {
    for (const [name, move] of all) {
      let last = at(move, 0);
      for (let t = 1 / 240; t <= move.length; t += 1 / 240) {
        const now = at(move, t);
        const step = Math.hypot(...[0, 1, 2].map((i) => now[AT.handR + i] - last[AT.handR + i]));
        expect(step, `${name} at ${t.toFixed(2)}`).toBeLessThan(0.12);
        last = now;
      }
    }
  });

  it('gives time to answer: every blow is gathered for at least 0.4 s', () => {
    for (const name of ['rising', 'falling', 'level', 'back', 'thrust', 'iai', 'butt', 'wheel'] as const) {
      expect(BLADE_MOVES[name].hit, name).toBeGreaterThanOrEqual(0.4);
      expect(BLADE_MOVES[name].hit, name).toBeLessThan(BLADE_MOVES[name].length);
    }
  });

  it('every move of the fight comes back to its stance, and what turns ends where it began', () => {
    for (const [name, move] of all) {
      if (name !== 'farewell') expect(Array.from(at(move, move.length + 1)), name).toEqual(Array.from(STANCE));
      expect(Math.abs(Math.sin(trackAt(move.turn, move.length))), name).toBeLessThan(1e-6);
    }
  });

  it('keeps a foot on the ground whichever way it walks', () => {
    const p = new Float32Array(POSE_SIZE);
    for (const way of [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: -0.7, z: -0.7 }]) for (let i = 0; i < 100; i++) {
      bladeGait(i / 100, 1, 0, 0, p, way);
      expect(Math.min(p[AT.footR + 1], p[AT.footL + 1])).toBeLessThan(0.02);
    }
  });
});
