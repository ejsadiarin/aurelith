/**
 * Loudness of mono PCM (#108), enough of ITU-R BS.1770 for comparing game
 * sounds: K-weighting, the loudest 400 ms (`momentary`, short sounds count as
 * padded with silence), gated integrated loudness, peak and spectral centroid.
 */
export interface Levels {
  /** dBFS */
  peak: number;
  /** LUFS, gated. */
  integrated: number;
  /** LUFS of the loudest 400 ms. */
  momentary: number;
  /** Hz: where the energy sits. */
  centroid: number;
  /** 0–1: how much of the energy sits in one narrow line for most of the sound (a whine is near 1). */
  tonal: number;
  /** Seconds above −40 dB of the peak. */
  length: number;
}

const db = (v: number): number => 10 * Math.log10(Math.max(v, 1e-12));

function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** The two K-weighting stages at any sample rate. */
export function kWeight(x: Float32Array, rate: number): Float32Array {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate);
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  let q = 0.7071752369554196;
  let a0 = 1 + k / q + k * k;
  const shelf = biquad(
    x,
    [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0],
    [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0],
  );
  k = Math.tan((Math.PI * 38.13547087602444) / rate);
  q = 0.5003270373238773;
  a0 = 1 + k / q + k * k;
  return biquad(shelf, [1, -2, 1], [(2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]);
}

/** Radix-2 power spectrum of a Hann-windowed frame. */
function power(frame: Float32Array): Float32Array {
  const n = frame.length;
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = frame[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    let m = n >> 1;
    while (m >= 1 && j & m) {
      j ^= m;
      m >>= 1;
    }
    j |= m;
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(ang * k);
      const wi = Math.sin(ang * k);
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
  const out = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) out[i] = re[i] * re[i] + im[i] * im[i];
  return out;
}

export function measure(x: Float32Array, rate: number): Levels {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const k = kWeight(x, rate);
  const block = Math.round(rate * 0.4);
  const hop = Math.round(rate * 0.1);
  const blocks: number[] = [];
  for (let s = 0; s === 0 || s + block <= k.length; s += hop) {
    let e = 0;
    for (let i = s; i < Math.min(k.length, s + block); i++) e += k[i] * k[i];
    blocks.push(e / block);
  }
  const lufs = (e: number): number => -0.691 + db(e);
  const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  const loud = blocks.filter((e) => lufs(e) > -70);
  const gate = lufs(mean(loud)) - 10;
  const kept = loud.filter((e) => lufs(e) > gate);

  const n = 4096;
  const sum = new Float64Array(n / 2);
  let total = 0;
  let tonal = 0;
  for (let s = 0; s === 0 || s + n <= x.length; s += n / 2) {
    const frame = new Float32Array(n);
    frame.set(x.subarray(s, Math.min(x.length, s + n)));
    const p = power(frame);
    let e = 0;
    let best = 0;
    // Under 200 Hz a line is weight, not a whine.
    const lo = Math.ceil((200 * n) / rate);
    for (let i = 0; i < p.length; i++) {
      sum[i] += p[i];
      e += p[i];
      if (i >= lo && p[i] > p[best]) best = i;
    }
    let line = 0;
    for (let i = Math.max(0, best - 3); i <= Math.min(p.length - 1, best + 3); i++) line += p[i];
    total += e;
    tonal += best >= lo ? line : 0;
  }
  let wsum = 0;
  for (let i = 0; i < sum.length; i++) wsum += ((sum[i] * i) / n) * rate;
  let first = x.length;
  let last = 0;
  for (let i = 0; i < x.length; i++)
    if (Math.abs(x[i]) > peak * 0.01) {
      first = Math.min(first, i);
      last = i;
    }
  return {
    peak: db(peak * peak),
    integrated: kept.length ? lufs(mean(kept)) : -Infinity,
    momentary: lufs(Math.max(...blocks)),
    centroid: total > 0 ? wsum / total : 0,
    tonal: total > 0 ? tonal / total : 0,
    length: Math.max(0, last - first) / rate,
  };
}
