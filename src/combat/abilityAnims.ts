/**
 * Ability animation table (#12): which UAL clip each art plays, on which
 * layer, and its windup/active/recovery timing. `release` (= windup) is the
 * clip-time marker gameplay fires on (see AnimEvents).
 *
 * Clips are Quaternius UAL 1 + 2 (CC0), chosen in the hero lab clip browser.
 * `from` skips into a clip so its strike lands on the release marker.
 */
import type { ChargeSpell } from '../game/aimShapes';
import type { WeaponFamily } from '../game/builds';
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
  | 'blink'
  | 'dash_low'
  | 'dash_guard'
  | 'vault'
  | 'parry'
  | 'parry_ward'
  | 'parry_sweep'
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

/**
 * The clip times a blow is drawn from: where it starts, the drawn-back
 * anticipation, the blade at the target, the end of the swing and the pose it
 * has drifted to when the action ends.
 */
type Strike = readonly [start: number, cock: number, contact: number, end: number, rest: number];

/** Extra fields plus `strike`, which becomes pose `keys`. */
type Extra = Partial<ActionAnim> & { strike?: Strike };

/**
 * Anime timing (#76): rush into the anticipation, hold it, whip through the
 * blow in about three frames so the blade meets the target on the release
 * marker, stop hard, then drift. The gameplay times are untouched.
 */
function strikeKeys([start, cock, contact, end, rest]: Strike, windup: number, active: number, recovery: number): Array<[number, number]> {
  const whip = Math.min(0.055, windup * 0.42);
  const reach = Math.min(windup - whip - 0.005, Math.max(windup * 0.42, 0.02));
  const stop = windup + Math.min(0.05, active * 0.6);
  const drift = end + (rest - end) * 0.12;
  // A quick blow has no time to play its wind-up: the blend itself carries the
  // body into the anticipation, so the clip starts most of the way there.
  const from = start + (cock - start) * (windup < 0.17 ? 0.85 : 0.25);
  return [
    [0, from],
    [reach, cock - (cock - from) * 0.06],
    [windup - whip, cock],
    [windup, contact],
    [stop, end],
    [windup + active + recovery * 0.25, drift],
    [windup + active + recovery, rest],
  ];
}

function anim(layer: ActionAnim['layer'], clip: string, from: number, windup: number, active: number, recovery: number, { strike, ...extra }: Extra): ActionAnim {
  return {
    clip,
    from,
    layer,
    windup,
    active,
    recovery,
    cancelableAfter: windup + active,
    ...(strike ? { keys: strikeKeys(strike, windup, active, recovery) } : {}),
    ...extra,
  };
}

/** Torso only while running; the graph gives it the legs too when the hero stands. */
const upper = (clip: string, from: number, windup: number, active: number, recovery: number, extra: Extra = {}): ActionAnim =>
  anim('upper', clip, from, windup, active, recovery, extra);

const full = (clip: string, from: number, windup: number, active: number, recovery: number, extra: Extra = {}): ActionAnim =>
  anim('full', clip, from, windup, active, recovery, extra);

/** Strikes and follow-throughs shared by several arts (clip seconds). */
const RISING: Extra = { strike: [0.08, 0.17, 0.235, 0.3, 0.42], tail: { seconds: 0.5, clip: 'Sword_Regular_A_Rec', from: 0.05, to: 0.6 } };
const BACKHAND: Extra = { strike: [0.02, 0.17, 0.25, 0.33, 0.5], tail: { seconds: 0.5, clip: 'Sword_Regular_B_Rec', from: 0.05, to: 0.66 } };
const DRAW_CUT: Extra = { strike: [0.2, 0.31, 0.42, 0.5, 0.78], tail: { seconds: 0.3, to: 1.12 } };
const LUNGE: Extra = { strike: [0.08, 0.22, 0.32, 0.37, 0.9], tail: { seconds: 0.25, to: 1.25 } };
const HURL: Extra = { strike: [0.08, 0.21, 0.33, 0.42, 0.78], tail: { seconds: 0.3, to: 1.12 } };
const HOOK: Extra = { strike: [0.02, 0.12, 0.215, 0.27, 0.45], tail: { seconds: 0.35, clip: 'Melee_Hook_Rec', from: 0.03, to: 0.42 } };

