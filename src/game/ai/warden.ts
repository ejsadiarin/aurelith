import { MOVES, type MoveName } from '../../visuals/boss/moves';

/**
 * How the Hollow Warden fights (#152). It picks a move for the distance, says
 * on the floor where it will land, keeps its eyes on the hero until it has
 * committed, and lets one blow run into the next. Pure but for its host.
 */

/** A shape on the floor that will hurt: where, how it lies, and in how many seconds. */
export interface Mark {
  shape: 'disc' | 'ring' | 'fan' | 'lane';
  x: number;
  z: number;
  /** Which way a fan or a lane goes. */
  yaw?: number;
  /** Its reach: a disc's, a ring's outer edge, a fan's; the length of a lane. */
  radius: number;
  /** A ring's inner edge. */
  inner?: number;
  /** Half a fan's angle, rad. */
  half?: number;
  /** A lane's whole width. */
  width?: number;
  delay: number;
  /** Times its damage. */
  damage: number;
  /** What it leaves: fire standing on the floor, or only wind. */
  leaves: 'fire' | 'wind';
}

/** Moments the picture and the sound go by. */
export type Beat = 'draw' | 'swing' | 'slam' | 'erupt' | 'cast' | 'land' | 'roar' | 'inhale' | 'pour' | 'charge' | 'move' | 'hurt';

export interface WardenSelf {
  pos: { x: number; z: number };
  facing: number;
  airHeight: number;
}

export interface WardenHost {
  act(move: MoveName, from?: number): void;
  mark(mark: Mark): void;
  beat(beat: Beat, x: number, z: number, yaw: number): void;
  /** The old breath of the eclipse (the clash with the Solar Cannon hangs on it). */
  pour(windup: number, seconds: number): void;
  summon(phase: number): void;
  rand(): number;
}

const TAU = Math.PI * 2;
const turnTo = (from: number, to: number): number => {
  const d = to - from;
  return d - Math.round(d / TAU) * TAU;
};

/** Walking, charging (m/s), and how fast it comes round (rad/s). */
export const WARDEN_PACE = { walk: 2.5, charge: 8.8, turn: 1.9, aim: 2.7 } as const;
/** When in a move its marks go down (s): from then on it is committed. */
const COMMIT: Partial<Record<MoveName, number>> = { reap: 0.22, back: 0.02, fell: 0.4, erupt: 0.45, cast: 0.18, leap: 0.12 };
const REACH = { sweep: 11, half: 1.72, lane: 15, quake: 8.5, leap: 32 } as const;

type Choice = 'reap' | 'fell' | 'erupt' | 'cast' | 'pour' | 'leap' | 'charge';

/** What it may do at a distance (m) in a phase, and how gladly. Pure. */
export function wardenChoices(d: number, phase: number): Array<[Choice, number]> {
  if (d < 11) return [['reap', 4], ['fell', 2.6], ['erupt', d < 7.5 ? 2.6 : 1.2], ['cast', d > 6 ? 1.2 : 0.2]];
  if (d < 19) return [['charge', 3], ['cast', 2.6], ['fell', d < 16 ? 1.6 : 0], ['leap', 1.4], ['pour', phase >= 3 ? 2.4 : 0]];
  return [['leap', 3.4], ['charge', 2], ['cast', 2], ['pour', phase >= 3 ? 2.6 : phase === 2 ? 1 : 0]];
}

export class WardenMind {
  move: MoveName | null = null;
  t = 0;
  /** Seconds it only watches before the next thing. */
  private wait = 0.8;
  private marked = false;
  private struck = false;
  private drawn = false;
  private last: Choice | null = null;
  private charging = 0;
  private chain = 0;
  private phase = 1;
  private readonly from = { x: 0, z: 0 };
  private readonly to = { x: 0, z: 0 };

  /** Until its blow lands (s); 0 when none is coming. */
  get windup(): number {
    return this.move && !this.struck ? Math.max(0, MOVES[this.move].hit - this.t) : 0;
  }

  get busy(): boolean {
    return this.move !== null;
  }

  private begin(host: WardenHost, move: MoveName, from = 0): void {
    this.move = move;
    this.t = from;
    this.marked = this.struck = this.drawn = false;
    host.act(move, from);
  }

  /** Thrown out of whatever it was doing. */
  stagger(host: WardenHost, broken: boolean): void {
    this.move = null;
    this.charging = 0;
    this.wait = broken ? 0.6 : 0.35;
    host.act(broken ? 'broken' : 'reel');
  }

