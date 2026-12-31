import * as THREE from 'three';
import { line, TalkRun, type Choice, type Line } from '../game/talk';
import type { Voice } from '../world/kingdom/voices';

/**
 * Talking to somebody (#235, #281): who it is, which line and which choices are up, and how far the view has gone over
 * from behind the hero into the hero's own eyes. What is said comes from `game/talk.ts`. A key or a click goes on; where
 * there is a choice it waits for one. A step, a fight or Escape ends it.
 */
export interface DialogueHost {
  /** Who they are and what can be said. Asked once, when the talk begins. */
  voice(id: number): Voice;
  /** The speaker's face, world; false when they are gone. */
  face(id: number, out: THREE.Vector3): boolean;
  /** Which line is up; null: they part. */
  said?(id: number, line: Line | null): void;
  /** What the player answered. */
  chose?(id: number, choice: Choice): void;
  /** False: they are not so far yet, the words wait (King Darius turning grave). */
  ready?(id: number): boolean;
  show(view: TalkView | null): void;
}

export interface TalkView {
  name: string;
  trade: string;
  text: string;
  /** They part after this line. */
  last: boolean;
  choices: readonly Choice[];
  /** The one the keys stand on. */
  at: number;
  /** The words wait: nothing is to be read yet. */
  hushed: boolean;
}

/** Choices are up this long before the key that goes on can take one: whoever skips ahead does not answer by accident (s). */
const HOLD = 0.4;

/** Lens while talking (degrees), and seconds-ish rates into and out of the view. */
const LENS = 34;
const IN = 5.5;
const OUT = 7;

const _eye = new THREE.Vector3();
const _look = new THREE.Vector3();
const _from = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

export class Dialogue {
  /** 0 the ordinary view … 1 eye to eye. */
  share = 0;
  private id = -1;
  private voice: Voice | null = null;
  private run: TalkRun | null = null;
  private pointed = 0;
  private hushed = false;
  /** Since this line came up (s). */
  private since = 0;
  /** Who was looked at last: the view leaves them gently. */
  private readonly at = new THREE.Vector3();

  constructor(private readonly host: DialogueHost) {}

  get open(): boolean {
    return this.id >= 0;
  }

  get with(): number {
    return this.id;
  }

  /** For checks. */
  get choices(): readonly Choice[] {
    return this.hushed ? [] : (this.run?.choices ?? []);
  }

  start(id: number): void {
    const voice = this.host.voice(id);
    const talk = voice.talk;
    const run = new TalkRun(talk ? talk.open : voice.lines.map(line), talk);
    if (run.over) return;
    this.id = id;
    this.voice = voice;
    this.run = run;
    this.tell();
  }

  /** The next line; after the last one they part. A choice is not taken so. */
  next(): void {
    const { run } = this;
    if (!run || this.hushed || run.choices.length > 0) return;
    run.next();
    if (run.over) this.end();
    else this.tell();
  }

  /** The key that goes on: also takes the choice it stands on. */
  confirm(): void {
    if (this.choices.length === 0) this.next();
    else if (this.since >= HOLD) this.choose(this.pointed);
  }

  choose(i: number): void {
    const choice = this.hushed ? null : this.run?.choose(i);
    if (!choice) return;
    this.host.chose?.(this.id, choice);
    if (this.run?.over) this.end();
    else this.tell();
  }

  /** Up or down the list, round at its ends. */
  move(by: number): void {
    const n = this.choices.length;
    if (n > 0) this.point((this.pointed + by + n) % n);
  }

  point(i: number): void {
    if (i === this.pointed || !this.choices[i]) return;
    this.pointed = i;
    this.show();
  }

  end(): void {
    if (!this.open) return;
    const { id } = this;
    this.id = -1;
    this.run = null;
    this.hushed = false;
    this.host.said?.(id, null);
    this.host.show(null);
  }

  private tell(): void {
    this.pointed = 0;
    this.since = 0;
    this.host.said?.(this.id, this.run!.line);
    this.hushed = this.host.ready?.(this.id) === false;
    this.show();
  }

  private show(): void {
    const { run, voice, hushed } = this;
    if (!run || !voice) return;
    this.host.show({ name: voice.name, trade: voice.trade, text: run.line.text, last: run.last, choices: run.choices, at: this.pointed, hushed });
  }

  /** After the ordinary camera has had its say. `head`: the hero's, world. */
  view(camera: THREE.PerspectiveCamera, head: THREE.Vector3, dt: number): void {
    if (this.open && !this.host.face(this.id, this.at)) this.end();
    this.since += dt;
    if (this.hushed && this.host.ready?.(this.id) !== false) {
      this.hushed = false;
      this.since = 0;
      this.show();
    }
    this.share += ((this.open ? 1 : 0) - this.share) * (1 - Math.exp(-(this.open ? IN : OUT) * dt));
    if (this.share < 0.002) {
      this.share = 0;
      return;
    }
    const k = this.share * this.share * (3 - 2 * this.share);
    // Out of the hero's eyes, a hand's breadth ahead of the face, never nearer than an arm's length to the other one.
    _from.subVectors(this.at, head).setY(0);
    const gap = _from.length();
    _from.multiplyScalar(1 / Math.max(gap, 1e-3));
    // Somebody on a throne is farther off than a neighbour: the view goes up to them.
    _eye.copy(head).addScaledVector(_from, Math.max(Math.min(0.24, gap - 1.15), gap - 2.7));
    _eye.y = head.y * 0.35 + this.at.y * 0.65 + 0.02;
    // The face in the upper third, room for the words under it.
    _look.copy(this.at);
    _look.y -= 0.17;
    _m.lookAt(_eye, _look, UP);
    _q.setFromRotationMatrix(_m);
    camera.position.lerp(_eye, k);
    camera.quaternion.slerp(_q, k);
    camera.fov += (LENS - camera.fov) * k;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
