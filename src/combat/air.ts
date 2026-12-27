import type { SpellId } from '../game/types';

/**
 * #216: fighting from the air. The jump stays as it is; the katana's Skyward
 * takes the hero up, and a few blade skills strike down from wherever they are.
 * Pure numbers and rules.
 */
export const SKYWARD = {
  tell: 0.09,
  /** Up `height` metres in `rise` seconds, slower and slower; `lean` off the upright the way WASD points (radians). */
  rise: 0.46,
  height: 4.4,
  lean: (10 * Math.PI) / 180,
  /** Hanging at the top (s). */
  hold: 0.34,
} as const;

export const AIR = {
  /** Skills struck from the air before the feet have to touch the ground. */
  strikes: 2,
  /** A dash from the air ends this far past the one it was aimed at (m), and goes at least `least`. */
  past: 1.3,
  least: 2.2,
  /** How far beside its line somebody is still meant by it (m). */
  beside: 1.6,
  /** Skyclap needs no leap from up there: its times shrink to this share. */
  quick: 0.5,
} as const;

const FROM_AIR: ReadonlySet<SpellId> = new Set<SpellId>(['skyward', 'flashcut', 'thunderstep', 'petal', 'skyclap', 'skybolt']);

/** May that blade skill be begun off the ground? `struck`: strikes since the feet last touched it, `risen`: Skyward was used since then. */
export function fromAir(art: SpellId, struck: number, risen: boolean): boolean {
  if (!FROM_AIR.has(art)) return false;
  return art === 'skyward' ? !risen : struck < AIR.strikes;
}

/** Can it be done from the air at all? */
export const strikesFromAir = (art: SpellId): boolean => FROM_AIR.has(art);

/** How far to the side the wind sets them, from foot to top (m). */
export const skywardDrift = (): number => Math.tan(SKYWARD.lean) * SKYWARD.height;
