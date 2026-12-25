/**
 * The guard skills' numbers and rules (#97, docs/COMBAT_DESIGN.md §4): Parry,
 * Rune Mirror and Tower Guard. Right click only turns the camera; defence is a
 * slotted skill that costs a place on the bar. Pure and clock-free: callers
 * pass the time, so a server or a Rival (#82) can run the same rules.
 */
export type GuardSkillId = 'parry' | 'mirror' | 'tower';

export const GUARDS = {
  parry: {
    cost: 16,
    cooldown: 4,
    /** A blow landing this soon after the blade goes up is turned (s). */
    window: 0.18,
    /** Mistimed: this long without a guard, an evade or an attack (s). */
    open: 0.4,
    /** Timed: shares of the Focus cost and of the cooldown that come back. */
    focusBack: 0.5,
    cooldownBack: 0.75,
    speedOpen: 0.3,
  },
  mirror: {
    cost: 22,
    cooldown: 7,
    /** The pane stands this long (s). */
    window: 0.5,
    /** A returned shot, in spell power. */
    damage: 1.6,
    /** How long whoever it answers is stunned (s), and the push. */
    stun: 1.2,
    push: 0.6,
    /** The returned shot (m/s). */
    speed: 34,
  },
  tower: {
    cost: 8,
    cooldown: 6,
    /** Held at most, and at least (s). */
    max: 2.5,
    least: 0.3,
    /** Blows this soon after it goes up stagger and cost nothing (s). */
    perfect: 0.15,
    /** Focus each blocked blow costs. */
    blow: 7,
    heavy: 16,
    /** A heavy blow drives the hero back (m). */
    push: 1.1,
    /** Share of walking speed, and how fast the shield turns (rad/s). */
    speed: 0.35,
    turn: 4,
  },
} as const;

export function isGuardSkill(id: string): id is GuardSkillId {
  return id === 'parry' || id === 'mirror' || id === 'tower';
}

export type ParryPhase = 'window' | 'open' | 'done';

/** Where a parry raised `since` seconds ago stands, if nothing landed. */
export function parryPhase(since: number): ParryPhase {
  if (since <= GUARDS.parry.window + 1e-6) return 'window';
  return since <= GUARDS.parry.window + GUARDS.parry.open + 1e-6 ? 'open' : 'done';
}

export function mirrorUp(since: number): boolean {
  return since >= 0 && since <= GUARDS.mirror.window + 1e-6;
}

/** What a timed parry gives back, from its Focus cost and the cooldown left. */
export function parryRefund(cost: number, cooldownLeft: number): { focus: number; cooldown: number } {
  return { focus: cost * GUARDS.parry.focusBack, cooldown: cooldownLeft * (1 - GUARDS.parry.cooldownBack) };
}

export type TowerBlow =
  /** From behind, or from the side: the shield does nothing. */
  | { kind: 'through' }
  /** Blocked; `push` metres back. */
  | { kind: 'block'; cost: number; push: number }
  /** Blocked as it went up: free, and the attacker staggers. */
  | { kind: 'perfect' }
  /** Not enough Focus: the guard breaks and the blow lands. */
  | { kind: 'break' };

/** A blow meets the tower guard raised `since` seconds ago. */
export function towerBlow(since: number, front: boolean, heavy: boolean, focus: number): TowerBlow {
  if (!front) return { kind: 'through' };
  const { perfect, blow, push } = GUARDS.tower;
  if (since >= 0 && since <= perfect + 1e-6) return { kind: 'perfect' };
  const cost = heavy ? GUARDS.tower.heavy : blow;
  return focus >= cost ? { kind: 'block', cost, push: heavy ? push : 0 } : { kind: 'break' };
}

/** Is a held tower guard over? `held`: its key is still down. */
export function towerDone(since: number, held: boolean): boolean {
  return since >= GUARDS.tower.max || (!held && since >= GUARDS.tower.least);
}
