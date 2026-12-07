/**
 * #65: how each class parries. One row per class: the guard pose, the VFX
 * style, the colours of its spark burst, the cue, and how the body moves on a
 * successful parry (the warrior shoves into the attacker, the ranger skids
 * back). `ActionVerbs` reads this table; nothing branches on the class.
 */
import type { ClassId } from '../game/types';
import type { ActionId as ActionAnimId } from './abilityAnims';

/** The VFX family a parry draws (`src/visuals/vfx/arts/parry.ts`). */
export type ParryVfx = 'arcane' | 'shield' | 'wind';

export interface ParryStyle {
  vfx: ParryVfx;
  /** The guard pose (`ACTION_ANIMS`). */
  anim: ActionAnimId;
  /** Audio cue on a successful parry (`cues.ts`). */
  cue: string;
  /** Spark / streak colour on success. */
  spark: number;
  /** Body move on success (m): + toward the attacker (shove), − away (skid). */
  move: number;
  /** Extra camera shake on success (the shield's heavy block). */
  shake: number;
  /** Status text. */
  label: string;
}

export const PARRY_STYLES: Record<ClassId, ParryStyle> = {
  // Dawnsworn: a rune shield thrown up from the open hand.
  mage: { vfx: 'arcane', anim: 'parry_ward', cue: 'parry:arcane', spark: 0xd9b8ff, move: 0, shake: 0, label: 'WARDED' },
  // Sunblade: the shield snaps up; its rim lights; the blow is driven back.
  warrior: { vfx: 'shield', anim: 'parry', cue: 'parry:shield', spark: 0xffc27a, move: 0.55, shake: 0.22, label: 'PARRY' },
  // Veilrunner: the bow limb sweeps the blow aside on a gust; the ranger skids clear.
  ranger: { vfx: 'wind', anim: 'parry_sweep', cue: 'parry:wind', spark: 0x9ff0cf, move: -0.8, shake: 0, label: 'DEFLECTED' },
};
