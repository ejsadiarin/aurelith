/**
 * Black Corona (#25): the perfect-timing critical, as a pure rhythm judge.
 * It lives only while the stance runs (6 s): criticals come more often then, and
 * a blow on the beat is a Corona. Outside it, timing earns nothing.
 *
 * A basic or combo blow "lands" at its contact frame. Pressing attack within
 * the window of that contact (just after it, or just before it: the press is
 * buffered for the next blow either way) turns the next blow into a Black
 * Corona: a 2.5× critical with an inverted impact frame. Each one stacks
 * "in the zone" (+10 % window, up to 3, for 8 s), and the next one takes
 * `rest` seconds to come, so hammering the key is not a Corona every blow.
 */
export const CORONA = {
  /** Base window (s) around a contact frame. */
  window: 0.12,
  /** Seconds after one Corona is earned before the next can be. */
  rest: 1.2,
  /** Added to the critical chance while the stance runs. */
  critBonus: 0.25,
  /** Window growth per "in the zone" stack. */
  stackBonus: 0.1,
  maxStacks: 3,
  /** Seconds a stack lasts (refreshed by each Black Corona). */
  buffDuration: 8,
  /** Seconds the stance runs. */
  activeDuration: 6,
  /** Damage multiplier of a Black Corona (replaces the normal crit). */
  critMult: 2.5,
  /** An earned Corona waits this long for the blow it belongs to. */
  pendingLife: 1.2,
};

export class CoronaRhythm {
  stacks = 0;
  buffTimer = 0;
  activeTimer = 0;
  /** Seconds left on an earned Corona waiting for its blow. */
  pending = 0;
  lastContact = Number.NEGATIVE_INFINITY;
  private lastPress = Number.NEGATIVE_INFINITY;
  private lastEarned = Number.NEGATIVE_INFINITY;
  private pressOpen = false;
  /** Total Coronas earned (debug/harness). */
  count = 0;

  get active(): boolean {
    return this.activeTimer > 0;
  }

  /** The current window (s), widened by the stacks. */
  get window(): number {
    return CORONA.window * (1 + CORONA.stackBonus * this.stacks);
  }

  update(dt: number): void {
    if (this.buffTimer > 0) {
      this.buffTimer -= dt;
      if (this.buffTimer <= 0) {
        this.buffTimer = 0;
        this.stacks = 0;
      }
    }
    if (this.activeTimer > 0) this.activeTimer = Math.max(0, this.activeTimer - dt);
    if (this.pending > 0) this.pending = Math.max(0, this.pending - dt);
  }

  /** Attack pressed at `t`. True when it lands in the window after the last contact. */
  press(t: number): boolean {
    this.lastPress = t;
    const since = t - this.lastContact;
    if (since >= 0 && since <= this.window) {
      this.pressOpen = false;
      return this.earn(t);
    }
    this.pressOpen = true;
    return false;
  }

  /** A basic/combo blow made contact at `t`. True when the press just before it was in the window. */
  contact(t: number): boolean {
    this.lastContact = t;
    const early = this.pressOpen && t - this.lastPress >= 0 && t - this.lastPress <= this.window;
    this.pressOpen = false;
    return early && this.earn(t);
  }

  /** The blow that carries an earned Corona consumes it. */
  consume(): boolean {
    if (this.pending <= 0) return false;
    this.pending = 0;
    this.stacks = Math.min(CORONA.maxStacks, this.stacks + 1);
    this.buffTimer = CORONA.buffDuration;
    return true;
  }

  activate(): void {
    this.activeTimer = CORONA.activeDuration;
  }

  reset(): void {
    this.stacks = 0;
    this.buffTimer = 0;
    this.activeTimer = 0;
    this.pending = 0;
    this.lastContact = Number.NEGATIVE_INFINITY;
    this.lastPress = Number.NEGATIVE_INFINITY;
    this.lastEarned = Number.NEGATIVE_INFINITY;
    this.pressOpen = false;
  }

  private earn(t: number): boolean {
    if (!this.active || t - this.lastEarned < CORONA.rest) return false;
    this.lastEarned = t;
    this.pending = CORONA.pendingLife;
    this.count++;
    return true;
  }
}
