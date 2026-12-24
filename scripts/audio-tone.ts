/**
 * What a sound is made of: where its energy sits, whether something in it
 * rings, how fast it speaks and how much body it has. Used by
 * `scripts/audio-levels.ts --tone`.
 */
export interface Tone {
  /** Hz. */
  centroid: number;
  /** Share of the energy above 3 and 6 kHz, %. */
  over3k: number;
  over6k: number;
  /** Share of the energy in 50–180 Hz, %. */
  low: number;
  /** The longest narrow line over 1.5 kHz: its pitch (Hz) and how long it rings (ms); 0 when nothing rings. */
  ringHz: number;
  ringMs: number;
  /** From the start of the buffer until the sound is there (−30 dB of its peak), ms. */
  lead: number;
  /** From there to 90 % of the peak of its envelope, ms. */
  attack: number;
  /** ms until it stays 30 dB under its peak. */
  length: number;
}

const N = 2048;
const HOP = 256;
/** A hit is judged by its first seconds. */
const LONGEST = 2.5;
const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / N));
const SIN = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / N));

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let k = 0; k < len / 2; k++) {
      const wr = COS[(k * N) / len];
      const wi = SIN[(k * N) / len];
      for (let i = k; i < n; i += len) {
        const j = i + len / 2;
        const tr = re[j] * wr - im[j] * wi;
        const ti = re[j] * wi + im[j] * wr;
        re[j] = re[i] - tr;
        im[j] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
    }
  }
}

export function toneOf(all: Float32Array, rate: number): Tone {
  const x = all.subarray(0, Math.round(rate * LONGEST));
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 1e-6) return { centroid: 0, over3k: 0, over6k: 0, low: 0, ringHz: 0, ringMs: 0, lead: 0, attack: 0, length: 0 };
  let start = 0;
  while (Math.abs(x[start]) < peak * 0.0316) start++;
  // Envelope: 3 ms peak hold, enough for a transient.
  const w = Math.round(rate * 0.003);
  let end = start;
  let top = start;
  let best = 0;
  for (let i = start; i < x.length; i += w) {
    let m = 0;
    for (let j = i; j < Math.min(x.length, i + w); j++) m = Math.max(m, Math.abs(x[j]));
    if (m > best) best = m;
    if (m > peak * 0.0316) end = i + w;
  }
  while (Math.abs(x[top]) < best * 0.9) top++;

  const hz = rate / N;
  const half = N / 2;
  const total = new Float64Array(half);
  const frames: Float64Array[] = [];
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let s = Math.max(0, start - N / 2); s < Math.min(x.length, end + N / 2); s += HOP) {
    for (let i = 0; i < N; i++) {
      re[i] = (x[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      im[i] = 0;
    }
    fft(re, im);
    const p = new Float64Array(half);
    for (let i = 0; i < half; i++) {
      p[i] = re[i] * re[i] + im[i] * im[i];
      total[i] += p[i];
    }
    frames.push(p);
  }
  let sum = 0;
  let weighted = 0;
  const band = (lo: number, hi: number): number => {
    let e = 0;
    for (let i = Math.ceil(lo / hz); i < Math.min(half, Math.ceil(hi / hz)); i++) e += total[i];
    return (e / sum) * 100;
  };
  for (let i = 1; i < half; i++) {
    sum += total[i];
    weighted += total[i] * i * hz;
  }
  // A line that rings: a local peak 12 dB over the bins around it, audible (within 34 dB of the
  // loudest frame's whole energy), staying at the same place from frame to frame.
  let loudest = 0;
  for (const p of frames) loudest = Math.max(loudest, p.reduce((a, b) => a + b, 0));
  const run = new Map<number, number>();
  let ringHz = 0;
  let ringMs = 0;
  for (const p of frames) {
    const lines = new Map<number, number>();
    for (let i = Math.ceil(1500 / hz); i < half - 12; i++) {
      if (p[i] < p[i - 1] || p[i] < p[i + 1] || p[i] < loudest * 4e-4) continue;
      let around = 0;
      for (let k = 4; k <= 11; k++) around += p[i - k] + p[i + k];
      if (p[i] < (around / 16) * 16) continue;
      const before = Math.max(run.get(i) ?? 0, run.get(i - 1) ?? 0, run.get(i + 1) ?? 0);
      lines.set(i, before + 1);
      const ms = ((before + 1) * HOP * 1000) / rate;
      if (ms > ringMs) {
        ringMs = ms;
        ringHz = i * hz;
      }
    }
    run.clear();
    for (const [k, v] of lines) run.set(k, v);
  }
  // The window itself smears any click over about its own length.
  ringMs = Math.max(0, ringMs - (N * 500) / rate);
  return {
    centroid: weighted / sum,
    over3k: band(3000, rate),
    over6k: band(6000, rate),
    low: band(50, 180),
    ringHz: ringMs > 30 ? ringHz : 0,
    ringMs: ringMs > 30 ? ringMs : 0,
    lead: (start / rate) * 1000,
    attack: ((top - start) / rate) * 1000,
    length: ((end - start) / rate) * 1000,
  };
}

export function meanTone(all: Tone[]): Tone {
  const mean = (k: keyof Tone): number => all.reduce((a, t) => a + t[k], 0) / all.length;
  const ring = all.reduce((a, t) => (t.ringMs > a.ringMs ? t : a));
  return { centroid: mean('centroid'), over3k: mean('over3k'), over6k: mean('over6k'), low: mean('low'), ringHz: ring.ringHz, ringMs: ring.ringMs, lead: mean('lead'), attack: mean('attack'), length: mean('length') };
}

/** How much a sound stings: bright share, high centroid and ringing. Only for sorting. */
export const shrill = (t: Tone): number => t.over3k + t.over6k + Math.max(0, t.centroid - 1500) / 40 + Math.min(60, t.ringMs / 8);

export const toneHead = 'centroid  >3k%  >6k%  50-180%   ring Hz    ms    lead  attack  length';
export const toneLine = (t: Tone): string =>
  `${t.centroid.toFixed(0).padStart(8)} ${t.over3k.toFixed(1).padStart(5)} ${t.over6k.toFixed(1).padStart(5)} ${t.low.toFixed(1).padStart(8)} ${(t.ringHz ? t.ringHz.toFixed(0) : '-').padStart(9)} ${(t.ringMs ? t.ringMs.toFixed(0) : '-').padStart(5)} ${t.lead.toFixed(1).padStart(7)} ${t.attack.toFixed(1).padStart(7)} ${t.length.toFixed(0).padStart(7)}`;
