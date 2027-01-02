/**
 * Talking back (#281): what somebody says, what the player may answer, and what comes of it. Pure: no DOM, no clock.
 * A talk opens with a few lines and comes to its topics; each choice has an answer, which leads on to choices of its own
 * (`then`), back to the topics, or to the end (`bye`).
 */
import type { StoreId } from './stores';

export type Tone = 'curious' | 'joking' | 'kind' | 'blunt';

export interface Line {
  text: string;
  /** Said in earnest: King Darius turns into the man the world knows him for. */
  grave?: true;
}

export interface Choice {
  /** Its own among everything this one speaker can be asked. */
  id: string;
  /** What we say. */
  say: string;
  tone: Tone;
  answer: readonly Line[];
  then?: readonly Choice[];
  bye?: true;
  /** They show what they have (#286): the talk ends and their shop opens. Goes with `bye`. */
  store?: StoreId;
  /** Said only from one hour to another (past 24: into the next day); without: always. */
  hours?: Hours;
  /** Said only to somebody who has talked with them so often before. */
  since?: number;
}

export type Hours = readonly [number, number];
/** From the lighting of the lamps to dawn, and the parts of it. */
export const NIGHT: Hours = [19, 30];
export const LATE: Hours = [22, 30];
export const SMALL_HOURS: Hours = [24, 30];
export const DAY: Hours = [6, 19];
export const within = ([from, to]: Hours, hour: number): boolean => (hour >= from && hour < to) || (hour + 24 >= from && hour + 24 < to);

export interface Talk {
  open: readonly Line[];
  /** What can be asked now, best first; asked: in this talk. The goodbye comes by itself. */
  topics(asked: ReadonlySet<string>): readonly Choice[];
  bye: Choice;
}

/** Keys 1 to 4: three topics and the goodbye. */
export const MOST = 4;

export const line = (text: string): Line => ({ text });
export const grave = (text: string): Line => ({ text, grave: true });
export const ask = (id: string, tone: Tone, say: string, ...answer: Array<string | Line>): Choice => ({
  id, tone, say, answer: answer.map((l) => (typeof l === 'string' ? line(l) : l)),
});

/** The same at certain hours only, from a later visit on, or leading to what can be said next. */
export const during = (hours: Hours, choice: Choice): Choice => ({ ...choice, hours });
export const later = (since: number, choice: Choice): Choice => ({ ...choice, since });
export const lead = (choice: Choice, ...then: Choice[]): Choice => ({ ...choice, then });

/** One talk under way. */
export class TalkRun {
  over = false;
  /** Counts the lines that were up. */
  told = 0;
  readonly asked = new Set<string>();
  private lines: readonly Line[];
  private at = 0;
  private after: readonly Choice[] | null = null;
  private leaving = false;
  private offer: readonly Choice[] = [];

  /** Without `talk` somebody only says their lines. */
  constructor(lines: readonly Line[], private readonly talk?: Talk) {
    this.lines = lines;
    this.over = lines.length === 0;
    this.arrive();
  }

  get line(): Line {
    return this.lines[this.at];
  }

  /** Beside the last line of an answer; empty while there is more to hear. */
  get choices(): readonly Choice[] {
    return this.offer;
  }

  /** The talk ends after this line. */
  get last(): boolean {
    return this.at === this.lines.length - 1 && this.offer.length === 0;
  }

  /** Go on. With choices up nothing happens: they wait for a word. */
  next(): void {
    if (this.over || this.offer.length > 0) return;
    if (this.at >= this.lines.length - 1) {
      this.over = true;
      return;
    }
    this.at++;
    this.told++;
    this.arrive();
  }

  choose(i: number): Choice | null {
    const choice = this.offer[i];
    if (this.over || !choice) return null;
    this.asked.add(choice.id);
    this.leaving = choice.bye === true;
    this.after = choice.then ?? null;
    this.lines = choice.answer;
    this.at = 0;
    this.told++;
    if (choice.answer.length === 0) this.over = true;
    else this.arrive();
    return choice;
  }

  private arrive(): void {
    this.offer = [];
    if (this.over || !this.talk || this.leaving || this.at < this.lines.length - 1) return;
    this.offer = this.after ? this.after.slice(0, MOST) : [...this.talk.topics(this.asked).slice(0, MOST - 1), this.talk.bye];
  }
}

/**
 * Three topics at a time out of a longer list: what was asked makes room for the next, and at the next visit
 * the list goes on where it stopped.
 */
export function rota(pool: readonly Choice[], visit: number): Talk['topics'] {
  const from = pool.length > 0 ? (visit * (MOST - 1)) % pool.length : 0;
  const order = pool.map((_, i) => pool[(from + i) % pool.length]);
  return (asked) => order.filter((c) => !asked.has(c.id));
}

/**
 * What somebody has to say at this hour to somebody who was here so often (#281). By night every second topic is one of the night;
 * of those for an old acquaintance, one stands second in the list at each visit.
 */
export function offered(pool: readonly Choice[], hour: number, visit: number): Talk['topics'] {
  const open = pool.filter((c) => (!c.hours || within(c.hours, hour)) && (c.since ?? 0) <= visit);
  const known = open.filter((c) => c.since);
  const nightly = within(NIGHT, hour) ? open.filter((c) => c.hours && !c.since) : [];
  const others = open.filter((c) => !c.since && !nightly.includes(c));
  const mixed = others.flatMap((c, i) => (i < nightly.length ? [nightly[i], c] : [c])).concat(nightly.slice(others.length));
  const order = [...rota(mixed, visit)(new Set())];
  if (known.length > 0) {
    const at = (visit - 1) % known.length;
    order.splice(1, 0, known[at]);
    order.push(...known.filter((_, i) => i !== at));
  }
  return (asked) => order.filter((c) => !asked.has(c.id));
}

/** The same order for the same person, another for the next one. */
export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = (seed * 2654435761 + 1013904223) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((s / 4294967296) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
