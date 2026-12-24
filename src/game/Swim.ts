/**
 * Swimming (#153): pure. Where the water lifts a body off its feet it swims:
 * it lies at the surface on a soft spring, gathers way slowly and glides on
 * when let go. A dive is a short burst forward under the surface.
 */
export const SWIM = {
  /** Water this deep lifts the feet (m); in less than `stand` they find the ground again. */
  depth: 1.3,
  stand: 1.14,
  /** m/s. */
  speed: 2.9,
  sprint: 4.7,
  accel: 5.2,
  /** Share of the way lost per second when nothing drives it. */
  drag: 1.15,
  /** rad/s. */
  turn: 3.6,
  /** How far below the surface the feet hang: upright, and stretched out along it. */
  hang: 1.3,
  along: 1.24,
  /** The clips lie this much lower in the water than the feet say: the body is drawn higher, upright and stretched. */
  lift: [0.66, 0.92],
  /** Vertical spring: rad/s and damping. */
  rise: 4.6,
  settle: 0.55,
  bob: 0.035,
  /** A leap out of the water, m/s. */
  leap: 5.6,
  dive: { speed: 8.2, seconds: 0.72, deep: 0.75, wait: 0.95 },
} as const;

export interface SwimIntent {
  dirX: number;
  dirZ: number;
  /** 0…1. */
  magnitude: number;
  fast: boolean;
  /** Gear. */
  scale: number;
}

export class Swim {
  active = false;
  vx = 0;
  vz = 0;
  heading = 0;
  /** Height of the feet and its speed. */
  y = 0;
  vy = 0;
  /** Seconds left of a dive, and until the next. */
  dive = 0;
  wait = 0;
  private time = 0;

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** 0 hanging upright … 1 stretched out along the water. */
  get stretched(): number {
    const t = Math.min(1, Math.max(0, (this.speed - 0.35) / 1.5));
    return t * t * (3 - 2 * t);
  }

  /** 0…1 in the middle of a dive. */
  get under(): number {
    return this.dive > 0 ? Math.sin((1 - this.dive / SWIM.dive.seconds) * Math.PI) : 0;
  }

  /** In at a height, with the way and the fall one had. */
  enter(y: number, vx: number, vz: number, fall: number, heading: number): void {
    this.active = true;
    this.y = y;
    this.vx = vx * 0.7;
    this.vz = vz * 0.7;
    // Never through the bed: a high fall is caught by the water.
    this.vy = -Math.min(7, Math.max(0, fall) * 0.62);
    this.heading = heading;
    this.dive = 0;
    this.wait = 0;
    this.time = 0;
  }

  leave(): void {
    this.active = false;
    this.dive = 0;
  }

  startDive(dirX: number, dirZ: number): boolean {
    if (!this.active || this.wait > 0) return false;
    this.heading = Math.atan2(dirX, dirZ);
    this.dive = SWIM.dive.seconds;
    this.wait = SWIM.dive.seconds + SWIM.dive.wait;
    return true;
  }

  /** One frame; `level` is the surface here now, `bed` the ground. Moves `y`; the caller moves x and z by `vx`, `vz`. */
  step(intent: SwimIntent, level: number, bed: number, dt: number): void {
    this.time += dt;
    this.wait = Math.max(0, this.wait - dt);
    if (this.dive > 0) {
      this.dive = Math.max(0, this.dive - dt);
      const v = SWIM.speed + (SWIM.dive.speed - SWIM.speed) * Math.sqrt(this.dive / SWIM.dive.seconds);
      this.vx = Math.sin(this.heading) * v;
      this.vz = Math.cos(this.heading) * v;
    } else if (intent.magnitude > 0.05) {
      const want = Math.atan2(intent.dirX, intent.dirZ);
      let off = want - this.heading;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      this.heading += Math.sign(off) * Math.min(Math.abs(off), SWIM.turn * dt * (1 + Math.max(0, Math.abs(off) - 0.6)));
      // Pulling away from where one looks bites less.
      const top = (intent.fast ? SWIM.sprint : SWIM.speed) * intent.magnitude * intent.scale * (0.55 + 0.45 * Math.max(0, Math.cos(off)));
      const k = SWIM.accel * dt;
      const dx = Math.sin(this.heading) * top - this.vx;
      const dz = Math.cos(this.heading) * top - this.vz;
      const d = Math.hypot(dx, dz);
      const share = d > k ? k / d : 1;
      this.vx += dx * share;
      this.vz += dz * share;
    } else {
      const keep = Math.exp(-SWIM.drag * dt);
      this.vx *= keep;
      this.vz *= keep;
    }
    const hang = SWIM.hang + (SWIM.along - SWIM.hang) * this.stretched;
    const goal = level - hang + Math.sin(this.time * 1.7) * SWIM.bob - this.under * SWIM.dive.deep;
    // In small steps: a stiff spring on a slow frame would ring.
    for (let left = dt; left > 1e-6; left -= 1 / 60) {
      const h = Math.min(left, 1 / 60);
      this.vy += (SWIM.rise * SWIM.rise * (goal - this.y) - 2 * SWIM.settle * SWIM.rise * this.vy) * h;
      this.y += this.vy * h;
    }
    if (this.y < bed) {
      this.y = bed;
      this.vy = Math.max(0, this.vy);
    }
  }
}
