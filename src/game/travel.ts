/**
 * #163: who may fly, and when. Flight is earned with the three Halo Stones and
 * stays out of fights. Pure, so the rule can be unit-tested.
 */
export const FLIGHT_RULE = {
  stones: 3,
  /** A Hollow hunting the hero within this many metres, height counted, is a fight. */
  near: 25,
  /** It hunts this long before it counts: passing over one is not a fight (s). */
  settle: 0.6,
  /** Quiet needed after a hunt or a blow before the wind lifts again (s). */
  calm: 2.5,
} as const;

/** Whether a real fight is on. Not `inCombat`: that one also follows casts and practice blows. */
export class FightSense {
  private hunted = 0;
  private quiet: number = FLIGHT_RULE.calm;

  get on(): boolean {
    return this.quiet < FLIGHT_RULE.calm;
  }

  /** `hunted`: something hunts the hero nearby. */
  update(dt: number, hunted: boolean): void {
    this.hunted = hunted ? this.hunted + dt : 0;
    if (this.hunted >= FLIGHT_RULE.settle || (hunted && this.on)) this.quiet = 0;
    else this.quiet += dt;
  }

  /** A blow landed, given or taken: a fight at once. */
  blow(): void {
    this.quiet = 0;
  }

  reset(): void {
    this.hunted = 0;
    this.quiet = FLIGHT_RULE.calm;
  }
}

export interface FlightClaim {
  /** The Training Grounds: flight is always free. */
  training: boolean;
  /** Sandbox journeys stand in for the stones. */
  sandbox: boolean;
  stones: number;
  /** The Hollow Court, or a shrine's siege. */
  sealed: boolean;
  fight: boolean;
}

/** Why the hero may not fly now; null: they may. */
export function flightRefusal(c: FlightClaim): 'stones' | 'fight' | null {
  if (c.training) return null;
  if (!c.sandbox && c.stones < FLIGHT_RULE.stones) return 'stones';
  return c.sealed || c.fight ? 'fight' : null;
}
