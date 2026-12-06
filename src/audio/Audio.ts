export type Mood = 'explore' | 'combat' | 'boss' | 'victory';

export type CastKind = 'bolt' | 'nova' | 'beam' | 'heal';

type MoodDef = {
  notes: number[];
  cutoff: number;
  noteGain: number;
  level: number;
};

const MOODS: Mood[] = ['explore', 'combat', 'boss', 'victory'];

const MOOD_DEFS: Record<Mood, MoodDef> = {
  // Dm add9, airy and unresolved.
  explore: { notes: [50, 57, 65, 72], cutoff: 1500, noteGain: 1, level: 0.95 },
  // Lower, tighter Dm7; the pulse does the rest.
  combat: { notes: [50, 53, 57, 60], cutoff: 880, noteGain: 0.9, level: 0.82 },
  // Dark low D pedal with an open fifth and minor colour.
  boss: { notes: [38, 45, 53, 60], cutoff: 540, noteGain: 1.05, level: 1.0 },
  // Warm D major resolution.
  victory: { notes: [50, 54, 57, 62, 66], cutoff: 2400, noteGain: 0.82, level: 0.92 },
};

const CHOIR_LEVEL: Record<Mood, number> = {
  explore: 0.5,
  combat: 0.16,
  boss: 0.95,
  victory: 0.72,
};

const DRONE_LEVEL: Record<Mood, number> = {
  explore: 0,
  combat: 0.18,
  boss: 1,
  victory: 0,
};

const CHIME_SCALES: Record<Mood, number[]> = {
  explore: [62, 65, 67, 69, 72, 74],
  combat: [50, 53, 57, 60, 62],
  boss: [38, 45, 50, 53, 57],
  victory: [62, 66, 69, 74, 78],
};

interface MoodLayer {
  bus: GainNode;
  filter: BiquadFilterNode;
}

interface AudioEngine {
  ctx: AudioContext;
  master: GainNode;
  compressor: DynamicsCompressorNode;
  musicBus: GainNode;
  sfxBus: GainNode;
  /** Wind and other beds (#9 Ambience volume). */
  ambienceBus: GainNode;
  /** Reserved for voiced lines (#17). */
  voiceBus: GainNode;
  reverb: ConvolverNode;
  reverbReturn: GainNode;
  musicSend: GainNode;
  sfxSend: GainNode;
  noise: AudioBuffer;
  layers: Partial<Record<Mood, MoodLayer>>;
  choirGain: GainNode | null;
  bossDroneGain: GainNode | null;
  started: boolean;
}

interface ToneOptions {
  type?: OscillatorType;
  f0: number;
  f1?: number;
  peak: number;
  attack?: number;
  filterType?: BiquadFilterType;
  cutoff?: number;
  q?: number;
  detune?: number;
}

interface NoiseOptions {
  type?: BiquadFilterType;
  f0: number;
  f1?: number;
  peak: number;
  attack?: number;
  q?: number;
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/**
 * AudioDirector — a small generative score and a compact synthesized spell kit.
 * The score is four crossfaded pad layers, filtered wind, a breathy overtone
 * choir, a boss drone, sparse bells and a combat heartbeat. SFX are built from
 * oscillators and shaped noise only; no samples, no network.
 */
export class AudioDirector {
  private engine: AudioEngine | null = null;
  private currentMood: Mood = 'explore';
  private _muted = false;
  private sfxActive = 0;
  private readonly maxSfx = 24;
  private heartbeatTimer: number | null = null;
  private chimeTimer: number | null = null;

  get muted(): boolean {
    return this._muted;
  }

  init(): void {
    if (typeof window === 'undefined') return;

    if (this.engine) {
      const e = this.engine;
      this.applyMasterMute(e, false);
      if (e.ctx.state === 'running') {
        this.startMusic();
      } else {
        void e.ctx.resume().then(() => this.startMusic()).catch(() => undefined);
      }
      return;
    }

    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    let ctx: AudioContext;
    try {
      ctx = new Ctor();
    } catch {
      return;
    }

    const master = ctx.createGain();
    master.gain.value = this.effectiveMuted ? 0.0001 : 0.88 * this.volumes.master;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.28;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    const musicBus = ctx.createGain();
    musicBus.gain.value = dbToGain(-20) * this.volumes.music;
    musicBus.connect(master);

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = dbToGain(-7) * this.volumes.sfx;
    sfxBus.connect(master);

    const ambienceBus = ctx.createGain();
    ambienceBus.gain.value = dbToGain(-20) * this.volumes.ambience;
    ambienceBus.connect(master);
    const voiceBus = ctx.createGain();
    voiceBus.gain.value = this.volumes.voice;
    voiceBus.connect(master);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 3.4, 2.5);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.42;
    reverb.connect(reverbReturn);
    reverbReturn.connect(master);

