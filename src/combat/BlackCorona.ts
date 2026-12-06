/**
 * Black Corona (#25): the perfect-timing critical, as a pure rhythm judge.
 *
 * A basic or combo blow "lands" at its contact frame. Pressing attack within
 * the window of that contact (just after it, or just before it: the press is
 * buffered for the next blow either way) turns the next blow into a Black
 * Corona: a 2.5× critical with an inverted impact frame. Each one stacks
 * "in the zone" (+10 % window, up to 3, for 8 s). The active art doubles the
 * base window to 120 ms for 6 s so players can learn the beat.
 */
export const CORONA = {
  /** Base window (s) around a contact frame. */
  window: 0.06,
  /** Base window while the active art runs. */
  activeWindow: 0.12,
  /** Window growth per "in the zone" stack. */
  stackBonus: 0.1,
  maxStacks: 3,
  /** Seconds a stack lasts (refreshed by each Black Corona). */
  buffDuration: 8,
  /** Seconds the active art widens the window. */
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
  private pressOpen = false;
  /** Total Coronas earned (debug/harness). */
  count = 0;

  /** The current window (s): base or active, widened by the stacks. */
  get window(): number {
    const base = this.activeTimer > 0 ? CORONA.activeWindow : CORONA.window;
    return base * (1 + CORONA.stackBonus * this.stacks);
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
      this.earn();
      return true;
    }
    this.pressOpen = true;
    return false;
  }

  /** A basic/combo blow made contact at `t`. True when the press just before it was in the window. */
  contact(t: number): boolean {
    this.lastContact = t;
    const early = this.pressOpen && t - this.lastPress >= 0 && t - this.lastPress <= this.window;
    this.pressOpen = false;
    if (early) this.earn();
    return early;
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
    this.pressOpen = false;
  }

  private earn(): void {
    this.pending = CORONA.pendingLife;
    this.count++;
  }
}
