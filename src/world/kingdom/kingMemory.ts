/**
 * What Darius remembers of the player (#281): how often they talked, how close they are, what he has told and what he was told.
 * Pure; saved with the pilgrim (`SaveData.king`).
 */
export interface KingMemory {
  /** Talks that are over. */
  talks: number;
  /** Grows with talks and with what is talked about; `STEPS` make friends of it. */
  bond: number;
  /** The step they have celebrated: 0 guest, 1 friend, 2 best friend. */
  step: number;
  /** Topics heard, the latest last. */
  heard: string[];
  /** What the player has told him: `nick`, `food`, `why` … */
  told: Record<string, string>;
}

export type Step = 0 | 1 | 2;
/** Bond from which they are guest, friend, best friend. */
export const STEPS = [0, 8, 24] as const;
/** One visit cannot make a best friend. */
export const PER_VISIT = 7;

/** `talks`: so many there were before he began to remember; what he opened them with is not said again. */
export const newMemory = (talks = 0): KingMemory => ({
  talks, bond: Math.min(talks * 2, STEPS[1] + 2), step: 0, told: {},
  heard: Array.from({ length: Math.max(0, Math.min(talks - 1, 9)) }, (_, i) => `${['dragon', 'city', 'throne'][i % 3]}${Math.floor(i / 3)}`),
});

export const stepOf = (bond: number): Step => (bond >= STEPS[2] ? 2 : bond >= STEPS[1] ? 1 : 0);

/** Whatever a save holds, made whole; `kingTalks`: all that v22 knew. */
export function readMemory(raw: unknown, kingTalks: unknown): KingMemory {
  const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  if (!raw || typeof raw !== 'object') return newMemory(count(kingTalks));
  const { talks, bond, step, heard, told } = raw as Partial<Record<keyof KingMemory, unknown>>;
  return {
    talks: count(talks),
    bond: count(bond),
    step: Math.min(2, count(step)),
    heard: Array.isArray(heard) ? [...new Set(heard.filter((id): id is string => typeof id === 'string'))].slice(-400) : [],
    told: told && typeof told === 'object' ? Object.fromEntries(Object.entries(told).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length < 60).slice(0, 20)) : {},
  };
}
