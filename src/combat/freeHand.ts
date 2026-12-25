/**
 * Spells of the second weapon cast with the free hand (#176): the first weapon
 * stays in the right hand in a low guard, the left one lets go, casts and takes
 * hold again. Keys as in `swings`; the first `SECOND_DRAW` seconds are the
 * gathering, played while the skill is on its way, then the skill's own clock
 * (`ACTION_ANIMS`) runs on: windup, damage and cancel times are the same as
 * with the hands alone.
 *
 * Pure data: no three.js.
 */
import type { SpellId } from '../game/types';
import { SECOND_DRAW, type WeaponFamily } from '../game/builds';
import { ACTION_ANIMS, type ActionId } from './abilityAnims';
import { actionLength, type ActionAnim } from './AnimEvents';
import type { SwingKey, SwingSpec, V3 } from './swings';

type Gesture = 'throw' | 'push';

/** A left palm turned to the enemy, the fingers up. */
const PALM_D: V3 = [-1, 0.03, 0];
const PALM_F: V3 = [0, 0.96, 0.28];

/** What the left hand and the body do. Seconds from the key. */
const GESTURES: Record<Gesture, readonly Omit<SwingKey, 'r' | 'd'>[]> = {
  // Lodestone: gathered low at the hip, palm up, cast out from below, then the fingers draw it in.
  throw: [
    { t: 0, l: [0.17, -0.2, 0.24], ld: [0.5, 0.2, 0.85], lf: [-0.8, 0.1, 0.45], yaw: 6, lean: 4, drop: 0.03, aim: 0 },
    { t: 0.17, l: [0.28, -0.29, 0.06], ld: [0.9, 0.0, -0.3], lf: [0.25, -0.1, 0.95], yaw: 26, lean: 9, side: -3, drop: 0.09, z: -0.03 },
    { t: 0.25, l: [0.29, -0.28, 0.05], ld: [0.9, 0.0, -0.3], lf: [0.25, -0.05, 0.96], yaw: 29, lean: 9, side: -3, drop: 0.1, z: -0.03 },
    { t: 0.35, l: [0.1, 0.1, 0.6], ld: [0.95, 0.05, -0.1], lf: [0.02, 0.35, 0.93], yaw: -22, lean: 5, side: 0, drop: 0.07, z: 0.08, fl: [0.02, 0.24], aim: 0.8 },
    { t: 0.47, l: [0.1, 0.17, 0.58], ld: [0.93, 0.1, -0.1], lf: [0.02, 0.55, 0.83], yaw: -25, lean: 3, drop: 0.06, z: 0.08 },
    { t: 0.62, l: [0.13, 0.06, 0.45], ld: [0.9, 0.2, 0.0], lf: [-0.05, 0.6, 0.78], yaw: -16, lean: 3, drop: 0.05, z: 0.05, aim: 0.3 },
    { t: 0.81, l: [0.15, -0.15, 0.3], ld: [0.4, 0.5, 0.75], lf: [-0.75, 0.2, 0.55], yaw: -4, lean: 2, drop: 0.02, z: 0.01, fl: [0, 0.05], aim: 0 },
  ],
  // Recoil: the palm drawn back to the ribs against its own force, then the whole side behind it.
  push: [
    { t: 0, l: [0.16, -0.1, 0.27], ld: [-0.8, 0.45, 0.3], lf: [-0.2, 0.5, 0.84], yaw: 4, lean: 4, drop: 0.03, aim: 0 },
    { t: 0.17, l: [0.26, -0.05, 0.1], ld: [-0.96, 0.1, 0.25], lf: [0.05, 0.93, 0.35], yaw: 28, lean: 6, drop: 0.11, z: -0.05, fl: [0.02, 0.04], aim: 0.5 },
    { t: 0.385, l: [0.28, -0.05, 0.05], ld: [-0.96, 0.1, 0.25], lf: [0.05, 0.93, 0.35], yaw: 36, lean: 8, drop: 0.14, z: -0.07 },
    { t: 0.45, l: [0.06, 0.1, 0.62], ld: PALM_D, lf: PALM_F, yaw: -28, lean: 12, drop: 0.13, z: 0.13, fl: [0.02, 0.34], aim: 1 },
    { t: 0.52, l: [0.06, 0.13, 0.61], ld: PALM_D, lf: [0, 0.98, 0.2], yaw: -32, lean: 9, drop: 0.13, z: 0.14 },
    { t: 0.61, l: [0.07, 0.11, 0.6], ld: PALM_D, lf: PALM_F, yaw: -30, lean: 8, drop: 0.12, z: 0.13 },
    { t: 0.73, l: [0.1, 0.03, 0.5], ld: [-0.97, 0.15, 0.1], lf: [-0.05, 0.8, 0.6], yaw: -20, lean: 6, drop: 0.08, z: 0.09, fl: [0.01, 0.24], aim: 0.4 },
  ],
};

/** Where the weapon waits meanwhile: `near` as the left hand leaves it, `low` while the spell is cast. */
interface Hold { near: Pick<SwingKey, 'r' | 'd'>; low: Pick<SwingKey, 'r' | 'd'> }
const HOLDS: Partial<Record<WeaponFamily, Hold>> = {
  // The blade falls out to the side, its point low and clear of the arm that casts.
  katana: { near: { r: [-0.18, -0.24, 0.24], d: [-0.24, 0.42, 0.87] }, low: { r: [-0.34, -0.27, 0.05], d: [-0.62, -0.3, 0.72] } },
};

const CASTS: Partial<Record<SpellId, { gesture: Gesture; action: Exclude<ActionId, 'basic'> }>> = {
  lodestone: { gesture: 'throw', action: 'chains' },
  recoil: { gesture: 'push', action: 'gravity_repel' },
};

function build(first: WeaponFamily, hold: Hold, gesture: Gesture, action: Exclude<ActionId, 'basic'>): ActionAnim {
  const own = ACTION_ANIMS[action];
  const keys = GESTURES[gesture];
  const last = keys.length - 1;
  const swing: SwingSpec = {
    id: `free-${first}-${gesture}`,
    release: SECOND_DRAW + own.windup,
    active: own.active,
    left: 'own',
    shot: 'l',
    hands: { r: 'fist', l: 'open' },
    keys: keys.map((key, i) => ({ ...key, ...(i === 0 || i === last ? hold.near : hold.low) })),
  };
  // Only the look is its own: when it fires, holds and lets go is the skill's.
  const { windup, active, recovery, cancelableAfter, rootLock } = own;
  return { clip: 'Sword_Idle', layer: 'upper', windup, active, recovery, cancelableAfter, rootLock, swing, blend: 0.15, hand: 'l' };
}

/** The action the skill performs, and how the free hand plays it. */
export interface FreeHandCast {
  action: Exclude<ActionId, 'basic'>;
  anim: ActionAnim;
}

const built = new Map<string, FreeHandCast>();

/** How `art` of a second weapon is cast while `first` stays in the hand, or null where the weapons still change places. */
export function freeHandCast(first: WeaponFamily, second: WeaponFamily, art: SpellId): FreeHandCast | null {
  const cast = CASTS[art];
  const hold = HOLDS[first];
  if (second !== 'runehands' || !cast || !hold) return null;
  const key = `${first}:${art}`;
  let made = built.get(key);
  if (!made) built.set(key, (made = { action: cast.action, anim: build(first, hold, cast.gesture, cast.action) }));
  return made;
}

/** Seconds the whole gesture takes, the gathering included. */
export const freeHandLength = (anim: ActionAnim): number => SECOND_DRAW + actionLength(anim);
