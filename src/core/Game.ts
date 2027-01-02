import { SUIT_IDS } from '../game/suits';
import { insideCapital } from '../game/travel';
import { STRINGS } from '../ui/strings';
import type { OwnHero } from '../game/looks';
import type { Crowd } from '../world/kingdom/Crowd';
import type { KingBody } from '../world/kingdom/KingBody';
import type { KingPlace } from '../world/kingdom/king';
import type { SmithBody } from '../world/kingdom/SmithBody';
import type { Act } from '../world/kingdom/smithWork';
import type { WhiteDragon } from '../world/kingdom/WhiteDragon';
import type { EventHost } from './worldEvents';
import { mood } from '../world/anime/moods';
import { EMBERWICK } from '../world/village/Emberwick';
import { weather } from '../world/weather';
import { IN_CITY } from '../world/kingdom/KingBody';
import { KINGDOM, onAxis } from '../world/kingdom/plan';
import { MatterView } from '../visuals/vfx/matter/MatterView';
import { CAMERA } from './cameraRig';
import { isChargeSpell } from '../game/aimShapes';
import * as THREE from 'three';
import { BLADES } from '../combat/blades';
import { SPELLS, TIDAL_FORMS } from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import type { WeaponFamily } from '../game/builds';
import type { ClassId, HeroId, SaveData, ShrineId, SpellId } from '../game/types';
import type { QuestState } from '../ui/UI';
import { getSeed } from './rng';
import { INTRO_DURATION, type GameOptions, type GameStateSnapshot } from './GameSupport';
import { SettingsLayer } from './SettingsLayer';
import { FeedbackDirector } from '../combat/FeedbackDirector';
import type { SpawnKind } from '../game/Enemies';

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
export class Game extends SettingsLayer {
  protected update(dt: number): void {
    this.syncInputGuards();
    // Per-entity hitstop lives in EnemyManager/PlayerController so the camera
    // and VFX keep running at real time (#6).
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - dt);
    this.feedback?.update(dt);
    const panelOpen = this.ui.hasOpenPanel();

    if (this.mode === 'title') {
      this.updateTitleCamera(dt, false);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.eye.copy(this.camera.position);
      this.vfx.update(dt, this.elapsed);
      this.updateRipples(dt);
      return;
    }

