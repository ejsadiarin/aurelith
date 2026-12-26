import type { ActorKind } from '../game/Enemies';
import type { DummyType } from '../game/Dummy';
import type { RegionId } from '../world/regions';

/**
 * What a blow meets (#153): a hit sounds like the body, the wall or the ground
 * it lands on. Pure tables; `cues.ts` has a sound for each, `AudioBridge` plays it.
 */

/** What a body is made of. */
export type Body = 'bone' | 'armour' | 'stone' | 'spirit' | 'straw';
/** What the world is made of. */
export type Matter = 'stone' | 'wood' | 'leaf' | 'earth' | 'grass' | 'sand' | 'snow' | 'water' | 'ice';
/** Bodies that answer an edge, an axe, magic and an arrow each in their own way. */
export const HARD_BODIES: ReadonlySet<Body> = new Set<Body>(['armour', 'stone']);
/** How a weapon meets it: an edge, an axe head, a push of magic or a fist, an arrow. */
export type Touch = 'edge' | 'axe' | 'force' | 'arrow';

export const BODIES: readonly Body[] = ['bone', 'armour', 'stone', 'spirit', 'straw'];
export const MATTERS: readonly Matter[] = ['stone', 'wood', 'leaf', 'earth', 'grass', 'sand', 'snow', 'water', 'ice'];
export const TOUCHES: readonly Touch[] = ['edge', 'axe', 'force', 'arrow'];

const HOLLOW: Record<Exclude<ActorKind, 'dummy'>, Body> = { fighter: 'bone', husk: 'bone', archer: 'bone', golem: 'stone', warden: 'armour', wisp: 'spirit', flyer: 'spirit' };

export function bodyOf(target: { kind: ActorKind; elite?: boolean; dummy?: { type: DummyType } }): Body {
  if (target.kind === 'dummy') return target.dummy?.type === 'bulwark' ? 'armour' : 'straw';
  // The elite husk is the vanguard, in plate.
  return target.kind === 'husk' && target.elite ? 'armour' : HOLLOW[target.kind];
}

const TOUCH: Record<string, Touch> = { greataxe: 'axe', staff: 'force', wand: 'force', runehands: 'force', mage: 'force', bow: 'arrow', ranger: 'arrow' };
export const touchOf = (hand: string): Touch => TOUCH[hand] ?? 'edge';

/** The cue a body answers a weapon with. */
export function bodyCue(body: Body, hand: string, strong: boolean): string {
  return `body:${body}${HARD_BODIES.has(body) ? `:${touchOf(hand)}` : ''}${strong ? ':strong' : ''}`;
}

export interface GroundQuery {
  region: RegionId;
  /** Height of the ground, metres. */
  y: number;
  /** Up part of the ground's normal: 1 is flat. */
  up: number;
  /** Metres to the edge of the nearest path; under 0 is on it. */
  path: number;
  /** On a pier, a bridge, a floor above the terrain. */
  deck: boolean;
  /** A shore: a strip of sand along a pond or a brook. */
  shore: boolean;
  /** An authored stone floor (the Training Grounds). */
  paved: boolean;
}

/** The ground itself, water and ice aside. */
export function groundMatter(g: GroundQuery): Matter {
  if (g.deck) return 'wood';
  if (g.paved || g.up < 0.67 || g.region === 'mountains') return 'stone';
  // The rampart ring is rock where it rises; its passes stay meadow.
  if (g.region === 'sundered-spires' && g.y > 5) return 'stone';
  if (g.region === 'pale-steppe') return 'snow';
  if (g.region === 'beach' || g.shore) return 'sand';
  return g.path < 0 ? 'earth' : 'grass';
}

/** What a broken prop's own material sounds like. */
export function propMatter(material: 'wood' | 'leaf' | 'stone' | 'thatch' | 'earth'): Matter {
  return material === 'thatch' ? 'leaf' : material;
}

export type FootSurface = 'grass' | 'stone' | 'dirt' | 'wood';
const STEP: Record<Matter, FootSurface> = { stone: 'stone', ice: 'stone', wood: 'wood', leaf: 'grass', grass: 'grass', earth: 'dirt', sand: 'dirt', snow: 'dirt', water: 'dirt' };
export const footSurface = (matter: Matter): FootSurface => STEP[matter];
