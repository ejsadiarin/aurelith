/**
 * How the small ones move (#140): butterflies, moths, dragonflies, koi and the
 * drifting lights of Whisperwood. Pure and seeded. They live round the viewer:
 * whoever is left behind turns up again ahead, out of nothing, where its kind
 * belongs.
 */
import type { Stir } from './brain';

export type SmallKind = 'butterfly' | 'moth' | 'dragonfly' | 'koi' | 'glow';

export interface Where {
  ground(x: number, z: number): number;
  /** The water's level there, or -Infinity. */
  water(x: number, z: number): number;
  /** How much this kind belongs there now (0–1): place and hour. */
  suits(kind: SmallKind, x: number, z: number): number;
}

/** How each kind is spread round the viewer: nearest and farthest (m), and how high over ground or water. */
export const RANGE: Record<SmallKind, { near: number; far: number; low: number; high: number }> = {
  butterfly: { near: 4, far: 21, low: 0.35, high: 1.7 },
  moth: { near: 4, far: 19, low: 0.6, high: 2.6 },
  dragonfly: { near: 4, far: 22, low: 0.45, high: 1.5 },
  koi: { near: 2, far: 26, low: -0.62, high: -0.2 },
  glow: { near: 6, far: 34, low: 1.4, high: 6.5 },
};

const TAU = Math.PI * 2;
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
const turnTo = (from: number, to: number, most: number): number => {
  const d = ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return from + Math.max(-most, Math.min(most, d));
};

export class Small {
  x = 0;
  y = -1000;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** 0 not there … 1 there. */
  shown = 0;
  /** Wings: 0 flat … 1 folded over the back; for a koi, how hard the tail beats. */
  wing = 0;
  state: 'gone' | 'go' | 'rest' | 'leave' = 'gone';
  readonly seed: number;
  private beat: number;
  private clock = 0;
  private speed = 0;
  private toX = 0;
  private toY = 0;
  private toZ = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  /** Seconds until it asks again whether it belongs here. */
  private ask = 0;

  constructor(readonly kind: SmallKind, private readonly rnd: () => number) {
    this.seed = rnd();
    this.beat = rnd() * TAU;
    this.clock = rnd() * 2;
  }

