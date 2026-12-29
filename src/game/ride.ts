/**
 * Riding (#239, #150): how a horse carries somebody. Pure numbers and one step:
 * the player's keys in, heading and speed out. A horse is heavy: it gathers
 * speed, leans into a bend and needs room to turn at a gallop.
 */
export const RIDE = {
  /** m/s: held back, by itself, urged on. */
  walk: 2.1,
  canter: 8.2,
  gallop: 14.5,
  /** m/s²: gathering, easing off, reined in. */
  gather: 5.5,
  ease: 5,
  rein: 11,
  /** rad/s: standing, at a gallop. */
  turn: [3.6, 1.7],
  /** s: up into the saddle and down again; how high the hop goes, m. */
  up: 0.46,
  down: 0.34,
  hop: 0.42,
  /** The leap: m/s upward. */
  leap: 7.4,
  /** s the horse walks on once it is let go. */
  leaves: 1.7,
} as const;

export interface Reins {
  dirX: number;
  dirZ: number;
  magnitude: number;
  gallop: boolean;
  walk: boolean;
  grounded: boolean;
  /** Rise over run ahead. */
  grade: number;
}

export type HorseClip = 'idle' | 'walk' | 'trot' | 'run';

/** Which clip carries a speed, and how fast it plays. */
export function horseGait(speed: number): { clip: HorseClip; pace: number } {
  if (speed < 0.25) return { clip: 'idle', pace: 1 };
  if (speed < 2.9) return { clip: 'walk', pace: Math.max(0.5, speed / 1.75) };
  if (speed < 6) return { clip: 'trot', pace: speed / 4.4 };
  return { clip: 'run', pace: 0.45 + speed / 21 };
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export class Ride {
  mounted = false;
  /** 0 on foot … 1 in the saddle. */
  seated = 0;
  heading = 0;
  speed = 0;
  /** rad/s, smoothed: the lean into a bend. */
  bend = 0;

  mount(heading: number, speed: number): void {
    this.mounted = true;
    this.heading = heading;
    this.speed = speed;
    this.bend = 0;
  }

  dismount(): void {
    this.mounted = false;
    this.speed = 0;
    this.bend = 0;
  }

  /** How high the hero is over their own feet's place, as a share of the saddle's height, and the hop on top (m). */
  get rise(): { share: number; hop: number } {
    const u = this.seated;
    return { share: u * u * (3 - 2 * u), hop: Math.sin(u * Math.PI) * RIDE.hop };
  }

  seat(dt: number): void {
    this.seated = clamp(this.seated + (this.mounted ? dt / RIDE.up : -dt / RIDE.down), 0, 1);
  }

  step(r: Reins, dt: number): void {
    const { heading } = this;
    const going = r.magnitude > 0.05;
    const off = going ? wrap(Math.atan2(r.dirX, r.dirZ) - heading) : 0;
    // It slows for a sharp turn instead of sliding round it.
    const sharp = clamp((Math.abs(off) - 0.7) / 1.6, 0, 1);
    const top = r.walk ? RIDE.walk : r.gallop ? RIDE.gallop : RIDE.canter;
    const uphill = 1 - clamp(r.grade, -0.15, 0.7) * 0.45;
    const want = going ? top * uphill * (1 - 0.72 * sharp) * (this.seated < 0.8 ? 0 : 1) : 0;
    if (r.grounded) {
      const rate = want > this.speed ? RIDE.gather : going ? (sharp > 0.2 ? RIDE.rein : RIDE.ease) : RIDE.rein * 0.75;
      this.speed += clamp(want - this.speed, -rate * dt, rate * dt);
    }
    const k = clamp(this.speed / RIDE.gallop, 0, 1);
    const most = (RIDE.turn[0] + (RIDE.turn[1] - RIDE.turn[0]) * k) * (r.grounded ? 1 : 0.3);
    // The turn itself has weight: it swings in and settles.
    const wish = clamp(off * 4.2, -most, most);
    this.bend += (wish - this.bend) * (1 - Math.exp(-9 * dt));
    this.heading = wrap(heading + this.bend * dt);
  }
}
