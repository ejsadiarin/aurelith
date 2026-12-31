/**
 * Per-ability audio cues (#17, rebuilt in #108): a data table, no switch chains.
 * Each cue has layers (charge, release, impact, tail). A skill is built from the
 * palette of its element (recorded thunder, wind, water, fire, ice, stone and
 * steel, plus soft synthesis for light, void and arcane) and from its weight.
 * How loud a cue ends up is not decided here: `levels.ts` trims every cue to its
 * tier, measured by `scripts/audio-levels.ts`.
 */
import { CUE_TRIM } from './levels';
import { BODIES, HARD_BODIES, MATTERS, TOUCHES, type Body, type Matter, type Touch } from './matter';

/** Sample families shipped in `public/assets/audio/sfx/<family>_<n>.ogg`. */
export const SAMPLE_FAMILIES = {
  // Recordings (#108), every member of a family at the same loudness: `scripts/assets/build-sfx.ts`.
  thunder_crack: 4,
  thunder_roll: 4,
  spark: 3,
  wind_gust: 4,
  wind_rush: 3,
  wind_loop: 1,
  wind_howl: 1,
  air: 3,
  splash: 4,
  splash_big: 3,
  wave: 3,
  water_loop: 1,
  rain_loop: 1,
  drip: 3,
  bubble: 2,
  fire_whoosh: 4,
  fire_roar: 3,
  fire_loop: 1,
  ice_crack: 4,
  ice_shatter: 3,
  ice_freeze: 3,
  rock_hit: 5,
  rock_crumble: 3,
  rock_burst: 3,
  blast: 3,
  void_in: 2,
  swish: 5,
  swish_heavy: 4,
  draw: 3,
  clang: 4,
  bow_shot: 3,
  arrow_fly: 3,
  arrow_thud: 3,
  // The layers of a landed hit: contact, smack, weight, timber, armour, grit, pressed air.
  hit_cut: 5,
  hit_flesh: 5,
  hit_body: 4,
  hit_chop: 4,
  hit_plate: 4,
  hit_dust: 4,
  hit_force: 4,
  // What it meets (#153): bone and frames, soil.
  hit_bone: 4,
  hit_earth: 5,
  strain: 3,
  // Forged (#153): designed whole, crisp from the attack on (`scripts/assets/forge`).
  steel_hit: 5,
  steel_big: 3,
  magic_steel: 3,
  arrow_steel: 3,
  wood_cut: 5,
  wood_axe: 3,
  wood_push: 3,
  wood_break: 3,
  grass_cut: 5,
  sand_hit: 4,
  snow_hit: 4,
  water_cut: 5,
  stone_edge: 5,
  ice_hit: 4,
  zap: 4,
  ice_spike: 4,
  fire_blast: 3,
  wind_slash: 4,
  cyclone_loop: 1,
  zol: 3,
  zol_breath: 3,
  zol_big: 2,
  zol_grand: 1,
  zol_draw: 1,
  zol_hit: 3,
  purple_draw: 1,
  purple_blast: 1,
  earth_tear: 3,
  light_bloom: 2,
  // The Hollow Warden (#152).
  warden_roar: 2,
  warden_growl: 3,
  warden_swing: 3,
  warden_slam: 3,
  warden_step: 3,
  warden_draw: 1,
  warden_bones: 4,
  warden_armour: 4,
  warden_breath: 3,
  warden_effort: 4,
  warden_wake: 1,
  warden_strain: 1,
  warden_lift: 1,
  warden_drag: 3,
  warden_fall: 1,
  court_air: 1,
  sky_turn: 1,
  thunder_far: 3,
  // The white dragon of Caldrath (#265).
  dragon_in: 2,
  dragon_out: 3,
  dragon_wing: 4,
  dragon_claw: 3,
  dragon_land: 2,
  dragon_call: 1,
  // Kenney (#17).
  punch_heavy: 4,
  punch: 4,
  soft_heavy: 3,
  wood_heavy: 3,
  wood_crack: 3,
  bell: 2,
  step_grass: 5,
  step_stone: 5,
  step_dirt: 5,
  step_wood: 4,
  cloth: 4,
  creak: 3,
  ui_error: 2,
  ui_chime: 2,
} as const;

export type SampleFamily = keyof typeof SAMPLE_FAMILIES;

/** Families heard in one place only: fetched when somebody comes within earshot of it (`AudioDirector.loadPlace`), never at the start. */
export const PLACE_FAMILIES = (Object.keys(SAMPLE_FAMILIES) as SampleFamily[]).filter((f) => f.startsWith('dragon_'));

/** Families the combat group loads lazily (everything but UI, steps and the places' own loads with it). */
export const COMBAT_FAMILIES = (Object.keys(SAMPLE_FAMILIES) as SampleFamily[]).filter(
  (f) => !f.startsWith('ui_') && !f.startsWith('step_') && !PLACE_FAMILIES.includes(f),
);

export type SynthLayer =
  /** Sine drop for sub-bass weight (40–60 Hz region). */
  | { k: 'sub'; f0: number; f1: number; dur: number; peak: number; at?: number }
  /** Band-passed noise sweep: air under a recording. */
  | { k: 'whoosh'; f0: number; f1: number; dur: number; peak: number; q?: number; at?: number }
  /** Saturated low noise: rumble. */
  | { k: 'crunch'; f0: number; f1: number; dur: number; peak: number; at?: number }
  /** A soft pitched sweep. Never a saw or a square: those are the sci-fi guns #108 took out. */
  | { k: 'zap'; wave: 'sine' | 'triangle' | 'sawtooth'; f0: number; f1: number; dur: number; peak: number; at?: number }
  | { k: 'bell'; midi: number; dur: number; peak: number; at?: number }
  /** A wordless choir chord that swells and fades. */
  | { k: 'choir'; midi: readonly number[]; dur: number; peak: number; at?: number }
  /** `n` glassy pings scattered over `dur`. */
  | { k: 'shimmer'; midi: readonly number[]; dur: number; peak: number; n?: number; at?: number }
  /** Electrical ticks. */
  | { k: 'static'; dur: number; peak: number; hp?: number; at?: number }
  /** Water: a splash body plus a short bubble chirp. */
  | { k: 'splash'; f0: number; dur: number; peak: number; at?: number };

export interface SampleLayer {
  family: SampleFamily;
  gain: number;
  rate?: number;
  at?: number;
  /** Cut to this many seconds with a fade; longer than the recording, it loops. */
  dur?: number;
  /** Fade in, seconds. */
  in?: number;
  /** The share of plays it is heard in (default always): no two blows are built the same. */
  odds?: number;
  /** Low-pass and high-pass, Hz. */
  lp?: number;
  hp?: number;
}

export interface CueLayer {
  samples?: SampleLayer[];
  synth?: SynthLayer[];
}

export interface ChargeLayer {
  /** What breathes under the charge: looped recordings of the element, or `static`. */
  beds: readonly { family: SampleFamily | 'static'; gain: number; rate?: number }[];
  /** The low-pass over the beds, Hz, at ratio 0 and 1: the charge brightens, its pitch never climbs. */
  from: number;
  to: number;
  /** Quiet steady partials that fade in with the charge. */
  notes: readonly number[];
  /** Their level (default 0.06). */
  shimmer?: number;
  gain: number;
}

/** How loud a cue is meant to be (`TIER_LUFS`). */
export type Tier = 'step' | 'faint' | 'tell' | 'basic' | 'hit' | 'blow' | 'soft' | 'skill' | 'heavy' | 'roar' | 'ultimate';

export interface AudioCue {
  release: CueLayer;
  impact?: CueLayer;
  tail?: CueLayer;
  charge?: ChargeLayer;
  /** Voice priority: big arts are never stolen by small hits. */
  priority: number;
  /** Cataclysm cues duck the music and cut SFX for the impact-silence beat. */
  weight?: 'light' | 'heavy' | 'cataclysm';
  /** Loudness tier; by default from `weight`. */
  tier?: Tier;
  /** The impact's own tier: a blow stands over the swing before it. */
  impactTier?: Tier;
}

/**
 * Loudness of the loudest 400 ms before the SFX bus, LUFS. A long sound sits
 * lower: 1.5 dB per doubling of its length past one second (`targetLufs`).
 */
export const TIER_LUFS: Record<Tier, number> = { step: -36, faint: -29, tell: -26, basic: -25, hit: -20, blow: -18, soft: -22.5, skill: -16.5, heavy: -12.5, roar: -9.5, ultimate: -8 };

export function cueTier(cue: AudioCue): Tier {
  return cue.tier ?? (cue.weight === 'cataclysm' ? 'ultimate' : cue.weight === 'heavy' ? 'heavy' : 'skill');
}

/** What a part of a cue should measure. A wind-up before its own impact sits 3 dB under it. */
export function targetLufs(cue: AudioCue, part: 'release' | 'impact', seconds: number): number {
  const own = part === 'impact' ? cue.impactTier : undefined;
  const under = part === 'release' && cue.impact ? 3 : 0;
  return TIER_LUFS[own ?? cueTier(cue)] - under - 1.5 * Math.log2(Math.max(1, seconds));
}

/** The measured trim that brings a cue part to its tier (linear gain, 1 when unmeasured). */
export function cueTrim(id: string, part: 'release' | 'impact'): number {
  const t = CUE_TRIM[id];
  return t ? 10 ** (t[part === 'release' ? 0 : 1] / 20) : 1;
}

// ---- building blocks ------------------------------------------------------------

const s = (family: SampleFamily, gain: number, o: Omit<SampleLayer, 'family' | 'gain'> = {}): SampleLayer => ({ family, gain, ...o });
const sub = (f0: number, f1: number, dur: number, peak: number, at = 0): SynthLayer => ({ k: 'sub', f0, f1, dur, peak, at });
const bell = (midi: number, dur: number, peak: number, at = 0): SynthLayer => ({ k: 'bell', midi, dur, peak, at });
const L = (samples: SampleLayer[], synth: SynthLayer[] = []): CueLayer => ({ samples, synth });

/** Several layers as one. */
const mix = (...layers: CueLayer[]): CueLayer => ({
  samples: layers.flatMap((l) => l.samples ?? []),
  synth: layers.flatMap((l) => l.synth ?? []),
});
/** A layer later, and quieter or louder. */
const after = (at: number, layer: CueLayer, gain = 1): CueLayer => ({
  samples: layer.samples?.map((l) => ({ ...l, at: (l.at ?? 0) + at, gain: l.gain * gain })),
  synth: layer.synth?.map((l) => ({ ...l, at: (l.at ?? 0) + at, peak: l.peak * gain })),
});
const at = (gain: number, layer: CueLayer): CueLayer => after(0, layer, gain);

/**
 * What a blow feels like when it lands. `r` as below; every layer starts with the
 * contact, and nothing in here rings.
 */
const BLOW = {
  /** An edge going in. */
  edge: (r = 1, gain = 1): CueLayer => L([s('hit_cut', gain, { rate: r })]),
  /** Something that gives. */
  flesh: (r = 1, gain = 1): CueLayer => L([s('hit_flesh', gain, { rate: r })]),
  /** 70–180 Hz: the weight behind it. */
  weight: (r = 1, gain = 1): CueLayer => L([s('hit_body', gain, { rate: r })]),
  chop: (r = 1, gain = 1): CueLayer => L([s('hit_chop', gain, { rate: r })]),
  /** Worn armour, now and then. */
  plate: (r = 1, gain = 0.5, odds = 0.5): CueLayer => L([s('hit_plate', gain, { rate: r, odds })]),
  /** What comes off it. */
  dust: (gain = 0.5, odds = 0.7, r = 1): CueLayer => L([s('hit_dust', gain, { rate: r, at: 0.03, odds })]),
  /** A wall of pressed air. */
  force: (r = 1, gain = 1): CueLayer => L([s('hit_force', gain, { rate: r })]),
};

/**
 * The element palettes. `r` is playback speed: under 1 is bigger and slower,
 * over 1 smaller and quicker.
 */