/** Cuts of the basic swings (clip seconds). */
const FLAT_CUT: Extra = { strike: [0.2, 0.36, 0.53, 0.66, 0.84], tail: { seconds: 0.25, to: 1.0 } };
const CHOP: Extra = { strike: [0.19, 0.38, 0.57, 0.66, 0.85], tail: { seconds: 0.3, to: 1.2 } };
const THRUST: Extra = { strike: [0, 0.15, 0.32, 0.4, 0.5], tail: { seconds: 0.25, to: 0.85 } };

/** One blade swing: torso while running, the whole body when standing. */
const swing = (clip: string, [windup, active, recovery]: Timing, extra: Extra): ActionAnim =>
  upper(clip, extra.strike?.[0] ?? 0, windup, active, recovery, { smear: true, ...extra });

type Timing = readonly [windup: number, active: number, recovery: number];
const KATANA: Timing = [0.1, 0.06, 0.2];
const TWIN: Timing = [0.09, 0.06, 0.19];
const SWORD: Timing = [0.12, 0.08, 0.22];
const SPEAR: Timing = [0.15, 0.08, 0.28];
const AXE: Timing = [0.36, 0.12, 0.46];
const STAFF: Timing = [0.24, 0.1, 0.36];
const WAND: Timing = [0.09, 0.06, 0.2];
const RUNE: Timing = [0.14, 0.08, 0.28];

const greataxe = (clip: string, extra: Extra): ActionAnim => full(clip, extra.strike?.[0] ?? 0, ...AXE, { smear: true, ...extra });
/** A staff blow: a readable draw-back, the whole body behind it and a long follow-through. */
const staff = (clip: string, extra: Extra): ActionAnim => swing(clip, STAFF, { blend: 0.09, ...extra });
/** A wand flick: upright, one arm, no smear; the bolt leaves the hand. */
const wand = (clip: string, extra: Extra): ActionAnim => upper(clip, extra.strike?.[0] ?? 0, ...WAND, { hand: 'r', ...extra });
/** A bare-hand gesture; `hand` is the one the rune leaves from. */
const rune = (clip: string, hand: 'l' | 'r', extra: Extra): ActionAnim => upper(clip, extra.strike?.[0] ?? 0, ...RUNE, { hand, ...extra });

/**
 * Basic attacks by the weapon in hand (#86): plain swings of equal weight,
 * played in rotation so no two in a row look the same.
 */
