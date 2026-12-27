/**
 * Skill-shot aim shapes (#31): one entry per art, read by the preview and by the
 * cast so the cast lands exactly where the preview showed. Pure data + math,
 * no Three.js: unit-tested in `tests/aimShapes.test.ts`.
 *
 * Geometry mirrors the casts in `CombatAbilities` / `TidalStance`; half-widths
 * are the `width` arguments of the hit queries.
 */
import { SHIELD } from '../combat/shield';
import { BOW } from '../combat/bow';
import { BLADES } from '../combat/blades';
import { HANDS } from '../combat/hands';
import { FAMILIES } from '../combat/families';
import { STONE } from '../combat/stone';
import { WIDE_SPELLS } from './builds';
import { TEMPEST } from '../combat/tempest';
import { ARCANE, fanHalf } from '../combat/arcane';
import { WARDS } from '../combat/wards';
import { FROST } from '../combat/frost';
import { TIDE } from '../combat/waters';
import type { SpellId } from './types';

/** Arts that aim. Cleave keeps its draw gesture, Reed Storm its held key (#83); the basic attack is click-driven. */
export type AimSpell = Exclude<SpellId, 'bolt' | 'cleave' | 'reed'>;
/** Hold-to-charge arts (#3, #25): the one canonical list. */
export type ChargeSpell = 'zoltraak' | 'rasengan' | 'thunder' | 'moonfang' | 'cannon' | 'dawnbringer' | 'gravity';

export const CHARGE_SPELLS: readonly ChargeSpell[] = ['zoltraak', 'rasengan', 'thunder', 'moonfang', 'cannon', 'dawnbringer', 'gravity'];

export function isChargeSpell(spell: string): spell is ChargeSpell {
  return (CHARGE_SPELLS as readonly string[]).includes(spell);
}

/** Seconds to a full charge. */
export const CHARGE_MAX: Record<ChargeSpell, number> = {
  rasengan: 2.35,
  zoltraak: 1.65,
  thunder: 2.1,
  moonfang: 1.2,
  cannon: 2.5,
  // #107: it gathers by itself once the Ultimate is paid.
  dawnbringer: 1.5,
  gravity: 2.5,
};

/** Ratio at which the charged version takes over (the meter's "ready" mark). */
export const CHARGE_THRESHOLD: Record<ChargeSpell, number> = {
  rasengan: 0.55,
  zoltraak: 0.55,
  thunder: 0.62,
  moonfang: 0.6,
  // Solar Cannon fires from 0.8 s of 2.5 s.
  cannon: 0.32,
  dawnbringer: 0.5,
  // #26: below this a tap is Repel; above it the hold is Collapse.
  gravity: 0.14,
};

/**
 * How far each aimed art reaches (#96), in metres along its path (placed arts:
 * the true 3D distance to the circle). `charged` is the full hold. The one
 * source: the shapes, the paths, the hit tests and the descriptions read it.
 */
export const SKILL_RANGE = {
  zoltraak: { short: 28, charged: 82 },
  beam: { short: 22, charged: 22 },
  purple: { short: 60, charged: 60 },
  zolgrand: { short: 70, charged: 70 },
  rasengan: { short: 17, charged: 17 },
  moonfang: { short: 60, charged: 90 },
  cannon: { short: 46, charged: 46 },
  gravity: { short: 42, charged: 42 },
  dawnbringer: { short: 55, charged: 55 },
  starfall: { short: 22, charged: 22 },
  thunder: { short: 28, charged: 28 },
  chains: { short: 24, charged: 24 },
  requiem: { short: 30, charged: 30 },
  bastion: { short: 18, charged: 18 },
  upheaval: { short: 18, charged: 18 },
  boulder: { short: 26, charged: 26 },
  chainbolt: { short: TEMPEST.chainbolt.range, charged: TEMPEST.chainbolt.range },
  stormcloud: { short: TEMPEST.stormcloud.range, charged: TEMPEST.stormcloud.range },
  cyclone: { short: TEMPEST.cyclone.range, charged: TEMPEST.cyclone.range },
  updraft: { short: TEMPEST.updraft.range, charged: TEMPEST.updraft.range },
  wildfire: { short: TEMPEST.wildfire.range, charged: TEMPEST.wildfire.range },
  lattice: { short: 12, charged: 12 },
  veil: { short: 12, charged: 12 },
  waterprison: { short: 20, charged: 20 },
  rainfall: { short: 22, charged: 22 },
  icespears: { short: 30, charged: 30 },
  glacier: { short: 18, charged: 18 },
  zolring: { short: ARCANE.zolring.range, charged: ARCANE.zolring.range },
  longshot: { short: BOW.longshot.length, charged: BOW.longshot.length },
  horizon: { short: BOW.horizon.length, charged: BOW.horizon.length },
} as const satisfies Partial<Record<SpellId, { short: number; charged: number }>>;