const GALE = {
  /** Air starting to move. */
  breath: (r = 1): CueLayer => L([s('wind_gust', 0.9, { rate: r })]),
  /** A hard, fast gust. */
  rush: (r = 1): CueLayer => L([s('wind_rush', 1, { rate: r })]),
  /** Wind that stays for `dur` seconds, with a far howl in it. */
  stay: (dur: number, r = 1, howl = 0.25): CueLayer => L([s('wind_loop', 1, { rate: r, dur, in: dur * 0.3 }), s('wind_howl', howl, { rate: r, dur, in: dur * 0.4 })]),
  /** A razor edge of air. */
  edge: (r = 1): CueLayer => L([s('wind_slash', 1, { rate: r })]),
};
const STORM = {
  /** Static gathering, before anything strikes. */
  charge: (dur: number, peak = 0.2): CueLayer => L([s('spark', peak * 3, { dur: Math.max(0.3, dur), in: dur * 0.4 })]),
  /** A small dry snap of current. */
  snap: (r = 1): CueLayer => L([s('zap', 1, { rate: r })]),
  /** A strike close by. */
  crack: (r = 1): CueLayer => L([s('thunder_crack', 1, { rate: r }), s('zap', 0.4, { rate: r })]),
  /** Thunder going away over the hills. */
  roll: (gain = 0.7, r = 1): CueLayer => L([s('thunder_roll', gain, { rate: r })]),
};
const TIDE = {
  /** Water drawn into a swing. */
  flow: (r = 1): CueLayer => L([s('wave', 0.8, { rate: 1.35 * r, dur: 0.9 / r }), s('water_loop', 0.7, { rate: r, dur: 0.7 / r, in: 0.12 })]),
  splash: (r = 1): CueLayer => L([s('splash', 1, { rate: r })]),
  /** A whole body of water coming down. */
  crash: (r = 1): CueLayer => L([s('splash_big', 1, { rate: r }), s('wave', 0.6, { rate: r, at: 0.15 })]),
  /** What is left running off. */
  drain: (dur = 1.2, r = 1): CueLayer => L([s('water_loop', 0.55, { rate: r, dur, in: 0.1 }), s('drip', 0.5, { at: dur * 0.7 })]),
  /** Water closing over something. */
  close: (r = 1): CueLayer => L([s('bubble', 0.9, { rate: 0.85 * r }), s('bubble', 0.6, { rate: 0.7 * r, at: 0.16 }), s('splash', 0.5, { rate: 0.7 * r })]),
};
const SOLAR = {
  /** Fire catching on something. */
  kindle: (r = 1): CueLayer => L([s('fire_whoosh', 1, { rate: r })]),
  /** A big flame with body. */
  roar: (r = 1): CueLayer => L([s('fire_roar', 1, { rate: r }), s('fire_loop', 0.5, { rate: 1.1 * r, dur: 1.6 / r, in: 0.2 })]),
  /** Burning on, with its crackle. */
  burn: (dur: number, gain = 0.8): CueLayer => L([s('fire_loop', gain, { dur, in: Math.min(0.3, dur * 0.2) })]),
  /** An explosion that is made of fire. */
  blast: (r = 1): CueLayer => L([s('fire_blast', 1, { rate: r })]),
};
const FROST = {
  /** Cold creeping over a surface. */
  creep: (r = 1): CueLayer => L([s('ice_freeze', 1, { rate: r })]),
  crack: (r = 1): CueLayer => L([s('ice_crack', 1, { rate: r })]),
  shatter: (r = 1): CueLayer => L([s('ice_shatter', 1, { rate: r })]),
  /** Thin cold air, ice ticking somewhere in it. */
  chill: (dur = 0.8): CueLayer => L([s('air', 0.4, { rate: 0.75, dur: Math.min(1, dur) }), s('ice_crack', 0.16, { rate: 0.8, at: dur * 0.4, odds: 0.7 })]),
};
const STONE = {
  /** Rock moving against rock. */
  grind: (r = 1, dur = 1.1): CueLayer => L([s('earth_tear', 1, { rate: r, dur })]),
  hit: (r = 1): CueLayer => L([s('rock_hit', 1, { rate: r })]),
  /** Rock bursting out of the ground or apart. */
  burst: (r = 1): CueLayer => L([s('rock_burst', 1, { rate: r })]),
  /** Pieces coming down. */
  fall: (gain = 0.6, r = 1): CueLayer => L([s('rock_crumble', gain, { rate: r })]),
};
const LIGHT = {
  /** Soft low bells going up. */
  bells: (gain = 1, notes: readonly number[] = [50, 57, 62, 69]): CueLayer => L([], notes.map((midi, i) => bell(midi, 1.1 - i * 0.1, 0.05 * gain, i * 0.07))),
  /** Light opening over someone. */
  bloom: (r = 1): CueLayer => L([s('light_bloom', 1, { rate: r })]),
  choir: (dur: number, peak = 0.22, midi: readonly number[] = [62, 69, 74]): CueLayer => L([], [{ k: 'choir', midi, dur, peak }]),
};
const VOID = {
  /** Sound drawn inward. */
  inhale: (r = 1): CueLayer => L([s('void_in', 1, { rate: r })], [{ k: 'zap', wave: 'sine', f0: 120, f1: 46, dur: 1.1 / r, peak: 0.1 }]),
  /** And let go, far down. */
  drop: (r = 1): CueLayer => L([s('blast', 1, { rate: 0.75 * r })], [sub(74, 26, 1.1 / r, 0.3)]),
  hum: (dur: number, peak = 0.16): CueLayer => L([], [{ k: 'choir', midi: [38, 45, 50], dur, peak }]),
};
const ARCANE = {
  /** Air stirring round a spell: a breath, never a ping. */
  breath: (dur = 0.5, gain = 0.4): CueLayer => L([s('air', gain, { rate: 0.7, lp: 1900, dur }), s('wind_gust', gain, { rate: 1.3, lp: 1500, dur: Math.max(0.4, dur) })]),
  /** A clean line of air, the shot itself. */
  rush: (r = 1): CueLayer => L([s('wind_rush', 0.8, { rate: 1.05 * r }), s('zol_breath', 0.35, { rate: 1.25 * r, dur: 0.4 })]),
  /** Where it lands: a pressure wave and the grit it lifts. */
  land: (r = 1): CueLayer => L([s('zol_hit', 1, { rate: r })]),
};
const STEEL = {
  swing: (r = 1): CueLayer => L([s('swish', 1, { rate: 0.92 * r })]),
  heave: (r = 1): CueLayer => L([s('swish_heavy', 1, { rate: r })]),
  /** An edge going into something, and the weight behind it. */
  cut: (r = 1): CueLayer => mix(BLOW.edge(r), BLOW.flesh(r, 0.6), BLOW.weight(r, 0.5)),
  chop: (r = 1): CueLayer => mix(BLOW.chop(r), BLOW.edge(0.8 * r, 0.5), BLOW.weight(0.85 * r, 0.9)),
  clang: (r = 1): CueLayer => L([s('steel_hit', 1, { rate: r })]),
  draw: (r = 1): CueLayer => L([s('draw', 0.8, { rate: r })]),
  plate: (r = 1): CueLayer => L([s('steel_big', 0.9, { rate: r })]),
};
/** A pane of light struck: dull glass, a push of air, one low note under it. */
const PANE = (r = 1, note = 57): CueLayer => mix(at(0.35, FROST.crack(r)), at(0.7, BLOW.force(1.2 * r)), L([], [bell(note, 0.6, 0.035)]));
const CLOTH = (r = 1, gain = 0.35): CueLayer => L([s('cloth', gain, { rate: r })]);
const FEET = (r = 1, gain = 0.8): CueLayer => L([s('step_dirt', gain, { rate: r }), s('soft_heavy', gain * 0.5, { rate: r })]);

/** Held charges: the breath of the element. */
const HOLD: Record<'gale' | 'storm' | 'solar' | 'light' | 'void', ChargeLayer> = {
  gale: { beds: [{ family: 'wind_loop', gain: 1, rate: 1.1 }], from: 500, to: 2400, notes: [], gain: 0.42 },
  storm: { beds: [{ family: 'static', gain: 0.5 }, { family: 'wind_loop', gain: 0.6, rate: 0.8 }], from: 900, to: 6000, notes: [], gain: 0.3 },
  solar: { beds: [{ family: 'fire_loop', gain: 1, rate: 0.9 }, { family: 'wind_loop', gain: 0.35, rate: 0.8 }], from: 500, to: 3200, notes: [], gain: 0.6 },
  light: { beds: [{ family: 'fire_loop', gain: 0.5, rate: 0.8 }, { family: 'wind_loop', gain: 0.5 }], from: 450, to: 2000, notes: [62, 69, 74, 81], shimmer: 0.07, gain: 0.55 },
  void: { beds: [{ family: 'wind_loop', gain: 1, rate: 0.55 }], from: 260, to: 800, notes: [38, 45], shimmer: 0.12, gain: 0.65 },
};

/** The eleven Water Forms: one element, each its own size, movement and weight. */
const TIDAL: AudioCue[] = [
  // First, Water Surface Slash: one clean cut through water.
  { release: mix(STEEL.swing(0.95), TIDE.flow(1.15)), impact: mix(STEEL.cut(), TIDE.splash(1.05)), priority: 2 },
  // Second, Water Wheel: a full turn.
  { release: mix(STEEL.heave(), TIDE.flow(0.85)), impact: mix(STEEL.cut(0.9), TIDE.splash(0.85)), priority: 2 },
  // Third, Flowing Dance: long and winding.
  { release: mix(at(0.7, STEEL.swing(1.1)), after(0.28, STEEL.swing(1.2), 0.6), TIDE.flow(0.7)), impact: TIDE.splash(1.2), priority: 2 },
  // Fourth, Striking Tide.
  { release: mix(STEEL.swing(1.05), TIDE.flow(1.3)), impact: mix(STEEL.cut(), TIDE.splash(0.95)), priority: 2 },
  // Fifth, Blessed Rain: hardly a blow at all.
  { release: L([s('rain_loop', 0.9, { dur: 1.5, in: 0.3 }), s('swish', 0.35, { rate: 0.9 })]), impact: L([s('drip', 1), s('drip', 0.8, { at: 0.09 }), s('splash', 0.7, { rate: 1.10 })]), priority: 2, tier: 'skill' },
  // Sixth, Whirlpool.
  { release: mix(at(0.7, STEEL.heave(0.9)), L([s('water_loop', 1, { rate: 0.75, dur: 1.5, in: 0.25 }), s('bubble', 0.7, { at: 0.2, rate: 0.8 })])), impact: mix(TIDE.close(), TIDE.splash(0.8)), priority: 2 },
  // Seventh, Drop Ripple Thrust: a point, a drop.
  { release: mix(STEEL.swing(1.35), after(0.05, L([s('drip', 1)]))), impact: mix(STEEL.cut(1.15), L([s('drip', 0.9, { at: 0.04 }), s('splash', 0.5, { rate: 1.06 })])), priority: 2, tier: 'heavy', impactTier: 'skill' },
  // Eighth, Waterfall Basin: straight down.
  { release: mix(STEEL.heave(0.85), TIDE.flow(0.8)), impact: mix(TIDE.crash(1.1), STEEL.chop(0.9)), priority: 2 },
  // Ninth, Splashing Water Flow: running steps.
  { release: L([s('splash', 0.5, { rate: 1.10 }), s('splash', 0.45, { rate: 1.19, at: 0.17 }), s('splash', 0.4, { rate: 1.27, at: 0.33 }), s('swish', 0.7, { rate: 1 })]), impact: mix(STEEL.cut(), TIDE.splash(1.1)), priority: 2, tier: 'heavy' },
  // Tenth, Constant Flux: the dragon.
  { release: mix(STEEL.heave(0.8), L([s('wave', 1, { rate: 0.9 }), s('splash_big', 0.5, { rate: 0.8, in: 0.3 })])), impact: mix(TIDE.crash(0.85), STEEL.chop(0.8)), tail: TIDE.drain(1.8, 0.85), priority: 3, weight: 'heavy' },
  // Eleventh, Dead Calm: one drop on still water.
  { release: L([s('drip', 1, { rate: 0.8 }), s('water_loop', 0.25, { rate: 0.7, dur: 1.2, in: 0.4 })], [bell(74, 1.6, 0.02, 0.02)]), impact: L([s('drip', 1, { rate: 0.9 }), s('swish', 0.4, { rate: 1.2 })]), priority: 2, tier: 'soft' },
];

/**
 * Basic attacks. `strong` is the critical, the killing and the heavy blow: the same
 * hit with more weight and a longer tail, never a higher one. It plays instead of
 * the impact, as the cue `basic:<weapon>:strong`.
 */
const basic = (release: CueLayer, impact: CueLayer, strong: CueLayer): { release: CueLayer; impact: CueLayer; strong: CueLayer } => ({ release, impact, strong });
const BOW = basic(
  // The string, and the arrow going away.
  L([s('bow_shot', 1), s('arrow_fly', 0.55, { at: 0.05, rate: 0.8 })]),
  mix(L([s('arrow_thud', 0.6)]), BLOW.edge(1, 0.85), BLOW.weight(1.1, 0.35), BLOW.flesh(1.15, 0.4)),
  mix(L([s('arrow_thud', 0.7, { rate: 0.88 })]), BLOW.edge(0.9, 0.95), BLOW.weight(0.85, 0.85), BLOW.flesh(1, 0.4)),
);
/** The staff's light is the sun's: its wave carries a lick of flame. */
const STAFF = basic(
  // A warm breath that swells, a low chord somewhere in it.
  mix(at(0.75, ARCANE.rush(0.9)), ARCANE.breath(0.6, 0.45), L([s('fire_whoosh', 0.3, { rate: 0.8, in: 0.08 })], [{ k: 'choir', midi: [50, 57, 62], dur: 0.75, peak: 0.12 }])),
  mix(BLOW.force(1.05), BLOW.flesh(1, 0.45), BLOW.edge(0.8, 0.5), L([s('fire_whoosh', 0.55, { rate: 1.1, dur: 0.32 })])),
  mix(BLOW.force(0.88, 1.1), BLOW.flesh(0.9, 0.45), BLOW.edge(0.75, 0.6), BLOW.weight(0.8, 0.65), L([s('fire_whoosh', 0.8, { rate: 0.95 })])),
);
const WARRIOR = basic(
  STEEL.swing(),
  mix(BLOW.edge(1, 1.1), BLOW.weight(1, 0.65), BLOW.flesh(1, 0.4)),
  mix(BLOW.edge(0.88, 1.3), BLOW.weight(0.8, 1.05), BLOW.flesh(0.88, 0.45)),
);
const BASIC: Record<string, ReturnType<typeof basic>> = {
  mage: STAFF,
  warrior: WARRIOR,
  ranger: BOW,
  katana: basic(
    // The air sliced: thin, quick and clean, nothing heavy under it.
    L([s('swish', 0.8, { rate: 1.16 }), s('arrow_fly', 0.75, { rate: 0.95, hp: 700 })]),
    // A clean cut: mostly edge, the weight close behind.
    mix(BLOW.edge(1.08, 1.15), BLOW.weight(1.05, 0.6), BLOW.flesh(1.1, 0.3)),
    mix(BLOW.edge(0.95, 1.2), after(0.045, BLOW.edge(0.88), 0.6), BLOW.weight(0.85, 1), BLOW.flesh(0.95, 0.35)),
  ),
  longsword: basic(
    // Broader steel: lower and wider.
    L([s('swish', 0.85, { rate: 0.88 }), s('swish_heavy', 0.4, { rate: 1.05 })]),
    mix(BLOW.edge(0.95, 1.1), BLOW.weight(0.95, 0.7), BLOW.flesh(0.95, 0.4)),
    mix(BLOW.edge(0.85, 1.3), BLOW.weight(0.78, 1.1), BLOW.flesh(0.85, 0.45)),
  ),
  twinblades: basic(
    L([s('swish', 0.85, { rate: 1.22 }), s('swish', 0.5, { rate: 1.34, at: 0.055, odds: 0.6 })]),
    // Light and quick: the second edge follows now and then.
    mix(BLOW.edge(1.15, 1.1), L([s('hit_cut', 0.5, { rate: 1.05, at: 0.05, odds: 0.5 })]), BLOW.weight(1.12, 0.6), BLOW.flesh(1.15, 0.3)),
    mix(BLOW.edge(1.02), after(0.05, BLOW.edge(0.95), 0.8), BLOW.weight(0.9, 1), BLOW.flesh(1, 0.35)),
  ),
  greataxe: basic(
    // A slow lift, then the head coming round just before it lands (0.63 s after the press): a lot of air, moved.
    mix(CLOTH(0.7, 0.3), after(0.4, L([s('swish_heavy', 1, { rate: 0.78 }), s('wind_rush', 0.35, { rate: 0.8, dur: 0.6, in: 0.12 })]))),
    mix(BLOW.chop(0.95, 1.1), BLOW.edge(0.85, 0.9), BLOW.weight(0.78, 0.6), BLOW.flesh(0.88, 0.35)),
    mix(BLOW.chop(0.8, 1.2), BLOW.edge(0.75, 1.2), BLOW.weight(0.66, 1.05), BLOW.flesh(0.8, 0.4)),
  ),
  spear: basic(
    // A thrust: a thin line of air, gone at once.
    mix(L([s('arrow_fly', 0.9, { rate: 1.1, hp: 500 }), s('swish', 0.55, { rate: 1.36 })]), CLOTH(1.2, 0.15)),
    // The point first, the shaft and the arm behind it.
    mix(BLOW.edge(1.05, 1), L([s('arrow_thud', 0.4, { rate: 0.95 })]), BLOW.weight(1, 0.6), BLOW.flesh(1.05, 0.45)),
    mix(BLOW.edge(0.9, 1.2), L([s('arrow_thud', 0.5, { rate: 0.8 })]), BLOW.weight(0.8, 1.05), BLOW.flesh(0.9, 0.5)),
  ),
  staff: STAFF,
  wand: basic(
    // Quicker and cooler than the staff.
    mix(at(0.7, ARCANE.rush(1.2)), ARCANE.breath(0.45, 0.35), L([s('wind_rush', 0.35, { rate: 1.3, in: 0.05 })], [{ k: 'choir', midi: [57, 64, 69], dur: 0.55, peak: 0.1 }])),
    mix(BLOW.force(1.2, 0.95), BLOW.flesh(1.12, 0.45), BLOW.edge(0.9, 0.65), BLOW.weight(1.1, 0.3)),
    mix(BLOW.force(1, 1.1), BLOW.flesh(1, 0.45), BLOW.edge(0.85, 0.8), BLOW.weight(0.88, 0.65)),
  ),
  runehands: basic(
    // A sleeve, a fist, and something low humming round it.
    mix(at(0.55, STEEL.swing(0.95)), CLOTH(1.3, 0.35), ARCANE.breath(0.4, 0.25), L([], [{ k: 'choir', midi: [45, 52, 57], dur: 0.5, peak: 0.11 }])),
    // And the air it shoves in front of it.
    mix(BLOW.flesh(1.05, 0.9), BLOW.force(1.15, 0.7), BLOW.edge(0.8, 0.4), BLOW.weight(1, 0.35)),
    mix(BLOW.flesh(0.9, 0.95), BLOW.force(0.9, 1), BLOW.weight(0.85, 0.7), BLOW.edge(0.78, 0.6)),
  ),
  bow: BOW,
};

