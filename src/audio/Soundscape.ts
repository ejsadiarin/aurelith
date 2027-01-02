import type { MoodId } from '../world/anime/moods';
import { Music, renderPiece } from './music/Music';

/**
 * How each place sounds (#128, #134). Two things here; the music is `music/`:
 *
 * - beds: loops of a place's own air. Most are CC0 recordings (dawn birds,
 *   crickets, a nightingale at night, a brook, a fire, wind whistling;
 *   `scripts/assets/build-audio.py`), the rest are rendered once by an
 *   `OfflineAudioContext`, which also stands in where a file is missing. No two
 *   places share their main bed. A bed long unheard gives its memory back;
 * - small lives: a robin, a bush warbler, wind chimes and a far temple bell,
 *   an owl, drips, singing ice, each now and then and somewhere else.
 */
export type Bed = 'breeze' | 'leaves' | 'brook' | 'lap' | 'fall' | 'crickets' | 'hearth' | 'coldwind' | 'shimmer' | 'highwind' | 'morning' | 'spring' | 'dusk' | 'nightingale' | 'surf' | 'rain' | 'rainleaf' | 'rainroof' | 'rainwater';

/** What the listener is near (0–1). */
export interface Surroundings {
  weights: Readonly<Record<MoodId, number>>;
  /** Running water, still shore, falling water. */
  brook: number;
  shore: number;
  fall: number;
  /** Houses with fires lit. */
  homes: number;
  /** No fight on. */
  calm: boolean;
  /** Night, as a share, and whether the sun is setting or down (#138). */
  night?: number;
  evening?: boolean;
  /** #139: how much rain falls, how wet things are, and what is over and round the listener (0–1). */
  rain?: { amount: number; wet: number; roof: number; crown: number; roofs: number; leaves: number; water: number };
}

/** Beds that fall silent in the rain: birds, crickets. */
const HUSHED: readonly Bed[] = ['morning', 'spring', 'dusk', 'nightingale', 'crickets'];

/** Bed levels per place, before what is near. */
export const BEDS: Record<MoodId, Partial<Record<Bed, number>>> = {
  skyfall: { morning: 0.36, leaves: 0.22, breeze: 0.12 },
  beach: { surf: 0.62, breeze: 0.1 },
  sakura: { spring: 0.26, leaves: 0.1 },
  hearth: { crickets: 0.5, dusk: 0.3 },
  glowcap: { nightingale: 0.3, shimmer: 0.4 },
  aurora: { coldwind: 0.62 },
  cloudsea: { highwind: 0.55 },
  grounds: { breeze: 0.4 },
  coast: { leaves: 0.32, breeze: 0.2, morning: 0.18, surf: 0.14 },
  amber: { spring: 0.3, leaves: 0.24, shimmer: 0.1 },
};

/** By night, where a place sounds otherwise then (#138). */
export const NIGHT_BEDS: Partial<Record<MoodId, Partial<Record<Bed, number>>>> = {
  skyfall: { crickets: 0.34, leaves: 0.18, breeze: 0.12 },
  beach: { surf: 0.5, breeze: 0.12 },
  sakura: { nightingale: 0.2, crickets: 0.16, leaves: 0.1 },
  hearth: { crickets: 0.42 },
  coast: { crickets: 0.26, surf: 0.16, breeze: 0.2 },
  amber: { nightingale: 0.24, shimmer: 0.34, leaves: 0.12 },
};

/** Beds that are recordings: the file under `audio/nature`. */
const RECORDED: Partial<Record<Bed, string>> = { morning: 'morning', spring: 'spring', dusk: 'dusk', nightingale: 'nightingale', crickets: 'cricket', brook: 'brook', lap: 'lap', hearth: 'fire', coldwind: 'coldwind', surf: 'surf', rain: 'rain', rainleaf: 'rainleaf', rainroof: 'rainroof', rainwater: 'rainwater' };

type Life = 'songbird' | 'robin' | 'blackbird' | 'warbler' | 'chimes' | 'temple' | 'owl' | 'drip' | 'ice' | 'spore' | 'windbell' | 'gull';

