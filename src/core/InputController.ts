import { MOUSE_BINDABLE, mouseCode, type ActionId } from './bindings';
import { isGuardSkill } from '../combat/guards';
import { DEFAULT_LOADOUT, slotActionFor, slotOfAction, type LoadoutArt } from '../game/loadout';
import { isChargeSpell } from '../game/aimShapes';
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
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
import { SkillShots } from './SkillShots';
import type { ClickedThing } from './EncounterDirector';
import { AIM_SHAPES } from '../game/aimShapes';
import { MouseCapture, InputGuards } from './KeyboardCapture';
import { clampPitch, wheelNotches, zoomDistance } from './cameraRig';
import { LAYER } from '../physics/Physics';

/** The bit of `PointerEvent.buttons` for each `button`. */
const BUTTON_BIT = [1, 4, 2, 8, 16];

/** #103: two clicks on one Hollow within this are a double click (ms). */
const DOUBLE_CLICK_MS = 350;

/**
 * Keyboard/pointer/wheel intents, targeting, aim markers, ripples and click-to-move.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
const _errandAt = new THREE.Vector3();
/** #244: no enemy nearer than this is peace (m); how far off a click still sends the hero to something (m), and how long they try (s). */
const PEACE = { enemies: 14, reach: 18, patience: 9 } as const;

export class InputController extends SkillShots {
  /** #103: the last left click on a Hollow, waiting to become a double click. */
  private enemyClickId = -1;
  private enemyClickAt = 0;

  /** #228: the enemy right under a left click that attacks: the blow turns to it. */
  /** The right button since its press: how far it was dragged (px), and when it went down (ms). */
  private rightDrag = 0;
  private rightAt = 0;

  private struckUnder: Enemy | null = null;

  protected override freeAimSnap(): Enemy | null {
    const under = this.struckUnder;
    if (under?.alive && Math.hypot(under.pos.x - this.playerPos.x, under.pos.z - this.playerPos.z) <= this.basicReach()) return under;
    return super.freeAimSnap();
  }

  /** #228: left click attacks as the attack key does; on an enemy it turns to them and marks them. */
  private clickAttack(): void {
    this.enemyClickId = -1;
    if (this.crosshairOn) {
      // #305: who is under the crosshair shows their name and health; the blow goes where it points.
      if (this.hoveredEnemy?.alive && !this.lockTarget?.alive) this.selectEnemy(this.hoveredEnemy);
      this.struckUnder = null;
      this.pressAttack();
      return;
    }
    const under = this.lockTarget?.alive ? null : this.pickEnemy();
    this.struckUnder = under;
    if (under) this.selectEnemy(under);
    this.pressAttack();
  }

  /** #244: on the way to something clicked: what it is, and since when. */
  private errand: { thing: ClickedThing; to: THREE.Vector3; since: number } | null = null;

  /** Nobody to fight: no fight on, nobody marked, no enemy under the cursor or close by. */
  private peaceful(event: PointerEvent): boolean {
    if (this.inCombat || this.lockTarget?.alive || this.flight.active) return false;
    if (this.pickEnemy() ?? this.pickEnemyNearScreen(event.clientX, event.clientY)) return false;
    return this.enemies.nearest(this.playerPos, PEACE.enemies) === null;
  }

  /**
   * #235, #244: outside a fight the left click is a hand, not a blade. What it is on, near or a walk away, is
   * talked to, petted, picked up or woken; else what the prompt says; else, with the weapon put away, nothing.
   * A drawn weapon (L, or V to strike) makes it a blade again. True: the click is spent.
   */
  private clickInteracts(event: PointerEvent): boolean {
    this.errand = null;
    if (this.dialogue.open) {
      this.dialogue.next();
      return true;
    }
    if (!this.peaceful(event)) return false;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const thing = this.thingAlong(this.raycaster.ray, PEACE.reach);
    const at = this.currentInteractTarget;
    if (at && (!thing || this.isIt(thing))) {
      this.interact();
      return true;
    }
    if (thing && !this.ride.mounted) {
      this.stopChase('ground');
      const to = new THREE.Vector3(thing.x, this.world.heightAt(thing.x, thing.z), thing.z);
      this.errand = { thing, to, since: this.elapsed };
      this.moveTarget = to;
      this.spawnClickRipple(to);
      return true;
    }
    if (this.trainingRun || this.clickToMove || this.mage.stance !== 'rest') return false;
    this.fireHint('hand', `Out of a fight a click talks, pets and picks up. ${this.keyOf('attack')} strikes, ${this.keyOf('sheathe')} draws your weapon.`, 5200);
    return true;
  }

