/**
 * Synth primitives for the cue engine (#17): free functions over a context,
 * so cue layers can mix samples with synthesized sub-bass, whooshes, crunch
 * and bells. Every node is scheduled to stop; nothing persists.
 */

export interface SynthCtx {
  ctx: BaseAudioContext;
  noise: AudioBuffer;
  /** A tanh curve for saturation (shared). */
  crunch: Float32Array<ArrayBuffer>;
  /** Two seconds of electrical ticks, built on first use. */
  static: () => AudioBuffer;
}

export function makeSynthCtx(ctx: BaseAudioContext, noiseBuffer: AudioBuffer): SynthCtx {
  let ticks: AudioBuffer | null = null;
  return { ctx, noise: noiseBuffer, crunch: makeCrunchCurve(), static: () => (ticks ??= makeStatic(ctx)) };
}

/** Sparse ticks of 1–5 ms at random spacing and strength: static, small sparks, embers. */
function makeStatic(ctx: BaseAudioContext, seconds = 2, perSecond = 55): AudioBuffer {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < seconds * perSecond; i++) {
    const at = Math.floor(Math.random() * data.length);
    const len = rate * (0.001 + Math.random() * 0.004);
    const peak = Math.random() ** 2.5;
    for (let j = 0; j < len && at + j < data.length; j++) data[at + j] += (Math.random() * 2 - 1) * peak * (1 - j / len) ** 2;
  }
  return buffer;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function makeCrunchCurve(drive = 3.2, n = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function env(g: GainNode, when: number, attack: number, dur: number, peak: number): void {
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
}

/** A sine/tri/saw sweep, optionally filtered. */
export function tone(
  s: SynthCtx,
  dest: AudioNode,
  when: number,
  dur: number,
  o: { type?: OscillatorType; f0: number; f1?: number; peak: number; attack?: number; cutoff?: number; q?: number; filter?: BiquadFilterType; drive?: boolean },
): void {
  const { ctx } = s;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(Math.max(20, o.f0), when);
  if (o.f1 !== undefined && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), when + dur * 0.85);
  const g = ctx.createGain();
  env(g, when, clamp(o.attack ?? 0.008, 0.002, dur * 0.6), dur, o.peak);
  let node: AudioNode = osc;
  if (o.drive) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = s.crunch;
    node.connect(shaper);
    node = shaper;
  }
  if (o.cutoff !== undefined) {
    const f = ctx.createBiquadFilter();
    f.type = o.filter ?? 'lowpass';
    f.frequency.value = Math.max(30, o.cutoff);
    f.Q.value = o.q ?? 0.7;
    node.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(dest);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

/** Filtered noise with a frequency sweep (whoosh, splash, rumble). */
export function noise(
  s: SynthCtx,
  dest: AudioNode,
  when: number,
  dur: number,
  o: { type?: BiquadFilterType; f0: number; f1?: number; peak: number; attack?: number; q?: number; drive?: boolean },
): void {
  const { ctx } = s;
  const src = ctx.createBufferSource();
  src.buffer = s.noise;
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.setValueAtTime(Math.max(30, o.f0), when);
  if (o.f1 !== undefined && o.f1 !== o.f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), when + dur * 0.9);
  f.Q.value = o.q ?? 0.8;
  const g = ctx.createGain();
  env(g, when, clamp(o.attack ?? 0.01, 0.002, dur * 0.5), dur, o.peak);
  src.connect(f);
  let node: AudioNode = f;
  if (o.drive) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = s.crunch;
    f.connect(shaper);
    node = shaper;
  }
  node.connect(g);
  g.connect(dest);
  const len = s.noise.duration;
  const offset = Math.random() * Math.max(0.01, len - Math.min(dur, len) - 0.05);
  src.start(when, offset, Math.min(dur + 0.05, len - offset));
}

/** Inharmonic bell partials. */
export function bell(s: SynthCtx, dest: AudioNode, when: number, freq: number, dur: number, peak: number): void {
  const { ctx } = s;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0002, when);
  out.gain.linearRampToValueAtTime(Math.max(0.0003, peak), when + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.08, dur));
  out.connect(dest);
  const ratios = [1, 2.004, 2.98, 4.17];
  const levels = [1, 0.4, 0.22, 0.1];
  for (let i = 0; i < ratios.length; i++) {
    const f = freq * ratios[i];
    if (f > 15000) continue;
    const osc = ctx.createOscillator();
    osc.frequency.value = f;
    const g = ctx.createGain();
    g.gain.value = levels[i];
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }
}

