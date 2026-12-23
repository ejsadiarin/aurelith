import type { MoodId } from '../world/anime/moods';

/**
 * How each place sounds (#128). Three things, all synthesized:
 *
 * - beds: loops of wind, leaves, running and lapping water, crickets, a
 *   hearth, a cold high wind, a glassy shimmer. Each is rendered once by an
 *   `OfflineAudioContext` the first time its place comes near (off the main
 *   thread) and then only mixed;
 * - small lives: birdsong, a bush warbler, wind chimes and a far temple bell,
 *   an owl, drips, singing ice, each now and then and somewhere else;
 * - a tune: a few soft notes on the place's own instrument (harp, koto, felt
 *   piano, celesta, glass, bamboo flute), then a long rest. Silent in combat.
 *
 * Every scale sits on D, like the score's pads, so places can overlap at
 * their borders.
 */
export type Bed = 'breeze' | 'leaves' | 'brook' | 'lap' | 'fall' | 'crickets' | 'hearth' | 'coldwind' | 'shimmer' | 'highwind';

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
}

/** Bed levels per place, before what is near. */
export const BEDS: Record<MoodId, Partial<Record<Bed, number>>> = {
  skyfall: { breeze: 0.55, leaves: 0.3 },
  sakura: { breeze: 0.36, leaves: 0.34 },
  hearth: { breeze: 0.22, leaves: 0.2, crickets: 0.34 },
  glowcap: { shimmer: 0.5, crickets: 0.16, breeze: 0.12 },
  aurora: { coldwind: 0.55, shimmer: 0.16 },
  cloudsea: { highwind: 0.62, shimmer: 0.1 },
  grounds: { breeze: 0.4 },
};

type Life = 'songbird' | 'warbler' | 'chimes' | 'temple' | 'owl' | 'drip' | 'ice' | 'spore' | 'windbell';

/** Seconds between a place's small lives, on average. */
export const LIVES: Record<MoodId, Partial<Record<Life, number>>> = {
  skyfall: { songbird: 5.5 },
  sakura: { warbler: 15, songbird: 12, chimes: 13, temple: 46 },
  hearth: { owl: 24, windbell: 21 },
  glowcap: { drip: 2.6, spore: 6 },
  aurora: { ice: 7.5 },
  cloudsea: { windbell: 12, temple: 38 },
  grounds: { songbird: 14 },
};

type Voice = 'harp' | 'koto' | 'piano' | 'celesta' | 'glass' | 'flute';

/** Tunes: instrument, scale (MIDI), seconds per step, rest between phrases. */
export const TUNES: Record<MoodId, { voice: Voice; scale: number[]; step: number; rest: [number, number]; level: number } | null> = {
  skyfall: { voice: 'harp', scale: [62, 64, 66, 69, 71, 74, 76, 78, 81], step: 0.42, rest: [9, 17], level: 0.5 },
  sakura: { voice: 'koto', scale: [62, 64, 67, 69, 71, 74, 76, 79, 81], step: 0.5, rest: [8, 15], level: 0.5 },
  hearth: { voice: 'piano', scale: [57, 59, 62, 64, 66, 69, 71, 74, 76], step: 0.56, rest: [6, 12], level: 0.6 },
  glowcap: { voice: 'celesta', scale: [66, 68, 69, 73, 74, 76, 78, 81, 85], step: 0.38, rest: [7, 14], level: 0.34 },
  aurora: { voice: 'glass', scale: [62, 69, 71, 74, 76, 81, 83, 86], step: 0.95, rest: [8, 15], level: 0.36 },
  cloudsea: { voice: 'flute', scale: [62, 64, 66, 69, 71, 74, 76], step: 0.85, rest: [9, 16], level: 0.42 },
  grounds: null,
};

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** How loud each bed is for what is around the listener. Pure. */
export function bedLevels(s: Surroundings): Record<Bed, number> {
  const out: Record<Bed, number> = { breeze: 0, leaves: 0, brook: 0, lap: 0, fall: 0, crickets: 0, hearth: 0, coldwind: 0, shimmer: 0, highwind: 0 };
  for (const id of Object.keys(BEDS) as MoodId[]) {
    const w = s.weights[id];
    if (w > 0) for (const bed of Object.keys(BEDS[id]) as Bed[]) out[bed] += BEDS[id][bed]! * w;
  }
  out.brook = s.brook * 0.75;
  out.lap = s.shore * 0.6;
  out.fall = s.fall * 0.8;
  out.hearth = s.homes * 0.5;
  return out;
}

