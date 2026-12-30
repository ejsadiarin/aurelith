import * as THREE from 'three';

/**
 * Camera-relative levitation flight for AURELITH.
 *
 * The controller owns only velocity and a short flight state: position is passed
 * in each update and mutated in place. Horizontal acceleration is capped so
 * direction changes carry weight, while vertical lift stays responsive. Banking
 * and pitch are cosmetic outputs for the mage model; they never affect motion.
 *
 * `facing` follows the world/model convention used by `Game.playerFacing`
 * (`atan2(dx, dz)`), so takeoff launches along `(sin(facing), 0, cos(facing))`.
 */

export interface FlightInput {
  forward: number; // -1..1, W/S
  strafe: number; // -1..1, D/A
  lift: number; // -1..1, Space up / C down
  boost: boolean; // Shift
  yaw: number; // camera yaw, radians
}

export interface FlightBounds {
  /** The west edge; the mirror of `maxX` when left out. */
  minX?: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceiling: number;
}

export interface FlightFrame {
  active: boolean;
  landing: boolean;
  landed: boolean;
  boosting: boolean;
  speed: number;
  bank: number; // radians; positive right bank
  pitch: number; // radians; positive forward/nose-down lean for the model
  verticalSpeed: number;
}

const NORMAL_SPEED = 22;
const BOOST_SPEED = 38;
const ACCEL = 24;
const BOOST_ACCEL = 28;
const COAST_DECEL = 10.5;

const VERTICAL_SPEED = 10;
const VERTICAL_ACCEL = 26;
const HOVER_DAMP = 3.6;

const MAX_STEP = 0.05;
const HOVER_CLEARANCE = 1.05;

const BANK_MAX = 0.55;
const BANK_TURN = 0.34;
const BANK_STRAFE = 0.2;
const BANK_DAMP = 6.5;
const PITCH_DAMP = 5;
const BOB_RATE = 2.4;
const BOB_AMPLITUDE = 0.045;

const LAND_CLEARANCE = 0.16;
const LAND_MIN_DESCENT = 7;
const LAND_DESCENT_GAIN = 2.4;
const LAND_HORIZONTAL_DAMP = 2.6;
const LAND_VERTICAL_DAMP = 4;

function clampInput(value: number): number {
  return Number.isFinite(value) ? THREE.MathUtils.clamp(value, -1, 1) : 0;
}

