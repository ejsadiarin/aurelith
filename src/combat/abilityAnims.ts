/**
 * Ability animation table (#12): which UAL clip each art plays, on which
 * layer, and its windup/active/recovery timing. `release` (= windup) is the
 * clip-time marker gameplay fires on (see AnimEvents).
 *
 * Clips are Quaternius UAL 1 + 2 (CC0), chosen in the hero lab clip browser.
 * `from` skips into a clip so its strike lands on the release marker.
 */
import type { ChargeSpell } from '../game/aimShapes';
import type { ClassId } from '../game/types';
import type { ActionAnim } from './AnimEvents';

export type ActionId =
  | 'basic'
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'step'
  | 'ward'
  | 'purple'
  | 'breath'
  | 'cleave'
  | 'zoltraak'
  | 'zoltraak_charged'
  | 'rasengan'
  | 'thunder'
  | 'thunder_charged'
  | 'roll'
  | 'backflip'
  | 'blink'
  | 'parry'
  | 'parry_ward'
  | 'parry_sweep'
  | 'launcher'
  | 'slam'
  | 'burst'
  | 'pierce'
  | 'dive'
  | 'moonfang'
  | 'moonfang_charged'
  | 'hundredfold'
  | 'hundredfold_sheathe'
  | 'corona'
  | 'cannon'
  | 'dawnbringer'
  | 'chains'
  | 'chains_yank'
  | 'legion'
  | 'gravity_repel'
  | 'gravity_launch'
  | 'sanctum'
  | 'requiem'
  | `tidal${number}`;

const upper = (clip: string, from: number, windup: number, active: number, recovery: number, extra: Partial<ActionAnim> = {}): ActionAnim => ({
  clip,
  from,
  layer: 'upper',
  windup,
  active,
  recovery,
  cancelableAfter: windup + active,
  ...extra,
});

const full = (clip: string, from: number, windup: number, active: number, recovery: number, extra: Partial<ActionAnim> = {}): ActionAnim => ({
  clip,
  from,
  layer: 'full',
  windup,
  active,
  recovery,
  cancelableAfter: windup + active,
  ...extra,
});

/** Basic attacks per class; arrays alternate (mage hands) or chain (Sunblade combo). */
export const BASIC_ANIMS: Record<ClassId, ActionAnim[]> = {
  // Starbolt: a quick one-hand flick, alternating the free palm and the staff.
  mage: [
    upper('Spell_Simple_Shoot', 0.03, 0.1, 0.08, 0.22, { speed: 1.4, smear: true }),
    upper('Pistol_Shoot', 0.02, 0.1, 0.08, 0.22, { speed: 1.2, smear: true }),
  ],
  // Sunblade: slash → backhand → overhead; the third hit roots briefly.
  warrior: [
    upper('Sword_Regular_A', 0.04, 0.12, 0.08, 0.2, { smear: true, speed: 1.1 }),
    upper('Sword_Regular_B', 0.06, 0.12, 0.08, 0.22, { smear: true, speed: 1.1 }),
    full('Sword_Regular_C', 0.55, 0.18, 0.1, 0.32, { smear: true, speed: 1.35 }),
  ],
  // Veilrunner: raise and draw, loose.
  ranger: [upper('Pistol_Shoot', 0.0, 0.16, 0.06, 0.24, { pre: { clip: 'Pistol_Aim_Neutral', from: 0, duration: 0.1 } })],
};

/** Seconds a Sunblade combo stays open for the next hit. */
export const COMBO_WINDOW = 0.85;

