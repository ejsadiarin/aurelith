/**
 * How Darius turns grave (#281): the smile goes and he holds still, a breath is drawn and the air with it, he sits up, the shadow
 * climbs him from the feet, his eyes light, and only then the white flame breaks out and settles. Pure; seconds from the first word.
 */
export const TURN = {
  /** No part of him moves, then less and less stillness. */
  still: [0, 0.45, 1.0],
  inhale: 0.5,
  /** The air runs toward him. */
  draw: [0.5, 1.2, 2.15, 2.35],
  pose: [0.4, 1.75],
  shade: [0.95, 2.05],
  eyes: [1.95, 2.15],
  burst: 2.25,
  /** The flame stands up this fast, then sinks to what it stays. */
  flame: [2.25, 2.5],
  settles: 1.3,
  /** Now he speaks. */
  words: 2.7,
} as const;
/** And back again: seconds for each to be gone. */
export const EASE = { flame: 1.5, shade: 1.2, eyes: 0.35, pose: 1.6 } as const;

export type KingBeat = 'hush' | 'inhale' | 'burst';

const ramp = (t: number, a: number, b: number): number => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export class Turning {
  /** 0 … 1 each: no movement, the drawn breath, the inward wind, sitting up, how far the shadow has climbed, the eyes, the flame. */
  still = 0;
  breath = 0;
  draw = 0;
  pose = 0;
  shade = 0;
  eyes = 0;
  flame = 0;
  /** 1 as it breaks out, then dying away. */
  burst = 0;
  private t = -1;

  /** He may say it now. */
  get ready(): boolean {
    return this.t >= TURN.words;
  }

  /** One step; which beat fell in it. */
  update(dt: number, grave: boolean): KingBeat | null {
    this.burst = Math.max(0, this.burst - dt / TURN.settles);
    if (!grave) {
      this.t = -1;
      this.still = this.draw = 0;
      this.breath = Math.max(0, this.breath - dt / 0.8);
      this.flame = Math.max(0, this.flame - dt / EASE.flame);
      this.shade = Math.max(0, this.shade - dt / EASE.shade);
      this.eyes = Math.max(0, this.eyes - dt / EASE.eyes);
      this.pose = Math.max(0, this.pose - dt / EASE.pose);
      return null;
    }
    // Still half in it from the last word, he need not begin anew.
    if (this.t < 0) this.t = this.shade > 0.4 ? TURN.shade[1] - 0.001 : 0;
    const from = this.t === 0 ? -1 : this.t;
    const t = (this.t = Math.min(this.t + dt, 60));
    this.still = t < TURN.still[1] ? 1 : 1 - ramp(t, TURN.still[1], TURN.still[2]);
    this.breath = ramp(t, TURN.inhale, 1.6) * (1 - ramp(t, TURN.burst, TURN.burst + 0.5));
    this.draw = ramp(t, TURN.draw[0], TURN.draw[1]) * (1 - ramp(t, TURN.draw[2], TURN.draw[3]));
    this.pose = Math.max(this.pose, ramp(t, TURN.pose[0], TURN.pose[1]));
    this.shade = Math.max(this.shade, ramp(t, TURN.shade[0], TURN.shade[1]));
    this.eyes = Math.max(this.eyes, ramp(t, TURN.eyes[0], TURN.eyes[1]));
    this.flame = Math.max(this.flame, ramp(t, TURN.flame[0], TURN.flame[1]));
    const past = (at: number): boolean => from < at && t >= at;
    if (past(TURN.burst)) {
      this.burst = 1;
      return 'burst';
    }
    return past(TURN.inhale) ? 'inhale' : past(0) ? 'hush' : null;
  }

  /** Wholly so, or not at all, at once (pictures). */
  jump(grave: boolean): void {
    this.t = grave ? 60 : -1;
    this.still = this.breath = this.draw = this.burst = 0;
    this.pose = this.shade = this.eyes = this.flame = grave ? 1 : 0;
  }
}