  private between(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  /** The height it keeps to over what lies below. */
  private level(x: number, z: number, at: Where): number {
    const water = at.water(x, z);
    return this.kind === 'koi' ? water : Math.max(water, at.ground(x, z));
  }

  /** Room for a fish: water over it, and none of it dry. */
  private deep(x: number, z: number, at: Where): boolean {
    return at.water(x, z) - at.ground(x, z) > 0.42;
  }

  private appear(eye: Stir, at: Where): void {
    const r = RANGE[this.kind];
    for (let k = 0; k < 4; k++) {
      const a = this.rnd() * TAU;
      const d = Math.sqrt(this.between(r.near ** 2, (r.far * 0.92) ** 2));
      const x = eye.x + Math.cos(a) * d;
      const z = eye.z + Math.sin(a) * d;
      if (this.rnd() >= at.suits(this.kind, x, z)) continue;
      if (this.kind === 'koi' && !this.deep(x, z, at)) continue;
      const low = this.level(x, z, at);
      // Not up on a roof of land over the viewer, nor in the valley below.
      if (Math.abs(low - eye.y) > 14) continue;
      this.x = x;
      this.z = z;
      this.y = low + this.between(r.low, r.high);
      this.yaw = this.rnd() * TAU;
      this.vx = this.vy = this.vz = this.speed = 0;
      this.state = 'go';
      this.aim(at);
      return;
    }
    this.clock = this.between(0.3, 1.2);
  }

  private aim(at: Where): void {
    const r = RANGE[this.kind];
    const reach = { butterfly: 3.4, moth: 2.6, dragonfly: 5.5, koi: 4.5, glow: 5 }[this.kind];
    for (let k = 0; k < 6; k++) {
      const a = this.kind === 'koi' ? this.yaw + (this.rnd() - 0.5) * (1.4 + k) : this.rnd() * TAU;
      const d = reach * this.between(0.35, 1);
      this.toX = this.x + Math.sin(a) * d;
      this.toZ = this.z + Math.cos(a) * d;
      if (this.kind === 'koi' ? this.deep(this.toX, this.toZ, at) : at.suits(this.kind, this.toX, this.toZ) > 0) break;
      this.toX = this.x;
      this.toZ = this.z;
    }
    this.toY = this.level(this.toX, this.toZ, at) + this.between(r.low, r.high);
    this.clock = { butterfly: this.between(1.2, 3.4), moth: this.between(1, 2.6), dragonfly: this.between(1.1, 2.8), koi: this.between(3, 7), glow: this.between(6, 12) }[this.kind];
  }

  update(dt: number, eye: Stir, at: Where): void {
    this.clock -= dt;
    if (this.state === 'gone') {
      this.shown = 0;
      if (this.clock <= 0) this.appear(eye, at);
      return;
    }
    const r = RANGE[this.kind];
    const [dx, dz] = [this.x - eye.x, this.z - eye.z];
    const far = Math.hypot(dx, dz);
    this.ask -= dt;
    if (this.state !== 'leave' && far > r.far) this.state = 'leave';
    if (this.ask <= 0) {
      this.ask = 0.7 + this.rnd() * 0.6;
      if (at.suits(this.kind, this.x, this.z) <= 0) this.state = 'leave';
    }
    this.shown += ((this.state === 'leave' ? 0 : 1) - this.shown) * ease(this.state === 'leave' ? 2.4 : 1.6, dt);
    if (this.state === 'leave' && this.shown < 0.02) {
      this.state = 'gone';
      this.clock = this.rnd() * 0.6;
      return;
    }
    const bang = eye.bang !== null && eye.bang.age < 1.2 && Math.hypot(eye.bang.x - this.x, eye.bang.z - this.z) < 16;
    const stirred = bang || (far < 2.1 && eye.speed > 1.2 && Math.abs(eye.y - this.y) < 3);
    if (this.kind === 'koi') this.swim(dt, eye, at, far, stirred);
    else this.fly(dt, eye, at, stirred);
  }

  private fly(dt: number, eye: Stir, at: Where, stirred: boolean): void {
    const { kind } = this;
    if (stirred && kind !== 'glow' && (this.state === 'rest' || this.clock < 1.6)) {
      // Up and off, whichever way leads away.
      const away = Math.atan2(this.x - eye.x, this.z - eye.z) + (this.rnd() - 0.5);
      this.toX = this.x + Math.sin(away) * 3.5;
      this.toZ = this.z + Math.cos(away) * 3.5;
      this.toY = this.y + 1.1;
      this.clock = 2.2;
      if (this.state === 'rest') this.state = 'go';
    }
    if (this.state === 'rest') {
      // Wings close over the back, and open slowly now and then.
      this.beat += dt * 1.1;
      this.wing = 0.52 + 0.44 * Math.sin(this.beat);
      this.pitch += (0 - this.pitch) * ease(6, dt);
      this.roll += (0 - this.roll) * ease(6, dt);
      if (this.clock <= 0) {
        this.state = 'go';
        this.aim(at);
      }
      return;
    }
    const low = this.level(this.x, this.z, at);
    if (this.clock <= 0 && this.state === 'go') {
      const land = kind === 'butterfly' && this.rnd() < 0.3 && at.water(this.x, this.z) < at.ground(this.x, this.z);
      this.aim(at);
      if (land) {
        this.toX = this.x + Math.sin(this.yaw) * 0.5;
        this.toZ = this.z + Math.cos(this.yaw) * 0.5;
        this.toY = -Infinity;
        this.clock = 6;
      }
    }
    const down = this.toY === -Infinity;
    const toY = down ? at.ground(this.toX, this.toZ) + 0.3 : this.toY;
    const [ax, ay, az] = [this.toX - this.x, toY - this.y, this.toZ - this.z];
    const gap = Math.hypot(ax, ay, az);
    if (down && gap < 0.12 && this.state === 'go') {
      this.state = 'rest';
      this.clock = this.between(3, 9);
      this.vx = this.vy = this.vz = 0;
      return;
    }
    // Butterflies stagger; dragonflies dart and stand in the air; lights hardly move.
    const top = { butterfly: 1.15, moth: 0.95, dragonfly: 6.5, glow: 0.34 }[kind as 'butterfly'];
    const grip = { butterfly: 2.6, moth: 2.4, dragonfly: 7, glow: 0.5 }[kind as 'butterfly'];
    const want = Math.min(top, gap * (kind === 'dragonfly' ? 5 : 1.6));
    const k = ease(grip, dt);
    this.vx += ((ax / (gap || 1)) * want - this.vx) * k;
    this.vy += ((ay / (gap || 1)) * want - this.vy) * k;
    this.vz += ((az / (gap || 1)) * want - this.vz) * k;
    this.beat += dt * { butterfly: 30, moth: 38, dragonfly: 90, glow: 1.6 }[kind as 'butterfly'];
    const s = Math.sin(this.beat);
    this.wing = kind === 'glow' ? 0.5 + 0.5 * s : kind === 'dragonfly' ? 0.5 * s : 0.36 + 0.6 * s;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // Each stroke lifts the body, each gap lets it drop.
    this.y += (this.vy + (kind === 'butterfly' || kind === 'moth' ? 0.75 * Math.cos(this.beat) + 0.5 * Math.sin(this.beat * 0.23 + this.seed * 9) : 0)) * dt;
    this.y = Math.max(low + 0.12, this.y);
    this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.12) this.yaw = turnTo(this.yaw, Math.atan2(this.vx, this.vz) + (kind === 'butterfly' ? 0.5 * Math.sin(this.beat * 0.17) : 0), (kind === 'dragonfly' ? 12 : 5) * dt);
    this.pitch += ((kind === 'glow' ? 0 : kind === 'dragonfly' ? -0.04 * this.speed : 0.3) - this.pitch) * ease(6, dt);
  }

