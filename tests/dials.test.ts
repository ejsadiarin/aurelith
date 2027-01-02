import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { DIALS, PRESETS, TuningBoard, dialText } from '../src/training/dials';

const values = (): number[] => DIALS.map((d) => d.read());
const game = values();
let board = new TuningBoard();
afterEach(() => {
  board.restore();
  board = new TuningBoard();
});

describe('#306: the dials', () => {
  it('each reads a number inside its range, from a constant that is where it says', () => {
    expect(new Set(DIALS.map((d) => d.id)).size).toBe(DIALS.length);
    for (const d of DIALS) {
      expect(d.read(), d.id).toBeGreaterThanOrEqual(d.min);
      expect(d.read(), d.id).toBeLessThanOrEqual(d.max);
      const [record, key] = d.constant.split('.');
      const source = readFileSync(d.file, 'utf8');
      const body = source.slice(source.indexOf(`export const ${record} = {`));
      expect(body, d.id).toMatch(new RegExp(`^ {2}${key}: ${String(d.read()).replace('.', '\\.')},`, 'm'));
    }
  });

  it('each writes within its range and comes back to exactly what it was', () => {
    for (const d of DIALS) {
      const own = d.read();
      for (const to of [d.min, d.max, d.min - 100, d.max + 100, (d.min + d.max) / 2]) {
        board.turn(d.id, to);
        expect(d.read(), d.id).toBeGreaterThanOrEqual(d.min);
        expect(d.read(), d.id).toBeLessThanOrEqual(d.max + 1e-9);
      }
      board.turn(d.id, d.max);
      expect(d.read(), d.id).not.toBe(own);
      board.reset(d.id);
      expect(d.read(), d.id).toBe(own);
    }
    expect(board.turn('distance', Number.NaN)).toBeNull();
    expect(board.turn('nobody', 1)).toBeNull();
    expect(values()).toEqual(game);
  });

  it('keeps two sets apart and puts the one in use into the game', () => {
    board.turn('hitStop', 2);
    board.flip();
    expect(values()).toEqual(game);
    board.turn('hitStop', 0.5);
    board.flip();
    expect(DIALS.find((d) => d.id === 'hitStop')!.read()).toBe(2);
    board.resetAll();
    expect(values()).toEqual(game);
    board.flip();
    expect(DIALS.find((d) => d.id === 'hitStop')!.read()).toBe(0.5);
  });

  it('leaves nothing behind when one leaves the Grounds', () => {
    for (const preset of PRESETS) board.take(preset);
    board.flip();
    board.turn('dash', 7);
    board.restore();
    expect(values()).toEqual(game);
    board.flip();
    expect(values()).toEqual(game);
  });

  it('every preset turns dials that exist, to values they allow', () => {
    expect(PRESETS).toHaveLength(3);
    for (const { values: turned, name } of PRESETS) {
      board.take({ name, line: '', values: turned });
      for (const [id, value] of Object.entries(turned)) expect(DIALS.find((d) => d.id === id)!.read(), `${name} ${id}`).toBeCloseTo(value, 5);
    }
  });

  it('copies only what was changed: name, file, constant, old and new', () => {
    expect(board.report()).toContain('nothing changed');
    board.turn('distance', 5);
    board.turn('hitStop', 1.5);
    board.turn('fov', 80);
    board.reset('fov');
    expect(board.report()).toBe(
      ['AURELITH tuning, set A, 2 changed:', '- Camera, Distance: src/game/crosshair.ts, CROSSHAIR.distance: 4.2 m → 5.0 m', '- Fight, Hit stop: src/combat/feel.ts, FEEL.hitStop: 1.0× → 1.5×'].join('\n'),
    );
    expect(dialText(DIALS.find((d) => d.id === 'sensitivity')!, 0.0022)).toBe('0.0022 rad/px');
  });
});