/** A phrase: steps through the scale that wander and come home. Pure given `rnd`. */
export function phrase(length: number, scale: readonly number[], rnd: () => number): Array<{ note: number; beats: number; soft: number }> {
  const out: Array<{ note: number; beats: number; soft: number }> = [];
  const home = Math.floor(scale.length * 0.45);
  let at = home + Math.floor(rnd() * 3) - 1;
  for (let i = 0; i < length; i++) {
    const last = i === length - 1;
    if (last) at = home + (rnd() < 0.5 ? 0 : 2);
    else {
      const step = rnd() < 0.68 ? 1 : 2;
      // Up first, then down again.
      at += (rnd() < (i < length / 2 ? 0.68 : 0.32) ? 1 : -1) * step;
    }
    at = Math.min(scale.length - 1, Math.max(0, at));
    out.push({ note: scale[at], beats: last ? 3 : [1, 1, 1, 2, 0.5][Math.floor(rnd() * 5)], soft: 0.6 + 0.4 * Math.sin((Math.PI * (i + 0.7)) / length) });
  }
  return out;
}

/** Loudness (RMS) each loop is brought to. */
const LOUDNESS: Record<Bed, number> = { breeze: 0.1, leaves: 0.055, brook: 0.09, lap: 0.08, fall: 0.12, crickets: 0.016, hearth: 0.07, coldwind: 0.11, shimmer: 0.045, highwind: 0.12 };
const LOOP = 18;
const BLEND = 3;

