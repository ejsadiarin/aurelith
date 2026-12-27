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
import type { SwingSpec } from './swings';
import { BLADE_SWINGS, TWIN_SWINGS, type BladeSwingId } from './bladeSwings';
import { SWINGS } from './swings';

export type ActionId =
  | 'basic'
  | 'starfall'
  | 'nova'
  | 'beam'
  | 'mend'
  | 'step'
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
  | 'parry_ward'
  | 'ebb'
  | 'dive'
  | 'moonfang'
  | 'moonfang_charged'
  | 'hundredfold'
  | 'hundredfold_sheathe'
  | 'corona'
  | 'cannon'
  | 'dawnbringer'
  | 'zoltrain'
  | 'zolrain'
  | 'zolring'
  | 'zolgrand'
  | 'chains'
  | 'chains_yank'
  | 'upheaval'
  | 'boulder'
  | 'chainbolt'
  | 'stormcloud'
  | 'cyclone'
  | 'updraft'
  | 'wildfire'
  | 'lattice'
  | 'cloister'
  | 'veil'
  | 'galewheel'
  | 'riptide'
  | 'waterprison'
  | 'rainfall'
  | 'icespears'
  | 'frostbreak'
  | 'frostbreak_burst'
  | 'glacier'
  | 'gravity_repel'
  | 'gravity_launch'
  | 'sanctum'
  | 'requiem'
  | BladeSwingId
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

/** Seconds a hand takes from wherever it was into the wind-up. */
const settle = (release: number): number => Math.min(0.3, Math.max(0.15, release * 0.92));

/** #99: a clip that moves the body under a weapon's own path: legs, bend and weight. */
interface BodyClip {
  clip: string;
  strike: Strike;
}
/** The blade has its own whip: under it the body gathers early and steps over some six frames, so no foot jumps. */
function bodyKeys([start, cock, contact, end, rest]: Strike, release: number, length: number): Array<[number, number]> {
  return [
    [0, start + (cock - start) * 0.4],
    [release - 0.1, cock],
    [release, contact],
    [release + 0.07, end],
    [length, rest],
  ];
}
const SWORD_BODIES: readonly BodyClip[] = [
  { clip: 'Sword_Attack', strike: [0.42, 0.47, 0.57, 0.66, 0.85] },
  { clip: 'Sword_Regular_B', strike: [0.02, 0.17, 0.25, 0.33, 0.5] },
  { clip: 'Sword_Regular_A', strike: [0.08, 0.17, 0.235, 0.3, 0.42] },
  { clip: 'Sword_Regular_B', strike: [0.02, 0.17, 0.25, 0.33, 0.5] },
];

/**
 * #89: attacks whose weapon has its own path (`swings.ts`). The clip is only
 * the stance under it: legs and a quiet torso.
 */
const choreographed = (family: WeaponFamily, stance: string, bodies: readonly BodyClip[] = []): ActionAnim[] =>
  (SWINGS[family] ?? []).map((swing, i) => {
    const length = swing.keys[swing.keys.length - 1].t;
    const body = bodies[i];
    return upper(body ? `${body.clip}@${stance}` : stance, 0, swing.release, swing.active, +(length - swing.release - swing.active).toFixed(3), {
      ...(body ? { keys: bodyKeys(body.strike, swing.release, length) } : {}),
      swing,
      blend: settle(swing.release),
      // The blow lands, then the hero is free to dodge, however long the follow-through.
      cancelableAfter: swing.release + 0.06,
      smear: swing.trail !== undefined,
      ...(swing.shot ? { hand: swing.shot } : {}),
    });
  });

/**
 * Basic attacks by the weapon in hand (#86, #89): plain attacks of equal weight,
 * played in rotation so no two in a row look the same.
 */
export const BASIC_ANIMS: Record<WeaponFamily, ActionAnim[]> = {
  katana: choreographed('katana', 'Sword_Idle'),
  longsword: choreographed('longsword', 'Sword_Idle', SWORD_BODIES),
  twinblades: choreographed('twinblades', 'Sword_Idle'),
  greataxe: choreographed('greataxe', 'Sword_Idle'),
  spear: choreographed('spear', 'Sword_Idle'),
  staff: choreographed('staff', 'Idle_Loop'),
  wand: choreographed('wand', 'Idle_Loop'),
  runehands: choreographed('runehands', 'Idle_Loop'),
  // #109: an arrow laid on, drawn to the cheek, loosed; free to go on as soon as it is away.
  bow: choreographed('bow', 'Idle_Loop'),
};

