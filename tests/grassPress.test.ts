import { describe, expect, it } from 'vitest';
import { GrassPress } from '../src/world/GrassPress';

describe('grass under skills (#128)', () => {
  it('lies flat where an effect touches the ground, and nowhere else', () => {
    const p = new GrassPress();
    p.press(10, -20, 3, 0.2);
    expect(p.at(10, -20)).toBe(1);
    expect(p.at(12, -20)).toBe(1);
    expect(p.at(16, -20)).toBe(0);
  });

  it('is left alone by what flies high over it', () => {
    const p = new GrassPress();
    p.press(0, 0, 1, 6);
    expect(p.at(0, 0)).toBe(0);
    p.press(0, 0, 1, 1);
    expect(p.at(0, 0)).toBe(1);
  });

  it('stays down for a moment, then rises, and costs nothing once it is up', () => {
    const p = new GrassPress();
    p.press(5, 5, 2, 0);
    for (let i = 0; i < 30; i++) expect(p.update(1 / 60)).toBe(true);
    expect(p.at(5, 5)).toBe(1);
    for (let i = 0; i < 45; i++) p.update(1 / 60);
    expect(p.at(5, 5)).toBeGreaterThan(0.2);
    expect(p.at(5, 5)).toBeLessThan(0.8);
    for (let i = 0; i < 60; i++) p.update(1 / 60);
    expect(p.at(5, 5)).toBe(0);
    expect(p.pressed).toBe(0);
    expect(p.update(1 / 60)).toBe(false);
  });
});
