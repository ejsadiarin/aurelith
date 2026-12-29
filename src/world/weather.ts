/**
 * The weather (#139), a state beside the time of day. Pure: a seed and a clock say when a shower comes, how strong it
 * is and how wet it leaves the world. How it looks is `anime/Rain.ts` and `MoodState`, how it sounds `Soundscape`.
 *
 * Rain only for now. Another kind (snow, petals, spores, sun showers) is one more `WeatherKind` with its place in
 * `FALLS`; whoever draws it reads `kind` and `amount`.
 */
import type { MoodId } from './anime/moods';

export type WeatherKind = 'rain';
/** Settings → Weather: it changes by itself, never comes, or stays. */
export type WeatherHold = 'flow' | 'dry' | 'rain';

/** Seconds of the weather clock one slot takes; each holds one shower or none. */
export const SLOT = 660;
/** A session begins dry for at least this long (s). */
export const FIRST_DRY = 300;
/** Share of slots with a shower. */
const OFTEN = 0.55;
/** Seconds it takes to build up and to fade. */
export const BUILDS = 30;
/** Seconds of full rain until everything is wet; seconds a wet world takes to dry. */
const SOAKS = 22;
export const DRIES = 150;

/** Where rain falls: not on snow, not above the clouds, not on the Training Grounds. */
const FALLS: Record<WeatherKind, Partial<Record<MoodId, number>>> = { rain: { aurora: 0, cloudsea: 0, grounds: 0 } };

export interface Shower {
  kind: WeatherKind;
  /** On the weather clock (s). */
  from: number;
  until: number;
  /** 0.55 a drizzle … 1 a good steady rain. */
  strength: number;
}

const hash = (seed: number, slot: number, n: number): number => {
  let t = (seed ^ Math.imul(slot + 1, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)) | 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The shower of a slot, if it has one. The first slot always does, late enough to be noticed. */
export function showerIn(seed: number, slot: number): Shower | null {
  if (slot < 0 || (slot > 0 && hash(seed, slot, 0) >= OFTEN)) return null;
  const long = 150 + 150 * hash(seed, slot, 1);
  const early = slot === 0 ? FIRST_DRY : 20;
  const from = slot * SLOT + early + (SLOT - early - long - BUILDS) * hash(seed, slot, 2);
  return { kind: 'rain', from, until: from + long, strength: 0.55 + 0.45 * hash(seed, slot, 3) };
}

/** How hard it wants to rain at a moment of the weather clock (0–1), before it eases. */
export function wantedAt(seed: number, clock: number): number {
  const s = showerIn(seed, Math.floor(clock / SLOT));
  return s && clock >= s.from && clock < s.until ? s.strength : 0;
}

export class Weather {
  kind: WeatherKind = 'rain';
  hold: WeatherHold = 'flow';
  /** Debug and films: exactly this much. */
  forced: number | null = null;
  /** How much falls now, and how wet things are (0–1). */
  amount = 0;
  wet = 0;
  clock = 0;
  private rise = 0;

  constructor(public seed = 1) {}

  /** `allowed`: false under a boss's sky or in the Training Grounds. */
  step(dt: number, allowed = true): void {
    if (allowed && this.hold === 'flow') this.clock += dt;
    const want = !allowed ? 0 : (this.forced ?? (this.hold === 'dry' ? 0 : this.hold === 'rain' ? 0.85 : wantedAt(this.seed, this.clock)));
    // A boss waits for no weather.
    const step = dt / (allowed ? BUILDS : 4);
    this.rise += Math.max(-step, Math.min(step, want - this.rise));
    this.amount = this.rise * this.rise * (3 - 2 * this.rise);
    if (this.amount > 0.02) this.wet = Math.min(1, this.wet + (dt * Math.min(1, this.amount * 1.6)) / SOAKS);
    else this.wet = Math.max(0, this.wet - dt / DRIES);
  }

  /** At once, without building up (debug, films). */
  set(amount: number, wet = amount > 0 ? 1 : 0): void {
    this.forced = this.rise = Math.max(0, Math.min(1, amount));
    this.amount = this.rise * this.rise * (3 - 2 * this.rise);
    this.wet = wet;
  }
}

/** The share of the weather a place lets fall. */
export function fallsAt(kind: WeatherKind, weights: Readonly<Record<MoodId, number>>): number {
  let k = 1;
  for (const id in FALLS[kind]) k -= weights[id as MoodId] * (1 - FALLS[kind][id as MoodId]!);
  return Math.max(0, k);
}

/** The world's weather. */
export const weather = new Weather();
