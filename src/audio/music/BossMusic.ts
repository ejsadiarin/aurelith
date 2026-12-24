/**
 * The Warden's music (#152): one song for the fight, a fiercer one for its last
 * phase. Each repeats under a long crossfade so the seam is never heard. Missing
 * files leave the synthesized boss mood playing, as before.
 */
const SONGS = { keeper: 'boss_keeper', unmade: 'boss_unmade' } as const;
type Song = keyof typeof SONGS;
/** Seconds a song overlaps itself when it comes round, and one song the other. */
const SEAM = 5;

interface Playing {
  song: Song;
  gain: GainNode;
  source: AudioBufferSourceNode;
  timer: number;
}

export class BossMusic {
  private readonly buffers = new Map<Song, Promise<AudioBuffer | null>>();
  private playing: Playing | null = null;
  private wanted: Song | null = null;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly base: string, private readonly onState: (playing: boolean) => void) {}

  get song(): Song | null {
    return this.playing?.song ?? null;
  }

  private load(song: Song): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(song);
    if (!buffer) {
      buffer = fetch(`${this.base}assets/audio/music/${SONGS[song]}.ogg`)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
        .then((data) => this.ctx.decodeAudioData(data))
        .catch(() => null);
      this.buffers.set(song, buffer);
    }
    return buffer;
  }

  /** Fetch the first song, so it can begin on the beat. */
  ready(): void {
    void this.load('keeper');
  }

  /** 0: no boss. 1 and 2: the fight. 3: the last phase. */
  phase(phase: number): void {
    const wanted: Song | null = phase === 0 ? null : phase >= 3 ? 'unmade' : 'keeper';
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    if (!wanted) {
      this.leave(3.2);
      this.onState(false);
      return;
    }
    if (wanted === 'keeper') void this.load('unmade');
    void this.load(wanted).then((buffer) => {
      if (this.wanted !== wanted) return;
      if (!buffer) {
        this.leave(2);
        this.onState(false);
        return;
      }
      this.start(wanted, buffer, this.playing ? 1.4 : 0.05);
      this.onState(true);
    });
  }

  private start(song: Song, buffer: AudioBuffer, rise: number): void {
    this.leave(Math.max(1.6, rise * 1.2));
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + rise);
    gain.connect(this.out);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start(now + 0.01);
    source.onended = () => gain.disconnect();
    const again = Math.max(8, buffer.duration - SEAM);
    this.playing = {
      song,
      gain,
      source,
      timer: window.setTimeout(() => {
        if (this.wanted === song) this.start(song, buffer, SEAM);
      }, again * 1000),
    };
  }

  private leave(seconds: number): void {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    window.clearTimeout(p.timer);
    const now = this.ctx.currentTime;
    p.gain.gain.cancelScheduledValues(now);
    p.gain.gain.setTargetAtTime(0.0001, now, seconds / 4);
    p.source.stop(now + seconds + 0.3);
  }

  dispose(): void {
    this.wanted = null;
    this.leave(0.05);
    this.buffers.clear();
  }
}