/** #83: a blade skill's own path over a quiet stance; free to dodge again from `cancel` on. */
function bladeSkill(id: BladeSwingId, cancel: number, extra: Extra = {}, layer: ActionAnim['layer'] = 'full', clip = 'Sword_Idle'): ActionAnim {
  const spec: SwingSpec = BLADE_SWINGS[id];
  const length = spec.keys[spec.keys.length - 1].t;
  return anim(layer, clip, 0, spec.release, spec.active, +(length - spec.release - spec.active).toFixed(3), {
    swing: spec,
    cancelableAfter: cancel,
    rootLock: true,
    smear: spec.trail !== undefined,
    ...extra,
  });
}

const BLADE_ANIMS: Record<BladeSwingId, ActionAnim> = {
  flashcut: bladeSkill('flashcut', 0.5, { blend: 0.1 }),
  flashcut_miss: bladeSkill('flashcut_miss', 0.4, { blend: 0.06 }),
  stillwater: bladeSkill('stillwater', 0.98, { blend: 0.1 }),
  stillwater_cut: bladeSkill('stillwater_cut', 0.24, { blend: 0.03 }),
  // Legs of the leap until the feet are down again; the turn covers the flight, so nothing plants them in the air.
  petal: bladeSkill('petal', 0.8, { blend: 0.1, pre: { clip: 'NinjaJump_Start', from: 0.08, duration: 0.64, rate: 0.75 }, flip: { from: 0.15, to: 0.66, hop: 0 } }),
  reed_a: bladeSkill('reed_a', 0.05, { blend: 0.05, rootLock: false }, 'upper'),
  reed_b: bladeSkill('reed_b', 0.05, { blend: 0.05, rootLock: false }, 'upper'),
  reed_last: bladeSkill('reed_last', 0.34, { blend: 0.06 }),
  shieldrush: bladeSkill('shieldrush', 0.66, { blend: 0.09 }),
  shieldrush_bash: bladeSkill('shieldrush_bash', 0.24, { blend: 0.04 }),
  oath: bladeSkill('oath', 0.84, { blend: 0.08 }),
  oath_strike: bladeSkill('oath_strike', 0.38, { blend: 0.07 }),
  sunder: bladeSkill('sunder', 0.84, { blend: 0.14 }),
  // #101.
  faultline: bladeSkill('faultline', 0.98, { blend: 0.14 }),
  stonebreaker: bladeSkill('stonebreaker', 0.62, { blend: 0.1 }),
  // #83, #101: the spear. The vault keeps its feet off the ground and tips over the shaft at the top.
  undertow: bladeSkill('undertow', 0.36, { blend: 0.1 }),
  undertow_haul: bladeSkill('undertow_haul', 0.6, { blend: 0.06 }),
  icicle: bladeSkill('icicle', 0.42, { blend: 0.1 }),
  skybolt: bladeSkill('skybolt', 0.38, { blend: 0.12, smear: false }),
  skybolt_catch: bladeSkill('skybolt_catch', 0.12, { blend: 0.05, rootLock: false, smear: false }, 'upper'),
  heron: bladeSkill('heron', 0.82, { blend: 0.1, pre: { clip: 'NinjaJump_Start', from: 0, duration: 0.7, rate: 0.61 }, flip: { from: 0.21, to: 0.72, hop: 0.05, turns: 0, tilt: 0.95 } }),
  // The twin longswords' (Emberbrand also the longsword's, Thunderstep also the katana's).
  windshear: bladeSkill('windshear', 0.5, { blend: 0.1 }),
  emberbrand: bladeSkill('emberbrand', 0.6, { blend: 0.12, rootLock: false }),
  thunderstep: bladeSkill('thunderstep', 0.46, { blend: 0.12 }),
  crescendo: bladeSkill('crescendo', 0.2, { blend: 0.08 }),
  crescendo_r: bladeSkill('crescendo_r', 0.06, { blend: 0.05 }),
  crescendo_l: bladeSkill('crescendo_l', 0.06, { blend: 0.05 }),
  crescendo_last: bladeSkill('crescendo_last', 0.44, { blend: 0.15 }),
  overbalanced: bladeSkill('overbalanced', 0.45, { blend: 0.12 }),
  // The greataxe's. Sunfall turns once over behind the axe; Eclipse Edge has a quicker pose for the katana.
  sunfall: bladeSkill('sunfall', 1.5, { blend: 0.12, pre: { clip: 'NinjaJump_Start', from: 0, duration: 1.25, rate: 0.36 }, flip: { from: 0.34, to: 1.02, hop: 0 } }),
  // #110, #111.
  sunrend: bladeSkill('sunrend', 0.76, { blend: 0.14 }),
  cinderquake: bladeSkill('cinderquake', 0.86, { blend: 0.14 }),
  dayarc: bladeSkill('dayarc', 0.56, { blend: 0.12 }),
  dayarc_catch: bladeSkill('dayarc_catch', 0.12, { blend: 0.05, rootLock: false, smear: false }, 'upper'),
  unbowed: bladeSkill('unbowed', 1.42, { blend: 0.12 }),
  risingsun: bladeSkill('risingsun', 2.1, { blend: 0.14 }),
  galedraw: bladeSkill('galedraw', 0.46, { blend: 0.09 }),
  skyclap: bladeSkill('skyclap', 0.92, { blend: 0.1, pre: { clip: 'NinjaJump_Start', from: 0.08, duration: 0.72, rate: 0.67 } }),
  // #216: struck from the air there is no leap in it. Skyward leaves the hands free as soon as it lifts.
  skyclap_air: bladeSkill('skyclap_air', 0.52, { blend: 0.08 }),
  // #221. The shield is thrown on the run; the slam roots.
  sunwheel: bladeSkill('sunwheel', 0.44, { blend: 0.09 }),
  sunwheel_catch: bladeSkill('sunwheel_catch', 0.08, { blend: 0.05, rootLock: false, smear: false }, 'upper'),
  toll: bladeSkill('toll', 0.8, { blend: 0.12 }),
  breakwater: bladeSkill('breakwater', 0.48, { blend: 0.05 }),
  featherstep: bladeSkill('featherstep', 0.36, { blend: 0.05, pre: { clip: 'NinjaJump_Start', from: 0.08, duration: 0.34, rate: 1 } }, 'full', 'Idle_Loop'),
  ebb: bladeSkill('ebb', 0.22, { blend: 0.05 }),
  skyward: bladeSkill('skyward', 0.2, { blend: 0.06, rootLock: false, pre: { clip: 'NinjaJump_Start', from: 0.08, duration: 0.5, rate: 0.8 } }),
  stormlance: bladeSkill('stormlance', 0.36, { blend: 0.1 }),
  // #113. Silence is held low for all its steps; the thrusts leave the legs free.
  silence: bladeSkill('silence', 1.1, { blend: 0.05 }),
  stormpoints: bladeSkill('stormpoints', 0.5, { blend: 0.08, rootLock: false }),
  points_a: bladeSkill('points_a', 0.18, { blend: 0.03, rootLock: false }, 'upper'),
  points_b: bladeSkill('points_b', 0.18, { blend: 0.03, rootLock: false }, 'upper'),
  swallow: bladeSkill('swallow', 0.12, { blend: 0.05 }),
  wake: bladeSkill('wake', 0.4, { blend: 0.08 }),
  hallow: bladeSkill('hallow', 0.8, { blend: 0.12 }),
  verdict: bladeSkill('verdict', 0.5, { blend: 0.1 }),
  eclipsecut: bladeSkill('eclipsecut', 0.76, { blend: 0.14 }),
  eclipsecut_k: bladeSkill('eclipsecut_k', 0.5, { blend: 0.09 }),
  winteredge: bladeSkill('winteredge', 0.66, { blend: 0.1 }),
  noon: bladeSkill('noon', 0.7, { blend: 0.14, rootLock: false }),
  rally: bladeSkill('rally', 0.6, { blend: 0.12, rootLock: false }),
  // #97, #221: the shield held up, legs free to walk; let go, both end (`lowerGuard`).
  shield_parry: bladeSkill('shield_parry', 1.56, { blend: 0.05, rootLock: false }, 'upper'),
  tower: bladeSkill('tower', 2.6, { blend: 0.09, rootLock: false }, 'upper'),
  // #104: the blade laid across before the chest, legs free to walk.
  rime: bladeSkill('rime', 1.7, { blend: 0.08, rootLock: false }, 'upper'),
  // #218: the bow. The parting leap has the legs of a jump until the feet are down.
  longshot: bladeSkill('longshot', 0.72, { blend: 0.14 }, 'full', 'Idle_Loop'),
  fivefold: bladeSkill('fivefold', 0.4, { blend: 0.12 }, 'full', 'Idle_Loop'),
  arrowfall: bladeSkill('arrowfall', 0.5, { blend: 0.14 }, 'full', 'Idle_Loop'),
  partingshot: bladeSkill('partingshot', 0.46, { blend: 0.07, pre: { clip: 'NinjaJump_Start', from: 0.08, duration: 0.42, rate: 0.9 } }, 'full', 'Idle_Loop'),
  homeward: bladeSkill('homeward', 0.42, { blend: 0.12, rootLock: false }, 'upper', 'Idle_Loop'),
  tailwind: bladeSkill('tailwind', 0.42, { blend: 0.12, rootLock: false }, 'upper', 'Idle_Loop'),
  horizon: bladeSkill('horizon', 1.4, { blend: 0.18 }, 'full', 'Idle_Loop'),
};