export class Soundscape {
  /** Nature, and the tunes: the mixer gives each its volume. */
  readonly nature: GainNode;
  readonly tune: GainNode;
  private readonly beds = new Map<Bed, { gain: GainNode; ready: boolean }>();
  private readonly nextLife = new Map<string, number>();
  private nextTune = 0;
  private last = -1;
  private around: Surroundings | null = null;
  readonly stats: { open: Partial<Record<Bed, number>>; lives: number; phrases: number } = { open: {}, lives: 0, phrases: 0 };

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: AudioBuffer,
    natureOut: AudioNode,
    tuneOut: AudioNode,
    reverb: AudioNode,
  ) {
    this.nature = ctx.createGain();
    this.tune = ctx.createGain();
    this.nature.connect(natureOut);
    this.tune.connect(tuneOut);
    const air = ctx.createGain();
    air.gain.value = 0.16;
    this.nature.connect(air);
    air.connect(reverb);
    const hall = ctx.createGain();
    hall.gain.value = 0.85;
    this.tune.connect(hall);
    hall.connect(reverb);
    this.nextTune = ctx.currentTime + 5;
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
      this.stats.open[bed] = b.ready ? level : 0;
    }
    this.live(t);
    this.sing(t);
  }

  private get place(): MoodId {
    const w = this.around!.weights;
    return (Object.keys(w) as MoodId[]).reduce((a, b) => (w[b] > w[a] ? b : a));
  }

  /* Beds ------------------------------------------------------------------ */

  private open(bed: Bed): { gain: GainNode; ready: boolean } {
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.nature);
    const entry = { gain, ready: false };
    this.beds.set(bed, entry);
    void renderBed(bed, this.ctx.sampleRate).then((buffer) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain);
      src.start(0, Math.random() * LOOP);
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
      for (const [life, every] of Object.entries(LIVES[id]) as Array<[Life, number]>) {
        const key = `${id}:${life}`;
        const next = this.nextLife.get(key);
        if (next === undefined) {
          this.nextLife.set(key, t + Math.random() * every);
          continue;
        }
        if (t < next) continue;
        this.nextLife.set(key, t + every * (0.5 + Math.random()));
        // Birds hush while there is fighting.
        if (!around.calm && (life === 'songbird' || life === 'warbler' || life === 'owl')) continue;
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
    switch (life) {
      case 'songbird': {
        const out = this.spot(0.12 * far, 2.4);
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
        const out = this.spot(0.14 * far, 2.6);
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
      case 'owl': {
        const out = this.spot(0.13 * far, 2.6);
        for (const [at, len, f] of [[0, 0.22, 392], [0.42, 0.14, 380], [0.62, 0.62, 372]]) this.whistle(out, t + at, [[0, f * 0.94], [len * 0.35, f], [len, f * 0.93]], 0.85);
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

  /* Tunes ------------------------------------------------------------------ */

  private sing(t: number): void {
    if (t < this.nextTune) return;
    const id = this.place;
    const tune = TUNES[id];
    if (!tune || !this.around!.calm || this.around!.weights[id] < 0.6) {
      this.nextTune = t + 3;
      return;
    }
    let at = t + 0.1;
    const out = this.ctx.createGain();
    out.gain.value = tune.level;
    out.connect(this.tune);
    const notes = phrase(5 + Math.floor(Math.random() * 5), tune.scale, Math.random);
    notes.forEach(({ note, beats, soft }, i) => {
      const long = beats * tune.step;
      this.play(tune.voice, out, at, note, long, soft);
      // The left hand: a low fifth under the first and the last note.
      if ((i === 0 || i === notes.length - 1) && tune.voice !== 'flute' && tune.voice !== 'glass') this.play(tune.voice, out, at, note > 70 ? 50 : 57, long * 2, soft * 0.55);
      at += long * (0.96 + Math.random() * 0.1);
    });
    window.setTimeout(() => out.disconnect(), (at - t + 7) * 1000);
    this.nextTune = at + tune.rest[0] + Math.random() * (tune.rest[1] - tune.rest[0]);
    this.stats.phrases++;
  }

  private play(voice: Voice, out: AudioNode, t: number, note: number, long: number, soft: number): void {
    const f = hz(note);
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.min(0.5, Math.max(-0.5, (note - 72) / 32));
    pan.connect(out);
    switch (voice) {
      case 'harp':
        this.strike(pan, t, f, [[1, 1, 2.4], [2, 0.45, 1.5], [3, 0.2, 0.9], [4, 0.09, 0.5]], 0.3 * soft, 0.003);
        break;
      case 'koto':
        this.strike(pan, t, f, [[1, 0.9, 2.0], [2.003, 0.62, 1.3], [3.01, 0.36, 0.8], [4.02, 0.22, 0.45], [5.04, 0.14, 0.3], [6.06, 0.08, 0.2]], 0.24 * soft, 0.002);
        break;
      case 'piano':
        this.strike(pan, t, f, [[1, 1, 2.8], [2, 0.34, 1.8], [3, 0.12, 1.1], [4.01, 0.05, 0.6]], 0.32 * soft, 0.012);
        break;
      case 'celesta':
        this.strike(pan, t, f, [[1, 1, 1.9], [3.0, 0.22, 0.8], [4.0, 0.3, 0.6]], 0.24 * soft, 0.003);
        break;
      case 'glass':
        this.strike(pan, t, f, [[1, 1, 5], [1.003, 0.7, 5], [2.0, 0.24, 3], [3.4, 0.08, 1.4]], 0.2 * soft, 0.09);
        break;
      case 'flute': {
        const o = this.ctx.createOscillator();
        const o2 = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const g2 = this.ctx.createGain();
        const vib = this.ctx.createOscillator();
        const depth = this.ctx.createGain();
        const end = t + long * 1.05 + 0.25;
        o.frequency.setValueAtTime(f * 0.97, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
        o2.frequency.value = f * 2;
        g2.gain.value = 0.16;
        vib.frequency.value = 4.8;
        depth.gain.setValueAtTime(0, t);
        depth.gain.linearRampToValueAtTime(f * 0.009, t + 0.5);
        vib.connect(depth);
        depth.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.24 * soft, t + 0.16);
        g.gain.setValueAtTime(0.24 * soft, end - 0.3);
        g.gain.linearRampToValueAtTime(0.0001, end);
        o.connect(g);
        o2.connect(g2);
        g2.connect(g);
        g.connect(pan);
        const breath = this.ctx.createBufferSource();
        breath.buffer = this.noise;
        breath.loop = true;
        const band = this.ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = f * 2;
        band.Q.value = 1.4;
        const bg = this.ctx.createGain();
        bg.gain.value = 0.13;
        breath.connect(band);
        band.connect(bg);
        bg.connect(g);
        for (const s of [o, o2, vib, breath]) {
          s.start(t);
          s.stop(end + 0.05);
        }
      }
    }
  }
}

/** Each bed as numbers (checks): loudness, peak, the jump at its loop point against its usual step, render time. */
export async function measureBeds(): Promise<Array<{ bed: Bed; rms: number; peak: number; seam: number; ms: number }>> {
  const out: Array<{ bed: Bed; rms: number; peak: number; seam: number; ms: number }> = [];
  for (const bed of Object.keys(bedLevels({ weights: {} as Record<MoodId, number>, brook: 0, shore: 0, fall: 0, homes: 0, calm: true })) as Bed[]) {
    const t0 = performance.now();
    const b = await renderBed(bed, 44100);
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
    case 'breeze':
      wash('lowpass', 420, 0.3, 0.6, 0.7, 3.2, 0.7);
      wash('bandpass', 900, 0.5, 0.2, 0.8, 2.6, 0.5);
      break;
    case 'leaves':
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
  // Every loop as loud as its place in the mix wants, never over full scale.
  let sum = 0;
  let peak = 0;
  for (let c = 0; c < 2; c++) for (const v of out.getChannelData(c)) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const gain = Math.min(LOUDNESS[bed] / Math.sqrt(sum / (2 * n)), 0.95 / peak);
  for (let c = 0; c < 2; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] *= gain;
  }
  return out;
}