/** The range sentence appended to an art's description. */
export function rangeNote(spell: keyof typeof SKILL_RANGE): string {
  const r: { short: number; charged: number } = SKILL_RANGE[spell];
  return r.charged > r.short ? ` Range ${r.short} m, ${r.charged} m charged.` : ` Range ${r.short} m.`;
}

/** Hollow Purple's half width (m): the orb, what it hits and its preview. */
export const PURPLE_RADIUS = 5.6;

export type AimShape =
  /** Area at the cursor, clamped to `range`; `chargedRadius` once `chargeAt` is reached. */
  | { kind: 'circle'; radius: number; range: number; chargedRadius?: number; chargeAt?: number }
  /**
   * Line from the hero toward the cursor. `fixed` lines always run `length`;
   * otherwise the line ends at the cursor (clamped to `length`). Charge arts
   * switch to `chargedLength`/`chargedHalfWidth` at `chargeAt`, and the ghost
   * `reach` grows with the charge toward the charged length.
   */
  | {
      kind: 'line';
      length: number;
      halfWidth: number;
      fixed: boolean;
      chargedLength?: number;
      chargedHalfWidth?: number;
      chargeAt?: number;
    }
  /**
   * Travel arrow from the hero toward the cursor, `min`–`max` long. `blastRadius`
   * (+ `blastPerCharge` × charge) draws the landing circle.
   */
  | { kind: 'arrow'; min: number; max: number; halfWidth: number; blastRadius?: number; blastPerCharge?: number }
  /** #115: a fan from the hero toward the cursor, `half` radians to either side. */
  | { kind: 'fan'; length: number; half: number; /** Set: never more than this wide (m) at its end, and as long as the weapon's reach makes it. */ wide?: number }
  /** Ring around the hero; Frost Nova scales with the pilgrim's `novaScale`. */
  | { kind: 'self'; radius: number; scaleBy?: 'novaScale' }
  /** #77: a wall across the aim, `min`–`range` from the hero, or along a dragged line. */
  | { kind: 'wall'; width: number; min: number; range: number; halfWidth: number };

export interface AimEntry {
  shape: AimShape;
  /** School colour of the preview (linear hex). */
  color: number;
}

