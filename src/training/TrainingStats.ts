/**
 * DPS meter and combat log for the Training Grounds (#7). Pure and
 * framework-free: it consumes `hit` bus events (with a game-time stamp) and
 * produces snapshots for the panel, the debug API and unit tests.
 */
export interface TrainingHitRecord {
  t: number;
  source: string;
  target: string;
  amount: number;
  crit: boolean;
  weight: string;
}

export interface SpellStat {
  source: string;
  hits: number;
  damage: number;
  biggest: number;
  crits: number;
}

export interface TrainingSnapshot {
  total: number;
  hits: number;
  crits: number;
  /** Damage per second over the trailing window. */
  dps: number;
  biggest: { amount: number; source: string } | null;
  perSpell: SpellStat[];
  /** Newest first, at most `LOG_SIZE`. */
  log: TrainingHitRecord[];
}

export const DPS_WINDOW = 5;
export const LOG_SIZE = 30;

export class TrainingStats {
  private total = 0;
  private hits = 0;
  private crits = 0;
  private biggest: { amount: number; source: string } | null = null;
  private readonly perSpell = new Map<string, SpellStat>();
  private readonly log: TrainingHitRecord[] = [];
  private readonly window: Array<{ t: number; amount: number }> = [];
  /** Start of the current engagement; resets after a full idle window. */
  private engageStart = -Infinity;

  record(hit: TrainingHitRecord): void {
    const amount = Math.max(0, hit.amount);
    this.total += amount;
    this.hits += 1;
    if (hit.crit) this.crits += 1;
    if (!this.biggest || amount > this.biggest.amount) {
      this.biggest = { amount, source: hit.source };
    }
    let stat = this.perSpell.get(hit.source);
    if (!stat) {
      stat = { source: hit.source, hits: 0, damage: 0, biggest: 0, crits: 0 };
      this.perSpell.set(hit.source, stat);
    }
    stat.hits += 1;
    stat.damage += amount;
    stat.biggest = Math.max(stat.biggest, amount);
    if (hit.crit) stat.crits += 1;

    const last = this.window[this.window.length - 1];
    if (!last || hit.t - last.t > DPS_WINDOW) this.engageStart = hit.t;
    this.window.push({ t: hit.t, amount });
    this.log.push({ ...hit, amount });
    if (this.log.length > LOG_SIZE) this.log.shift();
  }

  /**
   * Trailing-window DPS. Early in an engagement the divisor is the time since
   * the first hit (at least 1 s), so a burst isn't diluted by idle time.
   */
  dps(now: number): number {
    const cutoff = now - DPS_WINDOW;
    while (this.window.length > 0 && this.window[0].t < cutoff) this.window.shift();
    if (this.window.length === 0) return 0;
    let sum = 0;
    for (const entry of this.window) sum += entry.amount;
    const span = Math.min(DPS_WINDOW, Math.max(1, now - Math.max(this.engageStart, cutoff)));
    return sum / span;
  }

  snapshot(now: number): TrainingSnapshot {
    return {
      total: this.total,
      hits: this.hits,
      crits: this.crits,
      dps: this.dps(now),
      biggest: this.biggest ? { ...this.biggest } : null,
      perSpell: [...this.perSpell.values()]
        .map((stat) => ({ ...stat }))
        .sort((a, b) => b.damage - a.damage),
      log: [...this.log].reverse(),
    };
  }

  reset(): void {
    this.total = 0;
    this.hits = 0;
    this.crits = 0;
    this.biggest = null;
    this.perSpell.clear();
    this.log.length = 0;
    this.window.length = 0;
    this.engageStart = -Infinity;
  }
}