    const musicSend = ctx.createGain();
    musicSend.gain.value = 0.55;
    musicBus.connect(musicSend);
    ambienceBus.connect(musicSend);
    musicSend.connect(reverb);

    const sfxSend = ctx.createGain();
    sfxSend.gain.value = 0.14;
    sfxBus.connect(sfxSend);
    sfxSend.connect(reverb);

    const noise = this.makeNoiseBuffer(ctx, 3);

    this.engine = {
      ctx,
      master,
      compressor,
      musicBus,
      sfxBus,
      ambienceBus,
      voiceBus,
      reverb,
      reverbReturn,
      musicSend,
      sfxSend,
      noise,
      layers: {},
      choirGain: null,
      bossDroneGain: null,
      started: false,
    };

    ctx.onstatechange = () => {
      if (ctx.state === 'running') this.startMusic();
    };

    this.applyMasterMute(this.engine, false);

    if (ctx.state === 'running') {
      this.startMusic();
    } else {
      void ctx.resume().then(() => this.startMusic()).catch(() => undefined);
    }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (!this.engine) return;
    this.applyMasterMute(this.engine, true);
  }

  private volumes = { master: 0.9, music: 0.8, sfx: 0.9, ambience: 0.8, voice: 1 };
  private focusMuted = false;

  private get effectiveMuted(): boolean {
    return this._muted || this.focusMuted;
  }

  /** Settings → Audio (#9): per-bus volumes, 0–1, applied with a short ramp. */
  setVolumes(volumes: { master: number; music: number; sfx: number; ambience: number; voice: number }): void {
    this.volumes = { ...volumes };
    const e = this.engine;
    if (!e) return;
    const now = e.ctx.currentTime;
    const ramp = (param: AudioParam, value: number): void => {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(Math.max(0.0001, value), now, 0.06);
    };
    ramp(e.musicBus.gain, dbToGain(-20) * volumes.music);
    ramp(e.sfxBus.gain, dbToGain(-7) * volumes.sfx);
    ramp(e.ambienceBus.gain, dbToGain(-20) * volumes.ambience);
    ramp(e.voiceBus.gain, volumes.voice);
    this.applyMasterMute(e, true);
  }

  /** Settings → Mute when unfocused (#9). */
  setFocusMuted(muted: boolean): void {
    if (this.focusMuted === muted) return;
    this.focusMuted = muted;
    if (this.engine) this.applyMasterMute(this.engine, true);
  }

  setMood(mood: Mood): void {
    if (this.currentMood === mood) return;
    this.currentMood = mood;
    if (this.engine && this.engine.started) this.applyMood(false);
  }