  private isIt(thing: ClickedThing): boolean {
    const at = this.currentInteractTarget;
    return at !== null && at.kind === thing.kind && at.folk === thing.folk;
  }

  /** Arrived: what was clicked is done. A step of one's own, a fight or too long a way ends it. */
  protected override updateInteractionTarget(): void {
    super.updateInteractionTarget();
    const errand = this.errand;
    if (!errand) return;
    if (this.isIt(errand.thing)) {
      if (this.moveTarget === errand.to) {
        this.moveTarget = null;
        this.loco.halt();
      }
      // Still in step, a talk would end as it begins.
      if (this.loco.wanted > 0) return;
      this.errand = null;
      this.interact();
      return;
    }
    if (this.moveTarget !== errand.to || this.inCombat || this.elapsed - errand.since > PEACE.patience) {
      if (this.moveTarget === errand.to) this.moveTarget = null;
      this.errand = null;
      return;
    }
    // Folk walk on.
    if (errand.thing.folk !== undefined && this.world.talk.face(errand.thing.folk, _errandAt)) errand.to.set(_errandAt.x, errand.to.y, _errandAt.z);
  }

  // ---- the mouse held by the game (#305, `CrosshairMode`) ----
  protected mouse: MouseCapture | null = null;

  /** A key, or a click into the view: now a browser would give the mouse. */
  protected mouseGesture(onView: boolean): void {
    void onView;
  }

  protected mouseChanged(on: boolean, taken: boolean): void {
    void on;
    void taken;
    this.pointerDirty = true;
  }

  protected mouseLook(dx: number, dy: number): void {
    void dx;
    void dy;
  }

  protected cycleCrosshair(): void {}

  /** #306, `TrainingMode`. */
  protected toggleTuning(): void {}
  protected flipTuning(): void {}

  /** Where the cursor was last looked up from, and its ray. */
  private readonly aimedFrom = new THREE.Vector3(Infinity, 0, 0);
  private readonly aimedAlong = new THREE.Vector3();