/** Seconds between a place's small lives, on average. */
export const LIVES: Record<MoodId, Partial<Record<Life, number>>> = {
  skyfall: { blackbird: 13 },
  beach: { gull: 13 },
  sakura: { warbler: 17, robin: 15, chimes: 13, temple: 46 },
  hearth: { owl: 24, windbell: 21 },
  glowcap: { drip: 2.6, spore: 6 },
  aurora: { ice: 7.5 },
  cloudsea: { windbell: 12, temple: 38 },
  grounds: { songbird: 14 },
  coast: { gull: 21, blackbird: 24 },
  amber: { robin: 15, drip: 5, spore: 14 },
};

const NIGHT_LIVES: Partial<Record<MoodId, Partial<Record<Life, number>>>> = {
  skyfall: { owl: 26 },
  beach: {},
  sakura: { chimes: 13, temple: 46, owl: 40 },
  hearth: { owl: 16, windbell: 21 },
  coast: { owl: 34 },
  amber: { owl: 30, drip: 4, spore: 7 },
};

/** Lives that are recordings, and how loud. */
const CALLS: Partial<Record<Life, [file: string, level: number]>> = { owl: ['owl', 0.3], robin: ['robin', 0.11], blackbird: ['blackbird', 0.12], gull: ['gull', 0.13] };

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** How loud each bed is for what is around the listener. Pure. */
export function bedLevels(s: Surroundings): Record<Bed, number> {
  const out: Record<Bed, number> = { breeze: 0, leaves: 0, brook: 0, lap: 0, fall: 0, crickets: 0, hearth: 0, coldwind: 0, shimmer: 0, highwind: 0, morning: 0, spring: 0, dusk: 0, nightingale: 0, surf: 0, rain: 0, rainleaf: 0, rainroof: 0, rainwater: 0 };
  for (const id of Object.keys(BEDS) as MoodId[]) {
    const w = s.weights[id];
    if (w <= 0) continue;
    const dark = NIGHT_BEDS[id];
    const night = dark ? (s.night ?? 0) : 0;
    for (const bed of Object.keys(BEDS[id]) as Bed[]) out[bed] += BEDS[id][bed]! * w * (1 - night);
    if (dark && night > 0) for (const bed of Object.keys(dark) as Bed[]) out[bed] += dark[bed]! * w * night;
  }
  out.brook = s.brook * 0.45;
  out.lap = s.shore * 0.6;
  out.fall = s.fall * 0.8;
  out.hearth = s.homes * 0.5;
  const r = s.rain;
  if (r && r.amount > 0) {
    for (const bed of HUSHED) out[bed] *= 1 - 0.85 * r.amount;
    // Under a roof the open rain steps back and the drumming overhead is what one hears.
    const out_ = r.amount * (1 - 0.72 * r.roof);
    out.rain = out_ * 0.6 * (1 - 0.35 * r.crown);
    out.rainleaf = out_ * (0.1 + 0.4 * Math.max(r.leaves, r.crown));
    out.rainwater = out_ * r.water * 0.5;
    out.rainroof = r.amount * Math.max(0.75 * r.roof, 0.26 * r.roofs);
  }
  return out;
}

/** Loudness (RMS) each loop is brought to. */
const LOUDNESS: Record<Bed, number> = { breeze: 0.1, leaves: 0.055, brook: 0.09, lap: 0.08, fall: 0.12, crickets: 0.03, hearth: 0.05, coldwind: 0.11, shimmer: 0.045, highwind: 0.12, morning: 0.06, spring: 0.05, dusk: 0.045, nightingale: 0.05, surf: 0.09, rain: 0.095, rainleaf: 0.075, rainroof: 0.11, rainwater: 0.08 };
/** Creatures: they hush while there is fighting. */
const CALLS_OR_BIRDS: Partial<Record<Life, true>> = { songbird: true, warbler: true, robin: true, blackbird: true, owl: true, gull: true };
const LOOP = 18;
const BLEND = 3;

interface BedVoice {
  gain: GainNode;
  ready: boolean;
  /** Since when it has been unheard (context seconds), or 0. */
  quiet: number;
  source: AudioBufferSourceNode | null;
}

export class Soundscape {
  /** Nature, and the tunes: the mixer gives each its volume. */
  readonly nature: GainNode;
  readonly tune: GainNode;
  private readonly beds = new Map<Bed, BedVoice>();
  private readonly nextLife = new Map<string, number>();
  readonly music: Music;
  private readonly calls = new Map<string, Promise<AudioBuffer | null>>();
  private last = -1;
  private around: Surroundings | null = null;
  /** #139: the music steps back a little when it rains. */
  private readonly veil: GainNode;
  /** The tune's way into the hall, by the music's volume. */
  readonly hall: GainNode;
  private nextDrop = 0;
  readonly stats: { open: Partial<Record<Bed, number>>; lives: number } = { open: {}, lives: 0 };

