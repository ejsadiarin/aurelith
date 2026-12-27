/**
 * How a timed parry looks (#65, #97): the blade snaps up and the blow is driven
 * back. `GuardArts` reads it; Rune Mirror and Tower Guard have looks of their
 * own (`src/visuals/vfx/arts/guardArts.ts`).
 */
import type { ActionId as ActionAnimId } from './abilityAnims';

export interface ParryStyle {
  /** The guard pose (`ACTION_ANIMS`). */
  anim: ActionAnimId;
  /** Audio cue on a successful parry (`cues.ts`). */
  cue: string;
  /** Spark / streak colour on success. */
  spark: number;
  /** Body move on success (m), toward the attacker. */
  move: number;
  /** Extra camera shake on success. */
  shake: number;
  /** Status text. */
  label: string;
}

export const PARRY_STYLE: ParryStyle = { anim: 'shield_parry', cue: 'parry:shield', spark: 0xffc27a, move: 0.55, shake: 0.22, label: 'PARRY' };
