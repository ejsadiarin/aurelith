/**
 * #82: two heroes against each other. Each one's skills see the other as an
 * `Enemy` in a manager of their own; that entry (the `Enemy.fighter` puppet) has
 * no body or thoughts, it stands for a hero who guards, evades and falls by the
 * hero's own rules.
 */
import type * as THREE from 'three';
import type { Enemy, HitWeight } from './Enemies';
import type { ElementAttack } from '../combat/elements/table';

/** What a blow, a throw and a hold do between fighters. The same for both. */
export const DUEL = {
  /** Skills are written against the health of the Hollow. */
  damage: 0.2,
  /** #210, #214: a skill that is right against a crowd of Hollow and too much against one hero: this share of it. */
  share: {
    basic: 0.5, zoltraak: 0.55, zolring: 0.7, zoltrain: 0.85, zolrain: 0.75, wardshock: 0.5,
    faultline: 0.5, cinderquake: 0.65, sunrend: 0.8,
    // #225: the water forms did twice what any other style did in measured duels. `tidal0` is the first form.
    tidal0: 0.55, tidal5: 0.55, tidal6: 0.45, tidal7: 0.6, tidal9: 0.45,
    stormpoints: 0.35, undertow: 0.85, skybolt: 0.94, icicle: 0.94, sunder: 0.85, verdict: 0.9,
    cyclone: 0.33, firestorm: 0.33, wildfire: 0.65, starfall: 0.8,
    waterprison: 0.6, frostbreak: 0.7, icespears: 0.75,
    crescendo: 0.5, wake: 0.4, windshear: 0.7, flashcut: 1.3, thunderstep: 1.15,
    lodestone: 0.8,
  } as Readonly<Record<string, number>>,
  /** Dawnmend between heroes gives back this share of what it does elsewhere. */
  mend: 0.5,
  /** #225: share of the Lodestone's pull that moves a fighter: one can run out of it, slowly. */
  stone: 0.65,
  /** What its hold leaves of a fighter's pace. */
  stoneSlow: 0.55,
  /** Share of a blow's shove and lift that moves a fighter. */
  push: 0.6,
  lift: 0.75,
  /** A blow that staggers at least this long (s) makes a fighter reel, for so much of it, at most `reelMost`. */
  reelFrom: 0.8,
  reel: 0.6,
  reelMost: 0.8,
  /** Held still at least this long (s) is a bind, not the look of a blow; it lasts at most `bindMost`. */
  bindFrom: 0.4,
  bindMost: 1.2,
  /** #210: nothing holds a hero longer than this at once, ice and water neither; the next hold is half as long, the third none (`StunGuard`). */
  heldMost: 1.2,
  /** A parried fighter stands open this long (s). */
  parried: 1.1,
  /** #259: whose blow was dodged perfectly moves at this pace for so long (s). The world and what has left their hand run on. */
  outpaced: { seconds: 0.6, pace: 0.3 },
} as const;

export interface FighterBlow {
  /** Before the duel's own scale. */
  amount: number;
  crit: boolean;
  source: string;
  weight: HitWeight;
  point: THREE.Vector3;
  /** What the blow carries, for the wards it meets. */
  attack: ElementAttack | null;
  /** The guards are past: its element takes hold; returns the damage it really does. */
  land(amount: number): number;
}

export interface Doing {
  /** `reel`: stunned or on the ground, `guard`: a guard is up, `evade`: a dodge under way. */
  phase: 'idle' | 'windup' | 'active' | 'recovery' | 'guard' | 'reel' | 'evade';
  id: string | null;
  /** Counts up with every action begun, so that two alike are told apart. */
  serial: number;
  /** Seconds until it lets go, while it winds up. */
  left: number;
}

export interface Fighter {
  /** Shown over the health of a marked one. */
  readonly name: string;
  readonly pos: THREE.Vector3;
  readonly facing: number;
  readonly alive: boolean;
  readonly hp: number;
  readonly maxHp: number;
  /** Height over the ground, and the speed of it. */
  readonly air: number;
  readonly airSpeed: number;
  /** What can be seen of what they are doing. The object is reused. */
  readonly doing: Doing;
  /** Resolve a blow; returns the damage that went through (0: guarded, evaded). */
  struck(blow: FighterBlow): number;
  /** Damage over time, as it is; never kills. */
  burned(amount: number, source: string): number;
  /** #220: does a shield of theirs (dome, wall, a guard that is up) stand across the way from a to b? */
  shielded(ax: number, az: number, bx: number, bz: number, radius: number): boolean;
  /** Shoved, drawn or carried by (dx, dz) metres. */
  moved(dx: number, dz: number): void;
  lifted(speed: number): void;
  /** Seconds it will really hold (0: it did not take). */
  held(seconds: number): number;
  /** Feet held for so long: no running, jumping or dashing. False: it did not take. */
  rooted(seconds: number): boolean;
  /** Movement multiplier of what lies on them. */
  slowed(factor: number, onIce: boolean): void;
  /** #259: a blow strikes everything `covers` says it does; whoever has just leapt out of that dodged it perfectly. */
  passes(covers: (x: number, y: number, z: number) => boolean): void;
  /** #259: the other one dodged perfectly: this one's body lags for a moment. */
  outpaced(): void;
}

export type FighterEnemy = Enemy & { fighter: Fighter };