  /**
   * One frame. Moves and turns `self`; `pace` is how freely it may move (slows).
   * Returns the ground speed it walks at.
   */
  update(self: WardenSelf, dt: number, hero: { x: number; z: number }, health: number, pace: number, host: WardenHost): number {
    const dx = hero.x - self.pos.x;
    const dz = hero.z - self.pos.z;
    const d = Math.hypot(dx, dz);
    const toward = Math.atan2(dx, dz);
    const phase = health < 0.34 ? 3 : health < 0.67 ? 2 : 1;
    if (phase > this.phase && self.airHeight <= 0 && this.move !== 'leap') {
      this.phase = phase;
      this.charging = 0;
      this.begin(host, 'roar');
      host.summon(phase - 1);
    }
    const turn = (rate: number): void => {
      const left = turnTo(self.facing, toward);
      self.facing += Math.max(-rate * dt, Math.min(rate * dt, left * Math.min(1, dt * 7)));
    };
    if (this.move) {
      this.t += dt;
      this.run(self, dt, hero, d, turn, host);
      return 0;
    }
    if (this.charging > 0) {
      this.charging -= dt;
      turn(WARDEN_PACE.turn * 1.2);
      const speed = WARDEN_PACE.charge * pace;
      self.pos.x += Math.sin(self.facing) * speed * dt;
      self.pos.z += Math.cos(self.facing) * speed * dt;
      // Out of the run straight into the sweep.
      if (d < 8.2) {
        this.charging = 0;
        this.begin(host, 'reap', 0.18);
      } else if (this.charging <= 0) this.wait = 0.2;
      return speed;
    }
    this.wait -= dt;
    turn(WARDEN_PACE.turn);
    if (this.wait <= 0 && Math.abs(turnTo(self.facing, toward)) < 0.7) {
      this.choose(self, d, host);
      if (this.move || this.charging > 0) return 0;
    }
    if (d < 6.5) return 0;
    const speed = WARDEN_PACE.walk * (1 + 0.18 * (this.phase - 1)) * pace;
    self.pos.x += Math.sin(self.facing) * speed * dt;
    self.pos.z += Math.cos(self.facing) * speed * dt;
    return speed;
  }

  private choose(self: WardenSelf, d: number, host: WardenHost): void {
    const list = wardenChoices(d, this.phase).filter(([c, w]) => w > 0 && c !== this.last);
    let roll = host.rand() * list.reduce((s, [, w]) => s + w, 0);
    const pick = (list.find(([, w]) => (roll -= w) <= 0) ?? list[0])[0];
    this.last = pick;
    this.chain = 0;
    if (pick === 'charge') {
      this.charging = 2.8;
      host.beat('charge', self.pos.x, self.pos.z, self.facing);
      return;
    }
    this.begin(host, pick);
    if (pick === 'pour') {
      host.pour(MOVES.pour.hit, 2.5);
      host.beat('inhale', self.pos.x, self.pos.z, self.facing);
    }
  }

  /** What a move does while it runs. */
  private run(self: WardenSelf, dt: number, hero: { x: number; z: number }, d: number, turn: (rate: number) => void, host: WardenHost): void {
    const move = this.move!;
    const { hit, length } = MOVES[move];
    const commit = COMMIT[move];
    if (!this.marked && commit !== undefined) {
      if (this.t < commit) turn(WARDEN_PACE.aim);
      else {
        this.marked = true;
        this.lay(move, self, hero, d, hit - this.t, host);
      }
    }
    if (move === 'leap') this.fly(self);
    // Heard on its way, before it is felt.
    if (!this.drawn && this.t >= hit - 0.42 && (move === 'reap' || move === 'back' || move === 'fell' || move === 'leap')) {
      this.drawn = true;
      host.beat('draw', self.pos.x, self.pos.z, self.facing);
    }
    // The weight goes forward with the blow.
    if (move === 'reap' || move === 'back') {
      const go = this.t > hit - 0.3 && this.t < hit + 0.12 ? 7 * Math.min(1, Math.max(0, (d - 4) / 3)) : 0;
      self.pos.x += Math.sin(self.facing) * go * dt;
      self.pos.z += Math.cos(self.facing) * go * dt;
    }
    if (!this.struck && hit > 0 && this.t >= hit) {
      this.struck = true;
      this.strike(move, self, host);
    }
    // One sweep into the other, and in its fury a third blow from above.
    if (move === 'reap' && this.t >= 1.42 && this.chain === 0) {
      this.chain = 1;
      if (d < 15 && host.rand() < 0.4 + 0.22 * this.phase) this.begin(host, 'back');
    } else if (move === 'back' && this.t >= 1.05 && this.chain === 1) {
      this.chain = 2;
      if (d < 15 && host.rand() < 0.25 * this.phase) this.begin(host, 'fell', 0.1);
    }
    if (this.move === move && this.t >= length) {
      this.move = null;
      this.wait = (0.95 - 0.22 * (this.phase - 1)) * (0.7 + 0.6 * host.rand());
    }
  }

