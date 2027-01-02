import { WAY_POINTS } from '../physics/Physics';
import { meteorShare } from '../combat/families';
import * as THREE from 'three';
import { HERO_CLASSES } from '../game/classes';
import { BASE_MOVE_SPEED } from '../game/Pilgrim';
import { DUEL } from '../game/fighter';
import { LOCOMOTION, LocomotionModel, arrivalSpeed, canGlide, canMantle, glideFall, mantleDuration, mantlePose, timeToLand } from '../game/Locomotion';
import { Afterimages } from '../visuals/Afterimages';
import { PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, distanceXZ, dampAngle, smoothstep } from './GameSupport';
import { boundaryPush } from '../world/bounds';
import type { Mage } from '../visuals/Mage';
import type { StanceForce } from '../game/stance';
import { CameraDirector } from './CameraDirector';
import { waterField } from '../world/anime/WaterField';
import { surfAt } from '../world/anime/swash';
import { MOOD } from '../world/anime/moods';
import { spring, stepSpring } from '../visuals/anim/springs';
import { MotionProbe } from '../debug/MotionProbe';
import { STRINGS } from '../ui/strings';
import { FEELING_LASTS, FEELINGS, GESTURES, type Feeling, type Gesture } from '../game/emotes';
import { FightSense, FLIGHT_RULE, flightRefusal, type FlightClaim } from '../game/travel';
import { Ride, RIDE } from '../game/ride';
import { footSurface } from '../audio/matter';
import { Swim, SWIM, type SwimIntent } from '../game/Swim';
import { Wading, type WaderState } from './Wading';

const _push = [0, 0];
const _intent = { dirX: 0, dirZ: 0, magnitude: 0 };
const _landAt = new THREE.Vector3();
const _airJumpAt = new THREE.Vector3();
const _flipCentre = new THREE.Vector3();
const _glideWind = new THREE.Vector3();
const _claim: FlightClaim = { training: false, sandbox: false, stones: 0, relic: false, sealed: false, fight: false };
/** #163: the body's lean on the wind, hanging still and added at full speed (rad). */
const GLIDE_LEAN = [0.3, 0.5] as const;
/** Height (m) the double jump's flip turns about. */
const FLIP_PIVOT = 0.95;
/** #239: from the hero's feet to where they sit, m. */
const SEAT_HIPS = 0.86;
/** How firmly a hang catches the hero (1/s, critically damped). */
const HANG_RATE = 11;
const _moved = new THREE.Vector3();
const _swim: SwimIntent = { dirX: 0, dirZ: 0, magnitude: 0, fast: false, scale: 1 };
const _wader: WaderState = { speed: 0, fall: 0, grounded: true, swimming: false, under: 0, visible: true };
const _pose = { rise: 0, forward: 0 };

/** A ledge pull-up in progress (#53). */
interface Mantle {
  t: number;
  dur: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
}

/**
 * Locomotion feel (#11 Part A), facing, jump, dash, flight integration and
 * the hero animation hand-off. Ground movement runs through
 * `LocomotionModel` (acceleration, gaits, turn limits, pivots, slopes); this
 * layer adds input, collision, jumping, dashing and body lean.
 */
export class PlayerController extends CameraDirector {
  private motionProbe: MotionProbe | null = null;
  private readonly bodyLean = spring();
  private readonly squashSpring = spring();
  /** An art holds the hero in the air at this height (the Grand Circle); null: they fall as usual. */
  protected hang: number | null = null;

  /** #239: the hero's horse. */
  protected readonly ride = new Ride();
  private readonly saddleAt = new THREE.Vector3();
  private horsePitch = 0;
  private lastSeatY = 0;
  /** From the hero's feet to under the saddle: on a slope the horse's back is not above its own place. */
  private readonly seatOff = new THREE.Vector2();
  private readonly reinHands: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private seatSwing = 0;
  private hoofs = 0;

