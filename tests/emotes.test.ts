import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, sanitizeBindings } from '../src/core/bindings';
import { FEELINGS, GESTURES, sliceAt } from '../src/game/emotes';

describe('emote wheel (#207)', () => {
  it('finds the slice under the pointer', () => {
    expect(sliceAt(0, -10, 200)).toBeNull();
    expect(sliceAt(0, -180, 200)).toEqual({ ring: 'gesture', index: 0 });
    expect(sliceAt(0, -80, 200)).toEqual({ ring: 'feeling', index: 0 });
    // Just left of the top is still the first one; clockwise from there.
    expect(sliceAt(-20, -180, 200)).toEqual({ ring: 'gesture', index: 0 });
    expect(sliceAt(0, 180, 200)).toEqual({ ring: 'gesture', index: 5 });
    expect(sliceAt(0, 80, 200)).toEqual({ ring: 'feeling', index: 3 });
    expect(sliceAt(-900, 0, 200)?.ring).toBe('gesture');
  });

  it('reaches every slice from its middle', () => {
    for (const [ring, items, r] of [['gesture', GESTURES, 160], ['feeling', FEELINGS, 80]] as const) items.forEach((_, index) => {
      const turn = (index / items.length) * Math.PI * 2;
      expect(sliceAt(Math.sin(turn) * r, -Math.cos(turn) * r, 200)).toEqual({ ring, index });
    });
  });

  it('has a clip for every gesture', () => {
    const file = readFileSync('public/assets/models/hero/anims.glb');
    const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { animations: Array<{ name: string }> };
    const names = new Set(json.animations.map((a) => a.name));
    for (const { clip, loop } of GESTURES) {
      expect(names, clip).toContain(clip);
      expect(clip.endsWith('_Loop')).toBe(Boolean(loop));
    }
  });

  it('never takes a key the player already uses', () => {
    expect(DEFAULT_BINDINGS.emote).toBe('KeyU');
    const { emote: _, ...old } = { ...DEFAULT_BINDINGS, map: 'KeyU' };
    const now = sanitizeBindings(old);
    expect(now.map).toBe('KeyU');
    expect(now.emote).not.toBe('KeyU');
    expect(Object.values(now).filter((code) => code === now.emote)).toHaveLength(1);
  });
});