export const AIM_SHAPES: Record<AimSpell, AimEntry> = {
  starfall: { shape: { kind: 'circle', radius: 4.1, range: SKILL_RANGE.starfall.short }, color: 0xffcf7d },
  nova: { shape: { kind: 'self', radius: 6.1, scaleBy: 'novaScale' }, color: 0x8ef3e2 },
  beam: { shape: { kind: 'line', length: SKILL_RANGE.beam.short, halfWidth: 1.6, fixed: true }, color: 0xffd37d },
  mend: { shape: { kind: 'self', radius: 1.7 }, color: 0xa9f5c8 },
  step: { shape: { kind: 'arrow', min: 2.8, max: 6.6, halfWidth: 0.55 }, color: 0x9ff6e7 },
  zoltraak: {
    shape: {
      kind: 'line',
      length: SKILL_RANGE.zoltraak.short,
      halfWidth: 1.7,
      fixed: false,
      chargedLength: SKILL_RANGE.zoltraak.charged,
      chargedHalfWidth: 1.15,
      chargeAt: 0.55,
    },
    color: 0x8f96ff,
  },
  purple: { shape: { kind: 'line', length: SKILL_RANGE.purple.short, halfWidth: PURPLE_RADIUS, fixed: true }, color: 0xb071ff },
  rasengan: {
    shape: { kind: 'arrow', min: 0, max: SKILL_RANGE.rasengan.short, halfWidth: 0.5, blastRadius: 3.1, blastPerCharge: 4.1 },
    color: 0x7fc8ff,
  },
  breath: { shape: { kind: 'self', radius: 2.4 }, color: 0x7fe7f0 },
  thunder: {
    shape: { kind: 'circle', radius: 4, range: SKILL_RANGE.thunder.short, chargedRadius: 5.4, chargeAt: 0.62 },
    color: 0xbfe9ff,
  },
  // #25 Anime Arts I.
  moonfang: {
    shape: { kind: 'line', length: SKILL_RANGE.moonfang.short, halfWidth: 1.6, fixed: true, chargedLength: SKILL_RANGE.moonfang.charged, chargedHalfWidth: 3.4, chargeAt: 0.6 },
    color: 0xfff0cc,
  },
  hundredfold: { shape: { kind: 'self', radius: 25 }, color: 0x9ff6e7 },
  corona: { shape: { kind: 'self', radius: 2.2 }, color: 0xff4a5e },
  cannon: { shape: { kind: 'line', length: SKILL_RANGE.cannon.short, halfWidth: 1.5, fixed: false }, color: 0xffd36b },
  dawnbringer: {
    shape: { kind: 'arrow', min: 6, max: SKILL_RANGE.dawnbringer.short, halfWidth: 1.2, blastRadius: 13, blastPerCharge: 5 },
    color: 0xfff0c2,
  },
  // #26 Anime Arts II.
  chains: { shape: { kind: 'circle', radius: 9, range: SKILL_RANGE.chains.short }, color: 0xffd36b },
  gravity: { shape: { kind: 'line', length: SKILL_RANGE.gravity.short, halfWidth: 3, fixed: true }, color: 0xb99cff },
  sanctum: { shape: { kind: 'self', radius: 30 }, color: 0xffd36b },
  requiem: { shape: { kind: 'circle', radius: 12.5, range: SKILL_RANGE.requiem.short }, color: 0xfff6da },
  // #77.
  bastion: { shape: { kind: 'wall', width: 12.6, min: 3.4, range: SKILL_RANGE.bastion.short, halfWidth: 0.55 }, color: 0xe0b77a },
  // #83: blade skills (reach and widths from `BLADES`).
  flashcut: { shape: { kind: 'arrow', min: BLADES.flashcut.length, max: BLADES.flashcut.length, halfWidth: BLADES.flashcut.halfWidth }, color: 0xe8edf2 },
  stillwater: { shape: { kind: 'self', radius: BLADES.stillwater.zone }, color: 0xc9dbe4 },
  petal: { shape: { kind: 'circle', radius: BLADES.petal.radius, range: BLADES.petal.range }, color: 0xf6c3d2 },
  shieldrush: { shape: { kind: 'arrow', min: BLADES.shieldrush.length, max: BLADES.shieldrush.length, halfWidth: BLADES.shieldrush.halfWidth }, color: 0xf0d9a8 },
  oath: { shape: { kind: 'self', radius: 2.2 }, color: 0xf0d9a8 },
  sunder: { shape: { kind: 'line', length: BLADES.sunder.length, halfWidth: BLADES.sunder.halfWidth, fixed: true }, color: 0xe0b77a },
  rally: { shape: { kind: 'self', radius: 2.2 }, color: 0xffe2a0 },
  // #97: guards fire on the key; nothing to aim.
  parry: { shape: { kind: 'self', radius: 1.6 }, color: 0xe8edf2 },
  mirror: { shape: { kind: 'self', radius: 1.6 }, color: 0xe8d8a8 },
  tower: { shape: { kind: 'self', radius: 1.8 }, color: 0xf0d9a8 },
  // #101.
  upheaval: { shape: { kind: 'circle', radius: STONE.upheaval.radius, range: SKILL_RANGE.upheaval.short }, color: 0xe0b77a },
  boulder: { shape: { kind: 'arrow', min: 3, max: SKILL_RANGE.boulder.short, halfWidth: STONE.boulder.radius, blastRadius: STONE.boulder.blast }, color: 0xe0b77a },
  faultline: { shape: { kind: 'line', length: STONE.faultline.length, halfWidth: STONE.faultline.halfWidth, fixed: true }, color: 0xe0b77a },
  stonebreaker: { shape: { kind: 'line', length: STONE.stonebreaker.reach + STONE.stonebreaker.shards, halfWidth: STONE.stonebreaker.halfWidth, fixed: true }, color: 0xe0b77a },
  chainbolt: { shape: { kind: 'circle', radius: TEMPEST.chainbolt.seek, range: TEMPEST.chainbolt.range }, color: 0xbfe9ff },
  stormcloud: { shape: { kind: 'circle', radius: TEMPEST.stormcloud.radius, range: TEMPEST.stormcloud.range }, color: 0xbfe9ff },
  cyclone: { shape: { kind: 'line', length: TEMPEST.cyclone.range, halfWidth: TEMPEST.cyclone.core, fixed: true }, color: 0xc9f0e6 },
  updraft: { shape: { kind: 'circle', radius: TEMPEST.updraft.radius, range: TEMPEST.updraft.range }, color: 0xc9f0e6 },
  wildfire: { shape: { kind: 'circle', radius: TEMPEST.wildfire.radius, range: TEMPEST.wildfire.range }, color: 0xffb060 },
  // #83, #101: the spear.
  undertow: { shape: { kind: 'line', length: FAMILIES.undertow.length, halfWidth: FAMILIES.undertow.halfWidth, fixed: true }, color: 0x7fd4ea },
  icicle: { shape: { kind: 'line', length: FAMILIES.icicle.reach, halfWidth: FAMILIES.icicle.halfWidth, fixed: true }, color: 0xbfe6ff },
  skybolt: { shape: { kind: 'arrow', min: 3, max: FAMILIES.skybolt.range, halfWidth: 0.35, blastRadius: FAMILIES.skybolt.radius }, color: 0xbfe9ff },
  heron: { shape: { kind: 'circle', radius: 1.8, range: FAMILIES.heron.range }, color: 0xe8edf2 },
  windshear: { shape: { kind: 'line', length: FAMILIES.windshear.length, halfWidth: FAMILIES.windshear.halfWidth, fixed: true }, color: 0xbfe9cf },
  emberbrand: { shape: { kind: 'self', radius: 2 }, color: 0xff9a4a },
  thunderstep: { shape: { kind: 'arrow', min: FAMILIES.thunderstep.length, max: FAMILIES.thunderstep.length, halfWidth: FAMILIES.thunderstep.halfWidth }, color: 0xbfe9ff },
  crescendo: { shape: { kind: 'self', radius: FAMILIES.crescendo.range }, color: 0xe8edf2 },
  sunfall: { shape: { kind: 'circle', radius: FAMILIES.sunfall.radius, range: FAMILIES.sunfall.range }, color: 0xffb35a },
  eclipsecut: { shape: { kind: 'line', length: FAMILIES.eclipsecut.length, halfWidth: FAMILIES.eclipsecut.halfWidth, fixed: true }, color: 0x9a6bd8 },
  noon: { shape: { kind: 'self', radius: 2.2 }, color: 0xffd27a },
  winteredge: { shape: { kind: 'line', length: FAMILIES.winteredge.range, halfWidth: 2.2, fixed: true }, color: 0xbfe6ff },
  // #104.
  lattice: { shape: { kind: 'wall', width: WARDS.lattice.width, min: 2.2, range: SKILL_RANGE.lattice.short, halfWidth: 0.3 }, color: 0xdcebff },
  cloister: { shape: { kind: 'self', radius: WARDS.cloister.radius }, color: 0xdcebff },
  veil: { shape: { kind: 'wall', width: WARDS.veil.width, min: 2.2, range: SKILL_RANGE.veil.short, halfWidth: 0.5 }, color: 0x5fd0ff },
  rime: { shape: { kind: 'self', radius: WARDS.rime.ground }, color: 0xa8e4ff },
  galewheel: { shape: { kind: 'self', radius: WARDS.galewheel.radius }, color: 0x9affd0 },
  // #101 Tide.
  riptide: { shape: { kind: 'line', length: TIDE.riptide.length, halfWidth: 3.6, fixed: true }, color: 0x5fd2ff },
  waterprison: { shape: { kind: 'circle', radius: TIDE.prison.radius, range: SKILL_RANGE.waterprison.short }, color: 0x5fd2ff },
  rainfall: { shape: { kind: 'circle', radius: TIDE.rainfall.radius, range: SKILL_RANGE.rainfall.short }, color: 0x5fd2ff },
  frostbreak: { shape: { kind: 'line', length: FROST.frostbreak.length, halfWidth: FROST.frostbreak.halfWidth, fixed: true }, color: 0xa9dcff },
  icespears: { shape: { kind: 'arrow', min: 4, max: SKILL_RANGE.icespears.short, halfWidth: 0.4 }, color: 0xa9dcff },
  glacier: { shape: { kind: 'wall', width: FROST.glacier.width, min: 3.4, range: SKILL_RANGE.glacier.short, halfWidth: 0.75 }, color: 0xa9dcff },
  // #107: the water forms (reaches as in `TidalStance.castTide`).
  tide1: { shape: { kind: 'line', length: 9.4, halfWidth: 4.2, fixed: true }, color: 0x7fe7f0 },
  tide2: { shape: { kind: 'self', radius: 5.5 }, color: 0x7fe7f0 },
  tide3: { shape: { kind: 'line', length: 8.2, halfWidth: 3.2, fixed: true }, color: 0x7fe7f0 },
  tide4: { shape: { kind: 'line', length: 10.5, halfWidth: 1.4, fixed: true }, color: 0x7fe7f0 },
  tide5: { shape: { kind: 'self', radius: 6.8 }, color: 0x7fe7f0 },
  tide6: { shape: { kind: 'self', radius: 6.4 }, color: 0x7fe7f0 },
  tide7: { shape: { kind: 'line', length: 15, halfWidth: 1.1, fixed: true }, color: 0x7fe7f0 },
  tide8: { shape: { kind: 'circle', radius: 4.8, range: 17 }, color: 0x7fe7f0 },
  tide9: { shape: { kind: 'self', radius: 8.4 }, color: 0x7fe7f0 },
  tide10: { shape: { kind: 'circle', radius: 6, range: 16 }, color: 0x7fe7f0 },
  tide11: { shape: { kind: 'self', radius: 9 }, color: 0x7fe7f0 },
  // #110, #111, #112.
  sunrend: { shape: { kind: 'fan', length: FAMILIES.sunrend.length, half: FAMILIES.sunrend.half }, color: 0xffa04a },
  cinderquake: { shape: { kind: 'self', radius: FAMILIES.cinderquake.reach }, color: 0xff8a3a },
  dayarc: { shape: { kind: 'arrow', min: FAMILIES.dayarc.least, max: FAMILIES.dayarc.range, halfWidth: FAMILIES.dayarc.halfWidth }, color: 0xffb35a },
  unbowed: { shape: { kind: 'self', radius: FAMILIES.unbowed.radius }, color: 0xffd27a },
  risingsun: { shape: { kind: 'arrow', min: 6, max: 45, halfWidth: 1.6, blastRadius: 18 }, color: 0xffb040 },
  galedraw: { shape: { kind: 'line', length: FAMILIES.galedraw.length, halfWidth: FAMILIES.galedraw.halfWidth, fixed: true }, color: 0xc9f0e6 },
  skyclap: { shape: { kind: 'circle', radius: FAMILIES.skyclap.radius, range: FAMILIES.skyclap.range }, color: 0xffe98a },
  stormlance: { shape: { kind: 'line', length: FAMILIES.stormlance.length, halfWidth: FAMILIES.stormlance.halfWidth, fixed: true }, color: 0xbfe9ff },
  zoltrain: { shape: { kind: 'fan', length: ARCANE.zoltrain.range, half: ARCANE.zoltrain.half, wide: ARCANE.zoltrain.wide }, color: 0x8f96ff },
  zolrain: { shape: { kind: 'circle', radius: 5, range: 40 }, color: 0x8f96ff },
  zolring: { shape: { kind: 'circle', radius: ARCANE.zolring.radius, range: ARCANE.zolring.range }, color: 0x8f96ff },
  zolgrand: { shape: { kind: 'line', length: SKILL_RANGE.zolgrand.short, halfWidth: 2.5, fixed: true }, color: 0x8f96ff },
  // #113.
  silence: { shape: { kind: 'self', radius: FAMILIES.silence.range }, color: 0xffe98a },
  stormpoints: { shape: { kind: 'line', length: FAMILIES.stormpoints.range, halfWidth: 0.9, fixed: true }, color: 0xbfe0ff },
  swallow: { shape: { kind: 'arrow', min: FAMILIES.swallow.length, max: FAMILIES.swallow.length, halfWidth: 0.7 }, color: 0xdfe6ff },
  wake: { shape: { kind: 'arrow', min: FAMILIES.wake.length, max: FAMILIES.wake.length, halfWidth: FAMILIES.wake.halfWidth }, color: 0xc9b4ff },
  hallow: { shape: { kind: 'self', radius: FAMILIES.hallow.radius }, color: 0xffdf8a },
  verdict: { shape: { kind: 'circle', radius: FAMILIES.verdict.radius, range: FAMILIES.verdict.range }, color: 0xffdf8a },
  elsewhere: { shape: { kind: 'circle', radius: 1, range: HANDS.elsewhere.range }, color: 0x7fbcff },
  lodestone: { shape: { kind: 'circle', radius: HANDS.lodestone.radius, range: HANDS.lodestone.range }, color: 0x5aa6ff },
  recoil: { shape: { kind: 'fan', length: HANDS.recoil.length, half: HANDS.recoil.half }, color: 0xff7a66 },
  // #218: the bow.
  longshot: { shape: { kind: 'line', length: BOW.longshot.length, halfWidth: BOW.longshot.halfWidth, fixed: true }, color: 0xc9f0e6 },
  fivefold: { shape: { kind: 'fan', length: BOW.fivefold.length, half: BOW.fivefold.half }, color: 0xc9f0e6 },
  arrowfall: { shape: { kind: 'circle', radius: BOW.arrowfall.radius, range: BOW.arrowfall.range }, color: 0xc9f0e6 },
  partingshot: { shape: { kind: 'self', radius: BOW.partingshot.radius }, color: 0xc9f0e6 },
  homeward: { shape: { kind: 'self', radius: 2.2 }, color: 0xc9f0e6 },
  tailwind: { shape: { kind: 'self', radius: 2.2 }, color: 0xc9f0e6 },
  sunwheel: { shape: { kind: 'arrow', min: SHIELD.sunwheel.least, max: SHIELD.sunwheel.range, halfWidth: SHIELD.sunwheel.halfWidth }, color: 0xf0d9a8 },
  toll: { shape: { kind: 'self', radius: SHIELD.toll.radius }, color: 0xf0d9a8 },
  breakwater: { shape: { kind: 'self', radius: FAMILIES.breakwater.radius }, color: 0x9fdcff },
  featherstep: { shape: { kind: 'self', radius: 1.2 }, color: 0xc9f0e6 },
  ebb: { shape: { kind: 'self', radius: 1.2 }, color: 0xc9f0e6 },
  skyward: { shape: { kind: 'self', radius: 1.6 }, color: 0xc9f0e6 },
  horizon: { shape: { kind: 'line', length: BOW.horizon.length, halfWidth: BOW.horizon.halfWidth, fixed: true }, color: 0xc9f0e6 },
};