  cast(kind: CastKind): void {
    if (kind === 'bolt') {
      const out = this.beginSfx(0.9, this.randomPan(0.35));
      if (!out || !this.engine) return;
      const t = this.engine.ctx.currentTime + 0.012;
      this.noise(out, t, 0.36, { type: 'bandpass', f0: 480, f1: 3000, peak: 0.1, attack: 0.055, q: 1.1 });
      this.tone(out, t + 0.03, 0.34, { type: 'sine', f0: 820, f1: 1520, peak: 0.035, attack: 0.08, cutoff: 3200 });
      this.bell(out, t + 0.13, midiToFreq(86), 0.62, 0.085, this.randomPan(0.4));
      this.bell(out, t + 0.15, midiToFreq(93), 0.5, 0.045, this.randomPan(0.4));
      return;
    }

    if (kind === 'nova') {
      const out = this.beginSfx(2.1, 0);
      if (!out || !this.engine) return;
      const t = this.engine.ctx.currentTime + 0.012;
      this.noise(out, t, 1.5, { type: 'lowpass', f0: 1100, f1: 160, peak: 0.12, attack: 0.14, q: 0.7 });
      this.tone(out, t, 1.05, { type: 'sine', f0: 74, f1: 31, peak: 0.2, attack: 0.02, cutoff: 220 });
      this.bell(out, t + 0.05, midiToFreq(62), 1.5, 0.055, -0.35);
      this.bell(out, t + 0.11, midiToFreq(65), 1.6, 0.042, 0.3);
      this.bell(out, t + 0.2, midiToFreq(74), 1.3, 0.035, 0.55);
      this.tone(out, t + 0.05, 1.5, { type: 'triangle', f0: midiToFreq(57), peak: 0.028, attack: 0.25, cutoff: 900 });
      return;
    }

    if (kind === 'beam') {
      const out = this.beginSfx(1.4, -0.1);
      if (!out || !this.engine) return;
      const t = this.engine.ctx.currentTime + 0.012;
      this.noise(out, t, 0.75, { type: 'bandpass', f0: 600, f1: 2400, peak: 0.07, attack: 0.08, q: 1.4 });
      this.tone(out, t, 1.0, { type: 'triangle', f0: 220, f1: 330, peak: 0.055, attack: 0.12, cutoff: 1600, detune: -4 });
      this.tone(out, t, 1.0, { type: 'sine', f0: 330, f1: 495, peak: 0.055, attack: 0.16, detune: 5 });
      this.tone(out, t + 0.04, 0.9, { type: 'sine', f0: 660, f1: 989, peak: 0.026, attack: 0.2 });
      this.bell(out, t + 0.32, midiToFreq(81), 0.8, 0.045, 0.35);
      return;
    }

    const out = this.beginSfx(1.7, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    const healNotes = [74, 77, 81, 86];
    for (let i = 0; i < healNotes.length; i++) {
      this.bell(out, t + i * 0.085, midiToFreq(healNotes[i]), 0.85, 0.05 - i * 0.004, (i - 1.5) * 0.22);
    }
    this.tone(out, t, 1.2, { type: 'sine', f0: midiToFreq(50), peak: 0.04, attack: 0.3, cutoff: 800 });
    this.tone(out, t, 1.2, { type: 'sine', f0: midiToFreq(57), peak: 0.032, attack: 0.4, cutoff: 900 });
    this.noise(out, t + 0.05, 0.9, { type: 'bandpass', f0: 1400, f1: 2800, peak: 0.025, attack: 0.3, q: 1.2 });
  }

  /** Soft lift and thump for a jump. */
  jump(): void {
    const out = this.beginSfx(0.45, this.randomPan(0.12));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.008;
    this.noise(out, t, 0.2, { type: 'bandpass', f0: 340, f1: 780, peak: 0.045, attack: 0.04, q: 0.85 });
    this.tone(out, t, 0.2, { type: 'sine', f0: 138, f1: 196, peak: 0.03, attack: 0.025, cutoff: 620 });
    this.tone(out, t + 0.03, 0.16, { type: 'triangle', f0: 220, f1: 300, peak: 0.012, attack: 0.03, cutoff: 1200 });
  }

  /** Short airy whoosh for the Shift dash. */
  dash(): void {
    const out = this.beginSfx(0.55, this.randomPan(0.2));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.008;
    this.noise(out, t, 0.32, { type: 'bandpass', f0: 280, f1: 2200, peak: 0.075, attack: 0.035, q: 0.9 });
    this.noise(out, t + 0.05, 0.28, { type: 'highpass', f0: 900, f1: 2600, peak: 0.028, attack: 0.05, q: 0.7 });
    this.tone(out, t, 0.28, { type: 'sine', f0: 180, f1: 92, peak: 0.045, attack: 0.018, cutoff: 500 });
  }

  impact(heavy = false): void {
    const dur = heavy ? 1.25 : 0.8;
    const out = this.beginSfx(dur, this.randomPan(0.25));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.01;
    const low = heavy ? 86 : 110;
    this.tone(out, t, heavy ? 0.55 : 0.3, { type: 'sine', f0: low, f1: heavy ? 28 : 46, peak: heavy ? 0.2 : 0.14, attack: 0.008, cutoff: 240 });
    this.noise(out, t, heavy ? 0.42 : 0.18, { type: 'bandpass', f0: heavy ? 900 : 1300, f1: 400, peak: heavy ? 0.075 : 0.045, attack: 0.004, q: 0.9 });
    if (heavy) {
      this.tone(out, t + 0.02, 0.7, { type: 'sine', f0: 62, f1: 30, peak: 0.12, attack: 0.02, cutoff: 160 });
      this.noise(out, t + 0.05, 0.8, { type: 'lowpass', f0: 600, f1: 140, peak: 0.05, attack: 0.05, q: 0.6 });
    }
  }

  hurt(): void {
    const out = this.beginSfx(0.5, this.randomPan(0.18));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.01;
    this.tone(out, t, 0.22, { type: 'sine', f0: 138, f1: 78, peak: 0.1, attack: 0.006, cutoff: 360 });
    this.noise(out, t, 0.12, { type: 'lowpass', f0: 520, f1: 240, peak: 0.04, attack: 0.004, q: 0.7 });
  }

  pickup(rarity = 0): void {
    const r = Math.floor(clamp(rarity, 0, 4));
    const out = this.beginSfx(1.15, this.randomPan(0.3));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.01;
    const scale = [74, 77, 79, 81, 84, 86];
    const count = 2 + r;
    for (let i = 0; i < count; i++) {
      this.bell(
        out,
        t + i * 0.05,
        midiToFreq(scale[Math.min(scale.length - 1, i + r)]),
        0.55 + i * 0.05,
        0.045,
        (i - count * 0.5) * 0.2,
      );
    }
    this.noise(out, t, 0.3, { type: 'highpass', f0: 2800, f1: 4800, peak: 0.016 + r * 0.003, attack: 0.02, q: 0.6 });
  }

  levelUp(): void {
    const out = this.beginSfx(3.0, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    const notes = [74, 77, 81, 84, 86];
    for (let i = 0; i < notes.length; i++) {
      this.bell(out, t + i * 0.095, midiToFreq(notes[i]), 1.25, 0.065, (i - 2) * 0.2);
    }
    this.bell(out, t + 0.9, midiToFreq(93), 1.4, 0.045, 0.4);
    this.tone(out, t, 2.0, { type: 'triangle', f0: midiToFreq(50), peak: 0.045, attack: 0.35, cutoff: 1100 });
    this.tone(out, t, 2.0, { type: 'sine', f0: midiToFreq(57), peak: 0.035, attack: 0.45, cutoff: 1200 });
    this.noise(out, t + 0.15, 1.3, { type: 'bandpass', f0: 1600, f1: 3400, peak: 0.028, attack: 0.4, q: 1.2 });
  }

  waystone(): void {
    const out = this.beginSfx(4.4, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    this.bell(out, t + 0.05, midiToFreq(86), 2.6, 0.055, -0.35);
    this.bell(out, t + 0.75, midiToFreq(81), 2.2, 0.045, 0.4);
    this.bell(out, t + 1.4, midiToFreq(74), 2.0, 0.038, 0.1);
    const chord = [38, 45, 50, 53, 57, 62];
    for (let i = 0; i < chord.length; i++) {
      this.tone(out, t + i * 0.03, 3.4, {
        type: 'sine',
        f0: midiToFreq(chord[i]),
        peak: 0.055 - i * 0.005,
        attack: 0.55 + i * 0.05,
        cutoff: 850,
        detune: i % 2 === 0 ? -3 : 3,
      });
    }
    this.tone(out, t, 1.0, { type: 'sine', f0: 58, f1: 29, peak: 0.16, attack: 0.03, cutoff: 160 });
    this.noise(out, t, 2.2, { type: 'lowpass', f0: 300, f1: 1100, peak: 0.06, attack: 0.7, q: 0.6 });
    this.noise(out, t + 0.2, 2.6, { type: 'bandpass', f0: 1500, f1: 2600, peak: 0.025, attack: 0.9, q: 1.2 });
  }

  /** #15 perfect dodge: a bright glass chime over a falling hush (witch time). */
  witchTime(): void {
    const out = this.beginSfx(1.8, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.008;
    this.bell(out, t, midiToFreq(91), 1.4, 0.07, -0.2);
    this.bell(out, t + 0.06, midiToFreq(98), 1.2, 0.045, 0.25);
    this.tone(out, t, 1.2, { type: 'sine', f0: 880, f1: 220, peak: 0.04, attack: 0.02, cutoff: 1800 });
    this.noise(out, t, 1.0, { type: 'bandpass', f0: 4200, f1: 900, peak: 0.03, attack: 0.01, q: 0.8 });
  }

  /** #15 parry: a metallic ring with a hard transient. */
  parry(): void {
    const out = this.beginSfx(1.2, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.005;
    this.noise(out, t, 0.08, { type: 'highpass', f0: 2600, f1: 2600, peak: 0.12, attack: 0.002, q: 0.7 });
    this.bell(out, t, midiToFreq(88), 0.9, 0.08, 0.1);
    this.bell(out, t + 0.004, midiToFreq(95) * 1.013, 0.7, 0.05, -0.1);
    this.tone(out, t, 0.25, { type: 'triangle', f0: 1320, f1: 1180, peak: 0.05, attack: 0.002, cutoff: 5200 });
  }

  enemyDeath(): void {
    const out = this.beginSfx(1.4, this.randomPan(0.3));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.01;
    this.noise(out, t, 0.85, { type: 'bandpass', f0: 2200, f1: 260, peak: 0.075, attack: 0.03, q: 1.1 });
    this.tone(out, t + 0.05, 0.7, { type: 'sine', f0: 880, f1: 240, peak: 0.028, attack: 0.04 });
    this.tone(out, t + 0.14, 0.7, { type: 'sine', f0: 660, f1: 180, peak: 0.022, attack: 0.06 });
    this.tone(out, t + 0.02, 0.28, { type: 'sine', f0: 90, f1: 48, peak: 0.07, attack: 0.005, cutoff: 220 });
    this.noise(out, t + 0.3, 0.4, { type: 'highpass', f0: 3200, peak: 0.018, attack: 0.08, q: 0.7 });
  }

  bossAwaken(): void {
    const out = this.beginSfx(4.2, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    this.tone(out, t, 2.8, { type: 'sawtooth', f0: 36.7, peak: 0.055, attack: 0.45, cutoff: 210, q: 0.5, detune: -5 });
    this.tone(out, t, 2.8, { type: 'sawtooth', f0: 55, peak: 0.042, attack: 0.55, cutoff: 260, q: 0.5, detune: 4 });
    this.tone(out, t, 2.4, { type: 'sine', f0: 73.4, peak: 0.045, attack: 0.4, cutoff: 190 });
    this.tone(out, t, 1.0, { type: 'sine', f0: 55, f1: 26, peak: 0.18, attack: 0.02, cutoff: 150 });
    this.noise(out, t, 2.2, { type: 'lowpass', f0: 700, f1: 120, peak: 0.1, attack: 0.12, q: 0.6 });
    this.bell(out, t + 1.0, midiToFreq(50), 2.6, 0.05, -0.2);
    for (let i = 0; i < 3; i++) {
      this.tone(out, t + 0.2, 2.6, {
        type: 'sine',
        f0: midiToFreq([62, 69, 74][i]),
        peak: 0.022,
        attack: 1.0,
        cutoff: 900,
        detune: i === 1 ? 4 : -3,
      });
    }
  }

  /** Emberwick's chapel bell (#24) tolling as it falls: three slow, low strikes. */
  chapelBell(pan = 0): void {
    const out = this.beginSfx(4.4, pan);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    for (let i = 0; i < 3; i++) {
      this.bell(out, t + i * 0.62, midiToFreq(55 - i), 2.6 - i * 0.4, 0.09 - i * 0.02, pan);
      this.bell(out, t + i * 0.62 + 0.004, midiToFreq(67 - i), 1.8, 0.035, pan);
    }
  }

  victory(): void {
    const out = this.beginSfx(3.7, 0);
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.012;
    const bells = [74, 78, 81, 86, 90];
    for (let i = 0; i < bells.length; i++) {
      this.bell(out, t + i * 0.13, midiToFreq(bells[i]), 1.6, 0.06 - i * 0.004, (i - 2) * 0.22);
    }
    this.tone(out, t, 2.8, { type: 'triangle', f0: midiToFreq(50), peak: 0.04, attack: 0.3, cutoff: 1400 });
    this.tone(out, t, 2.8, { type: 'sine', f0: midiToFreq(54), peak: 0.035, attack: 0.4, cutoff: 1600 });
    this.tone(out, t, 2.8, { type: 'sine', f0: midiToFreq(57), peak: 0.028, attack: 0.5, cutoff: 1600 });
    this.tone(out, t, 2.6, { type: 'sine', f0: midiToFreq(62), peak: 0.024, attack: 0.6, cutoff: 1800 });
    this.bell(out, t + 1.5, midiToFreq(98), 1.5, 0.03, 0.3);
  }

  ui(): void {
    const out = this.beginSfx(0.25, this.randomPan(0.15));
    if (!out || !this.engine) return;
    const t = this.engine.ctx.currentTime + 0.008;
    this.tone(out, t, 0.075, { type: 'sine', f0: 1240, f1: 980, peak: 0.045, attack: 0.004, cutoff: 3600 });
    this.noise(out, t, 0.035, { type: 'highpass', f0: 3200, peak: 0.012, attack: 0.002, q: 0.5 });
  }

  // ------------------------------------------------------------------ score

  private startMusic(): void {
    const e = this.engine;
    if (!e || e.started || e.ctx.state !== 'running') return;
    e.started = true;

    this.createMoodLayers(e);
    this.createChoir(e);
    this.createBossDrone(e);
    this.createWind(e);
    this.applyMood(true);

    this.scheduleChime(8000 + Math.random() * 8000);
    this.heartbeatTimer = window.setInterval(() => this.heartbeat(), 2300);
  }

  private createMoodLayers(e: AudioEngine): void {
    for (const mood of MOODS) {
      const def = MOOD_DEFS[mood];
      const bus = e.ctx.createGain();
      bus.gain.value = 0.0001;
      bus.connect(e.musicBus);

      const filter = e.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = def.cutoff;
      filter.Q.value = 0.35;

      const breath = e.ctx.createGain();
      breath.gain.value = 0.82;
      filter.connect(breath);
      breath.connect(bus);

      const filterLfo = e.ctx.createOscillator();
      filterLfo.type = 'sine';
      filterLfo.frequency.value = 0.027 + Math.random() * 0.025;
      const filterDepth = e.ctx.createGain();
      filterDepth.gain.value = def.cutoff * 0.16;
      filterLfo.connect(filterDepth);
      filterDepth.connect(filter.frequency);
      filterLfo.start();

      const breathLfo = e.ctx.createOscillator();
      breathLfo.type = 'sine';
      breathLfo.frequency.value = 0.041 + Math.random() * 0.025;
      const breathDepth = e.ctx.createGain();
      breathDepth.gain.value = 0.12;
      breathLfo.connect(breathDepth);
      breathDepth.connect(breath.gain);
      breathLfo.start();

      const driftLfo = e.ctx.createOscillator();
      driftLfo.type = 'sine';
      driftLfo.frequency.value = 0.013 + Math.random() * 0.014;
      const driftDepth = e.ctx.createGain();
      driftDepth.gain.value = 3.5;
      driftLfo.connect(driftDepth);
      driftLfo.start();

      for (let i = 0; i < def.notes.length; i++) {
        const freq = midiToFreq(def.notes[i]);
        const pan = ((i / Math.max(1, def.notes.length - 1)) * 2 - 1) * 0.45;
        const notePan = e.ctx.createStereoPanner();
        notePan.pan.value = pan;
        notePan.connect(filter);

        const sine = e.ctx.createOscillator();
        sine.type = 'sine';
        sine.frequency.value = freq;
        sine.detune.value = -4 + (i % 2) * 2;
        const sineGain = e.ctx.createGain();
        sineGain.gain.value = 0.23 * def.noteGain;
        sine.connect(sineGain);
        sineGain.connect(notePan);
        driftDepth.connect(sine.detune);
        sine.start();

        const tri = e.ctx.createOscillator();
        tri.type = 'triangle';
        tri.frequency.value = freq * 1.0015;
        tri.detune.value = 6;
        const triGain = e.ctx.createGain();
        triGain.gain.value = 0.1 * def.noteGain;
        tri.connect(triGain);
        triGain.connect(notePan);
        driftDepth.connect(tri.detune);
        tri.start();
      }

      e.layers[mood] = { bus, filter };
    }
  }

  private createChoir(e: AudioEngine): void {
    const gain = e.ctx.createGain();
    gain.gain.value = 0.0001;
    const filter = e.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.4;
    filter.connect(gain);
    gain.connect(e.musicBus);
    e.choirGain = gain;

    const vibrato = e.ctx.createOscillator();
    vibrato.type = 'sine';
    vibrato.frequency.value = 0.085;
    const vibDepth = e.ctx.createGain();
    vibDepth.gain.value = 2.8;
    vibrato.connect(vibDepth);
    vibrato.start();

    const notes = [62, 69, 74, 77];
    const levels = [0.038, 0.03, 0.022, 0.014];
    for (let i = 0; i < notes.length; i++) {
      const osc = e.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToFreq(notes[i]);
      osc.detune.value = i % 2 === 0 ? -5 : 5;
      const panner = e.ctx.createStereoPanner();
      panner.pan.value = (i / (notes.length - 1)) * 1.2 - 0.6;
      const g = e.ctx.createGain();
      g.gain.value = levels[i];
      osc.connect(g);
      g.connect(panner);
      panner.connect(filter);
      vibDepth.connect(osc.detune);
      osc.start();
    }
  }

  private createBossDrone(e: AudioEngine): void {
    const bus = e.ctx.createGain();
    bus.gain.value = 0.0001;
    const filter = e.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 95;
    filter.Q.value = 0.8;
    filter.connect(bus);
    bus.connect(e.musicBus);
    e.bossDroneGain = bus;

    const freqs = [36.71, 36.93, 55.0];
    const levels = [0.07, 0.06, 0.028];
    for (let i = 0; i < freqs.length; i++) {
      const osc = e.ctx.createOscillator();
      osc.type = i === 2 ? 'triangle' : 'sine';
      osc.frequency.value = freqs[i];
      osc.detune.value = i === 1 ? 4 : 0;
      const g = e.ctx.createGain();
      g.gain.value = levels[i];
      osc.connect(g);
      g.connect(filter);
      osc.start();
    }

    const lfo = e.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.035;
    const depth = e.ctx.createGain();
    depth.gain.value = 18;
    lfo.connect(depth);
    depth.connect(filter.frequency);
    lfo.start();
  }

  private createWind(e: AudioEngine): void {
    const makeLayer = (
      pan: number,
      filterType: BiquadFilterType,
      cutoff: number,
      q: number,
      level: number,
      lfoRate: number,
      lfoDepth: number,
      offset: number,
    ): void => {
      const src = e.ctx.createBufferSource();
      src.buffer = e.noise;
      src.loop = true;
      const filter = e.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = cutoff;
      filter.Q.value = q;
      const gain = e.ctx.createGain();
      gain.gain.value = 0.0001;
      const panner = e.ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(e.ambienceBus);
      gain.gain.setTargetAtTime(level, e.ctx.currentTime + 0.05, 2.6);

      const lfo = e.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = lfoRate;
      const depth = e.ctx.createGain();
      depth.gain.value = lfoDepth;
      lfo.connect(depth);
      depth.connect(filter.frequency);
      lfo.start();
      src.start(e.ctx.currentTime + 0.02, offset);
    };

    makeLayer(-0.55, 'lowpass', 380, 0.6, 0.23, 0.047, 150, 0.1);
    makeLayer(0.55, 'bandpass', 1150, 0.7, 0.07, 0.033, 300, 1.1);
    makeLayer(0.12, 'bandpass', 2500, 0.8, 0.028, 0.021, 500, 2.0);
  }

  private applyMood(initial: boolean): void {
    const e = this.engine;
    if (!e || !e.started) return;
    const now = e.ctx.currentTime;
    const tc = initial ? 2.0 : 1.25;

    for (const mood of MOODS) {
      const layer = e.layers[mood];
      if (!layer) continue;
      const target = mood === this.currentMood ? MOOD_DEFS[mood].level : 0.0001;
      layer.bus.gain.cancelScheduledValues(now);
      layer.bus.gain.setTargetAtTime(target, now, tc);
    }

    if (e.choirGain) {
      const target = CHOIR_LEVEL[this.currentMood];
      e.choirGain.gain.cancelScheduledValues(now);
      e.choirGain.gain.setTargetAtTime(target, now, tc * 1.2);
    }
    if (e.bossDroneGain) {
      const target = DRONE_LEVEL[this.currentMood];
      e.bossDroneGain.gain.cancelScheduledValues(now);
      e.bossDroneGain.gain.setTargetAtTime(target, now, tc);
    }
  }

  private applyMasterMute(e: AudioEngine, ramp: boolean): void {
    const now = e.ctx.currentTime;
    const target = this.effectiveMuted ? 0.0001 : Math.max(0.0001, 0.88 * this.volumes.master);
    e.master.gain.cancelScheduledValues(now);
    if (ramp) {
      e.master.gain.setTargetAtTime(target, now, this.effectiveMuted ? 0.05 : 0.3);
    } else {
      e.master.gain.setValueAtTime(target, now);
    }
  }

  private scheduleChime(delay: number): void {
    if (!this.engine) return;
    if (this.chimeTimer !== null) window.clearTimeout(this.chimeTimer);
    this.chimeTimer = window.setTimeout(() => {
      this.chimeTimer = null;
      if (this.canMusic()) this.playChime();
      if (this.engine) this.scheduleChime(8000 + Math.random() * 12000);
    }, delay);
  }

  private playChime(): void {
    const out = this.beginMusicVoice(3.4, this.randomPan(0.65));
    if (!out || !this.engine) return;
    const scale = CHIME_SCALES[this.currentMood];
    const midi = scale[Math.floor(Math.random() * scale.length)];
    const octave = this.currentMood === 'boss' ? 0 : Math.random() < 0.3 ? 12 : 0;
    const t = this.engine.ctx.currentTime + 0.02;
    this.bell(out, t, midiToFreq(midi + octave), 2.9, 0.32, this.randomPan(0.4));
    if (Math.random() < 0.3) {
      this.bell(out, t + 1.1, midiToFreq(midi + octave + 7), 1.8, 0.1, this.randomPan(0.5));
    }
  }

  private heartbeat(): void {
    if (!this.canMusic()) return;
    if (this.currentMood !== 'combat' && this.currentMood !== 'boss') return;
    const e = this.engine;
    if (!e) return;
    const out = this.beginMusicVoice(1.2, 0);
    if (!out) return;
    const t = e.ctx.currentTime + 0.03;
    const boss = this.currentMood === 'boss';
    const peak = boss ? 0.36 : 0.22;
    this.thump(out, t, boss ? 46 : 56, peak);
    this.thump(out, t + 0.23, boss ? 42 : 51, peak * 0.55);
  }

  private thump(dest: AudioNode, when: number, freq: number, peak: number): void {
    const e = this.engine;
    if (!e) return;
    const ctx = e.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.45, when);
    osc.frequency.exponentialRampToValueAtTime(freq, when + 0.16);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 120;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.36);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + 0.4);
  }

  // -------------------------------------------------------------------- sfx

  private beginSfx(duration: number, pan: number): GainNode | null {
    const e = this.engine;
    if (!e || e.ctx.state !== 'running' || this._muted || !this.pageVisible()) return null;
    if (this.sfxActive >= this.maxSfx) return null;
    this.sfxActive++;
    return this.connectVoice(e.ctx, e.sfxBus, duration + 0.4, pan, true);
  }

  private beginMusicVoice(duration: number, pan: number): GainNode | null {
    const e = this.engine;
    if (!e || !e.started || e.ctx.state !== 'running' || this._muted || !this.pageVisible()) return null;
    return this.connectVoice(e.ctx, e.musicBus, duration + 0.3, pan, false);
  }

  private connectVoice(
    ctx: AudioContext,
    bus: AudioNode,
    duration: number,
    pan: number,
    isSfx: boolean,
  ): GainNode {
    const input = ctx.createGain();
    input.gain.value = 1;
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    input.connect(panner);
    panner.connect(bus);
    window.setTimeout(
      () => {
        try {
          input.disconnect();
          panner.disconnect();
        } catch {
          // The graph may already be gone on page teardown.
        }
        if (isSfx) this.sfxActive = Math.max(0, this.sfxActive - 1);
      },
      (duration + 0.35) * 1000,
    );
    return input;
  }

  private tone(dest: AudioNode, when: number, dur: number, opts: ToneOptions): void {
    const e = this.engine;
    if (!e) return;
    const ctx = e.ctx;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    const f0 = Math.max(20, opts.f0);
    osc.frequency.setValueAtTime(f0, when);
    if (opts.f1 !== undefined && opts.f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), when + dur * 0.82);
    }
    osc.detune.value = opts.detune ?? 0;

    const gain = ctx.createGain();
    const peak = Math.max(0.0002, opts.peak);
    const attack = clamp(opts.attack ?? 0.01, 0.002, dur * 0.6);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    let node: AudioNode = osc;
    if (opts.cutoff !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType ?? 'lowpass';
      filter.frequency.value = Math.max(30, opts.cutoff);
      filter.Q.value = opts.q ?? 0.7;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(dest);
    osc.start(when);
    osc.stop(when + dur + 0.08);
  }

  private noise(dest: AudioNode, when: number, dur: number, opts: NoiseOptions): void {
    const e = this.engine;
    if (!e) return;
    const ctx = e.ctx;
    const src = ctx.createBufferSource();
    src.buffer = e.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.frequency.setValueAtTime(Math.max(30, opts.f0), when);
    if (opts.f1 !== undefined && opts.f1 !== opts.f0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.f1), when + dur * 0.9);
    }
    filter.Q.value = opts.q ?? 0.8;

    const gain = ctx.createGain();
    const peak = Math.max(0.0002, opts.peak);
    const attack = clamp(opts.attack ?? 0.01, 0.002, dur * 0.5);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    const offset = Math.random() * Math.max(0.01, src.buffer.duration - Math.min(dur, src.buffer.duration) - 0.05);
    src.start(when, offset, Math.min(dur, src.buffer.duration - offset));
    src.stop(when + dur + 0.03);
  }

