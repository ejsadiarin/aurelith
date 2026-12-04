import * as THREE from 'three';
import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { SpellVfx } from '../visuals/Vfx';
import { World } from '../world/World';
import type { BreakableTarget } from '../world/Destruction';
import { EnemyManager, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  SPELLS,
  TIDAL_FORMS,
  TIDAL_MODE_DRAIN,
  TIDAL_MODE_DURATION,
  createItem,
  itemScore,
} from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { ClassId, HeroId, SaveData, ShrineId, SkillId, SpellId } from '../game/types';
import { UI, type QuestState } from '../ui/UI';
import { PerfHud } from '../ui/PerfHud';
import { createRenderer, renderPixelRatio } from './Renderer';
import { PostFx } from './PostFx';
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, CHARGE_KEYS, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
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
    const pullTarget =
      this.flight.active && this.mode === 'playing'
        ? 1.2 + Math.min(1.8, this.flightSpeed * 0.045)
        : 0;
    this.flightCameraPull = THREE.MathUtils.damp(this.flightCameraPull, pullTarget, 3.4, dt);
    this.cameraDistance = THREE.MathUtils.damp(
      this.cameraDistance,
      this.cameraDistanceTarget + this.flightCameraPull,
      this.flight.active ? 4.2 : 8,
      dt,
    );
    const damping = 1 - Math.exp(-(slow ? 2.1 : 6.2) * dt);
    const lookDamping = 1 - Math.exp(-(slow ? 2.8 : 8.5) * dt);
    const desired = this.getFollowPosition();
    this.camera.position.lerp(desired, damping);

    if (this.flight.active && this.flightSpeed > 0.6) {
      const inv = 1 / Math.max(0.001, Math.hypot(this.flight.velocity.x, this.flight.velocity.z));
      const lead = Math.min(2.1, 0.55 + this.flightSpeed * 0.04);
      this.cameraLeadTarget.set(
        this.flight.velocity.x * inv * lead,
        Math.min(0.25, this.flight.velocity.y * 0.02),
        this.flight.velocity.z * inv * lead,
      );
    } else if (this.mode === 'playing' && this.playerSpeed > 0.35) {
      const lead = Math.min(1, this.playerSpeed / 6.35) * 0.55;
      this.cameraLeadTarget.set(Math.sin(this.playerFacing) * lead, 0, Math.cos(this.playerFacing) * lead);
    } else {
      this.cameraLeadTarget.set(0, 0, 0);
    }
    this.cameraLead.lerp(this.cameraLeadTarget, 1 - Math.exp(-2.8 * dt));

    _vecB
      .copy(this.playerPos)
      .add(_vecA.set(0, 1.55, 0))
      .add(this.cameraLead);
    this.cameraLookTarget.lerp(_vecB, lookDamping);

    if (this.mode === 'playing' && this.pilgrim && !this.pilgrim.dead) {
      this.cameraLookTarget.x += Math.sin(this.elapsed * 1.6) * 0.035;
    }

    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const intensity = this.shakeAmount * (this.shakeTime / Math.max(0.001, this.shakeTimer));
      this.camera.position.x += (Math.random() - 0.5) * intensity;
      this.camera.position.y += (Math.random() - 0.5) * intensity * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * intensity;
      if (this.shakeTime <= 0) this.shakeTimer = 0;
    }
    this.camera.lookAt(this.cameraLookTarget);

    const speedFov = Math.min(2.2, Math.max(0, this.playerSpeed - 2.5) * 0.36);
    const flightFov = this.flight.active ? Math.min(9.2, this.flightSpeed * 0.24) : 0;
    const targetFov = 55 + speedFov + flightFov + this.fovKick;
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
    this.fovKick = Math.min(9, this.fovKick + strength);
    this.rollKick += (Math.random() - 0.5) * strength * 0.009;
    this.hitstop = Math.max(this.hitstop, Math.min(0.075, strength * 0.012));
  }

  protected updateVictoryCamera(dt: number): void {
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
    this.shakeAmount = amount;
    this.shakeTime = duration;
    this.shakeTimer = duration;
  }
}