/** A soft, wordless choir: detuned voices through the two formants of an open "ah". */
export function choir(s: SynthCtx, dest: AudioNode, when: number, dur: number, freqs: number[], peak: number): void {
  const { ctx } = s;
  const out = ctx.createGain();
  const rise = Math.min(0.9, dur * 0.35);
  out.gain.setValueAtTime(0, when);
  out.gain.linearRampToValueAtTime(peak, when + rise);
  out.gain.setValueAtTime(peak, when + rise + dur * 0.1);
  // Down to nothing before the voices stop: no tick at the end.
  out.gain.exponentialRampToValueAtTime(peak * 0.004, when + dur);
  out.gain.linearRampToValueAtTime(0, when + dur + 0.08);
  out.connect(dest);
  const mouth = ctx.createBiquadFilter();
  mouth.type = 'lowpass';
  mouth.frequency.value = 1700;
  mouth.Q.value = 0.4;
  for (const [f, q, g] of [[640, 2.4, 1], [1080, 3.2, 0.7]]) {
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = f;
    formant.Q.value = q;
    const level = ctx.createGain();
    level.gain.value = g;
    mouth.connect(formant);
    formant.connect(level);
    level.connect(out);
  }
  const sway = ctx.createOscillator();
  sway.frequency.value = 4.7;
  const swayDepth = ctx.createGain();
  swayDepth.gain.value = 7;
  sway.connect(swayDepth);
  sway.start(when);
  sway.stop(when + dur + 0.1);
  for (const freq of freqs) {
    for (const cents of [-9, 0, 8]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = cents;
      swayDepth.connect(osc.detune);
      const g = ctx.createGain();
      g.gain.value = 0.7 / freqs.length;
      osc.connect(g);
      g.connect(mouth);
      osc.start(when);
      osc.stop(when + dur + 0.1);
    }
  }
}

/** Small glassy pings scattered over `dur`, thinning out: light catching on something. */
export function shimmer(s: SynthCtx, dest: AudioNode, when: number, dur: number, freqs: number[], n: number, peak: number, rand: () => number): void {
  const { ctx } = s;
  for (let i = 0; i < n; i++) {
    const at = when + dur * 0.75 * (i / n) ** 1.3 + rand() * 0.03;
    const len = 0.18 + rand() * 0.35;
    const osc = ctx.createOscillator();
    osc.frequency.value = freqs[Math.floor(rand() * freqs.length)] * (1 + (rand() - 0.5) * 0.006);
    const g = ctx.createGain();
    const p = peak * (0.35 + rand() * 0.65) * (1 - (0.6 * i) / n);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(p, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + len + 0.02);
  }
}

/** A stretch of electrical ticks. */
export function sparkle(s: SynthCtx, dest: AudioNode, when: number, dur: number, peak: number, highpass: number, rand: () => number): void {
  const { ctx } = s;
  const src = ctx.createBufferSource();
  src.buffer = s.static();
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = highpass;
  // Sparks crackle; they do not hiss.
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 3600;
  soft.Q.value = 0.5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(peak, when + dur * 0.3);
  g.gain.linearRampToValueAtTime(0.0001, when + dur);
  src.connect(f);
  f.connect(soft);
  soft.connect(g);
  g.connect(dest);
  src.start(when, rand() * 1.5);
  src.stop(when + dur + 0.02);
}

/** A decoded sample with pitch and gain, optional loop (returns the source). */
export function sample(
  s: SynthCtx,
  dest: AudioNode,
  when: number,
  buffer: AudioBuffer,
  o: { rate?: number; gain?: number; loop?: boolean; attack?: number; dur?: number },
): AudioBufferSourceNode {
  const { ctx } = s;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = o.rate ?? 1;
  src.loop = o.loop ?? false;
  const g = ctx.createGain();
  const peak = o.gain ?? 1;
  if (o.attack) {
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + o.attack);
  } else g.gain.value = peak;
  if (o.dur !== undefined) {
    g.gain.setValueAtTime(peak, when + Math.max(o.attack ?? 0.01, o.dur * 0.55));
    g.gain.linearRampToValueAtTime(0, when + o.dur);
  }
  src.connect(g);
  g.connect(dest);
  src.start(when);
  if (o.dur !== undefined) src.stop(when + o.dur + 0.05);
  return src;
}
