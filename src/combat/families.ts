/**
 * The other blades' skills (#83) and the elemental blade skills (#101): numbers
 * and rules, pure and clock-free like `blades.ts`. An elemental blade skill asks
 * for its weapon, never for an attunement. Damage is in units of spell power,
 * strength against skills and cover in clash power (`elements/table.ts`).
 */
import { LAST_STEP } from './lastStep';

export type FamilySkillId = 'undertow' | 'icicle' | 'skybolt' | 'heron' | 'windshear' | 'emberbrand' | 'thunderstep' | 'crescendo' | 'sunfall' | 'eclipsecut' | 'noon' | 'winteredge'
  // #110: the fire axe. #111: storm and gale for the katana, lightning for the spear.
  | 'sunrend' | 'cinderquake' | 'dayarc' | 'unbowed' | 'galedraw' | 'skyclap' | 'stormlance'
  // #113: Silence for the katana, Thousand Points for the spear, two for the twin longswords, two for the longsword.
  | 'silence' | 'stormpoints' | 'swallow' | 'wake' | 'hallow' | 'verdict'
  // #216: up on the wind, for the katana. #221: the spear's guard.
  | 'skyward' | 'breakwater';

/** Seconds somebody thrown up at `launch` m/s is off the ground (`Enemies`: 20 m/s²). */
export const airTime = (launch: number): number => (2 * launch) / 20;