  constructor(
    private readonly ctx: AudioContext,
    natureOut: AudioNode,
    tuneOut: AudioNode,
    reverb: AudioNode,
  ) {
    this.nature = ctx.createGain();
    this.tune = ctx.createGain();
    this.nature.connect(natureOut);
    this.veil = ctx.createGain();
    this.tune.connect(this.veil);
    this.veil.connect(tuneOut);
    const air = ctx.createGain();
    air.gain.value = 0.16;
    this.nature.connect(air);
    air.connect(reverb);
    // The hall hears the tune before its volume: it has one of its own, or music turned off would still echo.
    this.hall = ctx.createGain();
    this.hall.connect(reverb);
    this.music = new Music(ctx, this.tune, this.hall);
  }

  /** What is around now; call as often as you like. */
  hear(around: Surroundings): void {
    this.around = around;
    const t = this.ctx.currentTime;
    if (this.ctx.state !== 'running' || t - this.last < 0.2) return;
    this.last = t;
    const levels = bedLevels(around);
    for (const bed of Object.keys(levels) as Bed[]) {
      const level = levels[bed];
      let b = this.beds.get(bed);
      if (!b) {
        if (level < 0.02) continue;
        b = this.open(bed);
      }
      b.gain.gain.setTargetAtTime(Math.max(0.0001, level), t, 1.1);
      if (level >= 0.02) b.quiet = 0;
      else if (!b.quiet) b.quiet = t;
      else if (b.ready && t - b.quiet > 25) {
        b.source?.stop();
        b.gain.disconnect();
        this.beds.delete(bed);
      }
      this.stats.open[bed] = b.ready ? level : 0;
    }
    const rain = around.rain?.amount ?? 0;
    this.veil.gain.setTargetAtTime(1 - 0.24 * rain, t, 2.5);
    this.live(t);
    // When it is over it drips on, slower and slower.
    const wet = around.rain?.wet ?? 0;
    if (wet > 0.08 && rain < 0.4 && t > this.nextDrop) {
      if (this.nextDrop > 0) this.sound('drip', t + 0.05, 0.35 + 0.35 * wet);
      this.nextDrop = t + (0.5 + Math.random() * 1.6) / Math.max(0.15, wet * wet);
    }
    this.music.update(this.place, around.calm, around.evening ?? false);
  }

  private get place(): MoodId {
    const w = this.around!.weights;
    return (Object.keys(w) as MoodId[]).reduce((a, b) => (w[b] > w[a] ? b : a));
  }

  /* Beds ------------------------------------------------------------------ */