export function isAimSpell(spell: SpellId): spell is AimSpell {
  return spell in AIM_SHAPES;
}

export interface AimInput {
  heroX: number;
  heroZ: number;
  /** Hero facing (radians, atan2(x, z)) used when there is no cursor. */
  facing: number;
  /** Cursor on the ground, or null when the pointer is off the world. */
  cursorX: number | null;
  cursorZ: number | null;
  /** Hero feet and cursor height (#96): placed arts are limited by 3D distance. */
  heroY?: number;
  cursorY?: number | null;
  /** Charge ratio 0–1 (0 for uncharged arts). */
  ratio: number;
  novaScale: number;
  /** #120: the staff's wider blasts and longer reach (1 = plain). */
  area?: number;
  reach?: number;
}

export interface AimResult {
  kind: AimShape['kind'];
  /** Where the cast lands: circle centre, line end, arrow tip, or the hero. */
  pointX: number;
  pointZ: number;
  dirX: number;
  dirZ: number;
  /** Solid travel length (line/arrow), 0 otherwise. */
  length: number;
  /** Ghost extent shown ahead of the solid line while charging (≥ length). */
  reach: number;
  halfWidth: number;
  /** Area radius (circle, self, arrow blast), 0 when none. */
  radius: number;
  /** Half the angle of a fan (radians), 0 when it is no fan. */
  fan: number;
  /** How far the art reaches from the hero: the ring drawn round them, 0 when none. */
  range: number;
  /** True when the cursor was beyond range and the point was pulled in. */
  clamped: boolean;
  /** Charge arts past their threshold. */
  charged: boolean;
}