export const ACTION_ANIMS: Record<Exclude<ActionId, 'basic'>, ActionAnim> = {
  ...BLADE_ANIMS,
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
  // #97: Rune Mirror: an open palm thrown up, held for the pane's half second.
  // #221: as long as the pane can be held; let go, it ends (`lowerGuard`).
  parry_ward: upper('Spell_Simple_Enter', 0.1, 0.04, 3.1, 0.18, { blend: 0.06, keys: [[0, 0.25], [0.05, 0.46], [0.6, 0.5], [3.3, 0.53]] }),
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
  zolgrand: full('Push_Loop', 0.1, 1.25, 1.75, 0.45, { rootLock: true, blend: 0.2 }),
  cannon: full('Push_Loop', 0.1, 0.16, 3.0, 0.4, { rootLock: true }),
  // Dawnbringer: the gathered sphere thrown overhand.
  dawnbringer: full('OverhandThrow', 0.2, 0.22, 0.14, 0.4, { rootLock: true, ...HURL }),
  // #26 Anime Arts II.
  // Chains of Dawn: a palm planted on the earth; the yank is a hooked pull.
  chains: full('Farm_PlantSeed', 0.25, 0.2, 0.12, 0.34, { strike: [0.05, 0.24, 0.6, 0.72, 0.85], tail: { seconds: 0.15, to: 0.95 } }),
  chains_yank: full('Melee_Hook', 0.1, 0.12, 0.14, 0.32, { ...HOOK }),
  // #101: both palms driven down and the ground answers; the rock hauled up out of it and thrown overhand.
  upheaval: full('Farm_PlantSeed', 0.25, 0.22, 0.14, 0.34, { strike: [0.05, 0.24, 0.6, 0.72, 0.85], tail: { seconds: 0.15, to: 0.95 } }),
  boulder: full('OverhandThrow', 0.2, 0.55, 0.14, 0.36, { rootLock: true, ...HURL }),
  // #101 Storm, Gale and Solar: a lunge that lets the bolt go; the sky called with the hand held high; the
  // whole body wound up and turned with the wind; a scoop from the ground up; a low sweep that throws the fire along it.
  chainbolt: full('Punch_Cross', 0.12, 0.28, 0.12, 0.32, { strike: [0.03, 0.14, 0.215, 0.27, 0.5], tail: { seconds: 0.2, to: 0.7 } }),
  stormcloud: full('Spell_Simple_Enter', 0, 0.32, 0.16, 0.42, { rootLock: true, strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  cyclone: full('Melee_Hook', 0.1, 0.34, 0.16, 0.38, { rootLock: true, ...HOOK }),
  updraft: full('Sword_Regular_A', 0.05, 0.24, 0.14, 0.36, { ...RISING }),
  wildfire: full('Sword_Regular_B', 0.06, 0.3, 0.14, 0.36, { rootLock: true, ...BACKHAND }),
  // #104: both palms pushed forward and the wall lights before them; a hand thrown up and the dome closes; the
  // water called up with a rising sweep; the wind set turning with an open arm.
  lattice: full('Push_Loop', 0.1, 0.16, 0.2, 0.32, { speed: 1.4 }),
  cloister: full('Spell_Simple_Enter', 0, 0.2, 0.2, 0.34, { strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  veil: upper('Sword_Regular_A', 0.04, 0.18, 0.12, 0.3, { ...RISING }),
  galewheel: upper('Sword_Regular_B', 0.06, 0.12, 0.12, 0.28, { ...BACKHAND }),
  // #101 Tide: the wave shoved out with the whole body; the ball drawn up and shut; both arms raised for the rain.
  riptide: full('Push_Loop', 0.1, 0.34, 0.3, 0.38, { rootLock: true, pre: { clip: 'Farm_PlantSeed', from: 0.2, duration: 0.2, rate: 1.4 } }),
  waterprison: full('Melee_Hook', 0.05, 0.2, 0.14, 0.34, { ...HOOK }),
  rainfall: full('Spell_Simple_Enter', 0.0, 0.14, 0.14, 0.36, { strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  // #101 Frost: the volley gathered overhead and hurled; the wall hauled up out of the ground.
  icespears: full('OverhandThrow', 0.2, 0.5, 0.5, 0.34, { rootLock: true, ...HURL }),
  glacier: full('Farm_PlantSeed', 0.25, 0.24, 0.16, 0.36, { rootLock: true, strike: [0.05, 0.24, 0.6, 0.72, 0.85], tail: { seconds: 0.15, to: 0.95 } }),
  // Ice called up out of the ground with a low sweep, and burst with a hard backhand.
  frostbreak: upper('Sword_Regular_A', 0.04, 0.16, 0.12, 0.28, { ...RISING }),
  frostbreak_burst: upper('Sword_Regular_B', 0.06, 0.1, 0.12, 0.3, { ...BACKHAND }),
  // #112: an open hand held out while the circles fire past it; the staff lifted to the sky and brought down.
  zoltrain: upper('Spell_Simple_Enter', 0.1, 0.1, 0.95, 0.3, { blend: 0.08, keys: [[0, 0.2], [0.1, 0.46], [1.05, 0.52], [1.35, 0.53]] }),
  zolrain: full('Spell_Simple_Enter', 0, 0.24, 0.2, 0.4, { strike: [0.04, 0.2, 0.46, 0.51, 0.53] }),
  // Convergence: the circles set with an open hand, then the hand shuts on them.
  zolring: full('Melee_Hook', 0.05, 0.16, 0.14, 0.34, { ...HOOK }),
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

/** Names one attack: its choreography, or the clip it plays. */
export function attackName(anim: ActionAnim): string {
  return anim.swing?.id ?? anim.clip;
}

const twin = (id: keyof typeof TWIN_SWINGS, extra: Extra): ActionAnim => {
  const spec: SwingSpec = TWIN_SWINGS[id];
  const length = spec.keys[spec.keys.length - 1].t;
  return anim('full', 'Sword_Idle', 0, spec.release, spec.active, +(length - spec.release - spec.active).toFixed(3), { swing: spec, rootLock: true, smear: true, ...extra });
};
/** Skills other blades have too, as two swords do them: the same moments, both hands at work. */
export const TWIN_ANIMS: Partial<Record<ActionId, ActionAnim>> = {
  thunderstep: twin('thunderstep', { cancelableAfter: 0.46, blend: 0.12 }),
  emberbrand: twin('emberbrand', { cancelableAfter: 0.6, blend: 0.12, rootLock: false }),
  hundredfold: twin('hundredfold', { blend: 0.05 }),
  moonfang: twin('moonfang', { blend: 0.06, rootLock: false }),
};
