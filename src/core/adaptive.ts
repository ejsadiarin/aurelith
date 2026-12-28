/**
 * #238: how sharp the picture is while the game keeps itself smooth. Pure: fed with frame times, it says when to
 * change the scale of the resolution, and nothing else of the world may hang on it. It goes down when half the
 * frames of a stretch are too slow (one hitch is not a reason), and up only after a long calm; where the step up
 * turns out too much, it waits twice as long before the next try. A display at 60 Hz never shows frames shorter
 * than 16.7 ms, so "calm" is "no slower than that", not "faster".
 */
export const SHARP = { least: 0.72, down: 0.12, up: 0.07, slow: 1 / 50, calm: 0.0176, window: 90, rest: 3, wait: 12, longest: 240 } as const;

export class Adaptive {
  scale = 1;
  private readonly times: number[] = [];
  private rest = 2.5;
  private wait: number = SHARP.wait;
  private calm = 0;
  private tried = false;

  /** Nothing is judged across a pause. */
  pause(): void {
    this.times.length = 0;
    this.calm = 0;
  }

  /** One frame of `seconds`. True: `scale` changed. */
  frame(seconds: number): boolean {
    const t = Math.min(0.12, Math.max(0.001, seconds));
    this.rest -= t;
    if (this.rest > 0) return false;
    this.times.push(t);
    if (this.times.length < SHARP.window) return false;
    this.times.sort((a, b) => a - b);
    const middle = this.times[this.times.length >> 1];
    const late = this.times[Math.floor(this.times.length * 0.8)];
    const passed = this.times.reduce((a, b) => a + b, 0);
    this.times.length = 0;
    if (middle > SHARP.slow && this.scale > SHARP.least) {
      // The last step up was one too many.
      if (this.tried) this.wait = Math.min(SHARP.longest, this.wait * 2);
      this.tried = false;
      return this.to(this.scale - SHARP.down);
    }
    this.calm = late < SHARP.calm ? this.calm + passed : 0;
    if (this.scale >= 1 || this.calm < this.wait) return false;
    this.tried = true;
    return this.to(this.scale + SHARP.up);
  }

  private to(scale: number): boolean {
    this.scale = Math.min(1, Math.max(SHARP.least, scale));
    this.calm = 0;
    this.rest = SHARP.rest;
    return true;
  }
}