  /**
   * A bound action pressed (a key, or #63 a bindable mouse button) in play:
   * loadout slots first, then verbs.
   */
  protected pressAction(action: ActionId | undefined, code: string, event: { preventDefault(): void; ctrlKey: boolean; altKey: boolean }): void {
    if (action === 'guard') action = 'skill7';
    if (action === 'attack') this.struckUnder = null;
    // #25/#57: the 7 skill keys and 3 buff keys are loadout slots; resolve what they hold.
    const slotArt = action !== undefined ? this.artForAction(action) : null;
    if ((slotArt || action === 'ultimate') && (this.afloat() || this.reeling())) {
      // #224: a key pressed in vain says why.
      if (this.reeling()) this.ui.nudgeTrouble();
      return;
    }
    if (slotArt) {
      this.pressArt(slotArt, code);
      return;
    }
    switch (action) {
      // #69: the basic attack; a fresh movement key stops its run.
      case 'attack':
        event.preventDefault();
        this.pressAttack();
        break;
      case 'moveForward':
      case 'moveBack':
      case 'moveLeft':
      case 'moveRight':
        // #305: aimed by hand one strikes on the move.
        if (!this.crosshairOn) this.endAttack();
        this.stopChase('move');
        break;
      case 'flight':
        this.toggleFlight();
        break;
      case 'jump':
        this.stopChase('jump');
        this.jump();
        break;
      // #87: one evade, on Shift and on its second key.
      case 'dash':
      case 'dodge':
        if (action === 'dodge') event.preventDefault();
        // #305: Alt gives the mouse back; the evade has Shift.
        if (this.crosshairFramed && code.startsWith('Alt')) break;
        this.stopChase('dash');
        this.performEvade();
        break;
      case 'viewLock':
        this.toggleViewLock();
        break;
      case 'interact':
        this.interact();
        break;
      case 'ride':
        this.toggleRide();
        break;
      case 'companion':
        this.companionKey();
        break;
      // #15 action verbs.
      case 'lockOn':
        event.preventDefault();
        this.lockOnPressed();
        break;
      case 'lookAtMark':
        event.preventDefault();
        this.lookPressed();
        break;
      case 'crosshair':
        this.cycleCrosshair();
        break;
      case 'tuning':
        event.preventDefault();
        this.toggleTuning();
        break;
      case 'tuningFlip':
        event.preventDefault();
        this.flipTuning();
        break;
      case 'ultimate':
        event.preventDefault();
        this.stopChase('cast');
        this.castUltimate();
        break;
      case 'sheathe':
        this.toggleSheathe();
        break;
      case 'emote':
        this.toggleEmotes();
        break;
      case 'swapBuild':
        this.swapBuild();
        break;
      case 'map':
        this.cancelAim();
        this.toggleMap();
        break;
      case 'gear':
      case 'inventory':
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
  }

  /** A bound key or mouse button came up. */
  private releaseKey(code: string): void {
    this.keys.delete(code);
    if (this.bindings.usesCode('attack', code)) this.releaseAttack();
    if (this.bindings.usesCode('emote', code)) this.ui.emotes.release();
    if (this.isAimKey(code)) {
      // Skill shot (#31): releasing the art's key casts at the preview. With
      // "toggle charge" a charge art waits for its second press instead.
      const charge = this.chargeState.active && this.chargeState.spell === this.aiming?.spell;
      if (!(this.toggleCharge && charge)) this.commitAim();
      return;
    }
    // #54: in click-cast mode the key never casts or releases; the mouse does.
    if (this.clickCast || this.toggleCharge || !this.chargeState.active || !this.chargeState.spell) return;
    const slotAction = this.pilgrim ? slotActionFor(this.pilgrim.loadout, this.chargeState.spell) : null;
    if (slotAction && this.bindings.usesCode(slotAction, code)) this.releaseCharge();
  }

  /** #63: the action bound to a pointer button, if any, in play. */
  private pressMouseAction(event: PointerEvent): void {
    if (this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const action = this.bindings.action(mouseCode(event.button), event);
    if (action === undefined) return;
    this.ui.wakeHud();
    this.pressAction(action, mouseCode(event.button), event);
  }

  protected setupInput(): void {
    const canvas = this.renderer.domElement;

    const keydown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      this.ui.wakeHud();
      if (this.settingsSheetOpen()) {
        // The settings sheet owns the keyboard (rebinding captures keys).
        return;
      }
      const action = this.bindings.action(event.code, event);
      if (event.code === 'KeyP' && this.options.debugHud && !event.repeat) {
        // ?debug=1 → P: Rapier collider wireframe (#5).
        this.world.togglePhysicsDebug();
        return;
      }
      if (event.code === 'Escape' && this.aiming) {
        // Esc drops a skill-shot aim before it closes anything (#31).
        this.cancelAim();
        event.preventDefault();
        return;
      }
      if (event.code === 'Escape' && this.leaveTalk()) {
        event.preventDefault();
        return;
      }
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
      if (action === 'fullscreen' && this.mode !== 'title' && !event.repeat) {
        event.preventDefault();
        this.inputGuards?.toggleImmersive();
        return;
      }
      // #238: the stats window, while playing and over a panel alike.
      if (action === 'stats') {
        event.preventDefault();
        if (!event.repeat) this.settings.set('graphics.stats', !this.settings.get().graphics.stats);
        return;
      }
      if (this.ui.hasOpenPanel()) {
        if (this.ui.isConfirmOpen()) return;
        // #58: I (Reliquary) and B (Backpack) open the same sheet.
        if (action === 'gear' || action === 'inventory') this.ui.togglePanel('gear');
        else if (action === 'skills') this.ui.togglePanel('skills');
        else if (action === 'mute') this.toggleMute();
        else if (action === 'map' && !event.repeat) this.toggleMap();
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

      if (this.talkKey(event.code, event.repeat)) {
        event.preventDefault();
        return;
      }
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code) ||
        (action !== undefined && event.code.startsWith('F'))
      ) {
        event.preventDefault();
      }
      this.keys.add(event.code);
      this.mouseGesture(false);
      if (event.repeat) return;

      if (this.mode === 'dead') {
        if (event.code === 'Enter' || event.code === 'Space') this.respawn();
        return;
      }
      if (this.mode === 'victory') {
        return;
      }

      this.pressAction(action, event.code, event);
    };


    const keyup = (event: KeyboardEvent): void => this.releaseKey(event.code);

    const onBlur = (): void => {
      this.keys.clear();
      this.releaseAttack();
      this.orbitDragging = false;
      this.cancelAim();
      this.cancelCharge();
      this.cancelCleave();
    };

    const updatePointer = (event: PointerEvent): void => {
      if (this.crosshairOn) return;
      const rect = canvas.getBoundingClientRect();
      this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      this.pointerInside = true;
      this.pointerDirty = true;
    };

    const pointerdown = (event: PointerEvent): void => {
      this.ui.wakeHud();
      // Held through the HUD and past the window's edge, so its release is never lost.
      // While the game holds the mouse there is nothing to capture, and asking throws.
      if (!this.mouse?.on) canvas.setPointerCapture(event.pointerId);
      if (this.mode === 'title' || this.mode === 'dead' || this.mode === 'victory') return;
      if (this.ui.hasOpenPanel()) return;
      if (event.pointerType === 'mouse') this.mouseGesture(true);
      if (event.button === 2 && this.aiming) {
        // Right-click cancels a skill-shot aim instead of orbiting (#31).
        this.cancelAim();
        event.preventDefault();
        return;
      }
      // #63: a bound mouse button (back / forward) fires its action on the press.
      // #97: the right button is never bound: it only turns the camera.
      if (MOUSE_BINDABLE.has(event.button)) {
        this.keys.add(mouseCode(event.button));
        this.pressMouseAction(event);
        return;
      }
      if (event.button === 2) {
        this.orbitDragging = true;
        this.rightDrag = 0;
        this.rightAt = event.timeStamp;
        this.lastPointer.set(event.clientX, event.clientY);
        event.preventDefault();
        return;
      }
      if (event.button === 1) {
        // Middle mouse: lock on / off (#15), or move the lock to the Hollow right under it (#103).
        event.preventDefault();
        updatePointer(event);
        this.lockClick(this.pickEnemy(), this.pickEnemyNearScreen(event.clientX, event.clientY));
        return;
      }
      if (event.button !== 0) return;
      if (this.aiming && this.mode === 'playing') {
        // Left-click confirms the aimed art at the preview (#31); in click-cast
        // mode a charge art starts charging and fires on release (#54).
        updatePointer(event);
        this.lastAimSample = -Infinity;
        this.updatePointerAim();
        this.aimPointerDown();
        return;
      }
      if (this.cleave.armed && this.mode === 'playing') {
        // #55: an armed Cleave owns the left drag (no basic attack under it).
        updatePointer(event);
        this.startCleaveStroke(event);
        return;
      }
      if (this.mode === 'playing') {
        updatePointer(event);
        if (!this.crosshairOn && this.clickInteracts(event)) return;
      }
      if ((this.crosshairOn || !this.clickToMove) && this.mode === 'playing') {
        this.clickAttack();
        return;
      }
      // A click takes over from a held attack key.
      this.endAttack();
      this.attackPress();
      if (this.mode !== 'playing') return;
      updatePointer(event);
      const enemy =
        this.pickEnemy() ?? this.pickEnemyNearScreen(event.clientX, event.clientY);
      if (enemy) {
        this.clickEnemy(enemy, event.timeStamp);
        return;
      }
      this.enemyClickId = -1;
      const ground = this.groundAtPointer();
      if (!ground) return;
      const breakable = this.world.pickDestructible(ground.x, ground.z, 1.15);
      if (breakable) {
        this.clearTarget();
        this.fireHint('breakable', 'Ruin answers ruin. Click timber or stone to strike it.', 3800);
        this.startAttack({ breakable });
        return;
      }
      this.stopChase('ground');
      this.breakTarget = null;
      if (this.flight.active) {
        this.clearTarget();
        this.showPlayerStatus(`WASD STEERS · ${this.keyOf('flight').toUpperCase()} TO LAND`);
        return;
      }
      this.clearTarget();
      this.moveTarget = ground.clone();
      this.moveTarget.y = this.world.heightAt(ground.x, ground.z);
      this.spawnClickRipple(this.moveTarget);
      this.fireHint('walked', 'The meadow answers. Seek the three Halo Stones.', 3600);
    };

    const pointermove = (event: PointerEvent): void => {
      // A second button while one is down comes as a move, not as a press or a release.
      if (event.button >= 0 && event.pointerType === 'mouse') {
        if (event.buttons & BUTTON_BIT[event.button]) pointerdown(event);
        else pointerup(event);
        return;
      }
      if (this.mouse?.on) {
        this.mouseLook(event.movementX, event.movementY);
        return;
      }
      updatePointer(event);
      if (this.cleave.drawing) {
        this.appendCleavePoint(event);
        return;
      }
      if (this.orbitDragging) {
        const dx = event.clientX - this.lastPointer.x;
        const dy = event.clientY - this.lastPointer.y;
        this.rightDrag += Math.abs(dx) + Math.abs(dy);
        this.lastPointer.set(event.clientX, event.clientY);
        this.cameraYaw -= dx * 0.0045 * this.mouseSensitivity;
        if (this.steer) this.steer.yaw -= dx * 0.0045 * this.mouseSensitivity;
        this.cameraInputTimer = 0;
        this.cameraChosen = true;
        this.cameraPitch = clampPitch(this.cameraPitch + dy * 0.0028 * this.mouseSensitivity * (this.invertY ? -1 : 1));
      }
    };

    const pointerup = (event: PointerEvent): void => {
      if (event.type === 'pointercancel') {
        for (const button of MOUSE_BINDABLE) this.releaseKey(mouseCode(button));
        this.releaseAttack();
      } else if (MOUSE_BINDABLE.has(event.button)) {
        this.releaseKey(mouseCode(event.button));
        return;
      }
      if (event.button === 0) {
        this.releaseAttack();
        if (this.aiming) {
          updatePointer(event);
          // The cast flies the preview: the cursor is only looked up again if it
          // or the view moved, not because something drifted under it (Gravity).
          this.raycaster.setFromCamera(this.pointerNDC, this.camera);
          if (this.camera.position.distanceTo(this.aimedFrom) > 0.05 || this.raycaster.ray.direction.distanceTo(this.aimedAlong) > 0.002) {
            this.lastAimSample = -Infinity;
            this.updatePointerAim();
          }
          this.aimPointerUp();
        }
      }
      if (event.button === 2) {
        // #246: a click and not a drag: on an enemy, it marks them.
        const click = this.orbitDragging && this.rightDrag < 6 && event.timeStamp - this.rightAt < 350;
        this.orbitDragging = false;
        if (click && event.type === 'pointerup') {
          updatePointer(event);
          this.rightClick(this.pickEnemy() ?? this.pickEnemyNearScreen(event.clientX, event.clientY));
        }
        return;
      }
      if (this.cleave.drawing && event.pointerId === this.cleave.pointer) {
        if (event.type === 'pointercancel') this.cancelCleaveStroke();
        else if (event.button === 0) this.finishCleaveStroke();
      }
    };

    const pointerleave = (): void => {
      if (!this.orbitDragging && !this.mouse?.on) {
        this.pointerInside = false;
        this.pointerDirty = true;
      }
    };

    const wheel = (event: WheelEvent): void => {
      if (this.ui.hasOpenPanel()) return;
      event.preventDefault();
      // #305: the crosshair has a distance of its own (`CROSSHAIR`).
      if (this.crosshairFramed) return;
      // #229: a lock that turns the view keeps its own distance.
      if (this.lockTarget?.alive && this.cameraFollowsMark) return;
      // #68: zoom. Each notch is a ratio, so steps are fine close up.
      this.cameraDistanceTarget = zoomDistance(this.cameraDistanceTarget, wheelNotches(event.deltaY, event.deltaMode));
      // #249: zooming does not hold up a locked view's turn.
      if (!this.viewLocked) this.cameraInputTimer = 0;
      this.pointerDirty = true;
    };

    const contextmenu = (event: Event): void => event.preventDefault();

    window.addEventListener('keydown', keydown);
    // After the game's own keydown listener: cancels browser shortcuts in play (#32).
    const guards = new InputGuards({
      inRun: () => this.mode !== 'title' && this.pilgrim !== null,
      ownsKeyboard: () => this.mode !== 'title' && !this.ui.hasOpenPanel() && !this.settingsSheetOpen(),
      isBound: (event) => this.bindings.isBoundCode(event.code) || this.bindings.action(event.code, event) !== undefined,
      save: () => this.save(),
      onLocked: () => this.ui.showTutorial('Hold Esc to exit fullscreen.', 4200),
      dev: import.meta.env.DEV,
    });
    guards.immersive = this.settings.get().controls.immersiveFullscreen;
    this.inputGuards = guards;
    const mouse = new MouseCapture(canvas, (on, taken) => this.mouseChanged(on, taken));
    this.mouse = mouse;
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', onBlur);
    const onVisibility = (): void => {
      if (document.hidden) {
        this.keys.clear();
        this.releaseAttack();
        this.cancelAim();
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
      guards.dispose();
      mouse.dispose();
      this.mouse = null;
      this.inputGuards = null;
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

  /**
   * #103 (#70): one click marks a Hollow (its name and health show) and nothing
   * moves; a double click locks on, closes in and keeps attacking.
   */
  private clickEnemy(enemy: Enemy, at: number): void {
    const double = enemy.id === this.enemyClickId && at - this.enemyClickAt <= DOUBLE_CLICK_MS;
    this.enemyClickId = double ? -1 : enemy.id;
    this.enemyClickAt = at;
    if (double) {
      this.setLock(enemy);
      this.startAttack({ enemy });
      return;
    }
    // A lock owns the mark.
    if (this.lockTarget?.alive) return;
    this.selectEnemy(enemy);
    this.markFacingOff = true;
    this.fireHint('mark', 'The Hollow is marked. Double-click it to close in and strike. Skills go where you point.', 3600);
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

  /** Per frame while playing: pointer aim, attack-move chase, skill-shot preview (#31). */
  protected updateAim(dt: number): void {
    this.updatePointerAim();
    this.updateChase(dt);
    this.updateSkillShot(dt);
  }

  protected updatePointerAim(): void {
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
    this.aimedFrom.copy(this.camera.position);
    this.aimedAlong.copy(this.raycaster.ray.direction);
    const hover = this.enemies.raycast(this.raycaster);
    this.hoveredEnemy = hover;
    this.renderer.domElement.classList.toggle('enemy-hover', Boolean(hover));
    if (hover) {
      this.aimMarker.visible = false;
      this.aimPoint = hover.pos.clone();
      this.aimSurface.copy(hover.pos).y += hover.model.height * 0.55;
      this.aimSurfaceOf = this.aimPoint;
      return;
    }
    // #96: the first thing under the cursor, a ledge or a roof included. #107: high on a
    // cliff the line of sight meets no ground behind it; the rock is what is aimed at.
    const first = this.world.physics.raycast(this.raycaster.ray.origin, this.raycaster.ray.direction, 165, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, this.aimSurface);
    const ground = this.groundAlongRay(this.raycaster.ray) ?? (first ? new THREE.Vector3(this.aimSurface.x, this.world.heightAt(this.aimSurface.x, this.aimSurface.z), this.aimSurface.z) : null);
    if (!ground) {
      this.aimMarker.visible = false;
      this.aimPoint = null;
      return;
    }
    this.aimPoint = ground;
    if (!first) this.aimSurface.copy(ground);
    this.aimSurfaceOf = ground;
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
      THREE.MathUtils.clamp(point.x, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x),
      point.y,
      THREE.MathUtils.clamp(point.z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax),
    );
  }

  /**
   * Where a screen ray meets the world (#5): Rapier's `castRay` against the
   * terrain heightfield, scenery, props and debris, so clicks land on rubble
   * and roofs too. Water has no collider; the ray passes to the bed.
   */
  protected groundAlongRay(ray: THREE.Ray): THREE.Vector3 | null {
    if (ray.direction.y > 0.02) return null;
    const hit = this.world.physics.raycast(
      ray.origin,
      ray.direction,
      165,
      LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER | LAYER.DEBRIS,
    );
    // Terrain colliders are rebuilt over a few frames after a reshape (craters,
    // Reset world): march the height field instead so the cursor never loses the ground.
    if (!hit) return this.marchTerrain(ray, 165);
    if (hit.point.y - this.world.heightAt(hit.point.x, hit.point.z) > 2.6) {
      // A canopy or roof high overhead: aim at the ground (and rubble) beneath instead.
      const under = this.world.physics.raycast(ray.origin, ray.direction, 165, LAYER.TERRAIN | LAYER.DEBRIS);
      if (under) hit.point.copy(under.point);
    }
    if (Math.abs(hit.point.x) > 108 || Math.abs(hit.point.z) > 108) return null;
    return hit.point;
  }

  protected marchTerrain(ray: THREE.Ray, far: number): THREE.Vector3 | null {
    const o = ray.origin;
    const d = ray.direction;
    const above = (t: number): number => o.y + d.y * t - this.world.heightAt(o.x + d.x * t, o.z + d.z * t);
    let prev = 0;
    if (above(0) <= 0) return null;
    for (let t = 1; t <= far; t += 1) {
      if (above(t) > 0) {
        prev = t;
        continue;
      }
      let lo = prev;
      let hi = t;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (above(mid) > 0) lo = mid;
        else hi = mid;
      }
      const point = new THREE.Vector3(o.x + d.x * hi, 0, o.z + d.z * hi);
      if (Math.abs(point.x) > 108 || Math.abs(point.z) > 108) return null;
      point.y = this.world.heightAt(point.x, point.z);
      return point;
    }
    return null;
  }

  /** #25: the art an art-slot action casts in the current loadout (null for other actions). */
  protected artForAction(action: string): LoadoutArt | null {
    const slot = slotOfAction(action);
    if (slot < 0) return null;
    return this.pilgrim ? this.pilgrim.loadout[slot] : DEFAULT_LOADOUT[slot];
  }

  /**
   * A key pressed for an art (#25): charge arts hold to charge (or press/press
   * with "toggle charge", #9), Cleave arms its gesture, the rest aim (skill
   * shot, #31) or cast at once (Quick cast).
   */
  protected pressArt(art: Exclude<SpellId, 'bolt'>, code: string): void {
    if (art === 'cleave') {
      this.stopChase('cast');
      this.beginCleave();
      return;
    }
    if (art === 'elsewhere' && this.callStone()) return;
    // #57: another skill key puts an armed Cleave away (like switching aims).
    if (this.cleave.armed && !this.cleave.drawing) this.cancelCleave();
    // Casting an art ends an attack-move chase but keeps the mark (#31).
    this.stopChase('cast');
    if (this.pilgrim?.resting(art)) this.tellResting(art);
    // #83: Reed Storm lasts as long as its key is down, in every cast mode.
    // #97: a guard is timing: it goes up on the press.
    if (art === 'reed' || isGuardSkill(art)) {
      if (this.aiming) this.cancelAim();
      this.castSpell(art);
      return;
    }
    if (this.clickCast) {
      // #54: the key arms the preview; the same key again puts it away. Self
      // arts with nothing to aim or charge fire at once.
      if (this.aiming?.spell === art) {
        if (!this.aiming.charging) this.cancelAim();
        return;
      }
      if (!this.aimableSpell(art) || (AIM_SHAPES[art].shape.kind === 'self' && !isChargeSpell(art))) {
        if (this.aiming) this.cancelAim();
        this.castSpell(art);
        return;
      }
      this.beginAim(art, code);
      return;
    }
    if (isChargeSpell(art)) {
      if (this.toggleCharge && this.chargeState.active && this.chargeState.spell === art) {
        if (this.aiming?.spell === art) this.commitAim();
        else this.releaseCharge();
      } else if (this.skillShotMode) {
        this.beginAim(art, code);
      } else {
        this.beginCharge(art);
      }
      return;
    }
    if (this.skillShotMode && this.aimableSpell(art)) this.beginAim(art, code);
    else this.castSpell(art);
  }

  protected selectEnemy(enemy: Enemy): void {
    this.selectedEnemy = enemy;
    this.markFacingOff = false;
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

  protected enterImmersive(): void {
    this.inputGuards?.enterImmersive();
  }

  private guardsPanelOpen = false;
  private guardsInRun = false;

  /**
   * Per frame (top of `update`): the leave prompt exists only during a run;
   * panels hand the keyboard back; returning to the title leaves fullscreen.
   */
  protected syncInputGuards(): void {
    const guards = this.inputGuards;
    if (!guards) return;
    const inRun = this.mode !== 'title' && this.pilgrim !== null;
    guards.syncLeaveGuard(inRun);
    if (this.guardsInRun && !inRun) guards.exitImmersive();
    this.guardsInRun = inRun;
    const panel = this.ui.hasOpenPanel() || this.settingsSheetOpen();
    if (panel !== this.guardsPanelOpen) {
      this.guardsPanelOpen = panel;
      if (inRun) guards.setPanelOpen(panel);
    }
  }

  /** Input guards for `window.__aurelith.input` (#32). */
  debugInput(): { state: () => ReturnType<InputGuards['state']> | null } {
    return { state: () => this.inputGuards?.state() ?? null };
  }

  /** Hotbar clicks: aimed arts enter aiming and cast on the next left-click (#31). */
  protected castFromUI(spell: SpellId): void {
    if (spell !== 'bolt') this.stopChase('cast');
    if (spell !== 'bolt' && this.skillShotMode && this.aimableSpell(spell) && AIM_SHAPES[spell].shape.kind !== 'self') {
      this.beginAim(spell, null);
      return;
    }
    super.castFromUI(spell);
  }

  /** Create the aim/target marker meshes before the first title frame. */
  protected setupAimMarkers(): void {
    this.trackCasts();
    this.ensureAimPreview();
    const aim = this.createAimMarker();
    this.aimMarker = aim.group;
    this.aimRing = aim.ring;
    const target = this.createTargetMarker();
    this.targetMarker = target.group;
    this.targetRing = target.ring;
    this.targetInner = target.inner;
  }

}
