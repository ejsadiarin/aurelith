/**
 * Ground locomotion model (#11 Part A). Pure and framework-free so the feel
 * can be unit-tested: separate acceleration and deceleration, walk / jog /
 * sprint gaits, a turn-rate limit on the velocity heading, a sprint pivot
 * (skid, then turn) and slope-aware speed. The hero model faces the
 * velocity heading, so the body never slides sideways.
 */
const DEG = Math.PI / 180;

/** The evade. Mutable: the tuning hub (#306) turns its length. */
export const DASH = {
  distance: 3.4,
  /** #87: the evade's distance; how long it takes depends on its look. */
  duration: 0.14,
  cooldown: 2,
  ghosts: 4,
  ghostLife: 0.25,
};

export const LOCOMOTION = {
  /** Gait speeds in m/s before class and gear multipliers. WASD runs (`sprint`); the jog is footwork: sideways and back with the eyes on an enemy. */
  /** A stroll (#243): any faster and the jog comes into the legs, 167 steps a minute, a march. */
  walkSpeed: 1.45,
  jogSpeed: 5.2,
  sprintSpeed: 8.0,
  /**
   * Ground acceleration and deceleration in m/s². The run is what WASD does, so
   * it gets the rise the jog had: 0 → run in 0.24 s. Quicker read as a snap.
   */
  accel: 34,
  decel: 38,
  airAccel: 12,
  airDecel: 5,
  /** Acceleration multiplier while the input points away from the heading. */
  turnInPlacePenalty: 0.55,
  /** Maximum heading turn rate per gait, rad/s. */
  turnRate: { walk: 900 * DEG, jog: 720 * DEG, sprint: 600 * DEG },
  /** #125: turning on the spot (below `spotTurnBelow`), rad/s: quick, but a turn the legs can follow. */
  spotTurnBelow: 1.1,
  spotTurnRate: 1080 * DEG,
  /** Shift must be held this long (after the tap-dash) to swim fast. */
  sprintHoldDelay: 0.25,
  pivot: {
    /** Input reversal that triggers a skid-and-turn. */
    angle: 135 * DEG,
    /** Only above this speed (sprinting) does a reversal skid. */
    minSpeed: 6.2,
    decel: 46,
    /** Heading flips once the skid has bled down to this speed. */
    exitSpeed: 1.4,
  },
  slope: {
    /** Fractional slow-down at 35° uphill; scales linearly with angle. */
    uphillPenalty: 0.25,
    /** Fractional speed-up at 35° downhill. */
    downhillBonus: 0.08,
    referenceAngle: 35 * DEG,
    /** Maximum visual body tilt into a slope. */
    maxTilt: 8 * DEG,
  },
  jump: {
    velocity: 6.1,
    gravity: 17.5,
    /** Upward velocity kept when the button is released early. */
    releaseCut: 0.5,
    coyote: 0.12,
    buffer: 0.12,
    /** Crouch before take-off from a standstill. */
    anticipation: 0.06,
    /** Fall speed above which a landing is heavy (camera dip, dust ring). */
    heavyLanding: 6,
    /** A drop larger than this while grounded becomes a fall. */
    ledgeDrop: 0.45,
    /** #64: jumps allowed in the air before landing (the double jump). */
    airJumps: 1,
    /** Upward speed an air jump sets (a little under the ground jump's). */
    airVelocity: 5.7,
    /** The air jump's front flip, seconds. */
    flipTime: 0.46,
  },
  dash: DASH,
  /**
   * Ledge mantle (#53): jumping into a ledge the jump alone can't clear
   * pulls the hero up onto it, if its lip is within `reach` of the feet and
   * at most `maxHeight` over the ground the jump left.
   */
  mantle: {
    /** Highest ledge over the take-off ground (m): arms over the lip at the top of a jump. */
    maxHeight: 2.5,
    /** Highest lip over the feet at the moment of contact (m). */
    reach: 1.7,
    /** Lower lips are simply stepped or jumped onto. */
    minRise: 0.12,
    /** Pull-up time for a full-height ledge (s); lower ones are quicker. */
    duration: 0.34,
  },
  /** #163: the glide, for everyone: jump held while falling. It always sinks. */
  glide: {
    /** Fall speed at which held arms catch the wind (m/s). */
    catchAt: 1.2,
    /** Ground clearance it opens at (m): over a plain jump's apex, under a double jump's. */
    clearance: 1.5,
    sink: 1.9,
    /** How fast a fall gives way to the sink (1/s). */
    ease: 4.5,
    speed: 8.6,
    accel: 7,
    /** Speed lost without input (m/s²): it drifts on. */
    decel: 2.6,
    turnRate: 115 * DEG,
    /** A fight calling the hero down: sinks faster the higher it starts (m/s per m), up to `fastest`. */
    called: 0.42,
    fastest: 10,
    /** Clearance (m) from which an attack is a dive strike. */
    dive: 2.4,
  },
} as const;

