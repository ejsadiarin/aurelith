/**
 * Element table (#77): what every art, basic attack and enemy attack is made
 * of. Keys are the `source` strings of the hit bus. Tune here; the rules in
 * `status.ts`, `SurfaceField.ts` and `clash.ts` only read it.
 */
import type { ElementId } from './types';

export interface ElementAttack {
  element: ElementId;
  /**
   * How much of its status one hit carries: 1 applies it, less builds up over
   * several hits (basics, multi-hit arts), 0 never does.
   */
  potency: number;
  /** Strength against other skills and cover; a stone wall segment stands 6. */
  power: number;
  /** Extra power at a full charge. */
  chargePower?: number;
  /** How strongly it marks the ground, 0–1 (0: not at all). */
  ground: number;
}

const attack = (element: ElementId, potency: number, power: number, ground = 0, chargePower = 0): ElementAttack => ({ element, potency, power, ground, chargePower });

/** The water forms, by index: a blow of `tide1` comes as `tidal0`. The fifth (Blessed Rain) only wets the field. */
const TIDAL_POWER = [3, 3, 1.5, 1.5, 0, 1.5, 5, 5, 3, 2, 5] as const;

export const ART_ELEMENTS: Readonly<Record<string, ElementAttack>> = {
  // Solar
  starfall: attack('solar', 1, 5, 1),
  beam: attack('solar', 1, 5, 0.9),
  cannon: attack('solar', 0.5, 4, 1, 3),
  dawnbringer: attack('solar', 1, 11, 1, 4),
  requiem: attack('solar', 0.5, 2.5, 0.6),
  // Frost
  nova: attack('frost', 1, 4, 1),
  // Storm
  thunder: attack('storm', 1, 3.5, 1, 4),
  // Gale
  // #107: plain light; it reacts with nothing.
  moonfang: attack('aether', 0, 4.5, 0, 5),
  rasengan: attack('gale', 1, 3, 1, 5),
  // Void
  zoltraak: attack('void', 1, 3.5, 1, 4),
  purple: attack('void', 1, 14, 1),
  gravity: attack('void', 1, 7, 1, 3),
  // Stone
  bastion: attack('stone', 0, 6),
  // Earth thrown over it smothers fire and water along its line (#100).
  sunder: attack('stone', 0, 6, 1),
  // #101. A boulder out of a wall has the extra power (`boulderOf`).
  upheaval: attack('stone', 0, 6, 1),
  boulder: attack('stone', 0, 7, 0, 4),
  // #110: stone, and what is under it: the ridge comes up burning.
  faultline: attack('solar', 1, 6, 1),
  stonebreaker: attack('stone', 0, 7, 0),
  // #101. A Cyclone is what it has taken on: wind, `firestorm` or `waterspout`.
  chainbolt: attack('storm', 1, 3.5, 0),
  stormcloud: attack('storm', 1, 3, 0),
  cyclone: attack('gale', 0.5, 4, 1),
  firestorm: attack('solar', 0.5, 4, 0.9),
  waterspout: attack('tide', 0.5, 4, 0.9),
  updraft: attack('gale', 1, 3, 1),
  wildfire: attack('solar', 1, 3.5, 1),
  // #101 Tide. Rain soaks through `ElementSystem.soak`, so its drops don't react one by one.
  riptide: attack('tide', 1, 5, 1),
  waterprison: attack('tide', 1, 3, 1),
  rainfall: attack('tide', 0, 1, 1),
  // Frost.
  icespears: attack('frost', 1, 2, 0.9),
  frostbreak: attack('frost', 1, 4, 1),
  // #218: arrows that carry the wind; the plain ones are only that.
  longshot: attack('gale', 1, 4, 0),
  fivefold: attack('gale', 0.35, 1.2, 0),
  arrowfall: attack('gale', 0.35, 1, 0.5),
  partingshot: attack('gale', 1, 3.5, 1),
  homeward: attack('gale', 0.35, 0.9, 0),
  horizon: attack('gale', 1, 16, 1),
  glacier: attack('frost', 1, 5, 1),
  // Unaligned force
  cleave: attack('aether', 0, 5),
  hundredfold: attack('aether', 0, 3),
  chains: attack('aether', 0, 3),
  // Steel (#83)
  flashcut: attack('gale', 1, 3, 0.9),
  stillwater: attack('aether', 0, 3),
  // #97: a shot sent back by Rune Mirror.
  mirror: attack('aether', 0, 3),
  parry: attack('aether', 0, 0),
  tower: attack('aether', 0, 0),
  // #104: what the new defences do to whoever touches them; `wardshock` is storm left in a barrier or a veil.
  lattice: attack('aether', 0, 0),
  cloister: attack('aether', 0, 0),
  veil: attack('tide', 1, 0, 0.9),
  rime: attack('frost', 1, 0, 0.8),
  galewheel: attack('gale', 1, 0),
  wardshock: attack('storm', 1, 0),
  petal: attack('aether', 0, 3),
  reed: attack('aether', 0, 0.8),
  shieldrush: attack('aether', 0, 5),
  oath: attack('aether', 0, 5),
  // #83, #101: the spear. The thrown spear itself is steel; the lightning that finds it is `skybolt`.
  undertow: attack('tide', 1, 3.5, 0.8),
  icicle: attack('frost', 1, 4, 0.9),
  skybolt: attack('storm', 1, 4.5, 1),
  skyspear: attack('aether', 0, 3),
  heron: attack('aether', 0, 3),
  // The twin blades'. Windshear carries fire along when it crosses some.
  windshear: attack('gale', 1, 4, 0.9),
  thunderstep: attack('storm', 1, 3.5, 0),
  crescendo: attack('aether', 0, 2),
  emberbrand: attack('solar', 1, 0, 1),
  // The greataxe's.
  sunfall: attack('solar', 1, 7, 1),
  eclipsecut: attack('void', 1, 6, 1),
  winteredge: attack('frost', 1, 4, 1),
  // #110: fire, all of it.
  sunrend: attack('solar', 1, 5, 1),
  cinderquake: attack('solar', 1, 6, 1),
  dayarc: attack('solar', 0.7, 4, 0.4),
  unbowed: attack('solar', 1, 3, 0.5),
  risingsun: attack('solar', 1, 16, 1),
  // #111.
  galedraw: attack('gale', 1, 4, 0.9),
  skyclap: attack('storm', 1, 5, 1),
  stormlance: attack('storm', 1, 4, 1),
  // #113. Silence is shock on each of them; the swallows are only steel.
  silence: attack('storm', 1, 5, 1),
  skyward: attack('gale', 0, 0),
  ebb: attack('gale', 0, 0),
  // #221.
  sunwheel: attack('aether', 0, 4),
  toll: attack('aether', 0, 5),
  breakwater: attack('tide', 1, 3, 1),
  featherstep: attack('gale', 0.35, 1, 0),
  stormpoints: attack('storm', 0.22, 0.6, 0),
  swallow: attack('aether', 0, 2),
  wake: attack('aether', 0, 2),
  hallow: attack('aether', 0, 3),
  verdict: attack('aether', 0, 5),
  elsewhere: attack('void', 0, 0),
  lodestone: attack('void', 0.3, 4, 0.4),
  recoil: attack('void', 0.6, 7, 0.6),
  // #112.
  zoltrain: attack('void', 0.3, 1.2, 0),
  zolrain: attack('void', 0.4, 2, 0.6),
  zolring: attack('void', 0.4, 1, 0),
  zolgrand: attack('void', 1, 16, 1),
  ...Object.fromEntries(TIDAL_POWER.map((power, i) => [`tidal${i}`, attack('tide', power > 0 && power < 2.5 ? 0.6 : 1, power, i === 4 ? 1 : 0.9)])),
};