export const ACTION_ANIMS: Record<Exclude<ActionId, 'basic'>, ActionAnim> = {
  // Starfall: the staff raised to call the sky down.
  starfall: upper('Idle_Torch_Loop', 0.2, 0.28, 0.12, 0.35),
  // Frost Nova: crouch and slam the palm into the ground.
  nova: full('Farm_PlantSeed', 0.35, 0.22, 0.1, 0.3, { speed: 1.6 }),
  // Solar Lance: two-hand forward thrust from a braced stance.
  beam: full('Push_Loop', 0.15, 0.24, 0.18, 0.3, { speed: 1.2 }),
  // Dawnmend: kneel with the light.
  mend: full('Fixing_Kneeling', 0.6, 0.3, 0.2, 0.4, { speed: 1.4 }),
  // Phase Step: a short low dash.
  step: full('Sword_Dash', 0.2, 0.06, 0.1, 0.18, { speed: 1.5 }),
  // Aegis Ward: guard raised.
  ward: upper('Sword_Block', 0.1, 0.18, 0.12, 0.32),
  // Hollow Purple: arms crossed, then thrown open and forward. Root-locked.
  purple: full('Push_Loop', 0.25, 0.55, 0.2, 0.45, {
    rootLock: true,
    pre: { clip: 'Idle_FoldArms_Loop', from: 0.4, duration: 0.32 },
  }),
  // Tidal Breathing: a deep drawn breath.
  breath: upper('Consume', 0.2, 0.25, 0.1, 0.35, { speed: 1.3 }),
  // Cleave: iaido draw-cut sweep along the drawn line.
  cleave: full('Sword_Attack', 0.45, 0.1, 0.12, 0.3, { smear: true, speed: 1.4 }),
  // Zoltraak: an index-finger point; the sniper shot holds it longer.
  zoltraak: upper('Pistol_Aim_Neutral', 0, 0.1, 0.1, 0.3),
  zoltraak_charged: upper('Pistol_Shoot', 0, 0.12, 0.16, 0.4),
  // Rasengan: the gathered spiral driven forward in a lunge. Root-locked.
  rasengan: full('Punch_Cross', 0.12, 0.14, 0.12, 0.3, { rootLock: true, speed: 1.3 }),
  // Thunderclap: stomp and point; Honoikazuchi: a low explosive dash.
  thunder: full('Shield_Dash', 0.15, 0.12, 0.1, 0.28, { speed: 1.3 }),
  thunder_charged: full('Sword_Dash', 0.3, 0.2, 0.14, 0.38, { rootLock: true, speed: 1.2 }),
  // #15 action verbs. Dodges: a forward roll, a backflip (jump + procedural
  // pitch), the mage's blink (a short guard pose under the afterimage).
  roll: full('Roll', 0.05, 0.02, 0.3, 0.12, { speed: 1.35 }),
  backflip: full('NinjaJump_Start', 0.05, 0.02, 0.3, 0.12, { speed: 1.2 }),
  blink: upper('Sword_Block', 0.1, 0.02, 0.08, 0.16, { speed: 1.6 }),
  // Parry: the guard snapped up.
  parry: upper('Sword_Block', 0.12, 0.04, 0.18, 0.2, { speed: 1.5 }),
  // #65: the mage throws an open palm up for the rune ward; the ranger sweeps the bow limb across.
  parry_ward: upper('Spell_Simple_Shoot', 0.1, 0.04, 0.18, 0.2, { speed: 1.7 }),
  parry_sweep: upper('Sword_Regular_A', 0.1, 0.04, 0.16, 0.2, { smear: true, speed: 1.8 }),
  // Launcher: a rising uppercut.
  launcher: full('Sword_Regular_C', 0.2, 0.1, 0.12, 0.22, { smear: true, speed: 1.6 }),
  // Combo finishers: overhead slam (craters), starburst, charged pierce.
  slam: full('Sword_Regular_C', 0.55, 0.22, 0.1, 0.36, { smear: true, speed: 1.15 }),
  burst: upper('Idle_Torch_Loop', 0.2, 0.18, 0.1, 0.3),
  pierce: upper('Pistol_Shoot', 0, 0.2, 0.1, 0.3, { pre: { clip: 'Pistol_Aim_Neutral', from: 0, duration: 0.14 } }),
  // Dive strike from flight.
  dive: full('Sword_Dash', 0.3, 0.12, 0.14, 0.3, { smear: true, speed: 1.3 }),
  // #25 Anime Arts I.
  // Moonfang: an iaido draw from the crouch; the charged fang is a full-body heavy draw.
  moonfang: full('Sword_Attack', 0.42, 0.08, 0.1, 0.3, { smear: true, speed: 1.7 }),
  moonfang_charged: full('Sword_Heavy_Combo', 0.95, 0.12, 0.14, 0.4, { smear: true, speed: 1.5, rootLock: true }),
  // Hundredfold Step: the low dash held through the blinks, then the slow sheathe.
  hundredfold: full('Sword_Dash', 0.2, 0.04, 0.62, 0.12, { smear: true, speed: 1.2, rootLock: true }),
  hundredfold_sheathe: upper('Interact', 0.15, 0.32, 0.1, 0.4, { speed: 0.9 }),
  // Black Corona stance: the shield snapped up and broken open.
  corona: upper('Idle_Shield_Break', 0.1, 0.16, 0.12, 0.3, { speed: 1.4 }),
  // Solar Cannon: both palms driven forward and held for the 3 s pour.
  cannon: full('Push_Loop', 0.1, 0.16, 3.0, 0.4, { rootLock: true }),
  // Dawnbringer: the gathered sphere thrown overhand.
  dawnbringer: full('OverhandThrow', 0.2, 0.22, 0.14, 0.4, { rootLock: true, speed: 1.1 }),
  // #26 Anime Arts II.
  // Chains of Dawn: a palm planted on the earth; the yank is a hooked pull.
  chains: full('Farm_PlantSeed', 0.25, 0.2, 0.12, 0.34, { speed: 1.4 }),
  chains_yank: full('Melee_Hook', 0.1, 0.12, 0.14, 0.32, { speed: 1.2 }),
  // Mirror Legion: the shield snapped open, the selves step out.
  legion: upper('Idle_Shield_Break', 0.05, 0.18, 0.1, 0.3, { speed: 1.2 }),
  // Twin Gravity: a two-handed push (Repel) and the overhand hurl (Collapse).
  gravity_repel: full('Push_Loop', 0.1, 0.12, 0.14, 0.32, { speed: 1.4 }),
  gravity_launch: full('OverhandThrow', 0.25, 0.16, 0.12, 0.36, { rootLock: true, speed: 1.2 }),
  // Ultimates: the seal held high (domain) and the called rain.
  sanctum: full('Spell_Simple_Shoot', 0.0, 0.34, 0.16, 0.5, { rootLock: true, speed: 0.8 }),
  requiem: full('Spell_Simple_Shoot', 0.0, 0.26, 0.16, 0.44, { rootLock: true, speed: 0.9 }),
  // Tidal forms: a flowing sword kata.
  tidal0: upper('Sword_Regular_A', 0.04, 0.12, 0.1, 0.24, { smear: true }),
  tidal1: full('Sword_Regular_C', 0.5, 0.16, 0.14, 0.3, { smear: true, speed: 1.3 }),
  tidal2: full('Sword_Heavy_Combo', 0.3, 0.14, 0.16, 0.3, { smear: true, speed: 1.4 }),
  tidal3: upper('Sword_Regular_B', 0.06, 0.12, 0.1, 0.24, { smear: true }),
  tidal4: upper('Sword_Attack', 0.4, 0.14, 0.12, 0.3, { smear: true, speed: 1.2 }),
  tidal5: full('Melee_Hook', 0.15, 0.14, 0.14, 0.3, { smear: true, speed: 1.3 }),
  tidal6: full('Sword_Dash', 0.25, 0.12, 0.12, 0.3, { smear: true, speed: 1.4 }),
  tidal7: full('TreeChopping_Loop', 0.1, 0.2, 0.14, 0.36, { smear: true, speed: 1.2 }),
  tidal8: full('Shield_Dash', 0.2, 0.14, 0.14, 0.3, { smear: true, speed: 1.3 }),
  tidal9: full('Sword_Heavy_Combo', 1.6, 0.18, 0.16, 0.34, { smear: true, speed: 1.4 }),
  tidal10: upper('Sword_Regular_A', 0.0, 0.2, 0.08, 0.3, { smear: true, speed: 1.6 }),
};

/** Charge loops (held Zoltraak, Rasengan, Thunder). */
export const CHARGE_LOOPS: Record<ChargeSpell, string> = {
  zoltraak: 'Pistol_Idle_Loop',
  rasengan: 'Spell_Simple_Idle_Loop',
  thunder: 'Spell_Simple_Idle_Loop',
  // #25: the iaido crouch, palms gathering at the hip, both hands raised to the sky.
  moonfang: 'Crouch_Idle_Loop',
  cannon: 'Spell_Simple_Idle_Loop',
  dawnbringer: 'Idle_Torch_Loop',
  // #26: Collapse is held with both palms clenched toward the singularity.
  gravity: 'Push_Loop',
};

export function actionAnim(id: Exclude<ActionId, 'basic'>): ActionAnim {
  return ACTION_ANIMS[id];
}
