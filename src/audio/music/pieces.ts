import type { MoodId } from '../../world/anime/moods';
import type { Instrument } from './Sampler';

/**
 * The music of the places (#134): one composed piece each, with its own key,
 * metre, tempo and instruments round a soft old upright piano.
 *
 * Melodies are written `note/beats`, a length holds until the next one, `-`
 * is a rest and `|` a bar line. The left hand has one voicing per bar, played
 * through the piece's figure. All of this is pure; `Music.ts` plays it.
 */
export type SectionId = 'A' | 'B' | 'C';

/** A figure note: which note of the voicing, on which beat, for how long, how loud. */
type Figure = ReadonlyArray<readonly [index: number, beat: number, beats: number, loud: number]>;

interface Section {
  melody: string;
  /** One voicing per bar, low to high. */
  left: string[];
}

/** One pass through a section: who sings, who accompanies, what lies under it. */
export interface Pass {
  play: SectionId;
  lead?: Instrument;
  /** The lead's octave shift. */
  up?: number;
  comp?: Instrument;
  pad?: Instrument;
  /** Every other bar a high answer on this instrument. */
  sparkle?: Instrument;
  loud?: number;
}

/** A finished recording that takes its turn with the written performances. */
export interface Take {
  title: string;
  /** In public/assets/audio/music. */
  file: string;
  seconds: number;
  /** Against the written piece's loudness. */
  gain: number;
  /** The hours it is for (#138). */
  when: 'day' | 'evening';
}

export interface Piece {
  title: string;
  /** Tonic (0 = C) and beats per minute, for the checks and the curious. */
  tonic: number;
  bpm: number;
  beats: number;
  /** Low-pass over the piano: how much felt is on the hammers (Hz). */
  felt: number;
  /** Sends: the hall, and an echo with its delay in beats. */
  hall: number;
  echo: number;
  echoBeats: number;
  level: number;
  /** How freely time is taken (seconds of wander per note). */
  loose: number;
  figure: Figure;
  sections: Partial<Record<SectionId, Section>>;
  /** Performances; no two in a row are the same. */
  forms: Pass[][];
  /** Seconds of nature alone between performances. */
  rest: [number, number];
  /** Recordings (#144). The written performances then belong to the evening, by turns with its recording. */
  takes?: readonly Take[];
}

/**
 * What to play next: 0… a written form, and after those the recordings of
 * this hour. A place opens with a recording if it has one, else with its first
 * form; nothing comes twice in a row unless it is all there is.
 */
export function choose(piece: Piece, last: number, rnd: () => number, evening = false): number {
  const { forms, takes = [] } = piece;
  const mine = takes.flatMap((t, i) => ((t.when === 'evening') === evening ? [forms.length + i] : []));
  if (last < 0) return mine[0] ?? 0;
  const written = takes.length && !evening ? [] : forms.map((_, i) => i);
  const all = [...written, ...mine];
  if (all.length === 1) return all[0];
  // By turns: after a written one the recording, after that a written one.
  if (mine.length && last < forms.length) return mine[Math.floor(rnd() * mine.length)];
  const rest = (mine.length ? written : all).filter((i) => i !== last);
  return rest[Math.floor(rnd() * rest.length)];
}

