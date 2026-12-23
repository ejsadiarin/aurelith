/**
 * Per-ability audio cues (#17): a data table, no switch chains. Each cue has
 * layers (charge loop, release, impact, tail) that mix CC0 samples (Kenney,
 * `public/assets/audio/sfx/`) with synthesized sub-bass, whooshes, crunch and
 * bells. The player randomises pitch (±4 %), sample choice and gain per play.
 */

/** Sample families shipped in `public/assets/audio/sfx/<family>_<n>.ogg`. */
export const SAMPLE_FAMILIES = {
  punch_heavy: 4,
  punch: 4,
  soft_heavy: 3,
  hit_light: 4,
  stone: 4,
  wood_heavy: 3,
  wood_crack: 3,
  glass: 3,
  metal: 3,
  bell: 2,
  step_grass: 5,
  step_stone: 5,
  step_dirt: 5,
  step_wood: 4,
  cloth: 4,
  blade: 3,
  slice: 2,
  creak: 3,
  boom: 4,
  sub_boom: 2,
  field: 3,
  laser_large: 3,
  laser_small: 3,
  thruster: 1,
  spin_loop: 1,
  hum_loop: 1,
  slime: 1,
  ui_click: 2,
  ui_select: 2,
  ui_ready: 1,
  ui_error: 2,
  ui_chime: 2,
} as const;

export type SampleFamily = keyof typeof SAMPLE_FAMILIES;

/** Families the combat group loads lazily (everything but UI and steps loads with it). */
export const COMBAT_FAMILIES = (Object.keys(SAMPLE_FAMILIES) as SampleFamily[]).filter(
  (f) => !f.startsWith('ui_') && !f.startsWith('step_'),
);

export type SynthLayer =
  /** Sine drop for sub-bass punch (40–60 Hz region). */
  | { k: 'sub'; f0: number; f1: number; dur: number; peak: number; at?: number }
  /** Band-passed noise sweep: whooshes and air. */
  | { k: 'whoosh'; f0: number; f1: number; dur: number; peak: number; q?: number; at?: number }
  /** Saturated low noise: crunch and rumble. */
  | { k: 'crunch'; f0: number; f1: number; dur: number; peak: number; at?: number }
  /** A pitched sweep (energy, zaps); `drive` saturates it. */
  | { k: 'zap'; wave: OscillatorType; f0: number; f1: number; dur: number; peak: number; drive?: boolean; at?: number }
  | { k: 'bell'; midi: number; dur: number; peak: number; at?: number }
  /** Water: a splash body plus a short bubble chirp. */
  | { k: 'splash'; f0: number; dur: number; peak: number; at?: number };

export interface SampleLayer {
  family: SampleFamily;
  gain: number;
  rate?: number;
  at?: number;
}

export interface CueLayer {
  samples?: SampleLayer[];
  synth?: SynthLayer[];
}

export interface ChargeLayer {
  /** Looping sample under the riser, or none (synth only). */
  loop?: SampleFamily;
  /** Riser frequency at ratio 0 and 1. */
  f0: number;
  f1: number;
  gain: number;
}

export interface AudioCue {
  release: CueLayer;
  impact?: CueLayer;
  tail?: CueLayer;
  charge?: ChargeLayer;
  /** Voice priority: big arts are never stolen by small hits. */
  priority: number;
  /** Cataclysm cues duck the music and cut SFX for the impact-silence beat. */
  weight?: 'light' | 'heavy' | 'cataclysm';
}

const WATER_RELEASE = (pitch: number, swish: number): CueLayer => ({
  samples: [{ family: 'cloth', gain: 0.5, rate: 1.3 * pitch }],
  synth: [
    { k: 'whoosh', f0: 500 * pitch, f1: 2600 * pitch, dur: 0.32 * swish, peak: 0.09, q: 1.2 },
    { k: 'splash', f0: 900 * pitch, dur: 0.35 * swish, peak: 0.07, at: 0.05 },
  ],
});

const WATER_IMPACT = (pitch: number, big: number): CueLayer => ({
  samples: [{ family: 'soft_heavy', gain: 0.55 * big, rate: 0.9 * pitch }, { family: 'slime', gain: 0.25 * big, rate: 1.4 * pitch }],
  synth: [
    { k: 'splash', f0: 600 * pitch, dur: 0.55 * big, peak: 0.12 * big },
    { k: 'sub', f0: 90, f1: 45, dur: 0.3 * big, peak: 0.12 * big },
  ],
});

/** The eleven Water Forms: one family, each its own pitch, length and weight. */
const TIDAL: AudioCue[] = [
  [1.0, 1.0, 0.9], // First: Water Surface Slash
  [0.85, 1.3, 1.1], // Second: Water Wheel
  [1.12, 1.4, 0.8], // Third: Flowing Dance
  [1.05, 0.8, 1.0], // Fourth: Striking Tide
  [1.25, 1.6, 0.6], // Fifth: Blessed Rain
  [0.8, 1.5, 1.2], // Sixth: Whirlpool
  [1.18, 0.6, 1.0], // Seventh: Drop Ripple Thrust
  [0.72, 1.2, 1.35], // Eighth: Waterfall Basin
  [1.08, 1.3, 1.0], // Ninth: Splashing Water Flow
  [0.66, 1.8, 1.6], // Tenth: Constant Flux (dragon)
  [1.3, 0.5, 0.7], // Eleventh: Dead Calm
].map(([pitch, swish, big], i) => ({
  release: WATER_RELEASE(pitch, swish),
  impact: WATER_IMPACT(pitch, big),
  tail: i === 9 ? { synth: [{ k: 'whoosh', f0: 300, f1: 120, dur: 1.4, peak: 0.07, q: 0.6 }] } : undefined,
  priority: i === 9 ? 3 : 2,
  weight: i === 9 ? 'heavy' : 'light',
}));

