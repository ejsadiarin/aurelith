/**
 * Plays cue layers into any audio context (#108): the game's live one, or the
 * offline one `scripts/audio-levels.ts` renders to measure and draw them.
 */
import { pickIndex, vary, type ChargeLayer, type CueLayer, type SampleFamily, type SampleLayer } from './cues';
import { bell, choir, midiToFreq, noise, sample, shimmer, sparkle, tone, type SynthCtx } from './synth';

export interface CueSource {
  synth: SynthCtx;
  samples: ReadonlyMap<SampleFamily, AudioBuffer[]>;
  /** The member each family played last (never twice in a row). */
  lastPick: Map<SampleFamily, number>;
  rand: () => number;
}

function sampleSeconds(l: SampleLayer, samples: CueSource['samples']): number {
  if (l.dur !== undefined) return (l.at ?? 0) + l.dur;
  // The longest member, at the slowest `vary` may play it.
  let len = 0;
  for (const b of samples.get(l.family) ?? []) len = Math.max(len, b.duration);
  return (l.at ?? 0) + (len || 0.5) / ((l.rate ?? 1) * 0.96);
}

export function layerSeconds(layer: CueLayer | undefined, samples: CueSource['samples']): number {
  if (!layer) return 0;
  let d = 0.1;
  for (const l of layer.synth ?? []) d = Math.max(d, (l.at ?? 0) + l.dur);
  for (const l of layer.samples ?? []) d = Math.max(d, sampleSeconds(l, samples));
  return d;
}

export function playLayer(src: CueSource, layer: CueLayer, out: AudioNode, t: number, gain: number): void {
  const { synth: s, rand } = src;
  const { ctx } = s;
  for (const l of layer.samples ?? []) {
    const buffers = src.samples.get(l.family);
    if (!buffers?.length || (l.odds !== undefined && rand() >= l.odds)) continue;
    const i = pickIndex(l.family, rand, src.lastPick.get(l.family) ?? -1) % buffers.length;
    src.lastPick.set(l.family, i);
    const v = vary(rand);
    let dest = out;
    for (const [type, frequency] of [['lowpass', l.lp], ['highpass', l.hp]] as const) {
      if (frequency === undefined) continue;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = 0.5;
      f.connect(dest);
      dest = f;
    }
    sample(s, dest, t + (l.at ?? 0), buffers[i], { rate: (l.rate ?? 1) * v.rate, gain: l.gain * v.gain * gain, attack: l.in, dur: l.dur, loop: l.dur !== undefined && l.dur * (l.rate ?? 1) > buffers[i].duration });
  }
  for (const l of layer.synth ?? []) {
    const at = t + (l.at ?? 0);
    const r = vary(rand).rate;
    const peak = l.peak * gain;
    switch (l.k) {
      case 'sub':
        tone(s, out, at, l.dur, { f0: l.f0 * r, f1: l.f1, peak, attack: 0.004, cutoff: 180 });
        break;
      case 'whoosh':
        noise(s, out, at, l.dur, { type: 'bandpass', f0: l.f0 * r, f1: l.f1 * r, peak, attack: l.dur * 0.35, q: l.q ?? 0.9 });
        break;
      case 'crunch':
        noise(s, out, at, l.dur, { type: 'lowpass', f0: l.f0 * r, f1: l.f1, peak, attack: 0.004, q: 0.7, drive: true });
        break;
      case 'zap':
        tone(s, out, at, l.dur, { type: l.wave, f0: l.f0 * r, f1: l.f1 * r, peak, attack: Math.max(0.006, l.dur * 0.2), cutoff: 6000 });
        break;
      case 'bell':
        bell(s, out, at, midiToFreq(l.midi) * r, l.dur, peak);
        break;
      case 'choir':
        // The pitch of a chord stays put: ±4 % would be a wrong note against the score.
        choir(s, out, at, l.dur, l.midi.map(midiToFreq), peak);
        break;
      case 'shimmer':
        shimmer(s, out, at, l.dur, l.midi.map(midiToFreq), l.n ?? 10, peak, rand);
        break;
      case 'static':
        sparkle(s, out, at, l.dur, peak, l.hp ?? 900, rand);
        break;
      case 'splash':
        noise(s, out, at, l.dur, { type: 'bandpass', f0: l.f0 * r * 2.2, f1: l.f0 * r * 0.6, peak, attack: 0.008, q: 0.8 });
        tone(s, out, at + 0.02, l.dur * 0.4, { type: 'sine', f0: l.f0 * r * 0.9, f1: l.f0 * r * 2.4, peak: peak * 0.35, attack: 0.004 });
        break;
    }
  }
}