function approach(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

export class FlightController {
  readonly velocity: THREE.Vector3 = new THREE.Vector3();
  active = false;
  landing = false;

  private justLanded = false;
  private boosting = false;
  private bank = 0;
  private pitch = 0;
  private bobPhase = 0;
  /** Reused so update performs no allocations; consume before the next update. */
  private readonly frame: FlightFrame = {
    active: false,
    landing: false,
    landed: false,
    boosting: false,
    speed: 0,
    bank: 0,
    pitch: 0,
    verticalSpeed: 0,
  };

  constructor() {
    this.reset();
  }

  /** Begin flight with a forward and upward launch. Defaults to a 6 m/s rise. */
  enter(facing: number, initialLift = 6): void {
    const angle = Number.isFinite(facing) ? facing : 0;
    const lift = Number.isFinite(initialLift) ? initialLift : 6;
    this.active = true;
    this.landing = false;
    this.justLanded = false;
    this.boosting = false;
    this.bank = 0;
    this.pitch = 0;
    this.bobPhase = 0;
    this.velocity.set(Math.sin(angle) * 7, lift, Math.cos(angle) * 7);
  }

  requestLanding(): void {
    if (!this.active) return;
    this.landing = true;
    this.justLanded = false;
  }

  cancelLanding(): void {
    this.landing = false;
  }

  reset(): void {
    this.active = false;
    this.landing = false;
    this.justLanded = false;
    this.boosting = false;
    this.bank = 0;
    this.pitch = 0;
    this.bobPhase = 0;
    this.velocity.set(0, 0, 0);
  }

  update(
    dt: number,
    position: THREE.Vector3,
    input: FlightInput,
    groundAt: (x: number, z: number) => number,
    bounds: FlightBounds,
  ): FlightFrame {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_STEP) : 0;
    this.justLanded = false;

    if (!this.active) {
      this.boosting = false;
      return this.snapshot();
    }
    if (step === 0) return this.snapshot();

    this.boosting = false;
    if (this.landing) {
      this.updateLanding(step, position, groundAt, bounds);
    } else {
      this.updateFlight(step, position, input, groundAt, bounds);
    }
    return this.snapshot();
  }

  private updateFlight(
    step: number,
    position: THREE.Vector3,
    input: FlightInput,
    groundAt: (x: number, z: number) => number,
    bounds: FlightBounds,
  ): void {
    const yaw = Number.isFinite(input.yaw) ? input.yaw : 0;
    const forward = clampInput(input.forward);
    const strafe = clampInput(input.strafe);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);

    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const wishLength = Math.hypot(wishX, wishZ);
    const hasInput = wishLength > 1e-3;
    if (wishLength > 1) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    const targetSpeed = input.boost ? BOOST_SPEED : NORMAL_SPEED;
    const targetX = hasInput ? wishX * targetSpeed : 0;
    const targetZ = hasInput ? wishZ * targetSpeed : 0;
    const changeX = targetX - this.velocity.x;
    const changeZ = targetZ - this.velocity.z;
    const change = Math.hypot(changeX, changeZ);
    const accel = hasInput ? (input.boost ? BOOST_ACCEL : ACCEL) : COAST_DECEL;
    const maxChange = accel * step;

    if (change <= maxChange || change < 1e-6) {
      this.velocity.x = targetX;
      this.velocity.z = targetZ;
    } else {
      const ratio = maxChange / change;
      this.velocity.x += changeX * ratio;
      this.velocity.z += changeZ * ratio;
    }
    this.boosting = input.boost && hasInput;

    const lift = clampInput(input.lift);
    if (Math.abs(lift) > 1e-3) {
      this.velocity.y = approach(this.velocity.y, lift * VERTICAL_SPEED, VERTICAL_ACCEL * step);
    } else {
      this.velocity.y = THREE.MathUtils.damp(this.velocity.y, 0, HOVER_DAMP, step);
    }

    position.x += this.velocity.x * step;
    position.y += this.velocity.y * step;
    position.z += this.velocity.z * step;

    this.clampHorizontal(position, bounds);

    const groundY = groundAt(position.x, position.z);
    const floor = groundY + HOVER_CLEARANCE;
    if (position.y < floor) {
      position.y = floor;
      if (this.velocity.y < 0) {
        this.velocity.y = THREE.MathUtils.damp(this.velocity.y, 0, 10, step);
      }
    }
    if (position.y > bounds.ceiling) {
      position.y = bounds.ceiling;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    this.updateAttitude(step, strafe, wishX, wishZ, hasInput, false);
  }

  private updateLanding(
    step: number,
    position: THREE.Vector3,
    groundAt: (x: number, z: number) => number,
    bounds: FlightBounds,
  ): void {
    this.velocity.x = THREE.MathUtils.damp(this.velocity.x, 0, LAND_HORIZONTAL_DAMP, step);
    this.velocity.z = THREE.MathUtils.damp(this.velocity.z, 0, LAND_HORIZONTAL_DAMP, step);

    const groundY = groundAt(position.x, position.z);
    const altitude = Math.max(0, position.y - groundY);
    const descent = Math.min(28, Math.max(LAND_MIN_DESCENT, altitude * LAND_DESCENT_GAIN));
    this.velocity.y = THREE.MathUtils.damp(this.velocity.y, -descent, LAND_VERTICAL_DAMP, step);

    position.x += this.velocity.x * step;
    position.y += this.velocity.y * step;
    position.z += this.velocity.z * step;

    this.clampHorizontal(position, bounds);

    const landedGround = groundAt(position.x, position.z);
    if (position.y <= landedGround + LAND_CLEARANCE) {
      position.y = landedGround;
      this.velocity.set(0, 0, 0);
      this.active = false;
      this.landing = false;
      this.justLanded = true;
      this.boosting = false;
      this.bank = 0;
      this.pitch = 0;
      return;
    }

    this.updateAttitude(step, 0, 0, 0, false, true);
  }

  private updateAttitude(
    step: number,
    strafe: number,
    wishX: number,
    wishZ: number,
    hasInput: boolean,
    landing: boolean,
  ): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    let targetBank = 0;

    if (!landing && hasInput) {
      let turn = 0;
      if (speed > 1.5) {
        const invSpeed = 1 / speed;
        const headingX = this.velocity.x * invSpeed;
        const headingZ = this.velocity.z * invSpeed;
        const wishInv = 1 / Math.max(1e-6, Math.hypot(wishX, wishZ));
        const targetX = wishX * wishInv;
        const targetZ = wishZ * wishInv;
        const cross = headingX * targetZ - headingZ * targetX;
        const dot = headingX * targetX + headingZ * targetZ;
        turn = Math.atan2(cross, dot);
      }
      const turnWeight = Math.min(1, speed / 14);
      targetBank =
        THREE.MathUtils.clamp(turn, -1, 1) * BANK_TURN * turnWeight + strafe * BANK_STRAFE;
      targetBank = THREE.MathUtils.clamp(targetBank, -BANK_MAX, BANK_MAX);
    }

    this.bank = THREE.MathUtils.damp(this.bank, targetBank, BANK_DAMP, step);

    const speedLean = (speed / BOOST_SPEED) * 0.3;
    const verticalLean = -this.velocity.y * 0.022;
    let targetPitch = THREE.MathUtils.clamp(speedLean + verticalLean, -0.3, 0.45);

    if (!landing) {
      const idle =
        (1 - Math.min(1, speed / NORMAL_SPEED)) * (1 - Math.min(1, Math.abs(this.velocity.y) / 8));
      this.bobPhase += BOB_RATE * step;
      targetPitch += Math.sin(this.bobPhase) * BOB_AMPLITUDE * idle;
    }

    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, PITCH_DAMP, step);
  }

  private clampHorizontal(position: THREE.Vector3, bounds: FlightBounds): void {
    const maxX = Math.max(0, bounds.maxX);
    const minX = bounds.minX ?? -maxX;
    if (position.x < minX) {
      position.x = minX;
      if (this.velocity.x < 0) this.velocity.x = 0;
    } else if (position.x > maxX) {
      position.x = maxX;
      if (this.velocity.x > 0) this.velocity.x = 0;
    }

    const minZ = Math.min(bounds.minZ, bounds.maxZ);
    const maxZ = Math.max(bounds.minZ, bounds.maxZ);
    if (position.z < minZ) {
      position.z = minZ;
      if (this.velocity.z < 0) this.velocity.z = 0;
    } else if (position.z > maxZ) {
      position.z = maxZ;
      if (this.velocity.z > 0) this.velocity.z = 0;
    }
  }

  private snapshot(): FlightFrame {
    this.frame.active = this.active;
    this.frame.landing = this.landing;
    this.frame.landed = this.justLanded;
    this.frame.boosting = this.boosting;
    this.frame.speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.frame.bank = this.bank;
    this.frame.pitch = this.pitch;
    this.frame.verticalSpeed = this.velocity.y;
    return this.frame;
  }
}