export const PIECES: Record<MoodId, Piece | null> = {
  /** The Beach: barefoot, a strumstick over marimba, no hurry. */
  beach: {
    title: 'Salt and Sunlight',
    tonic: 2, bpm: 112, beats: 4, felt: 3600, hall: 0.35, echo: 0, echoBeats: 1, level: 1.5, loose: 0.014,
    figure: [[0, 0, 2, 1], [1, 1, 1, 0.6], [2, 1.5, 1, 0.55], [3, 2, 1.5, 0.7], [2, 3, 1, 0.55], [1, 3.5, 0.5, 0.5]],
    sections: {
      A: {
        melody: 'f#5/1.5 e5/0.5 d5/1 a4 | b4/3 d5/1 | e5/1.5 f#5/0.5 g5/1 e5 | f#5/4 | a5/1.5 g5/0.5 f#5/1 d5 | e5/2 b4/1 d5 | c#5/1.5 d5/0.5 e5/1 c#5 | d5/4',
        left: ['d3 a3 d4 f#4', 'g2 d3 b3 d4', 'a2 e3 c#4 g4', 'd3 a3 d4 f#4', 'b2 f#3 b3 d4', 'g2 e3 b3 d4', 'a2 e3 g3 c#4', 'd3 a3 d4 f#4'],
      },
      B: {
        melody: 'b4/1 d5 g5 f#5 | e5/3 d5/1 | f#5/1 a5 g5/1.5 f#5/0.5 | f#5/1 e5/3 | g5/1 f#5 e5 d5 | c#5/2 a4 | b4/1 d5 e5/1.5 f#5/0.5 | e5/4',
        left: ['g2 d3 b3 d4', 'a2 e3 c#4 e4', 'd3 a3 d4 f#4', 'c#3 a3 c#4 e4', 'b2 g3 b3 d4', 'f#2 c#3 a3 c#4', 'b2 e3 g3 d4', 'a2 e3 a3 c#4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'strum', comp: 'marimba' }, { play: 'B', lead: 'strum', comp: 'marimba', loud: 1.1 }, { play: 'A', lead: 'piano', comp: 'marimba' }],
      [{ play: 'A', lead: 'marimba', comp: 'strum' }, { play: 'B', lead: 'recorder', comp: 'strum' }, { play: 'A', lead: 'strum', comp: 'marimba', loud: 0.9 }],
      [{ play: 'B', lead: 'piano', comp: 'strum' }, { play: 'A', lead: 'strum', comp: 'marimba' }, { play: 'B', lead: 'strum', comp: 'marimba', loud: 0.85 }],
    ],
    rest: [20, 44],
    // The owner's choice (2026-12-24): the first by day, the lullaby and the written tune when the sun goes down.
    takes: [
      { title: 'Barefoot', file: 'beach_barefoot', seconds: 74.5, gain: 1.12, when: 'day' },
      { title: 'Low Tide Lullaby', file: 'beach_lullaby', seconds: 74.5, gain: 1.24, when: 'evening' },
    ],
  },

  /** Halo Fields: a morning in 6/8, piano and harp. */
  skyfall: {
    title: 'First Light',
    tonic: 7, bpm: 176, beats: 6, felt: 3400, hall: 0.5, echo: 0, echoBeats: 3, level: 1, loose: 0.012,
    figure: [[0, 0, 5, 1], [1, 1, 3, 0.6], [2, 2, 3, 0.66], [3, 3, 3, 0.8], [2, 4, 2, 0.6], [1, 5, 2, 0.55]],
    sections: {
      A: {
        melody: 'd5/3 b4/1 d5 g5 | f#5/3 d5 | e5/2 d5/1 b4/3 | -/3 g4/1 a4 b4 | d5/3 g5/2 a5/1 | b5/2 a5/1 g5/3 | e5/2 g5/1 e5/2 d5/1 | d5/6',
        left: ['g2 d3 g3 b3', 'f#2 d3 a3 d4', 'e2 b2 g3 d4', 'c3 g3 b3 e4', 'b2 g3 b3 d4', 'c3 g3 c4 e4', 'a2 e3 g3 c4', 'd3 g3 a3 d4'],
      },
      B: {
        melody: 'g5/3 b5 | a5/2 f#5/1 d5/3 | e5/2 f#5/1 g5/3 | d5/6 | c5/2 d5/1 e5/3 | d5/2 e5/1 f#5/3 | g5/2 a5/1 b5/2 a5/1 | a5/6',
        left: ['e2 b2 g3 b3', 'd2 a2 f#3 a3', 'c3 g3 b3 e4', 'b2 g3 b3 d4', 'a2 e3 g3 c4', 'b2 f#3 a3 d4', 'c3 g3 c4 e4', 'd3 a3 c4 f#4'],
      },
      C: {
        melody: 'b5/6 | g5/3 d5 | c5/2 b4/1 a4/3 | b4/6 | e5/3 g5 | d5/3 b4 | a4/2 g4/1 a4/3 | g4/6',
        left: ['c3 g3 b3 e4', 'b2 g3 b3 d4', 'a2 e3 b3 c4', 'g2 d3 b3 d4', 'c3 g3 c4 e4', 'g2 d3 g3 b3', 'd3 a3 c4 f#4', 'g2 d3 g3 b3'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'piano', comp: 'piano' }, { play: 'A', lead: 'piano', comp: 'harp', loud: 1.1 }, { play: 'B', lead: 'piano', comp: 'harp', loud: 1.15 }, { play: 'C', lead: 'piano', comp: 'piano', loud: 0.85 }],
      [{ play: 'C', lead: 'harp', comp: 'harp' }, { play: 'B', lead: 'piano', comp: 'piano' }, { play: 'A', lead: 'recorder', comp: 'harp' }, { play: 'C', lead: 'piano', comp: 'piano', loud: 0.8 }],
      [{ play: 'A', comp: 'harp' }, { play: 'B', lead: 'recorder', comp: 'harp' }, { play: 'A', lead: 'piano', comp: 'piano' }],
    ],
    rest: [22, 48],
  },

  /** Glasswater: spring, five-note melodies on a silk-stringed zither. */
  sakura: {
    title: 'Petals on the Water',
    tonic: 8, bpm: 69, beats: 4, felt: 2600, hall: 0.7, echo: 0.1, echoBeats: 1.5, level: 1.75, loose: 0.028,
    figure: [[0, 0, 4, 0.9], [1, 0.5, 3, 0.5], [2, 1, 3, 0.55], [3, 2, 2, 0.6]],
    sections: {
      A: {
        melody: 'eb5/2 f5/1 ab5 | c6/1.5 bb5/0.5 ab5/2 | f5/1 ab5 f5 eb5 | eb5/4 | c5/1 eb5 f5 ab5 | bb5/1.5 ab5/0.5 f5/2 | f5/1 eb5 c5 bb4 | ab4/4',
        left: ['ab2 eb3 bb3 c4', 'f2 c3 ab3 eb4', 'db3 ab3 c4 f4', 'eb3 ab3 bb3 eb4', 'c3 ab3 c4 eb4', 'db3 ab3 db4 f4', 'bb2 f3 ab3 db4', 'ab2 eb3 bb3 c4'],
      },
      B: {
        melody: 'f5/3 ab5/1 | ab5/1 bb5 c6/2 | eb6/2 c6/1 bb5 | bb5/4 | c6/1.5 bb5/0.5 ab5/1 f5 | ab5/2 f5/1 eb5 | f5/1 ab5 bb5 c6 | bb5/4',
        left: ['f2 c3 ab3 c4', 'db3 ab3 c4 f4', 'ab2 eb3 c4 eb4', 'eb3 bb3 db4 g4', 'f2 c3 ab3 eb4', 'db3 ab3 c4 f4', 'bb2 f3 ab3 db4', 'eb3 ab3 bb3 eb4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'tranh', comp: 'piano' }, { play: 'B', lead: 'recorder', comp: 'piano' }, { play: 'A', lead: 'tranh', comp: 'harp', loud: 0.9 }],
      [{ play: 'A', lead: 'piano', comp: 'piano' }, { play: 'B', lead: 'tranh', comp: 'piano' }, { play: 'A', lead: 'recorder', comp: 'piano', loud: 0.9 }],
      [{ play: 'B', lead: 'tranh' }, { play: 'A', lead: 'piano', comp: 'piano' }],
    ],
    rest: [20, 42],
  },

  /** Emberwick: a slow waltz by the fire, piano and mouth organ. */
  hearth: {
    title: 'Waltz for a Small Town',
    tonic: 5, bpm: 92, beats: 3, felt: 2100, hall: 0.22, echo: 0, echoBeats: 1, level: 1.1, loose: 0.018,
    figure: [[0, 0, 3, 1], [1, 1, 1, 0.5], [2, 1, 1, 0.5], [3, 1, 1, 0.5], [1, 2, 1, 0.42], [2, 2, 1, 0.42], [3, 2, 1, 0.42]],
    sections: {
      A: {
        melody: 'a4/1 c5 f5 | e5/2 c#5/1 | d5/1 f5 a5 | g5/2 eb5/1 | d5/1 f5 bb5 | a5/2 f5/1 | g5/1 f5 d5 | c5/3 | a4/1 c5 f5 | e5/2 c#5/1 | d5/1 f5 a5 | c6/2 a5/1 | bb5/1 a5 g5 | f5/2 db5/1 | g5/1 f5 e5 | f5/3',
        left: ['f2 a3 c4 f4', 'e2 g3 a3 c#4', 'd2 a3 d4 f4', 'c2 a3 c4 eb4', 'bb1 bb3 d4 f4', 'a1 a3 c4 f4', 'g1 bb3 d4 f4', 'c2 g3 bb3 e4', 'f2 a3 c4 f4', 'e2 g3 a3 c#4', 'd2 a3 d4 f4', 'c2 a3 d4 f4', 'bb1 bb3 d4 f4', 'bb1 bb3 db4 f4', 'c2 g3 bb3 e4', 'f2 a3 c4 f4'],
      },
      B: {
        melody: 'd5/2 f5/1 | c5/2 a4/1 | bb4/1 c5 d5 | a4/3 | d5/1 f5 bb5 | a5/2 g5/1 | f5/1 e5 d5 | c5/3',
        left: ['bb1 f3 bb3 d4', 'a1 f3 a3 c4', 'g1 g3 bb3 d4', 'f1 f3 a3 c4', 'bb1 bb3 d4 f4', 'a1 g3 a3 c#4', 'g1 g3 b3 f4', 'c2 g3 bb3 e4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'piano', comp: 'piano' }, { play: 'B', lead: 'harmonica', comp: 'piano' }, { play: 'A', lead: 'harmonica', comp: 'piano', loud: 0.95 }],
      [{ play: 'A', lead: 'harmonica', comp: 'piano' }, { play: 'B', lead: 'piano', comp: 'piano' }, { play: 'A', lead: 'piano', up: 12, comp: 'piano', loud: 0.85 }],
      [{ play: 'B', lead: 'piano', comp: 'piano' }, { play: 'A', lead: 'piano', comp: 'piano' }],
    ],
    rest: [18, 38],
  },

  /** Whisperwood: five beats to the bar, thumb piano going round, lights answering. */
  glowcap: {
    title: 'Where the Caps Glow',
    tonic: 1, bpm: 104, beats: 5, felt: 2400, hall: 0.8, echo: 0.42, echoBeats: 1.5, level: 1.3, loose: 0.01,
    figure: [[0, 0, 5, 0.9], [2, 0.5, 2, 0.6], [3, 1, 2, 0.7], [1, 2, 2, 0.6], [3, 2.5, 2, 0.62], [2, 3, 2, 0.6], [4, 4, 1, 0.72]],
    sections: {
      A: {
        melody: 'g#5/3 d#5/2 | e5/2 c#5/3 | d#5/3 g#5/2 | b4/5 | g#5/3 a#5/2 | b5/2 g#5/3 | d#6/3 c#6/2 | g#5/5',
        left: ['c#3 g#3 e4 g#4 d#5', 'f#2 f#3 e4 a#4 c#5', 'a2 e3 c#4 g#4 b4', 'e3 b3 e4 g#4 b4', 'c#3 g#3 e4 g#4 d#5', 'f#2 f#3 e4 a#4 c#5', 'a2 e3 c#4 g#4 d#5', 'g#2 d#3 b3 g#4 d#5'],
      },
      B: {
        melody: 'e5/2 g#5/3 | f#5/2 d#5/3 | e5/1 d#5 c#5/3 | g#4/5 | e5/2 c#6/3 | b5/2 f#5/3 | a#5/5 | -/5',
        left: ['a2 e3 c#4 e4 g#4', 'b2 f#3 d#4 f#4 a4', 'c#3 g#3 e4 g#4 b4', 'c#3 g#3 d#4 g#4 c#5', 'a2 e3 c#4 e4 b4', 'b2 f#3 d#4 f#4 c#5', 'f#2 c#3 a#3 e4 g#4', 'f#2 c#3 a#3 c#4 f#4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'piano', comp: 'kalimba', pad: 'bowed' }, { play: 'A', lead: 'chimes', comp: 'kalimba', sparkle: 'glock' }, { play: 'B', lead: 'piano', comp: 'kalimba', pad: 'bowed', sparkle: 'glock' }],
      [{ play: 'B', lead: 'chimes', up: 12, comp: 'kalimba', pad: 'bowed' }, { play: 'A', lead: 'piano', comp: 'kalimba', pad: 'bowed' }, { play: 'B', lead: 'chimes', comp: 'kalimba', loud: 0.85 }],
      [{ play: 'A', lead: 'chimes', comp: 'kalimba', sparkle: 'glock' }, { play: 'B', lead: 'piano', comp: 'kalimba', pad: 'bowed' }],
    ],
    rest: [16, 34],
  },

  /** Pale Steppe: almost no time at all; glass, bells and a few high piano notes. */
  aurora: {
    title: 'Under the Green Fire',
    tonic: 3, bpm: 46, beats: 4, felt: 5200, hall: 1.15, echo: 0.3, echoBeats: 1, level: 1.35, loose: 0.05,
    figure: [[0, 0, 4, 0.8], [2, 2, 3, 0.32]],
    sections: {
      A: {
        melody: 'bb5/3 gb5/1 | f5/4 | db5/1 gb5/3 | ab5/4 | bb5/2 db6 | eb6/3 bb5/1 | gb5/2 f5 | eb5/4',
        left: ['eb3 bb3 f4 gb4', 'b2 gb3 bb3 eb4', 'bb2 gb3 bb3 db4', 'db3 ab3 db4 eb4', 'eb3 bb3 f4 gb4', 'b2 gb3 bb3 eb4', 'ab2 eb3 gb3 b3', 'eb3 bb3 eb4 f4'],
      },
      B: {
        melody: 'eb5/4 | f5/2 ab5 | gb5/4 | -/4 | eb6/4 | db6/2 ab5 | bb5/4 | -/4',
        left: ['b2 gb3 bb3 eb4', 'db3 ab3 db4 f4', 'eb3 bb3 db4 gb4', 'eb3 bb3 f4 gb4', 'b2 gb3 bb3 eb4', 'db3 ab3 db4 f4', 'gb2 db3 bb3 db4', 'gb2 db3 ab3 db4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'piano', pad: 'glass' }, { play: 'B', lead: 'chimes', pad: 'glass', comp: 'piano' }],
      [{ play: 'B', lead: 'piano', up: 12, pad: 'glass' }, { play: 'A', lead: 'chimes', pad: 'glass', comp: 'piano' }],
      [{ play: 'A', lead: 'chimes', pad: 'glass' }, { play: 'B', lead: 'piano', pad: 'glass', comp: 'chimes' }],
    ],
    rest: [14, 30],
  },

  /** Above the clouds: long flute lines over a running harp and a far organ. */
  cloudsea: {
    title: 'Higher Than Birds',
    tonic: 10, bpm: 84, beats: 4, felt: 3600, hall: 0.95, echo: 0.12, echoBeats: 1, level: 1.8, loose: 0.01,
    figure: [[0, 0, 2, 1], [1, 0.5, 1, 0.6], [2, 1, 1, 0.65], [3, 1.5, 1, 0.75], [2, 2, 1, 0.6], [3, 2.5, 1, 0.65], [2, 3, 1, 0.6], [1, 3.5, 1, 0.55]],
    sections: {
      A: {
        melody: 'f5/3 bb5/1 | c6/2 g5/1 c6 | d6/3 c6/1 | a5/4 | g5/1 bb5 d6/2 | c6/1 bb5 f5/2 | g5/2 eb5/1 g5 | f5/4',
        left: ['bb2 f3 bb3 d4', 'bb2 g3 c4 e4', 'g2 d3 bb3 d4', 'a2 f3 a3 c4', 'eb3 bb3 d4 g4', 'd3 bb3 d4 f4', 'c3 g3 bb3 eb4', 'f2 c3 a3 eb4'],
      },
      B: {
        melody: 'd6/3 bb5/1 | eb6/2 d6/1 c6 | d6/2 a5 | bb5/4 | g5/1 a5 bb5 d6 | c6/3 bb5/1 | a5/2 c6 | bb5/4',
        left: ['g2 d3 bb3 d4', 'eb3 bb3 eb4 g4', 'f2 c3 a3 c4', 'bb2 f3 bb3 d4', 'eb3 bb3 d4 g4', 'f2 c3 g3 a3', 'f2 c3 a3 eb4', 'bb2 f3 c4 d4'],
      },
    },
    forms: [
      [{ play: 'A', lead: 'recorder', comp: 'harp', pad: 'organ' }, { play: 'B', lead: 'recorder', comp: 'harp', pad: 'organ', loud: 1.12 }, { play: 'A', lead: 'piano', comp: 'harp', loud: 0.9 }],
      [{ play: 'B', lead: 'piano', comp: 'harp', pad: 'organ' }, { play: 'A', lead: 'recorder', comp: 'harp', pad: 'organ' }, { play: 'B', lead: 'recorder', comp: 'piano', pad: 'organ' }],
    ],
    rest: [12, 26],
  },

  /** Training Grounds: quiet, so skills are heard. */
  grounds: null,
  /** The Bell Coast has the valley's piece until it gets one of its own (below). */
  coast: null,
  amber: null,
};
PIECES.coast = PIECES.skyfall;
// #299: until it has a piece of its own the glen borrows the wood's.
PIECES.amber = PIECES.glowcap;

const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** `f#5`, `eb4` → MIDI (c4 = 60). */
export function midi(name: string): number {
  const m = /^([a-g])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Not a note: ${name}`);
  return STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}

export interface MelodyNote {
  bar: number;
  beat: number;
  beats: number;
  /** null: a rest. */
  note: number | null;
}

/** Read a melody. Every bar must fill its measure. */
export function readMelody(text: string, beats: number): MelodyNote[] {
  const out: MelodyNote[] = [];
  let long = 1;
  text.split('|').forEach((bar, b) => {
    let at = 0;
    for (const token of bar.trim().split(/\s+/)) {
      const [name, len] = token.split('/');
      if (len) long = Number(len);
      out.push({ bar: b, beat: at, beats: long, note: name === '-' ? null : midi(name) });
      at += long;
    }
    if (Math.abs(at - beats) > 1e-6) throw new Error(`Bar ${b + 1} of "${text.slice(0, 24)}…" has ${at} beats, not ${beats}`);
  });
  return out;
}

export interface Note {
  /** Seconds from the start. */
  at: number;
  seconds: number;
  note: number;
  /** 0–1. */
  loud: number;
  by: Instrument;
  role: 'lead' | 'comp' | 'pad' | 'sparkle';
}

/** Where an instrument's voice begins; lower notes move up an octave. */
const LOWEST: Partial<Record<Instrument, number>> = { kalimba: 56, chimes: 55, glass: 63, bowed: 52, recorder: 62, harp: 36 };

/** Instruments a performance needs. A thumb piano has no bass: the piano lends its own. */
export function wants(form: readonly Pass[]): Instrument[] {
  return form.flatMap((p) => [p.lead, p.comp, p.pad, p.sparkle, p.comp === 'kalimba' ? ('piano' as const) : undefined].filter((i): i is Instrument => !!i));
}

/** Play a form out as timed notes, with a player's small freedoms. Pure given `rnd`; sorted by time. */
export function perform(piece: Piece, form: readonly Pass[], rnd: () => number): { notes: Note[]; seconds: number } {
  const beat = 60 / piece.bpm;
  const out: Note[] = [];
  const loose = (): number => (rnd() + rnd() - 1) * piece.loose;
  let start = 0;
  form.forEach((pass, p) => {
    const section = piece.sections[pass.play]!;
    const bars = section.left.length;
    const loud = pass.loud ?? 1;
    const last = p === form.length - 1;
    /** The last two bars of a performance slow down. */
    const time = (bar: number, at: number): number => {
      const b = bar * piece.beats + at;
      const slow = Math.max(0, b - (bars - 2) * piece.beats);
      return start + (b + (last ? (slow * slow * 0.16) / piece.beats : 0)) * beat;
    };
    const swell = (bar: number): number => 0.86 + 0.2 * Math.sin((Math.PI * (bar + 0.5)) / bars);
    const put = (role: Note['role'], by: Instrument, bar: number, at: number, beats: number, note: number, l: number): void => {
      while (note < (LOWEST[by] ?? 0)) note += 12;
      out.push({ at: Math.max(0, time(bar, at) + loose()), seconds: beats * beat, note, loud: Math.min(1, l * loud * swell(bar) * (0.93 + rnd() * 0.14)), by, role });
    };
    if (pass.lead) {
      const melody = readMelody(section.melody, piece.beats);
      const top = Math.max(...melody.map((n) => n.note ?? 0));
      for (const n of melody) if (n.note !== null) put('lead', pass.lead, n.bar, n.beat, n.beats, n.note + (pass.up ?? 0), 0.82 + (n.note === top ? 0.1 : 0) + (n.beat === 0 ? 0.05 : 0));
    }
    section.left.forEach((voicing, bar) => {
      const v = voicing.split(' ').map(midi);
      const end = last && bar === bars - 1;
      if (pass.comp) {
        // The last bar is one spread chord, left to ring.
        if (end) v.forEach((n, i) => put('comp', pass.comp!, bar, i * 0.14, piece.beats * 2, n, 0.5));
        else for (const [i, at, beats, l] of piece.figure) if (v[i] !== undefined && !(at > 0 && rnd() < 0.05)) put('comp', pass.comp === 'kalimba' && i === 0 ? 'piano' : pass.comp, bar, at, beats, v[i], 0.56 * l);
      }
      if (pass.pad) v.slice(1, 4).forEach((n, i) => put('pad', pass.pad!, bar, i * 0.2, piece.beats * 1.12, n + (pass.pad === 'glass' ? 12 : 0), 0.4));
      if (pass.sparkle && bar % 2 === 1) for (let i = 0; i < 3; i++) put('sparkle', pass.sparkle, bar, piece.beats - 2 + i * 0.5, 2, v[v.length - 1 - (i % 3)] + 24, 0.3 - i * 0.05);
    });
    start = time(bars, 0);
  });
  out.sort((a, b) => a.at - b.at);
  return { notes: out, seconds: start };
}
