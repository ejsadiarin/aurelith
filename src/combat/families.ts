/**
 * The other blades' skills (#83) and the elemental blade skills (#101): numbers
 * and rules, pure and clock-free like `blades.ts`. An elemental blade skill asks
 * for its weapon, never for an attunement. Damage is in units of spell power,
 * strength against skills and cover in clash power (`elements/table.ts`).
 */

export type FamilySkillId = 'undertow' | 'icicle' | 'skybolt' | 'heron' | 'windshear' | 'emberbrand' | 'thunderstep' | 'crescendo' | 'sunfall' | 'eclipsecut' | 'noon' | 'winteredge';

export const FAMILIES = {
  /** The spear's point: a blow landing in the last part of its reach does more. */
  tip: { from: 0.66, damage: 1.25 },
  undertow: {
    tell: 0.28,
    length: 11,
    speed: 46,
    halfWidth: 0.95,
    damage: 1.5,
    /** Dragged in over this long, up to `stop` metres before the hero, and there onto the point. */
    pull: 0.36,
    stop: 2.7,
    point: 1.05,
    /** Heavier than this (it moves less) and only the water reaches it. */
    carry: 0.3,
  },
  icicle: {
    tell: 0.3,
    reach: 5.6,
    halfWidth: 0.85,
    damage: 2.35,
    /** The spike it leaves: where, how thick and tall, how strong, how long. */
    at: 4.5,
    half: 0.62,
    height: 2.7,
    hp: 4,
    life: 10,
  },
  skybolt: {
    throw: 0.36,
    range: 24,
    speed: 48,
    damage: 1.25,
    /** Whoever is this near its line is run through. */
    halfWidth: 0.7,
    /** It stands this long before the lightning finds it: time to step away (s). */
    wait: 0.55,
    radius: 3,
    /** Through soaked ground the strike spreads. */
    wetRadius: 4.8,
    bolt: 2.2,
    /** Then it flies back to the hand (s). */
    back: 0.34,
  },
  heron: {
    plant: 0.26,
    air: 0.62,
    height: 3.1,
    /** Over a wall it goes as high as it must, up to this (m). */
    most: 7.5,
    range: 11,
    pick: 2.8,
    /** Comes down this far past the target: a spear's length, so the thrust back is the tip's. */
    past: 3,
    reach: 5.2,
    halfWidth: 0.95,
    damage: 2.3,
  },
  /** Twin longswords: every blow landed adds one, a swing at nothing or a rest takes them all. */
  tempo: { most: 10, rest: 4, /** Each makes the next swing come this much sooner (share). */ pace: 0.015, /** A swing has this long to find someone (s). */ miss: 0.3 },
  windshear: {
    tell: 0.26,
    length: 16,
    speed: 34,
    halfWidth: 1.5,
    /** Each of the two blades. */
    damage: 1.3,
    between: 0.05,
    /** How tall the cut it leaves in timber is (m), and its tilt either way (radians). */
    top: 3,
    roll: 0.8,
  },
  emberbrand: { light: 0.34, seconds: 8, damage: 1.1 },
  thunderstep: { tell: 0.18, length: 8, wet: 14, dash: 0.1, halfWidth: 1.15, damage: 2.5, /** Wet ground this near the start carries it further (m). */ from: 2 },
  crescendo: {
    /** The first cut, after the breath that shows it; then one every so often (s). */
    first: 0.2,
    every: 0.13,
    /** Cuts at no tempo, and how many more a full one gives. */
    cuts: 3,
    more: 5,
    range: 3.7,
    halfAngle: 0.95,
    step: 0.55,
    damage: 0.36,
    /** The crossed cut at the end, and what each point of tempo adds to it. */
    gather: 0.2,
    last: 1.15,
    perTempo: 0.1,
    /** A cut that finds nobody ends it, and leaves this long open (s). */
    open: 0.45,
  },
  sunfall: {
    crouch: 0.32,
    air: 0.62,
    height: 3.8,
    range: 10,
    pick: 3,
    /** Lands this far short of the one it was aimed at: the axe comes down on them. */
    short: 1.9,
    radius: 3.4,
    damage: 3.5,
    /** Left of that at the rim (share). */
    rim: 0.65,
  },
  eclipsecut: {
    /** The greataxe takes its time; the katana does not. */
    tell: 0.46,
    quick: 0.26,
    /** Shots are swallowed from this long before the cut to this long after it (s), this near the blade (m). */
    before: 0.16,
    after: 0.2,
    mouth: 2.3,
    range: 4.9,
    halfAngle: 1.1,
    damage: 2.7,
    quickDamage: 2.4,
    /** Each shot swallowed adds this, up to `most` of them. */
    perShot: 0.4,
    most: 4,
    focus: 4,
    /** The dark goes on past the blade, weaker. */
    length: 11,
    speed: 24,
    beyond: 0.55,
    halfWidth: 1.7,
    top: 2.2,
  },
  noon: {
    raise: 0.42,
    seconds: 10,
    /** Power starts here and rises by itself, with each blow landed and each one taken; 1 is noon. */
    start: 0.12,
    rise: 0.055,
    hit: 0.06,
    taken: 0.04,
    /** Standing in fire it rises faster; soaked, slower. */
    fire: 2,
    wet: 0.35,
    /** What full power adds to a blow; from `burns` on the steel burns. */
    damage: 0.5,
    burns: 0.6,
    /** Then it has burnt out: weaker and slower this long. */
    out: 3.5,
    weak: 0.75,
    slow: 0.82,
  },
  winteredge: { tell: 0.32, range: 5.2, halfAngle: 1.05, damage: 2.45, /** The ground under the sweep freezes: how far out, how wide (m). */ at: 2.8, radius: 2.4, top: 2.3 },
} as const;

