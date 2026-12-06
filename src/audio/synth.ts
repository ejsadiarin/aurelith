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
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + o.attack);
  } else g.gain.value = peak;
  if (o.dur !== undefined) {
    g.gain.setValueAtTime(peak, when + Math.max(0.01, o.dur * 0.7));
    g.gain.exponentialRampToValueAtTime(0.0001, when + o.dur);
  }
  src.connect(g);
  g.connect(dest);
  src.start(when);
  if (o.dur !== undefined) src.stop(when + o.dur + 0.05);
  return src;
}