export function createAimResult(): AimResult {
  return {
    kind: 'circle',
    pointX: 0,
    pointZ: 0,
    dirX: 0,
    dirZ: 1,
    length: 0,
    reach: 0,
    halfWidth: 0,
    radius: 0,
    fan: 0,
    range: 0,
    clamped: false,
    charged: false,
  };
}

/** The horizontal reach left of a 3D `range` with `dy` metres between hero and target. */
export function flatRange(range: number, dy: number): number {
  return Math.sqrt(Math.max(0, range * range - dy * dy));
}

/** Default aim distance in front of the hero when the cursor is off the world. */
const FALLBACK_DISTANCE = 7;

/**
 * Resolve an aim shape against the hero and cursor into `out` (no allocation).
 * The same result feeds the preview and the cast.
 */
export function resolveAim(spell: AimSpell, input: AimInput, out: AimResult): AimResult {
  const shape = AIM_SHAPES[spell].shape;
  let cx = input.cursorX;
  let cz = input.cursorZ;
  if (cx === null || cz === null) {
    cx = input.heroX + Math.sin(input.facing) * FALLBACK_DISTANCE;
    cz = input.heroZ + Math.cos(input.facing) * FALLBACK_DISTANCE;
  }
  let dx = cx - input.heroX;
  let dz = cz - input.heroZ;
  let distance = Math.hypot(dx, dz);
  if (distance < 0.05) {
    dx = Math.sin(input.facing);
    dz = Math.cos(input.facing);
    distance = 0;
  } else {
    dx /= distance;
    dz /= distance;
  }
  out.kind = shape.kind;
  out.dirX = dx;
  out.dirZ = dz;
  out.length = 0;
  out.reach = 0;
  out.halfWidth = 0;
  out.radius = 0;
  out.fan = 0;
  out.range = 0;
  out.clamped = false;
  out.charged = false;
  const ratio = Math.min(1, Math.max(0, input.ratio));
  const dy = input.cursorY === null || input.cursorY === undefined ? 0 : (input.heroY ?? input.cursorY) - input.cursorY;

  switch (shape.kind) {
    case 'circle': {
      const flat = flatRange(shape.range * (input.reach ?? 1), dy);
      const reach = Math.min(distance, flat);
      out.clamped = distance > flat;
      out.pointX = input.heroX + dx * reach;
      out.pointZ = input.heroZ + dz * reach;
      out.charged = shape.chargeAt !== undefined && ratio >= shape.chargeAt;
      out.radius = out.charged && shape.chargedRadius !== undefined ? shape.chargedRadius : shape.radius;
      if (WIDE_SPELLS.has(spell)) out.radius *= input.area ?? 1;
      // The ring on the ground: what is left of the range at this height.
      out.range = flat;
      return out;
    }
    case 'line': {
      const chargeAt = shape.chargeAt ?? Infinity;
      out.charged = ratio >= chargeAt;
      const full = out.charged && shape.chargedLength !== undefined ? shape.chargedLength : shape.length;
      out.halfWidth = out.charged && shape.chargedHalfWidth !== undefined ? shape.chargedHalfWidth : shape.halfWidth;
      out.length = shape.fixed || out.charged ? full : Math.min(distance, full);
      out.clamped = !shape.fixed && !out.charged && distance > full;
      // The ghost grows from the tap length toward the charged length as the charge builds.
      out.reach =
        shape.chargedLength !== undefined && Number.isFinite(chargeAt)
          ? out.charged
            ? shape.chargedLength
            : Math.max(out.length, shape.length + (shape.chargedLength - shape.length) * (ratio / chargeAt))
          : out.length;
      out.pointX = input.heroX + dx * out.length;
      out.pointZ = input.heroZ + dz * out.length;
      // A long shot's ring grows with its charge.
      out.range = shape.chargedLength !== undefined ? Math.max(shape.length, out.reach) : full;
      return out;
    }
    case 'arrow': {
      const travel = Math.min(shape.max, Math.max(shape.min, distance));
      out.clamped = distance > shape.max;
      out.length = travel;
      out.reach = travel;
      out.halfWidth = shape.halfWidth;
      out.pointX = input.heroX + dx * travel;
      out.pointZ = input.heroZ + dz * travel;
      out.radius = shape.blastRadius !== undefined ? shape.blastRadius + (shape.blastPerCharge ?? 0) * ratio : 0;
      out.range = shape.max;
      return out;
    }
    case 'wall': {
      const flat = flatRange(shape.range, dy);
      const reach = Math.min(flat, Math.max(shape.min, distance));
      out.clamped = distance > flat;
      out.pointX = input.heroX + dx * reach;
      out.pointZ = input.heroZ + dz * reach;
      out.length = shape.width;
      out.reach = shape.width;
      out.halfWidth = shape.halfWidth;
      out.range = flat;
      return out;
    }
    case 'fan': {
      let length = shape.length;
      out.fan = shape.half;
      if (shape.wide !== undefined) {
        length = shape.length * (input.reach ?? 1);
        out.range = length;
        out.fan = fanHalf(length, shape.half, shape.wide);
      }
      out.pointX = input.heroX + dx * length;
      out.pointZ = input.heroZ + dz * length;
      out.radius = length;
      return out;
    }
    case 'self': {
      out.pointX = input.heroX;
      out.pointZ = input.heroZ;
      out.radius = shape.radius * (shape.scaleBy === 'novaScale' ? input.novaScale : 1) * (WIDE_SPELLS.has(spell) ? (input.area ?? 1) : 1);
      return out;
    }
  }
}