/**
 * #100: plain steel takes up what it is drawn through: burning, wet or icy
 * ground gives a blade skill its element for that one blow. Power stays the
 * skill's own.
 */
export const EDGES: Readonly<Record<'solar' | 'tide' | 'frost', { potency: number; ground: number }>> = {
  solar: { potency: 1, ground: 0.5 },
  tide: { potency: 1, ground: 0.4 },
  frost: { potency: 1, ground: 0 },
};
export type EdgeElement = keyof typeof EDGES;
/** #101: thrown rock takes fire, water or ice along too, though it is stone itself; so does Windshear's air, and a plain blow under Emberbrand. */
export const TAKES_EDGE: ReadonlySet<string> = new Set(['boulder', 'stonebreaker', 'windshear', 'basic', 'galewheel', 'flashcut', 'galedraw']);

export type BasicClass = 'mage' | 'warrior' | 'ranger';

/** Basic attacks, per class: starfire, a sunlit blade, an arrow that carries the wind. */
export const BASIC_ELEMENTS: Readonly<Record<BasicClass, ElementAttack>> = {
  mage: attack('solar', 0.25, 0.9),
  warrior: attack('solar', 0.2, 1.4),
  ranger: attack('gale', 0.35, 0.8),
};

export type EnemyAttackId = 'wisp' | 'golem' | 'warden' | 'eclipse' | 'husk' | 'vanguard' | 'archer' | 'flyer' | 'dummy';

/** Enemy attacks. Potency < 1 keeps the hero's statuses occasional and gentle. */
export const ENEMY_ELEMENTS: Readonly<Record<EnemyAttackId, ElementAttack>> = {
  // A cold marsh light.
  wisp: attack('frost', 0.5, 1.5),
  golem: attack('stone', 0, 4),
  // The Hollow Sun's own fire: its slam scorches.
  warden: attack('solar', 1, 7, 0.9),
  // Its eclipse beam, per 0.25 s tick against cover; `ECLIPSE_POWER` against other beams.
  eclipse: attack('void', 0, 2),
  husk: attack('aether', 0, 1),
  vanguard: attack('stone', 0, 2.5),
  archer: attack('aether', 0, 0.9),
  flyer: attack('tide', 0.6, 1),
  dummy: attack('aether', 0, 2),
};

/** The Warden's eclipse beam against a whole beam or orb thrown into it. */
export const ECLIPSE_POWER = 9;

/** One colour per element for chips, callouts and stand-in visuals (sRGB hex). */
export const ELEMENT_COLOR: Readonly<Record<ElementId, number>> = {
  solar: 0xff8a2e,
  tide: 0x2f9fd8,
  frost: 0xbdeeff,
  storm: 0xffe24a,
  gale: 0x9fe3b4,
  void: 0x9a5bff,
  stone: 0xb59a78,
  aether: 0xf4e9cf,
};

/**
 * The attack behind a hit-bus `source`, or null when it carries no element
 * (reaction arcs, wall splats, unknown sources). Basic attacks and combo steps
 * (`basic`) follow the class.
 */
export function attackOf(source: string, classId: string = 'mage'): ElementAttack | null {
  if (source === 'basic') return BASIC_ELEMENTS[classId as BasicClass] ?? BASIC_ELEMENTS.mage;
  return ART_ELEMENTS[source] ?? null;
}

/** Clash power of an attack at a charge ratio (0–1). */
export function powerOf(a: ElementAttack, charge = 0): number {
  return a.power + (a.chargePower ?? 0) * Math.min(1, Math.max(0, charge));
}