  private open(bed: Bed): BedVoice {
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.nature);
    const entry: BedVoice = { gain, ready: false, quiet: 0, source: null };
    this.beds.set(bed, entry);
    void makeBed(bed, this.ctx).then((buffer) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain);
      src.start(0, Math.random() * buffer.duration);
      entry.source = src;
      entry.ready = true;
    });
    return entry;
  }

  /* Small lives ------------------------------------------------------------ */

  private live(t: number): void {
    const around = this.around!;
    for (const id of Object.keys(LIVES) as MoodId[]) {
      const w = around.weights[id];
      if (w < 0.25) continue;
      for (const [life, every] of Object.entries(((around.night ?? 0) > 0.5 && NIGHT_LIVES[id]) || LIVES[id]) as Array<[Life, number]>) {
        const key = `${id}:${life}`;
        const next = this.nextLife.get(key);
        if (next === undefined) {
          this.nextLife.set(key, t + Math.random() * every);
          continue;
        }
        if (t < next) continue;
        this.nextLife.set(key, t + every * (0.5 + Math.random()));
        // Birds hush while there is fighting.
        if ((!around.calm || (around.rain?.amount ?? 0) > 0.3) && life in CALLS_OR_BIRDS) continue;
        this.sound(life, t + 0.05, w);
        this.stats.lives++;
      }
    }
  }

  private spot(level: number, seconds: number, pan = Math.random() * 1.7 - 0.85): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = level;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    p.connect(this.nature);
    window.setTimeout(() => p.disconnect(), (seconds + 0.6) * 1000);
    return g;
  }

  /** One sine with a pitch path [seconds, Hz] and a rounded swell. */
  private whistle(out: AudioNode, t: number, path: Array<[number, number]>, peak: number, vibrato = 0): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const end = path[path.length - 1][0];
    o.frequency.setValueAtTime(path[0][1], t);
    for (const [at, f] of path.slice(1)) o.frequency.exponentialRampToValueAtTime(f, t + at);
    if (vibrato > 0) {
      const v = this.ctx.createOscillator();
      const d = this.ctx.createGain();
      v.frequency.value = 26;
      d.gain.value = vibrato;
      v.connect(d);
      d.connect(o.frequency);
      v.start(t);
      v.stop(t + end);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.03, end * 0.3));
    g.gain.setValueAtTime(peak, t + end * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + end);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + end + 0.02);
  }

  /** A struck body: partials [ratio, level, seconds]. */
  private strike(out: AudioNode, t: number, f: number, partials: Array<[number, number, number]>, peak: number, attack = 0.004): void {
    for (const [ratio, level, seconds] of partials) {
      if (f * ratio > 14000) continue;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.value = f * ratio;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * level, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + seconds + 0.05);
    }
  }

  private sound(life: Life, t: number, w: number): void {
    const r = Math.random;
    const far = w * (0.35 + r() * 0.65);
    const call = CALLS[life];
    if (call) {
      let file = this.calls.get(call[0]);
      if (!file) this.calls.set(call[0], (file = fetchNature(call[0], this.ctx)));
      void file.then((buffer) => {
        if (!buffer) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = 0.94 + r() * 0.12;
        src.connect(this.spot(call[1] * far, buffer.duration + 1));
        src.start();
      });
      return;
    }
    switch (life) {
      case 'songbird': {
        const out = this.spot(0.075 * far, 2.4);
        const base = 2500 + r() * 1700;
        let at = t;
        const n = 2 + Math.floor(r() * 5);
        for (let i = 0; i < n; i++) {
          const f = base * (0.86 + r() * 0.34);
          const len = 0.06 + r() * 0.12;
          this.whistle(out, at, [[0, f], [len * 0.5, f * (1.1 + r() * 0.25)], [len, f * (0.82 + r() * 0.2)]], 0.8, r() < 0.3 ? 180 : 0);
          at += len + 0.05 + r() * 0.13;
        }
        break;
      }
      case 'warbler': {
        // The bush warbler of cherry season: one long clear note, then a turn.
        const out = this.spot(0.085 * far, 2.6);
        this.whistle(out, t, [[0, 1580], [0.12, 1640], [0.95, 1650]], 0.85);
        this.whistle(out, t + 1.0, [[0, 2300], [0.09, 3100], [0.16, 2500]], 1);
        this.whistle(out, t + 1.19, [[0, 2050], [0.13, 2550], [0.36, 1900]], 0.85);
        break;
      }
      case 'chimes':
      case 'windbell': {
        const out = this.spot(0.075 * w, 5);
        const notes = life === 'chimes' ? [86, 88, 91, 93, 98] : [74, 76, 78, 81, 86];
        let at = t;
        for (let i = 0, n = 3 + Math.floor(r() * 5); i < n; i++) {
          this.strike(out, at, hz(notes[Math.floor(r() * notes.length)]), [[1, 1, 2.6], [2.76, 0.4, 1.3], [5.4, 0.16, 0.6]], 0.4 + r() * 0.5);
          at += 0.09 + r() * r() * 0.9;
        }
        break;
      }
      case 'temple': {
        const out = this.spot(0.16 * w, 9, r() - 0.5);
        this.strike(out, t, 146.8, [[1, 0.8, 7.5], [1.006, 0.6, 7], [2.01, 0.5, 4.5], [2.74, 0.32, 3], [4.1, 0.14, 1.6], [0.5, 0.5, 6]], 0.55, 0.012);
        break;
      }
      case 'drip': {
        const out = this.spot(0.11 * w * (0.4 + r() * 0.6), 1.4);
        const f = 520 + r() * 900;
        for (let i = 0, at = t; i < 3; i++, at += 0.19) this.whistle(out, at, [[0, f], [0.028, f * 1.5], [0.1, f * 2.1]], 0.75 * 0.34 ** i);
        break;
      }
      case 'spore': {
        const out = this.spot(0.055 * w, 4);
        const f = hz([78, 81, 85, 86, 90][Math.floor(r() * 5)]);
        this.strike(out, t, f, [[1, 1, 3.2], [2, 0.3, 1.6], [3.01, 0.12, 0.8]], 0.7, 0.12);
        break;
      }
      case 'ice': {
        const out = this.spot(0.085 * w, 5);
        const f = 900 + r() * 700;
        // Ice under strain sings downward, then rings.
        this.whistle(out, t, [[0, f * 2.4], [0.09, f * 1.2], [0.5, f * 0.9]], 0.3);
        this.strike(out, t + 0.03, hz([81, 83, 86, 88, 93][Math.floor(r() * 5)]), [[1, 1, 3.6], [2.4, 0.5, 2.2], [3.9, 0.24, 1.2]], 0.55);
        break;
      }
    }
  }
}