/** #77: where a wall stands: its middle, which way it faces (away from the hero) and how wide it is. */
export interface WallPlan {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  width: number;
}

/** A drag shorter than this is a click (m). */
export const WALL_DRAG_MIN = 1.6;
export const WALL_WIDTH_MAX = 16;

/**
 * Bastion's wall for an aimed point, or along a line dragged from (ax, az) to
 * (bx, bz). The preview and the cast both read this.
 */
export function wallPlan(heroX: number, heroZ: number, pointX: number, pointZ: number, line: { ax: number; az: number; bx: number; bz: number } | null, out: WallPlan, spell: AimSpell = 'bastion'): WallPlan {
  const own = AIM_SHAPES[spell].shape;
  const shape = (own.kind === 'wall' ? own : AIM_SHAPES.bastion.shape) as Extract<AimShape, { kind: 'wall' }>;
  if (line) {
    const lx = line.bx - line.ax;
    const lz = line.bz - line.az;
    const length = Math.hypot(lx, lz);
    if (length >= WALL_DRAG_MIN) {
      const width = Math.min(WALL_WIDTH_MAX, Math.max(3.6, length));
      // It starts where the drag did.
      const mx = line.ax + (lx / length) * (width / 2);
      const mz = line.az + (lz / length) * (width / 2);
      const side = lz * (mx - heroX) - lx * (mz - heroZ) >= 0 ? 1 : -1;
      out.x = mx;
      out.z = mz;
      out.dirX = (lz / length) * side;
      out.dirZ = (-lx / length) * side;
      out.width = width;
      return out;
    }
  }
  const dx = pointX - heroX;
  const dz = pointZ - heroZ;
  const d = Math.hypot(dx, dz) || 1;
  const reach = Math.min(shape.range, Math.max(shape.min, d));
  out.x = heroX + (dx / d) * reach;
  out.z = heroZ + (dz / d) * reach;
  out.dirX = dx / d;
  out.dirZ = dz / d;
  out.width = shape.width;
  return out;
}