  private swim(dt: number, eye: Stir, at: Where, far: number, stirred: boolean): void {
    if (stirred && this.clock > 0.4) {
      const away = Math.atan2(this.x - eye.x, this.z - eye.z) + (this.rnd() - 0.5) * 0.8;
      this.toX = this.x + Math.sin(away) * 4;
      this.toZ = this.z + Math.cos(away) * 4;
      this.clock = 0.4;
      this.speed = 2.4;
    } else if (this.clock <= 0 || Math.hypot(this.toX - this.x, this.toZ - this.z) < 0.5) {
      this.aim(at);
      // Whoever stands still at the water has fish coming to look.
      if (eye.speed < 0.4 && far < 12 && far > 1.6 && this.rnd() < 0.55) {
        const t = Math.max(0.2, (far - 1.4) / far);
        const [x, z] = [this.x + (eye.x - this.x) * t * 0.7, this.z + (eye.z - this.z) * t * 0.7];
        if (this.deep(x, z, at)) [this.toX, this.toZ] = [x + this.rnd() - 0.5, z + this.rnd() - 0.5];
      }
    }
    const before = this.yaw;
    this.yaw = turnTo(this.yaw, Math.atan2(this.toX - this.x, this.toZ - this.z), (0.9 + this.speed) * dt);
    this.speed += (0.42 + 0.2 * this.seed - this.speed) * ease(0.9, dt);
    const x = this.x + Math.sin(this.yaw) * this.speed * dt;
    const z = this.z + Math.cos(this.yaw) * this.speed * dt;
    if (this.deep(x + Math.sin(this.yaw) * 0.4, z + Math.cos(this.yaw) * 0.4, at)) {
      this.x = x;
      this.z = z;
    } else {
      // The bank: round it goes.
      this.yaw += (this.seed < 0.5 ? 2.2 : -2.2) * dt;
      this.clock = 0;
    }
    const level = at.water(this.x, this.z);
    const y = Math.max(at.ground(this.x, this.z) + 0.16, level - 0.2 - 0.34 * (0.5 + 0.5 * Math.sin(this.beat * 0.11 + this.seed * 20)));
    this.y += (y - this.y) * ease(1.5, dt);
    this.roll += (Math.max(-0.4, Math.min(0.4, ((this.yaw - before) / Math.max(dt, 1e-3)) * 0.3)) - this.roll) * ease(4, dt);
    this.beat += dt * (3 + this.speed * 6);
    this.wing = this.beat;
  }
}
