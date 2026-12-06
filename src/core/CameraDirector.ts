import * as THREE from 'three';
import { INTRO_DURATION, _vecA, _vecB, _vecC, _vecD, smoothstep, dampAngle } from './GameSupport';
import { cameraSway, smoothDampVec3 } from './cameraMath';
import { GameBase } from './GameBase';

/**
 * Third-person follow camera, title/intro/victory framing, FOV/roll kicks and trauma shake.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class CameraDirector extends GameBase {
  protected applyCameraOverride(): void {
    if (!this.cameraOverride) return;
    this.camera.position.copy(this.cameraOverride.pos);
    this.camera.lookAt(this.cameraOverride.look);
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

  protected getFollowPosition(): THREE.Vector3 {
    const horizontal = Math.cos(this.cameraPitch) * this.cameraDistance;
    const vertical = Math.sin(this.cameraPitch) * this.cameraDistance;
    _vecA.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * horizontal,
      this.playerPos.y + vertical + 1.1,
      this.playerPos.z + Math.cos(this.cameraYaw) * horizontal,
    );
    const floor = this.world.heightAt(_vecA.x, _vecA.z) + 0.8;
    if (_vecA.y < floor) _vecA.y = floor;
    return _vecA;
  }

  protected updateFollowCamera(dt: number, slow: boolean): void {
    const playing = this.mode === 'playing';
    const pullTarget =
      this.flight.active && playing
        ? 1.2 + Math.min(1.8, this.flightSpeed * 0.045)
        : 0;
    this.flightCameraPull = THREE.MathUtils.damp(this.flightCameraPull, pullTarget, 3.4, dt);
    // Sprinting eases the camera back so the extra speed reads.
    this.sprintPull = THREE.MathUtils.damp(
      this.sprintPull,
      playing && !this.flight.active && this.loco.gait === 'sprint' ? 1.15 : 0,
      2.6,
      dt,
    );
    // #15 lock-on: pull back with the separation so both stay in frame.
    const lockFocus = playing ? this.lockFocus : null;
    const separation = lockFocus ? Math.hypot(lockFocus.x - this.playerPos.x, lockFocus.z - this.playerPos.z) : 0;
    this.lockPull = THREE.MathUtils.damp(this.lockPull, lockFocus ? Math.min(5, separation * 0.2) : 0, 3, dt);
    if (lockFocus && separation > 0.5) {
      // Keep the target ahead of the hero: turn only when it leaves a ±16° dead-zone.
      const desired = Math.atan2(-(lockFocus.x - this.playerPos.x), -(lockFocus.z - this.playerPos.z));
      const off = Math.atan2(Math.sin(desired - this.cameraYaw), Math.cos(desired - this.cameraYaw));
      const dead = 0.28;
      if (Math.abs(off) > dead) {
        const goal = desired - Math.sign(off) * dead;
        this.cameraYaw = dampAngle(this.cameraYaw, goal, 4.5, dt);
      }
    }
    this.cameraDistance = THREE.MathUtils.damp(
      this.cameraDistance,
      this.cameraDistanceTarget + this.flightCameraPull + this.sprintPull + this.lockPull,
      this.flight.active ? 4.2 : 8,
      dt,
    );

    // Auto re-centre behind a click-to-move run after 2 s without camera input.
    this.cameraInputTimer += dt;
    if (
      this.cameraRecenter &&
      playing &&
      !this.flight.active &&
      this.moveTarget &&
      this.loco.speed > 1.5 &&
      this.cameraInputTimer > 2
    ) {
      this.cameraYaw = dampAngle(this.cameraYaw, this.loco.heading + Math.PI, 1.1, dt);
    }

    // Critically damped follow (#11): the base position springs toward the
    // rig; shake and kick are layered on top and never fed back into it.
    if (!this.cameraFollowLive) {
      this.cameraBase.copy(this.camera.position);
      this.cameraBaseVelocity.set(0, 0, 0);
      this.cameraLookVelocity.set(0, 0, 0);
      this.cameraFollowLive = true;
    }
    const desired = this.getFollowPosition();
    smoothDampVec3(this.cameraBase, desired, this.cameraBaseVelocity, (slow ? 0.42 : 0.14) * this.cameraSmoothing, dt);
    this.camera.position.copy(this.cameraBase);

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

    _vecB
      .copy(this.playerPos)
      .add(_vecA.set(0, 1.55, 0))
      .add(this.cameraLead);
    if (lockFocus) {
      // Look between the two, nearer the hero.
      _vecA.set(lockFocus.x, lockFocus.y + 1.2, lockFocus.z);
      _vecB.lerp(_vecA, 0.42);
    }
    smoothDampVec3(this.cameraLookTarget, _vecB, this.cameraLookVelocity, (slow ? 0.32 : 0.1) * this.cameraSmoothing, dt);

    // Trauma² shake with smooth multi-frequency noise (no per-frame jitter).
    this.trauma = Math.max(0, this.trauma - 1.6 * dt);
    // Settings → Screen shake (#9) scales every shake and kick.
    const trauma = this.trauma * this.trauma * this.shakeScale;
    if (trauma > 0.0001) {
      const t = this.elapsed;
      const sx = (Math.sin(t * 37.1) + Math.sin(t * 61.7 + 1.3)) * 0.5;
      const sy = (Math.sin(t * 43.7 + 0.7) + Math.sin(t * 71.3 + 2.1)) * 0.5;
      const sz = (Math.sin(t * 53.3 + 1.9) + Math.sin(t * 67.9 + 0.4)) * 0.5;
      this.camera.position.x += sx * trauma * 0.32;
      this.camera.position.y += sy * trauma * 0.22;
      this.camera.position.z += sz * trauma * 0.32;
    }
    // Directional kick spring (critically damped).
    const kickAccelX = -this.kickOffset.x * 52 - this.kickVelocity.x * 11;
    const kickAccelY = -this.kickOffset.y * 52 - this.kickVelocity.y * 11;
    const kickAccelZ = -this.kickOffset.z * 52 - this.kickVelocity.z * 11;
    this.kickVelocity.x += kickAccelX * dt;
    this.kickVelocity.y += kickAccelY * dt;
    this.kickVelocity.z += kickAccelZ * dt;
    this.kickOffset.addScaledVector(this.kickVelocity, dt);
    this.camera.position.addScaledVector(this.kickOffset, this.shakeScale);
    // Idle sway is a pure function of time applied at lookAt (framerate-independent).
    _vecC.copy(this.cameraLookTarget);
    if (playing && this.pilgrim && !this.pilgrim.dead) _vecC.x += cameraSway(this.elapsed);
    this.camera.lookAt(_vecC);
    if (trauma > 0.0001) {
      const t = this.elapsed;
      this.camera.rotateX(Math.sin(t * 31.7 + 0.9) * trauma * 0.01);
      this.camera.rotateY(Math.sin(t * 41.3 + 2.2) * trauma * 0.012);
      this.camera.rotateZ(Math.sin(t * 47.9 + 1.4) * trauma * 0.016);
    }

    const speedFov = Math.min(2.2, Math.max(0, this.playerSpeed - 2.5) * 0.36);
    const flightFov = this.flight.active ? Math.min(9.2, this.flightSpeed * 0.24) : 0;
    const targetFov = this.baseFov + speedFov + flightFov + this.fovKick;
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
  addTrauma(amount: number): void {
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