    if (this.mode === 'intro') {
      this.introTime += dt;
      this.updateIntroCamera(dt);
      this.mage.root.position.copy(this.playerPos);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false, engaged: false });
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.eye.copy(this.camera.position);
      this.vfx.update(dt, this.elapsed);
      this.updateRipples(dt);
      if (this.introTime >= INTRO_DURATION) {
        this.mode = 'playing';
        this.cameraYaw = 0;
        this.fireHint('move', `W A S D walks · left click attacks · ${this.keyOf('jump')} jumps, held in a fall it glides · ${this.keyOf('dash')} evades`, 6000);
      }
      this.renderHUD(dt, false);
      return;
    }

    this.bossPresence.update(dt, this.enemies.activeBoss);
    this.holdCourt(dt);
    this.updateCourt(dt);
    if (this.mode === 'arrival') {
      this.enemies.update(dt, this.elapsed, this.playerPos, false, this.camera);
      this.mage.root.position.copy(this.playerPos);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false });
      this.world.update(dt, this.elapsed, this.playerPos);
      this.updateArrival(dt);
      this.vfx.eye.copy(this.camera.position);
      this.vfx.update(dt, this.elapsed);
      this.updateRipples(dt);
      this.renderHUD(dt, true);
      this.audioBridge.update();
      return;
    }

    if (this.mode === 'dead' || this.mode === 'victory') {
      const dead = this.mode === 'dead';
      this.world.update(dt, this.elapsed, this.playerPos);
      this.vfx.eye.copy(this.camera.position);
      this.vfx.update(dt, this.elapsed);
      this.mage.update(dt, this.elapsed, { speed: 0, casting: null, hurt: false, dead, victory: !dead });
      if (dead) this.updateFollowCamera(dt, true);
      else this.updateVictoryCamera(dt);
      this.updateRipples(dt);
      this.renderHUD(dt, false);
      this.audioBridge.listen();
      return;
    }

    // Playing. Witch time (#15 perfect dodge) slows the world; the hero keeps 1×.
    const worldDt = dt * (this.mode === 'playing' ? this.worldTimeScale() : 1);
    if (!panelOpen) {
      this.pilgrim?.tick(dt, this.inCombat);
      this.flyPilot(dt);
      this.updateTidalMode(dt);
      this.playerSpeed = this.updateMovement(this.bodyTime(dt));
      this.world.makeRoom(dt, this.playerPos);
      this.updateFacing(this.bodyTime(dt));
      this.updateCombatState(dt);
      this.updateVerbs(dt);
      this.updateStrikes(dt);
      this.scheduler.update(dt);
      this.enemies.update(worldDt, this.elapsed, this.playerPos, Boolean(this.pilgrim && !this.pilgrim.dead), this.camera);
      this.updatePendingBeams(dt);
      this.updatePendingNovas(dt);
      this.updatePendingArts(dt);
      this.updateAnimeArts(dt);
      this.updateControlArts(dt);
      this.updateBladeArts(dt);
      this.updateUltimateArts(dt);
      this.updateEmberwick(dt);
      this.updateInteractionTarget();
      this.updatePat(dt);
      this.companions.update(dt);
      const heard = this.world.wildlife?.heard;
      if (heard) {
        this.audio.cue(`call:${heard.kind}`, { at: heard });
        this.world.wildlife!.heard = null;
      }
      this.updateVictoryCountdown(dt);
      this.updateAim(dt);
      this.updateSecondHand(dt);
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

    this.updateTraining(dt);
    this.world.floatBoats(this.playerPos, !this.airborne && !this.flight.active && !this.swim.active);
    this.updateFollowCamera(dt, false);
    this.updateMage(this.bodyTime(dt));
    this.talkView(dt);
    this.updateChargeVisual(dt);
    this.world.trample(this.enemies.all, this.playerPos);
    // What the world culls, it culls for the eye that will see it: a filming camera too.
    this.applyCameraOverride();
    this.world.update(worldDt, this.elapsed, this.playerPos);
    if (this.world.wantsAmberfall(this.playerPos)) void this.raiseAmberfall();
    if (this.world.wantsPeople(this.playerPos)) void this.peopleCaldrath();
    if (this.pilgrim && this.world.wantsKing(this.playerPos)) void this.raiseKing();
    if (this.pilgrim && this.world.wantsSmith(this.playerPos)) void this.raiseSmith();
    if (this.pilgrim) {
      this.pilgrim.hour = mood.hour;
      const { dragon } = this.world;
      if (dragon) {
        if (dragon.near) this.pilgrim.dragonMet = true;
        dragon.met = this.pilgrim.dragonMet;
      }
      if (!this.pilgrim.capitalSeen && !this.trainingRun && this.world.zone === 'valley' && insideCapital(this.playerPos.x, this.playerPos.z)) {
        this.pilgrim.capitalSeen = true;
        this.refreshQuest();
        this.save();
        this.ui.showTutorial(STRINGS.map.capitalOpen, 4200);
      }
    }
    this.applyDestructionFeedback();
    this.vfx.eye.copy(this.camera.position);
    this.vfx.update(worldDt, this.elapsed);
    this.updateTargetMarker();
    this.updateAimMarker(dt);
    this.updateRipples(dt);
    this.renderHUD(dt, this.inCombat);
    this.updateBossUI();
    this.updateAudioMood();
    this.audioBridge.update();
  }

  protected override cameraBusy(): boolean {
    return super.cameraBusy() || this.aiming !== null || this.lockTarget !== null || this.chase !== null;
  }

  protected animate(): void {
    if (this.destroyed) return;
    requestAnimationFrame(this.animate);
    // Behind the boot screen nobody sees a frame, and drawing one waits for shaders the driver is still building (#217).
    if (this.warming) return;
    if (this.fpsCap > 0 && !this.debugPaused) {
      // Settings → frame-rate cap (#9): skip display frames until due.
      const now = performance.now();
      if (now - this.lastPresent < 1000 / this.fpsCap - 1.5) return;
      this.lastPresent = now;
    }
    this.timer.update();
    const raw = this.timer.getDelta();

    if (this.debugPaused) {
      this.runDebugSteps();
      return;
    }

    const dt = Math.min(0.05, Math.max(0.0001, raw));
    this.elapsed += dt * this.timeScale;

    const began = performance.now();
    try {
      this.applyAdaptiveQuality();
      this.update(dt * this.timeScale);
      this.applyCameraOverride();
      this.renderFrame();
      this.updateAdaptiveQuality(raw);
    } catch (error) {
      console.error('AURELITH encountered an error in the render loop.', error);
    }
    this.scriptMs += (performance.now() - began - this.scriptMs) * 0.08;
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
    start: ClassId | WeaponFamily = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
    own: OwnHero | null = null,
  ): void {
    this.leaveTraining();
    Pilgrim.clearSave();
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(null, start, heroId, sandbox, own);
  }

  protected continueJourney(): void {
    const save = Pilgrim.load();
    if (!save) {
      this.ui.showClassSelect();
      return;
    }
    this.leaveTraining();
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(save);
  }

  protected beginJourney(
    save: SaveData | null,
    start: ClassId | WeaponFamily = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
    own: OwnHero | null = null,
  ): void {
    this.started = true;
    this.ui.closePanels(false);
    this.resetSkillModes();
    this.world.setZone(this.trainingRun ? 'training' : 'valley');
    this.enemies.ambientEnabled = !this.trainingRun;
    document.body.classList.toggle('is-training', this.trainingRun);
    this.pilgrim = new Pilgrim(save, start, heroId, sandbox);
    if (own) this.pilgrim.setOwn(own);
    // #295: on the Training Grounds every suit can be tried on.
    if (this.pilgrim.sandbox) this.pilgrim.harness.owned = [...SUIT_IDS];
    this.pilgrim.muted = this.preferredMuted;
    mood.hour = mood.held ?? this.pilgrim.hour;
    void this.wearOwn(this.pilgrim.own);
    this.mage.setHero(this.pilgrim.heroId);
    void this.wearAttire(this.pilgrim.attire);
    void this.wearHarness();
    this.companions.restore();
    this.mage.setWeapon(this.pilgrim.family, this.pilgrim.shieldWorn, this.pilgrim.second);
    this.ui.setPilgrim(this.pilgrim);
    this.ui.setLoadout(this.pilgrim.loadout);
    this.ui.setUltimate(this.pilgrim.ultimate);
    this.ui.setMuted(this.pilgrim.muted);
    this.hintSet.clear();
    this.vfx.matter.clear();
    this.world.resetDestruction();
    this.clearGroundLoot();
    if (save && !this.trainingRun) this.world.restoreEdits(save.world);
    this.lastInteractLabel = '';
    this.uiBossVisible = false;
    this.bossPresence.reset();
    this.playerPos.copy(this.world.spawnPoint);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);
    this.mage.root.visible = true;
    this.mage.setTransparent(1);
    this.lastAlpha = 1;

    this.activeShrine = null;
    this.bossSpawned = false;
    this.raid = { state: 'idle', alarm: 0 };
    this.victoryTimer = 0;
    this.victoryShown = false;
    this.strikeQueue = [];
    this.vfx.arrows.clear();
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
    this.cameraPitch = this.trainingRun ? CAMERA.defaultPitch : CAMERA.startPitch;
    this.cameraChosen = false;
    this.settleDistance(this.defaultCameraDistance);
    this.cameraDistance = this.cameraDistanceTarget;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.resetLocomotion();
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.resetVerbs();
    this.resetAnimeArts();
    this.resetControlArts();
    this.resetUltimateArts();
    this.resetBladeArts();

    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      this.world.awakenShrine(id, this.pilgrim.litShrines[id]);
    }
    this.world.awakenCrown(
      this.pilgrim.sandbox || this.pilgrim.litShrineCount >= 3 || this.pilgrim.bossDefeated,
    );

    this.enemies.clearAllEnemies(true);
    if (this.enemies.ambientEnabled) this.enemies.spawnAmbient();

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
      this.pilgrim.sandbox ? 'SANDBOX · THE VEIL IS THIN' : 'THE LONG GREEN',
      this.pilgrim.sandbox ? 'Every Light Unsealed' : 'Lastlight',
      this.pilgrim.bossDefeated
        ? 'The dawn remembers. Wander in the light.'
        : this.pilgrim.sandbox
          ? 'All arts, stars and relics are open. The Halo Stones and the Crownless Arch await.'
          : this.pilgrim.litShrineCount >= 3
            ? 'The Crownless Arch is waiting.'
            : 'Follow the north road. Three Halo Stones wait in the valley.',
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
      capitalSeen: Boolean(this.pilgrim?.capitalSeen),
    };
  }

  protected resetSkillModes(): void {
    this.cancelCharge();
    this.cancelCleave();
    this.exitTidal();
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
    this.vfx.setWard(false, null);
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
    const wasTraining = this.trainingRun;
    this.leaveTraining();
    this.resetSkillModes();
    this.mode = 'title';
    this.started = false;
    this.ui.closePanels(false);
    this.ui.showTitle(Pilgrim.hasSave(), wasTraining ? Pilgrim.load() : this.pilgrim.toSave());
    this.ui.hideBoss();
    this.uiBossVisible = false;
    this.bossPresence.reset();
    this.ui.setInteraction(null);
    this.clearTarget();
    this.enemies.clearAllEnemies(true);
    this.strikeQueue = [];
    this.vfx.arrows.clear();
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
    this.resetLocomotion();
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.resetVerbs();
    this.resetAnimeArts();
    this.resetControlArts();
    this.resetUltimateArts();
    this.resetBladeArts();
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.vfx.matter.clear();
    this.world.resetDestruction();
    this.clearGroundLoot();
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
    // Back under the Arch, where they came from.
    if (this.world.zone === 'valley') {
      const crown = this.world.locations.crown;
      this.standAt(crown.x, crown.z + 11);
      this.resetLocomotion();
    }
    this.victoryTimer = 0;
    this.audio.setMood('explore');
    this.currentMood = 'explore';
    this.ui.showTutorial('The fields are quiet. Wander in the light.', 4000);
    this.save();
  }

  /** Boot directly into gameplay from URL flags or the debug API. */
  startRun(options: {
    classId?: ClassId;
    weapon?: WeaponFamily;
    hero?: HeroId;
    sandbox?: boolean;
    training?: boolean;
  } = {}): void {
    this.suppressSave = true;
    this.debugPaused = false;
    this.debugPendingSteps = 0;
    this.cameraOverride = null;
    if (options.training) {
      this.startTraining({ classId: options.classId, weapon: options.weapon, hero: options.hero });
      this.debugNeedsRender = true;
      return;
    }
    this.leaveTraining();
    this.beginJourney(
      null,
      options.weapon ?? options.classId ?? 'mage',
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
            xp: pilgrim.xp,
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
      tidal: this.tidalTimer,
      timeScale: this.timeScale,
      seed: getSeed(),
      zone: this.world.zone,
      locomotion: {
        speed: this.loco.speed,
        vx: this.loco.vx,
        vz: this.loco.vz,
        heading: this.loco.heading,
        facing: this.playerFacing,
        gait: this.loco.gait,
        pivoting: this.loco.pivoting,
        airborne: this.airborne,
        jumpHeight: this.jumpOffset,
        windup: this.jumpWindup,
        squash: this.landSquash,
        lean: this.bodyPitch,
        dashing: Boolean(this.dash),
        flying: this.flight.active,
        gliding: this.gliding,
        mantling: this.mantle !== null,
      },
      paused: this.debugPaused,
      inCombat: this.inCombat,
      hero: { ...this.mage.animState(), triangles: this.mage.triangleCount() },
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
    if (!(spell in SPELLS) || this.pilgrim.needFor(spell) !== null) return false;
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
    this.pilgrim.refill(spell, true);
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
    if (isChargeSpell(spell)) {
      return this.executeChargedSpell(spell, THREE.MathUtils.clamp(options.charge ?? 0.42, 0, 1));
    }
    // #83: the key a debug cast cannot hold.
    if (spell === 'reed') this.reedHeld = (options.charge ?? 1) * BLADES.reed.max;
    this.castSpell(spell as Exclude<SpellId, 'bolt'>);
    return true;
  }

  /** The water form with this index (0–10). */
  debugCastTidal(index: number): boolean {
    const spell = `tide${index + 1}` as SpellId;
    if (!TIDAL_FORMS[index] || !this.pilgrim || this.pilgrim.needFor(spell) !== null) return false;
    return this.debugCast(spell);
  }

  /** `line`: for pictures, some of them in a row there (`Crowd.lineUp`). */
  debugCitizens(line?: Parameters<Crowd['lineUp']>): ReturnType<Crowd['state']> | null {
    if (line) this.world.citizens?.lineUp(...line);
    return this.world.citizens?.state() ?? null;
  }

  /** #276: where the king is and how he is; `place` and `grave` put him somewhere and keep him so, `null` lets go. */
  debugKing(what: { place?: KingPlace | null; grave?: boolean | null } = {}): ReturnType<KingBody['state']> | null {
    const { king } = this.world;
    if (!king) return null;
    if ('place' in what || 'grave' in what) king.put('place' in what ? (what.place ?? null) : king.held, 'grave' in what ? (what.grave ?? null) : king.forced);
    return king.state();
  }

  /** #282: the castle's gate and what is drawn of the hall behind it. */
  debugHall(): ReturnType<Game['world']['royalHall']> {
    return this.world.royalHall();
  }

  /** #286: the houses one walks into: where each is, which are open, where the hero is. */
  debugRooms() {
    const { rooms } = this.world;
    return rooms && { ...rooms.state(), places: rooms.places.map(({ id, piece, x, y, z, yaw }) => ({ id, piece, x, y, z, yaw })) };
  }

  /** #289: what the events of the stats window do. Only on a journey: the Training Grounds have hours and rain of their own. */
  protected override eventHost(): EventHost {
    /** Before somebody in the castle or the city: in front of the throne, beside the dragon, on the street. */
    const SPOT: Record<KingPlace, { stand: readonly [number, number]; y?: number; look: readonly [number, number] }> = {
      throne: { stand: onAxis(9), y: KINGDOM.capital.hillLevel + 1.6, look: onAxis(0) },
      dragon: { stand: onAxis(-12, 13), y: KINGDOM.capital.hillLevel + 1.6, look: onAxis(-15) },
      city: { stand: onAxis(IN_CITY.f + 4, IN_CITY.s), look: onAxis(IN_CITY.f, IN_CITY.s) },
    };
    const free = (): boolean => this.pilgrim !== null && !this.pilgrim.dead && !this.trainingRun && this.activeShrine === null && !this.bossSpawned;
    return {
      hour: (h) => void this.debugMood().hour(h),
      rain: (amount) => (amount === null ? void (weather.forced = null) : weather.set(amount)),
      visit: (place) => {
        if (!free()) return;
        const { stand, y, look } = SPOT[place];
        // Out of a talk, then off a seat.
        if (this.leaveTalk()) this.leaveTalk();
        this.debugTeleport(stand[0], stand[1], y);
        this.faceTo(Math.atan2(look[0] - stand[0], look[1] - stand[1]));
      },
      king: (place, grave) => {
        const { king } = this.world;
        king?.put(place, grave);
        return king !== null;
      },
      dragon: (what) => {
        const { dragon, king } = this.world;
        if (!dragon || !king) return false;
        if (what === 'flight') dragon.begin('crouch');
        else if (what === 'perch') dragon.begin('perch');
        else if (what === 'home') dragon.begin('down');
        else if (what === 'sleep') dragon.lie();
        else {
          // He turns grave, it starts up; he laughs again, it lies down.
          dragon.begin('rest');
          king.put('throne', true);
          window.setTimeout(() => king.put('throne', null), 8000);
        }
        return true;
      },
      siege: (id) => free() && this.debugSiege().begin(id),
      raid: () => {
        if (!free() || this.raid.state === 'active') return false;
        this.raid = { state: 'idle', alarm: 0 };
        this.debugTeleport(EMBERWICK.x, EMBERWICK.z - 6);
        return true;
      },
      warden: () => {
        if (!free()) return false;
        this.beginBossEncounter();
        return this.bossSpawned;
      },
    };
  }

  /** #285: the smith; `act` keeps him at one part of his work, `null` lets go. */
  debugSmith(act?: Act | null): ReturnType<SmithBody['state']> | null {
    const { smith } = this.world;
    if (act !== undefined) smith?.put(act);
    return smith?.state() ?? null;
  }

  /** #265: what the white dragon does; begin something else, some seconds in it. */
  debugDragon(...what: Partial<Parameters<WhiteDragon['begin']>>): ReturnType<WhiteDragon['state']> | null {
    const { dragon } = this.world;
    if (what[0]) dragon?.begin(what[0], what[1]);
    return dragon?.state() ?? null;
  }

  /** Move the hero to (x, z): onto the terrain, or with `y` onto the surface below that height (#53). */
  debugCreatures() {
    return this.world.wildlife?.list() ?? [];
  }

  /** #148 debug surface: tamed animals. */
  debugCompanions() {
    const { companions } = this;
    const at = (i: number) => this.pilgrim!.companions[i];
    return {
      list: () => companions.state(),
      food: (n = 3) => (['fish', 'meat', 'apple'] as const).forEach((id) => void this.pilgrim?.addConsumable(id, n)),
      order: (i: number, order: 'follow' | 'home') => companions.order(at(i), order),
      rename: (i: number, name: string) => companions.rename(at(i), name),
      release: (i: number) => companions.release(at(i)),
    };
  }

  debugSmallLife() {
    return this.world.smallLife?.list() ?? [];
  }

  debugHide(name: string, on: boolean): number {
    return this.world.hide(name, on);
  }

  debugTeleport(x: number, z: number, y?: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.world.arriveAt(x, z);
    const ground = y !== undefined && Number.isFinite(y) ? this.world.groundAt(x, z, y, 200) : this.world.heightAt(x, z);
    this.playerPos.set(x, ground, z);
    this.mage.root.position.copy(this.playerPos);
    this.lastInteractLabel = '';
    this.dash = null;
    this.moveTarget = null;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.resetLocomotion();
    this.debugNeedsRender = true;
  }

  debugSpawnEnemy(kind: SpawnKind, x: number, z: number): number {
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
    this.bossPresence.dispose();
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
    this.setElementView(new MatterView(this.vfx.matter, this.vfx.kit, (x, z) => this.world.heightAt(x, z)));
    this.feedback = new FeedbackDirector(this.events, {
      playImpact: (mode, options) => {
        this.impactLog.push(mode);
        if (this.impactLog.length > 64) this.impactLog.shift();
        this.postFx.playImpact(mode, {
          ...options,
          intensity: (options?.intensity ?? 1) * this.impactIntensity,
        });
      },
      addTrauma: (amount) => this.addTrauma(amount),
      cameraKick: (dir, amount) => this.cameraKick(dir, amount),
      fovPunch: (amount) => this.fovPunch(amount),
      freezeHero: (seconds) => this.freezeHero(seconds),
      freezeEnemy: (enemy, seconds) => this.enemies.freeze(enemy, seconds),
      reactEnemy: (enemy, dir, knockback, launch, stagger) =>
        this.enemies.react(enemy, dir, knockback, launch, stagger),
      spawnDamageNumber: (hit) =>
        this.ui.spawnDamageWorld(hit.point, hit.amount, hit.crit, String(hit.target.id)),
      hitMark: (hit, size) => this.markHit(hit, size),
      project: (point) => this.projectWorld(point.x, point.y, point.z),
      viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    });
    this.installSettings();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

}