export const BASIC_ANIMS: Record<WeaponFamily, ActionAnim[]> = {
  katana: [
    swing('Sword_Attack', KATANA, DRAW_CUT),
    swing('Sword_Regular_B', KATANA, BACKHAND),
    swing('Sword_Regular_A', KATANA, RISING),
    swing('Sword_Dash', KATANA, LUNGE),
  ],
  longsword: [
    swing('Sword_Regular_A', SWORD, RISING),
    swing('Sword_Regular_B', SWORD, BACKHAND),
    swing('Sword_Attack', SWORD, CHOP),
    swing('Sword_Heavy_Combo', SWORD, FLAT_CUT),
  ],
  twinblades: [
    swing('Sword_Regular_A', TWIN, RISING),
    swing('Sword_Regular_B', TWIN, BACKHAND),
    swing('Melee_Hook', TWIN, HOOK),
    swing('Sword_Heavy_Combo', TWIN, FLAT_CUT),
  ],
  greataxe: [
    greataxe('Sword_Regular_C', { strike: [0.5, 0.62, 0.735, 0.82, 1.08], tail: { seconds: 0.4, to: 1.5 } }),
    greataxe('Sword_Attack', CHOP),
    greataxe('Sword_Heavy_Combo', FLAT_CUT),
  ],
  spear: [
    swing('Punch_Cross', SPEAR, THRUST),
    swing('Sword_Heavy_Combo', SPEAR, FLAT_CUT),
    swing('Sword_Dash', SPEAR, LUNGE),
  ],
  staff: [
    // A wide low sweep, a two-handed thrust behind the shoulder, an overhead strike.
    staff('Sword_Regular_A', { strike: [0.04, 0.15, 0.245, 0.33, 0.39], tail: { seconds: 0.45, clip: 'Sword_Regular_A_Rec', from: 0.05, to: 0.6 } }),
    staff('Punch_Cross', THRUST),
    staff('OverhandThrow', { strike: [0.08, 0.29, 0.385, 0.43, 0.5], tail: { seconds: 0.4, to: 1.25 } }),
  ],
  // Small and upright: a flick from behind the ear, a straight point, a lift.
  wand: [
    wand('TreeChopping_Loop', { strike: [0, 0.05, 0.3, 0.36, 0.45], tail: { seconds: 0.2, to: 0.6 } }),
    wand('Punch_Cross', { strike: [0.05, 0.15, 0.3, 0.36, 0.42], tail: { seconds: 0.25, to: 0.85 } }),
    wand('Sword_Attack', { strike: [0, 0.1, 0.27, 0.32, 0.38], tail: { seconds: 0.25, to: 0.42 } }),
  ],
  runehands: [
    rune('Punch_Jab', 'l', { strike: [0, 0.11, 0.25, 0.31, 0.45], tail: { seconds: 0.25, to: 0.8 } }),
    rune('Push_Loop', 'r', { pre: { clip: 'Punch_Jab', from: 0.02, duration: 0.08 }, speed: 0.6, blend: 0.09 }),
    rune('Melee_Hook', 'r', HOOK),
  ],
  // The bow arm out, the string hand to the cheek, a short hold, loose.
  bow: [upper('Punch_Jab', 0.02, 0.22, 0.06, 0.26, { strike: [0.02, 0.24, 0.31, 0.36, 0.4], tail: { seconds: 0.25, to: 0.75 } })],
};

