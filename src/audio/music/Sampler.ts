import tuning from '../samples.json';

/**
 * Recorded instruments (#134, CC0, `scripts/assets/build-audio.py`): a few
 * notes each, bent to the ones between. `samples.json` holds the pitch every
 * recording really has, so they play in tune. An instrument is fetched the
 * first time a piece wants it; without its files a plain struck tone stands in.
 */
export type Instrument = keyof typeof tuning;

const TUNING = tuning as Record<Instrument, Record<string, number>>;
/** Seconds to let go once a note's time is over; struck things simply ring. */
const RELEASE: Record<Instrument, number> = { piano: 1.3, harp: 2.5, tranh: 2, recorder: 0.18, harmonica: 0.2, kalimba: 2.5, glass: 1.8, bowed: 1.4, chimes: 3, glock: 3, strum: 2, marimba: 2, organ: 0.9 };
const ATTACK: Partial<Record<Instrument, number>> = { piano: 0.006, recorder: 0.05, harmonica: 0.05, glass: 0.5, bowed: 0.35, organ: 0.6 };
const RINGS: ReadonlySet<Instrument> = new Set<Instrument>(['harp', 'tranh', 'kalimba', 'chimes', 'glock', 'strum', 'marimba']);

const banks = new Map<Instrument, Map<number, AudioBuffer>>();
const loading = new Map<Instrument, Promise<void>>();

export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Fetch and decode instruments; safe to call as often as you like. */
export function loadInstruments(ctx: BaseAudioContext, names: Iterable<Instrument>): Promise<unknown> {
  const base = `${import.meta.env?.BASE_URL ?? '/'}assets/audio/music/`;
  return Promise.all(
    [...new Set(names)].map((name) => {
      let job = loading.get(name);
      if (!job) {
        const bank = new Map<number, AudioBuffer>();
        banks.set(name, bank);
        job = Promise.all(
          Object.keys(TUNING[name]).map(async (key) => {
            try {
              const res = await fetch(`${base}${name}_${key}.ogg`);
              if (res.ok) bank.set(TUNING[name][key], await ctx.decodeAudioData(await res.arrayBuffer()));
            } catch {
              // The struck tone stands in.
            }
          }),
        ).then(() => undefined);
        loading.set(name, job);
      }
      return job;
    }),
  );
}

/** Play one note. Returns when it is over (context seconds). */
export function playNote(ctx: BaseAudioContext, out: AudioNode, by: Instrument, at: number, note: number, seconds: number, loud: number): number {
  const g = ctx.createGain();
  g.connect(out);
  const bank = banks.get(by);
  let best = NaN;
  if (bank) for (const p of bank.keys()) if (!(Math.abs(p - note) >= Math.abs(best - note))) best = p;
  if (Number.isNaN(best)) {
    const o = ctx.createOscillator();
    o.frequency.value = hz(note);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.16 * loud, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 2);
    o.connect(g);
    o.start(at);
    o.stop(at + 2.05);
    o.onended = () => g.disconnect();
    return at + 2;
  }
  const buffer = bank!.get(best)!;
  const rate = 2 ** ((note - best) / 12);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const whole = buffer.duration / rate;
  const held = RINGS.has(by) ? whole : Math.min(whole, seconds);
  const release = RELEASE[by];
  const attack = ATTACK[by] ?? 0.001;
  // Loudness goes with the square: soft notes really are soft.
  const peak = loud * loud;
  g.gain.setValueAtTime(attack > 0.002 ? 0 : peak, at);
  if (attack > 0.002) g.gain.linearRampToValueAtTime(peak, at + Math.min(attack, held * 0.5));
  g.gain.setValueAtTime(peak, at + Math.max(held, attack));
  g.gain.setTargetAtTime(0, at + Math.max(held, attack), release / 4);
  src.connect(g);
  src.start(at);
  const end = at + Math.min(whole, held + release * 1.6);
  src.stop(end);
  src.onended = () => g.disconnect();
  return end;
}
