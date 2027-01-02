import * as THREE from 'three';
import { INTRO_DURATION, _vecA, _vecB, _vecC, _vecD, smoothstep, dampAngle } from './GameSupport';
import { cameraSway, smoothDampVec3 } from './cameraMath';
import { GameBase } from './GameBase';
import { CAMERA, boomOffset, collideBoom, farness, lockedDistance, lowBoom, lowShot, portraitDrop, wantedDistance } from './cameraRig';
import { LAYER, WALK_BLOCKERS } from '../physics/Physics';
import { CROSSHAIR, CROSSHAIR_RULE } from '../game/crosshair';
import { FEEL } from '../combat/feel';

const _boom = new THREE.Vector3();
const _anchor = new THREE.Vector3();
const _ideal = new THREE.Vector3();
const _head = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
/** What the camera's boom cannot pass through (#68): ground, rock, houses, props. */
const CAMERA_BLOCKERS = WALK_BLOCKERS | LAYER.TERRAIN;

/** #219: the fastest a lock turns the view (rad/s): half a turn in about half a second, never a snap. */
const LOCK_TURN = 5.6;

export interface CameraState {
  yaw: number;
  /** The boom's elevation, rad; `viewPitch` is where the lens actually points (down positive). */
  pitch: number;
  viewPitch: number;
  /** The distance the player chose, and the one the boom is at. */
  chosen: number;
  distance: number;
  /** Metres of boom a wall or the ground is taking. */
  blocked: number;
  fov: number;
  near: number;
  position: number[];
  head: number[];
  headNdc: number[];
  /** Share of the screen's height the head takes, chin to crown. */
  headFill: number;
  headDistance: number;
  clearance: number;
  /** Nothing solid between the pivot and the camera. */
  lineClear: boolean;
  /** Where along the line something was hit, and the line's length. */
  lineHit: number[] | null;
  pivot: number[];
}

/** #246: the locked view: its quickest turn (rad/s), and how long a drag of the player's own is left alone (s). */
const VIEW_LOCK = { turn: 1.85, rest: 0.9 } as const;
/** #249: a dash of at least `from` metres swings the locked view round behind it: how briskly, and at most how fast (rad/s). */
const DASH_SWING = { from: 2, rate: 7, most: 6.5 } as const;

