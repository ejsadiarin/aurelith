/** The emote wheel (#207): gestures and moods on one key. Looks only; nothing here touches a fight. */
import type { Mood } from '../visuals/vrm/VrmFace';

export interface Gesture {
  id: string;
  name: string;
  /** Clip of the hero library (`MOVES` in scripts/assets/build-hero.ts). */
  clip: string;
  /** Goes on until the hero moves. */
  loop?: boolean;
  /** The clip moves the feet itself: they are not held to the ground. */
  steps?: boolean;
  /** The face that goes with it. */
  mood?: Mood;
}

/** Outer ring, clockwise from the top; the number keys 1–9 and 0 in this order. */
export const GESTURES: readonly Gesture[] = [
  { id: 'wave', name: 'Wave', clip: 'Emote_Wave', mood: 'tender' },
  { id: 'thumbs', name: 'Thumbs up', clip: 'Yes', mood: 'happy' },
  { id: 'cheer', name: 'Cheer', clip: 'Emote_Cheer_Loop', loop: true, steps: true, mood: 'laugh' },
  { id: 'clap', name: 'Clap', clip: 'Emote_Clap_Loop', loop: true, mood: 'happy' },
  { id: 'dance', name: 'Dance', clip: 'Emote_Dance_Loop', loop: true, steps: true, mood: 'happy' },
  { id: 'sit', name: 'Sit', clip: 'Emote_Sit_Loop', loop: true, steps: true },
  { id: 'bow', name: 'Bow', clip: 'Emote_Bow' },
  { id: 'salute', name: 'Salute', clip: 'Emote_Salute' },
  { id: 'puzzled', name: 'Puzzled', clip: 'Emote_Puzzled' },
  { id: 'no', name: 'No', clip: 'Emote_No' },
];

export interface Feeling {
  id: string;
  name: string;
  mood: Mood;
}

/** Inner ring, clockwise from the top. */
export const FEELINGS: readonly Feeling[] = [
  { id: 'happy', name: 'Happy', mood: 'happy' },
  { id: 'laugh', name: 'Laugh', mood: 'laugh' },
  { id: 'surprise', name: 'Surprised', mood: 'surprise' },
  { id: 'angry', name: 'Angry', mood: 'angry' },
  { id: 'sad', name: 'Sad', mood: 'sad' },
  { id: 'shy', name: 'Shy', mood: 'shy' },
];

/** Seconds a chosen mood stays on the face. */
export const FEELING_LASTS = 6;

/** Ring edges as shares of the wheel's radius: nothing inside the first. */
export const RINGS = { dead: 0.2, inner: 0.56 } as const;

export type Slice = { ring: 'gesture' | 'feeling'; index: number };

/** The slice at (x, y) from the middle, y down, for a wheel of this radius; beyond the rim still counts. */
export function sliceAt(x: number, y: number, radius: number): Slice | null {
  const r = Math.hypot(x, y) / radius;
  if (r < RINGS.dead) return null;
  const ring = r < RINGS.inner ? 'feeling' : 'gesture';
  const n = ring === 'feeling' ? FEELINGS.length : GESTURES.length;
  const turn = Math.atan2(x, -y) / (Math.PI * 2);
  return { ring, index: ((Math.round(turn * n) % n) + n) % n };
}
