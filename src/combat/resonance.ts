/**
 * Resonance (#26): the Ultimate gauge. Pure and unit-tested; `UltimateArts`
 * feeds it from hits, perfect dodges, parries and Black Coronas and spends it
 * on the equipped Ultimate.
 */
export const RESONANCE = {
  max: 100,
  /** Damage worth this many spell powers fills the whole gauge. */
  fullDamageSP: 60,
  /** No single blow gives more than this. */
  maxPerHit: 4,
  perfectDodge: 20,
  parry: 15,
  corona: 10,
  /** Out of combat it waits, then drains slowly. */
  decayDelay: 4,
  decayPerSecond: 3,
} as const;

export class ResonanceGauge {
  value = 0;
  private sinceGain = Infinity;

  get ratio(): number {
    return this.value / RESONANCE.max;
  }

  get full(): boolean {
    return this.value >= RESONANCE.max;
  }

  add(points: number): number {
    if (!(points > 0)) return 0;
    const before = this.value;
    this.value = Math.min(RESONANCE.max, this.value + points);
    this.sinceGain = 0;
    return this.value - before;
  }

  /** A blow the hero landed, scaled by their spell power. */
  onDamage(amount: number, spellPower: number): number {
    if (!(amount > 0) || !(spellPower > 0)) return 0;
    const points = Math.min(RESONANCE.maxPerHit, (RESONANCE.max * amount) / (spellPower * RESONANCE.fullDamageSP));
    return this.add(points);
  }

  onPerfectDodge(): number {
    return this.add(RESONANCE.perfectDodge);
  }

  onParry(): number {
    return this.add(RESONANCE.parry);
  }

  onCorona(): number {
    return this.add(RESONANCE.corona);
  }

  update(dt: number, inCombat: boolean): void {
    this.sinceGain += dt;
    if (inCombat || this.full || this.sinceGain < RESONANCE.decayDelay) return;
    this.value = Math.max(0, this.value - RESONANCE.decayPerSecond * dt);
  }

  /** Spend a full gauge; false (and nothing spent) when it is not full. */
  consume(): boolean {
    if (!this.full) return false;
    this.value = 0;
    this.sinceGain = Infinity;
    return true;
  }

  /** Full at once: a paid Ultimate that never came. */
  fill(): void {
    this.value = RESONANCE.max;
    this.sinceGain = 0;
  }

  reset(): void {
    this.value = 0;
    this.sinceGain = Infinity;
  }
}
