/**
 * Class combo strings (#15): a pure state machine for the basic attack.
 *
 * Each class chains 4 steps. A press while the previous step is still on
 * cooldown is buffered for BUFFER s and fires as soon as the hero is ready.
 * The chain stays open for WINDOW s after a step lands, then resets. Holding
 * the attack on the finisher waits (up to HOLD_MAX s) and, held ≥ HOLD_MIN s,
 * fires the charged variant on release. No rendering, no time source: the
 * caller feeds `dt`.
 */
import type { HitWeight } from '../core/events';
import type { ClassId } from '../game/types';

export type ComboKind =
  | 'slash'
  | 'spin'
  | 'slam'
  | 'bolt'
  | 'fan'
  | 'burst'
  | 'shot'
  | 'double'
  | 'pierce';

export interface ComboStep {
  kind: ComboKind;
  label: string;
  /** Damage multiplier on the class's basic damage (per projectile for fan/double). */
  mult: number;
  weight: HitWeight;
  /** Cooldown after this step, as a factor of the class's basic cooldown. */
  cooldown: number;
}

const step = (kind: ComboKind, label: string, mult: number, weight: HitWeight, cooldown = 1): ComboStep => ({
  kind,
  label,
  mult,
  weight,
  cooldown,
});

export const COMBOS: Record<ClassId, ComboStep[]> = {
  // Sunblade: slash → slash → spin slash → overhead slam (craters).
  warrior: [
    step('slash', 'Slash', 1, 'light'),
    step('slash', 'Backhand', 1.05, 'light'),
    step('spin', 'Spin Slash', 1.3, 'medium', 1.1),
    step('slam', 'Overhead Slam', 1.9, 'heavy', 1.5),
  ],
  // Dawnsworn: bolt → bolt → triple-bolt fan → starburst.
  mage: [
    step('bolt', 'Starbolt', 1, 'light'),
    step('bolt', 'Starbolt', 1, 'light'),
    step('fan', 'Triple Fan', 0.62, 'medium', 1.1),
    step('burst', 'Starburst', 1.8, 'heavy', 1.5),
  ],
  // Veilrunner: shot → shot → double shot → charged piercing arrow.
  ranger: [
    step('shot', 'Shot', 1, 'light'),
    step('shot', 'Shot', 1, 'light'),
    step('double', 'Double Shot', 0.72, 'medium', 1.1),
    step('pierce', 'Piercing Arrow', 2.1, 'heavy', 1.5),
  ],
};

export const COMBO_TUNING = {
  /** Seconds a press waits for the hero to be ready. */
  buffer: 0.25,
  /** Seconds after a step during which the next press continues the chain. */
  window: 1.1,
  /** Hold the finisher at least this long for the charged variant. */
  holdMin: 0.3,
  /** A held finisher fires by itself after this long. */
  holdMax: 0.9,
  /** Charged finisher damage and size multipliers. */
  chargedMult: 1.5,
  chargedScale: 1.35,
} as const;

export interface ComboFire {
  step: ComboStep;
  /** 0-based position in the chain. */
  index: number;
  finisher: boolean;
  charged: boolean;
}

export class ComboTracker {
  /** Index of the last step fired, −1 when the chain is closed. */
  index = -1;
  /** Seconds since the last step fired. */
  since = Number.POSITIVE_INFINITY;
  /** Seconds left on a buffered press (0: none). */
  buffered = 0;
  /** Attack button held (for the charged finisher). */
  held = false;
  /** Seconds the button has been held. */
  holdTime = 0;

  constructor(public chain: ComboStep[]) {}

  setChain(chain: ComboStep[]): void {
    this.chain = chain;
    this.reset();
  }

  reset(): void {
    this.index = -1;
    this.since = Number.POSITIVE_INFINITY;
    this.buffered = 0;
    this.holdTime = 0;
  }

  /** The step the next fire will be (the chain restarts after the window). */
  nextIndex(): number {
    if (this.index < 0 || this.since > COMBO_TUNING.window || this.index >= this.chain.length - 1) return 0;
    return this.index + 1;
  }

  nextIsFinisher(): boolean {
    return this.nextIndex() === this.chain.length - 1;
  }

  /** The attack was pressed (click, key, or held-button repeat). */
  press(held = true): void {
    this.buffered = COMBO_TUNING.buffer;
    this.held = held;
    this.holdTime = 0;
  }

  release(): void {
    this.held = false;
  }

  /** Advance clocks. */
  update(dt: number): void {
    this.since += dt;
    if (this.held) this.holdTime += dt;
    // A held finisher keeps its press alive until release (or holdMax).
    const holding = this.held && this.nextIsFinisher() && this.holdTime < COMBO_TUNING.holdMax;
    if (!holding) this.buffered = Math.max(0, this.buffered - dt);
    if (this.since > COMBO_TUNING.window && this.buffered <= 0) this.index = -1;
  }

  /**
   * Should a buffered press fire now? `ready`: off cooldown and not
   * root-locked. A held finisher waits for release or holdMax.
   */
  wantsFire(ready: boolean): boolean {
    if (this.buffered <= 0 || !ready) return false;
    if (this.held && this.nextIsFinisher() && this.holdTime < COMBO_TUNING.holdMax) return false;
    return true;
  }

  /** Fire the next step now (consumes any buffered press). */
  fire(): ComboFire {
    const index = this.nextIndex();
    const finisher = index === this.chain.length - 1;
    const charged = finisher && this.holdTime >= COMBO_TUNING.holdMin;
    this.index = index;
    this.since = 0;
    this.buffered = 0;
    this.holdTime = 0;
    return { step: this.chain[index], index, finisher, charged };
  }
}
