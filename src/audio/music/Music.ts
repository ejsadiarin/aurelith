import type { MoodId } from '../../world/anime/moods';
import { choose, type Note, type Piece, perform, PIECES, type Take, wants } from './pieces';
import { type Instrument, loadInstruments, playNote } from './Sampler';

/** How loud each instrument sits against the piano. */
const MIX: Record<Instrument, number> = { piano: 1, harp: 1.4, tranh: 0.85, recorder: 0.55, harmonica: 0.75, kalimba: 2.6, glass: 1.7, bowed: 1.6, chimes: 0.9, glock: 1.3, strum: 1, marimba: 1.05, organ: 1.4 };
/** Seconds of notes handed to the audio clock ahead of time. */
const AHEAD = 1.6;

const urlOf = (take: Take): string => `${import.meta.env?.BASE_URL ?? '/'}assets/audio/music/${take.file}.ogg`;

/** A piece's own room: felt on the piano, its hall and its echo. */
class Room {
  readonly out: GainNode;
  private readonly inputs = new Map<Instrument, AudioNode>();
  private readonly bus: GainNode;
  private readonly nodes: AudioNode[] = [];

  constructor(private readonly ctx: BaseAudioContext, private readonly piece: Piece, to: AudioNode, reverb: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = piece.level;
    this.out.connect(to);
    this.bus = ctx.createGain();
    this.bus.connect(this.out);
    const hall = ctx.createGain();
    hall.gain.value = piece.hall;
    this.out.connect(hall);
    hall.connect(reverb);
    this.nodes.push(this.out, this.bus, hall);
    if (piece.echo > 0) {
      const send = ctx.createGain();
      send.gain.value = piece.echo;
      const delay = ctx.createDelay(4);
      delay.delayTime.value = (piece.echoBeats * 60) / piece.bpm;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1900;
      const again = ctx.createGain();
      again.gain.value = 0.42;
      this.bus.connect(send);
      send.connect(delay);
      delay.connect(dull);
      dull.connect(again);
      again.connect(delay);
      dull.connect(this.out);
      this.nodes.push(send, delay, dull, again);
    }
  }

  input(by: Instrument, role: Note['role']): AudioNode {
    const known = this.inputs.get(by);
    if (known) return known;
    const g = this.ctx.createGain();
    g.gain.value = MIX[by];
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = role === 'lead' ? 0.08 : role === 'sparkle' ? 0.4 : by === 'piano' ? 0 : -0.25;
    if (by === 'piano') {
      const felt = this.ctx.createBiquadFilter();
      felt.type = 'lowpass';
      felt.frequency.value = this.piece.felt;
      felt.Q.value = 0.2;
      g.connect(felt);
      felt.connect(pan);
      this.nodes.push(felt);
    } else g.connect(pan);
    pan.connect(this.bus);
    this.nodes.push(g, pan);
    this.inputs.set(by, g);
    return g;
  }

  close(): void {
    for (const n of this.nodes) n.disconnect();
  }
}

/**
 * Plays the place's piece, then leaves it to the wind for a while, then plays
 * it another way. Walking into another place lets the old piece fade and
 * starts the new one within a few seconds. Silent in a fight.
 */