  /** M: the horse comes, or is let go. */
  protected toggleRide(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || pilgrim.dead) return;
    if (this.ride.mounted) return this.getOff();
    const why = this.fight.on
      ? 'Not in a fight. Your horse keeps away until it is over.'
      : !this.world.steed
        ? 'Your horse cannot come here.'
        : this.swim.active || this.airborne || this.flight.active || this.mantle || this.dash || this.mage.rootLocked || (this.wading?.depth ?? 0) > 0.6
          ? 'Your horse needs firm ground beside you.'
          : null;
    if (why) {
      this.ui.showTutorial(why, 3200);
      this.audio.ui();
      return;
    }
    if (!this.mage.tryCancelAction()) return;
    this.moveTarget = null;
    this.ride.mount(this.playerFacing, Math.min(this.loco.speed, 3));
    this.vfx.flightBurst(_airJumpAt.copy(this.playerPos).setY(this.playerPos.y + 0.8), 0xd9ccff, 0.8);
    this.audio.jump();
    this.fireHint('ride', `${this.keyOf('dash')} held is a gallop, ${this.keyOf('jump')} a leap, ${this.keyOf('ride')} gets you off. A middle click locks the view behind you.`, 6200);
  }

  /** Off the horse, by choice or because something happened. */
  protected getOff(): void {
    if (!this.ride.mounted) return;
    const { heading, speed } = this.ride;
    this.ride.dismount();
    this.world.steed?.release();
    // Down on its left side, still with some of its way.
    const side = this.collideMove(this.playerPos.x + Math.cos(heading) * 0.85, this.playerPos.z - Math.sin(heading) * 0.85);
    this.playerPos.x = side.x;
    this.playerPos.z = side.z;
    this.loco.carry(heading, Math.min(speed, 4));
  }

  /** The horse under the hero: where it stands now, and the hero on it. Returns how high they sit. */
  private updateRide(dt: number): number {
    const { ride, mage } = this;
    ride.seat(dt);
    const steed = this.world.steed;
    if (ride.mounted && (!steed || this.indoors() || this.pilgrim?.dead || this.flight.active || this.swim.active || this.fight.on)) this.getOff();
    if (steed?.update(dt, (x, z, y) => this.world.groundAt(x, z, y))) this.vfx.flightBurst(_airJumpAt.set(steed.at.x, steed.at.y + 0.9, steed.at.z), 0xd9ccff, 0.6);
    this.rideShare = ride.seated;
    this.ridePace = Math.min(1, ride.speed / RIDE.gallop);
    if (ride.mounted && steed) {
      const pitch = this.airborne ? THREE.MathUtils.clamp(this.jumpVelocity * 0.045, -0.3, 0.34) : Math.atan(this.groundGrade) * 0.8;
      this.horsePitch = THREE.MathUtils.damp(this.horsePitch, pitch, 8, dt);
      const { hands } = mage.saddle;
      for (const k of [0, 1] as const) this.reinHands[k].copy(hands[k]).add(this.playerPos);
      for (const at of this.reinHands) at.set(at.x + this.seatOff.x, at.y + this.lastSeatY - SEAT_HIPS, at.z + this.seatOff.y);
      steed.carry(this.playerPos, ride.heading, ride.speed, this.horsePitch, -ride.bend * ride.speed * 0.012, ride.seated > 0.7 ? this.reinHands : null, dt, this.saddleAt);
      this.seatOff.set(this.saddleAt.x - this.playerPos.x, this.saddleAt.z - this.playerPos.z);
      const y = this.saddleAt.y - this.playerPos.y;
      const v = dt > 0 ? (y - this.lastSeatY) / dt : 0;
      this.lastSeatY = y;
      this.seatSwing = THREE.MathUtils.damp(this.seatSwing, THREE.MathUtils.clamp(v * 0.7, -1, 1), 14, dt);
      this.hoofbeats(dt);
    }
    else if (this.mode === 'playing' && !this.fight.on && Math.hypot(this.playerPos.x + 400, this.playerPos.z - 640) < 170) this.fireHint('ride-here', `A road made for riding. ${this.keyOf('ride')} calls your horse.`, 5200);
    const { share, hop } = ride.rise;
    mage.root.position.x += this.seatOff.x * share;
    mage.root.position.z += this.seatOff.y * share;
    const s = mage.saddle;
    s.mounted = ride.mounted;
    // #247: every moment, so neither the key nor a blow brings the weapon out up there.
    if (ride.mounted) mage.putAway();
    s.weight = ride.seated;
    s.pace = this.ridePace;
    s.bend = THREE.MathUtils.clamp(-ride.bend * ride.speed * 0.02, -0.35, 0.35);
    s.swing = this.seatSwing;
    return share * (this.lastSeatY - SEAT_HIPS) + hop;
  }

  /** Four beats to a stride at a gallop, dust under them. */
  private hoofbeats(dt: number): void {
    const { speed } = this.ride;
    if (speed < 0.6 || this.airborne) return;
    this.hoofs += dt * (speed < 3 ? 2.2 : speed < 6 ? 3.2 : 1.9 + speed * 0.09) * (speed < 6 ? 1 : 3);
    if (this.hoofs < 1) return;
    this.hoofs -= 1;
    const loud = 0.35 + 0.5 * this.ridePace;
    this.hoofFall(loud);
    if (speed > 6 && !this.inWater) this.vfx.jumpDust(_airJumpAt.copy(this.playerPos).addScaledVector(_moved.set(Math.sin(this.ride.heading), 0, Math.cos(this.ride.heading)), -0.7), 0xe4d2ae, 0.35 + 0.3 * this.ridePace);
  }

  /** One hoof on what is under it. */
  protected hoofFall(loud: number): void {
    const at = this.playerPos;
    if (this.inWater) this.audio.cue('step:water', { at, gain: 0.8 + loud });
    else this.audio.cue(/stone|wood/.test(footSurface(this.world.groundMatter(at.x, at.z, at.y))) ? 'hoof:hard' : 'hoof:soft', { at, gain: 0.6 + loud * 0.7 });
  }

  /** `__aurelith.motion` (#76): per-frame pose recording for `npm run motion:probe`. */
  debugMotion(): MotionProbe {
    this.motionProbe ??= new MotionProbe(this.mage, () => this.playerSpeed);
    return this.motionProbe;
  }

  /** `__aurelith.stance` (#95): the weapon's place, and holding it there. */
  debugStance(): { state: () => ReturnType<Mage['stanceState']>; force: (stance: StanceForce, snap?: boolean) => void } {
    return { state: () => this.mage.stanceState(), force: (stance, snap) => this.mage.setStance(stance, snap) };
  }

  private bladeOut = 1;
  /** The katana's click as it goes home. */
  private hearSheathe(): void {
    const { state, drawn } = this.mage.stanceState();
    if (this.mage.hand === 'katana' && state === 'sheathing' && this.bladeOut > 0.3 && drawn <= 0.3) this.audio.cue('hundredfold_sheathe', { at: this.playerPos });
    this.bladeOut = drawn;
  }

  /** #95: the draw / sheathe key. */
  protected toggleSheathe(): void {
    if (this.mode !== 'playing' || !this.pilgrim || this.pilgrim.dead || this.ui.hasOpenPanel()) return;
    this.mage.toggleStance();
  }

  /** #207: the emote key. */
  protected toggleEmotes(): void {
    if (this.ui.emotes.isOpen || !this.emotesRefused()) this.ui.emotes.press();
  }

  /** Emotes belong to quiet moments on the ground; says why not. */
  private emotesRefused(): boolean {
    if (this.mode !== 'playing' || !this.pilgrim || this.pilgrim.dead || this.ui.hasOpenPanel()) return true;
    const why = this.fight.on || this.bossSpawned ? STRINGS.emotes.fight : this.swim.active || this.flight.active || this.airborne ? STRINGS.emotes.ground : null;
    if (why) this.ui.showTutorial(why, 2200);
    return why !== null;
  }

  protected override gesture(gesture: Gesture): void {
    if (this.emotesRefused()) return;
    this.moveTarget = null;
    if (!this.mage.gesture(gesture)) this.ui.showTutorial(STRINGS.emotes.still, 2200);
  }

  protected override feel(feeling: Feeling): void {
    if (!this.emotesRefused()) this.mage.emote(feeling.mood, FEELING_LASTS, true);
  }

  /** `__aurelith.emotes`. */
  debugEmotes() {
    return {
      state: () => ({ open: this.ui.emotes.isOpen, gesturing: this.mage.gesturing, mood: this.mage.faceMood }),
      gesture: (id: string) => GESTURES.filter((g) => g.id === id).forEach((g) => this.gesture(g)),
      feel: (id: string) => FEELINGS.filter((f) => f.id === id).forEach((f) => this.feel(f)),
    };
  }

  /** Camera-relative WASD, or the click-to-move target with arrival. */
  protected readMoveIntent(): typeof _intent {
    let dx = 0;
    let dz = 0;
    if (this.steer && this.steer.keys !== this.waysHeld()) this.steer = null;
    const yaw = this.steer?.yaw ?? this.cameraYaw;
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    if (this.held('moveForward')) {
      dx += forwardX;
      dz += forwardZ;
    }
    if (this.held('moveBack')) {
      dx -= forwardX;
      dz -= forwardZ;
    }
    if (this.held('moveRight')) {
      dx += rightX;
      dz += rightZ;
    }
    if (this.held('moveLeft')) {
      dx -= rightX;
      dz -= rightZ;
    }
    _intent.magnitude = 0;
    if (Math.hypot(dx, dz) > 0.01) {
      this.moveTarget = null;
      _intent.magnitude = 1;
    } else if (this.moveTarget) {
      dx = this.moveTarget.x - this.playerPos.x;
      dz = this.moveTarget.z - this.playerPos.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.06) {
        this.moveTarget = null;
      } else {
        const cruise = LocomotionModel.gaitSpeed({ walk: false, sprint: true, speedScale: this.speedScale() });
        _intent.magnitude = Math.min(1, arrivalSpeed(distance) / Math.max(0.01, cruise));
      }
    }
    const length = Math.hypot(dx, dz);
    _intent.dirX = length > 1e-6 ? dx / length : 0;
    _intent.dirZ = length > 1e-6 ? dz / length : 0;
    // Root-locked arts (Hollow Purple, Rasengan, Honoikazuchi) and knockdowns
    // hold the pilgrim still; the direction is kept so the turn reads.
    if (this.mage?.rootLocked) _intent.magnitude = 0;
    return _intent;
  }

  /** Facing one way and going another (an enemy marked): quick footwork, not a run. */
  private sidesteps(intent: typeof _intent): boolean {
    return this.holdsFacing() && intent.dirX * Math.sin(this.playerFacing) + intent.dirZ * Math.cos(this.playerFacing) < 0.5;
  }

  /** Class/gear speed relative to the base, with charge and stance modifiers. */
  protected speedScale(): number {
    if (!this.pilgrim) return 1;
    return (
      (this.pilgrim.stats.moveSpeed / BASE_MOVE_SPEED) *
      (this.chargeState.active ? 0.68 : 1) *
      (this.tidalTimer > 0 ? 1.1 : 1) *
      // Water holds the legs back, more the deeper it is (#153).
      (1 - 0.34 * THREE.MathUtils.clamp((this.wading?.depth ?? 0) / 1.2, 0, 1))
    );
  }

  /** #101: how firmly the feet hold the ground (`LocomotionInput.grip`). */
  protected grip(): number {
    return 1;
  }

  /** #83 Falling Petal: a set arc over `dur` seconds instead of the jump's own gravity. */
  /** `top`, `fall`: up fast, held, and down like a stone (`meteorShare`) instead of one even arc. */
  protected leap: { t: number; dur: number; height: number; from: number; to: number; top?: number; fall?: number } | null = null;

  /** Click-to-move progress watch: best distance to the target and time since it improved. */
  private stuckTime = 0;
  private stuckBest = Infinity;
  private stuckFor: THREE.Vector3 | null = null;
  /** Ground the current jump or fall left from: caps how high a mantle reaches (#53). */
  protected jumpFromY = 0;
  protected mantle: Mantle | null = null;

  /** Walkable ground under the hero: terrain, or a deck/step/slab within a step of the feet (#5). */
  protected groundHere(): number {
    return Math.max(this.world.groundAt(this.playerPos.x, this.playerPos.z, this.playerPos.y), this.buoy(this.playerPos.x, this.playerPos.z));
  }

  /** #153: in deep water the feet go no lower than this: the water carries. -Infinity where there is none. */
  private buoy(x: number, z: number): number {
    return this.world.waterTop(x, z) - SWIM.hang;
  }

  /**
   * Slide a horizontal move along walls, huts, trunks and pillars (#5):
   * Rapier's character controller resolves it against the static colliders.
   */
  protected collideMove(nextX: number, nextZ: number, through = false): THREE.Vector3 {
    return this.world.playerMover.move(this.playerPos, nextX - this.playerPos.x, nextZ - this.playerPos.z, _moved, through);
  }

  /** Ground grade (rise over run) along a heading, sampled ±0.9 m. */
  protected sampleGrade(heading: number): number {
    // On a bridge or a floor the land below says nothing.
    if (this.playerPos.y > this.world.heightAt(this.playerPos.x, this.playerPos.z) + 0.5) return 0;
    const ax = Math.sin(heading) * 0.9;
    const az = Math.cos(heading) * 0.9;
    const ahead = this.world.heightAt(this.playerPos.x + ax, this.playerPos.z + az);
    const behind = this.world.heightAt(this.playerPos.x - ax, this.playerPos.z - az);
    return (ahead - behind) / 1.8;
  }

  /** #259: seconds this hero's body still lags; the skills they have let go of do not. */
  protected lagLeft = 0;

  /** The time that passes for the body in `dt`: its steps, dashes, swings and wind-ups. */
  protected bodyTime(dt: number): number {
    return this.lagLeft > 0 ? dt * DUEL.outpaced.pace : dt;
  }

  protected updateMovement(dt: number): number {
    if (!this.pilgrim || this.pilgrim.dead) return 0;
    if (this.heroFreeze > 0) {
      this.heroFreeze = Math.max(0, this.heroFreeze - dt);
      return 0;
    }
    if (this.passing && !this.dash) this.stepOut();
    if (this.flight.active && this.calledDown) this.windDown();
    if (this.flight.active) {
      this.loco.reset(this.playerFacing);
      return this.updateFlight(dt);
    }
    if (this.mantle) return this.updateMantle(dt);
    const shift = this.held('dash');
    this.sprintHold = shift ? this.sprintHold + dt : 0;
    this.updateJump(dt);
    if (this.dash) return this.updateDash(dt);
    if (this.swim.active || this.lifted()) return this.updateSwim(dt);

    const intent = this.readMoveIntent();
    const grounded = !this.airborne;
    const walk = this.held('walk');
    this.groundGrade = grounded ? this.sampleGrade(this.loco.heading) : 0;
    if (this.ride.mounted) {
      this.ride.step({ dirX: intent.dirX, dirZ: intent.dirZ, magnitude: intent.magnitude, gallop: shift, walk, grounded, grade: this.groundGrade }, dt);
      this.loco.carry(this.ride.heading, this.ride.speed);
    } else if (this.gliding) this.loco.glide(intent, dt);
    else this.loco.step(
      {
        dirX: intent.dirX,
        dirZ: intent.dirZ,
        magnitude: intent.magnitude,
        walk,
        sprint: !walk && !this.sidesteps(intent),
        speedScale: this.speedScale(),
        grip: this.grip(),
        grade: this.groundGrade,
        grounded,
      },
      dt,
    );
    if (this.loco.pivoting && this.loco.speed > LOCOMOTION.pivot.minSpeed * 0.92 && this.dashEmit <= 0) {
      // Skid dust as the run bites into the ground.
      if (!this.inWater) this.vfx.jumpDust(this.playerPos.clone(), 0xe9d3a8, 0.7);
      this.dashEmit = 0.12;
    }
    this.dashEmit = Math.max(0, this.dashEmit - dt);

    let nextX = THREE.MathUtils.clamp(this.playerPos.x + this.loco.vx * dt, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    let nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + this.loco.vz * dt,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );
    // The edge of the world turns you back gently (#18) instead of a wall.
    const veil = boundaryPush(nextX, nextZ, _push);
    if (veil > 0) {
      nextX += _push[0] * dt;
      nextZ += _push[1] * dt;
      if (veil > 0.35) this.fireHint('veil', 'The veil thickens. The last light does not reach beyond the mountains.', 4200);
    }
    if (this.moveTarget) {
      const before = distanceXZ(this.playerPos, this.moveTarget);
      const after = Math.hypot(this.moveTarget.x - nextX, this.moveTarget.z - nextZ);
      if (after < 0.08 || (before < 0.6 && after > before)) {
        nextX = this.moveTarget.x;
        nextZ = this.moveTarget.z;
        this.moveTarget = null;
        this.loco.halt();
      }
    }

    // Walls, huts, trunks and pillars block and the move slides along them.
    const wantX = nextX - this.playerPos.x;
    const wantZ = nextZ - this.playerPos.z;
    const wanted = Math.hypot(wantX, wantZ);
    const moved = this.collideMove(nextX, nextZ);
    // #53: jumping into a ledge too tall to clear pulls the hero up onto it.
    if (this.airborne && this.world.playerMover.blocked && wanted > 1e-4 && intent.magnitude > 0.1 && this.tryMantle(wantX / wanted, wantZ / wanted)) {
      return this.loco.speed;
    }
    nextX = moved.x;
    nextZ = moved.z;
    const run = Math.hypot(nextX - this.playerPos.x, nextZ - this.playerPos.z);
    if (this.moveTarget !== this.stuckFor) {
      this.stuckFor = this.moveTarget;
      this.stuckBest = Infinity;
      this.stuckTime = 0;
    }
    if (this.moveTarget && wanted > 1e-4) {
      // A click-to-move walk pinned against a wall gives up instead of
      // pushing (or sliding back and forth) forever: no 10 cm of progress in 0.5 s.
      const left = Math.hypot(this.moveTarget.x - nextX, this.moveTarget.z - nextZ);
      if (left < this.stuckBest - 0.1) {
        this.stuckBest = left;
        this.stuckTime = 0;
      } else if ((this.stuckTime += dt) > 0.5) {
        this.moveTarget = null;
        this.loco.halt();
      }
    } else {
      this.stuckTime = 0;
      this.stuckBest = Infinity;
    }
    const currentGround = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    const terrainNext = this.world.heightAt(nextX, nextZ);
    // Keep the pilgrim off near-vertical cliff faces; rolling slopes are fine.
    if (grounded && terrainNext > this.playerPos.y && run > 1e-5 && (terrainNext - currentGround) / run > 2.1) {
      this.loco.halt();
      this.moveTarget = null;
      nextX = this.playerPos.x;
      nextZ = this.playerPos.z;
    }
    this.playerPos.x = nextX;
    this.playerPos.z = nextZ;
    this.resolveVertical(this.groundHere(), dt);
    if ((this.loco.speed > 0.05 || this.loco.pivoting) && !this.holdsFacing()) this.playerFacing = this.loco.heading;
    return this.loco.speed;
  }

  /** #153: in water too deep to stand. */
  protected readonly swim = new Swim();
  private wading: Wading | null = null;

  /** No arts, no blows and no guard while swimming; says so. */
  protected override afloat(quiet = false): boolean {
    if (this.ride.mounted) {
      if (!quiet) this.fireHint('ride-arms', `Both hands are on the reins. ${this.keyOf('ride')} gets you off.`, 3600);
      return true;
    }
    if (!this.swim.active) return false;
    if (!quiet) this.fireHint('swim', 'Both arms are busy. Shift dives, Space leaps from the water.', 4200);
    return true;
  }

  /** Feet in the water: they throw spray, not dust. */
  protected get inWater(): boolean {
    return (this.wading?.depth ?? 0) > 0.06;
  }

  /** The water has the feet off the ground. */
  private lifted(): boolean {
    if (this.leap || this.hang !== null || (this.airborne && this.jumpVelocity > 0)) return false;
    const { x, y, z } = this.playerPos;
    const level = this.world.waterTop(x, z);
    if (level === -Infinity) return false;
    // A wave passing over is no reason to swim: what counts is the calm depth.
    if (this.world.stillWater(x, z) - this.world.groundAt(x, z, y) < SWIM.depth) return false;
    return (this.airborne ? this.airY : y) <= level - SWIM.hang + 0.06;
  }

  private updateSwim(dt: number): number {
    const { swim, playerPos } = this;
    if (!swim.active) {
      swim.enter(this.airborne ? this.airY : playerPos.y, this.loco.vx, this.loco.vz, this.airborne ? -this.jumpVelocity : 0, this.playerFacing);
      this.airborne = false;
      this.jumpOffset = 0;
      this.jumpVelocity = 0;
      this.jumpWindup = 0;
      this.jumpBuffer = 0;
      this.airJumpsUsed = 0;
      this.airFlip = -1;
      this.cancelCharge();
      this.cancelAim();
      this.cancelCleave();
      this.mage.abortActions();
      this.endAttack();
    }
    const intent = this.readMoveIntent();
    Object.assign(_swim, intent);
    _swim.fast = this.sprintHold > LOCOMOTION.sprintHoldDelay;
    _swim.scale = this.pilgrim ? this.pilgrim.stats.moveSpeed / BASE_MOVE_SPEED : 1;
    const level = this.world.waterTop(playerPos.x, playerPos.z);
    swim.step(_swim, level, this.world.groundAt(playerPos.x, playerPos.z, playerPos.y), dt);
    let nextX = THREE.MathUtils.clamp(playerPos.x + swim.vx * dt, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    let nextZ = THREE.MathUtils.clamp(playerPos.z + swim.vz * dt, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    const veil = boundaryPush(nextX, nextZ, _push);
    if (veil > 0) {
      nextX += _push[0] * dt;
      nextZ += _push[1] * dt;
      if (veil > 0.35) this.fireHint('veil', 'The veil thickens. The last light does not reach beyond the mountains.', 4200);
    }
    playerPos.y = swim.y;
    const moved = this.collideMove(nextX, nextZ);
    playerPos.x = moved.x;
    playerPos.z = moved.z;
    if (this.moveTarget && distanceXZ(playerPos, this.moveTarget) < 0.5) this.moveTarget = null;
    this.playerFacing = swim.heading;
    this.loco.reset(swim.heading);
    const ground = this.world.groundAt(playerPos.x, playerPos.z, playerPos.y);
    if (this.world.stillWater(playerPos.x, playerPos.z) - ground < SWIM.stand) {
      // Ground under the feet: walk on out at the pace one came in.
      swim.leave();
      if (swim.speed > 0.4) this.loco.carry(swim.heading, swim.speed);
      if (playerPos.y - ground > LOCOMOTION.jump.ledgeDrop) this.resolveVertical(ground, dt);
    }
    return swim.speed;
  }

  /** #153: a short dive forward, under the surface: the evade of a swimmer. */
  protected swimDive(): boolean {
    const intent = this.readMoveIntent();
    const still = intent.magnitude <= 0.05;
    const dx = still ? Math.sin(this.swim.heading) : intent.dirX;
    const dz = still ? Math.cos(this.swim.heading) : intent.dirZ;
    if (!this.swim.startDive(dx, dz)) return false;
    this.moveTarget = null;
    const { x, z } = this.playerPos;
    this.wading?.splash(x + dx * 0.6, z + dz * 0.6, this.world.waterTop(x, z), 0.42, dx, dz);
    this.audio.cue('water:splash', { at: this.playerPos });
    return true;
  }

  /** What the water does with the hero, and they with it. */
  private updateWading(dt: number): void {
    this.wading ??= new Wading(this.world, this.vfx.matter, (id, at, gain) => this.audio.cue(id, { at, gain }));
    _wader.speed = this.flight.active ? this.flightSpeed : this.playerSpeed;
    _wader.fall = this.airborne ? this.jumpVelocity : this.swim.active ? this.swim.vy : this.fell;
    _wader.grounded = !this.airborne && !this.flight.active;
    _wader.swimming = this.swim.active;
    _wader.under = this.swim.under;
    this.fell = 0;
    this.wading.update(dt, this.playerPos, _wader);
  }

  private swimLift = 0;

  /** How fast the hero came down this frame, m/s, negative. */
  private fell = 0;

  /** A foot comes down in water: its ring. False on dry ground. */
  protected override footInWater(at: THREE.Vector3): boolean {
    return this.wading?.step(at, this.playerSpeed) ?? false;
  }

  /** `__aurelith.water` (#153). */
  debugWater(): { state: () => Record<string, unknown> } {
    return {
      state: () => ({ swimming: this.swim.active, speed: this.swim.speed, under: this.swim.under, depth: this.wading?.depth ?? 0, level: this.world.waterTop(this.playerPos.x, this.playerPos.z), wet: { ...this.wading?.wet }, field: waterField.state, tide: MOOD[26], surf: surfAt(this.playerPos.x, MOOD[26]) }),
    };
  }

  /**
   * #53: airborne and blocked while moving along (dirX, dirZ): pull up onto
   * the ledge ahead if its lip is within the mantle reach.
   */
  protected tryMantle(dirX: number, dirZ: number): boolean {
    const m = LOCOMOTION.mantle;
    const feet = this.airY;
    const top = this.world.ledgeAhead(this.playerPos.x, this.playerPos.z, dirX, dirZ, feet, m.reach);
    if (!canMantle(top, feet, this.jumpFromY, this.mantleHeight(dirX, dirZ))) return false;
    // A rising jump that will clear the lip anyway keeps its arc.
    const j = LOCOMOTION.jump;
    if (this.jumpVelocity > 0 && feet + (this.jumpVelocity * this.jumpVelocity) / (2 * j.gravity) > top - this.world.playerMover.stepHeight + 0.08) return false;
    const reach = this.world.playerMover.radius + 0.42;
    this.mantle = {
      t: 0,
      dur: mantleDuration(top - feet),
      fromX: this.playerPos.x,
      fromY: feet,
      fromZ: this.playerPos.z,
      toX: this.playerPos.x + dirX * reach,
      toY: top,
      toZ: this.playerPos.z + dirZ * reach,
    };
    this.jumpVelocity = 0;
    this.jumpBuffer = 0;
    this.endGlide();
    this.moveTarget = null;
    this.landSquashVelocity -= 1.2;
    return true;
  }

  /** Highest lip over the take-off ground the hero may pull up onto, moving along (dirX, dirZ). */
  protected mantleHeight(_dirX: number, _dirZ: number): number {
    return LOCOMOTION.mantle.maxHeight;
  }

  /** Pull-up in progress: rise onto the lip, roll over it, land. */
  protected updateMantle(dt: number): number {
    const m = this.mantle!;
    m.t += dt;
    const u = Math.min(1, m.t / m.dur);
    mantlePose(u, _pose);
    this.playerPos.set(
      m.fromX + (m.toX - m.fromX) * _pose.forward,
      m.fromY + (m.toY - m.fromY) * _pose.rise,
      m.fromZ + (m.toZ - m.fromZ) * _pose.forward,
    );
    this.airY = this.playerPos.y;
    this.jumpOffset = Math.max(0, this.playerPos.y - m.toY);
    this.world.playerMover.place(this.playerPos);
    if (u >= 1) {
      this.mantle = null;
      this.land(this.groundHere());
    }
    return this.loco.speed;
  }

  /** Clear locomotion, jump and lean state (new journey, respawn, teleport). */
  protected resetLocomotion(): void {
    if (this.ride.mounted) this.ride.dismount();
    this.ride.seated = 0;
    this.world.steed?.hide();
    this.mage?.abortActions();
    this.loco.reset(this.playerFacing);
    this.jumpWindup = 0;
    this.jumpBuffer = 0;
    this.coyoteTimer = 0;
    this.sprintHold = 0;
    this.airY = this.playerPos.y;
    this.landSquash = 0;
    this.landSquashVelocity = 0;
    this.bodyPitch = 0;
    this.bodyLean.x = this.bodyLean.v = 0;
    this.squashSpring.x = this.squashSpring.v = 0;
    this.bodyRoll = 0;
    this.groundGrade = 0;
    this.mantle = null;
    this.leap = null;
    this.hang = null;
    this.swim.leave();
    this.endGlide();
    this.wading?.reset();
    if (this.mage) this.mage.root.scale.set(1, 1, 1);
  }

  /** Airborne integration against the ground, ledges and landings. */
  protected resolveVertical(ground: number, dt: number): void {
    if (this.airborne) {
      if (this.airY <= ground) {
        this.land(ground);
      } else {
        this.playerPos.y = this.airY;
        this.jumpOffset = this.airY - ground;
      }
      return;
    }
    if (this.playerPos.y - ground > LOCOMOTION.jump.ledgeDrop) {
      // Ran off an edge: fall, with coyote time to still jump.
      this.airborne = true;
      this.airY = this.playerPos.y;
      this.jumpFromY = this.playerPos.y;
      this.jumpVelocity = 0;
      this.jumpCut = true;
      this.coyoteTimer = LOCOMOTION.jump.coyote;
      this.jumpOffset = this.airY - ground;
      return;
    }
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, ground, 24, dt);
  }

  protected land(ground: number): void {
    const fall = Math.max(0, -this.jumpVelocity);
    this.fell = -fall;
    this.endGlide();
    const wet = this.world.waterTop(this.playerPos.x, this.playerPos.z) - ground > 0.08;
    this.leap = null;
    this.hang = null;
    this.airJumpsUsed = 0;
    this.airFlip = -1;
    this.airborne = false;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.playerPos.y = ground;
    this.landSquashVelocity += Math.min(3.4, 0.7 + fall * 0.3);
    const heavy = fall > LOCOMOTION.jump.heavyLanding;
    _landAt.copy(this.playerPos);
    if (!wet) this.vfx.jumpDust(_landAt.clone(), 0xf0e2c4, heavy ? 2.1 : 1 + fall * 0.04);
    if (heavy) {
      this.kickVelocity.y -= 0.4 + Math.min(0.8, (fall - LOCOMOTION.jump.heavyLanding) * 0.08);
      this.addTrauma(0.08 + Math.min(0.12, fall * 0.008));
      this.audio.impact(false);
    }
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      this.launchJump();
    }
  }

  /** Whether the body keeps its own facing while the feet travel elsewhere (lock-on strafing, #48). */
  protected holdsFacing(): boolean {
    return false;
  }

  protected updateFacing(dt: number): void {
    if (!this.mage) return;
    // While running, the body follows the feet. #178: a mark turns nobody, unless the camera is tied to it too.
    if (this.cameraFollowsMark && !this.crosshairOn && this.playerSpeed < 0.2 && this.selectedEnemy?.alive && !this.markFacingOff) {
      const dist = distanceXZ(this.playerPos, this.selectedEnemy.pos);
      if (dist < 16) {
        this.playerFacing = Math.atan2(
          this.selectedEnemy.pos.x - this.playerPos.x,
          this.selectedEnemy.pos.z - this.playerPos.z,
        );
      }
    }
    this.mage.root.position.copy(this.playerPos);
    this.mage.root.position.y -= this.world.sunkAt(this.playerPos);
    this.mage.setFacing(this.playerFacing, false);
    void dt;
  }

  protected updateMage(dt: number): void {
    if (!this.mage) return;
    this.updateWading(dt);
    this.mageLod.update(this.camera.position.distanceTo(this.playerPos));
    this.mage.root.position.copy(this.playerPos);
    this.mage.root.position.y -= this.world.sunkAt(this.playerPos);
    // #153: how high a swimmer lies; eased, so that wading in and out has no step in it.
    const [upright, flat] = SWIM.lift;
    const lift = this.swim.active ? upright + (flat - upright) * Math.max(this.swim.stretched, this.swim.under) : 0;
    this.swimLift = THREE.MathUtils.damp(this.swimLift, lift, this.airborne ? 9 : 5, dt);
    this.mage.root.position.y += this.swimLift + this.updateRide(dt);
    this.mage.setFacing(this.playerFacing, false);

    // Whole-body lean: into acceleration, into the slope, with the jump arc
    // and flight pitch. A slightly underdamped spring so it settles alive.
    const grounded = !this.airborne && !this.flight.active;
    this.glideAmount = THREE.MathUtils.damp(this.glideAmount, this.gliding ? 1 : 0, this.airborne ? 5 : 11, dt);
    this.audio.glide(this.gliding);
    const jumpLean = this.gliding ? GLIDE_LEAN[0] + GLIDE_LEAN[1] * Math.min(1, this.loco.speed / LOCOMOTION.glide.speed) : this.airborne ? THREE.MathUtils.clamp(this.jumpVelocity * 0.014, -0.07, 0.075) : 0;
    const flightLean = this.flightPitch * this.flightAmount;
    const accelLean = grounded ? THREE.MathUtils.clamp(this.loco.accel * 0.0034, -0.11, 0.075) : 0;
    const slopeLean = grounded
      ? THREE.MathUtils.clamp(Math.atan(this.groundGrade) * 0.3, -LOCOMOTION.slope.maxTilt, LOCOMOTION.slope.maxTilt)
      : 0;
    // The leans follow the travel, which isn't the facing while strafing.
    const drift = grounded ? this.loco.heading - this.playerFacing : 0;
    const along = Math.cos(drift);
    const travelLean = accelLean + slopeLean;
    // Head down into a dive, up out of it.
    const diveLean = this.swim.active ? THREE.MathUtils.clamp(-this.swim.vy * 0.2, -0.5, 0.6) * Math.min(1, this.swim.speed / 3) : 0;
    const pitchTarget = jumpLean + flightLean + diveLean + travelLean * along;
    stepSpring(this.bodyLean, pitchTarget, 1.95, 0.7, dt);
    this.bodyPitch = this.bodyLean.x;
    // #64: the double jump's front flip rides on top of the lean (eased, one turn).
    let flip = 0;
    if (this.airFlip >= 0) {
      this.airFlip = this.airborne ? this.airFlip + dt / LOCOMOTION.jump.flipTime : 1;
      if (this.airFlip >= 1) this.airFlip = -1;
      else flip = smoothstep(this.airFlip) * Math.PI * 2;
    }
    this.mage.root.rotation.x = this.bodyPitch + flip;
    const turnBank = grounded
      ? THREE.MathUtils.clamp(-this.loco.angularVelocity * this.loco.speed * 0.012, -0.21, 0.21)
      : 0;
    const glideBank = this.gliding ? THREE.MathUtils.clamp(-this.loco.angularVelocity * 0.2, -0.42, 0.42) : 0;
    const strafeRoll = -travelLean * Math.sin(drift);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, this.flightBank * this.flightAmount + turnBank * along + strafeRoll + glideBank, 7.5, dt);
    this.mage.root.rotation.z = this.bodyRoll;
    const aboutHips = flip !== 0 ? 1 : this.glideAmount;
    if (aboutHips > 0.002) {
      // Turn about the body's middle, not the feet: shift the root so the hips stay put.
      const pivot = FLIP_PIVOT * aboutHips;
      _flipCentre.set(0, pivot, 0).applyEuler(this.mage.root.rotation);
      this.mage.root.position.x -= _flipCentre.x;
      this.mage.root.position.y += pivot - _flipCentre.y;
      this.mage.root.position.z -= _flipCentre.z;
    }

    // Anticipation crouch and landing give on a spring. The landing clip does the
    // crouching (#76); the body itself only gives a little, or it reads as rubber.
    const squashTarget = this.jumpWindup > 0 ? 0.1 : 0;
    this.squashSpring.v = this.landSquashVelocity;
    stepSpring(this.squashSpring, squashTarget, 2.9, 0.58, dt);
    this.landSquash = THREE.MathUtils.clamp(this.squashSpring.x, -0.12, 0.24);
    this.squashSpring.x = this.landSquash;
    this.landSquashVelocity = this.squashSpring.v;
    const give = this.landSquash * 0.45;
    this.mage.root.scale.set(1 + give * 0.42, 1 - give, 1 + give * 0.42);

    if (this.castTimer > 0) this.castTimer = Math.max(0, this.castTimer - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    const dashU = this.dash ? Math.min(1, this.dash.t / this.dash.dur) : 1;
    this.mage.update(dt, this.elapsed, {
      strafe: this.holdsFacing() || this.dash !== null || this.loco.pivoting,
      speed: this.flight.active ? this.flightSpeed : this.ride.seated > 0.3 ? 0 : this.playerSpeed,
      casting: this.castTimer > 0 ? this.castKind : null,
      hurt: this.hurtTimer > 0,
      flight: this.flightAmount,
      flightBank: this.flightBank,
      flightPitch: this.flightPitch,
      air: this.airborne && !this.flight.active && !this.leap && !this.ride.mounted ? 1 : 0,
      airVelocity: this.jumpVelocity,
      glide: this.gliding,
      lunge: this.dash ? 1 - dashU * 0.5 : 0,
      grounded: !this.airborne || this.flight.active || this.leap !== null || this.ride.mounted,
      verticalSpeed: this.airborne ? this.jumpVelocity : 0,
      dashing: this.dash !== null && !this.dash.skill,
      accel: this.loco.accel,
      // While a reversal skids the key is still held (#235).
      wanted: this.loco.pivoting ? 0.01 : this.loco.wanted,
      engaged: !this.swim.active && !this.ride.mounted && (this.weaponWanted() || this.flight.active),
      swim: this.swim.active ? Math.max(this.swim.stretched, this.swim.under) : undefined,
      dive: this.swim.under,
      // #82: a duel goes on over the fallen.
      dead: this.pilgrim?.dead,
      wet: this.wading?.wet,
    });
    this.hearSheathe();
    this.afterimages?.update(dt);

    if (this.pilgrim) {
      let alpha = 1;
      if (this.pilgrim.dead) {
        alpha = 0.42;
      } else if (this.pilgrim.invuln > 0) {
        alpha = 0.78 + Math.sin(this.elapsed * 34) * 0.12;
      }
      if (alpha !== this.lastAlpha) {
        this.mage.setTransparent(alpha);
        this.lastAlpha = alpha;
      }
    }
  }

  protected override leapDrop(): number {
    const leap = this.leap;
    if (leap?.top === undefined) return 0;
    return Math.max(0, this.playerPos.y - THREE.MathUtils.lerp(leap.from, leap.to, Math.min(1, leap.t / leap.dur))) * 0.72;
  }

  /** 0..1 eased glide, for turning the body about the hips. */
  private glideAmount = 0;
  /** A fight brought the hero down out of flight: the wind holds them without the key. */
  private carriedDown = false;
  protected readonly fight = new FightSense();

  /** Hero's height over what is under them, while off the ground. */
  protected clearance(): number {
    return this.airY - this.groundHere();
  }

  protected endGlide(): void {
    if (this.gliding && !this.flight.active) this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.gliding = false;
    this.carriedDown = false;
    this.audio.glide(false);
  }

  /** #163: jump held in a fall opens the glide; letting go, a rise or anything that moves the hero ends it. */
  private updateGlide(): void {
    const free = this.airborne && !this.ride.mounted && !this.leap && this.hang === null && !this.dash && this.airFlip < 0;
    const wants = this.carriedDown || this.held('jump');
    const was = this.gliding;
    this.gliding = free && wants && this.jumpVelocity <= 0 && canGlide(this.jumpVelocity, was ? 0 : this.clearance(), was);
    if (this.gliding === was) return;
    if (this.gliding) {
      this.loco.carry(this.loco.speed > 0.3 ? this.loco.heading : this.playerFacing, this.loco.speed);
      this.vfx.flightBurst(_airJumpAt.set(this.playerPos.x, this.airY + 1, this.playerPos.z), 0xfff0c8, 0.4);
      this.fovKick = Math.min(9, this.fovKick + 1.2);
    } else this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
  }

  /** Whether a real fight is on (`FightSense`): called every playing frame. */
  protected updateFight(dt: number): void {
    let hunted = false;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || !enemy.aggro || enemy.dummy) continue;
      const { x, y, z } = enemy.pos;
      if (Math.hypot(x - this.playerPos.x, y - this.playerPos.y, z - this.playerPos.z) < FLIGHT_RULE.near) {
        hunted = true;
        break;
      }
    }
    this.fight.update(dt, hunted);
    if (this.fight.on) this.ui.emotes.close();
  }

  private flightRefused(): 'stones' | 'fight' | null {
    const p = this.pilgrim!;
    _claim.training = this.trainingRun;
    _claim.sandbox = p.sandbox;
    _claim.stones = p.litShrineCount;
    _claim.relic = p.equipped.charm?.flies === true;
    _claim.sealed = this.bossSpawned || this.activeShrine !== null;
    _claim.fight = this.fight.on;
    return flightRefusal(_claim);
  }

  /** In the air when a fight starts. */
  private get calledDown(): boolean {
    return this.flightRefused() === 'fight';
  }

  /** Flight ends without a landing: the hero is airborne on their own. */
  protected leaveFlight(): void {
    this.flight.reset();
    this.flightAmount = 0;
    this.flightSpeed = 0;
    this.flightBoosting = false;
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.airborne = true;
    this.airY = this.playerPos.y;
    this.airJumpsUsed = 0;
    this.airFlip = -1;
  }

  /** #163: a fight brings a flying hero down on the wind. */
  private windDown(): void {
    const { x, y, z } = this.flight.velocity;
    const speed = Math.hypot(x, z);
    this.leaveFlight();
    this.loco.carry(speed > 0.5 ? Math.atan2(x, z) : this.playerFacing, Math.min(speed, LOCOMOTION.glide.speed * 1.4));
    this.jumpFromY = this.airY;
    this.jumpVelocity = THREE.MathUtils.clamp(y, -LOCOMOTION.glide.fastest, 0);
    this.jumpCut = true;
    this.carriedDown = true;
    this.gliding = true;
    this.ui.showTutorial('A fight. The wind sets you down, and will not lift you until it is over.', 4200);
  }

  protected updateJump(dt: number): void {
    this.updateGlide();
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.jumpWindup > 0) {
      this.jumpWindup -= dt;
      if (this.jumpWindup <= 0) {
        this.jumpWindup = 0;
        this.launchJump();
      }
    }
    if (this.leap) {
      const leap = this.leap;
      leap.t += dt;
      const u = Math.min(1, leap.t / leap.dur);
      if (leap.top !== undefined && leap.fall !== undefined) {
        const last = this.airY;
        this.airY = leap.from + (leap.to - leap.from) * u + leap.height * meteorShare(u, leap.top, leap.fall);
        this.jumpVelocity = dt > 0 ? (this.airY - last) / dt : 0;
        if (u >= 1) this.leap = null;
        return;
      }
      this.airY = leap.from + (leap.to - leap.from) * u + 4 * leap.height * u * (1 - u);
      this.jumpVelocity = (leap.to - leap.from + 4 * leap.height * (1 - 2 * u)) / leap.dur;
      if (u >= 1) this.leap = null;
      return;
    }
    if (!this.airborne) return;
    if (this.hang !== null) {
      // The rise or fall gives way softly and settles at the height it was caught at.
      const k = Math.exp(-HANG_RATE * dt);
      const off = this.airY - this.hang;
      const pull = (this.jumpVelocity + HANG_RATE * off) * dt;
      this.airY = this.hang + (off + pull) * k;
      this.jumpVelocity = (this.jumpVelocity - HANG_RATE * pull) * k;
      return;
    }
    // Variable height: letting go early trims the rest of the rise.
    if (!this.jumpCut && this.jumpCutAllowed && this.jumpVelocity > 0 && !this.held('jump')) {
      this.jumpVelocity *= LOCOMOTION.jump.releaseCut;
      this.jumpCut = true;
    }
    if (this.gliding) {
      this.jumpVelocity = glideFall(this.jumpVelocity, this.carriedDown ? this.clearance() : 0, this.carriedDown, dt);
      this.airY += this.jumpVelocity * dt;
      _airJumpAt.set(this.playerPos.x, this.airY, this.playerPos.z);
      this.vfx.setFlightStreaks(true, _airJumpAt, _glideWind.set(this.loco.vx, 0, this.loco.vz), this.loco.speed * 0.75, 0);
      return;
    }
    this.jumpVelocity -= LOCOMOTION.jump.gravity * dt;
    this.airY += this.jumpVelocity * dt;
    if (this.jumpVelocity < -7 && !this.hintSet.has('glide') && this.clearance() > 6) this.fireHint('glide', `Hold ${this.keyOf('jump')} in the air to glide.`, 4200);
  }

  protected jump(): void {
    if (
      !this.pilgrim ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.pilgrim.dead ||
      this.flight.active ||
      this.mantle ||
      this.mage.rootLocked ||
      !this.mage.tryCancelAction()
    ) {
      return;
    }
    if (this.airborne && this.ride.mounted && this.coyoteTimer <= 0) return;
    if (this.airborne && this.coyoteTimer <= 0) {
      // About to land: buffer the jump instead of taking wing.
      const ground = this.groundHere();
      if (
        this.jumpVelocity <= 0 &&
        timeToLand(this.airY - ground, this.jumpVelocity) <= LOCOMOTION.jump.buffer
      ) {
        this.jumpBuffer = LOCOMOTION.jump.buffer;
        return;
      }
      // #64: a second press in the air is a real double jump (flight has its own key).
      this.airJump();
      return;
    }
    if (this.swim.active) {
      // A leap out of the water, over a gunwale or onto a pier.
      if (this.swim.under > 0.3 || this.swim.y < this.world.waterTop(this.playerPos.x, this.playerPos.z) - SWIM.hang - 0.35) return;
      const { vx, vz, heading } = this.swim;
      this.swim.leave();
      this.loco.carry(heading, Math.hypot(vx, vz));
      this.launchJump();
      this.jumpVelocity = SWIM.leap;
      this.jumpCut = true;
      return;
    }
    if (this.jumpWindup > 0) return;
    // From a standstill, crouch first; from a run (or a coyote fall), go now.
    if (this.airborne || this.loco.speed > 1 || this.dash) this.launchJump();
    else this.jumpWindup = LOCOMOTION.jump.anticipation;
  }

  /** #64: the double jump: one fresh rise per airtime, with a front flip. */
  protected airJump(): void {
    if (this.airJumpsUsed >= LOCOMOTION.jump.airJumps) return;
    this.airJumpsUsed++;
    this.airborne = true;
    this.jumpFromY = this.airY;
    this.jumpVelocity = LOCOMOTION.jump.airVelocity;
    this.jumpCut = false;
    this.jumpCutAllowed = this.held('jump');
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.airFlip = 0;
    this.landSquashVelocity -= 1.1;
    // A puff of wind under the feet instead of dust.
    _airJumpAt.set(this.playerPos.x, this.airY + 0.1, this.playerPos.z);
    this.vfx.flightBurst(_airJumpAt.clone(), 0xfff0c8, 0.55);
    this.vfx.jumpDust(_airJumpAt.clone(), 0xfff3d6, 0.5);
    this.audio.jump();
  }

  protected launchJump(): void {
    this.airJumpsUsed = 0;
    const ground = this.groundHere();
    this.airborne = true;
    this.airY = Math.max(this.playerPos.y, ground);
    this.jumpFromY = this.airY;
    this.jumpVelocity = this.ride.mounted ? RIDE.leap : LOCOMOTION.jump.velocity;
    this.jumpOffset = this.airY - ground + 0.001;
    this.jumpCut = false;
    this.jumpCutAllowed = this.held('jump');
    this.coyoteTimer = 0;
    this.landSquashVelocity -= 1.5;
    if (!this.inWater) this.vfx.jumpDust(this.playerPos.clone(), 0xf0e2c4, 0.85);
    this.audio.jump();
  }

  protected toggleFlight(): void {
    this.getOff();
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.flight.active) {
      if (this.flight.landing) {
        this.flight.cancelLanding();
        this.showPlayerStatus('FLIGHT RESUMED');
        return;
      }
      this.flight.requestLanding();
      this.ui.setFlight({
        speed: this.flightSpeed,
        altitude: this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z),
        landing: true,
        boosting: false,
      });
      this.audio.ui();
      return;
    }
    const refused = this.flightRefused();
    if (refused) {
      const left = FLIGHT_RULE.stones - this.pilgrim.litShrineCount;
      this.ui.showTutorial(
        refused === 'fight'
          ? 'The wind will not lift you in the middle of a fight.'
          : `Flight wakes with the third Halo Stone: ${left === 1 ? 'one more' : `${left} more`} to light, or wear the Scale of the White Wind from your backpack. Until then, hold ${this.keyOf('jump')} in a fall to glide.`,
        5200,
      );
      this.audio.ui();
      return;
    }
    this.enterFlight(false);
  }

  protected enterFlight(fromDoubleJump: boolean): void {
    if (!this.pilgrim || this.flight.active) return;
    this.swim.leave();
    this.cancelCharge();
    this.cancelCleave();
    this.clearTarget();
    this.moveTarget = null;
    this.dash = null;
    this.dashCooldown = 0;
    this.endGlide();
    this.airborne = false;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.jumpWindup = 0;
    this.jumpBuffer = 0;
    const ground = this.groundHere();
    this.playerPos.y = Math.max(this.playerPos.y, ground + 1.35);
    const heading = this.cameraYaw + Math.PI;
    this.flight.enter(heading, fromDoubleJump ? 6.8 : 5.4);
    this.flightAmount = Math.max(this.flightAmount, 0.16);
    this.flightBank = 0;
    this.flightPitch = 0;
    this.playerSpeed = this.flight.velocity.length();
    this.vfx.flightBurst(this.playerPos.clone(), FLIGHT_COLOR, fromDoubleJump ? 1.2 : 1);
    this.audio.dash();
    this.fovKick = Math.min(9, this.fovKick + 3.2);
  }

  /** Where this frame's flight ground probe starts (just above the body, #53). */
  private flightProbeY = 0;
  /**
   * Flight's ground: the terrain, or the rock, deck or roof beneath the
   * hero (#53), so flight hovers over a slab top and lands on it.
   */
  private readonly flightGround = (x: number, z: number): number => Math.max(this.world.groundAt(x, z, this.flightProbeY, 120), this.buoy(x, z));

  protected updateFlight(dt: number): number {
    if (!this.pilgrim || !this.flight.active) return 0;
    this.flightProbeY = this.playerPos.y + 0.6;
    const forward =
      (this.held('moveForward') ? 1 : 0) -
      (this.held('moveBack') ? 1 : 0);
    const strafe =
      (this.held('moveRight') ? 1 : 0) -
      (this.held('moveLeft') ? 1 : 0);
    const lift =
      (this.held('jump') ? 1 : 0) - (this.held('descend') || this.held('walk') ? 1 : 0);
    const boost = this.held('dash');
    const wasBoosting = this.flightBoosting;
    const frame = this.flight.update(
      dt,
      this.playerPos,
      { forward, strafe, lift, boost, yaw: this.cameraYaw },
      this.flightGround,
      FLIGHT_BOUNDS,
    );
    // Flight skips the walk mover, but its body still has to follow (debris bounces off it).
    this.world.playerMover.place(this.playerPos);
    if (this.world.resolveFlightCollision(this.playerPos, 1.2)) {
      this.flight.velocity.multiplyScalar(0.62);
      this.shake(0.12, 0.18);
    }
    this.flightSpeed = frame.speed;
    this.flightBoosting = frame.boosting;
    this.flightAmount = THREE.MathUtils.damp(this.flightAmount, frame.active ? 1 : 0, 6.5, dt);
    this.flightBank = THREE.MathUtils.damp(this.flightBank, frame.bank, 7.5, dt);
    this.flightPitch = THREE.MathUtils.damp(this.flightPitch, frame.pitch, 6.5, dt);
    if (frame.speed > 0.35) {
      const heading = Math.atan2(this.flight.velocity.x, this.flight.velocity.z);
      this.playerFacing = dampAngle(this.playerFacing, heading, 7.5, dt);
    }
    this.vfx.setFlightStreaks(
      frame.active,
      this.playerPos,
      this.flight.velocity,
      frame.speed,
      frame.boosting ? 1 : 0,
    );
    if (frame.boosting && !wasBoosting) {
      this.vfx.flightBurst(this.playerPos.clone(), 0xffe3a4, 1.25);
      this.fovKick = Math.min(10, this.fovKick + 2.2);
      this.audio.dash();
    }
    if (frame.landed) this.finishFlightLanding();
    return frame.speed;
  }

  protected finishFlightLanding(): void {
    if (!this.pilgrim) return;
    // #53: touch down on the surface flight landed on (a slab or spire top), not the terrain under it.
    this.playerPos.y = this.groundHere();
    this.flightAmount = 0;
    this.flightBank = 0;
    this.flightPitch = 0;
    this.flightSpeed = 0;
    this.flightBoosting = false;
    this.loco.reset(this.playerFacing);
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.vfx.flightLand(this.playerPos.clone(), FLIGHT_COLOR);
    this.audio.jump();
    this.ui.showTutorial(`The wind sets you down. Press ${this.keyOf('flight')} to take flight again.`, 3600);
    this.showPlayerStatus('TOUCHED DOWN');
  }

  /** #255: the dash that may have carried the hero into a post or a crate. */
  private passing: { from: THREE.Vector3; to: THREE.Vector3 } | null = null;

  /** Out of whatever a dash ended in, or was broken off in. */
  private stepOut(): void {
    const dash = this.passing;
    if (!dash) return;
    this.passing = null;
    const [x, z] = [dash.to.x - dash.from.x, dash.to.z - dash.from.z];
    const far = Math.hypot(x, z);
    if (far > 0.01) this.world.playerMover.settle(this.playerPos, x / far, z / far);
  }

  /** Dash: an eased lunge with afterimages; momentum carries into the run. */
  protected updateDash(dt: number): number {
    const dash = this.dash;
    if (!dash) return 0;
    const eased = (u: number): number => (dash.skill ? u : 1 - (1 - u) * (1 - u) * (1 - u));
    const before = eased(Math.min(1, dash.t / dash.dur));
    dash.t += dt;
    const u = Math.min(1, dash.t / dash.dur);
    const ease = eased(u);
    // The lunge advances by this frame's share through the character
    // controller: no tunnelling through walls, and it slides along them.
    const share = ease - before;
    let nextX = this.playerPos.x + (dash.to.x - dash.from.x) * share;
    let nextZ = this.playerPos.z + (dash.to.z - dash.from.z) * share;
    if (dash.way) {
      // #255: along the way its arrow showed; what was raised across it since still stops it.
      const at = ease * (WAY_POINTS - 1);
      const i = Math.min(WAY_POINTS - 2, Math.floor(at));
      nextX = THREE.MathUtils.lerp(dash.way[i * 2], dash.way[i * 2 + 2], at - i);
      nextZ = THREE.MathUtils.lerp(dash.way[i * 2 + 1], dash.way[i * 2 + 3], at - i);
    }
    const moved = this.collideMove(nextX, nextZ, dash.through);
    this.playerPos.x = moved.x;
    this.playerPos.z = moved.z;
    this.passing = dash.through ? dash : null;
    if (u >= 1) this.stepOut();
    this.resolveVertical(this.groundHere(), dt);
    const heading = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
    if (!dash.keepFacing) this.playerFacing = heading;
    if (dash.quiet) {
      // #65: a parry's shove/skid: the body moves, no trail, ghosts or carry.
      if (u >= 1) this.dash = null;
      return 0;
    }
    // #87: a smoke dash leaves smoke, a roll kicks up dust, the rest streak and ghost.
    const style = dash.style ?? 'flicker';
    this.dashEmit -= dt;
    if (this.dashEmit <= 0 && u < 0.92) {
      this.dashEmit = style === 'smoke' ? 0.016 : style === 'roll' ? 0.09 : 0.045;
      if (style === 'flicker') this.vfx.stepTrail(this.playerPos, this.dashColor);
      else {
        const p = this.playerPos;
        this.vfx.matter.smokeTrail(p.x, p.y, p.z, Math.sin(heading), Math.cos(heading), style === 'smoke' ? 1 : 0.6);
      }
    }
    if (style === 'flicker') {
      this.dashGhostTimer -= dt;
      if (this.dashGhostTimer <= 0 && u < 0.95) {
        this.dashGhostTimer = LOCOMOTION.dash.duration / LOCOMOTION.dash.ghosts;
        this.afterimages?.spawn(this.dashColor);
      }
    }
    if (u >= 1) {
      this.dash = null;
      if (style === 'flicker') this.vfx.streakBurst(this.playerPos, this.dashColor, 0.85, 6);
      // Hand the lunge's momentum back to the run instead of stopping dead.
      const moving = this.readMoveIntent().magnitude > 0;
      const carry = moving
        ? LocomotionModel.gaitSpeed({ walk: false, sprint: true, speedScale: this.speedScale() })
        : 2.4;
      this.loco.carry(heading, carry);
    }
    return 9.2 * (1 - u * 0.55);
  }
}