/** Seconds the breath takes to come in, and how far a full charge settles back while it is held. */
export const CHARGE = { fadeIn: 0.7, rest: 0.45, settleAfter: 0.4, settle: 0.7, settleTime: 1.2 };

/**
 * The sound of a held charge: a filtered breath of the element with a few
 * quiet, steady partials over it. Its light opens and it swells as the charge
 * fills; no pitch ever climbs, and a full charge settles back while it is held.
 */
export class ChargeVoice {
  private readonly out: GainNode;
  private readonly filters: BiquadFilterNode[] = [];
  private readonly shimmerGain: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private level = -1;
  private fullAt = -1;
  private settled = false;

  constructor(private readonly src: CueSource, dest: AudioNode, private readonly layer: ChargeLayer, now: number) {
    const { ctx } = src.synth;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0.0001, now);
    this.out.gain.linearRampToValueAtTime(layer.gain * CHARGE.rest, now + CHARGE.fadeIn);
    this.out.connect(dest);

    for (const bed of layer.beds) {
      const buffer = bed.family === 'static' ? src.synth.static() : src.samples.get(bed.family)?.[0] ?? src.synth.noise;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      node.playbackRate.value = bed.rate ?? 1;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = layer.from;
      lp.Q.value = 0.3;
      const g = ctx.createGain();
      // The bare noise buffer (no samples) is far louder than a levelled recording.
      g.gain.value = bed.gain * (buffer === src.synth.noise ? 0.12 : 1);
      node.connect(lp);
      lp.connect(g);
      g.connect(this.out);
      node.start(now, src.rand() * buffer.duration * 0.5);
      this.filters.push(lp);
      this.sources.push(node);
    }

    this.shimmerGain = ctx.createGain();
    this.shimmerGain.gain.value = 0.0001;
    this.shimmerGain.connect(this.out);
    layer.notes.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = midiToFreq(midi);
      const g = ctx.createGain();
      g.gain.value = 0.5 / layer.notes.length;
      // Each partial breathes at its own slow rate, so none of them stands still as a tone.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.37 + i * 0.23;
      const depth = ctx.createGain();
      depth.gain.value = 0.42 / layer.notes.length;
      lfo.connect(depth);
      depth.connect(g.gain);
      osc.connect(g);
      g.connect(this.shimmerGain);
      osc.start(now);
      lfo.start(now + i * 0.3);
      this.sources.push(osc, lfo);
    });
  }

  /** `ratio` 0–1; `now` is the context's time. */
  set(ratio: number, now: number): void {
    const { layer } = this;
    if (ratio >= 0.999 && this.fullAt < 0) this.fullAt = now;
    const settle = this.fullAt >= 0 && now - this.fullAt > CHARGE.settleAfter;
    // Called every frame: only a real change becomes automation.
    if (Math.abs(ratio - this.level) < 0.02 && settle === this.settled) return;
    this.level = ratio;
    this.settled = settle;
    const swell = CHARGE.rest + (1 - CHARGE.rest) * ratio;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(layer.gain * swell * (settle ? CHARGE.settle : 1), now, settle ? CHARGE.settleTime : 0.3);
    for (const f of this.filters) f.frequency.setTargetAtTime(layer.from + (layer.to - layer.from) * ratio, now, 0.2);
    this.shimmerGain.gain.setTargetAtTime((layer.shimmer ?? 0.06) * ratio, now, 0.25);
  }

  stop(now: number, released: boolean): void {
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0.0001, now, released ? 0.05 : 0.12);
    for (const s of this.sources) s.stop(now + 0.8);
  }

  disconnect(): void {
    this.out.disconnect();
  }
}
