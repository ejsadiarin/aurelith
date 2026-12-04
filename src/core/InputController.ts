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
import { EncounterDirector } from './EncounterDirector';

/**
 * Keyboard/pointer/wheel intents, targeting, aim markers, ripples and click-to-move.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class InputController extends EncounterDirector {
  protected setupInput(): void {
    const canvas = this.renderer.domElement;

    const keydown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      this.ui.wakeHud();
      if (this.settingsSheetOpen()) {
        // The settings sheet owns the keyboard (rebinding captures keys).
        return;
      }
      const action = this.bindings.action(event.code);
      if (event.code === 'Escape') {
        const handled = this.ui.handleEscape();
        if (!handled && this.mode === 'playing') this.ui.openPanel('journal');
        event.preventDefault();
        return;
      }
      if (action === 'settings') {
        event.preventDefault();
        this.openSettings();
        return;
      }
      if (this.ui.hasOpenPanel()) {
        if (this.ui.isConfirmOpen()) return;
        if (action === 'gear') this.ui.togglePanel('gear');
        else if (action === 'skills') this.ui.togglePanel('skills');
        else if (action === 'mute') this.toggleMute();
        return;
      }
      if (this.mode === 'title') {
        const interactiveTarget =
          event.target instanceof HTMLElement &&
          event.target.closest('button, a, input, label, select, textarea') !== null;
        if (action === 'mute') this.toggleMute();
        else if ((event.code === 'Enter' || event.code === 'Space') && !interactiveTarget) {
          event.preventDefault();
          this.ui.activateTitlePrimary();
        }
        return;
      }

      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code) ||
        (action !== undefined && event.code.startsWith('F'))
      ) {
        event.preventDefault();
      }
      this.keys.add(event.code);
      if (event.repeat) return;

      if (this.mode === 'dead') {
        if (event.code === 'Enter' || event.code === 'Space') this.respawn();
        return;
      }
      if (this.mode === 'victory') {
        return;
      }

      if (this.tidalTimer > 0) {
        if (action === 'breath') {
          this.exitTidal('released');
          return;
        }
        const formIndex = this.bindings.tidalForm(event.code);
        if (formIndex !== undefined) {
          this.castTidalForm(formIndex);
          return;
        }
      }

      switch (action) {
        case 'starfall':
        case 'nova':
        case 'beam':
        case 'mend':
        case 'purple':
        case 'breath':
        case 'ward':
          this.castSpell(action);
          break;
        case 'zoltraak':
        case 'rasengan':
        case 'thunder':
          // Hold-to-charge, or press/press when "toggle charge" is on (#9).
          if (this.toggleCharge && this.chargeState.active && this.chargeState.spell === action) {
            this.releaseCharge();
          } else {
            this.beginCharge(action);
          }
          break;
        case 'cleave':
          this.beginCleave();
          break;
        case 'flight':
          this.toggleFlight();
          break;
        case 'jump':
          this.jump();
          break;
        case 'dash':
          if (!this.flight.active) this.performShiftDash();
          break;
        case 'interact':
          this.interact();
          break;
        case 'gear':
          this.ui.togglePanel('gear');
          break;
        case 'skills':
          this.ui.togglePanel('skills');
          break;
        case 'mute':
          this.toggleMute();
          break;
        case 'training':
          this.toggleTrainingPanel();
          break;
        default:
          break;
      }
    };

    const keyup = (event: KeyboardEvent): void => {
      this.keys.delete(event.code);
      if (this.toggleCharge || !this.chargeState.active || !this.chargeState.spell) return;
      if (this.bindings.codes(this.chargeState.spell).includes(event.code)) this.releaseCharge();
    };

    const onBlur = (): void => {
      this.keys.clear();
      this.orbitDragging = false;
      this.cancelCharge();
      this.cancelCleave();
    };

    const updatePointer = (event: PointerEvent): void => {
      const rect = canvas.getBoundingClientRect();
      this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      this.pointerInside = true;
      this.pointerDirty = true;
    };

    const pointerdown = (event: PointerEvent): void => {
      this.ui.wakeHud();
      if (this.mode === 'title' || this.mode === 'dead' || this.mode === 'victory') return;
      if (this.ui.hasOpenPanel()) return;
      if (event.button === 2) {
        this.orbitDragging = true;
        this.lastPointer.set(event.clientX, event.clientY);
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (event.button !== 0) return;
      if (this.mode !== 'playing') return;
      updatePointer(event);
      if (this.cleave.armed) {
        this.startCleaveStroke(event);
        return;
      }
      const enemy =
        this.pickEnemy() ?? this.pickEnemyNearScreen(event.clientX, event.clientY);
      if (enemy) {
        this.selectEnemy(enemy);
        this.tryBasicAttack();
        this.fireHint('mark', 'The Hollow is marked. Strike again to attack. Shift dashes.', 3600);
        return;
      }
      const ground = this.groundAtPointer();
      if (!ground) return;
      const breakable = this.world.pickDestructible(ground.x, ground.z, 1.15);
      if (breakable) {
        this.clearTarget();
        this.breakTarget = breakable;
        const range = HERO_CLASSES[this.pilgrim?.classId ?? 'mage'].basicRange;
        if (this.pilgrim && Math.hypot(this.playerPos.x - breakable.x, this.playerPos.z - breakable.z) <= range + breakable.radius) {
          this.fireHint('breakable', 'Ruin answers ruin. Click timber or stone within reach to strike it.', 3800);
          this.tryBasicAttack();
        } else if (this.flight.active) {
          this.showPlayerStatus('FLY CLOSER OR LAND');
        } else if (this.clickToMove) {
          this.moveTarget = ground.clone();
          this.moveTarget.y = this.world.heightAt(ground.x, ground.z);
          this.showPlayerStatus('Out of range');
        } else {
          this.showPlayerStatus('Out of range');
        }
        return;
      }
      this.breakTarget = null;
      if (this.flight.active) {
        this.clearTarget();
        this.showPlayerStatus('WASD STEERS · F TO LAND');
        return;
      }
      this.clearTarget();
      if (!this.clickToMove) return;
      this.moveTarget = ground.clone();
      this.moveTarget.y = this.world.heightAt(ground.x, ground.z);
      this.spawnClickRipple(this.moveTarget);
      this.fireHint('walked', 'The meadow answers. Seek the three Halo Stones.', 3600);
    };

    const pointermove = (event: PointerEvent): void => {
      updatePointer(event);
      if (this.cleave.drawing) {
        this.appendCleavePoint(event);
        return;
      }
      if (this.orbitDragging) {
        const dx = event.clientX - this.lastPointer.x;
        const dy = event.clientY - this.lastPointer.y;
        this.lastPointer.set(event.clientX, event.clientY);
        this.cameraYaw -= dx * 0.0045 * this.mouseSensitivity;
        this.cameraInputTimer = 0;
        this.cameraPitch = THREE.MathUtils.clamp(
          this.cameraPitch + dy * 0.0028 * this.mouseSensitivity * (this.invertY ? -1 : 1),
          0.19,
          0.95,
        );
      }
    };

    const pointerup = (event: PointerEvent): void => {
      if (event.button === 2) {
        this.orbitDragging = false;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        return;
      }
      if (this.cleave.drawing && event.pointerId === this.cleave.pointer) {
        if (event.type === 'pointercancel') this.cancelCleaveStroke();
        else if (event.button === 0) this.finishCleaveStroke();
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      }
    };

    const pointerleave = (): void => {
      if (!this.orbitDragging) {
        this.pointerInside = false;
        this.pointerDirty = true;
      }
    };

    const wheel = (event: WheelEvent): void => {
      if (this.ui.hasOpenPanel()) return;
      event.preventDefault();
      this.cameraDistanceTarget = THREE.MathUtils.clamp(
        this.cameraDistanceTarget + Math.sign(event.deltaY) * 0.85,
        6.2,
        17.5,
      );
      this.pointerDirty = true;
    };

    const contextmenu = (event: Event): void => event.preventDefault();

    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', onBlur);
    const onVisibility = (): void => {
      if (document.hidden) {
        this.keys.clear();
        this.cancelCharge();
        this.cancelCleave();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('pointerdown', pointerdown);
    canvas.addEventListener('pointermove', pointermove);
    canvas.addEventListener('pointerup', pointerup);
    canvas.addEventListener('pointercancel', pointerup);
    canvas.addEventListener('pointerleave', pointerleave);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('contextmenu', contextmenu);

    this.disposers.push(() => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', pointerdown);
      canvas.removeEventListener('pointermove', pointermove);
      canvas.removeEventListener('pointerup', pointerup);
      canvas.removeEventListener('pointercancel', pointerup);
      canvas.removeEventListener('pointerleave', pointerleave);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', contextmenu);
    });
  }

  protected createAimMarker(): { group: THREE.Group; ring: THREE.Mesh } {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 30), material);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 12;
    group.add(ring);

    const dotMaterial = new THREE.MeshBasicMaterial({
      color: 0xfff4d2,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), dotMaterial);
    dot.rotation.x = -Math.PI / 2;
    dot.position.y = 0.003;
    dot.renderOrder = 12;
    group.add(dot);
    group.visible = false;
    this.scene.add(group);
    return { group, ring };
  }

  protected createTargetMarker(): {
    group: THREE.Group;
    ring: THREE.Mesh;
    inner: THREE.Mesh;
  } {
    const group = new THREE.Group();
    const outerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffad7d,
      transparent: true,
      opacity: 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), outerMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 11;
    group.add(ring);

    const innerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffe2b2,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.3, 4), innerMaterial);
    inner.rotation.x = -Math.PI / 2;
    inner.renderOrder = 11;
    group.add(inner);
    group.visible = false;
    this.scene.add(group);
    return { group, ring, inner };
  }

  protected updateAim(): void {
    if (!this.pointerInside || this.ui.hasOpenPanel()) {
      this.aimMarker.visible = false;
      this.renderer.domElement.classList.remove('enemy-hover');
      return;
    }
    if (!this.pointerDirty) {
      if (this.aimPoint) {
        this.aimMarkerTarget.set(
          this.aimPoint.x,
          this.world.heightAt(this.aimPoint.x, this.aimPoint.z) + 0.06,
          this.aimPoint.z,
        );
        this.aimRing.scale.setScalar(1 + Math.sin(this.elapsed * 3) * 0.08);
      }
      return;
    }
    if (this.elapsed - this.lastAimSample < 0.028) return;
    this.lastAimSample = this.elapsed;
    this.pointerDirty = false;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hover = this.enemies.raycast(this.raycaster);
    this.hoveredEnemy = hover;
    this.renderer.domElement.classList.toggle('enemy-hover', Boolean(hover));
    if (hover) {
      this.aimMarker.visible = false;
      this.aimPoint = hover.pos.clone();
      return;
    }
    const ground = this.groundAlongRay(this.raycaster.ray);
    if (!ground) {
      this.aimMarker.visible = false;
      this.aimPoint = null;
      return;
    }
    this.aimPoint = ground;
    this.aimMarkerTarget.set(ground.x, this.world.heightAt(ground.x, ground.z) + 0.055, ground.z);
    if (!this.aimMarker.visible || !this.aimMarkerPlaced) {
      this.aimMarker.position.copy(this.aimMarkerTarget);
      this.aimMarkerPlaced = true;
    }
    this.aimMarker.visible = true;
  }

  protected updateAimMarker(dt: number): void {
    if (this.aimMarker.visible) {
      const follow = 1 - Math.exp(-24 * dt);
      this.aimMarker.position.lerp(this.aimMarkerTarget, follow);
      this.aimRing.scale.setScalar(1 + Math.sin(this.elapsed * 3.2) * 0.075);
    } else {
      this.aimMarkerPlaced = false;
    }
  }

  protected updateTargetMarker(): void {
    if (!this.selectedEnemy?.alive) {
      this.targetMarker.visible = false;
      return;
    }
    const enemy = this.selectedEnemy;
    const radius = enemy.radius + 0.45;
    this.targetMarker.visible = true;
    this.targetMarker.position.set(
      enemy.pos.x,
      this.world.heightAt(enemy.pos.x, enemy.pos.z) + 0.056,
      enemy.pos.z,
    );
    this.targetMarker.scale.setScalar(radius);
    this.targetMarker.rotation.y = this.elapsed * 0.7;
    this.targetRing.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.06);
    this.targetInner.rotation.z = -this.elapsed * 1.2;
  }

  protected updateRipples(dt: number): void {
    for (const ripple of this.clickRipples) {
      ripple.timer += dt;
      const progress = Math.min(1, ripple.timer / ripple.duration);
      ripple.mesh.scale.setScalar(0.45 + progress * 2.1);
      (ripple.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.5;
    }
    this.clickRipples = this.clickRipples.filter((ripple) => {
      if (ripple.timer >= ripple.duration) {
        this.scene.remove(ripple.mesh);
        ripple.mesh.geometry.dispose();
        (ripple.mesh.material as THREE.Material).dispose();
        return false;
      }
      return true;
    });
  }

  protected spawnClickRipple(position: THREE.Vector3): void {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffe0a1,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.43, 32), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(position.x, this.world.heightAt(position.x, position.z) + 0.06, position.z);
    mesh.renderOrder = 12;
    this.scene.add(mesh);
    this.clickRipples.push({ mesh, timer: 0, duration: 0.55 });
  }

  protected pickEnemy(): Enemy | null {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    return this.enemies.raycast(this.raycaster);
  }

  /** Slightly forgiving hit test for small or swiftly moving Hollow. */
  protected pickEnemyNearScreen(screenX: number, screenY: number, tolerance = 42): Enemy | null {
    let best: Enemy | null = null;
    let bestDistance = tolerance;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      _screen.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z);
      _screen.project(this.camera);
      if (_screen.z < -1 || _screen.z > 1) continue;
      const x = (_screen.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-_screen.y * 0.5 + 0.5) * window.innerHeight;
      const distance = Math.hypot(x - screenX, y - screenY);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = enemy;
      }
    }
    return best;
  }

  protected groundAtPointer(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const point = this.groundAlongRay(this.raycaster.ray);
    if (!point) return null;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(point.x, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x),
      point.y,
      THREE.MathUtils.clamp(point.z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax),
    );
  }

  /**
   * Heightfield ray march. The rendered terrain is a dense mesh; walking its
   * triangles on every cursor move is needless. Sampling `heightAt` across the
   * ray and refining the crossing is far cheaper and exact to the same surface.
   */

  protected groundAlongRay(ray: THREE.Ray): THREE.Vector3 | null {
    if (ray.direction.y > 0.02) return null;
    let previous = 0.4;
    let previousDiff = ray.origin.y - this.world.heightAt(ray.origin.x, ray.origin.z);
    if (previousDiff < 0) previousDiff = 0.01;
    const maxDistance = 165;
    const coarseStep = 0.75;
    for (let distance = previous + coarseStep; distance <= maxDistance; distance += coarseStep) {
      const x = ray.origin.x + ray.direction.x * distance;
      const z = ray.origin.z + ray.direction.z * distance;
      if (Math.abs(x) > 108 || Math.abs(z) > 108) break;
      const y = ray.origin.y + ray.direction.y * distance;
      const diff = y - this.world.heightAt(x, z);
      if (diff <= 0 && previousDiff > 0) {
        let low = previous;
        let high = distance;
        for (let iteration = 0; iteration < 11; iteration += 1) {
          const mid = (low + high) * 0.5;
          const mx = ray.origin.x + ray.direction.x * mid;
          const mz = ray.origin.z + ray.direction.z * mid;
          const my = ray.origin.y + ray.direction.y * mid;
          if (my - this.world.heightAt(mx, mz) > 0) low = mid;
          else high = mid;
        }
        const hitX = ray.origin.x + ray.direction.x * high;
        const hitZ = ray.origin.z + ray.direction.z * high;
        return new THREE.Vector3(hitX, this.world.heightAt(hitX, hitZ), hitZ);
      }
      previous = distance;
      previousDiff = diff;
    }
    return null;
  }

  protected selectEnemy(enemy: Enemy): void {
    this.selectedEnemy = enemy;
    this.breakTarget = null;
    this.enemies.setSelected(enemy);
    this.moveTarget = null;
  }

  protected clearTarget(): void {
    this.selectedEnemy = null;
    this.breakTarget = null;
    this.enemies.setSelected(null);
    this.targetMarker.visible = false;
  }

  /** Create the aim/target marker meshes before the first title frame. */
  protected setupAimMarkers(): void {
    const aim = this.createAimMarker();
    this.aimMarker = aim.group;
    this.aimRing = aim.ring;
    const target = this.createTargetMarker();
    this.targetMarker = target.group;
    this.targetRing = target.ring;
    this.targetInner = target.inner;
  }

}