export const FAMILIES = {
  /** The spear's point: a blow landing in the last part of its reach does more. */
  tip: { from: 0.66, damage: 1.25 },
  undertow: {
    tell: 0.2,
    length: 16,
    speed: 62,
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
    tell: 0.2,
    reach: 8.5,
    halfWidth: 0.85,
    damage: 2.35,
    /** The spike it leaves: where, how thick and tall, how strong, how long. */
    at: 6.4,
    half: 0.7,
    height: 2.7,
    hp: 4,
    life: 10,
  },
  skybolt: {
    throw: 0.26,
    range: 32,
    speed: 70,
    damage: 1.25,
    /** Whoever is this near its line is run through. */
    halfWidth: 0.7,
    /** It stands this long before the lightning finds it: time to step away (s). */
    wait: 0.4,
    radius: 3,
    /** Through soaked ground the strike spreads. */
    wetRadius: 4.8,
    bolt: 2.2,
    /** Then it flies back to the hand (s). */
    back: 0.34,
  },
  heron: {
    plant: 0.18,
    air: 0.54,
    height: 3.1,
    /** Over a wall it goes as high as it must, up to this (m). */
    most: 7.5,
    range: 15,
    pick: LAST_STEP.beside,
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
    halfWidth: 2.1,
    /** Each of the two blades. */
    damage: 1.3,
    between: 0.05,
    /** How tall the cut it leaves in timber is (m), and its tilt either way (radians). */
    top: 4,
    roll: 0.8,
  },
  emberbrand: { light: 0.34, seconds: 8, damage: 1.1 },
  thunderstep: { tell: 0.18, length: 8, wet: 14, dash: 0.1, halfWidth: 1.15, damage: 2.5, /** #214: whoever it cuts, and no guard met it, is stunned for a moment (s). */ stun: 0.4, /** Wet ground this near the start carries it further (m). */ from: 2 },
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
    damage: 0.4,
    /** The crossed cut at the end, and what each point of tempo adds to it. */
    gather: 0.2,
    last: 1.25,
    perTempo: 0.1,
    /** A cut that finds nobody ends it, and leaves this long open (s). */
    open: 0.45,
  },
  sunfall: {
    /** #110: down into the legs, up out of reach, a moment at the top, and down like a stone out of the sky. */
    crouch: 0.32,
    air: 0.95,
    height: 11,
    /** Shares of the flight at which it stops rising and begins to fall. */
    top: 0.42,
    fall: 0.74,
    range: 12,
    pick: LAST_STEP.beside,
    /** Lands this far short of the one it was aimed at: the axe comes down on them. */
    short: 1.9,
    radius: 4.6,
    damage: 3,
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
  /** #110, #115. A fan of fire off the axe that runs on by itself: `half` radians to either side. */
  sunrend: { tell: 0.46, length: 13, speed: 23, half: 0.72, spokes: 5, damage: 2.6 },
  cinderquake: {
    tell: 0.5,
    /** The blow itself, and how far it reaches for fires to set off (m). */
    radius: 7,
    /** The hole it leaves (m): the axe's own, not the whole blow's. */
    crater: 2.6,
    reach: 12,
    damage: 3.4,
    rim: 0.6,
    /** What each burning body, and each patch of burning ground, does to those round it. */
    body: 1.6,
    bodyRadius: 3,
    ground: 0.9,
    groundRadius: 2.4,
    /** No more patches than this go up, this far apart (m); nobody is caught by more than `most` eruptions. */
    patches: 12,
    apart: 2.6,
    most: 2,
  },
  /** The axe itself, thrown: seconds out and back, and how wide it swings off the straight line (m). */
  dayarc: { tell: 0.36, out: 0.46, back: 0.5, least: 6, range: 15, bow: 1.7, halfWidth: 1.4, damage: 1.45 },
  /** #221: the spear whirled before the body: blows in the first `window` s are turned, and everyone near is washed back. */
  breakwater: { window: 0.45, pushes: 0.12, radius: 4.4, push: 4.2, damage: 0.5, /** Whoever struck into it reels (s). */ stagger: 0.9 },
  unbowed: {
    hold: 1.2,
    /** Share of a blow that gets through. */
    through: 1 / 3,
    radius: 4,
    damage: 1.1,
    /** Added for all it took, at `full` share of the hero's health and more. */
    most: 2.3,
    full: 0.3,
    /** What one blow taken gives High Noon. */
    noon: 0.14,
  },
  risingsun: { /** Raised and grown, then swung down (s). */ gather: 1.72, radius: 6, speed: 17, damage: 1.1 },
  /** #111. One thin upright blade of wind. */
  galedraw: {
    // Longer than Windshear, which is wider.
    tell: 0.26, length: 22, speed: 46, halfWidth: 1.6, damage: 1.9,
    /** Upward speed (m/s) of whoever it cuts: `airTime` seconds off the ground. */
    launch: 9,
    /** Over burning ground it takes the fire up from this far to either side (m), strikes `rides` times as hard, and lets the fire go in a fan at the end: metres, half its angle, damage. */
    lifts: 3, rides: 1.3, fan: 7, half: 0.7, burst: 1.1,
  },
  skyclap: {
    tell: 0.22,
    air: 0.52,
    height: 8,
    /** Seconds after the leap at which there is nothing left to see but the sky. */
    gone: 0.13,
    range: 16,
    pick: LAST_STEP.beside,
    radius: 3.6,
    damage: 2.5,
    rim: 0.7,
    /** On to everyone near who carries a charge. */
    jump: 11,
    jumpDamage: 1.2,
  },
  stormlance: { tell: 0.2, length: 19, halfWidth: 1.05, damage: 2.4 },
  /** #116. Through one after the other, then the quiet, then all of it. */
  silence: {
    tell: 0.16, /** To the first of them, and from one to the next (m). */ range: 9, leap: 7, /** The first, then only those who carry a charge. */ steps: 4,
    step: 0.075, /** One step ahead with nobody near (m). */ alone: 4, hush: 0.52, damage: 1.7, /** Whoever carried a charge takes this much more (×). */ charged: 1.6,
  },
  /** #117. A thrust every so often, each with a bullet of lightning; `spread` radians in all. */
  stormpoints: { tell: 0.22, seconds: 2.6, every: 0.1, reach: 6.6, halfWidth: 0.8, turn: 11, point: 0.14, bullet: 0.2, range: 22, speed: 78, spread: 0.1 },
  /** #122. Up to five dashes, each opened by the one before it landing. */
  swallow: { tell: 0.06, /** Always this far, wherever the cursor is, so the range can be learnt. */ length: 8, dash: 0.12, halfWidth: 1.3, damage: 1, last: 2.1 },
  /** What the dash leaves behind it: a cut every so often, and a last one. */
  wake: { tell: 0.26, /** Always this far. */ length: 15, dash: 0.16, halfWidth: 1.9, damage: 1.2, every: 0.17, cuts: 12, cut: 0.29, last: 1.45, perTempo: 0.04, slow: 0.4 },
  /** #121. */
  hallow: { tell: 0.52, radius: 7, seconds: 7, every: 0.5, damage: 1.4, /** Knocked back a step when it is planted (m/s), and how far past the rim it slows (m). */ push: 1.6, past: 1.5, tick: 0.1, slow: 0.4, /** As it goes along: whoever comes over the rim is knocked back a step, and again this often (s) while in it. */ shove: 0.55, again: 2, /** Share of full health each beat. */ heal: 0.016, /** Share of a blow that gets through. */ through: 0.65 },
  verdict: { tell: 0.34, fall: 0.5, range: 15, pick: 3.5, radius: 2.8, damage: 2.4, hold: 1.7, heal: 0.06, shield: 0.08 },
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

  /** Share left of the time in which the next blow has to land. */
  left(now: number): number {
    return this.count > 0 ? Math.max(0, 1 - (now - this.at) / FAMILIES.tempo.rest) : 0;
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

/** Unbowed: the heat that goes back out, for the damage that came in. */
export function unbowedDamage(taken: number, maxHp: number): number {
  const u = FAMILIES.unbowed;
  return u.damage + u.most * Math.min(1, taken / (maxHp * u.full));
}

/**
 * Sunfall's and Skyclap's way up and down (0–1 → share of the height over the
 * straight line between the feet): up fast, held a moment, then faster and faster.
 */
export function meteorShare(u: number, top: number, fall: number): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < top) return 1 - (1 - u / top) ** 2.4;
  return u < fall ? 1 : 1 - ((u - fall) / (1 - fall)) ** 1.7;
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

  /** Unbowed: stood through a blow on purpose. */
  feed(n: number): void {
    if (this.high) this.power = Math.min(1, this.power + n);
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