/** What the spear's point adds at `distance` (to the target's near side) of a blow that reaches `reach`. */
export function tipShare(distance: number, reach: number): number {
  return distance >= reach * FAMILIES.tip.from ? FAMILIES.tip.damage : 1;
}

/** Undertow: how far along its pull (0–1) the caught one is at `t` seconds; it starts with a jerk and settles. */
export function pullShare(t: number): number {
  const u = Math.min(1, Math.max(0, t / FAMILIES.undertow.pull));
  return 1 - (1 - u) * (1 - u);
}

/** Seconds Skybolt's spear is in the air over `length` metres. */
export function spearSeconds(length: number): number {
  return Math.max(0.08, length / FAMILIES.skybolt.speed);
}

/** The twin blades' rhythm. Callers pass the time. */
export class Tempo {
  count = 0;
  private at = -Infinity;

  /** A blow landed; the blows of one swing count once. True when it rose. */
  hit(now: number): boolean {
    if (now - this.at < 0.07) return false;
    this.at = now;
    if (this.count >= FAMILIES.tempo.most) return false;
    this.count++;
    return true;
  }

  /** A miss, or the skill that spends it. Returns what there was. */
  drop(): number {
    const had = this.count;
    this.count = 0;
    return had;
  }

  /** Too long since the last blow: it is gone. */
  settle(now: number): void {
    if (this.count > 0 && now - this.at > FAMILIES.tempo.rest) this.count = 0;
  }

  /** Share of a swing's cooldown left at this tempo. */
  get pace(): number {
    return 1 - this.count * FAMILIES.tempo.pace;
  }
}

/** Crescendo: cuts before the last, and the last one's strength. */
export function crescendoCuts(tempo: number): number {
  const c = FAMILIES.crescendo;
  return c.cuts + Math.floor((c.more * Math.min(tempo, FAMILIES.tempo.most)) / FAMILIES.tempo.most);
}

export function crescendoLast(tempo: number): number {
  const c = FAMILIES.crescendo;
  return c.last + c.perTempo * Math.min(tempo, FAMILIES.tempo.most);
}

/** Eclipse Edge: its blow after `shots` swallowed; the greataxe's or the katana's. */
export function eclipseDamage(shots: number, quick: boolean): number {
  const e = FAMILIES.eclipsecut;
  return (quick ? e.quickDamage : e.damage) + e.perShot * Math.min(e.most, shots);
}

/** High Noon: power that rises through the fight, then burns out. Clock-free. */
export class Noon {
  /** Seconds of it left, then of the burn-out. */
  left = 0;
  out = 0;
  power = 0;

  begin(): void {
    this.left = FAMILIES.noon.seconds;
    this.out = 0;
    this.power = FAMILIES.noon.start;
  }

  get high(): boolean {
    return this.left > 0;
  }

  /** `ground` is what the hero stands in. True in the step it burns out. */
  step(dt: number, ground: 'fire' | 'water' | null): boolean {
    const n = FAMILIES.noon;
    if (this.left > 0) {
      this.left -= dt;
      this.power = Math.min(1, this.power + n.rise * dt * (ground === 'fire' ? n.fire : ground === 'water' ? n.wet : 1));
      if (this.left > 0) return false;
      this.left = 0;
      this.power = 0;
      this.out = n.out;
      return true;
    }
    this.out = Math.max(0, this.out - dt);
    return false;
  }

  landed(): void {
    if (this.high) this.power = Math.min(1, this.power + FAMILIES.noon.hit);
  }

  struck(): void {
    if (this.high) this.power = Math.min(1, this.power + FAMILIES.noon.taken);
  }

  get burning(): boolean {
    return this.high && this.power >= FAMILIES.noon.burns;
  }

  /** Multiplier on every blow. */
  get damage(): number {
    return this.high ? 1 + FAMILIES.noon.damage * this.power : this.out > 0 ? FAMILIES.noon.weak : 1;
  }

  end(): void {
    this.left = this.out = this.power = 0;
  }
}