/** What a body answers a blow with (#153), beside the weapon's own contact. */
const BODY: Record<Body, (r: number, touch: Touch) => CueLayer> = {
  // Cloth over dry bone.
  bone: (r) => mix(BLOW.flesh(r, 0.8), L([s('hit_bone', 0.9, { rate: r }), s('cloth', 0.35, { rate: r, at: 0.02 })])),
  // Steel on steel; an arrow's point; magic breaking on plate.
  armour: (r, touch) => L([s(touch === 'edge' ? 'steel_hit' : touch === 'axe' ? 'steel_big' : touch === 'force' ? 'magic_steel' : 'arrow_steel', 1, { rate: r })]),
  // Only here does a blow bring rubble down.
  stone: (r, touch) => mix(L([s(touch === 'edge' ? 'stone_edge' : 'rock_hit', 1, { rate: r }), s('rock_crumble', 0.3, { rate: 1.1 * r, at: 0.05 })]), touch === 'force' ? BLOW.force(r, 0.5) : L([])),
  // Hardly a body at all: air let out of something hollow.
  spirit: (r) => mix(L([s('wind_slash', 0.7, { rate: 0.8 * r }), s('air', 0.5, { rate: 0.85 * r, dur: 0.45 })]), BLOW.force(1.25 * r, 0.35)),
  // A sack of straw on a wooden post.
  straw: (r) => mix(BLOW.flesh(0.85 * r, 0.6), L([s('grass_cut', 0.8, { rate: 1.1 * r }), s('hit_bone', 0.4, { rate: 0.8 * r })])),
};

/** What the world answers with: one designed sound for an edge, a bigger one for the axe, and what magic and arrows make of it. */
const WORLD: Record<Matter, Record<Touch, CueLayer>> = {
  stone: { edge: L([s('stone_edge', 1)]), axe: L([s('rock_hit', 1, { rate: 0.85 }), s('stone_edge', 0.6, { rate: 0.75 }), s('rock_crumble', 0.5, { at: 0.05 })]), force: L([s('zol_hit', 0.5, { rate: 1.2 }), s('rock_hit', 0.8), s('rock_crumble', 0.35, { at: 0.04 })]), arrow: L([s('arrow_steel', 0.5, { rate: 1.1 }), s('stone_edge', 0.6, { rate: 1.2 })]) },
  wood: { edge: L([s('wood_cut', 1)]), axe: L([s('wood_axe', 1)]), force: L([s('wood_push', 1), s('zol_hit', 0.35, { rate: 1.3 })]), arrow: L([s('arrow_thud', 1)]) },
  leaf: { edge: L([s('grass_cut', 1, { rate: 1.2 })]), axe: L([s('grass_cut', 1, { rate: 0.95 }), s('swish_heavy', 0.4)]), force: L([s('grass_cut', 0.9, { rate: 1.1 }), s('wind_rush', 0.5)]), arrow: L([s('grass_cut', 0.7, { rate: 1.4 })]) },
  earth: { edge: L([s('hit_earth', 1)]), axe: L([s('hit_earth', 1, { rate: 0.8 }), s('rock_hit', 0.35, { rate: 0.75 }), s('rock_crumble', 0.35, { at: 0.06 })]), force: L([s('hit_earth', 0.9), s('zol_hit', 0.5)]), arrow: L([s('hit_earth', 0.7, { rate: 1.3 }), s('arrow_thud', 0.5)]) },
  // The blades of grass, and the ground they stand in.
  grass: { edge: L([s('grass_cut', 1)]), axe: L([s('grass_cut', 1, { rate: 0.85 }), s('hit_earth', 0.9, { rate: 0.8, at: 0.015 }), s('rock_crumble', 0.2, { at: 0.08 })]), force: L([s('grass_cut', 0.8), s('zol_hit', 0.45)]), arrow: L([s('grass_cut', 0.7, { rate: 1.3 }), s('arrow_thud', 0.4)]) },
  sand: { edge: L([s('sand_hit', 1)]), axe: L([s('sand_hit', 1, { rate: 0.82 }), s('sand_hit', 0.5, { rate: 1.1, at: 0.09 }), s('hit_earth', 0.6, { rate: 0.75 })]), force: L([s('sand_hit', 1), s('zol_hit', 0.4)]), arrow: L([s('sand_hit', 0.8, { rate: 1.3 })]) },
  snow: { edge: L([s('snow_hit', 1)]), axe: L([s('snow_hit', 1, { rate: 0.82 }), s('snow_hit', 0.6, { rate: 1.1, at: 0.07 }), s('hit_earth', 0.5, { rate: 0.7 })]), force: L([s('snow_hit', 1), s('zol_hit', 0.4)]), arrow: L([s('snow_hit', 0.8, { rate: 1.3 })]) },
  water: { edge: L([s('water_cut', 1)]), axe: L([s('splash_big', 1), s('water_cut', 0.5, { rate: 0.9 })]), force: L([s('splash', 1), s('zol_hit', 0.4)]), arrow: L([s('water_cut', 0.7, { rate: 1.35 })]) },
  ice: { edge: L([s('ice_hit', 1), s('stone_edge', 0.3, { rate: 1.2 })]), axe: L([s('ice_spike', 0.9, { rate: 0.9 }), s('ice_hit', 0.8, { rate: 0.85 })]), force: L([s('ice_hit', 0.9), s('zol_hit', 0.4)]), arrow: L([s('ice_hit', 0.8, { rate: 1.25 })]) },
};

/** What breaking ground and breaking things sounds like. */
const BREAKING: Record<Matter, CueLayer> = {
  stone: L([s('rock_burst', 1), s('rock_crumble', 0.5, { at: 0.12 })]),
  wood: L([s('wood_break', 1)]),
  leaf: L([s('grass_cut', 1, { rate: 0.9 }), s('grass_cut', 0.7, { rate: 1.1, at: 0.06 })]),
  earth: L([s('earth_tear', 0.8), s('hit_earth', 0.8, { rate: 0.75 })]),
  grass: L([s('earth_tear', 0.7), s('grass_cut', 0.8, { rate: 0.85 })]),
  sand: L([s('sand_hit', 1, { rate: 0.75 }), s('sand_hit', 0.7, { at: 0.08 }), s('hit_earth', 0.7, { rate: 0.7 })]),
  snow: L([s('snow_hit', 1, { rate: 0.75 }), s('snow_hit', 0.7, { at: 0.08 }), s('hit_earth', 0.6, { rate: 0.7 })]),
  water: L([s('splash_big', 1)]),
  ice: L([s('ice_shatter', 1)]),
};
const MEETINGS: Record<string, AudioCue> = Object.fromEntries([
  ...BODIES.flatMap((body) =>
    (HARD_BODIES.has(body) ? TOUCHES : (['edge'] as const)).flatMap((touch): [string, AudioCue][] => {
      const id = HARD_BODIES.has(body) ? `body:${body}:${touch}` : `body:${body}`;
      return [
        [id, { release: BODY[body](1, touch), priority: 1, tier: HARD_BODIES.has(body) ? 'hit' : 'soft' }],
        [`${id}:strong`, { release: BODY[body](0.88, touch), priority: 2, tier: HARD_BODIES.has(body) ? 'blow' : 'hit' }],
      ];
    }),
  ),
  ...MATTERS.flatMap((matter) => TOUCHES.map((touch): [string, AudioCue] => [`strike:${matter}:${touch}`, { release: WORLD[matter][touch], priority: 1, tier: touch === 'axe' ? 'blow' : 'hit' }])),
  ...MATTERS.map((matter): [string, AudioCue] => [`destroy:${matter}`, { release: BREAKING[matter], priority: 2 }]),
]);

const BASICS: Record<string, AudioCue> = Object.fromEntries(
  Object.entries(BASIC).flatMap(([hand, { release, impact, strong }]): [string, AudioCue][] => [
    [`basic:${hand}`, { release: { ...release }, impact, priority: 1, tier: 'basic', impactTier: 'hit' }],
    [`basic:${hand}:strong`, { release: strong, priority: 2, tier: 'blow' }],
  ]),
);

/** A pure voice: one swept tone. */
const zapAt = (wave: 'sine' | 'triangle' | 'sawtooth', f0: number, f1: number, dur: number, peak: number, at: number): SynthLayer => ({ k: 'zap', wave, f0, f1, dur, peak, at });