/**
 * A place as heard in calm: its beds and one performance, in the game's mix
 * (`gains`: nature, music). For the checks and the blind reel.
 */
export async function renderPlace(place: MoodId, near: Omit<Surroundings, 'weights' | 'calm'>, form: number, seconds: number, impulse: AudioBuffer, gains: { nature: number; music: number }): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * impulse.sampleRate), impulse.sampleRate);
  const add = (buffer: AudioBuffer, gain: number, loop: boolean): void => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
  };
  const weights = Object.fromEntries((Object.keys(BEDS) as MoodId[]).map((id) => [id, id === place ? 1 : 0])) as Record<MoodId, number>;
  const levels = bedLevels({ ...near, weights, calm: true });
  for (const bed of Object.keys(levels) as Bed[]) if (levels[bed] >= 0.02) add(await makeBed(bed, ctx), levels[bed] * gains.nature, true);
  const music = await renderPiece(place, form, seconds, impulse, Math.random);
  if (music) add(music, gains.music, false);
  return ctx.startRendering();
}

/** Each bed as numbers (checks): loudness, peak, the jump at its loop point against its usual step, render time. */
export async function measureBeds(): Promise<Array<{ bed: Bed; rms: number; peak: number; seam: number; ms: number }>> {
  const out: Array<{ bed: Bed; rms: number; peak: number; seam: number; ms: number }> = [];
  for (const bed of Object.keys(bedLevels({ weights: {} as Record<MoodId, number>, brook: 0, shore: 0, fall: 0, homes: 0, calm: true })) as Bed[]) {
    const t0 = performance.now();
    const b = await makeBed(bed, new OfflineAudioContext(2, 1, 44100));
    const ms = performance.now() - t0;
    const d = b.getChannelData(0);
    let sum = 0;
    let peak = 0;
    for (const v of d) {
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
    out.push({ bed, rms: Math.sqrt(sum / d.length), peak, seam: Math.abs(d[0] - d[d.length - 1]), ms });
  }
  return out;
}

/* Beds, rendered ------------------------------------------------------------ */

async function fetchNature(file: string, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(`${import.meta.env?.BASE_URL ?? '/'}assets/audio/nature/${file}.ogg`);
    return res.ok ? await ctx.decodeAudioData(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** A bed's loop: the recording when there is one, else rendered. */
async function makeBed(bed: Bed, ctx: BaseAudioContext): Promise<AudioBuffer> {
  const file = RECORDED[bed];
  const buffer = file ? await fetchNature(file, ctx) : null;
  if (!buffer) return renderBed(bed, ctx.sampleRate);
  level(buffer, LOUDNESS[bed]);
  return buffer;
}

/** Bring a loop to a loudness (RMS), never over full scale. */
function level(buffer: AudioBuffer, rms: number): void {
  let sum = 0;
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) for (const v of buffer.getChannelData(c)) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const gain = Math.min(rms / Math.sqrt(sum / (buffer.numberOfChannels * buffer.length)), 0.95 / peak);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
}

/** Render one bed to a seamless loop. */
export async function renderBed(bed: Bed, rate: number): Promise<AudioBuffer> {
  const seconds = LOOP + BLEND;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  let s = 0x51f15e ^ (bed.length * 7919 + bed.charCodeAt(0) * 131);
  const rnd = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Pink-ish noise, its own per side. */
  const hiss = ctx.createBuffer(2, Math.ceil(7.3 * rate), rate);
  for (let c = 0; c < 2; c++) {
    const d = hiss.getChannelData(c);
    let [a, b, e] = [0, 0, 0];
    for (let i = 0; i < d.length; i++) {
      const w = rnd() * 2 - 1;
      a = 0.997 * a + w * 0.029;
      b = 0.985 * b + w * 0.032;
      e = 0.95 * e + w * 0.048;
      d[i] = (a + b + e + w * 0.05) * 1.5;
    }
  }
  /** Noise through a filter, swelling along `gusts` points of random height. */
  const wash = (type: BiquadFilterType, freq: number, q: number, level: number, gust: number, every: number, sweep = 0): void => {
    const src = ctx.createBufferSource();
    src.buffer = hiss;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = level;
    for (let t = 0; t < seconds; t += every * (0.6 + rnd() * 0.8)) {
      const k = rnd();
      g.gain.setTargetAtTime(level * (1 - gust + gust * 1.7 * k), t, every * 0.35);
      if (sweep > 0) f.frequency.setTargetAtTime(freq * (1 + (k - 0.4) * sweep), t, every * 0.4);
    }
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(0, rnd() * 6);
  };
  /** Little rising sines: the sound of bubbles, so of water. */
  const bubbles = (perSecond: number, lo: number, hi: number, level: number, long = 0.05): void => {
    for (let t = 0; t < seconds - 0.2; t += -Math.log(1 - rnd()) / perSecond) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const p = ctx.createStereoPanner();
      const f = lo * (hi / lo) ** rnd();
      const d = long * (0.5 + rnd() * 1.4);
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (1.15 + rnd() * 0.5), t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level * rnd() ** 2, t + d * 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      p.pan.value = rnd() * 1.6 - 0.8;
      o.connect(g);
      g.connect(p);
      p.connect(ctx.destination);
      o.start(t);
      o.stop(t + d + 0.01);
    }
  };
  switch (bed) {
    case 'rain':
      wash('bandpass', 1500, 0.35, 0.34, 0.12, 2.4);
      wash('highpass', 4200, 0.4, 0.2, 0.15, 1.8);
      bubbles(40, 1400, 4200, 0.05, 0.012);
      break;
    case 'rainleaf':
      wash('highpass', 3400, 0.4, 0.26, 0.2, 1.6);
      bubbles(60, 1800, 5200, 0.09, 0.01);
      break;
    case 'rainroof':
      wash('bandpass', 620, 0.5, 0.4, 0.15, 2);
      bubbles(70, 380, 1300, 0.12, 0.018);
      break;
    case 'rainwater':
      wash('bandpass', 2600, 0.4, 0.2, 0.15, 1.8);
      bubbles(55, 700, 3000, 0.12, 0.03);
      break;
    case 'breeze':
      wash('lowpass', 420, 0.3, 0.6, 0.7, 3.2, 0.7);
      wash('bandpass', 900, 0.5, 0.2, 0.8, 2.6, 0.5);
      break;
    case 'leaves':
    case 'morning':
    case 'spring':
    case 'dusk':
    case 'nightingale':
      wash('bandpass', 3600, 0.5, 0.42, 0.95, 1.7, 0.3);
      wash('highpass', 5200, 0.4, 0.16, 0.95, 1.1);
      break;
    case 'brook':
      wash('bandpass', 720, 0.6, 0.34, 0.25, 0.7, 0.2);
      wash('bandpass', 2300, 0.6, 0.16, 0.35, 0.5);
      bubbles(30, 420, 2100, 0.11);
      bubbles(9, 240, 620, 0.13, 0.09);
      break;
    case 'lap': {
      wash('lowpass', 300, 0.4, 0.22, 0.5, 2.5);
      for (let t = 0.4; t < seconds - 2; t += 2.1 + rnd() * 1.5) {
        const src = ctx.createBufferSource();
        src.buffer = hiss;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(380, t);
        f.frequency.linearRampToValueAtTime(900, t + 0.5);
        f.frequency.linearRampToValueAtTime(420, t + 1.7);
        f.Q.value = 0.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.4 * (0.5 + rnd() * 0.5), t + 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
        src.connect(f);
        f.connect(g);
        g.connect(ctx.destination);
        src.start(t, rnd() * 4, 2);
      }
      bubbles(5, 300, 900, 0.09, 0.07);
      break;
    }
    case 'fall':
      wash('lowpass', 1100, 0.2, 0.55, 0.12, 1.2);
      wash('bandpass', 2600, 0.4, 0.22, 0.15, 0.6);
      bubbles(24, 260, 900, 0.07, 0.06);
      break;
    case 'crickets':
      for (let v = 0; v < 6; v++) {
        const o = ctx.createOscillator();
        o.frequency.value = 3700 + rnd() * 1400;
        const g = ctx.createGain();
        g.gain.value = 0;
        const p = ctx.createStereoPanner();
        p.pan.value = rnd() * 1.8 - 0.9;
        const level = 0.02 + rnd() * 0.045;
        const pulse = 0.028 + rnd() * 0.012;
        for (let t = rnd() * 1.5; t < seconds - 0.6; t += 0.55 + rnd() * 0.7) {
          for (let k = 0; k < 3 + (v % 3); k++) {
            const at = t + k * pulse * 1.7;
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(level, at + pulse * 0.35);
            g.gain.linearRampToValueAtTime(0, at + pulse);
          }
        }
        o.connect(g);
        g.connect(p);
        p.connect(ctx.destination);
        o.start();
      }
      break;
    case 'hearth':
      wash('lowpass', 190, 0.5, 0.5, 0.5, 0.8);
      wash('bandpass', 620, 0.5, 0.07, 0.6, 0.5);
      for (let t = 0.1; t < seconds - 0.1; t += -Math.log(1 - rnd()) / 7) {
        const src = ctx.createBufferSource();
        src.buffer = hiss;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 900 + rnd() * 3800;
        f.Q.value = 2.5;
        const g = ctx.createGain();
        const d = 0.004 + rnd() * 0.022;
        g.gain.setValueAtTime(1.5 * rnd() ** 3, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d * 3);
        const p = ctx.createStereoPanner();
        p.pan.value = rnd() - 0.5;
        src.connect(f);
        f.connect(g);
        g.connect(p);
        p.connect(ctx.destination);
        src.start(t, rnd() * 6, d * 4);
      }
      break;
    case 'coldwind':
      wash('lowpass', 260, 0.4, 0.55, 0.6, 3.4, 0.6);
      wash('bandpass', 620, 7, 0.32, 0.95, 2.8, 0.7);
      wash('bandpass', 1240, 9, 0.12, 0.98, 3.3, 0.5);
      wash('highpass', 6000, 0.3, 0.05, 0.9, 1.5);
      break;
    case 'highwind':
      wash('lowpass', 340, 0.3, 0.7, 0.55, 2.6, 0.8);
      wash('bandpass', 1500, 0.8, 0.12, 0.85, 2.0, 0.6);
      break;
    case 'shimmer':
      [62, 69, 74, 78, 81, 85].forEach((note, i) => {
        for (const cents of [-5, 5]) {
          const o = ctx.createOscillator();
          o.frequency.value = hz(note);
          o.detune.value = cents;
          const g = ctx.createGain();
          g.gain.value = 0.0001;
          const p = ctx.createStereoPanner();
          p.pan.value = cents > 0 ? 0.6 : -0.6;
          const level = 0.055 / (1 + i * 0.35);
          for (let t = 0; t < seconds; t += 1.6 + rnd() * 2.4) g.gain.setTargetAtTime(level * rnd() ** 1.4 + 0.0001, t, 1.1);
          o.connect(g);
          g.connect(p);
          p.connect(ctx.destination);
          o.start();
        }
      });
      break;
  }
  const long = await ctx.startRendering();
  // Fold the tail over the head, so the loop has no seam.
  const n = Math.floor(LOOP * rate);
  const fold = Math.floor(BLEND * rate);
  const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) {
    const from = long.getChannelData(c);
    const to = out.getChannelData(c);
    to.set(from.subarray(0, n));
    for (let i = 0; i < fold && n + i < from.length; i++) {
      const k = i / fold;
      to[i] = from[i] * Math.sin((k * Math.PI) / 2) + from[n + i] * Math.cos((k * Math.PI) / 2);
    }
  }
  level(out, LOUDNESS[bed]);
  return out;
}
