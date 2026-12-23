/**
 * Shared vocabulary of the element rules (#77). Pure data, no Three.js: the
 * rules must stay a function of (state, event) so a server could run them.
 */

/** `stone` is Bastion's; `aether` is unaligned force (blades, Zoltraak's cousins): it never reacts. */
export type ElementId = 'solar' | 'tide' | 'frost' | 'storm' | 'gale' | 'void' | 'stone' | 'aether';

export const ELEMENT_IDS: readonly ElementId[] = ['solar', 'tide', 'frost', 'storm', 'gale', 'void', 'stone', 'aether'];

/** Who fights for whom. The hero is `dawn`, the Hollow are `hollow`. */
export type TeamId = 'dawn' | 'hollow';

/** Whoever made a surface, wall, projectile or status: `HERO_OWNER`, or an enemy's id (≥ 1). */
export type OwnerId = number;
export const HERO_OWNER: OwnerId = 0;

export type StatusId = 'burning' | 'soaked' | 'chilled' | 'frozen' | 'charged';
export const STATUS_IDS: readonly StatusId[] = ['burning', 'soaked', 'chilled', 'frozen', 'charged'];

/**
 * - steam: fire met water (either order); both go, a cloud hides what is behind it
 * - freeze: cold met water; the target is held, or the ground turns to ice
 * - shatter: a heavy blow broke a frozen target
 * - conduct: lightning on a soaked target arcs to the soaked ones around it
 * - discharge: a solid blow on a charged target lets one arc go
 * - spread: wind carried fire to its neighbours
 * - melt: fire on ice or a chilled target leaves water
 * - disperse: wind tore a cloud open and carried it off
 * - smother: earth or a raised wall buried what lay there
 * - erase: void swallowed a surface
 * - firestorm / waterspout: a column of wind took up the fire or the water it crossed (#101)
 * - shock: lightning went into a pool and through all of it (#101)
 * - electrify: lightning stays in a barrier or a veil and jumps to whoever touches it (#104)
 * - splinter: stone broke a barrier of light
 * - gather: a wind took up the fire, water or ice it passed over, and carries it
 */
export type ReactionId = 'steam' | 'freeze' | 'shatter' | 'conduct' | 'discharge' | 'spread' | 'melt' | 'disperse' | 'smother' | 'erase' | 'electrify' | 'splinter' | 'gather' | 'firestorm' | 'waterspout' | 'shock';
export const REACTION_IDS: readonly ReactionId[] = ['steam', 'freeze', 'shatter', 'conduct', 'discharge', 'spread', 'melt', 'disperse', 'smother', 'erase', 'electrify', 'splinter', 'gather', 'firestorm', 'waterspout', 'shock'];

/**
 * - burst: equals met, both are gone
 * - overpower: the stronger flew on, weakened
 * - react: an elemental pair met (`onReaction` says which reaction); the winner may fly on
 * - blocked: a wall stopped it
 * - breach: it broke the wall and flew on, weakened
 */
export type ClashOutcome = 'burst' | 'overpower' | 'react' | 'blocked' | 'breach';

/** Same four steps as the game's `HitWeight` (kept here so the rules import nothing). */
export type BlowWeight = 'light' | 'medium' | 'heavy' | 'cataclysm';

export function isHeavy(weight: BlowWeight): boolean {
  return weight === 'heavy' || weight === 'cataclysm';
}