export const CUES: Record<string, AudioCue> = {
  // ---- basic attacks: a swing and a hit, a string and an arrow, a small spell ------------
  ...BASICS,
  // ---- and what they meet: a body, the world, thin air (then only the swing is heard) ------
  ...MEETINGS,

  // ---- arcane ----------------------------------------------------------------------------
  bolt: { release: mix(ARCANE.breath(0.35, 0.4), at(0.6, ARCANE.rush(1.15))), impact: ARCANE.land(1.05), priority: 1, tier: 'basic' },
  zoltraak: {
    // A line of killing magic; nothing while it is held, only the preview.
    release: L([s('zol', 1)]),
    impact: L([s('zol_hit', 1)]),
    priority: 4,
    tier: 'roar',
  },
  zoltraak_charged: {
    release: L([s('zol_big', 1)]),
    impact: L([s('zol_hit', 1, { rate: 0.85 }), s('blast', 0.6, { rate: 1.1 })]),
    priority: 5,
    weight: 'heavy',
    tier: 'ultimate',
  },
  // A barrage of light shots, one by one.
  zoltrain: {
    release: mix(...Array.from({ length: 12 }, (_, i) => after(0.3 + i * 0.075, L([s('zol', i % 3 ? 0.42 : 0.6, { rate: 1.12 + ((i * 5) % 4) * 0.07, dur: 0.4 })])))),
    impact: L([s('zol_hit', 0.9, { rate: 1.15 })]),
    tier: 'heavy',
    priority: 4,
  },
  // Shots falling from the sky.
  zolrain: {
    release: mix(GALE.breath(1.2), ...[0.6, 0.71, 0.82, 0.93, 1.04].map((t, i) => after(t, L([s('zol', 0.55, { rate: 1 + (i % 3) * 0.08, dur: 0.6 })])))),
    impact: L([s('zol_hit', 0.9, { rate: 1.08 })]),
    tier: 'heavy',
    priority: 4,
  },
  // Circles all round, then all of them at once; the last one from above falls behind them.
  zolring: {
    release: mix(L([s('zol_draw', 0.5, { rate: 1.5, dur: 0.55 })]), ...[0.55, 0.57, 0.6].map((t, i) => after(t, L([s('zol', 0.8, { rate: 0.94 + i * 0.09, dur: 0.6 })])))),
    impact: L([s('zol_hit', 1, { rate: 0.92 })]),
    tier: 'heavy',
    priority: 5,
  },
  // The Grand Circle: it draws the air in while it is written, then lets all of it go.
  zolgrand: {
    release: L([s('zol_grand', 1)]),
    impact: L([s('zol_hit', 1, { rate: 0.8 })]),
    tier: 'ultimate',
    impactTier: 'hit',
    priority: 6,
    weight: 'cataclysm',
  },
  zolgrand_gather: { release: L([s('zol_draw', 1)]), priority: 5, tier: 'heavy' },
  // One breath of air under a glide: no low end and never a steady tone, or it turns into an engine.
  glide_breath: { release: L([s('wind_gust', 1, { rate: 0.72, hp: 420, lp: 2600, in: 0.8 })]), priority: 1, tier: 'faint' },
  step: {
    release: mix(at(0.8, GALE.rush(1.4)), ARCANE.breath(0.25, 0.24)),
    // Arrival: a soft air-pop where the blink lands.
    impact: mix(CLOTH(1.3, 0.5), L([s('soft_heavy', 0.4, { rate: 1.3 })])),
    priority: 2,
    tier: 'soft',
  },
  rasengan: {
    charge: HOLD.gale,
    release: mix(GALE.rush(0.95), L([s('wind_loop', 0.7, { rate: 1.8, dur: 0.9, in: 0.05 })])),
    impact: mix(L([s('blast', 0.6, { rate: 1.15 }), s('punch_heavy', 0.5)]), GALE.rush(0.7)),
    tail: at(0.7, GALE.breath(0.9)),
    priority: 4,
    weight: 'heavy',
  },
  // ---- solar -----------------------------------------------------------------------------
  starfall: {
    release: mix(L([s('fire_roar', 0.8, { rate: 0.9, in: 0.35 }), s('wind_rush', 0.5, { rate: 0.7, at: 0.2 })])),
    impact: mix(SOLAR.blast(), STONE.hit(0.8)),
    tail: mix(after(0.2, STONE.fall(0.5)), SOLAR.burn(2, 0.5)),
    tier: 'roar',
    priority: 4,
    weight: 'heavy',
  },
  beam: {
    // A lance of the sun: struck like Zoltraak, but it burns.
    release: mix(SOLAR.kindle(1.15), L([s('zol_breath', 0.7, { rate: 0.9 }), s('fire_blast', 0.35, { rate: 1.35, dur: 0.8 })])),
    impact: mix(L([s('zol_hit', 0.6, { rate: 0.95 })]), SOLAR.kindle(1.3)),
    priority: 4,
    tier: 'heavy',
  },
  cannon: {
    charge: HOLD.solar,
    release: mix(SOLAR.roar(0.85), L([s('fire_loop', 1, { rate: 0.8, dur: 3, in: 0.2 }), s('wind_loop', 0.7, { rate: 0.9, dur: 3, in: 0.2 })]), LIGHT.choir(3, 0.14, [50, 57, 62])),
    impact: mix(L([s('rock_hit', 0.5, { rate: 0.9 })]), at(0.7, SOLAR.kindle())),
    tail: L([], [sub(60, 30, 1.2, 0.12)]),
    priority: 4,
    weight: 'heavy',
  },
  dawnbringer: {
    charge: HOLD.solar,
    release: mix(SOLAR.roar(0.6), LIGHT.choir(2.6, 0.2, [50, 57, 62, 69])),
    impact: mix(SOLAR.blast(0.75), L([s('blast', 0.7, { rate: 0.6, at: 0.05 })])),
    tail: mix(after(0.3, STONE.fall(0.6, 0.7)), SOLAR.burn(3.2, 0.7), LIGHT.choir(3, 0.1, [50, 57, 62])),
    priority: 5,
    weight: 'cataclysm',
  },
  // The Rising Sun (greataxe): a roar that gathers, then one slow, enormous blast.
  risingsun: {
    release: mix(L([s('fire_roar', 0.7, { rate: 0.7, in: 0.6 }), s('fire_roar', 0.9, { rate: 0.9, at: 0.7, in: 0.4 }), s('fire_loop', 0.8, { dur: 2.4, in: 0.6 })]), LIGHT.choir(2.4, 0.16, [50, 57, 62]), after(0.9, STEEL.heave(0.7), 0.5)),
    impact: mix(SOLAR.blast(0.65), L([s('fire_roar', 0.9, { rate: 0.6, at: 0.1 }), s('rock_burst', 0.6, { rate: 0.75, at: 0.06 })])),
    tail: mix(after(0.3, STONE.fall(0.6, 0.7)), SOLAR.burn(3.4, 0.8)),
    priority: 6,
    weight: 'cataclysm',
  },
  cinderquake: {
    release: mix(STEEL.heave(0.8), SOLAR.kindle(0.85)),
    impact: mix(STONE.burst(0.9), SOLAR.roar(1.1)),
    tail: SOLAR.burn(1.8, 0.6),
    tier: 'heavy',
    priority: 5,
    weight: 'heavy',
  },
  sunrend: {
    release: mix(STEEL.heave(0.75), SOLAR.roar(1.15)),
    impact: mix(STEEL.chop(0.75), SOLAR.blast(1.15)),
    tail: SOLAR.burn(1.4, 0.5),
    priority: 5,
    weight: 'heavy',
  },
  // Day's Arc: a burning axe, turning over and over on its way out.
  dayarc: {
    release: mix(STEEL.heave(0.85), at(0.8, SOLAR.kindle(1.05)), after(0.26, STEEL.heave(0.95), 0.6), after(0.5, STEEL.heave(1), 0.45), SOLAR.burn(1.2, 0.5)),
    impact: mix(STEEL.chop(0.9), at(0.6, SOLAR.kindle(1.2))),
    priority: 4,
  },
  // Unbowed: a stance set in iron, and the heat going back out.
  unbowed: {
    release: mix(STEEL.plate(0.6), FEET(0.65, 0.7), at(0.5, SOLAR.kindle(0.75))),
    impact: mix(SOLAR.roar(1.1), L([s('punch_heavy', 0.7, { rate: 0.85 })])),
    priority: 4,
  },
  wildfire: { release: mix(CLOTH(0.7), SOLAR.kindle(0.9), at(0.4, GALE.breath(1.2))), impact: mix(SOLAR.roar(1.1), at(0.5, SOLAR.kindle())), tier: 'roar', priority: 4 },
  // Dry grass catching, a handful at a time.
  wildfire_catch: { release: mix(at(0.5, SOLAR.kindle(1.3)), SOLAR.burn(1.2, 0.8)), priority: 1, tier: 'faint' },
  // #160: the second weapon comes out: steel from its scabbard, or a breath of light.
  second_steel: { release: mix(STEEL.draw(1.12), after(0.05, STEEL.swing(1.15), 0.5)), priority: 3, tier: 'skill' },
  second_magic: { release: L([s('zol_draw', 1, { rate: 1.25, dur: 0.6 }), s('wind_rush', 0.5, { rate: 1.2 })]), priority: 3, tier: 'skill' },
  emberbrand: { release: mix(STEEL.draw(1.1), L([s('fire_loop', 0.5, { dur: 0.6, in: 0.2 })])), priority: 3, tier: 'soft' },
  emberbrand_light: { release: mix(SOLAR.kindle(0.9), SOLAR.burn(1.4, 0.6), at(0.4, STEEL.draw(0.9))), priority: 4 },
  // Quenched: a hiss.
  emberbrand_out: { release: L([s('air', 0.9, { rate: 0.6 }), s('fire_loop', 0.4, { dur: 0.6 })]), priority: 4, tier: 'soft' },
  // #285: a hammer on hot iron, and the anvil that sings after it; iron into the tub.
  'smith:strike': { release: L([s('steel_hit', 0.9, { rate: 1.18 }), s('clang', 0.4, { rate: 1.45, at: 0.012 }), s('wood_push', 0.25, { rate: 0.8 })]), priority: 1, tier: 'hit' },
  'smith:quench': { release: L([s('splash', 0.5, { rate: 1.1 }), s('air', 0.9, { rate: 0.72, at: 0.05 }), s('fire_loop', 0.35, { dur: 1.1, at: 0.08 })]), priority: 1, tier: 'soft' },
  sunfall: { release: mix(CLOTH(0.6), at(0.8, STEEL.heave(0.85)), at(0.5, SOLAR.kindle(0.8))), impact: STEEL.chop(0.8), priority: 4 },
  sunfall_leap: { release: mix(FEET(0.8), at(0.7, GALE.breath(1.4)), at(0.5, SOLAR.kindle(0.9))), priority: 3 },
  sunfall_land: { release: mix(L([s('fire_blast', 1, { rate: 0.9, dur: 1.3 })]), STONE.hit(0.75)), tier: 'roar', priority: 5, weight: 'heavy' },
  noon: { release: mix(CLOTH(0.6), at(0.5, STEEL.heave(0.9)), at(0.4, SOLAR.kindle(0.8))), priority: 3 },
  noon_high: { release: mix(STEEL.plate(0.6), FEET(0.6, 0.6), SOLAR.roar(0.9), LIGHT.choir(1.8, 0.16, [50, 57, 62])), priority: 5 },
  noon_out: { release: mix(L([s('air', 0.6, { rate: 0.6 }), s('fire_loop', 0.5, { dur: 1 })]), LIGHT.choir(1.2, 0.08, [45, 50])), priority: 4, tier: 'soft' },

  // ---- light -----------------------------------------------------------------------------
  mend: {
    release: mix(LIGHT.bloom(), LIGHT.bells(0.9), LIGHT.choir(1.5, 0.14)),
    // The heal blooms over the hero.
    impact: mix(LIGHT.choir(1.6, 0.16, [69, 74, 81]), ARCANE.breath(1, 0.28)),
    priority: 2,
    tier: 'skill',
  },
  rally: { release: mix(STEEL.draw(0.8), at(0.4, GALE.breath(1.3))), priority: 3, tier: 'soft' },
  hallow: { release: STEEL.heave(0.8), impact: mix(LIGHT.bloom(0.85), STEEL.chop(0.75), LIGHT.choir(2.4, 0.2, [50, 57, 62, 69]), LIGHT.bells(0.7)), priority: 4, weight: 'heavy' },
  verdict: { release: mix(STEEL.draw(0.8), LIGHT.bells(1)), impact: mix(L([s('blast', 0.7, { rate: 0.95 })]), LIGHT.choir(1.5, 0.16, [57, 62, 69]), STONE.fall(0.4)), priority: 5, weight: 'heavy' },
  rally_light: { release: mix(LIGHT.bloom(), LIGHT.choir(2.2, 0.24, [62, 69, 74, 81]), LIGHT.bells(0.8), L([], [bell(50, 1.4, 0.04)])), tier: 'heavy', priority: 4 },
  ward_rise: { release: mix(LIGHT.bloom(), LIGHT.choir(1.8, 0.2, [62, 69, 74]), LIGHT.bells(0.9), ARCANE.breath(0.9, 0.24)), priority: 4 },
  ward_hit: { release: PANE(1, 62), priority: 3, tier: 'soft' },
  ward_crack: { release: mix(PANE(0.85, 57), at(0.6, FROST.shatter(1.1)), BLOW.weight(0.9)), priority: 4 },
  ward_break: { release: mix(FROST.shatter(0.95), BLOW.force(0.8, 0.8), after(0.12, FROST.crack(0.9), 0.5), L([], [bell(57, 0.9, 0.03), bell(50, 1.1, 0.03, 0.12)])), priority: 4 },
  tower: { release: CLOTH(0.8, 0.6), priority: 2, tier: 'basic' },
  tower_set: { release: mix(STEEL.plate(0.65), FEET(0.8, 0.5), LIGHT.choir(1.5, 0.16, [57, 62, 69])), priority: 3 },
  tower_block: { release: mix(STEEL.plate(0.75), BLOW.weight(0.7, 1.2), L([s('punch_heavy', 0.6)], [sub(105, 40, 0.3, 0.16)])), priority: 4 },
  chains: { release: mix(L([s('clang', 0.4, { rate: 0.8 }), s('draw', 0.7, { rate: 0.8, at: 0.08 }), s('hit_plate', 0.5, { rate: 0.9, at: 0.16 })]), LIGHT.choir(1.1, 0.12, [50, 57, 62])), impact: mix(STEEL.plate(0.95), BLOW.flesh(0.9, 0.5)), tier: 'heavy', priority: 3 },
  chains_yank: { release: mix(L([s('draw', 1, { rate: 0.7 }), s('hit_plate', 0.7, { rate: 0.7 })]), at(0.7, STEEL.heave())), impact: mix(L([s('punch_heavy', 1, { rate: 0.8 }), s('rock_hit', 0.5)], [sub(90, 35, 0.6, 0.18)])), priority: 4, weight: 'heavy' },

  // ---- frost -----------------------------------------------------------------------------
  nova: { release: FROST.creep(0.95), impact: mix(L([s('ice_spike', 1, { rate: 0.85 }), s('ice_spike', 0.7, { rate: 1.05, at: 0.07 })]), at(0.6, FROST.shatter(0.9))), priority: 4, weight: 'heavy' },
  icicle: { release: mix(at(0.8, STEEL.swing(0.9)), at(0.6, FROST.chill(0.4))), impact: mix(STEEL.cut(1.1), at(0.6, FROST.crack(1.1))), tier: 'heavy', impactTier: 'skill', priority: 4 },
  icicle_grow: { release: L([s('ice_spike', 1, { rate: 0.92 })]), priority: 5 },
  icespears: { release: mix(FROST.creep(1.1), at(0.4, FROST.chill(0.7))), impact: L([s('ice_hit', 1), s('hit_cut', 0.4)]), priority: 4 },
  frostbreak: { release: mix(L([s('ice_spike', 1, { rate: 0.92 }), s('ice_spike', 0.75, { rate: 1.08, at: 0.1 }), s('ice_spike', 0.6, { rate: 0.98, at: 0.2 })]), at(0.6, STONE.grind(1.1))), impact: mix(L([s('ice_hit', 1)]), at(0.6, FROST.crack(1))), priority: 4, weight: 'heavy' },
  frostbreak_burst: { release: mix(FROST.shatter(0.85), after(0.07, FROST.shatter(1.1), 0.8), after(0.16, FROST.crack(1.15), 0.5), L([], [sub(110, 42, 0.4, 0.16)])), priority: 5, weight: 'heavy' },
  icespears_form: { release: mix(at(0.8, FROST.crack(1.35)), at(0.7, FROST.chill(0.3))), priority: 2, tier: 'soft' },
  icespears_throw: { release: mix(STEEL.swing(1.3), at(0.7, FROST.chill(0.3))), priority: 3, tier: 'soft' },
  icespears_stick: { release: L([s('ice_hit', 0.8), s('ice_spike', 0.6, { rate: 1.2 })]), priority: 3 },
  glacier: { release: mix(FROST.creep(0.65), L([s('creak', 0.35, { rate: 0.7 })], [sub(46, 74, 0.6, 0.1)])), impact: mix(L([s('punch_heavy', 0.6, { rate: 0.9 })]), FROST.crack(0.8)), priority: 4, weight: 'heavy' },
  glacier_rise: { release: mix(L([s('ice_spike', 1, { rate: 0.78 }), s('ice_spike', 0.8, { rate: 0.95, at: 0.14 }), s('ice_spike', 0.6, { rate: 0.86, at: 0.3 })]), at(0.6, STONE.grind(0.9))), priority: 5, weight: 'heavy' },
  glacier_burst: { release: mix(FROST.shatter(0.7), after(0.08, FROST.shatter(1.05), 0.7), at(0.6, STONE.hit(0.9)), after(0.35, FROST.crack(1.2), 0.4)), priority: 5, weight: 'heavy' },
  winteredge: { release: mix(STEEL.draw(1.05), at(0.8, FROST.chill(0.6))), impact: mix(STEEL.cut(1.1), at(0.6, FROST.crack(1.2))), priority: 4 },
  winteredge_cut: { release: mix(STEEL.swing(1.05), after(0.06, FROST.crack(0.95)), after(0.1, FROST.creep(1.2), 0.7)), priority: 5 },
  rime: { release: mix(at(0.7, STEEL.draw(1.2)), at(0.6, FROST.creep(1.2)), FROST.chill(0.8)), impact: FROST.crack(1.1), priority: 3, tier: 'soft' },
  rime_hit: { release: mix(FROST.shatter(1.05), at(0.5, STEEL.clang(1.1)), L([], [sub(140, 55, 0.24, 0.12)])), priority: 4 },
  // #77: a frozen target or an ice spike shatters.
  ice_break: { release: FROST.shatter(1.1), priority: 3 },

  // ---- tide ------------------------------------------------------------------------------
  breath: {
    release: mix(L([s('air', 0.35, { rate: 0.6 }), s('water_loop', 0.7, { rate: 0.85, dur: 1.4, in: 0.4 })])),
    // The stance settles: a water swirl around the hero.
    impact: mix(TIDE.flow(1.05), L([s('drip', 0.6, { at: 0.4 })])),
    priority: 2,
    tier: 'soft',
  },
  undertow: { release: mix(at(0.8, STEEL.swing(1.05)), at(0.6, TIDE.flow(1.3))), impact: mix(STEEL.cut(), TIDE.splash(1.05)), tier: 'heavy', priority: 4 },
  undertow_stream: { release: mix(TIDE.splash(0.8), TIDE.flow(0.9)), priority: 4 },
  undertow_haul: { release: mix(TIDE.flow(0.75), L([s('bubble', 0.5, { rate: 0.8 })])), priority: 3 },
  riptide: { release: mix(TIDE.flow(0.7), L([s('bubble', 0.5, { rate: 0.7 })])), impact: mix(TIDE.splash(0.8), L([s('soft_heavy', 0.6, { rate: 0.8 })])), priority: 4, weight: 'heavy' },
  riptide_run: { release: mix(L([s('wave', 1, { rate: 0.8 }), s('water_loop', 0.9, { rate: 0.8, dur: 2.2, in: 0.4 }), s('splash_big', 0.45, { rate: 0.75, in: 0.4 })], [sub(48, 64, 1.5, 0.12)])), tier: 'roar', priority: 5, weight: 'heavy' },
  riptide_break: { release: mix(TIDE.crash(0.95), TIDE.drain(1.6, 0.9)), priority: 4 },
  riptide_crash: { release: mix(TIDE.splash(0.8), L([s('soft_heavy', 0.5, { rate: 0.8 })])), priority: 3 },
  waterprison: { release: mix(CLOTH(0.8, 0.25), TIDE.flow(1.1)), impact: L([s('bubble', 1)]), priority: 3 },
  prison_gather: { release: mix(L([s('water_loop', 1, { rate: 0.9, dur: 0.8, in: 0.2 }), s('bubble', 0.6, { at: 0.2 })])), priority: 3 },
  prison_close: { release: mix(TIDE.close(), L([], [sub(120, 52, 0.4, 0.14)])), priority: 4 },
  prison_burst: { release: mix(TIDE.crash(1.15), L([s('soft_heavy', 0.4)])), priority: 4 },
  prison_shock: { release: mix(STORM.crack(1.1), after(0.1, TIDE.splash(0.85)), L([], [{ k: 'static', dur: 0.8, peak: 0.12, at: 0.15 }])), tier: 'roar', priority: 5, weight: 'heavy' },
  prison_freeze: { release: mix(FROST.creep(0.95), after(0.12, FROST.crack(0.9), 0.8)), priority: 4 },
  prison_shatter: { release: mix(FROST.shatter(0.8), after(0.05, TIDE.splash(1), 0.7), L([], [sub(96, 40, 0.4, 0.16)])), priority: 5, weight: 'heavy' },
  rainfall: { release: L([s('thunder_roll', 0.45, { lp: 500, dur: 2.2, in: 0.4 }), s('wind_gust', 0.6, { rate: 0.8 })]), priority: 3 },
  rainfall_fall: { release: L([s('rain_loop', 1, { dur: 7, in: 1, at: 0.4 }), s('thunder_roll', 0.35, { rate: 0.85, lp: 700 })]), priority: 3 },
  veil: { release: mix(at(0.6, STEEL.swing(0.9)), TIDE.flow()), priority: 3 },
  veil_rise: { release: mix(mix(TIDE.splash(0.85), TIDE.flow(0.8)), TIDE.drain(2.4, 1.1)), priority: 4 },
  veil_through: { release: TIDE.splash(1.2), priority: 3, tier: 'soft' },

  // ---- storm -----------------------------------------------------------------------------
  thunder: {
    charge: HOLD.storm,
    // The bolt is there before the ear is ready; then the sky answers.
    release: L([s('zap', 1), s('thunder_crack', 0.45, { rate: 1.3 })]),
    impact: STORM.crack(1),
    tail: STORM.roll(0.8),
    tier: 'roar',
    priority: 5,
    weight: 'heavy',
  },
  honoikazuchi: {
    release: mix(STORM.snap(0.75), SOLAR.roar(1), STORM.charge(0.7, 0.2)),
    impact: mix(STORM.crack(0.8), after(0.04, L([s('thunder_crack', 0.8, { rate: 0.95 })])), at(0.6, SOLAR.blast(0.9))),
    tail: STORM.roll(0.9, 0.85),
    priority: 5,
    weight: 'cataclysm',
  },
  // Skyclap: a crackle that rises, then the sky itself.
  skyclap: {
    release: mix(STORM.charge(1.1, 0.3), L([s('wind_gust', 0.4, { rate: 1.1 }), s('thunder_roll', 0.3, { lp: 400, dur: 1.3, in: 0.4 })])),
    impact: mix(STORM.crack(0.85), after(0.05, L([s('thunder_crack', 0.6, { rate: 1.15 })]))),
    tail: after(0.3, L([s('thunder_roll', 0.7, { rate: 0.9, dur: 0.9 })])),
    tier: 'heavy',
    priority: 5,
    weight: 'heavy',
  },
  // Stormlance: thunder through a thrust.
  stormlance: {
    release: mix(STEEL.swing(1.25), STORM.charge(0.35, 0.2)),
    impact: mix(STEEL.cut(1.1), STORM.crack(1.2)),
    tail: after(0.25, STORM.roll(0.35, 1.1)),
    tier: 'heavy',
    priority: 4,
    weight: 'heavy',
  },
  // #113. Silence: quick cracks, then nothing, then all the thunder there is.
  silence: { release: mix(CLOTH(1), STORM.charge(0.2, 0.2)), impact: mix(STEEL.cut(1.1), STORM.crack(0.75), after(0.05, L([s('thunder_crack', 0.8, { rate: 0.9 })]))), tail: after(0.3, STORM.roll(0.9, 0.85)), tier: 'heavy', priority: 5, weight: 'heavy' },
  silence_step: { release: mix(STORM.snap(1.3), at(0.5, GALE.rush(1.6))), priority: 4 },
  // A storm of thrusts: every point goes in with a small thunderclap behind it.
  stormpoints: { release: mix(STEEL.swing(1.1), STORM.charge(0.5, 0.2)), impact: mix(BLOW.edge(1.05, 0.8), BLOW.weight(0.95, 0.9), L([s('zap', 0.35, { rate: 1.3 }), s('thunder_crack', 0.35, { rate: 1.45, dur: 0.3 })])), priority: 3, tier: 'hit' },
  stormpoints_thrust: { release: L([s('swish', 0.9, { rate: 1.2 }), s('wind_rush', 0.35, { rate: 1.3 })]), priority: 3, tier: 'basic' },
  chainbolt: { release: mix(STORM.snap(0.95), L([s('thunder_crack', 0.5, { rate: 1.35 })])), impact: mix(STORM.snap(1.05), L([s('thunder_crack', 0.6, { rate: 1.2 })])), tier: 'roar', priority: 4 },
  chainbolt_hop: { release: mix(STORM.snap(1.15), L([s('thunder_crack', 0.4, { rate: 1.5 })])), priority: 3 },
  stormcloud: { release: mix(STORM.roll(0.9, 0.85), at(0.6, GALE.breath(0.8))), priority: 4 },
  stormcloud_strike: { release: mix(STORM.crack(1), after(0.3, STORM.roll(0.5))), tier: 'roar', priority: 5, weight: 'heavy' },
  skybolt: { release: mix(CLOTH(0.7), at(0.8, STEEL.heave(1)), STORM.charge(0.35, 0.1)), impact: mix(STEEL.cut(0.95), at(0.7, STORM.snap())), priority: 4 },
  skybolt_throw: { release: mix(STEEL.heave(1.15), at(0.6, GALE.rush(1.2))), priority: 4 },
  skybolt_stick: { release: mix(L([s('arrow_thud', 1, { rate: 0.8 }), s('hit_plate', 0.5, { rate: 0.95 })]), STORM.charge(0.5, 0.12)), priority: 4, tier: 'soft' },
  skybolt_strike: { release: mix(STORM.crack(0.9), after(0.25, STORM.roll(0.6, 0.95))), tier: 'roar', priority: 5, weight: 'heavy' },
  thunderstep: { release: mix(CLOTH(1), STORM.charge(0.25, 0.25)), impact: mix(STEEL.cut(1.15), at(0.7, STORM.snap(1.1))), priority: 4 },
  // The step itself is a thunderclap.
  thunderstep_go: { release: mix(STORM.crack(1.25), at(0.5, GALE.rush(1.5)), after(0.2, STORM.roll(0.35, 1.15))), tier: 'roar', priority: 5, weight: 'heavy' },
  ward_shock: { release: STORM.snap(1.2), priority: 4 },

  // ---- gale ------------------------------------------------------------------------------
  cyclone: { release: mix(GALE.breath(0.9), L([s('cyclone_loop', 0.9, { dur: 5, in: 0.5 })])), impact: L([s('wind_rush', 0.8), s('hit_force', 0.4)]), priority: 5, impactTier: 'hit', tier: 'roar' },
  // One turn of the column; `TempestArts` repeats it while it walks.
  cyclone_turn: { release: L([s('wind_rush', 0.8, { rate: 0.8 })]), priority: 1, tier: 'soft' },
  updraft: { release: mix(GALE.breath(1), after(0.12, GALE.rush(0.9), 0.8), CLOTH(0.8, 0.25)), impact: L([s('soft_heavy', 0.7), s('air', 0.3)]), priority: 3 },
  updraft_fall: { release: mix(FEET(0.7, 1), L([], [sub(92, 36, 0.3, 0.12)])), priority: 3, tier: 'soft' },
  // Galedraw: razor wind out of the scabbard.
  galedraw: { release: mix(at(0.7, STEEL.draw(1.2)), GALE.edge(1), after(0.05, GALE.rush(1.1))), impact: mix(STEEL.cut(1.15), at(0.6, GALE.edge(1.2))), priority: 4 },
  swallow: { release: CLOTH(1.2, 0.2), impact: STEEL.cut(1.3), priority: 4 },
  swallow_go: { release: mix(STEEL.swing(1.4), GALE.rush(1.5)), priority: 4 },
  wake: { release: mix(CLOTH(0.9), STEEL.draw(1.1)), impact: mix(STEEL.cut(1), GALE.rush(1)), priority: 4, tier: 'skill', weight: 'heavy' },
  wake_cut: { release: mix(STEEL.swing(1.6), at(0.4, STEEL.cut(1.4))), priority: 3, tier: 'soft' },
  wake_last: { release: mix(STEEL.cut(0.95), at(0.8, GALE.edge(1))), priority: 4 },
  windshear: { release: mix(CLOTH(0.9, 0.25), GALE.edge(0.9)), impact: STEEL.cut(1.15), priority: 4 },
  windshear_fly: { release: mix(GALE.edge(0.85), after(0.05, GALE.rush(1))), priority: 4 },
  // The bow (#218): cord, moved air, and arrows going into things.
  longshot: { release: mix(CLOTH(0.8, 0.3), L([s('strain', 0.5, { rate: 1.15 })])), impact: mix(BLOW.edge(0.85, 1.1), L([s('arrow_thud', 0.9, { rate: 0.8 })]), BLOW.weight(0.8, 0.9), at(0.4, GALE.edge(1.1))), priority: 4, impactTier: 'blow' },
  longshot_loose: { release: mix(L([s('bow_shot', 1, { rate: 0.78 }), s('arrow_fly', 0.8, { at: 0.03, rate: 0.75 })]), GALE.edge(0.8), after(0.06, GALE.rush(0.9), 0.8)), priority: 5, tier: 'blow', weight: 'heavy' },
  fivefold: { release: CLOTH(1.2, 0.3), impact: mix(L([s('arrow_thud', 0.8, { rate: 1.05 })]), BLOW.edge(1.1, 0.8), BLOW.flesh(1.1, 0.4)), priority: 3, tier: 'soft', impactTier: 'hit' },
  fivefold_loose: { release: L([s('bow_shot', 1, { rate: 0.95 }), s('bow_shot', 0.6, { rate: 1.12, at: 0.018 }), s('arrow_fly', 0.7, { at: 0.03, rate: 1.05 }), s('arrow_fly', 0.6, { at: 0.055, rate: 0.9 }), s('arrow_fly', 0.5, { at: 0.08, rate: 1.2 })]), priority: 4 },
  arrowfall: { release: CLOTH(1, 0.3), impact: L([s('arrow_thud', 0.9), s('hit_earth', 0.6, { at: 0.02 }), s('arrow_thud', 0.7, { at: 0.05, rate: 1.15 }), s('arrow_thud', 0.6, { at: 0.09, rate: 0.9 })]), priority: 3, tier: 'soft', impactTier: 'hit' },
  arrowfall_loose: { release: mix(L([s('bow_shot', 1, { rate: 0.88 }), s('arrow_fly', 0.7, { at: 0.04, rate: 0.8 })]), after(0.08, GALE.rush(1.15), 0.7), after(0.55, L([s('arrow_fly', 0.8, { rate: 1.25 }), s('arrow_fly', 0.6, { rate: 1.05, at: 0.12 })]))), priority: 4 },
  partingshot: { release: CLOTH(1.3, 0.3), impact: mix(L([s('blast', 0.55, { rate: 1.35 }), s('hit_earth', 0.7)]), GALE.rush(0.85), at(0.6, GALE.edge(0.9))), priority: 5, tier: 'soft', impactTier: 'blow', weight: 'heavy' },
  partingshot_leap: { release: mix(FEET(1.1, 0.9), CLOTH(1, 0.4), GALE.rush(1.35)), priority: 3 },
  homeward: { release: CLOTH(1, 0.3), impact: mix(L([s('arrow_thud', 0.7, { rate: 1.2 })]), BLOW.edge(1.2, 0.9)), priority: 3, tier: 'soft', impactTier: 'hit' },
  homeward_call: { release: mix(GALE.breath(1.25), after(0.08, L([s('wind_slash', 0.7, { rate: 1.3 }), s('arrow_fly', 0.8, { rate: 0.85, at: 0.05 }), s('arrow_fly', 0.6, { rate: 1.1, at: 0.14 })]))), priority: 4 },
  homeward_catch: { release: L([s('arrow_thud', 0.35, { rate: 1.6 }), s('cloth', 0.35, { rate: 1.4 })]), priority: 2, tier: 'faint' },
  skyward: { release: mix(CLOTH(1.2, 0.4), at(0.5, STEEL.draw(1.3)), GALE.edge(0.85), after(0.05, GALE.rush(1.15)), after(0.3, GALE.breath(1.3), 0.6)), priority: 4 },
  ebb: { release: mix(CLOTH(1.3, 0.5), GALE.edge(1.05), after(0.03, GALE.rush(1.35))), priority: 3 },
  // #221: the shield thrown, caught and rung; water off a turning shaft; a hop and an arrow.
  sunwheel: { release: mix(CLOTH(0.9, 0.5), after(0.2, mix(STEEL.heave(1.25), GALE.rush(1.25)))), impact: mix(L([s('punch_heavy', 0.8)], [sub(130, 48, 0.25, 0.12)]), STEEL.plate(1)), priority: 4, tier: 'basic', impactTier: 'hit' },
  sunwheel_catch: { release: mix(STEEL.plate(0.85), CLOTH(0.8, 0.4), L([s('punch_heavy', 0.4)])), priority: 4 },
  toll: { release: mix(CLOTH(0.7, 0.5), at(0.6, GALE.breath(0.9))), impact: mix(L([s('punch_heavy', 0.8)], [sub(110, 44, 0.3, 0.12)]), STEEL.plate(0.8)), priority: 4, impactTier: 'hit' },
  toll_ring: { release: mix(STONE.burst(0.9), STEEL.plate(0.55), L([], [sub(90, 38, 0.6, 0.18), bell(50, 1.6, 0.07), bell(57, 1.1, 0.04)])), priority: 5, tier: 'heavy', weight: 'heavy' },
  tower_throw: { release: mix(STEEL.heave(0.9), GALE.rush(0.95), at(0.6, STEEL.plate(0.8))), priority: 4 },
  breakwater: { release: mix(STEEL.swing(1.1), after(0.12, STEEL.swing(1.25)), TIDE.splash(1), at(0.7, TIDE.flow(1.2))), impact: mix(TIDE.splash(1.2), L([s('soft_heavy', 0.5)])), priority: 4 },
  featherstep: { release: mix(CLOTH(1.4, 0.4), GALE.rush(1.5)), impact: mix(L([s('arrow_thud', 0.8, { rate: 1.1 })]), BLOW.edge(1.2, 0.8)), priority: 3, impactTier: 'hit' },
  still_cut: { release: mix(STEEL.draw(1.4), GALE.edge(1.3)), priority: 3 },
  skyward_strike: { release: mix(GALE.edge(1.15), GALE.rush(1.5)), priority: 3 },
  tailwind: { release: CLOTH(0.9, 0.35), priority: 3, tier: 'soft' },
  tailwind_rise: { release: mix(GALE.breath(1.1), after(0.1, GALE.rush(1.2)), after(0.25, GALE.stay(1.8, 1.25, 0.2), 0.6)), priority: 4 },
  horizon: { release: mix(L([s('bow_shot', 1, { rate: 0.6 }), s('blast', 0.8, { rate: 0.85 })], [sub(95, 30, 1.2, 0.26)]), GALE.edge(0.6), GALE.rush(0.6), after(0.1, GALE.stay(1.5, 0.9, 0.4))), impact: mix(L([s('blast', 0.6, { rate: 1.1 })]), GALE.edge(0.8), BLOW.weight(0.75, 1)), tail: after(0.35, STONE.fall(0.6, 0.85)), priority: 6, weight: 'cataclysm' },
  horizon_gather: { release: mix(L([s('strain', 0.8, { rate: 0.8 })]), GALE.stay(1.3, 0.8, 0.45), after(0.35, GALE.breath(0.75))), priority: 5, tier: 'skill' },
  galewheel: { release: mix(GALE.rush(0.85), after(0.3, GALE.stay(2.2, 1.2, 0.2), 0.8)), impact: GALE.edge(1.1), priority: 3 },
  wheel_turn: { release: GALE.rush(1.3), priority: 3, tier: 'soft' },

  // ---- stone -----------------------------------------------------------------------------
  // #77 Bastion: stone torn up, then the wall seating itself.
  bastion: { release: STONE.grind(0.95), impact: mix(STONE.burst(1.05), STONE.fall(0.4)), priority: 3, weight: 'heavy' },
  upheaval: { release: STONE.grind(0.8, 1), impact: mix(STONE.hit(0.9), L([s('punch_heavy', 0.5, { rate: 0.8 })])), priority: 4, weight: 'heavy' },
  upheaval_rise: { release: mix(mix(STONE.burst(0.9), after(0.1, STONE.hit(0.8), 0.7)), after(0.35, STONE.fall(0.5))), priority: 5, weight: 'heavy' },
  boulder: { release: mix(L([s('earth_tear', 1)]), at(0.6, STONE.hit(0.85))), impact: STONE.hit(0.9), priority: 4, tier: 'blow' },
  boulder_throw: { release: mix(STEEL.heave(0.7), CLOTH(0.6, 0.3)), priority: 3 },
  boulder_crash: { release: mix(mix(STONE.burst(1), after(0.09, STONE.hit(1.1), 0.6)), after(0.25, STONE.fall(0.55, 1.1))), tier: 'roar', priority: 5, weight: 'heavy' },
  faultline: { release: mix(CLOTH(0.5), STEEL.heave(0.75)), impact: mix(STONE.hit(0.85), L([s('punch_heavy', 0.6, { rate: 0.75 })])), priority: 4 },
  faultline_split: { release: mix(mix(STONE.burst(0.8), after(0.12, STONE.hit(0.7), 0.9), after(0.24, STONE.hit(0.85), 0.8), after(0.36, STONE.hit(1), 0.6)), after(0.4, STONE.fall(0.6, 0.85))), priority: 5, weight: 'heavy' },
  stonebreaker: { release: mix(CLOTH(0.7), STEEL.swing(0.8)), impact: mix(L([s('punch_heavy', 0.9, { rate: 0.85 })]), at(0.5, STONE.hit(1.1))), priority: 4 },
  stonebreaker_burst: { release: mix(STONE.burst(1.1), after(0.08, STONE.hit(1.15), 0.8), after(0.2, STONE.fall(0.5, 1.2))), priority: 5, weight: 'heavy' },

  // ---- dark and void ---------------------------------------------------------------------
  // Everything drawn in; let go; what it passes through; where it ends.
  purple: { release: L([s('purple_draw', 1)]), impact: L([s('blast', 1, { rate: 0.9 }), s('zap', 0.5, { rate: 0.7 })]), priority: 5, weight: 'heavy' },
  purple_go: { release: L([s('zap', 0.4, { rate: 0.6 })]), impact: L([s('purple_blast', 1)]), tail: mix(after(0.3, STONE.grind(0.7, 1.8), 0.7), after(0.5, STONE.fall(0.5, 0.7))), priority: 6, weight: 'cataclysm' },
  purple_end: { release: mix(L([s('blast', 1, { rate: 0.7 }), s('rock_burst', 0.8, { rate: 0.75, at: 0.03 })], [sub(70, 24, 1.8, 0.3)]), after(0.3, STONE.fall(0.7, 0.75))), priority: 6, weight: 'heavy', tier: 'ultimate' },
  gravity: {
    // Tap: Repel. The Collapse hold is a low breath; the launch has its own cue.
    charge: HOLD.void,
    release: mix(VOID.drop(1.1), at(0.6, GALE.rush(0.8))),
    impact: STONE.hit(1),
    priority: 4,
    weight: 'heavy',
  },
  // Bare hands (#119): air shutting, a weight humming, and the opposite let go.
  elsewhere: { release: mix(GALE.rush(1.7), L([], [sub(150, 60, 0.18, 0.12)])), priority: 4 },
  // Hanging, it hums on every 1.6 s; thrown, the air goes with it.
  lodestone_hum: { release: L([s('wind_gust', 0.34, { rate: 0.62, in: 0.5 })], [sub(46, 60, 1.9, 0.14)]), priority: 2, tier: 'faint' },
  lodestone_throw: { release: mix(VOID.drop(0.8), GALE.rush(0.85)), priority: 4 },
  lodestone: { release: L([s('wind_gust', 0.5, { rate: 0.7 })], [sub(44, 70, 1.9, 0.16)]), impact: L([s('blast', 0.6, { rate: 0.8 })], [sub(110, 34, 0.5, 0.2)]), priority: 4, weight: 'heavy' },
  recoil: { release: L([], [sub(60, 180, 0.3, 0.12)]), impact: mix(L([s('blast', 0.9, { rate: 1.05 })], [sub(140, 36, 0.5, 0.2)]), at(0.7, GALE.rush(0.8))), priority: 5, weight: 'heavy' },
  gravity_launch: {
    release: mix(VOID.drop(1), STONE.grind(0.8, 0.9), at(0.7, GALE.rush(0.7))),
    impact: mix(L([s('blast', 0.9, { rate: 0.8 }), s('wood_heavy', 0.4)]), STONE.burst(0.85)),
    tail: after(0.2, STONE.fall(0.7, 0.9)),
    priority: 5,
    weight: 'cataclysm',
  },
  corona: {
    // The stance (release) and each Black Corona blow (impact): a dark sun going off in the fist.
    release: mix(VOID.inhale(1.1), VOID.hum(1.2, 0.14)),
    impact: mix(L([s('punch_heavy', 1, { rate: 0.85 })]), at(0.8, VOID.drop(1.4)), L([s('thunder_crack', 0.4, { rate: 1.4, dur: 0.45 })])),
    priority: 5,
    weight: 'heavy',
  },
  eclipsecut: { release: mix(at(0.8, VOID.inhale(1.4)), CLOTH(0.6, 0.25)), impact: STEEL.chop(0.8), priority: 4 },
  eclipsecut_cut: { release: mix(STEEL.heave(0.8), VOID.drop(1.1)), priority: 5 },
  eclipsecut_swallow: { release: L([s('void_in', 1, { rate: 1.9 })], [sub(70, 110, 0.3, 0.1)]), priority: 3, tier: 'soft' },
  ultimate: {
    // The cut-in: a choir over a struck bell and a slow drop.
    release: mix(LIGHT.choir(2.2, 0.34, [50, 57, 62, 69, 74]), L([s('bell', 0.6, { rate: 0.75 })], [bell(62, 1.8, 0.06), bell(69, 1.6, 0.045, 0.02), sub(90, 32, 1.2, 0.24)])),
    priority: 6,
    tier: 'heavy',
  },
  sanctum: { release: mix(VOID.inhale(0.7), after(0.9, VOID.drop(0.8)), VOID.hum(3, 0.24)), tail: LIGHT.choir(3, 0.14, [50, 57, 64]), priority: 6, weight: 'cataclysm' },
  sanctum_shatter: { release: mix(FROST.shatter(0.75), after(0.1, FROST.shatter(1), 0.8), after(0.3, FROST.shatter(1.3), 0.5), at(0.5, GALE.breath(0.9))), priority: 5, weight: 'heavy' },
  requiem: { release: mix(STEEL.draw(0.8), after(0.1, STEEL.draw(0.95), 0.8), GALE.stay(2.4, 1.3, 0.1), LIGHT.choir(2.4, 0.18, [57, 62, 69])), impact: mix(at(0.6, STEEL.clang(1.05)), L([s('rock_hit', 0.4, { rate: 1.2 })])), priority: 4 },
  requiem_detonate: { release: mix(L([s('blast', 1)]), at(0.5, STEEL.clang(0.8)), at(0.4, FROST.shatter(0.9))), tail: L([s('thunder_roll', 0.35, { lp: 500 })], [sub(70, 25, 1.4, 0.16)]), priority: 5, weight: 'cataclysm' },
  clash: { release: mix(SOLAR.roar(0.8), VOID.inhale(0.9)), impact: mix(L([s('blast', 0.7, { rate: 1.2 })]), at(0.5, SOLAR.kindle())), priority: 5, weight: 'heavy' },

  // ---- steel -----------------------------------------------------------------------------
  /** #257: Cleave's line stands in the air: the one warning there is. */
  cleave_gather: { release: mix(GALE.stay(1.5, 0.7, 0.4), at(0.35, STEEL.draw(0.7))), priority: 5, tier: 'skill' },
  cleave_line: { release: mix(STEEL.draw(1), GALE.breath(0.6)), priority: 5, tier: 'skill' },
  cleave: {
    release: mix(STEEL.heave(1), at(0.5, GALE.rush(1.3)), at(0.4, STEEL.draw(1))),
    impact: L([s('wood_break', 0.5), s('rock_hit', 0.7), s('wind_slash', 0.6, { rate: 0.85 })], [sub(90, 38, 0.5, 0.14)]),
    tail: L([s('creak', 0.3, { at: 0.2 })]),
    priority: 4,
    weight: 'heavy',
  },
  // #25 Anime Arts I.
  moonfang: {
    charge: HOLD.light,
    release: mix(STEEL.heave(0.9), GALE.edge(0.75), LIGHT.bells(0.5), ARCANE.breath(0.7, 0.24)),
    impact: L([s('wood_break', 0.5), s('rock_hit', 0.7, { rate: 0.85 }), s('hit_cut', 0.8, { rate: 0.8 })], [sub(96, 36, 0.6, 0.16)]),
    tail: at(0.5, GALE.breath(1)),
    priority: 4,
    weight: 'heavy',
  },
  moonfang_charged: {
    release: mix(STEEL.heave(0.7), GALE.edge(0.6), after(0.05, GALE.rush(0.65), 0.7), LIGHT.bells(0.7), LIGHT.choir(1.8, 0.14, [62, 69, 74]), L([], [sub(70, 30, 1, 0.18)])),
    impact: mix(L([s('blast', 0.7, { rate: 0.95 }), s('wood_break', 0.6)]), STONE.burst(0.9)),
    tail: mix(L([s('creak', 0.3, { at: 0.3 })]), at(0.7, GALE.breath(0.8))),
    priority: 5,
    weight: 'cataclysm',
  },
  hundredfold: {
    // The blinks: quick tears of air; the cut arrives later, all at once.
    release: mix(GALE.edge(1.4), CLOTH(1.4, 0.3)),
    impact: mix(STEEL.cut(1.1), after(0.03, STEEL.swing(1.3), 0.8), after(0.07, STEEL.cut(1.2), 0.7), L([s('punch_heavy', 0.6)], [sub(110, 40, 0.45, 0.16)])),
    tail: after(0.05, STEEL.draw(1.3), 0.6),
    priority: 5,
    weight: 'heavy',
  },
  hundredfold_sheathe: { release: L([s('draw', 0.8, { rate: 1.05, dur: 0.3 }), s('hit_plate', 0.5, { rate: 0.85, at: 0.16 })]), priority: 3, tier: 'soft' },
  // The thumb on the guard, a breath, and then nothing until the cut.
  flashcut: { release: mix(L([s('hit_plate', 0.4, { rate: 1.1 }), s('draw', 0.6, { rate: 1.05, dur: 0.25, at: 0.05 })]), CLOTH(0.8, 0.25)), impact: STEEL.cut(1.1), priority: 4 },
  // One fast gust of wind.
  flashcut_dash: { release: mix(L([s('wind_slash', 1, { rate: 1.12 })]), after(0.07, L([s('wind_slash', 0.7, { rate: 1.3 })])), at(0.5, GALE.rush(1.2))), priority: 5, tier: 'blow' },
  stillwater: { release: L([s('drip', 0.9, { rate: 0.9, at: 0.05 }), s('draw', 0.3, { rate: 0.8 })]), impact: STEEL.cut(0.9), priority: 4, tier: 'soft' },
  stillwater_answer: { release: mix(STEEL.clang(1.1), after(0.05, STEEL.swing(1)), after(0.06, TIDE.splash(1.2), 0.5), L([], [sub(120, 40, 0.35, 0.12)])), priority: 5, weight: 'heavy' },
  petal: { release: mix(CLOTH(1.05, 0.6), at(0.4, GALE.breath(1.6))), impact: STEEL.cut(1), priority: 3 },
  petal_leap: { release: mix(CLOTH(1.3, 0.5), at(0.8, GALE.breath(1.5))), priority: 3, tier: 'soft' },
  petal_land: { release: mix(STEEL.swing(1), after(0.04, L([s('step_dirt', 0.7), s('rock_hit', 0.3, { rate: 1.2 })], [sub(105, 42, 0.3, 0.12)]))), priority: 4 },
  reed: { release: STEEL.draw(1.2), impact: STEEL.cut(1.3), priority: 2, tier: 'basic' },
  reed_cut: { release: STEEL.swing(1.4), priority: 1, tier: 'basic' },
  reed_last: { release: mix(STEEL.heave(1), at(0.6, GALE.rush(1.1))), priority: 4 },
  // Nothing of steel before it meets something.
  shieldrush: { release: CLOTH(0.7, 0.4), impact: mix(L([s('punch_heavy', 0.9)], [sub(120, 44, 0.3, 0.14)]), STEEL.plate(0.75)), priority: 4, tier: 'basic', impactTier: 'hit' },
  shieldrush_run: { release: mix(FEET(0.72, 0.7), after(0.16, FEET(0.75, 0.7)), after(0.31, FEET(0.73, 0.7)), at(0.6, GALE.breath(1.6))), priority: 3, tier: 'soft' },
  shieldrush_block: { release: mix(STEEL.clang(0.9), STEEL.plate(1.1)), priority: 4 },
  shieldrush_slam: { release: mix(STONE.burst(1.05), STEEL.plate(0.6)), priority: 5, weight: 'heavy' },
  oath: { release: mix(STEEL.plate(0.65), FEET(0.75, 0.5)), impact: STEEL.chop(0.9), priority: 4 },
  oath_take: { release: mix(STEEL.plate(0.75), L([s('punch_heavy', 0.6, { rate: 0.8 })], [sub(100, 50, 0.4, 0.14), bell(50, 1, 0.03)])), priority: 5 },
  oath_strike: { release: mix(STEEL.heave(0.8), after(0.06, L([s('blast', 0.5, { rate: 1.2 })])), LIGHT.choir(1.4, 0.12, [50, 57, 62])), priority: 5, weight: 'heavy' },
  sunder: { release: mix(CLOTH(0.6, 0.3), STEEL.heave(0.8)), impact: mix(STEEL.chop(0.85), at(0.7, STONE.hit(0.95))), priority: 4 },
  sunder_split: { release: mix(mix(STONE.burst(0.85), after(0.12, STONE.hit(0.8), 0.8), after(0.25, STONE.hit(0.95), 0.6)), after(0.4, STONE.fall(0.5))), priority: 5, weight: 'heavy' },
  heron: { release: mix(CLOTH(0.7, 0.3), L([s('creak', 0.3, { rate: 1.3 }), s('step_dirt', 0.5)])), impact: mix(STEEL.cut(1.05), L([s('punch_heavy', 0.5)])), priority: 4, tier: 'soft' },
  heron_leap: { release: mix(CLOTH(0.9, 0.4), GALE.breath(1.5)), priority: 3, tier: 'soft' },
  heron_land: { release: mix(STEEL.swing(1.2), after(0.05, FEET(0.85, 0.7))), priority: 4 },
  crescendo: { release: mix(CLOTH(1.1, 0.4), STEEL.draw(1.1)), impact: STEEL.cut(1.2), priority: 4, tier: 'soft' },
  crescendo_cut: { release: STEEL.swing(1.3), priority: 3, tier: 'soft' },
  crescendo_last: { release: mix(STEEL.heave(1.05), after(0.04, STEEL.chop(0.95), 0.8)), priority: 5 },

  // ---- reactions (#105): each is its two materials, heard beside the skill that caused it --
  // Water on fire: a hard hiss that opens into a breath.
  'reaction:steam': { release: L([s('air', 1, { rate: 0.6 }), s('splash', 0.4), s('fire_loop', 0.4, { dur: 0.5 })]), priority: 3 },
  // Ice taking hold: ticks running outward, then it locks.
  'reaction:freeze': { release: mix(FROST.creep(1.15), after(0.18, FROST.crack(0.9), 0.8)), priority: 3 },
  // A whole body of ice letting go: weight under the glass.
  'reaction:shatter': { release: mix(FROST.shatter(0.85), L([s('punch_heavy', 0.5, { rate: 1.1 })], [sub(130, 50, 0.25, 0.12)]), after(0.2, FROST.crack(1.4), 0.4)), priority: 4 },
  // Current running through water.
  'reaction:conduct': { release: mix(STORM.snap(1.1), after(0.02, TIDE.splash(1.2), 0.8), L([], [{ k: 'static', dur: 0.7, peak: 0.15, at: 0.1 }])), priority: 3 },
  // One dry crack.
  'reaction:discharge': { release: mix(STORM.snap(1), BLOW.weight(0.9, 0.6)), priority: 3 },
  // Fire given air: a gulp, then a roar that runs away.
  'reaction:spread': { release: mix(at(0.7, GALE.rush(0.9)), after(0.1, SOLAR.roar(1.05))), priority: 3 },
  // Ice giving way under fire: a crack, a sizzle, water running.
  'reaction:melt': { release: mix(FROST.crack(0.8), L([s('air', 0.35, { rate: 0.8, at: 0.05 }), s('water_loop', 0.7, { dur: 1, in: 0.2, at: 0.15 }), s('drip', 0.7, { at: 0.5 }), s('drip', 0.5, { at: 0.75 })])), priority: 3 },
  // Wind through a cloud: torn open, then the gust going away.
  'reaction:disperse': { release: mix(GALE.rush(1), after(0.2, GALE.breath(1.1), 0.7), CLOTH(0.6, 0.3)), priority: 3 },
  // Earth thrown over it: a heavy shovelful, and the hiss cut short.
  'reaction:smother': { release: L([s('rock_crumble', 0.8, { dur: 0.7 }), s('step_dirt', 0.7, { rate: 0.6 }), s('soft_heavy', 0.5, { rate: 0.75, at: 0.05 }), s('air', 0.3, { dur: 0.2 })]), priority: 2, tier: 'soft' },
  // Void: sound drawn in and shut off.
  'reaction:erase': { release: L([s('void_in', 1, { rate: 1.6 })], [sub(90, 30, 0.35, 0.18, 0.78)]), priority: 3 },
  // #104. Lightning inside glass; stone through glass; something drawn up off the ground.
  'reaction:electrify': { release: mix(at(0.8, STORM.snap(0.95)), L([], [{ k: 'static', dur: 0.8, peak: 0.12, at: 0.06 }])), priority: 3 },
  'reaction:splinter': { release: mix(STONE.hit(0.95), FROST.shatter(1)), priority: 4 },
  'reaction:gather': { release: mix(GALE.breath(1.25), L([s('rock_crumble', 0.5, { dur: 0.8, in: 0.2 })])), priority: 3 },
  'reaction:firestorm': { release: mix(SOLAR.roar(0.85), GALE.breath(1), at(0.4, L([s('blast', 1, { rate: 1.1 })]))), priority: 4 },
  'reaction:waterspout': { release: mix(TIDE.crash(1.05), at(0.8, GALE.breath(1.1))), priority: 4 },
  'reaction:shock': { release: mix(STORM.crack(1.3), after(0.05, TIDE.splash(1), 0.7)), priority: 4 },
  // Two skills burst on each other in the air.
  'skills:meet': { release: mix(L([s('hit_force', 0.8), s('blast', 0.35, { rate: 1.6, dur: 0.6 })]), at(0.6, GALE.rush(1.4))), priority: 3 },

  // ---- verbs -----------------------------------------------------------------------------
  dash: { release: mix(CLOTH(1, 0.4), at(0.7, GALE.rush(1.4))), priority: 1, tier: 'faint' },
  // A perfect dodge: the world breathing in, held, and a low drop.
  witchtime: { release: mix(L([s('hit_force', 0.8, { rate: 0.8 }), s('void_in', 0.6, { rate: 1.8 }), s('wind_gust', 0.5, { rate: 0.9, at: 0.2, dur: 1.2 })]), L([], [sub(120, 46, 0.9, 0.16, 0.05), { k: 'choir', midi: [50, 57], dur: 1.3, peak: 0.08 }])), priority: 4, tier: 'soft' },
  dodge: { release: mix(CLOTH(1.2, 0.45), at(0.7, GALE.rush(1.55))), priority: 2, tier: 'basic' },
  // #65: the clang of a timed parry; the chime of a rune pane meeting something.
  'parry:arcane': { release: mix(PANE(0.95, 62), BLOW.force(1, 0.8), ARCANE.breath(0.4, 0.4), L([], [sub(180, 70, 0.25, 0.08)])), priority: 4 },
  // #218: a bow's stave takes it: wood, and the weight behind.
  'parry:stave': { release: mix(L([s('wood_heavy', 1, { rate: 1.05 }), s('wood_push', 0.7, { rate: 0.9 }), s('punch_heavy', 0.5)], [sub(130, 50, 0.25, 0.12)]), GALE.edge(1.1)), priority: 4 },
  'parry:shield': { release: mix(STEEL.clang(0.75), STEEL.plate(0.9), L([s('punch_heavy', 0.6)], [sub(120, 45, 0.3, 0.14)])), priority: 4 },
  // #97: a parry's own cast cue is just the blade coming up; the ring above is the reward.
  'parry:ring': { release: mix(STEEL.clang(1), BLOW.plate(0.9, 0.6, 1), BLOW.weight(1, 0.6)), priority: 4 },
  parry: { release: mix(at(0.6, STEEL.draw(1.3)), CLOTH(1.2, 0.35)), priority: 3, tier: 'basic' },
  // #104: glass and bells; nothing of wood or stone.
  mirror: { release: mix(ARCANE.breath(0.5, 0.35), at(0.6, FROST.creep(0.8)), L([], [bell(57, 0.8, 0.03)])), priority: 3, tier: 'soft' },
  mirror_ring: { release: mix(PANE(1.05, 62), PANE(0.8, 57), L([], [sub(190, 80, 0.2, 0.07)])), priority: 4 },
  mirror_break: { release: mix(at(0.8, FROST.shatter(1)), BLOW.force(1.1, 0.5)), priority: 3, tier: 'soft' },
  // #104: the new defences.
  lattice: { release: mix(CLOTH(1.1, 0.3), ARCANE.breath(0.4, 0.32)), priority: 3, tier: 'soft' },
  cloister: { release: mix(CLOTH(1, 0.3), LIGHT.choir(0.9, 0.12)), priority: 3, tier: 'soft' },
  launcher: { release: mix(L([s('punch_heavy', 0.7)]), STEEL.heave(1.15)), priority: 3 },
  slam: { release: mix(STONE.hit(0.85), L([s('punch_heavy', 0.7)], [sub(70, 30, 0.6, 0.18)])), priority: 3 },
  jump: { release: mix(CLOTH(0.9, 0.5), at(0.4, GALE.breath(2))), priority: 0, tier: 'step' },
  land: { release: L([s('step_dirt', 0.8, { rate: 0.8 })], [sub(110, 50, 0.15, 0.08)]), priority: 0, tier: 'faint' },

  // ---- world and enemies -----------------------------------------------------------------
  'destroy:creak': { release: L([s('creak', 0.7)]), priority: 2, tier: 'soft' },
  'destroy:collapse': { release: mix(L([s('wood_heavy', 0.9, { rate: 0.8 }), s('wood_crack', 0.6, { at: 0.1 })]), after(0.08, STONE.burst(0.9), 0.8), after(0.4, STONE.fall(0.7, 0.9))), priority: 3, weight: 'heavy' },
  // Something heavy meeting the ground or a guard, where no cue of its own speaks.
  thud: { release: mix(BLOW.weight(0.9), BLOW.flesh(0.75, 0.5), BLOW.dust(0.5)), priority: 1, tier: 'basic' },
  'thud:heavy': { release: mix(BLOW.weight(0.7, 1.3), BLOW.chop(0.7, 0.7), BLOW.dust(0.9, 1, 0.8)), priority: 2, tier: 'blow' },
  'enemy:hit': { release: mix(BLOW.flesh(0.95), BLOW.weight(0.95, 0.6)), priority: 1, tier: 'hit' },
  // #152: the Warden. The swing is started before the blow lands: it moans on its way.
  'warden:swing': { release: L([s('warden_swing', 1)]), priority: 6, tier: 'heavy' },
  'warden:slam': { release: L([s('warden_slam', 1), s('fire_blast', 0.5, { rate: 0.8, at: 0.05 })]), priority: 7, tier: 'heavy' },
  'warden:erupt': { release: L([s('warden_slam', 1, { rate: 0.88 }), s('fire_blast', 0.9, { rate: 0.7, at: 0.04 }), s('fire_roar', 0.7, { rate: 0.75, at: 0.3 })]), priority: 7, tier: 'heavy' },
  'warden:fire': { release: L([s('fire_blast', 0.8, { rate: 0.85 }), s('fire_roar', 0.7, { rate: 0.85, at: 0.1 })]), priority: 5, tier: 'heavy' },
  'warden:cast': { release: L([s('warden_growl', 0.8), s('fire_whoosh', 1, { rate: 0.62 }), s('fire_roar', 0.6, { rate: 0.8, at: 0.15 })]), priority: 6, tier: 'heavy' },
  'warden:roar': { release: L([s('warden_roar', 1)]), priority: 8, tier: 'roar' },
  'warden:growl': { release: L([s('warden_growl', 1), s('warden_bones', 0.4, { at: 0.15 })]), priority: 5, tier: 'skill' },
  // Every step: the foot, then the plates settling on it.
  'warden:step': { release: L([s('warden_step', 1), s('warden_armour', 0.6, { at: 0.06 })]), priority: 4, tier: 'blow' },
  // Its body, whenever it does something: plates, joints, breath.
  'warden:move': { release: L([s('warden_armour', 1), s('warden_bones', 0.7, { at: 0.08 })]), priority: 4, tier: 'blow' },
  'warden:bones': { release: L([s('warden_bones', 1), s('warden_armour', 0.35, { at: 0.2 })]), priority: 4, tier: 'hit' },
  'warden:breath': { release: L([s('warden_breath', 1), s('warden_bones', 0.25, { at: 0.7 })]), priority: 3, tier: 'hit' },
  'warden:effort': { release: L([s('warden_effort', 1)]), priority: 5, tier: 'skill' },
  'warden:hurt': { release: L([s('warden_effort', 1, { rate: 1.12 }), s('warden_armour', 0.8, { at: 0.05 }), s('warden_bones', 0.6, { at: 0.12 })]), priority: 5, tier: 'skill' },
  'warden:drag': { release: L([s('warden_drag', 1)]), priority: 2, tier: 'hit' },
  'warden:fall': { release: L([s('warden_fall', 1)]), priority: 8, tier: 'roar' },
  // Its arrival, and the sky over the Court.
  'warden:wake': { release: L([s('warden_wake', 1)]), priority: 7, tier: 'heavy' },
  'warden:strain': { release: L([s('warden_strain', 1)]), priority: 7, tier: 'heavy' },
  'warden:lift': { release: L([s('warden_lift', 1)]), priority: 7, tier: 'heavy' },
  'warden:name': { release: L([s('warden_slam', 1, { rate: 0.68 })]), priority: 7, tier: 'heavy' },
  'court:air': { release: L([s('court_air', 1)]), priority: 6, tier: 'skill' },
  'court:turn': { release: L([s('sky_turn', 1)]), priority: 9, tier: 'roar' },
  'thunder:far': { release: L([s('thunder_far', 1)]), priority: 4, tier: 'heavy' },
  'thunder:near': { release: L([s('thunder_crack', 1), s('thunder_far', 0.8, { at: 0.12 })]), priority: 6, tier: 'roar' },
  'warden:draw': { release: L([s('warden_draw', 1)]), priority: 7, tier: 'heavy' },
  // #265: the white dragon, as loud as it is right beside one; how far each carries is in `dragonGain`. Asleep it breathes deeper.
  'dragon:in': { release: L([s('dragon_in', 1)]), priority: 0, tier: 'soft' },
  'dragon:out': { release: L([s('dragon_out', 1)]), priority: 0, tier: 'soft' },
  'dragon:in:asleep': { release: L([s('dragon_in', 1, { rate: 0.8 })]), priority: 0, tier: 'soft' },
  'dragon:out:asleep': { release: L([s('dragon_out', 1, { rate: 0.8 })]), priority: 0, tier: 'soft' },
  'dragon:wing': { release: L([s('dragon_wing', 1)]), priority: 0, tier: 'skill' },
  'dragon:claw': { release: L([s('dragon_claw', 1)]), priority: 0, tier: 'blow' },
  'dragon:land': { release: L([s('dragon_land', 1)]), priority: 0, tier: 'heavy' },
  // Startled out of its rest (#281): its call held down in the chest, and the breath that carries it.
  'dragon:growl': { release: L([s('dragon_out', 1, { rate: 0.62 }), s('dragon_call', 0.55, { rate: 0.5, at: 0.12 })]), priority: 6, tier: 'roar' },
  'dragon:call': { release: L([s('dragon_call', 1)]), priority: 0, tier: 'roar' },
  'enemy:tell': { release: mix(L([s('strain', 1)]), L([s('swish_heavy', 0.45, { rate: 0.62, at: 0.05 })], [{ k: 'whoosh', f0: 260, f1: 620, dur: 0.4, peak: 0.09, q: 1.4 }])), priority: 3, tier: 'tell' },
  // It folds and goes to ash: a breath, no rubble.
  'enemy:death': { release: mix(L([s('soft_heavy', 0.5, { rate: 0.8 }), s('cloth', 0.6, { rate: 0.75, at: 0.05 }), s('air', 0.55, { rate: 0.6, at: 0.1 })]), BLOW.flesh(0.75, 0.5)), priority: 2, tier: 'soft' },
  'step:grass': { release: L([s('step_grass', 0.32)]), priority: 0, tier: 'step' },
  'step:stone': { release: L([s('step_stone', 0.3)]), priority: 0, tier: 'step' },
  'step:dirt': { release: L([s('step_dirt', 0.3)]), priority: 0, tier: 'step' },
  // #239: a hoof on turf and on stone: heavier than a foot, short, with the ground in it.
  'hoof:soft': { release: L([s('step_dirt', 0.5, { rate: 0.72 }), s('soft_heavy', 0.3, { rate: 1.1 })], [sub(120, 62, 0.16, 0.07)]), priority: 0, tier: 'step' },
  'hoof:hard': { release: L([s('step_stone', 0.5, { rate: 1.12 }), s('step_wood', 0.4, { rate: 1.3 })], [sub(150, 80, 0.1, 0.05)]), priority: 0, tier: 'step' },
  'step:wood': { release: L([s('step_wood', 0.32)]), priority: 0, tier: 'step' },
  // #153: in the water: a foot, a splash, a whole body, a swimmer's pull.
  'step:water': { release: L([s('drip', 0.35, { rate: 0.9 }), s('splash', 0.3, { rate: 1.35 })]), priority: 0, tier: 'step' },
  'water:splash': { release: mix(TIDE.splash(1.1), L([s('drip', 0.4, { at: 0.12 })])), priority: 1, tier: 'basic' },
  'water:plunge': { release: mix(L([s('splash_big', 0.9, { rate: 1.05 }), s('bubble', 0.6, { at: 0.14, rate: 0.8 }), s('bubble', 0.4, { at: 0.36, rate: 0.95 })])), priority: 2, tier: 'hit' },
  'water:stroke': { release: L([s('water_loop', 0.5, { rate: 1.1, dur: 0.6, in: 0.12 }), s('splash', 0.25, { rate: 0.85, at: 0.1 })]), priority: 0, tier: 'faint' },
  // #148: animals under a kind hand. A purr is a low flutter, some 24 beats a second, that swells with each breath.
  'pet:cat': { release: L([s('cloth', 0.25)], Array.from({ length: 62 }, (_, i): SynthLayer => ({ k: 'sub', f0: 96, f1: 62, dur: 0.05, peak: 0.05 * (0.45 + 0.55 * Math.sin((i / 31) * Math.PI) ** 2), at: 0.25 + i * 0.042 }))), priority: 1, tier: 'soft' },
  'pet:dog': { release: L([s('cloth', 0.3), s('cloth', 0.25, { at: 0.7 })], Array.from({ length: 8 }, (_, i): SynthLayer => ({ k: 'whoosh', f0: i % 2 ? 1500 : 1050, f1: i % 2 ? 1000 : 1400, dur: 0.15, peak: 0.03, q: 1.6, at: 0.4 + i * 0.19 }))), priority: 1, tier: 'soft' },
  'pet:fox': { release: L([s('cloth', 0.28)], [0.5, 0.72, 1.3].map((at, i): SynthLayer => ({ k: 'zap', wave: 'sine', f0: 620 + i * 60, f1: 880, dur: 0.12, peak: 0.02, at }))), priority: 1, tier: 'soft' },
  'pet:horse': { release: L([s('cloth', 0.35), s('cloth', 0.3, { at: 0.8 })], Array.from({ length: 11 }, (_, i): SynthLayer => ({ k: 'whoosh', f0: 520 - i * 18, f1: 300, dur: 0.07, peak: 0.07 * (1 - i / 14), q: 0.9, at: 0.7 + i * 0.05 }))), priority: 1, tier: 'soft' },
  'pet:wolf': { release: L([s('cloth', 0.3)], [zapAt('sine', 210, 150, 0.7, 0.03, 0.5), zapAt('sine', 190, 240, 0.4, 0.02, 1.3)]), priority: 1, tier: 'soft' },
  'pet:rabbit': { release: L([s('cloth', 0.22)], Array.from({ length: 6 }, (_, i): SynthLayer => ({ k: 'whoosh', f0: 1900, f1: 1500, dur: 0.05, peak: 0.014, q: 2, at: 0.5 + i * 0.14 }))), priority: 1, tier: 'soft' },
  'pet:deer': { release: L([s('cloth', 0.3), s('cloth', 0.26, { at: 0.8 })], [zapAt('triangle', 470, 360, 0.24, 0.02, 0.9)]), priority: 1, tier: 'soft' },
  'pet:doe': { release: L([s('cloth', 0.3), s('cloth', 0.26, { at: 0.8 })], [zapAt('triangle', 560, 430, 0.22, 0.02, 0.9)]), priority: 1, tier: 'soft' },
  // #140: what animals say, from where they are.
  'call:duck': { release: at(3.6, L([], [0, 0.2, 0.38, 0.55].map((at, i) => zapAt('sawtooth', 390 - i * 14, 270 - i * 10, 0.13, 0.05 * (1 - i * 0.16), at)))), priority: 0, tier: 'soft' },
  'call:crow': { release: at(3.0, L([], [0, 0.42, 0.86].flatMap((at) => [zapAt('sawtooth', 640, 470, 0.26, 0.045, at), zapAt('sawtooth', 668, 452, 0.26, 0.03, at + 0.012)]))), priority: 0, tier: 'soft' },
  'call:chicken': { release: at(2.6, L([], [0, 0.24, 0.45, 0.66].map((at) => zapAt('triangle', 520, 600, 0.08, 0.04, at)).concat(zapAt('triangle', 610, 820, 0.12, 0.05, 0.92), zapAt('triangle', 820, 540, 0.3, 0.05, 1.02)))), priority: 0, tier: 'soft' },
  'call:songbird': { release: at(1.5, L([], [[0, 3300, 4300], [0.11, 4100, 3300], [0.24, 3400, 4500], [0.33, 4400, 3500], [0.46, 3900, 3900], [0.55, 3900, 3900], [0.64, 3900, 3700]].map(([at, f0, f1]) => zapAt('sine', f0, f1, 0.085, 0.022, at)))), priority: 0, tier: 'faint' },
  'call:heron': { release: at(3.2, L([], Array.from({ length: 9 }, (_, i) => zapAt('triangle', 760 - i * 9, 690 - i * 9, 0.075, 0.045 * (1 - i * 0.07), i * 0.068)))), priority: 0, tier: 'soft' },
  'call:deer': { release: at(3.6, L([], [zapAt('triangle', 540, 390, 0.34, 0.035, 0)])), priority: 0, tier: 'soft' },
  // One long breath: up, held, and falling away, with a paler voice above it.
  'call:wolf': { release: L([], [zapAt('sine', 290, 470, 1.1, 0.06, 0), zapAt('sine', 470, 480, 2.1, 0.07, 0.6), zapAt('sine', 480, 340, 1.5, 0.05, 2.1), zapAt('triangle', 940, 960, 2, 0.008, 0.7)]), priority: 1, tier: 'soft' },
  // Slow and very low, answered once.
  'call:whale': { release: L([], [zapAt('sine', 92, 168, 2.4, 0.09, 0), zapAt('sine', 168, 118, 2.2, 0.08, 1.8), zapAt('sine', 336, 240, 2, 0.02, 1.9), zapAt('sine', 210, 310, 1.8, 0.05, 4), zapAt('sine', 310, 150, 2.8, 0.05, 5.3)]), priority: 1, tier: 'soft' },
  'ui:ready': { release: L([s('ui_chime', 0.25)]), priority: 0, tier: 'faint' },
  'ui:denied': { release: L([s('ui_error', 0.3)], [sub(90, 60, 0.12, 0.05)]), priority: 0, tier: 'faint' },
};
for (let i = 0; i < TIDAL.length; i++) {
  CUES[`tidal:${i}`] = TIDAL[i];
  // The Forms as skills of their own: tide1 … tide11.
  CUES[`tide${i + 1}`] = { ...TIDAL[i] };
}

