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
import { InputController } from './InputController';
import { FeedbackDirector } from '../combat/FeedbackDirector';

export type {
  GameOptions,
  QualityPreset,
  GameStateSnapshot,
  PerfSnapshot,
  GameMode,
} from './GameSupport';

/**
 * Composition root: update order, run lifecycle, panels and the debug API.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class Game extends InputController {
  protected update(dt: number): void {
    // Per-entity hitstop lives in EnemyManager/PlayerController so the camera
    // and VFX keep running at real time (#6).
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - dt);
    this.feedback?.update(dt);
    const panelOpen = this.ui.hasOpenPanel();

    if (this.mode === 'title') {
      this.updateTitleCamera(dt, false);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.update(dt, this.elapsed);
      this.updateRipples(dt);
      return;
    }

    if (this.mode === 'intro') {
      this.introTime += dt;
      this.updateIntroCamera(dt);
      this.mage.root.position.copy(this.playerPos);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.update(dt, this.elapsed);
      this.updateRipples(dt);
      if (this.introTime >= INTRO_DURATION) {
        this.mode = 'playing';
        this.cameraYaw = 0;
        this.fireHint('move', 'Click the meadow to walk · Space jumps · F takes flight · Shift dashes', 6000);
      }
      this.renderHUD(dt, false);
      return;
    }

    if (this.mode === 'dead') {
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.update(dt, this.elapsed);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.updateFollowCamera(dt, true);
      this.updateRipples(dt);
      this.renderHUD(dt, false);
      return;
    }

    if (this.mode === 'victory') {
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.update(dt, this.elapsed);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.updateVictoryCamera(dt);
      this.updateRipples(dt);
      this.renderHUD(dt, false);
      return;
    }

    // Playing.
    if (!panelOpen) {
      this.pilgrim?.tick(dt, this.inCombat);
      this.updateTidalMode(dt);
      this.playerSpeed = this.updateMovement(dt);
      this.updateFacing(dt);
      this.updateCombatState(dt);
      this.updateWard(dt);
      this.updateStrikes(dt);
      this.scheduler.update(dt);
      this.enemies.update(dt, this.elapsed, this.playerPos, Boolean(this.pilgrim && !this.pilgrim.dead), this.camera);
      this.updatePendingBeams(dt);
      this.updatePendingNovas(dt);
      this.updatePendingArts(dt);
      this.updateInteractionTarget();
      this.updateVictoryCountdown(dt);
      this.updateAim();
      if (this.pilgrim) {
        this.pilgrim.playTime += dt;
        this.saveAccumulator += dt;
        if (this.saveAccumulator > 20) {
          this.saveAccumulator = 0;
          this.save();
        }
      }
    } else {
      this.playerSpeed = 0;
    }

    this.updateFollowCamera(dt, false);
    this.updateMage(dt);
    this.updateChargeVisual(dt);
    this.world.update(dt, this.elapsed, this.playerPos);
    this.applyDestructionFeedback();
    this.vfx.update(dt, this.elapsed);
    this.updateTargetMarker();
    this.updateAimMarker(dt);
    this.updateRipples(dt);
    this.renderHUD(dt, this.inCombat);
    this.updateBossUI();
    this.updateAudioMood();
  }

  protected animate(): void {
    if (this.destroyed) return;
    requestAnimationFrame(this.animate);
    this.timer.update();
    const raw = this.timer.getDelta();

    if (this.debugPaused) {
      if (this.debugPendingSteps > 0) {
        this.debugPendingSteps -= 1;
        const step = 1 / 60;
        this.elapsed += step;
        try {
          this.update(step);
          this.applyCameraOverride();
          this.renderFrame();
        } catch (error) {
          console.error('AURELITH encountered an error in a debug step.', error);
        }
        if (this.debugPendingSteps === 0) this.resolveStepWaiters();
      } else if (this.debugNeedsRender) {
        this.debugNeedsRender = false;
        this.renderFrame();
      }
      return;
    }

    const dt = Math.min(0.05, Math.max(0.0001, raw));
    this.elapsed += dt * this.timeScale;

    try {
      this.update(dt * this.timeScale);
      this.applyCameraOverride();
      this.renderFrame();
      this.updateAdaptiveQuality(raw);
    } catch (error) {
      console.error('AURELITH encountered an error in the render loop.', error);
    }
    this.recordFrame(raw);
  }

  protected restoreTitleScene(): void {
    this.mode = 'title';
    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);
    this.mage.root.visible = true;
    this.mage.setTransparent(1);
    this.lastAlpha = 1;
    this.aimMarker.visible = false;
    this.targetMarker.visible = false;
    this.updateTitleCamera(0, true);
  }

  protected startNewJourney(
    classId: ClassId = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
  ): void {
    Pilgrim.clearSave();
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(null, classId, heroId, sandbox);
  }

  protected continueJourney(): void {
    const save = Pilgrim.load();
    if (!save) {
      this.ui.showClassSelect();
      return;
    }
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(save);
  }

  protected beginJourney(
    save: SaveData | null,
    classId: ClassId = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
  ): void {
    this.started = true;
    this.ui.closePanels(false);
    this.resetSkillModes();
    this.pilgrim = new Pilgrim(save, classId, heroId, sandbox);
    this.pilgrim.muted = this.preferredMuted;
    this.mage.setHero(this.pilgrim.heroId);
    this.mage.setClass(this.pilgrim.classId);
    this.ui.setPilgrim(this.pilgrim);
    this.ui.setMuted(this.pilgrim.muted);
    this.hintSet.clear();
    this.world.resetDestruction();
    this.lastInteractLabel = '';
    this.uiBossVisible = false;
    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);
    this.mage.root.visible = true;
    this.mage.setTransparent(1);
    this.lastAlpha = 1;

    this.activeShrine = null;
    this.bossSpawned = false;
    this.victoryTimer = 0;
    this.victoryShown = false;
    this.strikeQueue = [];
    this.pendingBeams = [];
    this.pendingNovas = [];
    this.pendingArts = [];
    this.scheduler.clear();
    this.clearTarget();
    this.aimMarker.visible = false;
    this.moveTarget = null;
    this.combatTimer = 0;
    this.inCombat = false;
    this.panelPaused = false;
    this.saveAccumulator = 0;
    this.cameraYaw = 0;
    this.cameraPitch = 0.3;
    this.cameraDistance = 9.8;
    this.cameraDistanceTarget = 9.8;
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;

    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      this.world.awakenShrine(id, this.pilgrim.litShrines[id]);
    }
    this.world.awakenCrown(
      this.pilgrim.sandbox || this.pilgrim.litShrineCount >= 3 || this.pilgrim.bossDefeated,
    );

    this.enemies.clearAllEnemies(true);
    this.enemies.spawnAmbient();

    this.audio.init();
    this.audio.setMuted(this.pilgrim.muted);
    this.audio.setMood('explore');
    this.currentMood = 'explore';

    this.introTime = 0;
    this.introFromPos.set(
      this.world.locations.start.x + 8.6,
      this.world.locations.start.y + 9.6,
      this.world.locations.start.z + 18.5,
    );
    this.introFromLook.set(
      this.world.locations.start.x + 0.6,
      this.world.locations.start.y + 3.6,
      this.world.locations.start.z - 18,
    );
    this.mode = 'intro';
    this.ui.enterGame();
    this.ui.setQuest(this.buildQuestState());
    this.ui.updateVitals(this.pilgrim, false);
    this.ui.setInteraction(null);
    this.ui.showBanner(
      this.pilgrim.sandbox ? 'SANDBOX · THE VEIL IS THIN' : 'THE HALO FIELDS',
      this.pilgrim.sandbox ? 'Every Light Unsealed' : 'The Last Green Dream',
      this.pilgrim.bossDefeated
        ? 'The dawn remembers. Wander in the light.'
        : this.pilgrim.sandbox
          ? 'All arts, stars and relics are open. The Halo Stones and the Crownless Arch await.'
          : this.pilgrim.litShrineCount >= 3
            ? 'The Crownless Arch is waiting.'
            : 'Awaken the three Halo Stones.',
      5000,
    );
    this.ui.setMuted(this.pilgrim.muted);
    this.ui.updateBadges();
    this.camera.position.copy(this.introFromPos);
    this.cameraLookTarget.copy(this.introFromLook);
    this.camera.lookAt(this.cameraLookTarget);
    this.save();
  }

  protected refreshQuest(): void {
    if (!this.pilgrim) return;
    this.ui.setQuest(this.buildQuestState());
    this.ui.updateBadges();
  }

  protected buildQuestState(): QuestState {
    const lit = this.pilgrim?.litShrines ?? { verdant: false, tide: false, sun: false };
    return {
      lit: { ...lit },
      activeShrine: this.activeShrine,
      bossAvailable:
        (this.pilgrim?.sandbox || (this.pilgrim?.litShrineCount ?? 0) >= 3) &&
        !this.pilgrim?.bossDefeated,
      sandbox: Boolean(this.pilgrim?.sandbox),
      bossActive: Boolean(this.enemies.activeBoss),
      bossDefeated: Boolean(this.pilgrim?.bossDefeated),
    };
  }

  protected resetSkillModes(): void {
    this.cancelCharge();
    this.cancelCleave();
    this.tidalTimer = 0;
    this.tidalGrace = 0;
    this.tidalFormCooldowns.fill(0);
    this.vfx.setTidalAura(false);
    this.ui.setTidalMode(false, 0, [], []);
    this.ui.setCharge(null);
    this.flight.reset();
    this.flightAmount = 0;
    this.flightBank = 0;
    this.flightPitch = 0;
    this.flightSpeed = 0;
    this.flightBoosting = false;
    this.flightCameraPull = 0;
    this.flightCameraRoll = 0;
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.ui.setFlight(null);
    this.wardTimer = 0;
    this.wardHp = 0;
    this.vfx.setWard(false, null);
    this.ui.setWard(null);
  }

  protected onPanelOpened(): void {
    this.panelPaused = true;
    this.keys.clear();
    this.aimMarker.visible = false;
    this.cancelCharge();
    this.cancelCleave();
    this.audio.ui();
  }

  protected onPanelClosed(): void {
    this.panelPaused = false;
  }

  protected returnToTitle(): void {
    if (!this.pilgrim) return;
    this.save();
    this.resetSkillModes();
    this.mode = 'title';
    this.started = false;
    this.ui.closePanels(false);
    this.ui.showTitle(Pilgrim.hasSave(), this.pilgrim.toSave());
    this.ui.hideBoss();
    this.uiBossVisible = false;
    this.ui.setInteraction(null);
    this.clearTarget();
    this.enemies.clearAllEnemies(true);
    this.strikeQueue = [];
    this.pendingBeams = [];
    this.pendingNovas = [];
    this.pendingArts = [];
    this.scheduler.clear();
    this.playerSpeed = 0;
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.world.resetDestruction();
    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(Math.PI, true);
    this.restoreTitleScene();
    this.audio.setMood('explore');
    this.currentMood = 'explore';
  }

  protected continueAfterVictory(): void {
    this.ui.hideVictory();
    this.mode = 'playing';
    this.victoryTimer = 0;
    this.audio.setMood('explore');
    this.currentMood = 'explore';
    this.ui.showTutorial('The fields are quiet. Wander in the light.', 4000);
    this.save();
  }

  /** Boot directly into gameplay from URL flags or the debug API. */
  startRun(options: {
    classId?: ClassId;
    hero?: HeroId;
    sandbox?: boolean;
  } = {}): void {
    this.suppressSave = true;
    this.debugPaused = false;
    this.debugPendingSteps = 0;
    this.cameraOverride = null;
    this.beginJourney(
      null,
      options.classId ?? 'mage',
      options.hero ?? 'seraphine',
      Boolean(options.sandbox),
    );
    this.mode = 'playing';
    this.introTime = INTRO_DURATION;
    this.ui.enterGame();
    this.ui.hideTutorial();
    this.debugNeedsRender = true;
    this.updateFollowCamera(0, true);
  }

  debugState(): GameStateSnapshot {
    const perf = this.perfStats();
    const pilgrim = this.pilgrim;
    return {
      mode: this.mode,
      fps: perf.fps,
      frameMs: perf.frameMs,
      p50: perf.p50,
      p95: perf.p95,
      drawCalls: perf.drawCalls,
      triangles: perf.triangles,
      player: pilgrim
        ? {
            pos: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
            hp: pilgrim.hp,
            maxHp: pilgrim.stats.maxHp,
            focus: pilgrim.mana,
            maxFocus: pilgrim.stats.maxMana,
            level: pilgrim.level,
            classId: pilgrim.classId,
            heroId: pilgrim.heroId,
          }
        : null,
      enemies: this.enemies.all
        .filter((enemy) => enemy.alive)
        .map((enemy) => ({
          id: enemy.id,
          kind: enemy.kind,
          pos: { x: enemy.pos.x, y: enemy.pos.y, z: enemy.pos.z },
          hp: enemy.hp,
          maxHp: enemy.maxHp,
          state: enemy.state,
          air: enemy.airHeight,
          poise: enemy.poise,
          knockVX: enemy.knockVX,
          knockTimer: enemy.knockTimer,
          freeze: enemy.freezeTimer,
          stagger: enemy.staggerTimer,
        })),
      cooldowns: pilgrim ? { ...pilgrim.cooldowns } : {},
      timeScale: this.timeScale,
      seed: getSeed(),
      paused: this.debugPaused,
      inCombat: this.inCombat,
    };
  }

  debugCast(
    spellId: string,
    options: {
      target?: { x: number; y?: number; z: number };
      charge?: number;
      path?: Array<{ x: number; z: number }>;
    } = {},
  ): boolean {
    if (!this.pilgrim || this.mode !== 'playing') return false;
    const spell = spellId as SpellId;
    if (!(spell in SPELLS)) return false;
    const target = options.target
      ? new THREE.Vector3(
          options.target.x,
          options.target.y ?? this.world.heightAt(options.target.x, options.target.z),
          options.target.z,
        )
      : null;
    if (target) this.aimPoint = target.clone();
    // A debug cast is a harness primitive: refill focus and clear the cooldown
    // so every art can be exercised regardless of the order in the script.
    this.pilgrim.mana = this.pilgrim.stats.maxMana;
    this.pilgrim.cooldowns[spell] = 0;
    if (spell === 'bolt') {
      if (!this.selectedEnemy?.alive) {
        const near = this.enemies.nearest(this.playerPos, 18);
        if (near) this.selectEnemy(near);
      }
      return this.tryBasicAttack();
    }
    if (spell === 'cleave') {
      const start = this.playerPos.clone();
      const aim =
        target ??
        new THREE.Vector3(
          start.x + Math.sin(this.playerFacing) * 12,
          start.y,
          start.z + Math.cos(this.playerFacing) * 12,
        );
      const path =
        options.path ??
        Array.from({ length: 6 }, (_, i) => {
          const t = i / 5;
          return {
            x: THREE.MathUtils.lerp(start.x, aim.x, t),
            z: THREE.MathUtils.lerp(start.z, aim.z, t),
          };
        });
      const points = path.map(
        (point) => new THREE.Vector3(point.x, this.world.heightAt(point.x, point.z), point.z),
      );
      this.executeCleave(points);
      return true;
    }
    if (spell === 'zoltraak' || spell === 'rasengan' || spell === 'thunder') {
      return this.executeChargedSpell(spell, THREE.MathUtils.clamp(options.charge ?? 0.42, 0, 1));
    }
    if (spell === 'breath') {
      if (this.tidalTimer > 0) this.exitTidal('debug');
      else this.enterTidalBreathing();
      return true;
    }
    this.castSpell(spell as Exclude<SpellId, 'bolt'>);
    return true;
  }

  debugCastTidal(index: number): boolean {
    if (!this.pilgrim || this.mode !== 'playing') return false;
    if (this.tidalTimer <= 0) {
      this.pilgrim.cooldowns.breath = 0;
      this.pilgrim.mana = this.pilgrim.stats.maxMana;
      this.enterTidalBreathing();
    }
    if (!TIDAL_FORMS[index]) return false;
    this.pilgrim.mana = this.pilgrim.stats.maxMana;
    this.tidalFormCooldowns[index] = 0;
    this.castTidalForm(index);
    return true;
  }

  debugTeleport(x: number, z: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.playerPos.set(x, this.world.heightAt(x, z), z);
    this.mage.root.position.copy(this.playerPos);
    this.lastInteractLabel = '';
    this.dash = null;
    this.moveTarget = null;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.debugNeedsRender = true;
  }

  debugSpawnEnemy(kind: 'wisp' | 'golem' | 'warden', x: number, z: number): number {
    const enemy = this.enemies.spawnDebug(kind, x, z, this.pilgrim?.level ?? 1);
    this.debugNeedsRender = true;
    return enemy.id;
  }

  debugDamageWorld(
    kind: 'crater' | 'cut',
    options: {
      x?: number;
      z?: number;
      radius?: number;
      depth?: number;
      path?: Array<{ x: number; z: number }>;
      width?: number;
    } = {},
  ): void {
    const x = options.x ?? this.playerPos.x + Math.sin(this.playerFacing) * 6;
    const z = options.z ?? this.playerPos.z + Math.cos(this.playerFacing) * 6;
    const center = new THREE.Vector3(x, this.world.heightAt(x, z), z);
    if (kind === 'cut') {
      const path =
        options.path ??
        Array.from({ length: 8 }, (_, i) => ({
          x: x - 7 + (i / 7) * 14,
          z,
        }));
      this.world.damageDestructionPath(path, options.width ?? 1.4, 999, {
        heavy: true,
        color: 0xf2a8d2,
        cutDepth: options.depth ?? 0.9,
      });
      return;
    }
    this.world.damageDestruction(center, options.radius ?? 4, 999, {
      heavy: true,
      color: 0xffcf7d,
      craterRadius: options.radius ?? 4,
      craterDepth: options.depth ?? 0.8,
    });
  }

  destroy(): void {
    this.destroyed = true;
    for (const dispose of this.disposers) dispose();
    this.enemies.dispose();
    this.vfx.dispose();
    this.postFx.dispose();
    this.renderer.dispose();
  }

  constructor(container: HTMLElement, options: GameOptions = {}) {
    super();
    this.initBase(container, options);
    this.setupAimMarkers();
    this.setupInput();
    this.restoreTitleScene();
    this.applyQualityScale();
    this.feedback = new FeedbackDirector(this.events, {
      playImpact: (mode, options) => this.postFx.playImpact(mode, options),
      addTrauma: (amount) => this.addTrauma(amount),
      cameraKick: (dir, amount) => this.cameraKick(dir, amount),
      fovPunch: (amount) => this.fovPunch(amount),
      freezeHero: (seconds) => this.freezeHero(seconds),
      freezeEnemy: (enemy, seconds) => this.enemies.freeze(enemy, seconds),
      reactEnemy: (enemy, dir, knockback, launch, stagger) =>
        this.enemies.react(enemy, dir, knockback, launch, stagger),
      spawnDamageNumber: (hit) =>
        this.ui.spawnDamageWorld(hit.point, hit.amount, hit.crit, String(hit.target.id)),
      project: (point) => this.projectWorld(point.x, point.y, point.z),
      viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    });
    try {
      const intensity = Number(localStorage.getItem('aurelith.feedback.intensity'));
      if (Number.isFinite(intensity) && intensity > 0) this.feedback.setIntensity(intensity);
      this.feedback.setReduceFlashes(localStorage.getItem('aurelith.reduceFlashes') === '1');
    } catch {
      /* storage may be unavailable */
    }
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

}