/** Shorten an arrow's travel to `fraction` (0–1) of its length, e.g. a wall hit. */
export function clipAim(out: AimResult, heroX: number, heroZ: number, fraction: number): void {
  const f = Math.min(1, Math.max(0, fraction));
  if (f >= 1) return;
  out.length *= f;
  out.reach = Math.max(out.length, out.reach * f);
  out.pointX = heroX + out.dirX * out.length;
  out.pointZ = heroZ + out.dirZ * out.length;
}

// ---- flight paths (#62) ------------------------------------------------------
// One path per art, used by the preview, the VFX and the hit test alike.

export interface PathPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * A point on a beam from `from` to `to` at t (0–1), bowed sideways (in the
 * ground plane, left of the travel direction for bend > 0) by `4t(1−t)·bend`,
 * so the offset peaks at `bend` halfway and the beam still ends on `to`.
 */
export function beamPoint(from: PathPoint, to: PathPoint, bend: number, t: number, out: PathPoint): PathPoint {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  const k = len > 1e-4 ? (4 * t * (1 - t) * bend) / len : 0;
  out.x = from.x + dx * t - dz * k;
  out.y = from.y + (to.y - from.y) * t;
  out.z = from.z + dz * t + dx * k;
  return out;
}

/** Rasengan travel easing: fast out of the hand, settling onto the target. */
export function orbTravel(u: number): number {
  const c = Math.min(1, Math.max(0, u));
  return 1 - (1 - c) * (1 - c);
}

