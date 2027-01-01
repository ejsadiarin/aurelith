/**
 * #289: everything the world does by itself, now and then or once in a long while, to be set off by hand from the stats
 * window (F3 → Events). One row per event: a new one needs no more than that. What a row can touch is `EventHost`.
 */
import type { ShrineId } from '../game/types';
import type { KingPlace } from '../world/kingdom/king';

export interface EventHost {
  /** An hour that stays, or `null`: the day runs on. */
  hour(h: number | null): void;
  /** 0 … 1 of rain at once, or `null`: as it likes. */
  rain(amount: number | null): void;
  /** Takes the hero before the throne, to the dragon's court or where the king walks in the city. */
  visit(place: KingPlace): void;
  /** `false` while the castle is still being built up. */
  king(place: KingPlace | null, grave: boolean | null): boolean;
  dragon(what: 'flight' | 'perch' | 'home' | 'sleep' | 'start'): boolean;
  siege(id: ShrineId): boolean;
  raid(): boolean;
  warden(): boolean;
}

/** `go`: done; `wait`: not ready, ask again; a sentence: why it cannot be. */
export type Outcome = 'go' | 'wait' | string;

export interface WorldEvent {
  label: string;
  /** Called once, before the first `run`. */
  first?: (host: EventHost) => void;
  run: (host: EventHost) => Outcome;
}

const ready = (ok: boolean): Outcome => (ok ? 'go' : 'wait');
const at = (label: string, h: number | null): WorldEvent => ({ label, run: (w) => (w.hour(h), 'go') });
const rain = (label: string, amount: number | null): WorldEvent => ({ label, run: (w) => (w.rain(amount), 'go') });
const king = (label: string, place: KingPlace, grave: boolean): WorldEvent => ({ label, first: (w) => w.visit(place), run: (w) => ready(w.king(place, grave)) });
const dragon = (label: string, what: Parameters<EventHost['dragon']>[0], from: KingPlace = 'dragon'): WorldEvent => ({ label, first: (w) => w.visit(from), run: (w) => ready(w.dragon(what)) });
const siege = (label: string, id: ShrineId): WorldEvent => ({ label, run: (w) => (w.siege(id) ? 'go' : 'That stone is already lit, or another fight is on.') });

export const WORLD_EVENTS: ReadonlyArray<{ title: string; events: readonly WorldEvent[] }> = [
  { title: 'Time of day', events: [at('Dawn', 6), at('Noon', 12), at('Golden hour', 17.6), at('Night', 23), at('Runs on', null)] },
  { title: 'Weather', events: [rain('Dry', 0), rain('Drizzle', 0.45), rain('Downpour', 1), rain('As it likes', null)] },
  { title: 'King Darius', events: [king('On the throne', 'throne', false), king('Grave, on the throne', 'throne', true), king('With the dragon', 'dragon', false), king('In the city', 'city', false), { label: 'As he likes', run: (w) => (w.king(null, null) ? 'go' : 'He is far away, and does as he likes.') }] },
  { title: 'The white dragon', events: [dragon('Flies out', 'flight'), dragon('Lands on the keep', 'perch', 'city'), dragon('Comes home', 'home'), dragon('Is startled', 'start', 'throne'), dragon('Lies down to sleep', 'sleep')] },
  { title: 'The Hollow', events: [siege('Siege: Verdant', 'verdant'), siege('Siege: Tide', 'tide'), siege('Siege: Sun', 'sun'), { label: 'Raid on Emberwick', run: (w) => (w.raid() ? 'go' : 'Another fight is on.') }, { label: 'The Warden', run: (w) => (w.warden() ? 'go' : 'It comes once all three stones are lit, and only once.') }] },
];

/** Seconds an event waits for its place to be there. */
const PATIENCE = 15;

/** Starts an event and asks again until its place is ready; `say` gets a word for the player. Returns what stops it. */
export function setOff(event: WorldEvent, host: EventHost, say: (text: string) => void): () => void {
  event.first?.(host);
  let left = PATIENCE * 4;
  let timer = 0;
  const attempt = (): void => {
    const outcome = event.run(host);
    if (outcome === 'wait' && left-- > 0) {
      say(`${event.label}: on the way …`);
      timer = window.setTimeout(attempt, 250);
    } else say(outcome === 'go' ? event.label : outcome === 'wait' ? `${event.label}: nothing there to wake.` : outcome);
  };
  attempt();
  return () => window.clearTimeout(timer);
}
