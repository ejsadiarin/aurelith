import { describe, expect, it } from 'vitest';
import { HAIR_COLOURS } from '../src/game/looks';
import { browRamp, hairRamp, toLch } from '../src/visuals/vrm/hair';

/** How light it looks. */
const light = (c: { x: number; y: number; z: number }) => toLch((Math.round(c.x * 255) << 16) | (Math.round(c.y * 255) << 8) | Math.round(c.z * 255))[0];
const every = [...HAIR_COLOURS.map((h) => h.colour), 0x000000, 0xffffff, 0xff0000, 0x00ff00, 0x0000ff, 0xffff00];

describe('hair of any colour (#155)', () => {
  it('runs from ink to gloss, the chosen colour in its middle', () => {
    for (const colour of every) {
      const ramp = hairRamp(colour);
      expect(ramp).toHaveLength(6);
      for (let i = 1; i < 6; i++) expect(light(ramp[i])).toBeGreaterThanOrEqual(light(ramp[i - 1]) - 0.004);
      const c = ramp[3];
      const back = [c.x, c.y, c.z].map((v) => Math.round(v * 255));
      [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255].forEach((v, i) => expect(Math.abs(back[i] - v)).toBeLessThanOrEqual(2));
      for (const q of ramp) for (const v of [q.x, q.y, q.z]) expect(v >= 0 && v <= 1).toBe(true);
    }
  });

  it('keeps brows darker than pale hair', () => {
    for (const { colour } of HAIR_COLOURS) if (toLch(colour)[0] > 0.5) expect(light(browRamp(colour)[3])).toBeLessThan(light(hairRamp(colour)[3]));
  });
});