/** Every cue an ability can raise (the audition list). */
export const CUE_IDS = Object.keys(CUES);

/**
 * Map a cast/hit source to a cue id: `tidal3` → `tidal:3`, `basic` → per weapon family
 * (or class),
 * a charged Zoltraak/Thunder by charge.
 */
export function resolveCue(source: string, hand: string, charge = 0): string | null {
  if (source === 'basic') return `basic:${hand}`;
  const tidal = /^tidal:?(\d+)$/.exec(source);
  if (tidal) return `tidal:${tidal[1]}`;
  if (source === 'zoltraak' && charge >= 0.55) return 'zoltraak_charged';
  if (source === 'thunder' && charge >= 0.62) return 'honoikazuchi';
  if (source === 'moonfang' && charge >= 0.6) return 'moonfang_charged';
  if (source === 'gravity' && charge >= 0.14) return null; // Collapse: the launch cue plays on release.
  return CUES[source] ? source : null;
}

/** Per-play variation: ±4 % pitch, ±1.5 dB gain, a random member of the family. */
export function vary(rand: () => number): { rate: number; gain: number } {
  return { rate: 1 + (rand() * 2 - 1) * 0.04, gain: Math.pow(10, ((rand() * 2 - 1) * 1.5) / 20) };
}

export function pickIndex(family: SampleFamily, rand: () => number, last = -1): number {
  const n = SAMPLE_FAMILIES[family];
  if (n <= 1) return 0;
  let i = Math.floor(rand() * n) % n;
  // Never the same member twice in a row (no machine-gun repetition).
  if (i === last) i = (i + 1) % n;
  return i;
}