/**
 * Third-person follow camera, title/intro/victory framing, FOV/roll kicks and trauma shake.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class CameraDirector extends GameBase {
  protected applyCameraOverride(): void {
    if (!this.cameraOverride) return;
    this.camera.position.copy(this.cameraOverride.pos);
    this.camera.lookAt(this.cameraOverride.look);
    this.camera.updateMatrixWorld();
  }

  protected updateTitleCamera(dt: number, immediate: boolean): void {
    this.cameraFollowLive = false;
    const center = this.world.locations.start;
    const sway = Math.sin(this.elapsed * 0.13) * 1.35;
    const desiredX = center.x + 2.4 + sway;
    const desiredY = center.y + 4.2 + Math.sin(this.elapsed * 0.1) * 0.16;
    const desiredZ = center.z + 9.5;
    _vecA.set(desiredX, desiredY, desiredZ);
    _vecB.set(center.x - 0.8, center.y + 3.0, center.z - 1.0);
    if (immediate) {
      this.camera.position.copy(_vecA);
      this.cameraLookTarget.copy(_vecB);
    } else {
      const damping = 1 - Math.exp(-1.8 * dt);
      this.camera.position.lerp(_vecA, damping);
      this.cameraLookTarget.lerp(_vecB, damping);
    }
    this.camera.lookAt(this.cameraLookTarget);
  }

  protected updateIntroCamera(dt: number): void {
    this.cameraFollowLive = false;
    const progress = smoothstep(this.introTime / INTRO_DURATION);
    const follow = _vecD.copy(this.getFollowPosition());
    const look = _vecC.copy(this.playerPos).add(_vecB.set(0, 1.55, 0));
    _vecA.copy(this.introFromPos).lerp(follow, progress);
    _vecA.y += Math.sin(progress * Math.PI) * 1.6;
    _vecA.x += Math.sin(progress * Math.PI) * 1.1;
    const damping = 1 - Math.exp(-3.6 * dt);
    this.camera.position.lerp(_vecA, damping);
    this.cameraLookTarget.lerpVectors(this.introFromLook, look, progress);
    this.camera.lookAt(this.cameraLookTarget);
  }

  /** #68: the boom's pivot over the feet: the body far out, the face close up. */
  /** How far under the hero the camera stays, in metres (`PlayerController`). */
  protected leapDrop(): number {
    return 0;
  }

  /** #236: whether there are walls round the hero (`EncounterDirector`). */
  protected indoors(): boolean {
    return false;
  }
  private roomShare = 0;
  /** How far the camera stands off within them, m. */
  protected roomBoom(): number {
    return CAMERA.room;
  }
  private boomIn: number = CAMERA.room;

  /** 0–1: how near a giant is (`EncounterDirector`). */
  protected giantNear(): number {
    return 0;
  }

  /** #238: how far the camera is down beside the legs (0–1). A fight, a lock, a giant or flying keeps the wide view. */
  private lowness = 0;

  /** #239: 0 on foot … 1 in the saddle: the view sits higher, near the pair, and falls back at a gallop. */
  protected rideShare = 0;
  protected ridePace = 0;

  private pivotOffset(distance: number, out: THREE.Vector3): THREE.Vector3 {
    const aims = this.crosshairShare;
    const far = Math.max(farness(distance), aims);
    return out.set(this.cameraHead.x * (1 - far), THREE.MathUtils.lerp(this.cameraHead.y, CAMERA.bodyHeight, far) - portraitDrop(distance, this.cameraPitch) * (1 - aims) - CAMERA.low.drop * this.lowness + 0.75 * this.rideShare, this.cameraHead.z * (1 - far));
  }

  /** The lowest the camera may be at (x, z), coming from height `fromY`. */
  private cameraFloor(x: number, z: number, fromY: number): number {
    // Nor under water (#153).
    return Math.max(this.world.groundAt(x, z, fromY, 60) + THREE.MathUtils.lerp(CAMERA.floor, CAMERA.low.floor, this.lowness), this.world.waterTop(x, z) + 0.45);
  }

  /**
   * Where the camera would stand with nothing in the way. Looking up runs into
   * the ground: it slides along it and keeps looking the same way.
   */
  protected getFollowPosition(): THREE.Vector3 {
    this.pivotOffset(this.cameraDistance, _anchor).add(this.playerPos);
    _vecA.copy(boomOffset(this.cameraYaw, this.cameraPitch, lowBoom(this.cameraDistance, this.lowness), _boom)).add(_anchor);
    _vecA.y = Math.max(_vecA.y, this.cameraFloor(_vecA.x, _vecA.z, _anchor.y));
    return _vecA;
  }

  /** #68: an attack or cast is on, so a close-up eases back. Aim, lock and chase are added by `Game`. */
  protected cameraBusy(): boolean {
    return this.chargeState.active || this.cleave.armed || this.cleave.drawing || this.mage.action.id !== null;
  }

  /** How fast the locked view is turning (rad/s). */
  private viewTurn = 0;
  /** #249: a dash in a locked view: the yaw to come round to, and the dash it was. */
  private viewSwing: number | null = null;
  private seenDash: object | null = null;

  /** #229: how far the lock's own distance has taken over (0–1), and the metres between the two, eased so that a dash doesn't pump the view. */
  private lockShare = 0;
  private lockSpan = 0;

  /** #178: a dash went past the marked enemy, who now stands towards the camera: ease back until both are in view. */
  private passedPull(mark: THREE.Vector3, distance: number): number {
    const dx = mark.x - this.playerPos.x;
    const dz = mark.z - this.playerPos.z;
    const behind = dx * Math.sin(this.cameraYaw) + dz * Math.cos(this.cameraYaw);
    if (behind <= 0 || Math.hypot(dx, dz) > 16) return 0;
    return THREE.MathUtils.clamp(behind + 7 - distance, 0, 7);
  }

  /** #178: one press turns the camera to the mark, then lets go. */
  private lookAtMark(mark: THREE.Vector3 | null, dt: number): void {
    if (this.lookLeft <= 0) return;
    this.lookLeft -= dt;
    if (!mark) return;
    const want = Math.atan2(-(mark.x - this.playerPos.x), -(mark.z - this.playerPos.z));
    this.cameraYaw = dampAngle(this.cameraYaw, want, 12, dt);
    if (Math.abs(Math.atan2(Math.sin(want - this.cameraYaw), Math.cos(want - this.cameraYaw))) < 0.02) this.lookLeft = 0;
  }

  /** #249: a dash in a locked view, whichever way, brings the view round behind it. */
  private swingView(dt: number, on: boolean): void {
    const { dash } = this;
    if (dash !== this.seenDash) {
      this.seenDash = dash;
      // A small step into a blow is no dash.
      if (on && dash && !(dash.quiet && !dash.skill)) {
        const dx = dash.to.x - dash.from.x;
        const dz = dash.to.z - dash.from.z;
        if (Math.hypot(dx, dz) >= DASH_SWING.from) {
          this.viewSwing = Math.atan2(-dx, -dz);
          const keys = this.waysHeld();
          if (keys && !this.steer) this.steer = { yaw: this.cameraYaw, keys };
        }
      }
    }
    if (this.viewSwing === null) return;
    const off = Math.atan2(Math.sin(this.viewSwing - this.cameraYaw), Math.cos(this.viewSwing - this.cameraYaw));
    if (!on || this.orbitDragging || Math.abs(off) < 0.02) {
      this.viewSwing = null;
      return;
    }
    const most = DASH_SWING.most * dt;
    this.cameraYaw += THREE.MathUtils.clamp(off * (1 - Math.exp(-DASH_SWING.rate * dt)), -most, most);
  }

  /** #305: how far the way to the shoulder is, in time. */
  private shoulderTime = 0;

  /** #305: the boom's pivot, moved to the right of the hero and up; no further than a wall allows. */
  private overShoulder(share: number): THREE.Vector3 {
    const { side, height } = CROSSHAIR;
    _shoulder.set(Math.cos(this.cameraYaw) * side * share, height * share, -Math.sin(this.cameraYaw) * side * share).add(this.cameraBase);
    const free = this.world.physics.sphereCast(this.cameraBase, _shoulder, CAMERA.radius, CAMERA_BLOCKERS);
    return free < 1 ? _shoulder.lerpVectors(this.cameraBase, _shoulder, free) : _shoulder;
  }

  protected updateFollowCamera(dt: number, slow: boolean): void {
    const playing = this.mode === 'playing';
    const pullTarget =
      this.flight.active && playing
        ? 1.2 + Math.min(1.8, this.flightSpeed * 0.045)
        : 0;
    this.cameraEngaged = playing && this.cameraBusy() ? CAMERA.engagedLinger : Math.max(0, this.cameraEngaged - dt);
    const chosen = wantedDistance(this.cameraDistanceTarget, this.cameraEngaged > 0);
    this.shoulderTime = THREE.MathUtils.clamp(this.shoulderTime + (playing && this.crosshairFramed ? dt : -dt) / CROSSHAIR_RULE.ease, 0, 1);
    const aims = (this.crosshairShare = smoothstep(this.shoulderTime));
    const far = Math.max(farness(this.cameraDistance), aims);
    // The face's middle, not the head joint; smoothed so a stride doesn't bob it.
    if (this.mage.headPosition(_head)) {
      _head.sub(this.mage.root.position);
      _head.y += CAMERA.faceAboveHead;
    } else {
      _head.set(0, CAMERA.headHeight, 0);
    }
    this.cameraHead.lerp(_head, 1 - Math.exp(-14 * dt));
    this.flightCameraPull = THREE.MathUtils.damp(this.flightCameraPull, pullTarget, 3.4, dt);
    const mark = playing ? this.lockFocus : null;
    // #219: a lock turns the camera with the target (a setting).
    // #305: with the crosshair on, no mark turns the view.
    const lockFocus = this.cameraFollowsMark && !this.crosshairFramed ? mark : null;
    const separation = lockFocus ? Math.hypot(lockFocus.x - this.playerPos.x, lockFocus.z - this.playerPos.z) : 0;
    this.lockPull = THREE.MathUtils.damp(this.lockPull, !lockFocus && mark ? this.passedPull(mark, chosen) : 0, 3, dt);
    // #229: the game chooses the distance while a lock turns the view; the player's own comes back after it.
    this.lockSpan = lockFocus && this.lockShare > 0.02 ? THREE.MathUtils.damp(this.lockSpan, separation, 3, dt) : lockFocus ? separation : this.lockSpan;
    this.lockShare = THREE.MathUtils.damp(this.lockShare, lockFocus ? 1 : 0, 5, dt);
    const wanted = THREE.MathUtils.lerp(chosen, lockedDistance(this.lockSpan), this.lockShare);
    this.lookAtMark(this.crosshairFramed ? null : mark, dt);
    this.giantPull = THREE.MathUtils.damp(this.giantPull, playing ? this.giantNear() : 0, 1.8, dt);
    if (lockFocus && separation > 0.5) {
      // Keep the target ahead of the hero: turn only when it leaves a ±16° dead-zone.
      const desired = Math.atan2(-(lockFocus.x - this.playerPos.x), -(lockFocus.z - this.playerPos.z));
      const off = Math.atan2(Math.sin(desired - this.cameraYaw), Math.cos(desired - this.cameraYaw));
      const dead = 0.28;
      // Dragging the view wins for a moment; a dash through somebody is watched to its end before the view comes about.
      if (Math.abs(off) > dead && this.cameraInputTimer > 0.5 && !this.orbitDragging && !this.dash) {
        const goal = desired - Math.sign(off) * dead;
        const turn = dampAngle(this.cameraYaw, goal, 5, dt) - this.cameraYaw;
        const most = LOCK_TURN * dt;
        this.cameraYaw += THREE.MathUtils.clamp(turn, -most, most);
      }
    }
    const viewLocked = this.viewLocked && !this.crosshairFramed;
    this.swingView(dt, playing && viewLocked && !lockFocus && !this.flight.active);
    // #246: the locked view comes round behind the way the hero goes. Running at the camera does not swing it about.
    if (this.viewSwing === null && viewLocked && playing && !lockFocus && !this.orbitDragging && this.cameraInputTimer > VIEW_LOCK.rest && !this.dash) {
      const pace = this.flight.active ? this.flightSpeed : this.loco.speed;
      if (pace > 0.8) {
        const way = this.flight.active ? this.playerFacing : this.loco.heading;
        const off = Math.atan2(Math.sin(way + Math.PI - this.cameraYaw), Math.cos(way + Math.PI - this.cameraYaw));
        this.viewTurn = THREE.MathUtils.damp(this.viewTurn, Math.sin(off) * VIEW_LOCK.turn * Math.min(1, pace / 4), 7, dt);
      } else this.viewTurn = THREE.MathUtils.damp(this.viewTurn, 0, 7, dt);
      this.cameraYaw += this.viewTurn * dt;
    } else this.viewTurn = 0;
    // Eased in log space, so the last metre to the face is as smooth as the first ten.
    // In the saddle it stands nearer, by 2.4 m at most: from the usual distance out the wheel moves it as on foot.
    const ownGoal = wanted + (this.flightCameraPull + this.lockPull * (1 - this.giantPull) + 4.4 * this.giantPull + this.rideShare * (THREE.MathUtils.clamp((6.4 - wanted) * 0.7, -2.4, 0) + 1.3 * this.ridePace)) * farness(wanted);
    const goal = THREE.MathUtils.lerp(ownGoal, CROSSHAIR.distance, aims);
    this.cameraDistance = Math.exp(THREE.MathUtils.damp(Math.log(this.cameraDistance), Math.log(goal), this.flight.active ? 4.2 : 8, dt));

    // Auto re-centre behind a click-to-move run after 2 s without camera input.
    this.cameraInputTimer += dt;
    if (
      this.cameraRecenter &&
      !this.cameraChosen &&
      playing &&
      !this.flight.active &&
      this.moveTarget &&
      this.loco.speed > 1.5 &&
      this.cameraInputTimer > 2
    ) {
      this.cameraYaw = dampAngle(this.cameraYaw, this.loco.heading + Math.PI, 1.1, dt);
    }

    // Critically damped follow (#11): the boom's pivot springs after the hero
    // (tighter close up, where a little lag is a lot of screen); yaw, pitch and
    // distance act at once. Shake and kick are layered on top, never fed back.
    const stiffness = 0.15 + 0.85 * far;
    const wide = this.flight.active || this.gliding || this.cameraEngaged > 0 ? 0 : (1 - this.lockShare) * (1 - this.giantPull) * (1 - aims);
    this.lowness = THREE.MathUtils.damp(this.lowness, playing ? lowShot(this.cameraPitch, this.cameraDistance) * wide : 0, 11, dt);
    this.roomShare = THREE.MathUtils.damp(this.roomShare, playing && this.indoors() ? 1 : 0, 3.5, dt);
    if (this.roomShare < 0.05) this.boomIn = this.roomBoom();
    else if (this.indoors()) this.boomIn = THREE.MathUtils.damp(this.boomIn, this.roomBoom(), 3.5, dt);
    const free = lowBoom(this.cameraDistance, this.lowness);
    const boom = THREE.MathUtils.lerp(free, Math.min(free, this.boomIn), this.roomShare);
    this.pivotOffset(this.cameraDistance, _anchor).add(this.playerPos);
    // #110: a leap out of sight is watched from below, with the ground it comes down on in view.
    _anchor.y += 2.1 * this.giantPull * (1 - aims) - this.leapDrop();
    if (!this.cameraFollowLive) {
      this.cameraBase.copy(this.camera.position).sub(boomOffset(this.cameraYaw, this.cameraPitch, boom, _boom));
      this.cameraBaseVelocity.set(0, 0, 0);
      this.cameraLookVelocity.set(0, 0, 0);
      this.cameraBlocked = 0;
      this.cameraFollowLive = true;
    }
    smoothDampVec3(this.cameraBase, _anchor, this.cameraBaseVelocity, (slow ? 0.42 : 0.14) * this.cameraSmoothing * stiffness * (1 - 0.6 * aims), dt);

    if (this.flight.active && this.flightSpeed > 0.6) {
      const inv = 1 / Math.max(0.001, Math.hypot(this.flight.velocity.x, this.flight.velocity.z));
      const lead = Math.min(2.1, 0.55 + this.flightSpeed * 0.04);
      this.cameraLeadTarget.set(
        this.flight.velocity.x * inv * lead,
        Math.min(0.25, this.flight.velocity.y * 0.02),
        this.flight.velocity.z * inv * lead,
      );
    } else if (playing && this.loco.speed > 0.35) {
      // Look ahead along the actual velocity, not the raw facing.
      const lead = Math.min(0.95, this.loco.speed * 0.11);
      const inv = 1 / Math.max(0.001, this.loco.speed);
      this.cameraLeadTarget.set(this.loco.vx * inv * lead, 0, this.loco.vz * inv * lead);
    } else {
      this.cameraLeadTarget.set(0, 0, 0);
    }
    this.cameraLead.lerp(this.cameraLeadTarget, 1 - Math.exp(-2.8 * dt));

    _vecB.copy(_anchor).addScaledVector(this.cameraLead, far);
    if (!lockFocus && this.lockPull > 0.01) {
      // #178: eased back for somebody behind the hero: look down a little nearer the camera, the heading stays.
      _vecB.x += Math.sin(this.cameraYaw) * this.lockPull * 0.5 * far;
      _vecB.z += Math.cos(this.cameraYaw) * this.lockPull * 0.5 * far;
    }
    if (lockFocus) {
      // Look between the two, nearer the hero.
      _vecA.set(lockFocus.x, lockFocus.y + 1.2 + 2.2 * this.giantPull, lockFocus.z);
      _vecB.lerp(_vecA, 0.42 * far);
    }
    smoothDampVec3(this.cameraLookTarget, _vecB, this.cameraLookVelocity, (slow ? 0.32 : 0.1) * this.cameraSmoothing * stiffness, dt);

    // The boom: low angles slide along the ground, anything in the way draws it in.
    const pivot = aims > 0 ? this.overShoulder(aims) : this.cameraBase;
    _ideal.copy(pivot).add(boomOffset(this.cameraYaw, this.cameraPitch, boom, _boom));
    this.camera.position.copy(_ideal);
    this.camera.position.y = Math.max(_ideal.y, this.cameraFloor(_ideal.x, _ideal.z, pivot.y));
    const length = _vecA.copy(this.camera.position).sub(pivot).length();
    const hit = this.world.physics.sphereCast(pivot, this.camera.position, CAMERA.radius, CAMERA_BLOCKERS);
    this.cameraBlocked = collideBoom(this.cameraBlocked, length, hit, dt);
    if (this.cameraBlocked > 0) this.camera.position.copy(pivot).addScaledVector(_vecA, Math.max(0, length - this.cameraBlocked) / length);
    // Backed against rock there is no room behind the head: stand over it instead.
    if (length * hit < CAMERA.minBoom) {
      _vecA.copy(pivot).y += CAMERA.overHead;
      this.camera.position.copy(pivot).y += CAMERA.overHead * this.world.physics.sphereCast(pivot, _vecA, CAMERA.radius, CAMERA_BLOCKERS);
    }
    // Moving the look point with the camera keeps the chosen angle.
    _vecD.copy(this.camera.position).sub(_ideal);

    // Trauma² shake with smooth multi-frequency noise (no per-frame jitter).
    this.trauma = Math.max(0, this.trauma - 1.6 * dt);
    // Settings → Screen shake (#9) scales every shake and kick.
    const trauma = this.trauma * this.trauma * this.shakeScale * FEEL.shake;
    // A third of a metre is nothing at 10 m and the whole frame at the face.
    const reach = 0.12 + 0.88 * far;
    if (trauma > 0.0001) {
      const t = this.elapsed;
      const sx = (Math.sin(t * 37.1) + Math.sin(t * 61.7 + 1.3)) * 0.5;
      const sy = (Math.sin(t * 43.7 + 0.7) + Math.sin(t * 71.3 + 2.1)) * 0.5;
      const sz = (Math.sin(t * 53.3 + 1.9) + Math.sin(t * 67.9 + 0.4)) * 0.5;
      this.camera.position.x += sx * trauma * 0.32 * reach;
      this.camera.position.y += sy * trauma * 0.22 * reach;
      this.camera.position.z += sz * trauma * 0.32 * reach;
    }
    // Directional kick spring (critically damped).
    const kickAccelX = -this.kickOffset.x * 52 - this.kickVelocity.x * 11;
    const kickAccelY = -this.kickOffset.y * 52 - this.kickVelocity.y * 11;
    const kickAccelZ = -this.kickOffset.z * 52 - this.kickVelocity.z * 11;
    this.kickVelocity.x += kickAccelX * dt;
    this.kickVelocity.y += kickAccelY * dt;
    this.kickVelocity.z += kickAccelZ * dt;
    this.kickOffset.addScaledVector(this.kickVelocity, dt);
    this.camera.position.addScaledVector(this.kickOffset, this.shakeScale * FEEL.shake * reach);
    const under = this.cameraFloor(this.camera.position.x, this.camera.position.z, pivot.y) - CAMERA.floor * 0.6;
    if (this.camera.position.y < under && this.cameraBlocked <= 0) this.camera.position.y = under;
    // Idle sway is a pure function of time applied at lookAt (framerate-independent).
    _vecC.copy(this.cameraLookTarget);
    // #305: aimed by hand the lens looks exactly along the boom, with nothing trailing behind.
    if (aims > 0) _vecC.lerp(pivot, aims);
    _vecC.add(_vecD);
    if (playing && this.pilgrim && !this.pilgrim.dead) _vecC.x += cameraSway(this.elapsed) * far * (1 - aims);
    this.camera.lookAt(_vecC);
    if (trauma > 0.0001) {
      const t = this.elapsed;
      this.camera.rotateX(Math.sin(t * 31.7 + 0.9) * trauma * 0.01);
      this.camera.rotateY(Math.sin(t * 41.3 + 2.2) * trauma * 0.012);
      this.camera.rotateZ(Math.sin(t * 47.9 + 1.4) * trauma * 0.016);
    }

    const speedFov = Math.min(2.2, Math.max(0, this.playerSpeed - 2.5) * 0.36);
    const flightFov = this.flight.active ? Math.min(9.2, this.flightSpeed * 0.24) : this.gliding ? 3 : 0;
    const lens = THREE.MathUtils.lerp(this.baseFov, CROSSHAIR.fov, aims);
    const targetFov = THREE.MathUtils.lerp(CAMERA.closeFov, lens + speedFov + flightFov + this.fovKick, far);
    this.fovKick = THREE.MathUtils.damp(this.fovKick, 0, 4.6, dt);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.2, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.002) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.rollKick = THREE.MathUtils.damp(this.rollKick, 0, 5.8, dt);
    this.flightCameraRoll = THREE.MathUtils.damp(
      this.flightCameraRoll,
      this.flight.active ? -this.flightBank * 0.16 : 0,
      3.8,
      dt,
    );
    const roll = this.rollKick + this.flightCameraRoll;
    if (Math.abs(roll) > 0.0004) this.camera.rotateZ(roll);
  }

  protected combatKick(strength: number): void {
    this.fovPunch(strength);
    this.addTrauma(strength * 0.055);
    this.rollKick += Math.sin(this.elapsed * 17 + strength) * strength * 0.0012;
  }

  /** Accumulate camera trauma (0..1); shake is trauma² (#6). */
  override addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** Directional camera punch away from the hit direction. */
  cameraKick(dir: THREE.Vector3, amount: number): void {
    if (amount <= 0) return;
    this.kickVelocity.x += -dir.x * amount * 0.085;
    this.kickVelocity.y += amount * 0.02;
    this.kickVelocity.z += -dir.z * amount * 0.085;
  }

  fovPunch(amount: number): void {
    this.fovKick = Math.min(10, this.fovKick + amount);
  }

  /** Debug API (#68): the rig as it stands, and whether anything is between it and the hero. */
  debugCameraState(): CameraState {
    const eye = this.camera.position;
    const pivot = this.cameraBase;
    const head = _head;
    if (this.mage.headPosition(head)) head.y += CAMERA.faceAboveHead;
    else head.copy(this.playerPos).y += CAMERA.headHeight;
    const length = eye.distanceTo(pivot);
    const line = this.world.physics.raycast(pivot, _boom.copy(eye).sub(pivot).normalize(), length, CAMERA_BLOCKERS);
    this.camera.updateMatrixWorld();
    const look = this.camera.getWorldDirection(_ideal);
    const project = (dy: number): THREE.Vector3 => _anchor.copy(head).setY(head.y + dy).project(this.camera);
    // Chin to crown is about 0.28 m on either hero.
    const crown = project(0.15).y;
    return {
      yaw: this.cameraYaw,
      pitch: this.cameraPitch,
      viewPitch: Math.asin(THREE.MathUtils.clamp(-look.y, -1, 1)),
      chosen: this.cameraDistanceTarget,
      distance: this.cameraDistance,
      blocked: this.cameraBlocked,
      fov: this.camera.fov,
      near: this.camera.near,
      position: [eye.x, eye.y, eye.z],
      head: [head.x, head.y, head.z],
      headNdc: [project(0).x, project(0).y],
      headFill: (crown - project(-0.13).y) / 2,
      headDistance: eye.distanceTo(head),
      clearance: eye.y - this.world.groundAt(eye.x, eye.z, eye.y - 0.38, 60),
      lineClear: line === null,
      lineHit: line ? [line.distance, length] : null,
      pivot: [pivot.x, pivot.y, pivot.z],
    };
  }

  protected updateVictoryCamera(dt: number): void {
    this.cameraFollowLive = false;
    const orbit = this.elapsed * 0.045;
    const desired = _vecA.set(
      this.playerPos.x + Math.sin(orbit) * 10.5,
      this.playerPos.y + 4.8,
      this.playerPos.z + Math.cos(orbit) * 10.5,
    );
    const damping = 1 - Math.exp(-1.2 * dt);
    this.camera.position.lerp(desired, damping);
    _vecB.copy(this.playerPos).add(_vecA.set(0, 2.0, 0));
    this.cameraLookTarget.lerp(_vecB, damping);
    this.camera.lookAt(this.cameraLookTarget);
  }

  protected shake(amount: number, duration: number): void {
    void duration;
    this.addTrauma(amount * 1.15);
    this.fovPunch(amount * 1.5);
  }
}