  private lay(move: MoveName, self: WardenSelf, hero: { x: number; z: number }, d: number, delay: number, host: WardenHost): void {
    const { x, z } = self.pos;
    const yaw = self.facing;
    if (move === 'reap' || move === 'back') host.mark({ shape: 'fan', x: x + Math.sin(yaw) * 1.4, z: z + Math.cos(yaw) * 1.4, yaw, radius: REACH.sweep, half: REACH.half, delay, damage: 1, leaves: 'wind' });
    else if (move === 'fell') host.mark({ shape: 'lane', x: x + Math.sin(yaw) * 2, z: z + Math.cos(yaw) * 2, yaw, radius: REACH.lane, width: 5, delay, damage: 1.35, leaves: 'fire' });
    else if (move === 'erupt') {
      host.mark({ shape: 'disc', x, z, radius: REACH.quake, delay, damage: 1.35, leaves: 'fire' });
      host.mark({ shape: 'ring', x, z, inner: REACH.quake, radius: 15, delay: delay + 0.75, damage: 0.9, leaves: 'fire' });
      if (this.phase >= 2) host.mark({ shape: 'ring', x, z, inner: 15, radius: 22, delay: delay + 1.5, damage: 0.9, leaves: 'fire' });
    } else if (move === 'cast') {
      const n = this.phase >= 2 ? 7 : 5;
      for (let i = 0; i < n; i++) host.mark({ shape: 'lane', x: x + Math.sin(yaw) * 2.5, z: z + Math.cos(yaw) * 2.5, yaw: yaw + (i - (n - 1) / 2) * 0.27, radius: 30, width: 2.3, delay: delay + 0.12, damage: 0.9, leaves: 'fire' });
    } else if (move === 'leap') {
      const far = Math.min(REACH.leap, Math.max(0, d - 2.6));
      this.from.x = x;
      this.from.z = z;
      this.to.x = x + Math.sin(Math.atan2(hero.x - x, hero.z - z)) * far;
      this.to.z = z + Math.cos(Math.atan2(hero.x - x, hero.z - z)) * far;
      self.facing = Math.atan2(hero.x - x, hero.z - z);
      host.mark({ shape: 'disc', x: this.to.x + Math.sin(self.facing) * 2.4, z: this.to.z + Math.cos(self.facing) * 2.4, radius: 6.6, delay, damage: 1.4, leaves: 'fire' });
    }
  }

  private fly(self: WardenSelf): void {
    const [up, down] = [0.56, MOVES.leap.hit];
    const u = Math.min(1, Math.max(0, (this.t - up) / (down - up)));
    if (this.t < up || !this.marked) return;
    self.pos.x = this.from.x + (this.to.x - this.from.x) * u;
    self.pos.z = this.from.z + (this.to.z - this.from.z) * u;
    // It hangs, then it is thrown down.
    const v = u ** 1.25;
    self.airHeight = u >= 1 ? 0 : 4 * 9 * v * (1 - v);
  }

  private strike(move: MoveName, self: WardenSelf, host: WardenHost): void {
    const { x, z } = self.pos;
    const yaw = self.facing;
    if (move === 'reap' || move === 'back') host.beat('swing', x, z, yaw);
    else if (move === 'fell') {
      host.beat('slam', x + Math.sin(yaw) * 8, z + Math.cos(yaw) * 8, yaw);
      // The floor splits on from where the blade lies.
      const n = this.phase >= 2 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = yaw + (i - (n - 1) / 2) * 0.36;
        host.mark({ shape: 'lane', x: x + Math.sin(yaw) * 11, z: z + Math.cos(yaw) * 11, yaw: a, radius: 20, width: 2.4, delay: 0.75, damage: 0.8, leaves: 'fire' });
      }
    } else if (move === 'erupt') host.beat('erupt', x + Math.sin(yaw) * 2.8, z + Math.cos(yaw) * 2.8, yaw);
    else if (move === 'cast') host.beat('cast', x, z, yaw);
    else if (move === 'pour') host.beat('pour', x, z, yaw);
    else if (move === 'roar') host.beat('roar', x, z, yaw);
    else if (move === 'leap') {
      self.airHeight = 0;
      host.beat('land', x + Math.sin(yaw) * 2.4, z + Math.cos(yaw) * 2.4, yaw);
      if (this.phase >= 2) host.mark({ shape: 'ring', x: x + Math.sin(yaw) * 2.4, z: z + Math.cos(yaw) * 2.4, inner: 6.6, radius: 13, delay: 0.8, damage: 0.8, leaves: 'fire' });
    }
  }
}

/** Is a point inside a mark? Pure. */
export function insideMark(m: Pick<Mark, 'shape' | 'x' | 'z' | 'yaw' | 'radius' | 'inner' | 'half' | 'width'>, x: number, z: number, spare = 0): boolean {
  const dx = x - m.x;
  const dz = z - m.z;
  const d = Math.hypot(dx, dz);
  if (m.shape === 'disc') return d <= m.radius + spare;
  if (m.shape === 'ring') return d <= m.radius + spare && d >= (m.inner ?? 0) - spare;
  const yaw = m.yaw ?? 0;
  if (m.shape === 'fan') return d <= m.radius + spare && (d < 0.6 || Math.abs(turnTo(yaw, Math.atan2(dx, dz))) <= (m.half ?? 1) + (spare > 0 ? spare / Math.max(1, d) : 0));
  const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const across = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
  return along >= -spare && along <= m.radius + spare && across <= (m.width ?? 2) / 2 + spare;
}
