import { describe, expect, it } from 'vitest';
import { SKIN_IDS } from '../src/game/looks';
import { skinFactor } from '../src/visuals/vrm/skin';

describe('skin tones of a created hero (#155)', () => {
  it('leaves the painted tone alone', () => {
    expect(skinFactor('porcelain', 'female').getHex()).toBe(0xffffff);
    expect(skinFactor('porcelain', 'male').getHex()).toBe(0xffffff);
  });

  it('runs from light to dark, warm throughout', () => {
    for (const gender of ['female', 'male'] as const) {
      const tones = SKIN_IDS.map((id) => skinFactor(id, gender).clone());
      for (let i = 1; i < tones.length; i++) {
        expect(tones[i].r + tones[i].g + tones[i].b).toBeLessThan(tones[i - 1].r + tones[i - 1].g + tones[i - 1].b);
        expect(tones[i].r).toBeGreaterThanOrEqual(tones[i].g);
        expect(tones[i].g).toBeGreaterThan(tones[i].b * 0.95);
      }
    }
  });
});
