/**
 * The pace of a fight (#81, docs/COMBAT_DESIGN.md §4): why weaving basics into
 * arts beats pressing every art on cooldown. Pure and clock-free: callers pass
 * the time, so a server or a Rival (#82) can run the same rules.
 */
export const PACE = {
  /** An art started this soon after a landed basic is woven (s). */
  weaveWindow: 0.35,
  /** A woven art's windup, as a share of the authored one. */
  weaveWindup: 0.7,
  /** Focus a woven art gives back, as a share of its cost. */
  weaveRefund: 0.25,
  /** An art started within this time of the last, with no basic landed between, strains (s). */
  strainWindow: 1.6,
  /** Per strained art in a row: Focus cost and recovery factors. */
  strainCost: [1, 1.5, 2.1],
  strainRecovery: [1, 1.35, 1.7],
  /** Hitting someone in their startup or recovery. */
  counterDamage: 1.25,
  counterStagger: 1.5,
  /** Raise the guard this soon before the blow lands (s). */
  perfectGuard: 0.15,
  dodge: { invulnerable: 0.25, recharge: 4, charges: { light: 2, medium: 2, heavy: 1 } },
  /** Repeated stuns on one target within the window: full, half, none. */
  stun: { window: 8, factors: [1, 0.5, 0] },
  /** Break: free yourself from a stun or a combo (s between uses). */
  breakCooldown: 45,
} as const;

/** How an art comes out, given what the caster did just before. */
export interface ArtPace {
  woven: boolean;
  /** 0 none, 1 the second art in a row, 2 the third and later. */
  strain: 0 | 1 | 2;
  costFactor: number;
  windupFactor: number;
  recoveryFactor: number;
}

/** One fighter's rhythm: landed basics and arts, in order. */
export class Rhythm {
  private lastBasic = -Infinity;
  private lastArt = -Infinity;
  private run = 0;

  /** A basic blow connected (not merely swung). */
  basicLanded(now: number): void {
    this.lastBasic = now;
    this.run = 0;
  }

  /** What an art would get if it started now. Doesn't change anything (HUD, Rivals). */
  peek(now: number): ArtPace {
    const woven = now - this.lastBasic <= PACE.weaveWindow;
    const strained = !woven && this.lastBasic < this.lastArt && now - this.lastArt <= PACE.strainWindow;
    const strain = (strained ? Math.min(2, this.run) : 0) as 0 | 1 | 2;
    return {
      woven,
      strain,
      costFactor: PACE.strainCost[strain] * (woven ? 1 - PACE.weaveRefund : 1),
      windupFactor: woven ? PACE.weaveWindup : 1,
      recoveryFactor: PACE.strainRecovery[strain],
    };
  }

  /** An art starts now: its pace, and it counts toward the next one's strain. */
  art(now: number): ArtPace {
    const pace = this.peek(now);
    this.run = pace.strain > 0 || now - this.lastArt <= PACE.strainWindow ? this.run + 1 : 1;
    if (pace.woven) this.run = 1;
    this.lastArt = now;
    return pace;
  }

  reset(): void {
    this.lastBasic = this.lastArt = -Infinity;
    this.run = 0;
  }
}

/** Dodge charges that refill one at a time. */
export class DodgeCharges {
  private used: number[] = [];

  constructor(public max: number = PACE.dodge.charges.medium) {}

  available(now: number): number {
    this.settle(now);
    return Math.max(0, this.max - this.used.length);
  }

  /** Spend one; false when empty. */
  spend(now: number): boolean {
    if (this.available(now) <= 0) return false;
    // Each charge starts refilling once the one before it is back.
    const start = this.used.length > 0 ? this.used[this.used.length - 1] : now;
    this.used.push(start + PACE.dodge.recharge);
    return true;
  }

  /** 0..1 toward the next charge (1 when full). */
  progress(now: number): number {
    this.settle(now);
    return this.used.length === 0 ? 1 : 1 - Math.min(1, (this.used[0] - now) / PACE.dodge.recharge);
  }

  private settle(now: number): void {
    while (this.used.length > 0 && this.used[0] <= now) this.used.shift();
  }

  reset(): void {
    this.used.length = 0;
  }
}

/** Shortens repeated stuns on one target. */
export class StunGuard {
  private count = 0;
  private last = -Infinity;

  /** How long a stun of `seconds` really holds now. */
  take(seconds: number, now: number): number {
    if (now - this.last > PACE.stun.window) this.count = 0;
    const factor = PACE.stun.factors[Math.min(this.count, PACE.stun.factors.length - 1)];
    if (factor > 0) {
      this.count++;
      this.last = now;
    }
    return seconds * factor;
  }

  reset(): void {
    this.count = 0;
    this.last = -Infinity;
  }
}

/** Was the guard raised at `raisedAt` in time to be perfect against a blow landing now? */
export function isPerfectGuard(raisedAt: number, now: number): boolean {
  const held = now - raisedAt;
  return held >= 0 && held <= PACE.perfectGuard;
}