  private bell(dest: AudioNode, when: number, freq: number, dur: number, peak: number, pan = 0): void {
    const e = this.engine;
    if (!e) return;
    const ctx = e.ctx;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0002, when);
    out.gain.linearRampToValueAtTime(Math.max(0.0003, peak), when + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.08, dur));

    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    out.connect(panner);
    panner.connect(dest);

    const ratios = [1, 2.004, 2.98, 4.17, 5.43];
    const levels = [1, 0.4, 0.24, 0.12, 0.055];
    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratios[i];
      if (osc.frequency.value > 15000) continue;
      const g = ctx.createGain();
      g.gain.value = levels[i];
      osc.connect(g);
      g.connect(out);
      osc.start(when);
      osc.stop(when + dur + 0.08);
    }
  }

  private canMusic(): boolean {
    const e = this.engine;
    return !!e && e.started && e.ctx.state === 'running' && !this._muted && this.pageVisible();
  }

  private pageVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
  }

  private randomPan(amount: number): number {
    return (Math.random() * 2 - 1) * amount;
  }

  private makeNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.6;
      }
    }
    return buffer;
  }

  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const n = Math.random() * 2 - 1;
        smooth = smooth * 0.32 + n * 0.68;
        data[i] = smooth * env * 0.5;
      }
      // A few early reflections give the space a stone-hall edge.
      data[Math.floor(length * 0.011)] += 0.18;
      data[Math.floor(length * 0.027) + ch * 37] -= 0.12;
      data[Math.floor(length * 0.058) + ch * 71] += 0.08;
    }
    return buffer;
  }
}