export class Music {
  private place: MoodId | null = null;
  private playing: { notes: Note[]; next: number; start: number; end: number; room: { out: GainNode; close(): void; input?: Room['input'] } } | null = null;
  private nextAt: number;
  private lastForm = -1;
  private waiting = false;
  private calm = true;
  private evening = false;
  private heardAt = 0;
  readonly stats = { place: '' as string, title: '', performances: 0, notes: 0 };

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly reverb: AudioNode) {
    this.nextAt = ctx.currentTime + 2.5;
  }

  /** Call a few times a second: where we are, and whether all is calm. */
  update(place: MoodId, calm: boolean, evening = false): void {
    const t = this.ctx.currentTime;
    // Away in another tab nobody calls here while the clock runs on: the piece waits, it does not catch up all at once (#238).
    const away = t - this.heardAt;
    this.heardAt = t;
    if (away > AHEAD && this.playing && this.playing.notes.length > 0) {
      this.playing.start += away;
      this.playing.end += away;
      this.nextAt += away;
    }
    this.evening = evening;
    this.calm = calm;
    if (place !== this.place) {
      this.place = place;
      this.stats.place = place;
      this.lastForm = -1;
      if (this.playing) this.fade(2.4);
      this.nextAt = t + 1.4;
    }
    if (!calm) {
      if (this.playing) this.fade(1.6);
      this.nextAt = t + 9;
      return;
    }
    const p = this.playing;
    if (p) {
      while (p.next < p.notes.length && p.start + p.notes[p.next].at < t + AHEAD) {
        const n = p.notes[p.next++];
        if (p.room.input) playNote(this.ctx, p.room.input(n.by, n.role), n.by, Math.max(t + 0.01, p.start + n.at), n.note, n.seconds, n.loud);
        this.stats.notes++;
      }
      if (t > p.end) this.fade(0.5);
      return;
    }
    if (t >= this.nextAt && !this.waiting) this.begin(place);
  }

  private begin(place: MoodId): void {
    const piece = PIECES[place];
    if (!piece) {
      this.nextAt = this.ctx.currentTime + 5;
      return;
    }
    const forms = piece.forms;
    const form = choose(piece, this.lastForm, Math.random, this.evening);
    this.waiting = true;
    const take = piece.takes?.[form - forms.length];
    if (take) {
      this.record(place, piece, take, form);
      return;
    }
    void loadInstruments(this.ctx, wants(forms[form])).then(() => {
      this.waiting = false;
      if (this.place !== place || this.playing) return;
      this.lastForm = form;
      const { notes, seconds } = perform(piece, forms[form], Math.random);
      const start = this.ctx.currentTime + 0.15;
      this.playing = { notes, next: 0, start, end: start + seconds + 5, room: new Room(this.ctx, piece, this.out, this.reverb) };
      this.nextAt = start + seconds + piece.rest[0] + Math.random() * (piece.rest[1] - piece.rest[0]);
      this.stats.title = piece.title;
      this.stats.performances++;
      // Have the other performances' instruments ready.
      void loadInstruments(this.ctx, forms.flatMap(wants));
    });
  }

  /** A recording, streamed: decoded whole it would hold some 28 MB. */
  private record(place: MoodId, piece: Piece, take: Take, form: number): void {
    const tape = new Audio(urlOf(take));
    const out = this.ctx.createGain();
    out.gain.value = take.gain;
    const source = this.ctx.createMediaElementSource(tape);
    source.connect(out);
    out.connect(this.out);
    const close = (): void => {
      tape.pause();
      source.disconnect();
      out.disconnect();
      tape.removeAttribute('src');
      tape.load();
    };
    void tape.play().then(
      () => {
        this.waiting = false;
        if (this.place !== place || this.playing || !this.calm) return close();
        this.lastForm = form;
        const start = this.ctx.currentTime;
        this.playing = { notes: [], next: 0, start, end: start + take.seconds, room: { out, close } };
        this.nextAt = start + take.seconds + piece.rest[0] + Math.random() * (piece.rest[1] - piece.rest[0]);
        this.stats.title = take.title;
        this.stats.performances++;
      },
      () => {
        // Not there, or not allowed yet: the written tune is always at hand.
        close();
        this.waiting = false;
        if (this.lastForm < 0) this.lastForm = form;
        this.nextAt = this.ctx.currentTime + 1;
      },
    );
  }

  private fade(seconds: number): void {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    p.room.out.gain.setTargetAtTime(0, this.ctx.currentTime, seconds / 3);
    window.setTimeout(() => p.room.close(), (seconds * 2 + 1) * 1000);
  }
}

/** One performance as sound (checks, the blind reel): stereo, up to `seconds`. */
export async function renderPiece(place: MoodId, form: number, seconds: number, impulse: AudioBuffer, rnd: () => number): Promise<AudioBuffer | null> {
  const piece = PIECES[place];
  if (!piece) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * impulse.sampleRate), impulse.sampleRate);
  const take = piece.takes?.[form - piece.forms.length];
  if (take) {
    const source = ctx.createBufferSource();
    source.buffer = await ctx.decodeAudioData(await (await fetch(urlOf(take))).arrayBuffer());
    const gain = ctx.createGain();
    gain.gain.value = take.gain;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0.05);
    return ctx.startRendering();
  }
  await loadInstruments(ctx, wants(piece.forms[form]));
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse;
  const back = ctx.createGain();
  back.gain.value = 0.42;
  reverb.connect(back);
  back.connect(ctx.destination);
  const room = new Room(ctx, piece, ctx.destination, reverb);
  for (const n of perform(piece, piece.forms[form], rnd).notes) if (n.at < seconds) playNote(ctx, room.input(n.by, n.role), n.by, n.at + 0.05, n.note, n.seconds, n.loud);
  return ctx.startRendering();
}