export const ACTION_ANIMS: Record<Exclude<ActionId, 'basic'>, ActionAnim> = {
  // Starfall: out of a crouch, the staff swept up to call the sky down.
  starfall: upper('Sword_Regular_A', 0.05, 0.28, 0.12, 0.35, { ...RISING }),
  // Frost Nova: crouch and slam the palm into the ground.
  nova: full('Farm_PlantSeed', 0.35, 0.22, 0.1, 0.3, { strike: [0.05, 0.24, 0.6, 0.72, 0.85], tail: { seconds: 0.15, to: 0.95 } }),
  // Solar Lance: two-hand forward thrust from a braced stance.
  beam: full('Push_Loop', 0.15, 0.24, 0.18, 0.3, { speed: 1.2, pre: { clip: 'Punch_Cross', from: 0.04, duration: 0.15, rate: 0.6 } }),
  // Dawnmend: kneel with the light.
  mend: full('Fixing_Kneeling', 0.6, 0.3, 0.2, 0.4, { strike: [0.1, 0.3, 0.75, 0.95, 1.3] }),
  // Phase Step: a short low dash.
  step: full('Sword_Dash', 0.2, 0.06, 0.1, 0.18, { strike: [0.2, 0.24, 0.32, 0.36, 0.6] }),
  // Aegis Ward: guard raised.
  ward: upper('Sword_Block', 0.1, 0.18, 0.12, 0.32, { keys: [[0, 0.02], [0.1, 0.18], [0.3, 0.45], [0.62, 0.86]] }),
  // Hollow Purple: arms crossed, then thrown open and forward. Root-locked.
  purple: full('Push_Loop', 0.25, 0.55, 0.2, 0.45, {
    rootLock: true,
    pre: { clip: 'Idle_FoldArms_Loop', from: 0.4, duration: 0.32 },
  }),
  // Tidal Breathing: a deep drawn breath.
  breath: upper('Consume', 0.2, 0.25, 0.1, 0.35, { speed: 1.3 }),
  // Cleave: iaido draw-cut sweep along the drawn line.
  cleave: full('Sword_Attack', 0.45, 0.1, 0.12, 0.3, { smear: true, ...DRAW_CUT }),
  // Zoltraak: an index-finger point; the sniper shot holds it longer.
  zoltraak: upper('Pistol_Aim_Neutral', 0, 0.1, 0.1, 0.3),
  zoltraak_charged: upper('Pistol_Shoot', 0, 0.12, 0.16, 0.4),
  // Rasengan: the gathered spiral driven forward in a lunge. Root-locked.
  rasengan: full('Punch_Cross', 0.12, 0.14, 0.12, 0.3, { rootLock: true, strike: [0.03, 0.14, 0.215, 0.27, 0.5], tail: { seconds: 0.2, to: 0.7 } }),
  // Thunderclap: stomp and point; Honoikazuchi: a low explosive dash.
  thunder: full('Shield_Dash', 0.15, 0.12, 0.1, 0.28, { strike: [0, 0.03, 0.13, 0.19, 0.44], tail: { seconds: 0.2, to: 0.66 } }),
  thunder_charged: full('Sword_Dash', 0.3, 0.2, 0.14, 0.38, { rootLock: true, ...LUNGE }),
  // #87 evades: the magic flicker (a short guard pose under the afterimage),
  // and for blades and bow a roll, two low smoke dashes and a vault.
  roll: full('Roll', 0.05, 0.02, 0.3, 0.12, { blend: 0.07, keys: [[0, 0.07], [0.07, 0.24], [0.33, 0.86], [0.44, 1.0]], tail: { seconds: 0.12, to: 1.15 } }),
  blink: upper('Sword_Block', 0.1, 0.02, 0.08, 0.16, { speed: 1.6 }),
  dash_low: full('Sword_Dash', 0.2, 0.02, 0.14, 0.14, { blend: 0.05, keys: [[0, 0.2], [0.06, 0.34], [0.16, 0.4], [0.3, 0.46]], tail: { seconds: 0.25, to: 0.52 } }),
  dash_guard: full('Shield_Dash', 0, 0.02, 0.14, 0.14, { blend: 0.05, keys: [[0, 0.02], [0.08, 0.15], [0.18, 0.3], [0.3, 0.42]], tail: { seconds: 0.25, to: 0.55 } }),
  vault: full('NinjaJump_Start', 0.05, 0.02, 0.3, 0.12, { blend: 0.07, keys: [[0, 0.06], [0.08, 0.17], [0.18, 0.32], [0.44, 0.55]], flip: { from: 0.03, to: 0.4, hop: 0.4 } }),
  // Parry: the guard snapped up.
  parry: upper('Sword_Block', 0.12, 0.04, 0.18, 0.2, { blend: 0.06, keys: [[0, 0.1], [0.05, 0.2], [0.22, 0.5], [0.42, 0.84]] }),
  // #65: the mage throws an open palm up for the rune ward; the ranger sweeps the bow limb across.
  parry_ward: upper('Spell_Simple_Enter', 0.1, 0.04, 0.18, 0.2, { blend: 0.06, keys: [[0, 0.25], [0.05, 0.46], [0.22, 0.52], [0.42, 0.53]] }),
  parry_sweep: upper('Sword_Regular_A', 0.1, 0.04, 0.16, 0.2, { smear: true, blend: 0.05, keys: [[0, 0.17], [0.04, 0.24], [0.09, 0.3], [0.2, 0.33], [0.4, 0.42]] }),
  // Dive strike from flight.
  dive: full('Sword_Dash', 0.3, 0.12, 0.14, 0.3, { smear: true, ...LUNGE }),
  // #25 Anime Arts I.
  // Moonfang: an iaido draw from the crouch; the charged fang is a full-body heavy draw.
  moonfang: full('Sword_Attack', 0.42, 0.08, 0.1, 0.3, { smear: true, ...DRAW_CUT }),
  moonfang_charged: full('Sword_Heavy_Combo', 0.95, 0.12, 0.14, 0.4, { smear: true, rootLock: true, strike: [0.2, 0.36, 0.53, 0.68, 0.86], tail: { seconds: 0.25, to: 1.0 } }),
  // Hundredfold Step: the low dash held through the blinks, then the slow sheathe.
  hundredfold: full('Sword_Dash', 0.2, 0.04, 0.62, 0.12, { smear: true, rootLock: true, strike: [0.24, 0.26, 0.33, 0.37, 0.95] }),
  hundredfold_sheathe: upper('Interact', 0.15, 0.32, 0.1, 0.4, { speed: 0.9 }),
  // Black Corona stance: the shield snapped up and broken open.
  corona: upper('Idle_Shield_Break', 0.1, 0.16, 0.12, 0.3, { speed: 1.4 }),
  // Solar Cannon: both palms driven forward and held for the 3 s pour.
  cannon: full('Push_Loop', 0.1, 0.16, 3.0, 0.4, { rootLock: true }),
  // Dawnbringer: the gathered sphere thrown overhand.
  dawnbringer: full('OverhandThrow', 0.2, 0.22, 0.14, 0.4, { rootLock: true, ...HURL }),
  // #26 Anime Arts II.
  // Chains of Dawn: a palm planted on the earth; the yank is a hooked pull.
  chains: full('Farm_PlantSeed', 0.25, 0.2, 0.12, 0.34, { strike: [0.05, 0.24, 0.6, 0.72, 0.85], tail: { seconds: 0.15, to: 0.95 } }),
  chains_yank: full('Melee_Hook', 0.1, 0.12, 0.14, 0.32, { ...HOOK }),
  // Mirror Legion: the shield snapped open, the selves step out.
  legion: upper('Idle_Shield_Break', 0.05, 0.18, 0.1, 0.3, { speed: 1.2 }),
  // Twin Gravity: a two-handed push (Repel) and the overhand hurl (Collapse).
  gravity_repel: full('Push_Loop', 0.1, 0.12, 0.14, 0.32, { speed: 1.4 }),
  gravity_launch: full('OverhandThrow', 0.25, 0.16, 0.12, 0.36, { rootLock: true, ...HURL }),
  // Ultimates: the seal held high (domain) and the called rain.
  sanctum: full('Spell_Simple_Enter', 0.0, 0.34, 0.16, 0.5, { rootLock: true, strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  requiem: full('Spell_Simple_Enter', 0.0, 0.26, 0.16, 0.44, { rootLock: true, strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  // Tidal forms: a flowing sword kata.
  tidal0: upper('Sword_Regular_A', 0.04, 0.12, 0.1, 0.24, { smear: true, ...RISING }),
  tidal1: full('Sword_Regular_C', 0.5, 0.16, 0.14, 0.3, { smear: true, strike: [0.5, 0.61, 0.73, 0.79, 1.05], tail: { seconds: 0.3, to: 1.4 } }),
  tidal2: full('Sword_Heavy_Combo', 0.3, 0.14, 0.16, 0.3, { smear: true, strike: [0.2, 0.36, 0.53, 0.7, 0.9], tail: { seconds: 0.2, to: 1.02 } }),
  tidal3: upper('Sword_Regular_B', 0.06, 0.12, 0.1, 0.24, { smear: true, ...BACKHAND }),
  tidal4: upper('Sword_Attack', 0.4, 0.14, 0.12, 0.3, { smear: true, ...DRAW_CUT }),
  tidal5: full('Melee_Hook', 0.15, 0.14, 0.14, 0.3, { smear: true, ...HOOK }),
  tidal6: full('Sword_Dash', 0.25, 0.12, 0.12, 0.3, { smear: true, ...LUNGE }),
  tidal7: full('TreeChopping_Loop', 0.1, 0.2, 0.14, 0.36, { smear: true, strike: [0, 0.04, 0.17, 0.24, 0.5], tail: { seconds: 0.25, to: 0.72 } }),
  tidal8: full('Shield_Dash', 0.2, 0.14, 0.14, 0.3, { smear: true, strike: [0, 0.03, 0.13, 0.19, 0.44], tail: { seconds: 0.2, to: 0.66 } }),
  tidal9: full('Sword_Heavy_Combo', 1.6, 0.18, 0.16, 0.34, { smear: true, strike: [1.2, 1.42, 1.7, 1.88, 2.1], tail: { seconds: 0.2, to: 2.2 } }),
  tidal10: upper('Sword_Regular_A', 0.0, 0.2, 0.08, 0.3, { smear: true, ...RISING }),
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
