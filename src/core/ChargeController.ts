/**
 * Charge-hold state machine (#3): Zoltraak, Rasengan and Thunderclap.
 */
export type ChargeSpell = 'rasengan' | 'zoltraak' | 'thunder';

const MAX: Record<ChargeSpell, number> = {
  rasengan: 2.35,
  zoltraak: 1.65,
  thunder: 2.1,
};

export class ChargeController {
  spell: ChargeSpell | null = null;
  time = 0;
  ratio = 0;

  get active(): boolean {
    return this.spell !== null;
  }

  begin(spell: ChargeSpell): void {
    this.spell = spell;
    this.time = 0;
    this.ratio = 0;
  }

  /** Advance and return the current ratio, or 0 when idle. */
  update(dt: number): number {
    if (!this.spell) return 0;
    this.time = Math.min(MAX[this.spell], this.time + dt);
    this.ratio = Math.min(1, this.time / MAX[this.spell]);
    return this.ratio;
  }

  /** Test/harness helper: jump directly to a charge ratio. */
  setRatio(value: number): void {
    if (!this.spell) return;
    const ratio = Math.max(0, Math.min(1, value));
    this.ratio = ratio;
    this.time = MAX[this.spell] * ratio;
  }

  /** Consume the active spell, returning it with its ratio. */
  take(): { spell: ChargeSpell; ratio: number } | null {
    if (!this.spell) return null;
    const spell = this.spell;
    const ratio = this.ratio;
    this.reset();
    return { spell, ratio };
  }

  /** Cancel and return the spell, if any. */
  cancel(): ChargeSpell | null {
    const spell = this.spell;
    this.reset();
    return spell;
  }

  reset(): void {
    this.spell = null;
    this.time = 0;
    this.ratio = 0;
  }
}
