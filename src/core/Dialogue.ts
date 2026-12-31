import * as THREE from 'three';

/**
 * Talking to somebody (#235): who it is, which line is up, and how far the view
 * has gone over from behind the hero into the hero's own eyes. The lines stand
 * in the lower middle, under the speaker's face. A key or a click goes on; a
 * step, a fight or Escape ends it.
 */
export interface DialogueHost {
  /** Who they are and what they say. */
  voice(id: number): { name: string; trade: string; lines: readonly string[] };
  /** The speaker's face, world; false when they are gone. */
  face(id: number, out: THREE.Vector3): boolean;
  /** Which line is up; -1: they part. */
  said?(id: number, line: number): void;
  show(line: { name: string; trade: string; text: string; last: boolean } | null): void;
}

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
  private line = 0;
  /** Who was looked at last: the view leaves them gently. */
  private readonly at = new THREE.Vector3();

  constructor(private readonly host: DialogueHost) {}

  get open(): boolean {
    return this.id >= 0;
  }

  get with(): number {
    return this.id;
  }

  start(id: number): void {
    this.id = id;
    this.line = 0;
    this.tell();
  }

  /** The next line; after the last one they part. */
  next(): void {
    if (!this.open) return;
    this.line++;
    if (this.line >= this.host.voice(this.id).lines.length) this.end();
    else this.tell();
  }

  end(): void {
    if (!this.open) return;
    const { id } = this;
    this.id = -1;
    this.host.said?.(id, -1);
    this.host.show(null);
  }

  private tell(): void {
    const who = this.host.voice(this.id);
    this.host.said?.(this.id, this.line);
    this.host.show({ name: who.name, trade: who.trade, text: who.lines[this.line], last: this.line === who.lines.length - 1 });
  }

  /** After the ordinary camera has had its say. `head`: the hero's, world. */
  view(camera: THREE.PerspectiveCamera, head: THREE.Vector3, dt: number): void {
    if (this.open && !this.host.face(this.id, this.at)) this.end();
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
