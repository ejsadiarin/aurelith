import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const played: number[] = [];
vi.mock('../src/audio/music/Sampler', () => ({
  loadInstruments: () => Promise.resolve(),
  playNote: (_ctx: unknown, _to: unknown, _by: string, at: number) => played.push(at),
}));

import { Music } from '../src/audio/music/Music';

/** Every node and parameter the player touches, silent. */
const node = (): unknown =>
  new Proxy({}, { get: (_t, key) => (['gain', 'pan', 'frequency', 'Q', 'delayTime'].includes(String(key)) ? { value: 0, setTargetAtTime: () => undefined } : () => undefined), set: () => true });

describe('the music while nobody looks (#238)', () => {
  beforeEach(() => {
    played.length = 0;
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
  });
  afterEach(() => vi.restoreAllMocks());

  it('waits while the tab is away instead of sounding every missed note at once', async () => {
    const clock = { currentTime: 0 } as { currentTime: number };
    const ctx = Object.assign(clock, { createGain: node, createDelay: node, createBiquadFilter: node, createStereoPanner: node });
    const music = new Music(ctx as unknown as AudioContext, node() as AudioNode, node() as AudioNode);
    const run = async (seconds: number): Promise<void> => {
      for (let t = 0; t < seconds; t += 0.25) {
        clock.currentTime += 0.25;
        music.update('skyfall', true);
        await Promise.resolve();
      }
    };
    await run(12);
    const before = played.length;
    expect(before).toBeGreaterThan(3);

    clock.currentTime += 300;
    const back = clock.currentTime;
    music.update('skyfall', true);
    const atOnce = played.slice(before).filter((at) => at < back + 0.05).length;
    expect(atOnce).toBeLessThanOrEqual(4);

    // And it goes on where it was.
    const then = played.length;
    await run(12);
    expect(played.length).toBeGreaterThan(then);
  });
});