export const CUES: Record<string, AudioCue> = {
  // ---- basics per class ------------------------------------------------
  'basic:mage': {
    release: { samples: [{ family: 'laser_small', gain: 0.35, rate: 1.25 }], synth: [{ k: 'bell', midi: 86, dur: 0.5, peak: 0.05, at: 0.06 }] },
    impact: { samples: [{ family: 'hit_light', gain: 0.6 }], synth: [{ k: 'sub', f0: 120, f1: 60, dur: 0.16, peak: 0.08 }] },
    priority: 1,
  },
  'basic:warrior': {
    release: { samples: [{ family: 'blade', gain: 0.55 }], synth: [{ k: 'whoosh', f0: 300, f1: 2400, dur: 0.22, peak: 0.08, q: 1.1 }] },
    impact: { samples: [{ family: 'punch', gain: 0.8 }, { family: 'slice', gain: 0.4 }], synth: [{ k: 'sub', f0: 110, f1: 50, dur: 0.2, peak: 0.12 }] },
    priority: 1,
  },
  'basic:ranger': {
    release: { samples: [{ family: 'cloth', gain: 0.35, rate: 1.6 }], synth: [{ k: 'whoosh', f0: 1800, f1: 600, dur: 0.18, peak: 0.07, q: 2 }] },
    impact: { samples: [{ family: 'wood_crack', gain: 0.5, rate: 1.3 }], synth: [{ k: 'sub', f0: 140, f1: 70, dur: 0.12, peak: 0.07 }] },
    priority: 1,
  },
  // ---- arts ----------------------------------------------------------------
  bolt: {
    release: { samples: [{ family: 'laser_small', gain: 0.4 }], synth: [{ k: 'bell', midi: 86, dur: 0.6, peak: 0.07, at: 0.1 }] },
    impact: { samples: [{ family: 'hit_light', gain: 0.6 }], synth: [{ k: 'sub', f0: 120, f1: 55, dur: 0.18, peak: 0.08 }] },
    priority: 1,
  },
  starfall: {
    release: { synth: [{ k: 'zap', wave: 'triangle', f0: 1400, f1: 220, dur: 0.85, peak: 0.06 }, { k: 'whoosh', f0: 2400, f1: 300, dur: 0.9, peak: 0.08, q: 0.9 }] },
    impact: {
      samples: [{ family: 'boom', gain: 0.9 }, { family: 'stone', gain: 0.6, rate: 0.8, at: 0.04 }],
      synth: [{ k: 'sub', f0: 70, f1: 32, dur: 0.9, peak: 0.24 }, { k: 'crunch', f0: 900, f1: 120, dur: 0.6, peak: 0.08 }],
    },
    tail: { samples: [{ family: 'stone', gain: 0.35, rate: 0.7, at: 0.25 }], synth: [{ k: 'crunch', f0: 400, f1: 80, dur: 1.6, peak: 0.05, at: 0.12 }] },
    priority: 4,
    weight: 'heavy',
  },
  nova: {
    release: { samples: [{ family: 'field', gain: 0.5, rate: 0.8 }], synth: [{ k: 'bell', midi: 62, dur: 1.4, peak: 0.06 }, { k: 'bell', midi: 69, dur: 1.2, peak: 0.04, at: 0.08 }] },
    impact: { samples: [{ family: 'glass', gain: 0.45, rate: 0.9 }], synth: [{ k: 'sub', f0: 74, f1: 31, dur: 0.9, peak: 0.18 }, { k: 'whoosh', f0: 1600, f1: 200, dur: 1.1, peak: 0.08, q: 0.7 }] },
    priority: 3,
    weight: 'heavy',
  },
  beam: {
    release: { samples: [{ family: 'laser_large', gain: 0.6 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 220, f1: 440, dur: 0.9, peak: 0.035, drive: true }] },
    impact: { samples: [{ family: 'punch', gain: 0.5, rate: 0.85 }], synth: [{ k: 'crunch', f0: 1400, f1: 300, dur: 0.4, peak: 0.06 }] },
    priority: 3,
  },
  mend: {
    release: {
      samples: [{ family: 'ui_chime', gain: 0.35, rate: 0.8 }],
      synth: [
        { k: 'bell', midi: 74, dur: 0.9, peak: 0.05 },
        { k: 'bell', midi: 77, dur: 0.9, peak: 0.045, at: 0.08 },
        { k: 'bell', midi: 81, dur: 0.9, peak: 0.04, at: 0.16 },
        { k: 'bell', midi: 86, dur: 1.1, peak: 0.035, at: 0.24 },
      ],
    },
    // The heal blooms over the hero.
    impact: { synth: [{ k: 'whoosh', f0: 900, f1: 3200, dur: 0.9, peak: 0.04, q: 0.6 }, { k: 'bell', midi: 93, dur: 1.4, peak: 0.03, at: 0.1 }] },
    priority: 2,
  },
  step: {
    release: { samples: [{ family: 'field', gain: 0.4, rate: 1.6 }], synth: [{ k: 'whoosh', f0: 3000, f1: 400, dur: 0.3, peak: 0.08, q: 0.8 }, { k: 'zap', wave: 'sine', f0: 1800, f1: 300, dur: 0.25, peak: 0.04 }] },
    // Arrival: a soft air-pop where the blink lands.
    impact: { samples: [{ family: 'cloth', gain: 0.4, rate: 1.4 }], synth: [{ k: 'sub', f0: 160, f1: 80, dur: 0.14, peak: 0.06 }] },
    priority: 2,
  },
  ward: {
    release: { samples: [{ family: 'field', gain: 0.7 }], synth: [{ k: 'bell', midi: 57, dur: 1.4, peak: 0.05 }, { k: 'zap', wave: 'triangle', f0: 110, f1: 220, dur: 0.8, peak: 0.05 }] },
    impact: { samples: [{ family: 'metal', gain: 0.5 }], synth: [{ k: 'bell', midi: 69, dur: 0.8, peak: 0.05 }] },
    priority: 3,
  },
  zoltraak: {
    charge: { loop: 'hum_loop', f0: 220, f1: 880, gain: 0.08 },
    release: { samples: [{ family: 'laser_large', gain: 0.65, rate: 1.15 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 1200, f1: 300, dur: 0.4, peak: 0.05, drive: true }] },
    impact: { samples: [{ family: 'punch', gain: 0.6 }], synth: [{ k: 'crunch', f0: 2000, f1: 400, dur: 0.3, peak: 0.07 }, { k: 'sub', f0: 100, f1: 50, dur: 0.25, peak: 0.1 }] },
    priority: 3,
  },
  zoltraak_charged: {
    release: {
      samples: [{ family: 'laser_large', gain: 0.85, rate: 0.85 }, { family: 'sub_boom', gain: 0.4, rate: 1.4 }],
      synth: [{ k: 'zap', wave: 'sawtooth', f0: 2400, f1: 200, dur: 0.7, peak: 0.06, drive: true }, { k: 'bell', midi: 93, dur: 1.4, peak: 0.04, at: 0.05 }],
    },
    impact: { samples: [{ family: 'boom', gain: 0.6, rate: 1.2 }], synth: [{ k: 'sub', f0: 80, f1: 40, dur: 0.5, peak: 0.16 }] },
    priority: 4,
    weight: 'heavy',
  },
  purple: {
    release: {
      samples: [{ family: 'field', gain: 0.6, rate: 0.6 }],
      synth: [{ k: 'zap', wave: 'sawtooth', f0: 60, f1: 180, dur: 1.2, peak: 0.06, drive: true }, { k: 'whoosh', f0: 200, f1: 1800, dur: 1.0, peak: 0.08, q: 0.7 }],
    },
    impact: {
      samples: [{ family: 'boom', gain: 1 }, { family: 'sub_boom', gain: 0.9 }],
      synth: [{ k: 'sub', f0: 62, f1: 26, dur: 1.4, peak: 0.3 }, { k: 'crunch', f0: 1200, f1: 90, dur: 0.9, peak: 0.12 }],
    },
    tail: { samples: [{ family: 'stone', gain: 0.4, rate: 0.6, at: 0.3 }], synth: [{ k: 'crunch', f0: 300, f1: 60, dur: 2.4, peak: 0.06 }, { k: 'bell', midi: 50, dur: 2.6, peak: 0.04, at: 0.1 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  rasengan: {
    charge: { loop: 'spin_loop', f0: 180, f1: 720, gain: 0.1 },
    release: { samples: [{ family: 'spin_loop', gain: 0.35, rate: 1.4 }], synth: [{ k: 'whoosh', f0: 600, f1: 3200, dur: 0.5, peak: 0.1, q: 1.6 }] },
    impact: {
      samples: [{ family: 'boom', gain: 0.75, rate: 1.1 }, { family: 'punch_heavy', gain: 0.6 }],
      synth: [{ k: 'sub', f0: 80, f1: 34, dur: 0.8, peak: 0.22 }, { k: 'whoosh', f0: 3000, f1: 300, dur: 0.9, peak: 0.1, q: 0.8 }],
    },
    tail: { synth: [{ k: 'whoosh', f0: 900, f1: 120, dur: 1.2, peak: 0.05, q: 0.6 }] },
    priority: 4,
    weight: 'heavy',
  },
  breath: {
    release: { samples: [{ family: 'slime', gain: 0.3, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 200, f1: 900, dur: 1.2, peak: 0.06, q: 0.6 }, { k: 'bell', midi: 69, dur: 1.4, peak: 0.04, at: 0.2 }] },
    // The stance settles: a water swirl around the hero.
    impact: WATER_IMPACT(1.1, 0.6),
    priority: 2,
  },
  cleave: {
    release: {
      samples: [{ family: 'slice', gain: 0.9, rate: 0.9 }, { family: 'blade', gain: 0.5, rate: 0.8 }],
      synth: [{ k: 'whoosh', f0: 4000, f1: 800, dur: 0.18, peak: 0.12, q: 3 }, { k: 'zap', wave: 'sine', f0: 5200, f1: 1800, dur: 0.12, peak: 0.03 }],
    },
    impact: { samples: [{ family: 'wood_crack', gain: 0.6 }, { family: 'stone', gain: 0.4 }], synth: [{ k: 'sub', f0: 90, f1: 38, dur: 0.6, peak: 0.16 }] },
    tail: { samples: [{ family: 'creak', gain: 0.35, at: 0.2 }] },
    priority: 4,
    weight: 'heavy',
  },
  thunder: {
    charge: { f0: 300, f1: 1400, gain: 0.06 },
    release: { samples: [{ family: 'laser_large', gain: 0.4, rate: 1.6 }], synth: [{ k: 'crunch', f0: 4000, f1: 900, dur: 0.35, peak: 0.1 }, { k: 'zap', wave: 'square', f0: 900, f1: 120, dur: 0.3, peak: 0.03, drive: true }] },
    impact: { samples: [{ family: 'boom', gain: 0.8, rate: 1.3 }], synth: [{ k: 'sub', f0: 70, f1: 30, dur: 0.8, peak: 0.2 }, { k: 'crunch', f0: 1800, f1: 200, dur: 1.2, peak: 0.08 }] },
    tail: { synth: [{ k: 'crunch', f0: 260, f1: 50, dur: 2.2, peak: 0.07, at: 0.15 }] },
    priority: 4,
    weight: 'heavy',
  },
  // #25 Anime Arts I.
  moonfang: {
    charge: { loop: 'hum_loop', f0: 220, f1: 660, gain: 0.07 },
    release: {
      samples: [{ family: 'slice', gain: 1, rate: 0.75 }, { family: 'blade', gain: 0.6, rate: 0.7 }],
      synth: [{ k: 'whoosh', f0: 5200, f1: 500, dur: 0.55, peak: 0.16, q: 2.4 }, { k: 'zap', wave: 'sine', f0: 3800, f1: 900, dur: 0.4, peak: 0.04 }],
    },
    impact: { samples: [{ family: 'wood_crack', gain: 0.7 }, { family: 'stone', gain: 0.5, rate: 0.8 }], synth: [{ k: 'sub', f0: 96, f1: 36, dur: 0.7, peak: 0.18 }] },
    tail: { synth: [{ k: 'whoosh', f0: 1800, f1: 200, dur: 1.4, peak: 0.05, q: 1.2, at: 0.1 }] },
    priority: 4,
    weight: 'heavy',
  },
  moonfang_charged: {
    release: {
      samples: [{ family: 'slice', gain: 1, rate: 0.55 }, { family: 'laser_large', gain: 0.35, rate: 0.6 }],
      synth: [{ k: 'whoosh', f0: 6000, f1: 260, dur: 0.9, peak: 0.2, q: 2 }, { k: 'sub', f0: 70, f1: 30, dur: 1.1, peak: 0.2 }],
    },
    impact: { samples: [{ family: 'boom', gain: 0.8, rate: 0.9 }, { family: 'wood_crack', gain: 0.8 }], synth: [{ k: 'crunch', f0: 1600, f1: 120, dur: 1.2, peak: 0.1 }] },
    tail: { samples: [{ family: 'creak', gain: 0.4, at: 0.3 }], synth: [{ k: 'whoosh', f0: 1200, f1: 120, dur: 2.2, peak: 0.06, q: 1 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  hundredfold: {
    // The blinks: quick air tears; the cut arrives later, all at once.
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 1.4 }], synth: [{ k: 'whoosh', f0: 2400, f1: 6000, dur: 0.12, peak: 0.1, q: 3 }, { k: 'zap', wave: 'sine', f0: 2600, f1: 5200, dur: 0.08, peak: 0.03 }] },
    impact: {
      samples: [{ family: 'slice', gain: 1, rate: 1.1 }, { family: 'punch_heavy', gain: 0.7 }],
      synth: [{ k: 'whoosh', f0: 7000, f1: 900, dur: 0.22, peak: 0.16, q: 4 }, { k: 'sub', f0: 110, f1: 40, dur: 0.5, peak: 0.2 }],
    },
    tail: { samples: [{ family: 'blade', gain: 0.4, rate: 1.3, at: 0.05 }], synth: [{ k: 'bell', midi: 88, dur: 1.2, peak: 0.03 }] },
    priority: 5,
    weight: 'heavy',
  },
  hundredfold_sheathe: {
    release: { samples: [{ family: 'metal', gain: 0.5, rate: 1.4 }], synth: [{ k: 'bell', midi: 93, dur: 0.6, peak: 0.03 }] },
    priority: 3,
  },
  corona: {
    // The stance (release) and each Black Corona blow (impact): a black-sun crack with red sparks.
    release: { samples: [{ family: 'field', gain: 0.4, rate: 0.5 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 90, f1: 40, dur: 0.6, peak: 0.05, drive: true }, { k: 'bell', midi: 45, dur: 1.2, peak: 0.05 }] },
    impact: {
      samples: [{ family: 'punch_heavy', gain: 1, rate: 0.85 }, { family: 'laser_small', gain: 0.4, rate: 0.6 }],
      synth: [{ k: 'crunch', f0: 3600, f1: 300, dur: 0.35, peak: 0.14 }, { k: 'sub', f0: 120, f1: 34, dur: 0.5, peak: 0.24 }, { k: 'zap', wave: 'square', f0: 1400, f1: 90, dur: 0.25, peak: 0.04, drive: true }],
    },
    priority: 5,
    weight: 'heavy',
  },
  cannon: {
    charge: { loop: 'hum_loop', f0: 140, f1: 820, gain: 0.11 },
    release: {
      samples: [{ family: 'laser_large', gain: 0.8, rate: 0.7 }, { family: 'thruster', gain: 0.6, rate: 0.8 }],
      synth: [{ k: 'zap', wave: 'sawtooth', f0: 160, f1: 110, dur: 3.0, peak: 0.05, drive: true }, { k: 'whoosh', f0: 900, f1: 2200, dur: 3.0, peak: 0.07, q: 0.6 }],
    },
    impact: { samples: [{ family: 'stone', gain: 0.35, rate: 0.7 }], synth: [{ k: 'crunch', f0: 900, f1: 200, dur: 0.3, peak: 0.06 }] },
    tail: { synth: [{ k: 'sub', f0: 60, f1: 30, dur: 1.6, peak: 0.12 }] },
    priority: 4,
    weight: 'heavy',
  },
  dawnbringer: {
    charge: { loop: 'hum_loop', f0: 90, f1: 520, gain: 0.12 },
    release: { samples: [{ family: 'field', gain: 0.7, rate: 0.45 }], synth: [{ k: 'whoosh', f0: 160, f1: 900, dur: 2.2, peak: 0.1, q: 0.5 }, { k: 'bell', midi: 57, dur: 2.4, peak: 0.05 }] },
    impact: {
      samples: [{ family: 'boom', gain: 1, rate: 0.8 }, { family: 'sub_boom', gain: 1 }],
      synth: [{ k: 'sub', f0: 52, f1: 22, dur: 2, peak: 0.32 }, { k: 'crunch', f0: 1400, f1: 60, dur: 1.6, peak: 0.14 }],
    },
    tail: { samples: [{ family: 'stone', gain: 0.5, rate: 0.5, at: 0.3 }], synth: [{ k: 'crunch', f0: 240, f1: 40, dur: 3.2, peak: 0.08 }, { k: 'bell', midi: 62, dur: 3.2, peak: 0.05, at: 0.2 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  // #26 Anime Arts II.
  chains: {
    release: { samples: [{ family: 'metal', gain: 0.8, rate: 0.8 }, { family: 'stone', gain: 0.4, rate: 0.7 }], synth: [{ k: 'bell', midi: 81, dur: 0.6, peak: 0.05 }] },
    impact: { samples: [{ family: 'metal', gain: 0.7, rate: 1.1 }], synth: [{ k: 'crunch', f0: 2200, f1: 400, dur: 0.25, peak: 0.05 }] },
    priority: 3,
  },
  chains_yank: {
    release: { samples: [{ family: 'metal', gain: 0.9, rate: 0.6 }, { family: 'cloth', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 300, f1: 2400, dur: 0.35, peak: 0.1, q: 1.2 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 1, rate: 0.8 }, { family: 'boom', gain: 0.5, rate: 1.1 }], synth: [{ k: 'sub', f0: 90, f1: 35, dur: 0.6, peak: 0.18 }] },
    priority: 4,
    weight: 'heavy',
  },
  legion: {
    release: { samples: [{ family: 'glass', gain: 0.5, rate: 1.3 }, { family: 'ui_chime', gain: 0.4, rate: 0.8 }], synth: [{ k: 'bell', midi: 88, dur: 0.9, peak: 0.05 }, { k: 'bell', midi: 95, dur: 0.7, peak: 0.03 }] },
    tail: { samples: [{ family: 'cloth', gain: 0.3, rate: 1.2 }], synth: [{ k: 'whoosh', f0: 3000, f1: 900, dur: 0.8, peak: 0.04, q: 1 }] },
    priority: 3,
  },
  gravity: {
    // Tap: Repel. The Collapse hold is a falling hum; the launch has its own cue.
    charge: { loop: 'hum_loop', f0: 220, f1: 55, gain: 0.12 },
    release: { samples: [{ family: 'sub_boom', gain: 0.9 }, { family: 'soft_heavy', gain: 0.5, rate: 0.7 }], synth: [{ k: 'sub', f0: 70, f1: 28, dur: 0.8, peak: 0.22 }, { k: 'whoosh', f0: 200, f1: 3000, dur: 0.5, peak: 0.1, q: 0.7 }] },
    impact: { samples: [{ family: 'stone', gain: 0.5, rate: 0.9 }], synth: [{ k: 'crunch', f0: 1400, f1: 200, dur: 0.4, peak: 0.06 }] },
    priority: 4,
    weight: 'heavy',
  },
  // #77: a frozen target or an ice spike shatters.
  ice_break: {
    release: { samples: [{ family: 'glass', gain: 0.7, rate: 1.15 }], synth: [{ k: 'crunch', f0: 6200, f1: 1500, dur: 0.22, peak: 0.06 }, { k: 'bell', midi: 98, dur: 0.4, peak: 0.02 }] },
    priority: 3,
  },
  // #105: one sound per reaction (`REACTIONS`), each of its two materials: heard beside the skill that caused it.
  // Water on fire: a hard hiss that opens into a breath.
  'reaction:steam': {
    release: { samples: [{ family: 'slime', gain: 0.25, rate: 1.7 }], synth: [{ k: 'crunch', f0: 7200, f1: 2600, dur: 0.7, peak: 0.07 }, { k: 'whoosh', f0: 5200, f1: 900, dur: 1.3, peak: 0.07, q: 0.5, at: 0.05 }] },
    priority: 3,
  },
  // Ice taking hold: ticks running outward, then it locks.
  'reaction:freeze': {
    release: { samples: [{ family: 'glass', gain: 0.25, rate: 1.9 }, { family: 'glass', gain: 0.3, rate: 1.6, at: 0.07 }, { family: 'creak', gain: 0.35, rate: 1.8, at: 0.1 }, { family: 'stone', gain: 0.35, rate: 1.7, at: 0.2 }], synth: [{ k: 'zap', wave: 'sine', f0: 2600, f1: 700, dur: 0.24, peak: 0.022 }] },
    priority: 3,
  },
  // A whole body of ice letting go: weight under the glass.
  'reaction:shatter': {
    release: { samples: [{ family: 'glass', gain: 0.9, rate: 0.85 }, { family: 'punch_heavy', gain: 0.5, rate: 1.1 }, { family: 'glass', gain: 0.5, rate: 1.3, at: 0.08 }, { family: 'glass', gain: 0.25, rate: 1.7, at: 0.24 }], synth: [{ k: 'crunch', f0: 5600, f1: 1100, dur: 0.34, peak: 0.08 }, { k: 'sub', f0: 130, f1: 50, dur: 0.25, peak: 0.12 }] },
    priority: 4,
  },
  // Current running through water: a wet snap and a buzz that skips.
  'reaction:conduct': {
    release: { samples: [{ family: 'laser_small', gain: 0.35, rate: 0.7 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 1900, f1: 160, dur: 0.16, peak: 0.05, drive: true }, { k: 'splash', f0: 1300, dur: 0.25, peak: 0.07, at: 0.03 }, { k: 'zap', wave: 'square', f0: 120, f1: 96, dur: 0.4, peak: 0.022, drive: true, at: 0.1 }] },
    priority: 3,
  },
  // One dry crack.
  'reaction:discharge': {
    release: { samples: [{ family: 'wood_crack', gain: 0.4, rate: 1.9 }], synth: [{ k: 'crunch', f0: 8000, f1: 1800, dur: 0.09, peak: 0.12 }, { k: 'zap', wave: 'sawtooth', f0: 3200, f1: 240, dur: 0.12, peak: 0.05, drive: true }] },
    priority: 3,
  },
  // Fire given air: a gulp, then a roar that runs away.
  'reaction:spread': {
    release: { samples: [{ family: 'thruster', gain: 0.55, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 140, f1: 900, dur: 0.9, peak: 0.13, q: 0.5 }, { k: 'crunch', f0: 900, f1: 260, dur: 1, peak: 0.08, at: 0.08 }] },
    priority: 3,
  },
  // Ice giving way under fire: a crack, a sizzle, water running.
  'reaction:melt': {
    release: { samples: [{ family: 'glass', gain: 0.35, rate: 0.7 }, { family: 'slime', gain: 0.4, rate: 1, at: 0.16 }], synth: [{ k: 'whoosh', f0: 6400, f1: 2800, dur: 0.5, peak: 0.04, q: 0.8, at: 0.04 }, { k: 'splash', f0: 700, dur: 0.6, peak: 0.1, at: 0.16 }, { k: 'splash', f0: 1000, dur: 0.4, peak: 0.05, at: 0.42 }] },
    priority: 3,
  },
  // Wind through a cloud: cloth ripped open, then the gust going away.
  'reaction:disperse': {
    release: { samples: [{ family: 'cloth', gain: 0.8, rate: 0.55 }, { family: 'cloth', gain: 0.5, rate: 0.9, at: 0.09 }], synth: [{ k: 'whoosh', f0: 380, f1: 2100, dur: 0.32, peak: 0.13, q: 0.7 }, { k: 'whoosh', f0: 1700, f1: 240, dur: 1.2, peak: 0.08, q: 0.6, at: 0.24 }] },
    priority: 3,
  },
  // Earth thrown over it: a heavy shovelful, and the hiss cut short.
  'reaction:smother': {
    release: { samples: [{ family: 'step_dirt', gain: 0.9, rate: 0.55 }, { family: 'soft_heavy', gain: 0.6, rate: 0.75, at: 0.05 }, { family: 'step_dirt', gain: 0.5, rate: 0.7, at: 0.14 }], synth: [{ k: 'crunch', f0: 3600, f1: 180, dur: 0.22, peak: 0.07 }] },
    priority: 2,
  },
  // Void: sound drawn in and shut off.
  'reaction:erase': {
    release: { samples: [{ family: 'sub_boom', gain: 0.5, rate: 1.4, at: 0.3 }], synth: [{ k: 'whoosh', f0: 260, f1: 3400, dur: 0.3, peak: 0.09, q: 1.4 }, { k: 'zap', wave: 'sine', f0: 70, f1: 210, dur: 0.3, peak: 0.07 }, { k: 'sub', f0: 90, f1: 30, dur: 0.3, peak: 0.16, at: 0.3 }] },
    priority: 3,
  },
  // #104. Lightning running round inside glass; stone through glass; something drawn up off the ground.
  'reaction:electrify': {
    release: { samples: [{ family: 'laser_small', gain: 0.35, rate: 1.2 }, { family: 'glass', gain: 0.2, rate: 2 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 1500, f1: 420, dur: 0.3, peak: 0.05, drive: true }, { k: 'bell', midi: 95, dur: 1, peak: 0.04, at: 0.04 }, { k: 'zap', wave: 'square', f0: 118, f1: 122, dur: 0.7, peak: 0.02, at: 0.06 }] },
    priority: 3,
  },
  'reaction:splinter': {
    release: { samples: [{ family: 'stone', gain: 0.7, rate: 0.9 }, { family: 'glass', gain: 0.7, rate: 1.3 }], synth: [{ k: 'sub', f0: 110, f1: 40, dur: 0.35, peak: 0.16 }, { k: 'bell', midi: 88, dur: 0.9, peak: 0.05, at: 0.03 }, { k: 'bell', midi: 82, dur: 1.1, peak: 0.04, at: 0.09 }] },
    priority: 4,
  },
  'reaction:gather': {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 240, f1: 2600, dur: 0.6, peak: 0.12, q: 0.8 }, { k: 'crunch', f0: 500, f1: 1600, dur: 0.45, peak: 0.04 }] },
    priority: 3,
  },
  // Two skills burst on each other in the air.
  'skills:meet': {
    release: { samples: [{ family: 'punch', gain: 0.5, rate: 1.5 }, { family: 'wood_crack', gain: 0.4, rate: 1.6 }], synth: [{ k: 'crunch', f0: 4200, f1: 700, dur: 0.16, peak: 0.08 }, { k: 'whoosh', f0: 2200, f1: 500, dur: 0.3, peak: 0.05, q: 0.8, at: 0.03 }] },
    priority: 3,
  },
  // #77 Bastion: stone torn up, then the wall seating itself.
  bastion: {
    release: { samples: [{ family: 'stone', gain: 0.8, rate: 0.55 }, { family: 'sub_boom', gain: 0.5, rate: 1.2 }], synth: [{ k: 'crunch', f0: 500, f1: 90, dur: 0.6, peak: 0.1 }] },
    impact: { samples: [{ family: 'stone', gain: 0.9, rate: 0.75 }], synth: [{ k: 'sub', f0: 74, f1: 34, dur: 0.4, peak: 0.14 }] },
    priority: 3,
    weight: 'heavy',
  },
  // #83 blade skills: steel, cloth and stone, each with its own first sound.
  // The thumb on the guard, a breath, and then nothing until the cut.
  flashcut: {
    release: { samples: [{ family: 'metal', gain: 0.35, rate: 1.9 }, { family: 'cloth', gain: 0.35, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 1500, f1: 260, dur: 0.24, peak: 0.035, q: 1.6 }] },
    impact: { samples: [{ family: 'slice', gain: 0.9, rate: 1.05 }, { family: 'soft_heavy', gain: 0.4, rate: 1.1 }], synth: [{ k: 'sub', f0: 110, f1: 48, dur: 0.22, peak: 0.12 }] },
    priority: 4,
  },
  flashcut_dash: {
    release: { samples: [{ family: 'blade', gain: 1, rate: 1.35 }], synth: [{ k: 'whoosh', f0: 6400, f1: 600, dur: 0.3, peak: 0.12, q: 2.2 }, { k: 'bell', midi: 100, dur: 0.7, peak: 0.022, at: 0.1 }] },
    priority: 4,
  },
  stillwater: {
    release: { samples: [{ family: 'blade', gain: 0.35, rate: 0.7 }], synth: [{ k: 'bell', midi: 76, dur: 1.1, peak: 0.035, at: 0.06 }, { k: 'whoosh', f0: 500, f1: 180, dur: 0.6, peak: 0.03, q: 0.6 }] },
    impact: { samples: [{ family: 'slice', gain: 1, rate: 0.85 }, { family: 'punch_heavy', gain: 0.5 }] },
    priority: 4,
  },
  stillwater_answer: {
    release: { samples: [{ family: 'metal', gain: 0.8, rate: 1.45 }, { family: 'blade', gain: 1, rate: 1.1 }], synth: [{ k: 'bell', midi: 88, dur: 1.4, peak: 0.05 }, { k: 'whoosh', f0: 5200, f1: 380, dur: 0.42, peak: 0.12, q: 1.8 }, { k: 'sub', f0: 120, f1: 40, dur: 0.35, peak: 0.14 }] },
    priority: 5,
    weight: 'heavy',
  },
  petal: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 1.05 }], synth: [{ k: 'bell', midi: 93, dur: 0.6, peak: 0.018, at: 0.08 }] },
    impact: { samples: [{ family: 'slice', gain: 0.8, rate: 0.95 }, { family: 'punch', gain: 0.5 }] },
    priority: 3,
  },
  petal_leap: {
    release: { samples: [{ family: 'cloth', gain: 0.7, rate: 1.3 }], synth: [{ k: 'whoosh', f0: 420, f1: 2100, dur: 0.46, peak: 0.07, q: 0.9 }] },
    priority: 3,
  },
  petal_land: {
    release: { samples: [{ family: 'blade', gain: 0.9, rate: 0.95 }, { family: 'stone', gain: 0.35, rate: 1.2 }], synth: [{ k: 'whoosh', f0: 3600, f1: 300, dur: 0.24, peak: 0.1, q: 1.4 }, { k: 'sub', f0: 105, f1: 42, dur: 0.3, peak: 0.13 }, { k: 'bell', midi: 95, dur: 0.9, peak: 0.02, at: 0.08 }] },
    priority: 4,
  },
  reed: {
    release: { samples: [{ family: 'blade', gain: 0.5, rate: 1.2 }] },
    impact: { samples: [{ family: 'slice', gain: 0.45, rate: 1.35 }] },
    priority: 2,
  },
  reed_cut: {
    release: { samples: [{ family: 'cloth', gain: 0.3, rate: 1.7 }], synth: [{ k: 'whoosh', f0: 3400, f1: 1200, dur: 0.11, peak: 0.055, q: 1.9 }] },
    priority: 1,
  },
  reed_last: {
    release: { samples: [{ family: 'blade', gain: 0.9, rate: 0.85 }, { family: 'cloth', gain: 0.6, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 2600, f1: 220, dur: 0.6, peak: 0.13, q: 0.8 }] },
    priority: 4,
  },
  shieldrush: {
    release: { samples: [{ family: 'metal', gain: 0.45, rate: 0.75 }, { family: 'cloth', gain: 0.4, rate: 0.7 }] },
    impact: { samples: [{ family: 'metal', gain: 0.8, rate: 0.7 }, { family: 'punch_heavy', gain: 0.9 }], synth: [{ k: 'sub', f0: 120, f1: 44, dur: 0.3, peak: 0.16 }] },
    priority: 4,
  },
  shieldrush_run: {
    release: { samples: [{ family: 'step_dirt', gain: 0.8, rate: 0.7 }, { family: 'step_dirt', gain: 0.8, rate: 0.74, at: 0.16 }, { family: 'step_dirt', gain: 0.8, rate: 0.72, at: 0.31 }], synth: [{ k: 'whoosh', f0: 180, f1: 900, dur: 0.46, peak: 0.12, q: 0.7 }, { k: 'crunch', f0: 420, f1: 160, dur: 0.44, peak: 0.05 }] },
    priority: 3,
  },
  shieldrush_block: {
    release: { samples: [{ family: 'metal', gain: 0.9, rate: 1.15 }, { family: 'wood_crack', gain: 0.5, rate: 1.4 }], synth: [{ k: 'bell', midi: 84, dur: 0.4, peak: 0.025 }] },
    priority: 4,
  },
  shieldrush_slam: {
    release: { samples: [{ family: 'stone', gain: 0.9, rate: 0.8 }, { family: 'metal', gain: 0.9, rate: 0.55 }, { family: 'boom', gain: 0.4, rate: 1.3 }], synth: [{ k: 'sub', f0: 88, f1: 32, dur: 0.55, peak: 0.22 }, { k: 'crunch', f0: 900, f1: 140, dur: 0.4, peak: 0.08 }] },
    priority: 5,
    weight: 'heavy',
  },
  oath: {
    release: { samples: [{ family: 'metal', gain: 0.55, rate: 0.6 }, { family: 'step_stone', gain: 0.6, rate: 0.7 }], synth: [{ k: 'sub', f0: 80, f1: 52, dur: 0.35, peak: 0.09 }] },
    impact: { samples: [{ family: 'slice', gain: 0.7, rate: 0.75 }, { family: 'punch_heavy', gain: 0.9, rate: 0.85 }] },
    priority: 4,
  },
  oath_take: {
    release: { samples: [{ family: 'metal', gain: 1, rate: 0.72 }, { family: 'punch_heavy', gain: 0.5, rate: 0.8 }], synth: [{ k: 'bell', midi: 57, dur: 1.2, peak: 0.05 }, { k: 'sub', f0: 100, f1: 50, dur: 0.4, peak: 0.14 }] },
    priority: 5,
  },
  oath_strike: {
    release: { samples: [{ family: 'blade', gain: 1, rate: 0.7 }, { family: 'boom', gain: 0.5, rate: 1.1 }], synth: [{ k: 'whoosh', f0: 1800, f1: 160, dur: 0.42, peak: 0.14, q: 1 }, { k: 'sub', f0: 84, f1: 32, dur: 0.6, peak: 0.2 }, { k: 'bell', midi: 57, dur: 1.4, peak: 0.04, at: 0.03 }] },
    priority: 5,
    weight: 'heavy',
  },
  sunder: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 160, f1: 620, dur: 0.5, peak: 0.07, q: 0.8 }] },
    impact: { samples: [{ family: 'stone', gain: 0.7, rate: 0.9 }, { family: 'punch_heavy', gain: 0.7, rate: 0.8 }] },
    priority: 4,
  },
  sunder_split: {
    release: { samples: [{ family: 'stone', gain: 1, rate: 0.6 }, { family: 'sub_boom', gain: 0.8 }, { family: 'stone', gain: 0.8, rate: 0.75, at: 0.12 }, { family: 'stone', gain: 0.6, rate: 0.9, at: 0.24 }], synth: [{ k: 'sub', f0: 72, f1: 26, dur: 0.9, peak: 0.26 }, { k: 'crunch', f0: 900, f1: 90, dur: 0.8, peak: 0.12 }] },
    tail: { samples: [{ family: 'stone', gain: 0.35, rate: 1.2, at: 0.5 }], synth: [{ k: 'crunch', f0: 300, f1: 60, dur: 1.3, peak: 0.05 }] },
    priority: 5,
    weight: 'heavy',
  },
  // #101 the Stone set. The ground groans, then gives.
  upheaval: {
    release: { samples: [{ family: 'stone', gain: 0.5, rate: 0.5 }], synth: [{ k: 'crunch', f0: 220, f1: 60, dur: 0.6, peak: 0.08 }, { k: 'sub', f0: 44, f1: 62, dur: 0.6, peak: 0.12 }] },
    impact: { samples: [{ family: 'stone', gain: 0.7, rate: 0.85 }, { family: 'punch_heavy', gain: 0.6, rate: 0.8 }] },
    priority: 4,
    weight: 'heavy',
  },
  upheaval_rise: {
    release: { samples: [{ family: 'stone', gain: 1, rate: 0.6 }, { family: 'sub_boom', gain: 0.7, rate: 1.1 }, { family: 'stone', gain: 0.6, rate: 0.95, at: 0.12 }], synth: [{ k: 'sub', f0: 60, f1: 118, dur: 0.34, peak: 0.2 }, { k: 'crunch', f0: 700, f1: 120, dur: 0.5, peak: 0.1 }] },
    tail: { samples: [{ family: 'stone', gain: 0.3, rate: 1.3, at: 0.4 }] },
    priority: 5,
    weight: 'heavy',
  },
  boulder: {
    release: { samples: [{ family: 'stone', gain: 0.8, rate: 0.7 }, { family: 'step_dirt', gain: 0.7, rate: 0.6 }], synth: [{ k: 'crunch', f0: 420, f1: 110, dur: 0.5, peak: 0.08 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.8, rate: 0.7 }] },
    priority: 4,
  },
  boulder_throw: {
    release: { samples: [{ family: 'cloth', gain: 0.7, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 240, f1: 760, dur: 0.5, peak: 0.12, q: 0.6 }] },
    priority: 3,
  },
  boulder_crash: {
    release: { samples: [{ family: 'stone', gain: 1, rate: 0.7 }, { family: 'boom', gain: 0.5, rate: 1.1 }, { family: 'stone', gain: 0.6, rate: 1.1, at: 0.09 }], synth: [{ k: 'sub', f0: 86, f1: 30, dur: 0.5, peak: 0.24 }, { k: 'crunch', f0: 1200, f1: 140, dur: 0.5, peak: 0.1 }] },
    tail: { samples: [{ family: 'stone', gain: 0.3, rate: 1.4, at: 0.35 }] },
    priority: 5,
    weight: 'heavy',
  },
  faultline: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.5 }], synth: [{ k: 'whoosh', f0: 130, f1: 520, dur: 0.6, peak: 0.08, q: 0.8 }] },
    impact: { samples: [{ family: 'stone', gain: 0.7, rate: 0.85 }, { family: 'punch_heavy', gain: 0.7, rate: 0.75 }] },
    priority: 4,
  },
  faultline_split: {
    release: { samples: [{ family: 'metal', gain: 0.5, rate: 0.5 }, { family: 'stone', gain: 1, rate: 0.55 }, { family: 'sub_boom', gain: 0.8, rate: 0.9 }, { family: 'stone', gain: 0.9, rate: 0.7, at: 0.1 }, { family: 'stone', gain: 0.8, rate: 0.85, at: 0.21 }, { family: 'stone', gain: 0.6, rate: 1, at: 0.31 }], synth: [{ k: 'sub', f0: 66, f1: 28, dur: 0.9, peak: 0.26 }, { k: 'crunch', f0: 760, f1: 90, dur: 0.8, peak: 0.12 }] },
    priority: 5,
    weight: 'heavy',
  },
  stonebreaker: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 220, f1: 700, dur: 0.36, peak: 0.07, q: 0.9 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.9, rate: 0.85 }, { family: 'metal', gain: 0.4, rate: 0.7 }] },
    priority: 4,
  },
  stonebreaker_burst: {
    release: { samples: [{ family: 'stone', gain: 1, rate: 0.85 }, { family: 'boom', gain: 0.6, rate: 1.2 }, { family: 'stone', gain: 0.8, rate: 1.15, at: 0.06 }, { family: 'stone', gain: 0.5, rate: 1.4, at: 0.2 }], synth: [{ k: 'sub', f0: 96, f1: 34, dur: 0.45, peak: 0.22 }, { k: 'crunch', f0: 2200, f1: 260, dur: 0.5, peak: 0.12 }] },
    priority: 5,
    weight: 'heavy',
  },
  // #101 Storm, Gale and Solar magic. Lightning cracks first and rolls after; wind has no attack, only a body.
  chainbolt: {
    release: { samples: [{ family: 'metal', gain: 0.2, rate: 2.1 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 300, f1: 2600, dur: 0.28, peak: 0.05 }, { k: 'crunch', f0: 6200, f1: 2400, dur: 0.26, peak: 0.04 }] },
    impact: { synth: [{ k: 'crunch', f0: 7200, f1: 700, dur: 0.12, peak: 0.1 }, { k: 'zap', wave: 'sawtooth', f0: 2400, f1: 160, dur: 0.14, peak: 0.07 }] },
    priority: 4,
  },
  chainbolt_hop: {
    release: { samples: [{ family: 'boom', gain: 0.24, rate: 2 }], synth: [{ k: 'crunch', f0: 8200, f1: 900, dur: 0.1, peak: 0.12 }, { k: 'zap', wave: 'sawtooth', f0: 3000, f1: 220, dur: 0.12, peak: 0.08 }] },
    priority: 3,
  },
  stormcloud: {
    release: { samples: [{ family: 'sub_boom', gain: 0.5, rate: 0.7 }, { family: 'boom', gain: 0.3, rate: 0.5, at: 0.3 }], synth: [{ k: 'whoosh', f0: 160, f1: 420, dur: 1, peak: 0.07, q: 0.5 }, { k: 'sub', f0: 52, f1: 36, dur: 1.1, peak: 0.13 }] },
    priority: 4,
  },
  stormcloud_strike: {
    release: { samples: [{ family: 'boom', gain: 0.8, rate: 1.1 }, { family: 'sub_boom', gain: 0.5, rate: 0.8, at: 0.12 }], synth: [{ k: 'crunch', f0: 8000, f1: 300, dur: 0.24, peak: 0.16 }, { k: 'sub', f0: 90, f1: 30, dur: 0.6, peak: 0.2, at: 0.03 }] },
    priority: 5,
  },
  cyclone: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 180, f1: 900, dur: 0.9, peak: 0.13, q: 0.7 }, { k: 'whoosh', f0: 420, f1: 1500, dur: 1.1, peak: 0.05, q: 2, at: 0.2 }] },
    impact: { samples: [{ family: 'cloth', gain: 0.4, rate: 0.9 }, { family: 'soft_heavy', gain: 0.3, rate: 1.1 }] },
    priority: 4,
  },
  // One turn of the column; `TempestArts` repeats it while it walks.
  cyclone_turn: {
    release: { synth: [{ k: 'whoosh', f0: 260, f1: 720, dur: 0.8, peak: 0.08, q: 0.9 }, { k: 'sub', f0: 58, f1: 50, dur: 0.7, peak: 0.06 }] },
    priority: 1,
  },
  updraft: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 240, f1: 2200, dur: 0.95, peak: 0.12, q: 0.7 }, { k: 'sub', f0: 46, f1: 92, dur: 0.6, peak: 0.1 }] },
    impact: { samples: [{ family: 'soft_heavy', gain: 0.6, rate: 1 }] },
    priority: 3,
  },
  updraft_fall: {
    release: { samples: [{ family: 'step_dirt', gain: 0.9, rate: 0.6 }, { family: 'punch_heavy', gain: 0.5, rate: 0.8 }], synth: [{ k: 'sub', f0: 92, f1: 36, dur: 0.3, peak: 0.14 }] },
    priority: 3,
  },
  wildfire: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 300, f1: 1400, dur: 0.6, peak: 0.12, q: 0.5 }, { k: 'crunch', f0: 2600, f1: 900, dur: 0.6, peak: 0.05 }] },
    impact: { samples: [{ family: 'boom', gain: 0.4, rate: 1.3 }], synth: [{ k: 'whoosh', f0: 900, f1: 200, dur: 0.4, peak: 0.1, q: 0.5 }] },
    priority: 4,
  },
  // Dry grass catching, a handful at a time.
  wildfire_catch: {
    release: { samples: [{ family: 'step_dirt', gain: 0.25, rate: 1.7 }], synth: [{ k: 'crunch', f0: 3400, f1: 1300, dur: 0.4, peak: 0.035 }, { k: 'whoosh', f0: 420, f1: 260, dur: 0.6, peak: 0.04, q: 0.5 }] },
    priority: 1,
  },
  'reaction:firestorm': {
    release: { samples: [{ family: 'boom', gain: 0.7, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 200, f1: 1800, dur: 0.9, peak: 0.16, q: 0.5 }, { k: 'sub', f0: 60, f1: 40, dur: 0.8, peak: 0.16 }] },
    priority: 4,
  },
  'reaction:waterspout': {
    release: { synth: [{ k: 'splash', f0: 700, dur: 0.7, peak: 0.12 }, { k: 'whoosh', f0: 300, f1: 1100, dur: 0.8, peak: 0.1, q: 0.6 }, { k: 'sub', f0: 70, f1: 46, dur: 0.6, peak: 0.12 }] },
    priority: 4,
  },
  'reaction:shock': {
    release: { samples: [{ family: 'boom', gain: 0.4, rate: 1.5 }], synth: [{ k: 'crunch', f0: 7600, f1: 1100, dur: 0.4, peak: 0.12 }, { k: 'zap', wave: 'sawtooth', f0: 1400, f1: 120, dur: 0.5, peak: 0.09 }, { k: 'splash', f0: 700, dur: 0.4, peak: 0.06, at: 0.05 }] },
    priority: 4,
  },
  // #83, #101: the spear. Water, ice, thunder; the wood creaks when it is leant on.
  undertow: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 260, f1: 900, dur: 0.3, peak: 0.07, q: 0.8 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.5, rate: 1 }], synth: [{ k: 'splash', f0: 900, dur: 0.4, peak: 0.12 }] },
    priority: 4,
  },
  undertow_stream: {
    release: { synth: [{ k: 'splash', f0: 700, dur: 0.7, peak: 0.16 }, { k: 'whoosh', f0: 900, f1: 260, dur: 0.6, peak: 0.12, q: 0.5 }] },
    priority: 4,
  },
  undertow_haul: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 240, f1: 800, dur: 0.4, peak: 0.12, q: 0.5 }, { k: 'splash', f0: 500, dur: 0.5, peak: 0.1 }] },
    priority: 3,
  },
  icicle: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 200, f1: 620, dur: 0.32, peak: 0.07, q: 0.9 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.6, rate: 1 }], synth: [{ k: 'bell', midi: 90, dur: 0.3, peak: 0.04 }] },
    priority: 4,
  },
  icicle_grow: {
    release: { samples: [{ family: 'stone', gain: 0.4, rate: 1.7 }], synth: [{ k: 'crunch', f0: 3200, f1: 700, dur: 0.4, peak: 0.12 }, { k: 'bell', midi: 93, dur: 0.6, peak: 0.05 }] },
    priority: 5,
  },
  skybolt: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 180, f1: 500, dur: 0.36, peak: 0.07, q: 0.8 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.7, rate: 0.9 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 1400, f1: 300, dur: 0.25, peak: 0.08 }] },
    priority: 4,
  },
  skybolt_throw: {
    release: { samples: [{ family: 'blade', gain: 0.4, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 500, f1: 1800, dur: 0.3, peak: 0.14, q: 0.7 }] },
    priority: 4,
  },
  skybolt_stick: {
    release: { samples: [{ family: 'metal', gain: 0.5, rate: 0.8 }, { family: 'step_dirt', gain: 0.8, rate: 0.7 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 300, f1: 1600, dur: 0.5, peak: 0.05 }] },
    priority: 4,
  },
  skybolt_strike: {
    release: { samples: [{ family: 'boom', gain: 0.9, rate: 1 }, { family: 'sub_boom', gain: 0.8, rate: 0.9 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 2400, f1: 120, dur: 0.4, peak: 0.16 }, { k: 'crunch', f0: 3000, f1: 160, dur: 0.5, peak: 0.12 }] },
    priority: 5,
    weight: 'heavy',
  },
  heron: {
    release: { samples: [{ family: 'stone', gain: 0.3, rate: 1.2 }, { family: 'cloth', gain: 0.6, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 160, f1: 420, dur: 0.3, peak: 0.05, q: 0.8 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.7, rate: 1.05 }, { family: 'metal', gain: 0.3, rate: 1.1 }] },
    priority: 4,
  },
  heron_leap: {
    release: { samples: [{ family: 'cloth', gain: 0.7, rate: 0.9 }], synth: [{ k: 'whoosh', f0: 260, f1: 980, dur: 0.5, peak: 0.12, q: 0.6 }] },
    priority: 3,
  },
  heron_land: {
    release: { samples: [{ family: 'step_dirt', gain: 0.8, rate: 0.8 }, { family: 'blade', gain: 0.6, rate: 1 }], synth: [{ k: 'whoosh', f0: 900, f1: 2200, dur: 0.16, peak: 0.12, q: 0.9 }] },
    priority: 4,
  },
  // The twin longswords'.
  windshear: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.9 }], synth: [{ k: 'whoosh', f0: 220, f1: 700, dur: 0.26, peak: 0.06, q: 0.8 }] },
    impact: { samples: [{ family: 'blade', gain: 0.6, rate: 1.1 }, { family: 'punch_heavy', gain: 0.4, rate: 1.2 }] },
    priority: 4,
  },
  windshear_fly: {
    release: { samples: [{ family: 'blade', gain: 0.6, rate: 0.85 }], synth: [{ k: 'whoosh', f0: 700, f1: 2600, dur: 0.22, peak: 0.16, q: 0.9 }, { k: 'whoosh', f0: 1500, f1: 380, dur: 0.55, peak: 0.1, q: 0.5, at: 0.05 }] },
    priority: 4,
  },
  emberbrand: {
    release: { samples: [{ family: 'metal', gain: 0.4, rate: 1.3 }], synth: [{ k: 'whoosh', f0: 260, f1: 900, dur: 0.34, peak: 0.05, q: 0.9 }] },
    priority: 3,
  },
  emberbrand_light: {
    release: { samples: [{ family: 'blade', gain: 0.6, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 160, f1: 620, dur: 0.6, peak: 0.16, q: 0.4 }, { k: 'crunch', f0: 1800, f1: 500, dur: 0.4, peak: 0.05 }] },
    priority: 4,
  },
  emberbrand_out: {
    release: { synth: [{ k: 'whoosh', f0: 3600, f1: 900, dur: 0.7, peak: 0.12, q: 0.4 }, { k: 'splash', f0: 1400, dur: 0.3, peak: 0.08 }] },
    priority: 4,
  },
  thunderstep: {
    release: { samples: [{ family: 'cloth', gain: 0.4, rate: 1 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 260, f1: 1800, dur: 0.18, peak: 0.06 }] },
    impact: { samples: [{ family: 'blade', gain: 0.5, rate: 1.2 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 1800, f1: 240, dur: 0.2, peak: 0.08 }] },
    priority: 4,
  },
  thunderstep_go: {
    release: { samples: [{ family: 'boom', gain: 0.5, rate: 1.5 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 2600, f1: 160, dur: 0.26, peak: 0.14 }, { k: 'crunch', f0: 3400, f1: 300, dur: 0.3, peak: 0.1 }] },
    priority: 5,
  },
  crescendo: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 1.1 }] },
    impact: { samples: [{ family: 'blade', gain: 0.5, rate: 1.2 }] },
    priority: 4,
  },
  crescendo_cut: {
    release: { samples: [{ family: 'blade', gain: 0.5, rate: 1.25 }], synth: [{ k: 'whoosh', f0: 900, f1: 2400, dur: 0.12, peak: 0.1, q: 1.1 }] },
    priority: 3,
  },
  crescendo_last: {
    release: { samples: [{ family: 'blade', gain: 0.8, rate: 0.8 }, { family: 'punch_heavy', gain: 0.7, rate: 0.9, at: 0.03 }], synth: [{ k: 'whoosh', f0: 500, f1: 2600, dur: 0.24, peak: 0.16, q: 0.8 }, { k: 'sub', f0: 90, f1: 40, dur: 0.3, peak: 0.14 }] },
    priority: 5,
  },
  // The greataxe's (Eclipse Edge also the katana's).
  sunfall: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.5 }], synth: [{ k: 'whoosh', f0: 120, f1: 460, dur: 0.4, peak: 0.07, q: 0.7 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.8, rate: 0.7 }] },
    priority: 4,
  },
  sunfall_leap: {
    release: { samples: [{ family: 'step_dirt', gain: 0.7, rate: 0.7 }, { family: 'cloth', gain: 0.7, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 200, f1: 900, dur: 0.6, peak: 0.12, q: 0.5 }] },
    priority: 3,
  },
  sunfall_land: {
    release: { samples: [{ family: 'boom', gain: 1, rate: 0.9 }, { family: 'sub_boom', gain: 0.9, rate: 0.9 }, { family: 'stone', gain: 0.7, rate: 0.7, at: 0.04 }], synth: [{ k: 'sub', f0: 80, f1: 28, dur: 0.7, peak: 0.28 }, { k: 'whoosh', f0: 1600, f1: 240, dur: 0.9, peak: 0.12, q: 0.4 }] },
    priority: 5,
    weight: 'heavy',
  },
  eclipsecut: {
    release: { samples: [{ family: 'cloth', gain: 0.4, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 900, f1: 120, dur: 0.44, peak: 0.08, q: 0.6 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.7, rate: 0.75 }] },
    priority: 4,
  },
  eclipsecut_cut: {
    release: { samples: [{ family: 'blade', gain: 0.6, rate: 0.6 }, { family: 'sub_boom', gain: 0.5, rate: 1.1 }], synth: [{ k: 'whoosh', f0: 1400, f1: 90, dur: 0.5, peak: 0.16, q: 0.5 }, { k: 'sub', f0: 110, f1: 34, dur: 0.6, peak: 0.18 }] },
    priority: 5,
  },
  eclipsecut_swallow: {
    release: { synth: [{ k: 'whoosh', f0: 2400, f1: 160, dur: 0.18, peak: 0.12, q: 1.2 }, { k: 'sub', f0: 70, f1: 120, dur: 0.12, peak: 0.12 }] },
    priority: 3,
  },
  noon: {
    release: { samples: [{ family: 'cloth', gain: 0.4, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 160, f1: 700, dur: 0.44, peak: 0.06, q: 0.8 }] },
    priority: 3,
  },
  noon_high: {
    release: { samples: [{ family: 'metal', gain: 0.6, rate: 0.6 }, { family: 'step_dirt', gain: 0.8, rate: 0.6 }], synth: [{ k: 'bell', midi: 50, dur: 1.6, peak: 0.08 }, { k: 'bell', midi: 57, dur: 1.4, peak: 0.05, at: 0.05 }, { k: 'sub', f0: 60, f1: 48, dur: 0.8, peak: 0.16 }] },
    priority: 5,
  },
  noon_out: {
    release: { synth: [{ k: 'whoosh', f0: 900, f1: 120, dur: 0.9, peak: 0.1, q: 0.4 }, { k: 'bell', midi: 45, dur: 1.2, peak: 0.05 }] },
    priority: 4,
  },
  // The katana's.
  winteredge: {
    release: { samples: [{ family: 'metal', gain: 0.25, rate: 1.5 }], synth: [{ k: 'whoosh', f0: 3000, f1: 1200, dur: 0.32, peak: 0.05, q: 0.6 }] },
    impact: { samples: [{ family: 'blade', gain: 0.6, rate: 1.15 }], synth: [{ k: 'bell', midi: 91, dur: 0.4, peak: 0.04 }] },
    priority: 4,
  },
  winteredge_cut: {
    release: { samples: [{ family: 'blade', gain: 0.7, rate: 1.05 }], synth: [{ k: 'whoosh', f0: 900, f1: 3400, dur: 0.16, peak: 0.14, q: 0.9 }, { k: 'crunch', f0: 3600, f1: 900, dur: 0.4, peak: 0.1, at: 0.05 }, { k: 'bell', midi: 88, dur: 0.8, peak: 0.05, at: 0.05 }] },
    priority: 5,
  },
  // #101 the Tide set: weight of water, then its hiss.
  riptide: {
    release: { samples: [{ family: 'slime', gain: 0.5, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 160, f1: 700, dur: 0.6, peak: 0.1, q: 0.5 }] },
    impact: { samples: [{ family: 'soft_heavy', gain: 0.7, rate: 0.8 }], synth: [{ k: 'splash', f0: 620, dur: 0.5, peak: 0.12 }] },
    priority: 4,
    weight: 'heavy',
  },
  riptide_run: {
    release: { samples: [{ family: 'sub_boom', gain: 0.5, rate: 0.9 }], synth: [{ k: 'whoosh', f0: 260, f1: 1500, dur: 1.7, peak: 0.16, q: 0.35 }, { k: 'whoosh', f0: 2400, f1: 3600, dur: 1.8, peak: 0.07, q: 0.4, at: 0.15 }, { k: 'sub', f0: 48, f1: 70, dur: 1.5, peak: 0.14 }] },
    priority: 5,
    weight: 'heavy',
  },
  riptide_break: {
    release: { synth: [{ k: 'splash', f0: 620, dur: 1.1, peak: 0.2 }, { k: 'whoosh', f0: 2600, f1: 500, dur: 1.4, peak: 0.1, q: 0.4 }, { k: 'sub', f0: 70, f1: 34, dur: 0.5, peak: 0.14 }] },
    priority: 4,
  },
  riptide_crash: {
    release: { samples: [{ family: 'soft_heavy', gain: 0.5, rate: 0.8 }], synth: [{ k: 'splash', f0: 620, dur: 0.7, peak: 0.16 }] },
    priority: 3,
  },
  waterprison: {
    release: { samples: [{ family: 'cloth', gain: 0.35, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 300, f1: 1100, dur: 0.4, peak: 0.06, q: 0.7 }] },
    impact: { samples: [{ family: 'slime', gain: 0.35, rate: 0.9 }] },
    priority: 3,
  },
  prison_gather: {
    release: { samples: [{ family: 'slime', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 240, f1: 1300, dur: 0.55, peak: 0.1, q: 0.8 }] },
    priority: 3,
  },
  prison_close: {
    release: { samples: [{ family: 'slime', gain: 0.8, rate: 0.55 }, { family: 'soft_heavy', gain: 0.6, rate: 0.7 }], synth: [{ k: 'sub', f0: 120, f1: 52, dur: 0.4, peak: 0.16 }, { k: 'splash', f0: 620, dur: 0.35, peak: 0.08 }] },
    priority: 4,
  },
  prison_burst: {
    release: { samples: [{ family: 'soft_heavy', gain: 0.7, rate: 1 }], synth: [{ k: 'splash', f0: 620, dur: 0.9, peak: 0.2 }, { k: 'sub', f0: 90, f1: 38, dur: 0.35, peak: 0.12 }] },
    priority: 4,
  },
  prison_shock: {
    release: { samples: [{ family: 'laser_large', gain: 0.5, rate: 1.3 }, { family: 'boom', gain: 0.6, rate: 1.2, at: 0.05 }], synth: [{ k: 'crunch', f0: 6400, f1: 700, dur: 0.5, peak: 0.12 }, { k: 'splash', f0: 620, dur: 0.9, peak: 0.16, at: 0.08 }] },
    priority: 5,
    weight: 'heavy',
  },
  prison_freeze: {
    release: { samples: [{ family: 'glass', gain: 0.4, rate: 1.6 }, { family: 'creak', gain: 0.6, rate: 1.4 }, { family: 'stone', gain: 0.4, rate: 1.6, at: 0.14 }] },
    priority: 4,
  },
  prison_shatter: {
    release: { samples: [{ family: 'glass', gain: 0.9, rate: 0.8 }, { family: 'glass', gain: 0.6, rate: 1.2, at: 0.05 }, { family: 'stone', gain: 0.7, rate: 1.2 }], synth: [{ k: 'crunch', f0: 5200, f1: 900, dur: 0.5, peak: 0.12 }, { k: 'sub', f0: 96, f1: 40, dur: 0.4, peak: 0.18 }] },
    priority: 5,
    weight: 'heavy',
  },
  rainfall: {
    release: { samples: [{ family: 'field', gain: 0.35, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 500, f1: 200, dur: 0.9, peak: 0.06, q: 0.5 }] },
    priority: 3,
  },
  rainfall_fall: {
    release: { samples: [{ family: 'boom', gain: 0.25, rate: 0.5 }], synth: [{ k: 'whoosh', f0: 3400, f1: 4600, dur: 6.4, peak: 0.055, q: 0.3, at: 0.6 }, { k: 'crunch', f0: 7600, f1: 6200, dur: 6.2, peak: 0.02, at: 0.7 }] },
    priority: 3,
  },
  // #101 the Frost set: glass and creaking weight.
  icespears: {
    release: { samples: [{ family: 'cloth', gain: 0.5, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 700, f1: 1900, dur: 0.4, peak: 0.07, q: 0.8 }] },
    impact: { samples: [{ family: 'glass', gain: 0.35, rate: 1.4 }, { family: 'punch', gain: 0.45, rate: 1.1 }] },
    priority: 4,
  },
  icespears_form: {
    release: { samples: [{ family: 'glass', gain: 0.22, rate: 2 }, { family: 'creak', gain: 0.2, rate: 2 }], synth: [{ k: 'bell', midi: 93, dur: 0.4, peak: 0.018 }] },
    priority: 2,
  },
  icespears_throw: {
    release: { synth: [{ k: 'whoosh', f0: 900, f1: 3200, dur: 0.24, peak: 0.11, q: 1 }] },
    priority: 3,
  },
  icespears_stick: {
    release: { samples: [{ family: 'stone', gain: 0.4, rate: 1.6 }, { family: 'glass', gain: 0.4, rate: 1.3 }], synth: [{ k: 'crunch', f0: 4200, f1: 900, dur: 0.14, peak: 0.07 }] },
    priority: 3,
  },
  glacier: {
    release: { samples: [{ family: 'creak', gain: 0.5, rate: 0.8 }], synth: [{ k: 'sub', f0: 46, f1: 74, dur: 0.6, peak: 0.12 }] },
    impact: { samples: [{ family: 'punch_heavy', gain: 0.6, rate: 0.9 }, { family: 'glass', gain: 0.4, rate: 0.9 }] },
    priority: 4,
    weight: 'heavy',
  },
  glacier_rise: {
    release: { samples: [{ family: 'stone', gain: 0.8, rate: 0.8 }, { family: 'creak', gain: 0.8, rate: 0.7, at: 0.08 }, { family: 'glass', gain: 0.5, rate: 0.8, at: 0.14 }, { family: 'stone', gain: 0.6, rate: 1.1, at: 0.28 }], synth: [{ k: 'sub', f0: 58, f1: 104, dur: 0.5, peak: 0.18 }, { k: 'crunch', f0: 3600, f1: 700, dur: 0.6, peak: 0.08 }] },
    tail: { samples: [{ family: 'creak', gain: 0.35, rate: 1.1, at: 0.6 }] },
    priority: 5,
    weight: 'heavy',
  },
  glacier_burst: {
    release: { samples: [{ family: 'glass', gain: 1, rate: 0.7 }, { family: 'stone', gain: 0.8, rate: 1 }, { family: 'glass', gain: 0.7, rate: 1.1, at: 0.07 }, { family: 'glass', gain: 0.4, rate: 1.5, at: 0.2 }], synth: [{ k: 'sub', f0: 92, f1: 34, dur: 0.45, peak: 0.2 }, { k: 'crunch', f0: 5600, f1: 800, dur: 0.5, peak: 0.12 }] },
    priority: 5,
    weight: 'heavy',
  },
  rally: {
    release: { samples: [{ family: 'blade', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 300, f1: 1200, dur: 0.36, peak: 0.05, q: 0.9 }] },
    priority: 3,
  },
  rally_light: {
    release: { samples: [{ family: 'bell', gain: 0.5, rate: 1.1 }], synth: [{ k: 'bell', midi: 69, dur: 1.8, peak: 0.05 }, { k: 'bell', midi: 76, dur: 1.6, peak: 0.04, at: 0.06 }, { k: 'bell', midi: 81, dur: 1.4, peak: 0.035, at: 0.12 }] },
    priority: 4,
  },
  gravity_launch: {
    release: { samples: [{ family: 'thruster', gain: 0.8, rate: 0.6 }, { family: 'stone', gain: 0.7, rate: 0.6 }], synth: [{ k: 'whoosh', f0: 160, f1: 1800, dur: 0.7, peak: 0.14, q: 0.8 }] },
    impact: { samples: [{ family: 'boom', gain: 1 }, { family: 'stone', gain: 0.8, rate: 0.8 }, { family: 'wood_heavy', gain: 0.6 }], synth: [{ k: 'sub', f0: 80, f1: 26, dur: 1.2, peak: 0.24 }] },
    tail: { samples: [{ family: 'stone', gain: 0.4, rate: 1.1, at: 0.2 }], synth: [{ k: 'crunch', f0: 900, f1: 120, dur: 1.4, peak: 0.06 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  ultimate: {
    // The cut-in stinger: a struck choir of bells over a sub drop.
    release: {
      samples: [{ family: 'bell', gain: 0.8, rate: 0.75 }, { family: 'ui_chime', gain: 0.5, rate: 0.6 }],
      synth: [{ k: 'bell', midi: 67, dur: 1.4, peak: 0.07 }, { k: 'bell', midi: 71, dur: 1.4, peak: 0.06 }, { k: 'bell', midi: 74, dur: 1.4, peak: 0.06 }, { k: 'sub', f0: 110, f1: 30, dur: 1.3, peak: 0.26 }],
    },
    priority: 6,
  },
  sanctum: {
    release: { samples: [{ family: 'glass', gain: 0.6, rate: 0.5 }, { family: 'sub_boom', gain: 0.8 }], synth: [{ k: 'sub', f0: 60, f1: 30, dur: 2.4, peak: 0.22 }, { k: 'whoosh', f0: 120, f1: 1400, dur: 1.6, peak: 0.1, q: 0.5 }] },
    tail: { synth: [{ k: 'bell', midi: 55, dur: 3, peak: 0.05 }] },
    priority: 6,
    weight: 'cataclysm',
  },
  sanctum_shatter: {
    release: { samples: [{ family: 'glass', gain: 1, rate: 0.8 }, { family: 'glass', gain: 0.7, rate: 1.2 }], synth: [{ k: 'crunch', f0: 5200, f1: 900, dur: 1.2, peak: 0.08 }, { k: 'whoosh', f0: 4000, f1: 300, dur: 1.4, peak: 0.08, q: 1 }] },
    priority: 5,
  },
  requiem: {
    release: { samples: [{ family: 'blade', gain: 0.8, rate: 0.8 }, { family: 'bell', gain: 0.5, rate: 1.2 }], synth: [{ k: 'whoosh', f0: 5200, f1: 700, dur: 2.8, peak: 0.08, q: 1.6 }] },
    impact: { samples: [{ family: 'blade', gain: 0.6, rate: 1.1 }, { family: 'stone', gain: 0.4 }], synth: [{ k: 'zap', wave: 'sine', f0: 3000, f1: 900, dur: 0.1, peak: 0.03 }] },
    priority: 4,
  },
  requiem_detonate: {
    release: { samples: [{ family: 'boom', gain: 1, rate: 1.1 }, { family: 'sub_boom', gain: 0.7 }], synth: [{ k: 'crunch', f0: 1800, f1: 160, dur: 0.6, peak: 0.08 }] },
    tail: { synth: [{ k: 'sub', f0: 70, f1: 25, dur: 1.6, peak: 0.2 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  clash: {
    release: { samples: [{ family: 'laser_large', gain: 0.6, rate: 0.5 }, { family: 'thruster', gain: 0.5, rate: 0.6 }], synth: [{ k: 'zap', wave: 'sawtooth', f0: 90, f1: 140, dur: 1.2, peak: 0.06, drive: true }] },
    impact: { samples: [{ family: 'boom', gain: 0.6, rate: 1.3 }], synth: [{ k: 'crunch', f0: 3000, f1: 500, dur: 0.3, peak: 0.06 }] },
    priority: 5,
    weight: 'heavy',
  },
  honoikazuchi: {
    release: {
      samples: [{ family: 'laser_large', gain: 0.6, rate: 1.3 }, { family: 'thruster', gain: 0.4, rate: 1.5 }],
      synth: [{ k: 'crunch', f0: 5000, f1: 700, dur: 0.5, peak: 0.13 }, { k: 'zap', wave: 'sawtooth', f0: 1600, f1: 90, dur: 0.6, peak: 0.05, drive: true }],
    },
    impact: {
      samples: [{ family: 'boom', gain: 1 }, { family: 'sub_boom', gain: 1 }],
      synth: [{ k: 'sub', f0: 60, f1: 24, dur: 1.4, peak: 0.3 }, { k: 'crunch', f0: 2400, f1: 120, dur: 1.4, peak: 0.12 }],
    },
    tail: { synth: [{ k: 'crunch', f0: 220, f1: 40, dur: 3, peak: 0.08, at: 0.1 }] },
    priority: 5,
    weight: 'cataclysm',
  },
  // ---- verbs ------------------------------------------------------------------
  dash: {
    release: { samples: [{ family: 'cloth', gain: 0.55 }], synth: [{ k: 'whoosh', f0: 280, f1: 2200, dur: 0.32, peak: 0.08, q: 0.9 }] },
    priority: 1,
  },
  dodge: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 1.2 }], synth: [{ k: 'whoosh', f0: 1800, f1: 300, dur: 0.28, peak: 0.08, q: 1 }] },
    priority: 2,
  },
  // #65: the clang of a timed parry; the chime of a rune pane meeting something.
  'parry:arcane': {
    release: {
      samples: [{ family: 'glass', gain: 0.55, rate: 1.3 }, { family: 'ui_chime', gain: 0.5, rate: 0.9 }],
      synth: [{ k: 'bell', midi: 91, dur: 0.9, peak: 0.07 }, { k: 'bell', midi: 98, dur: 0.6, peak: 0.04, at: 0.03 }, { k: 'sub', f0: 180, f1: 70, dur: 0.25, peak: 0.08 }],
    },
    priority: 4,
  },
  'parry:shield': {
    release: { samples: [{ family: 'metal', gain: 1 }, { family: 'punch_heavy', gain: 0.6 }], synth: [{ k: 'sub', f0: 120, f1: 45, dur: 0.3, peak: 0.16 }, { k: 'crunch', f0: 2400, f1: 500, dur: 0.12, peak: 0.05 }] },
    priority: 4,
  },
  // #97: a parry's own cast cue is just the blade coming up; the ring above is the reward.
  'parry:ring': {
    release: { samples: [{ family: 'metal', gain: 0.9 }, { family: 'bell', gain: 0.35, rate: 1.4 }], synth: [{ k: 'sub', f0: 140, f1: 60, dur: 0.2, peak: 0.1 }] },
    priority: 4,
  },
  parry: {
    release: { samples: [{ family: 'blade', gain: 0.45, rate: 1.6 }, { family: 'cloth', gain: 0.4, rate: 1.2 }] },
    priority: 3,
  },
  // #104: glass and bells; nothing of wood or stone.
  mirror: {
    release: {
      samples: [{ family: 'ui_chime', gain: 0.35, rate: 1.5 }],
      synth: [{ k: 'bell', midi: 84, dur: 0.9, peak: 0.045 }, { k: 'bell', midi: 91, dur: 0.8, peak: 0.035, at: 0.035 }, { k: 'bell', midi: 96, dur: 0.7, peak: 0.028, at: 0.07 }, { k: 'whoosh', f0: 2400, f1: 7200, dur: 0.3, peak: 0.022, q: 2 }],
    },
    priority: 3,
  },
  mirror_ring: {
    release: {
      samples: [{ family: 'bell', gain: 0.6, rate: 1.7 }, { family: 'glass', gain: 0.25, rate: 1.9 }],
      synth: [{ k: 'bell', midi: 88, dur: 1.3, peak: 0.08 }, { k: 'bell', midi: 95, dur: 1.1, peak: 0.05, at: 0.02 }, { k: 'bell', midi: 100, dur: 0.9, peak: 0.03, at: 0.06 }, { k: 'sub', f0: 190, f1: 80, dur: 0.2, peak: 0.07 }],
    },
    priority: 4,
  },
  mirror_break: {
    release: {
      samples: [{ family: 'glass', gain: 0.28, rate: 2.1 }],
      synth: [{ k: 'bell', midi: 103, dur: 0.5, peak: 0.03 }, { k: 'bell', midi: 98, dur: 0.6, peak: 0.028, at: 0.05 }, { k: 'bell', midi: 93, dur: 0.8, peak: 0.024, at: 0.11 }, { k: 'whoosh', f0: 7000, f1: 2200, dur: 0.5, peak: 0.018, q: 2.4 }],
    },
    priority: 3,
  },
  // #104: the new defences.
  lattice: { release: { samples: [{ family: 'cloth', gain: 0.35, rate: 1.1 }], synth: [{ k: 'whoosh', f0: 600, f1: 3200, dur: 0.3, peak: 0.04, q: 1.4 }] }, priority: 3 },
  cloister: { release: { samples: [{ family: 'cloth', gain: 0.35, rate: 1 }], synth: [{ k: 'whoosh', f0: 500, f1: 2600, dur: 0.34, peak: 0.04, q: 1.4 }] }, priority: 3 },
  ward_rise: {
    release: { samples: [{ family: 'ui_chime', gain: 0.4, rate: 1.2 }], synth: [{ k: 'bell', midi: 72, dur: 1.6, peak: 0.05 }, { k: 'bell', midi: 79, dur: 1.5, peak: 0.045, at: 0.05 }, { k: 'bell', midi: 84, dur: 1.4, peak: 0.04, at: 0.1 }, { k: 'bell', midi: 91, dur: 1.3, peak: 0.035, at: 0.16 }, { k: 'sub', f0: 70, f1: 110, dur: 0.5, peak: 0.08 }] },
    priority: 4,
  },
  ward_hit: { release: { samples: [{ family: 'bell', gain: 0.4, rate: 1.9 }], synth: [{ k: 'bell', midi: 93, dur: 0.9, peak: 0.06 }, { k: 'bell', midi: 100, dur: 0.7, peak: 0.03, at: 0.02 }, { k: 'sub', f0: 170, f1: 80, dur: 0.16, peak: 0.06 }] }, priority: 3 },
  ward_crack: {
    release: { samples: [{ family: 'glass', gain: 0.5, rate: 1.7 }, { family: 'bell', gain: 0.35, rate: 1.5 }], synth: [{ k: 'bell', midi: 96, dur: 0.8, peak: 0.06 }, { k: 'bell', midi: 90, dur: 0.9, peak: 0.05, at: 0.03 }, { k: 'bell', midi: 85, dur: 1, peak: 0.035, at: 0.08 }, { k: 'sub', f0: 130, f1: 50, dur: 0.25, peak: 0.1 }] },
    priority: 4,
  },
  ward_break: {
    release: { samples: [{ family: 'glass', gain: 0.35, rate: 1.9 }], synth: [{ k: 'bell', midi: 98, dur: 0.7, peak: 0.04 }, { k: 'bell', midi: 93, dur: 0.8, peak: 0.036, at: 0.07 }, { k: 'bell', midi: 86, dur: 1, peak: 0.032, at: 0.15 }, { k: 'bell', midi: 79, dur: 1.3, peak: 0.028, at: 0.24 }, { k: 'whoosh', f0: 6000, f1: 1400, dur: 0.8, peak: 0.022, q: 1.8 }] },
    priority: 4,
  },
  ward_shock: { release: { samples: [{ family: 'laser_small', gain: 0.4, rate: 1.5 }], synth: [{ k: 'crunch', f0: 5200, f1: 900, dur: 0.22, peak: 0.08 }, { k: 'zap', wave: 'sawtooth', f0: 1900, f1: 160, dur: 0.24, peak: 0.04, drive: true }] }, priority: 4 },
  veil: { release: WATER_RELEASE(0.9, 1), priority: 3 },
  veil_rise: { release: { samples: [{ family: 'slime', gain: 0.25, rate: 0.8 }], synth: [{ k: 'splash', f0: 700, dur: 0.9, peak: 0.12 }, { k: 'whoosh', f0: 400, f1: 2600, dur: 0.6, peak: 0.07, q: 0.8 }, { k: 'bell', midi: 76, dur: 1.4, peak: 0.03, at: 0.1 }] }, tail: { synth: [{ k: 'whoosh', f0: 3200, f1: 2400, dur: 2.4, peak: 0.02, q: 0.6 }] }, priority: 4 },
  veil_through: { release: { samples: [{ family: 'slime', gain: 0.2, rate: 1.5 }], synth: [{ k: 'splash', f0: 1000, dur: 0.4, peak: 0.12 }] }, priority: 3 },
  rime: { release: { samples: [{ family: 'blade', gain: 0.4, rate: 1.4 }, { family: 'glass', gain: 0.3, rate: 1.1 }], synth: [{ k: 'bell', midi: 83, dur: 1.2, peak: 0.045, at: 0.02 }, { k: 'bell', midi: 90, dur: 1, peak: 0.035, at: 0.07 }, { k: 'whoosh', f0: 5200, f1: 1800, dur: 0.5, peak: 0.03, q: 1.6 }] }, impact: { samples: [{ family: 'glass', gain: 0.5, rate: 1.3 }] }, priority: 3 },
  rime_hit: { release: { samples: [{ family: 'glass', gain: 0.7, rate: 1 }, { family: 'metal', gain: 0.4, rate: 1.3 }], synth: [{ k: 'crunch', f0: 4800, f1: 1400, dur: 0.24, peak: 0.07 }, { k: 'bell', midi: 86, dur: 1.1, peak: 0.05 }, { k: 'sub', f0: 140, f1: 55, dur: 0.24, peak: 0.12 }] }, priority: 4 },
  galewheel: { release: { samples: [{ family: 'cloth', gain: 0.6, rate: 0.7 }], synth: [{ k: 'whoosh', f0: 260, f1: 1500, dur: 0.7, peak: 0.12, q: 0.7 }, { k: 'whoosh', f0: 900, f1: 420, dur: 2.6, peak: 0.05, q: 1.2, at: 0.4 }] }, impact: { samples: [{ family: 'cloth', gain: 0.4, rate: 1.2 }] }, priority: 3 },
  wheel_turn: { release: { samples: [{ family: 'cloth', gain: 0.5, rate: 1.4 }], synth: [{ k: 'whoosh', f0: 700, f1: 3800, dur: 0.3, peak: 0.11, q: 1.1 }] }, priority: 3 },
  tower: {
    release: { samples: [{ family: 'cloth', gain: 0.6, rate: 0.8 }] },
    priority: 2,
  },
  tower_set: {
    release: { samples: [{ family: 'metal', gain: 0.45, rate: 0.65 }, { family: 'soft_heavy', gain: 0.5, rate: 0.9 }], synth: [{ k: 'sub', f0: 90, f1: 45, dur: 0.22, peak: 0.1 }, { k: 'bell', midi: 60, dur: 1.8, peak: 0.05 }, { k: 'bell', midi: 67, dur: 1.6, peak: 0.04, at: 0.05 }, { k: 'bell', midi: 76, dur: 1.4, peak: 0.028, at: 0.1 }] },
    priority: 3,
  },
  tower_block: {
    release: { samples: [{ family: 'metal', gain: 1, rate: 0.75 }, { family: 'punch_heavy', gain: 0.6 }], synth: [{ k: 'sub', f0: 105, f1: 40, dur: 0.3, peak: 0.16 }, { k: 'bell', midi: 67, dur: 1.4, peak: 0.06 }, { k: 'bell', midi: 79, dur: 1, peak: 0.035, at: 0.02 }] },
    priority: 4,
  },
  launcher: {
    release: { samples: [{ family: 'punch_heavy', gain: 0.7 }], synth: [{ k: 'whoosh', f0: 300, f1: 2800, dur: 0.4, peak: 0.08, q: 1 }] },
    priority: 3,
  },
  slam: {
    release: { samples: [{ family: 'stone', gain: 0.8 }, { family: 'punch_heavy', gain: 0.7 }], synth: [{ k: 'sub', f0: 70, f1: 30, dur: 0.7, peak: 0.22 }] },
    priority: 3,
  },
  jump: { release: { samples: [{ family: 'cloth', gain: 0.3, rate: 0.9 }], synth: [{ k: 'whoosh', f0: 340, f1: 780, dur: 0.2, peak: 0.04 }] }, priority: 0 },
  land: { release: { samples: [{ family: 'step_dirt', gain: 0.5, rate: 0.8 }], synth: [{ k: 'sub', f0: 110, f1: 50, dur: 0.15, peak: 0.06 }] }, priority: 0 },
  // ---- world and enemies ---------------------------------------------------------
  'destroy:wood': { release: { samples: [{ family: 'wood_heavy', gain: 0.8 }, { family: 'wood_crack', gain: 0.6, at: 0.05 }] }, priority: 2 },
  'destroy:stone': { release: { samples: [{ family: 'stone', gain: 0.8 }], synth: [{ k: 'crunch', f0: 600, f1: 90, dur: 0.9, peak: 0.07 }] }, priority: 2 },
  'destroy:creak': { release: { samples: [{ family: 'creak', gain: 0.7 }] }, priority: 2 },
  'destroy:collapse': { release: { samples: [{ family: 'wood_heavy', gain: 0.9, rate: 0.8 }, { family: 'stone', gain: 0.6, rate: 0.7, at: 0.1 }], synth: [{ k: 'crunch', f0: 400, f1: 60, dur: 1.8, peak: 0.1 }, { k: 'sub', f0: 60, f1: 28, dur: 1, peak: 0.14 }] }, priority: 3 },
  'enemy:hit': { release: { samples: [{ family: 'punch', gain: 0.55 }] }, priority: 1 },
  'enemy:tell': { release: { samples: [{ family: 'blade', gain: 0.45, rate: 0.7 }], synth: [{ k: 'zap', wave: 'triangle', f0: 300, f1: 600, dur: 0.25, peak: 0.03 }] }, priority: 3 },
  'enemy:death': { release: { samples: [{ family: 'soft_heavy', gain: 0.5, rate: 0.8 }], synth: [{ k: 'whoosh', f0: 1200, f1: 200, dur: 0.8, peak: 0.05, q: 0.6 }, { k: 'bell', midi: 74, dur: 1, peak: 0.03, at: 0.25 }] }, priority: 2 },
  'step:grass': { release: { samples: [{ family: 'step_grass', gain: 0.32 }] }, priority: 0 },
  'step:stone': { release: { samples: [{ family: 'step_stone', gain: 0.3 }] }, priority: 0 },
  'step:dirt': { release: { samples: [{ family: 'step_dirt', gain: 0.3 }] }, priority: 0 },
  'step:wood': { release: { samples: [{ family: 'step_wood', gain: 0.32 }] }, priority: 0 },
  'ui:ready': { release: { samples: [{ family: 'ui_chime', gain: 0.25 }] }, priority: 0 },
  'ui:denied': { release: { samples: [{ family: 'ui_error', gain: 0.3 }], synth: [{ k: 'sub', f0: 90, f1: 60, dur: 0.12, peak: 0.05 }] }, priority: 0 },
};
for (let i = 0; i < TIDAL.length; i++) CUES[`tidal:${i}`] = TIDAL[i];

/** Every cue an ability can raise (the audition list). */
export const CUE_IDS = Object.keys(CUES);

/**
 * Map a cast/hit source to a cue id: `tidal3` → `tidal:3`, `basic` → per class,
 * a charged Zoltraak/Thunder by charge.
 */
export function resolveCue(source: string, classId: string, charge = 0): string | null {
  if (source === 'basic') return `basic:${classId}`;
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

export type FootSurface = 'grass' | 'stone' | 'dirt' | 'wood';

/** Footstep surface from where the hero stands (pure, tested). */
export function footSurface(region: string, onDeck: boolean, training: boolean): FootSurface {
  if (onDeck) return 'wood';
  if (training) return 'dirt';
  if (region === 'mountains' || region === 'sundered-spires') return 'stone';
  if (region === 'pale-steppe' || region === 'emberwick') return 'dirt';
  return 'grass';
}