/** The Rasengan's small upward bow (m) over a throw of `distance` metres. */
export function rasenganLift(distance: number): number {
  return 0.22 * Math.min(1, distance * 0.03);
}

/**
 * The Rasengan orb at flight fraction u (0–1, time): eased along the line from
 * the hand down to the target, lifted by a sine bow. The VFX moves the orb with
 * this and the preview draws it.
 */
export function rasenganPoint(from: PathPoint, to: PathPoint, u: number, out: PathPoint): PathPoint {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const travel = orbTravel(u);
  const lift = rasenganLift(Math.sqrt(dx * dx + dy * dy + dz * dz)) * Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
  out.x = from.x + dx * travel;
  out.y = from.y + dy * travel + lift;
  out.z = from.z + dz * travel;
  return out;
}

/**
 * Where the hand will be when the art releases toward `(aimX, aimZ)`: the hand
 * offset now (`hand` − hero), turned from the body's current yaw to the yaw the
 * cast will face. Keeps the preview's start on the hand that actually throws.
 */
export function releasePoint(
  heroX: number,
  heroZ: number,
  hand: PathPoint,
  bodyYaw: number,
  aimX: number,
  aimZ: number,
  out: PathPoint,
): PathPoint {
  const dx = aimX - heroX;
  const dz = aimZ - heroZ;
  const yaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : bodyYaw;
  const turn = yaw - bodyYaw;
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const ox = hand.x - heroX;
  const oz = hand.z - heroZ;
  // Yaw atan2(x, z) turns +z toward +x: rotate the offset by `turn` the same way.
  out.x = heroX + ox * c + oz * s;
  out.y = hand.y;
  out.z = heroZ - ox * s + oz * c;
  return out;
}