export type Gait = 'idle' | 'walk' | 'jog' | 'sprint';

export interface LocomotionInput {
  /** Desired direction on the ground plane; need not be normalised. */
  dirX: number;
  dirZ: number;
  /** 0..1 throttle (analog stick, click-to-move arrival). */
  magnitude: number;
  walk: boolean;
  sprint: boolean;
  /** Class, gear, charge and stance multipliers. */
  speedScale: number;
  /** #101: share of the grip left (1 = firm ground): on ice it is slow to stop. */
  grip?: number;
  /** Ground grade along the heading (rise over run, positive uphill). */
  grade: number;
  grounded: boolean;
}

/** Speed multiplier for a ground grade (rise/run) along the direction of travel. */
export function slopeSpeedFactor(grade: number): number {
  const angle = Math.atan(grade);
  const t = Math.min(1, Math.abs(angle) / LOCOMOTION.slope.referenceAngle);
  return angle >= 0 ? 1 - LOCOMOTION.slope.uphillPenalty * t : 1 + LOCOMOTION.slope.downhillBonus * t;
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function approach(value: number, target: number, delta: number): number {
  if (value < target) return Math.min(target, value + delta);
  return Math.max(target, value - delta);
}

export class LocomotionModel {
  vx = 0;
  vz = 0;
  /** Velocity heading (yaw, atan2(x, z)); the hero faces this. */
  heading = Math.PI;
  gait: Gait = 'idle';
  /** True while a sprint reversal is skidding. */
  pivoting = false;
  /** The speed being run up to, m/s; 0 while stopping or skidding. The stride takes its gait from it. */
  wanted = 0;
  /** Smoothed signed acceleration along the heading, m/s². */
  accel = 0;
  /** Smoothed heading angular velocity, rad/s. */
  angularVelocity = 0;
  private speedValue = 0;
  private pivotHeading = 0;

  get speed(): number {
    return this.speedValue;
  }

  reset(heading: number): void {
    this.vx = 0;
    this.vz = 0;
    this.speedValue = 0;
    this.heading = heading;
    this.gait = 'idle';
    this.pivoting = false;
    this.accel = 0;
    this.angularVelocity = 0;
  }

  /** Hand momentum back to the model after a dash or landing. */
  carry(heading: number, speed: number): void {
    this.heading = heading;
    this.speedValue = Math.max(0, speed);
    this.vx = Math.sin(heading) * this.speedValue;
    this.vz = Math.cos(heading) * this.speedValue;
    this.pivoting = false;
  }

  /** Hard stop (blocked by a wall or cliff). */
  halt(): void {
    this.vx = 0;
    this.vz = 0;
    this.speedValue = 0;
    this.pivoting = false;
  }

  /** Base gait speed for the input, before slope and arrival. */
  static gaitSpeed(input: Pick<LocomotionInput, 'walk' | 'sprint' | 'speedScale'>): number {
    const base = input.walk
      ? LOCOMOTION.walkSpeed
      : input.sprint
        ? LOCOMOTION.sprintSpeed
        : LOCOMOTION.jogSpeed;
    return base * input.speedScale;
  }

  /** #163: one step of a glide: slow turns, and speed only along the heading. */
  glide(input: Pick<LocomotionInput, 'dirX' | 'dirZ' | 'magnitude'>, dt: number): void {
    if (dt <= 0) return;
    const g = LOCOMOTION.glide;
    const steers = Math.hypot(input.dirX, input.dirZ) > 1e-4 && input.magnitude > 1e-3;
    const headingBefore = this.heading;
    const before = this.speedValue;
    let target = 0;
    if (steers) {
      const delta = wrapAngle(Math.atan2(input.dirX, input.dirZ) - this.heading);
      this.heading = wrapAngle(this.heading + Math.max(-g.turnRate * dt, Math.min(g.turnRate * dt, delta)));
      // Turning back sheds speed first.
      target = g.speed * Math.min(1, input.magnitude) * (0.35 + 0.65 * Math.max(0, Math.cos(delta)));
    }
    this.speedValue = approach(before, target, (target > before ? g.accel : g.decel) * dt);
    this.vx = Math.sin(this.heading) * this.speedValue;
    this.vz = Math.cos(this.heading) * this.speedValue;
    this.pivoting = false;
    this.gait = 'idle';
    const k = 1 - Math.exp(-14 * dt);
    this.accel += ((this.speedValue - before) / dt - this.accel) * k;
    this.angularVelocity += (wrapAngle(this.heading - headingBefore) / dt - this.angularVelocity) * k;
  }

  step(input: LocomotionInput, dt: number): void {
    if (dt <= 0) return;
    const L = LOCOMOTION;
    const length = Math.hypot(input.dirX, input.dirZ);
    const grip = input.grounded ? (input.grip ?? 1) : 1;
    const hasInput = length > 1e-4 && input.magnitude > 1e-3;
    const before = this.speedValue;
    const headingBefore = this.heading;

    let target = 0;
    if (hasInput) {
      target =
        LocomotionModel.gaitSpeed(input) *
        Math.min(1, input.magnitude) *
        (input.grounded ? slopeSpeedFactor(input.grade) : 1);
    }

    let speed = this.speedValue;
    this.wanted = this.pivoting ? 0 : target;
    if (this.pivoting) {
      // Skid along the old heading, then flip and drive out.
      speed = approach(speed, 0, L.pivot.decel * dt);
      if (speed <= L.pivot.exitSpeed) {
        this.pivoting = false;
        this.heading = this.pivotHeading;
      }
    } else if (hasInput) {
      const desired = Math.atan2(input.dirX, input.dirZ);
      const delta = wrapAngle(desired - this.heading);
      if (
        input.grounded &&
        Math.abs(delta) > L.pivot.angle &&
        speed > L.pivot.minSpeed
      ) {
        this.pivoting = true;
        this.pivotHeading = desired;
        speed = approach(speed, 0, L.pivot.decel * dt);
      } else {
        const rate = speed < L.spotTurnBelow
          ? L.spotTurnRate
          : speed > L.jogSpeed * input.speedScale * 1.05
            ? L.turnRate.sprint
            : speed < (L.walkSpeed + 0.4) * input.speedScale
              ? L.turnRate.walk
              : L.turnRate.jog;
        const turn = Math.max(-rate * dt, Math.min(rate * dt, delta));
        this.heading = wrapAngle(this.heading + turn);
      }
      if (!this.pivoting) {
        const offAxis = Math.abs(wrapAngle(desired - this.heading)) > Math.PI / 2;
        let rate = target > speed ? (input.grounded ? L.accel : L.airAccel) : input.grounded ? L.decel : L.airDecel;
        if (offAxis && target > speed) rate *= L.turnInPlacePenalty;
        speed = approach(speed, target, (target < speed ? rate * grip : rate) * dt);
      }
    } else {
      speed = approach(speed, 0, (input.grounded ? L.decel * grip : L.airDecel) * dt);
    }

    this.speedValue = speed;
    this.vx = Math.sin(this.heading) * speed;
    this.vz = Math.cos(this.heading) * speed;

    const k = 1 - Math.exp(-14 * dt);
    this.accel += ((speed - before) / dt - this.accel) * k;
    this.angularVelocity += (wrapAngle(this.heading - headingBefore) / dt - this.angularVelocity) * k;

    const scale = Math.max(0.01, input.speedScale);
    const normalized = speed / scale;
    this.gait =
      normalized < 0.15
        ? 'idle'
        : normalized <= L.walkSpeed + 0.35
          ? 'walk'
          : normalized <= L.jogSpeed + 0.4
            ? 'jog'
            : 'sprint';
  }
}

/** Vertical speed of a glide after `dt`: eases to the sink from any fall, never up. `called`: down to a fight, quicker from high up. */
export function glideFall(vy: number, clearance: number, called: boolean, dt: number): number {
  const g = LOCOMOTION.glide;
  const sink = called ? Math.min(g.fastest, Math.max(g.sink, clearance * g.called)) : g.sink;
  return Math.min(0, -sink + (vy + sink) * Math.exp(-g.ease * dt));
}

/** May held arms catch the wind: falling, with room below? An open glide stays open down to the ground. */
export function canGlide(vy: number, clearance: number, gliding: boolean): boolean {
  const g = LOCOMOTION.glide;
  return gliding ? vy <= 0 : vy <= -g.catchAt && clearance > g.clearance;
}

/**
 * Speed that still lets the hero stop exactly on a click-to-move target
 * with the ground deceleration (v² = 2ad).
 */
export function arrivalSpeed(distance: number): number {
  return Math.sqrt(2 * LOCOMOTION.decel * 0.85 * Math.max(0, distance));
}

/** Time until a body at `height` with upward `velocity` reaches the ground. */
export function timeToLand(height: number, velocity: number, gravity: number = LOCOMOTION.jump.gravity): number {
  // height + v t - g t² / 2 = 0
  const disc = velocity * velocity + 2 * gravity * Math.max(0, height);
  return (velocity + Math.sqrt(disc)) / gravity;
}

/** #53: may an airborne hero with feet at `feetY` (took off from `takeoffY`) mantle onto a lip at `ledgeTop`? */
export function canMantle(ledgeTop: number, feetY: number, takeoffY: number, maxHeight: number = LOCOMOTION.mantle.maxHeight): boolean {
  if (!Number.isFinite(ledgeTop)) return false;
  const rise = ledgeTop - feetY;
  const m = LOCOMOTION.mantle;
  return rise >= m.minRise && rise <= m.reach && ledgeTop - takeoffY <= maxHeight;
}

/** Pull-up time for a lip `rise` metres above the feet. */
export function mantleDuration(rise: number): number {
  const m = LOCOMOTION.mantle;
  return m.duration * (0.55 + 0.45 * Math.min(1, Math.max(0, rise) / m.reach));
}

/**
 * Mantle path at progress u ∈ [0, 1]: the body rises first (hands on the
 * lip), then rolls forward over it. Writes fractions of the rise and of the
 * forward travel.
 */
export function mantlePose(u: number, out: { rise: number; forward: number }): { rise: number; forward: number } {
  const t = Math.min(1, Math.max(0, u));
  const r = Math.min(1, t / 0.7);
  out.rise = 1 - (1 - r) * (1 - r);
  const f = Math.min(1, Math.max(0, (t - 0.35) / 0.65));
  out.forward = f * f * (3 - 2 * f);
  return out;
}
