import { HEROES } from '../game/heroes';
import type { KingBeat } from '../world/kingdom/kingTurn';
import { flushPatches } from '../world/patchTexture';
import type { Trouble } from '../ui/UI';
import type { ShopWish } from '../ui/Shop';
import type { Feeling, Gesture } from '../game/emotes';
import type { Mood } from '../visuals/vrm/VrmFace';
import type { EffectChip } from '../ui/EffectRow';
import { FACE_BEND } from '../visuals/vrm/drawnFace';
import type { Beat, Mark } from '../game/ai/warden';
import type { Attire } from '../game/types';
import { sanitizeDyes } from '../game/attire';
import { type Harness, suitSeen } from '../game/suits';
import { type Gender, keepOwn, type Look, type OutfitId, type OwnHero, PRESETS, sanitizeOwn } from '../game/looks';
import { picturesOf } from '../ui/HeroStage';
import type { ShotPath } from '../game/aimPath';
import type { NamedSteel } from '../visuals/hero/procedural/NamedBlade';
import { FAMILY, type WeaponFamily, type Beside } from '../game/builds';
import { removeEntry, takeMany } from '../game/inventory';
import { CAMERA } from './cameraRig';
import { defaultLoadout, slotActionFor, type UltimateId } from '../game/loadout';
import type { ChargeSpell } from '../game/aimShapes';
import { CUE_IDS } from '../audio/cues';
import { footSurface } from '../audio/matter';
import { stereoSide } from '../audio/spatial';
import { AudioBridge } from './AudioBridge';
import { onTouch } from '../visuals/vfx/touch';
import { hollowKit, prepareHollowKit } from '../visuals/hollow/HollowKit';
import type { AnimeKitData } from '../visuals/hollow/AnimeKit';
import { vrmRigRequested } from '../visuals/vrm/flag';
import { gpuName } from './gpu';
import { Adaptive } from './adaptive';
import { drawFrame, lookFrom, skipUnseen } from './frameMatrices';
import { EMBERWICK } from '../world/village/Emberwick';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { preparePropKit } from '../world/props/PropKit';
import { mood, type MoodId } from '../world/anime/moods';
import { weather } from '../world/weather';
import { measureBeds } from '../audio/Soundscape';
import * as THREE from 'three';
import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { SpellVfx } from '../visuals/Vfx';
import { World } from '../world/World';
import type { VoxelTerrain } from '../world/VoxelTerrain';
import { ContactShadows } from '../visuals/ContactShadows';
import { regionAt } from '../world/regions';
import { KINDS, type CreatureKind } from '../world/creatures/Creatures';
import { waterScene } from '../world/anime/WaterPass';
import { LAYER } from '../physics/Physics';
import type { BreakableTarget, Footing } from '../world/Destruction';
import { EnemyManager, type AiPhase, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  SPELLS,
  createItem,
  itemScore,
} from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { ClassId, HeroId, SaveData, ShrineId, SkillId, SpellId } from '../game/types';
import type { AreaName, Place } from '../ui/map/places';
import { UI, type QuestState } from '../ui/UI';
import { STRINGS } from '../ui/strings';
import { PerfHud } from '../ui/PerfHud';
import type { EventHost } from './worldEvents';
import { createRenderer, renderPixelRatio } from './Renderer';
import { PostFx } from './PostFx';
import { ChargeController } from './ChargeController';
import { CleaveDrawer } from './CleaveDrawer';
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { FeedbackDirector, ProfileName, ImpactProfile } from '../combat/FeedbackDirector';
import type { TrainingDirector } from '../training/TrainingDirector';
import { LocomotionModel } from '../game/Locomotion';
import { AssetLoader } from '../assets/AssetLoader';
import { ASSET_INDEX, type AssetGroup } from '../assets/AssetManifest';
import { SettingsStore } from './settings';
import kingdomTiles from '../world/terrain/kingdomTiles.json';
import type { InputGuards } from './KeyboardCapture';
import { BindingMap, keyLabel, type ActionId } from './bindings';
import type { Afterimages } from '../visuals/Afterimages';
import { aimPeek } from '../visuals/peek';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';

const _faceAt = new THREE.Vector3();
const _faceHero = new THREE.Vector3();

/** #224: a breaking, a ringing head, a chain drawn tight. */
const TROUBLE_SOUND: Record<Trouble, readonly [string, number]> = { interrupted: ['ward_crack', 0.8], stunned: ['toll_ring', 0.6], rooted: ['chains_yank', 0.6] };

/**
 * Game state, services, construction, perf/debug primitives and save helpers.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class GameBase {
  protected container!: HTMLElement;
  protected renderer!: THREE.WebGLRenderer;
  protected scene!: THREE.Scene;
  protected camera!: THREE.PerspectiveCamera;
  protected postFx!: PostFx;
  protected timer = new THREE.Timer();
  protected elapsed = 0;
  protected mode: GameMode = 'title';
  protected started = false;
  protected readyShown = false;

  protected world!: World;
  protected mage!: Mage;
  protected mageLod!: DetailLod;
  protected vfx!: SpellVfx;
  protected audio!: AudioDirector;
  protected enemies!: EnemyManager;
  /** #19: soft blobs under the hero and the Hollow. */
  protected contactShadows!: ContactShadows;
  protected ui!: UI;
  protected pilgrim: Pilgrim | null = null;
  protected audioBridge!: AudioBridge;
  /** #17: the charge ratio of the last released charged art (read by its cast cue). */
  protected lastChargeRatio = 0;

  protected playerPos = new THREE.Vector3();
  protected playerFacing = Math.PI;
  protected playerSpeed = 0;
  protected castTimer = 0;
  protected castKind: 'bolt' | 'nova' | 'beam' | 'heal' = 'bolt';
  protected readonly chargeState = new ChargeController();
  protected readonly cleave = new CleaveDrawer();
  protected cleaveCanvas!: HTMLCanvasElement;
  protected cleaveCtx: CanvasRenderingContext2D | null = null;
  protected tidalTimer = 0;
  protected readonly flight = new FlightController();
  protected flightAmount = 0;
  protected flightBank = 0;
  protected flightPitch = 0;
  protected flightSpeed = 0;
  protected flightBoosting = false;
  protected flightCameraPull = 0;
  protected flightCameraRoll = 0;
  protected flightEmit = 0;
  protected hurtTimer = 0;
  protected moveTarget: THREE.Vector3 | null = null;
  protected selectedEnemy: Enemy | null = null;
  /** #69: an attack at the cursor turned the body away from the mark; it stays turned. */
  protected markFacingOff = false;
  protected breakTarget: BreakableTarget | null = null;
  protected activeShrine: ShrineId | null = null;
  protected bossSpawned = false;
  /** Emberwick's Hollow raid (#24): once per journey on arrival; `won` offers the restoration. */
  protected raid: { state: 'idle' | 'active' | 'won'; alarm: number } = { state: 'idle', alarm: 0 };
  protected victoryTimer = 0;
  protected victoryShown = false;
  protected lastBossClear = 0;

  protected keys = new Set<string>();
  protected pointerNDC = new THREE.Vector2(0, 0);
  protected pointerInside = false;
  protected pointerDirty = false;
  protected lastAimSample = -1;
  protected aimPoint: THREE.Vector3 | null = null;
  protected hoveredEnemy: Enemy | null = null;
  protected raycaster = new THREE.Raycaster();
  protected orbitDragging = false;
  protected lastPointer = new THREE.Vector2();
  protected cameraYaw = 0;
  protected cameraPitch: number = CAMERA.defaultPitch;
  /** #68: the player has dragged the view; click-to-move stops re-centring it. */
  protected cameraChosen = false;
  /** #68: seconds the close-up stays eased back after an attack, cast or lock. */
  protected cameraEngaged = 0;
  /** #68: how much of the boom a wall is taking, m. */
  protected cameraBlocked = 0;
  /** #68: the head over the feet, smoothed (the close-up looks there). */
  protected readonly cameraHead = new THREE.Vector3(0, CAMERA.headHeight, 0);
  protected cameraDistance = 9.8;
  protected cameraDistanceTarget = 9.8;
  protected cameraLookTarget = new THREE.Vector3();
  protected cameraLead = new THREE.Vector3();
  protected cameraLeadTarget = new THREE.Vector3();
  protected aimMarkerTarget = new THREE.Vector3();
  protected aimMarkerPlaced = false;
  protected dash: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; keepFacing?: boolean; style?: 'flicker' | 'roll' | 'smoke'; quiet?: boolean; /** #83: at one speed, and the running action poses the body. */ skill?: boolean; /** #255: posts, fences and crates do not stop it. */ through?: boolean; /** #255: the way over the ground, found when it began (`CharacterMover.trace`). */ way?: Float32Array } | null = null;
  /** #15 lock-on: the camera frames the hero and this point (null: free camera). */
  protected lockFocus: THREE.Vector3 | null = null;
  protected lockPull = 0;
  /** #178: the camera and the body stay with the marked enemy (a setting, off by default). */
  protected cameraFollowsMark = false;
  /** #246: the view stays behind the hero as they turn, with no enemy marked. */
  protected viewLocked = false;
  /**
   * #249: a dash swings a locked view round. The keys held then go on meaning the way they meant (`yaw`), or the hero would turn
   * back on the spot; the next press reads the new view.
   */
  protected steer: { yaw: number; keys: number } | null = null;
  /** #249: the distance that comes back when the locked view is let go, m. */
  protected ownDistance = 9.8;
  /** #178: seconds left of a look at the mark, asked for with one key. */
  protected lookLeft = 0;
  /** #152: a giant stands near: 0–1, how much the camera gives way to hold all of it. */
  protected giantPull = 0;
  protected dashEmit = 0;
  protected dashColor = 0x9ff6e7;
  protected dashCooldown = 0;
  protected jumpOffset = 0;
  protected jumpVelocity = 0;
  protected airborne = false;
  /** #163: arms spread on the wind, sinking slowly. */
  protected gliding = false;
  /** Ground locomotion model (#11): velocity, heading, gait, pivot. */
  protected readonly loco = new LocomotionModel();
  /** Absolute height while airborne; `jumpOffset` is derived from it. */
  protected airY = 0;
  protected jumpWindup = 0;
  protected jumpBuffer = 0;
  protected coyoteTimer = 0;
  protected jumpCut = false;
  protected jumpCutAllowed = false;
  /** #64: air jumps spent since the last landing. */
  protected airJumpsUsed = 0;
  /** #64: the double jump's flip progress 0–1, or −1 when not flipping. */
  protected airFlip = -1;
  protected sprintHold = 0;
  protected groundGrade = 0;
  protected landSquash = 0;
  protected landSquashVelocity = 0;
  protected bodyPitch = 0;
  protected bodyRoll = 0;
  protected afterimages: Afterimages | null = null;
  protected dashGhostTimer = 0;
  /** Camera smoothing state (#11). */
  protected readonly cameraBase = new THREE.Vector3();
  protected readonly cameraBaseVelocity = new THREE.Vector3();
  protected readonly cameraLookVelocity = new THREE.Vector3();
  protected cameraFollowLive = false;
  protected cameraInputTimer = 0;
  protected cameraRecenter = true;
  /** Player settings (#9) and the rebindable action table built from them. */
  protected readonly settings = new SettingsStore();
  protected readonly bindings = new BindingMap(this.settings.get().controls.bindings);

  /** #57: the key label of an action as currently bound (for hints and tutorials). */
  private readonly footingSpot: Footing = { x: 0, y: 0, z: 0 };

  /** Which of the four ways are held. */
  protected waysHeld(): number {
    return (this.held('moveForward') ? 1 : 0) | (this.held('moveBack') ? 2 : 0) | (this.held('moveRight') ? 4 : 0) | (this.held('moveLeft') ? 8 : 0);
  }

  /** #249: a distance the player chose, or the usual one; a locked view keeps its own and has this one back later. */
  protected settleDistance(own: number): void {
    this.ownDistance = own;
    this.cameraDistanceTarget = this.viewLocked ? CAMERA.viewLocked : own;
  }

  /**
   * Where the hero stands now: projectiles, beams and slashes pass it as
   * `spare` so they never dig out the ground under the hero's feet.
   */
  protected footing(): Footing {
    this.footingSpot.x = this.playerPos.x;
    this.footingSpot.y = this.playerPos.y;
    this.footingSpot.z = this.playerPos.z;
    return this.footingSpot;
  }

  protected keyOf(action: ActionId): string {
    const code = this.bindings.codes(action)[0];
    return code ? keyLabel(code) : '?';
  }

  protected keysOf(...actions: ActionId[]): string {
    return actions.map((action) => this.keyOf(action)).join(' ');
  }

  /** #57: the key of the loadout slot holding `art`, or a phrase when it is not slotted. */
  protected artKeyOf(art: SpellId): string {
    const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, art) : null;
    return action ? this.keyOf(action) : 'its slot key';
  }
  protected toggleCharge = false;
  protected mouseSensitivity = 1;
  protected invertY = false;
  /** Left click walks and marks (as before #228) instead of attacking. */
  protected clickToMove = false;
  /** Settings → Controls → Cast mode (#31): aim on press / cast on release, or the old cast-on-press. */
  protected castMode: 'click' | 'skillshot' | 'quick' = 'click';
  /**
   * The committed skill-shot point (#31). While set, `getAimTarget` returns it
   * and the casts ignore the marked Hollow, so the art lands on the preview.
   */
  protected skillShotPoint: THREE.Vector3 | null = null;
  /** #96: the previewed flight of the committed shot: the cast flies exactly it. */
  protected skillShotPath: ShotPath | null = null;
  /** #96: the 3D point under the cursor, valid while `aimPoint` is the vector it was taken for. */
  protected readonly aimSurface = new THREE.Vector3();
  protected aimSurfaceOf: THREE.Vector3 | null = null;
  /** True while a skill-shot cast's delayed release runs (Hollow Purple ignores the mark). */
  protected castAimed = false;

  /**
   * #178: a marked Hollow never aims a skill; the cursor does. Only with no cursor at
   * all (it left the window) does an art fall back on the mark.
   */
  protected uncursored(): Enemy | null {
    return !this.aimPoint && this.selectedEnemy?.alive ? this.selectedEnemy : null;
  }
  /** Context menu, key capture, immersive fullscreen and the leave prompt (#32). */
  protected inputGuards: InputGuards | null = null;
  protected cameraSmoothing = 1;
  protected shakeScale = 1;
  protected baseFov = 55;
  protected defaultCameraDistance = 9.8;
  protected impactIntensity = 1;
  protected renderScale = 1;
  protected adaptiveResolution = true;
  protected fpsCap = 0;
  protected lastPresent = 0;
  /** Impact-frame modes actually played (harness check for Reduce flashing). */
  protected impactLog: string[] = [];
  protected hitstop = 0;
  protected fovKick = 0;
  protected rollKick = 0;

  protected frameSamples = 0;
  protected frameAccumulator = 0;
  protected qualityScale = window.matchMedia?.('(pointer: coarse)')?.matches ? 0.9 : 1;
  protected qualityCooldown = 0;
  protected qualityWarmup = 0;
  protected introFromPos = new THREE.Vector3();
  protected introFromLook = new THREE.Vector3();
  protected introTime = 0;
  protected combatTimer = 0;
  protected inCombat = false;
  protected currentMood: 'explore' | 'combat' | 'boss' | 'victory' = 'explore';
  protected shakeAmount = 0;
  protected shakeTime = 0;
  protected shakeTimer = 0;
  protected trauma = 0;
  protected readonly kickOffset = new THREE.Vector3();
  protected readonly kickVelocity = new THREE.Vector3();
  protected heroFreeze = 0;
  protected strikeQueue: PendingStrike[] = [];
  protected pendingBeams: PendingBeam[] = [];
  protected pendingNovas: PendingNova[] = [];
  protected pendingArts: PendingArt[] = [];
  protected clickRipples: ClickRipple[] = [];
  protected hintSet = new Set<string>();
  protected aimMarker!: THREE.Group;
  protected aimRing!: THREE.Mesh;
  protected targetMarker!: THREE.Group;
  protected targetRing!: THREE.Mesh;
  protected targetInner!: THREE.Mesh;
  protected lastInteractLabel = '';
  protected lastAlpha = 1;
  /** The light set (zone, shadows) the scene's programs were last compiled for (#45). */
  private warmedLights = -1;
  /** #27: hidden Hollow bodies (alive + dying) that keep their programs compiled. */
  private warmBodies: { show: (visible: boolean) => void; dispose: () => void } | null = null;
  protected saveAccumulator = 0;
  protected panelPaused = false;
  protected uiBossVisible = false;
  protected preferredMuted = false;
  protected disposers: (() => void)[] = [];
  protected destroyed = false;

  protected options!: GameOptions;
  /** External assets (#4): GLTF/KTX2/HDR/audio with procedural fallbacks. */
  protected assets!: AssetLoader;
  /** Training Grounds (#7): created on first use, active during training runs. */
  protected training: TrainingDirector | null = null;
  /** True while the run takes place in the Training Grounds zone. */
  protected trainingRun = false;
  /** Training rule: hits register but deal no damage to the hero. */
  protected godMode = false;
  readonly events = new TypedEventBus<CombatEventMap>();
  readonly scheduler = new CombatScheduler();
  protected feedback!: FeedbackDirector;
  protected debugHitCount = 0;
  protected debugHitLog: Array<{
    source: string;
    weight: HitWeight;
    amount: number;
    crit: boolean;
    dir: { x: number; y: number; z: number };
    point: { x: number; y: number; z: number };
  }> = [];
  protected timeScale = 1;
  protected debugPaused = false;
  protected debugPendingSteps = 0;
  protected debugStepHz = 60;
  protected debugStepWaiters: Array<() => void> = [];
  protected debugNeedsRender = true;
  /** False while a `step(n, { render: false })` batch runs. */
  protected debugRenderSteps = true;
  protected cameraOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  protected frameTimes: number[] = [];
  protected lastFrameMs = 0;
  protected lastDrawCalls = 0;
  protected lastTriangles = 0;
  protected perfHud: PerfHud | null = null;
  protected perfPaintAccumulator = 0;

  protected initBase(container: HTMLElement, options: GameOptions = {}): void {
    if (this.initFighter()) return;
    this.options = options;
    this.container = container;
    this.timer.connect(document);
    const canvasHost = container;

    this.renderer = createRenderer(canvasHost);
    this.assets = new AssetLoader(this.renderer);
    this.cleaveCanvas = document.getElementById('cleave-overlay') as HTMLCanvasElement;
    this.cleaveCtx = this.cleaveCanvas?.getContext('2d') ?? null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8cbdd2);
    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.12,
      2600,
    );
    this.camera.position.set(0, 7, 26);

    this.postFx = new PostFx(
      this.renderer,
      this.scene,
      this.camera,
      window.innerWidth,
      window.innerHeight,
    );

    // #139: other showers every session, the same ones with a seed.
    weather.seed = this.options.seed ?? Math.floor(Math.random() * 1e9);
    this.world = new World(this.scene, this.renderer);
    this.world.setViewCamera(this.camera);
    this.mage = new Mage(this.scene);
    this.contactShadows = new ContactShadows();
    this.scene.add(this.contactShadows.mesh);
    this.disposers.push(() => this.contactShadows.dispose());
    this.mage.staffOrb.userData.noLod = true;
    this.mage.root.rotation.order = 'YXZ';
    this.mageLod = new DetailLod(this.mage.root, 0.09);
    pruneShadowCasters(this.mage.root, 60);
    this.vfx = new SpellVfx(this.scene);
    onTouch((x, y, z, r) => this.world.grass.touch(x, y, z, r));
    this.disposers.push(() => onTouch(null));
    this.vfx.kit.onDistort = (x, y, z, strength) => this.postFx.shockWave(x, y, z, strength);
    this.postFx.matter.matter.add(this.vfx.matter.group);
    this.postFx.matterLoad = () => this.vfx.matter.active;
    this.vfx.matter.groundAt = this.vfx.arrows.groundAt = (x, z) => this.world.heightAt(x, z);
    const behind = new THREE.Vector3();
    const met = new THREE.Vector3();
    // #109: is the wall, tree or ground an arrow went into still there?
    this.vfx.arrows.stands = (point, dir) => this.world.physics.raycast(behind.copy(point).addScaledVector(dir, -0.7), dir, 1.3, LAYER.TERRAIN | LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, met) !== null;
    this.audio = new AudioDirector();

    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);

    this.world.crowd = (into) => {
      for (const e of this.enemies.all) if (e.alive && e.airHeight < 0.3) into.push(e.pos);
    };
    this.world.standers = () => this.enemies.all.filter((e) => e.alive).map((e) => e.pos);
    this.enemies = new EnemyManager(this.scene, this.world, this.vfx, {
      onPlayerHit: (amount, heavy, source, attacker) => this.onPlayerHit(amount, heavy, source, attacker),
      onNearMiss: (source, radius) => this.onNearMiss(source, radius),
      onWindup: (enemy) => this.audioBridge?.tell(enemy.pos),
      onBossBeat: (enemy, beat, x, z, yaw) => this.onBossBeat(enemy, beat, x, z, yaw),
      onBossStep: (enemy, x, z, haste) => this.onBossStep(enemy, x, z, haste),
      onBossMark: (mark) => this.onBossMark(mark),
      onEnemyDamaged: (enemy, amount, crit) => this.onEnemyDamaged(enemy, amount, crit),
      onEnemyDeath: (enemy) => this.onEnemyDeath(enemy),
      onGroupCleared: (groupId) => this.onGroupCleared(groupId),
      onStatus: (enemy, text) => this.showEnemyStatus(enemy, text),
      onSoulArrive: (enemy) => this.onSoulArrive(enemy),
      onWallSplat: () => this.impactFrame('hit', '#ffd27a'),
    });

    // #17: combat bus → positional audio cues.
    this.audioBridge = new AudioBridge({
      audio: this.audio,
      events: this.events,
      camera: this.camera,
      playerPos: this.playerPos,
      surroundings: () => this.world.surroundings(this.playerPos.x, this.playerPos.z),
      dragon: () => this.world.dragon,
      classId: () => this.pilgrim?.classId ?? 'mage',
      weapon: () => this.pilgrim?.family,
      takeChargeRatio: () => {
        const r = this.lastChargeRatio;
        this.lastChargeRatio = 0;
        return r;
      },
    });
    this.disposers.push(() => this.audioBridge.dispose());
    let lastStep = 0;
    this.mage.onFootPlant = (_side, at) => {
      const now = performance.now();
      if (now - lastStep < 140 || this.mode !== 'playing') return;
      lastStep = now;
      if (this.footInWater(at)) {
        this.audio.cue('step:water', { at, gain: this.playerSpeed > 6 ? 1.25 : 0.9 });
        return;
      }
      const surface = footSurface(this.world.groundMatter(at.x, at.z, this.playerPos.y));
      this.audio.cue(`step:${surface}`, { at, gain: this.playerSpeed > 6 ? 1.25 : 0.9 });
    };

    this.ui = new UI({
      // Title buttons are user gestures: enter immersive fullscreen there (#32).
      onWeaponChosen: (weapon, heroId, sandbox, own) => {
        this.enterImmersive();
        this.startNewJourney(weapon, heroId, sandbox, own);
      },
      onContinue: () => {
        this.enterImmersive();
        this.continueJourney();
      },
      onTraining: (heroId, own) => {
        this.enterImmersive();
        this.startTraining({ hero: heroId, own });
      },
      onSpell: (spell) => this.castFromUI(spell),
      canSwapSkills: () => this.canSwapSkills(),
      onGesture: (gesture) => this.gesture(gesture),
      onFeeling: (feeling) => this.feel(feeling),
      onInteract: () => this.interact(),
      onAnswer: (i, pick) => this.answerTalk(i, pick),
      onRespawn: () => this.respawn(),
      onVictoryContinue: () => this.continueAfterVictory(),
      onToggleMute: () => this.toggleMute(),
      onDash: () => void this.performEvade(),
      onUltimatePress: () => this.pressUltimate(),
      onJump: () => this.jump(),
      onPanelOpened: () => this.onPanelOpened(),
      onMapRequest: () => this.toggleMap(),
      onTravel: (place) => this.travelTo(place),
      onPanelClosed: () => this.onPanelClosed(),
      onReturnToTitle: () => this.returnToTitle(),
      onAutoEquipChanged: (value) => this.setAutoEquip(value),
      onCompanion: (what, i, name) => this.tellCompanion(what, i, name),
      onAttire: (attire, dye) => void this.wearAttire(attire, dye),
      onNamedBlade: (on) => void this.wearNamedBlade(on),
      onHarness: () => {
        void this.wearHarness();
        this.save();
      },
      heroAssets: () => this.assets,
      onOwnHero: (own) => void this.becomeOwn(own),
      onOutfit: (outfit) => void this.wearOutfit(outfit),
      onEquipItem: (itemId) => this.equipItem(itemId),
      onDiscardItem: (itemId) => this.discardItem(itemId),
      onUseItem: (uid) => this.useItem(uid),
      onSortBag: () => this.sortBag(),
      onShop: (wish) => this.shopWish(wish),
      shopGift: () => this.shopGift(),
      onUnlockSkill: (skillId) => this.unlockSkill(skillId),
      onLoadout: (slot, art) => {
        this.setLoadoutSlot(slot, art);
      },
      onUltimate: (id) => this.setUltimateChoice(id),
      onWield: (family) => {
        this.wieldWeapon(family);
      },
      onSecond: (family) => {
        this.carrySecond(family);
      },
      onUnequip: (slot) => this.unequipItem(slot),
      onSwapBuild: () => this.swapBuild(),
      onArmoury: (key) => this.wearArmoury(key),
    });
    this.ui.attachMinimap(this.world.locations);

    this.setupResize();
    if (this.options.seed !== undefined) setSeed(this.options.seed);
    this.preferredMuted = Boolean(this.options.muted);
    if (this.options.quality) {
      this.qualityScale =
        this.options.quality === 'low' ? 0.72 : this.options.quality === 'med' ? 0.86 : 1;
    }
    try {
      this.cameraRecenter = localStorage.getItem('aurelith.camera.recenter') !== '0';
    } catch {
      /* storage may be unavailable */
    }

    this.applyQualityScale();
  }

  /** #82: a rival joins the player's scene, world and sounds instead of building a game of its own. */
  protected initFighter(): boolean {
    return false;
  }

  private animeKit: AnimeKitData | null = null;
  private folkSheets: ((small: boolean) => void) | null = null;
  private smallSheets = false;

  /** #277: smaller sheets for the townspeople, now or once their chunk is there. */
  protected sizeFolk(small: boolean): void {
    this.smallSheets = small;
    this.folkSheets?.(small);
  }

  /** three-vrm comes with the first anime body, never in the main chunk. */
  private async loadAnimeHollows(): Promise<AnimeKitData | null> {
    const [{ prepareAnimeKit, setSmallSheets }, { AnimeHollow }] = await Promise.all([import('../visuals/hollow/AnimeKit'), import('../visuals/hollow/AnimeHollow')]);
    this.folkSheets = setSmallSheets;
    setSmallSheets(this.smallSheets);
    const [kit, warden, { WardenBody }] = await Promise.all([prepareAnimeKit(this.assets), this.assets.load<GLTF>('boss-warden'), import('../visuals/boss/WardenBody')]);
    this.animeKit = kit;
    if (!kit) return null;
    this.enemies.animeBody = (kind, seed) => {
      if (kind === 'warden' && warden) return new WardenBody(this.scene, warden);
      // Two of the walking dead: a man and a woman.
      const template = kit.templates[kind === 'husk' && seed % 2 === 1 ? 'huskf' : kind] ?? kit.templates[kind];
      return template ? new AnimeHollow(this.scene, template, seed) : null;
    };
    const folk = (id: number): InstanceType<typeof AnimeHollow> | null => {
      const template = kit.templates[(['man', 'woman', 'man2', 'woman2'] as const)[id % 4]];
      return template ? new AnimeHollow(this.scene, template, id + 1) : null;
    };
    this.world.villagers.adopt(folk);
    // By their names in `FOLK`: Maren, Tobin, Ysolde, Corin, Hale, Wren, Oswin, Lys.
    this.world.townsfolk.adopt((id) => folk([1, 0, 3, 2, 4, 5, 6, 7][id]));
    return kit;
  }

  /**
   * #274: Caldrath stands two kilometres from where everybody starts. It is unpacked behind the title, its programs
   * are built beside the game, and only then does it join the picture. Asked twice, it is raised once.
   */
  raiseCaldrath(): Promise<void> {
    return (this.caldrath ??= (async () => {
      const land = await this.world.raiseKingdom(kingdomTiles);
      const files: Array<GLTF | null> = [];
      // One after another: each is unpacked in a piece.
      for (const part of ['', '-castle', '-hall', '-market', '-way', '-harbour', '-dragon']) {
        const id = `world-caldrath${part}`;
        files.push(id in ASSET_INDEX ? await this.assets.load<GLTF>(id) : null);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const dragon = files.pop() ?? null;
      const group = this.world.raiseCapital(files, dragon);
      this.world.onRoyalGate((at, what) => {
        // #282: bolt and hinges, then oak on oak.
        if (what === 'shut') this.audio.cue('strike:wood:force', { at, gain: 0.5 });
        else this.audio.cue('destroy:creak', { at, gain: what === 'open' ? 0.5 : 0.35 });
        if (what !== 'close') this.audio.cue('thud:heavy', { at, gain: what === 'shut' ? 0.9 : 0.55, aside: true });
      });
      const previous = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.postFx.composer.inputBuffer);
      const built = [land, this.world.kingdom, group].flatMap((part) => (part ? [this.renderer.compileAsync(part, this.camera, this.scene)] : []));
      this.renderer.setRenderTarget(previous);
      await Promise.all(built).catch(() => undefined);
      this.world.showCapital();
      this.ui.surveyKingdom();
    })());
  }

  private caldrath: Promise<void> | null = null;

  /** #286: what lies behind the kingdom's doors, once somebody comes near it; the doors stay shut until it is there. */
  private async furnishCaldrath(): Promise<void> {
    const { rooms } = this.world;
    if (!rooms || !('world-caldrath-rooms' in ASSET_INDEX)) return;
    rooms.onDoor = (at, open) => this.audio.cue('strike:wood:force', { at, gain: open ? 0.16 : 0.24 });
    await this.world.furnishCapital(await this.assets.load<GLTF>('world-caldrath-rooms').catch(() => null), (group) => this.buildAhead(group));
    // #295: the suits on their stands come last; nobody waits for them.
    const { armourStands } = await import('../world/kingdom/armourStand');
    for (const { room, group } of await armourStands(this.assets)) {
      await this.buildAhead(group);
      rooms.place(room, group);
    }
  }

  /** #299: the glen of Amberfall, once somebody comes near the wood. */
  protected async raiseAmberfall(): Promise<void> {
    const gltf = await this.assets.load<GLTF>('world-amberfall').catch(() => null);
    const group = gltf && this.world.raiseAmberfall(gltf, import.meta.env.BASE_URL ?? '/');
    if (!group) return;
    await this.buildAhead(group);
    this.world.showAmberfall();
  }

  /** #266: Caldrath's people come when somebody comes to the kingdom, one kind after another. */
  protected async peopleCaldrath(): Promise<void> {
    void this.furnishCaldrath();
    if (!this.animeKit) return;
    const [{ prepareFolk, CALDRATH_FOLK }, { Crowd }] = await Promise.all([import('../visuals/hollow/AnimeKit'), import('../world/kingdom/Crowd')]);
    const kit = this.animeKit;
    const crowd = this.world.peopleCaldrath((people, ground) => new Crowd(people, ground, kit));
    // Each kind takes a frame or two: with room between them nobody on the way there sees it.
    const rest = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));
    for (const who of ['man', 'woman', 'man2', 'woman2'] as const) {
      await crowd.dress(who);
      await rest();
    }
    for (const who of CALDRATH_FOLK) {
      await prepareFolk(this.assets, [who]);
      await rest();
      await crowd.dress(who);
      await rest();
    }
    // #283: and the knights get their real armour. Without its files they stay as painted.
    const [{ loadSuit }, { RANK_SUITS }] = await Promise.all([import('../visuals/armour/suits'), import('../visuals/hollow/knightSuit')]);
    for (const rank of ['grey', 'blue', 'purple', 'red'] as const) {
      const model = await loadSuit(this.assets, RANK_SUITS[rank]);
      const ahead = model && crowd.arm(rank, model);
      if (ahead) await this.buildAhead(ahead.group);
      ahead?.ready();
      await rest();
    }
  }

  /** #276: Darius, once somebody comes near his city: out of the picture until his programs are built. */
  protected async raiseKing(): Promise<void> {
    if (!('vrm-king' in ASSET_INDEX) || !vrmRigRequested()) return;
    const [{ loadKing }, { KingBody }, sword, armour] = await Promise.all([import('../visuals/vrm'), import('../world/kingdom/KingBody'), this.assets.load<GLTF>('weapon-kingsword'), import('../visuals/armour/suits').then(({ loadSuit }) => loadSuit(this.assets, 'king')).catch(() => null)]);
    const rig = await loadKing(this.assets).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const king = rig && this.world.makeKing((castle, ground, dragon, physics) => new KingBody(rig, sword, armour, castle, ground, dragon, physics));
    if (!king || !this.pilgrim) return;
    king.host = {
      memory: () => this.pilgrim?.king ?? null,
      knows: () => this.known(),
      parted: () => this.save(),
      beat: (beat, at) => this.kingBeat(beat, at),
    };
    await this.buildAhead(king.group);
    this.world.enthrone(king);
    // His advisor comes after him, when the frame has had room.
    const [{ Advisor }, body] = await Promise.all([import('../world/kingdom/Advisor'), loadKing(this.assets, 'sebastian').catch(() => null)]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const advisor = body && this.world.makeAdvisor((castle, physics) => new Advisor(body, castle, physics));
    if (!advisor) return;
    await this.buildAhead(advisor.group);
    this.world.attend(advisor);
  }

  /** #285: the smith at his forge, once somebody comes near the market. */
  protected async raiseSmith(): Promise<void> {
    if (!('vrm-smith' in ASSET_INDEX) || !vrmRigRequested()) return;
    const [{ loadKing }, { SmithBody }, { forTheSmith, thingOf }, { dayOf }] = await Promise.all([import('../visuals/vrm'), import('../world/kingdom/SmithBody'), import('../world/kingdom/smithTalk'), import('../game/friends')]);
    const rig = await loadKing(this.assets, 'smith').catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const smith = rig && this.world.makeSmith((shop, physics) => new SmithBody(rig, shop, physics));
    if (!smith) return;
    const offered = (): ReturnType<typeof forTheSmith> => {
      const { pilgrim } = this;
      // Nothing that one of the two builds or the second hand counts on.
      return pilgrim ? forTheSmith(pilgrim.bag, (id, family) => family === pilgrim.second || pilgrim.builds.some((b) => b && Object.values(b.items).includes(id))) : [];
    };
    smith.host = {
      memory: () => this.pilgrim?.friend('smith') ?? null,
      knows: () => ({ ...this.known(), king: this.pilgrim?.king.step ?? 0 }),
      offered,
      give: (id) => {
        const { pilgrim } = this;
        const one = offered().find((o) => o.id === id);
        if (!pilgrim || !one) return false;
        const thing = thingOf(one.kind);
        if (!(thing ? takeMany(pilgrim.bag, thing, 1) : removeEntry(pilgrim.bag, id))) return false;
        pilgrim.bagChanged();
        this.audio.pickup(1);
        this.ui.refreshPanels();
        return true;
      },
      steel: () => this.namedSteel(),
      bestow: () => {
        const { pilgrim } = this;
        if (!pilgrim || pilgrim.namedBlade !== null) return;
        this.audio.pickup(3);
        this.ui.toast('legendary', 'A GIFT', `Borin’s blade, “${this.known().name}”`, FAMILY[pilgrim.family].blade ? 'You carry it from now on. It is as strong as you are. In your backpack you can put it away.' : 'It shows whenever you carry a longsword or a katana. In your backpack you can put it away.', 7000);
        void this.wearNamedBlade(true);
      },
      day: () => dayOf(this.pilgrim?.playTime ?? 0),
      parted: () => this.save(),
      sound: (what, at) => void this.audio.cue(`smith:${what}`, { at, gain: what === 'strike' ? 0.55 + 0.2 * Math.random() : 0.7 }),
    };
    await this.buildAhead(smith.group);
    this.world.employ(smith);
  }

  /** #285: the smith's sword with the hero's name on it; made anew when the name has changed. */
  private steel: NamedSteel | null = null;
  private async namedSteel(): Promise<NamedSteel | null> {
    const [{ NamedSteel, NAMED_FILES }, { readModel }] = await Promise.all([import('../visuals/hero/procedural/NamedBlade'), import('../visuals/hero/procedural/WeaponModels')]);
    const [longsword, katana] = await Promise.all([NAMED_FILES.longsword, NAMED_FILES.katana].map(async (id) => {
      const file = await this.assets.load<GLTF>(`weapon-${id}`);
      return file ? readModel(file.scene, id) : null;
    }));
    if (!longsword && !katana) return null;
    const { name } = this.known();
    if (this.steel?.name !== name) {
      const last = this.steel;
      this.steel = new NamedSteel(name, { ...(longsword && { longsword }), ...(katana && { katana }) });
      if (last) {
        this.mage.setNamedBlade(null);
        last.dispose();
      }
    }
    return this.steel;
  }

  /** Put it on or away, or (without a word) wear it as the save says. How it looks only. */
  async wearNamedBlade(on?: boolean): Promise<void> {
    if (on !== undefined && this.pilgrim) {
      this.pilgrim.namedBlade = on;
      this.save();
      this.ui.setPilgrim(this.pilgrim);
    }
    const steel = this.pilgrim?.namedBlade ? await this.namedSteel() : null;
    this.mage.setNamedBlade(this.pilgrim?.namedBlade ? steel : null);
    this.debugNeedsRender = true;
  }

  /** What people who know the hero know of them without being told. */
  private known(): { name: string; stones: number; warden: boolean; family: WeaponFamily } {
    const { pilgrim } = this;
    return { name: pilgrim?.own?.name || HEROES[pilgrim?.heroId ?? 'seraphine'].name, stones: Object.values(pilgrim?.litShrines ?? {}).filter(Boolean).length, warden: pilgrim?.bossDefeated ?? false, family: pilgrim?.family ?? 'katana' };
  }

  /** The camera trembles (`CameraDirector`). */
  protected addTrauma(_amount: number): void {}

  /** #281: how it sounds when he turns grave: the world falls quiet, air is drawn in, and the flame breaks out. */
  private kingBeat(beat: KingBeat, at: THREE.Vector3): void {
    if (beat === 'hush') this.audio.duck(-26, 2.1, 1.6);
    else if (beat === 'inhale') {
      this.audio.cue('glide_breath', { at, gain: 0.9 });
      const { dragon } = this.world;
      if (dragon?.roused && dragon.home) this.audio.cue('dragon:growl', { at: dragon.headOf(new THREE.Vector3()), gain: 1 });
    } else {
      this.audio.cue('warden:fire', { at, gain: 0.75 });
      this.addTrauma(0.42);
    }
  }

  /** The programs of somebody who is not in the picture yet, also of what is hidden on them now. */
  private async buildAhead(group: THREE.Group): Promise<void> {
    const hidden: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (o.visible || o === group) return;
      hidden.push(o);
      o.visible = true;
    });
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.postFx.composer.inputBuffer);
    const built = this.renderer.compileAsync(group, this.camera, this.scene);
    this.renderer.setRenderTarget(previous);
    for (const o of hidden) o.visible = false;
    await built.catch(() => undefined);
  }

  /** Preload an asset group (boot screen progress feeds from this). */
  async preloadAssets(group: AssetGroup, onProgress?: (ratio: number) => void): Promise<void> {
    await this.assets.preload(group, (event) => onProgress?.(event.ratio));
    // #14: the skinned Hollow roster (procedural Hollows stand in without it).
    if (group === 'boot') {
      // #124: the anime Hollow; the older roster only where one of them is missing.
      const anime = vrmRigRequested() ? await this.loadAnimeHollows() : null;
      if (!anime?.templates.husk || !anime.templates.vanguard || !anime.templates.archer) await prepareHollowKit(this.assets);
      this.world.adoptPropModels(await preparePropKit(this.assets));
    }
  }

  /** Arts build what they draw with here, so it is compiled with the rest. */
  protected warmArts(): void {}

  /** #149: change clothes. The first time their body is fetched and its shaders are linked before it shows. */
  /** #151: the Ultimate's slot was clicked. */
  protected pressUltimate(): void {}

  /** #148: orders from the backpack. */
  protected tellCompanion(_what: 'follow' | 'home' | 'rename' | 'release', _i: number, _name?: string): void {}

  private linkClothes(): void {
    this.mage.onDress = (root) => {
      root.visible = true;
      try {
        return this.compileScene();
      } finally {
        root.visible = false;
      }
    };
  }

  /** #155: be a hero of the player's own, or (null) Seraphine or Elian again. Before anything is worn. */
  async wearOwn(own: OwnHero | null): Promise<boolean> {
    this.pilgrim?.setOwn(own);
    this.linkClothes();
    // Another name, another engraving.
    void this.wearNamedBlade();
    const worn = await this.mage.setLook(own?.look ?? null);
    if (this.pilgrim) this.ui.setPilgrim(this.pilgrim);
    this.debugNeedsRender = true;
    return worn;
  }

  /** From the menus: one's own hero, or (null) back to Seraphine or Elian in the clothes they wore. */
  async becomeOwn(own: OwnHero | null): Promise<boolean> {
    const worn = await this.wearOwn(own);
    if (!own && this.pilgrim) {
      this.mage.setHero(this.pilgrim.heroId);
      await this.wearAttire(this.pilgrim.attire);
    }
    return worn;
  }

  /** #155: other clothes for a created hero, and new pictures of them for the menus. */
  async wearOutfit(outfit: OutfitId | null): Promise<boolean> {
    const before = this.pilgrim?.own;
    if (!before) return false;
    const own: OwnHero = { ...before, look: { ...before.look, outfit } };
    keepOwn(own);
    if (!(await this.wearOwn(own))) return false;
    const pictures = await picturesOf(own.look, this.assets).catch(() => null);
    // They may have changed again, or gone, while the pictures were taken.
    if (!pictures || this.pilgrim?.own !== own) return true;
    Object.assign(own, pictures);
    keepOwn(own);
    this.ui.setPilgrim(this.pilgrim);
    return true;
  }

  async wearAttire(attire: Attire, dye?: string): Promise<boolean> {
    const { pilgrim } = this;
    if (pilgrim) {
      pilgrim.attire = attire;
      if (dye) pilgrim.dyes = sanitizeDyes({ ...pilgrim.dyes, [attire]: dye }, pilgrim.heroId);
    }
    const colour = pilgrim?.dyes[attire] ?? dye;
    this.linkClothes();
    const worn = await this.mage.setAttire(attire, colour).catch(() => false);
    this.debugNeedsRender = true;
    return worn;
  }

  private harnessAsked = 0;
  /** #295: what the pilgrim's harness says is to be seen on them. Its files and shader are there before it shows. */
  async wearHarness(): Promise<boolean> {
    const asked = ++this.harnessAsked;
    const id = this.pilgrim && suitSeen(this.pilgrim.harness);
    if (!id) {
      this.mage.wearSuit(null);
      this.debugNeedsRender = true;
      return true;
    }
    const suits = await import('../visuals/armour/suits').catch(() => null);
    const model = await suits?.loadSuit(this.assets, id);
    if (!suits || !model) return false;
    const ahead = this.mage.wearsSuit ? null : suits.suitAhead(model);
    if (ahead) await this.buildAhead(ahead.group);
    // Changed their mind while it was on its way?
    const still = asked === this.harnessAsked && this.pilgrim !== null;
    if (still) this.mage.wearSuit(model, this.pilgrim!.harness.helmet);
    // Only now: its program would go with it.
    ahead?.dispose();
    if (!still) return false;
    this.debugNeedsRender = true;
    return true;
  }

  /** The boot is still building: no frame is drawn (#217). */
  protected warming = true;

  /**
   * Compile every shader the scene can use before play (#4): hidden pools
   * (VFX, outfits, debris) are made visible for the compile so the first cast
   * of each art doesn't stall on a program link.
   */
  async warmUp(): Promise<void> {
    const sheets = this.vfx.matter.load(import.meta.env.BASE_URL ?? '/');
    this.startCompile();
    const post = this.postFx.compile();
    await this.attachHero();
    this.warmArts();
    this.startCompile();
    // #20: the landscape grows before the compile so its material is warm.
    await this.world.growScatter(import.meta.env.BASE_URL ?? '/');
    this.world.raisePlaces(...(await Promise.all([this.assets.load<GLTF>('world-places'), this.assets.load<GLTF>('world-village'), this.assets.load<GLTF>('world-cove'), this.assets.load<GLTF>('world-bearer'), this.assets.load<GLTF>('world-home')])));
    this.world.raiseCourt(await this.assets.load<GLTF>('world-court'));
    this.world.raiseHighbell(await this.assets.load<GLTF>('world-highbell'));
    this.world.buildArena();
    this.startCompile();
    // #137: the maps are painted from the trees that now stand, in idle moments.
    this.ui.setMapTrees(this.world.mapTrees());
    this.world.raiseSmallLife();
    const bodies = await Promise.all(KINDS.map(async (kind) => [kind, await this.assets.load<GLTF>(`creature-${kind}`)] as const));
    const alive = new Map(bodies.filter((b): b is [CreatureKind, GLTF] => b[1] !== null));
    this.world.raiseCreatures(alive);
    this.world.raiseSteed(alive.get('horse'));
    await sheets;
    // Rehearse every VFX once far below the world so lazily-made materials
    // exist for the compile; they expire unseen.
    this.vfx.rehearse(_vecA.set(0, -400, 0));
    // One tick puts the matter kit's rehearsal on its meshes, so `postFx.warmUp` links their programs.
    this.vfx.matter.update(1 / 60, 0, this.camera.position);
    // #27: every procedural Hollow body, alive and dying (transparent).
    if (!this.warmBodies) {
      const bodies = this.enemies.createWarmBodies(_vecA.set(0, -400, 0));
      this.warmBodies = bodies;
      this.disposers.push(() => bodies.dispose());
    }
    this.update(1 / 60);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible) {
        hidden.push(object);
        object.visible = true;
      }
    });
    try {
      await Promise.all([post, this.compileScene()]);
      // The hero's faded variant (blink, invulnerability, death) too.
      this.mage.setTransparent(0.6);
      await this.compileScene();
      this.touchPrograms();
      // The title went on while we waited and hid what is far off again (the animals): their shadows' programs link in this frame.
      for (const object of hidden) object.visible = true;
      const linked = this.renderer.info.programs?.length ?? 0;
      this.postFx.warmUp();
      if (this.options.debugHud) console.info(`AURELITH: ${linked} programs ahead, ${(this.renderer.info.programs?.length ?? 0) - linked} in the first frame`);
      // three reads UNPACK_ROW_LENGTH / SKIP_* back with blocking getParameter
      // calls on its first partial texture upload (the terrain damage field on
      // the first carve: a 14 ms GPU sync, #60) unless it set them itself.
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      this.renderer.state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      this.renderer.state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      this.renderer.state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    } catch {
      // Some drivers compile lazily; the first rendered frame will handle it.
    } finally {
      this.mage.setTransparent(1);
      this.lastAlpha = 1;
      for (const object of hidden) object.visible = false;
      this.vfx.endRehearsal();
      this.warming = false;
      this.timer.update();
    }
    this.debugNeedsRender = true;
  }

  /**
   * Hand the driver what there is to build so far, and go on (#217): it works beside us, on Windows for longer
   * than all the rest of the boot takes. `compileScene` waits for it in the end.
   */
  private startCompile(): void {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.postFx.composer.inputBuffer);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.compile(waterScene, this.camera);
    this.renderer.compile(this.postFx.matter.matter, this.camera);
    this.renderer.setRenderTarget(previous);
  }

  /**
   * Compile the scene's programs for the frame they will really be drawn in (#45).
   *
   * The scene only renders through the composer's RenderPass, i.e. into an
   * off-screen target, so three.js keys its programs with a linear output
   * colour space and no tone mapping; `compile` with no target bound builds the
   * canvas (sRGB) variants instead, which no frame uses. `compile` reads the
   * bound target synchronously, so it is restored at once.
   *
   * Every program key also holds the visible light counts (the valley's shrine
   * and Arch point lights, dark but present in the Training Grounds) and the shadow state.
   * Pooled effects that are first drawn after a change would link their
   * programs mid-play: the first Cleave on the Training slab linked the two
   * passes of the double-sided ring material in its impact frame.
   */
  protected compileScene(): Promise<unknown> {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.postFx.composer.inputBuffer);
    // compileAsync gathers the materials synchronously, so the stand-ins can hide again at once.
    this.warmBodies?.show(true);
    try {
      // Water, falls and what else is drawn over the frame live in a scene of their own.
      return Promise.all([this.renderer.compileAsync(this.scene, this.camera), this.renderer.compileAsync(waterScene, this.camera), this.renderer.compileAsync(this.postFx.matter.matter, this.camera)]);
    } finally {
      this.warmBodies?.show(false);
      this.renderer.setRenderTarget(previous);
      this.warmedLights = this.lightSignature();
    }
  }

  /**
   * A program's first use queries its link status, info logs and uniform
   * table: synchronous round trips to the GPU process (~40 ms on WSLg for the
   * handful a first slab cut draws). Pay them now for every linked program.
   */
  private touchPrograms(): void {
    const programs = this.renderer.info.programs;
    if (!programs) return;
    for (const program of programs) program.getUniforms();
  }

  private lightSignature(): number {
    return this.renderer.shadowMap.enabled ? 2 : 0;
  }

  /**
   * Re-compile when the light set changes (shadows toggled; the zones share one
   * set of lights, see `World.lamps`), so hidden pools and the hero's faded variant are
   * ready before their first draw. Programs link in parallel on the driver;
   * their first use is paid once they are ready.
   */
  private rewarmIfLightsChanged(): void {
    if (this.lightSignature() === this.warmedLights) return;
    const pending = [this.compileScene()];
    if (this.lastAlpha === 1) {
      this.mage.setTransparent(0.6);
      pending.push(this.compileScene());
      this.mage.setTransparent(1);
    }
    void Promise.all(pending).then(
      () => this.touchPrograms(),
      () => undefined,
    );
  }

  /** Swap the procedural stand-in for the skinned hero once its assets are in (#10). */
  protected async attachHero(): Promise<void> {
    if (!(await this.mage.attachAssets(this.assets))) return;
    this.mage.staffOrb.userData.noLod = true;
    // Foot IK plants on decks and steps too (#5), not only the terrain.
    this.mage.setGroundSampler((x, z) => this.world.groundAt(x, z, this.playerPos.y) - this.world.scarDepth(x, z));
    this.mageLod = new DetailLod(this.mage.root, 0.09);
    pruneShadowCasters(this.mage.root, 60);
  }

  /** What draws the game, by its driver's name. */
  gpu(): string {
    return gpuName(this.renderer.getContext());
  }

  ready(): void {
    if (this.readyShown) return;
    this.readyShown = true;
    this.ui.hideBoot();
    const save = Pilgrim.load();
    this.preferredMuted = this.settings.get().audio.muted || Boolean(this.options.muted);
    if (save) {
      const own = sanitizeOwn(save.own);
      if (own) void this.wearOwn(own);
      else if (save.heroId === 'seraphine' || save.heroId === 'elian') this.mage.setHero(save.heroId);
      const held = save.equipped?.weapon?.family;
      if (held) this.mage.setWeapon(held, save.equipped?.offhand?.weight !== undefined, save.second);
      else if (save.classId) this.mage.setClass(save.classId);
    }
    this.ui.showTitle(Pilgrim.hasSave(), save);
    this.ui.setMuted(this.preferredMuted);
  }

  protected setupResize(): void {
    const onResize = (): void => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      // Honour render scale and the adaptive quality scale on resize too.
      const ratio = this.pixelRatio();
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postFx.setSize(window.innerWidth, window.innerHeight, ratio);
      this.resizeCleaveOverlay();
    };
    window.addEventListener('resize', onResize);
    this.disposers.push(() => window.removeEventListener('resize', onResize));
  }

  protected captureRenderInfo(): void {
    const info = this.renderer.info;
    this.lastDrawCalls = info.render.calls;
    this.lastTriangles = info.render.triangles;
  }

  private readonly drawPost = (): void => this.postFx.render();

  protected renderFrame(): void {
    this.rewarmIfLightsChanged();
    this.renderer.info.reset();
    this.placeContactShadows();
    aimPeek(this.renderer, this.camera, this.cameraFollowLive && !this.cameraOverride && this.mode === 'playing' ? this.playerPos : null);
    lookFrom(this.camera);
    for (const enemy of this.enemies.all) skipUnseen(enemy.model.root, enemy.model.height + 1);
    for (const folk of this.world.villagers.group.children) skipUnseen(folk, 3);
    for (const folk of this.world.townsfolk.group.children) skipUnseen(folk, 3);
    this.world.drawCreatures(this.camera.position);
    this.world.cullScatter(this.camera);
    flushPatches(this.renderer);
    drawFrame(this.drawPost);
    this.captureRenderInfo();
  }

  protected recordFrame(raw: number): void {
    const ms = Math.min(250, raw * 1000);
    this.lastFrameMs = ms;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    if (!this.perfHud) return;
    this.perfHud.frame(ms, performance.now());
    this.perfPaintAccumulator += raw;
    if (this.perfPaintAccumulator < 0.25) return;
    this.perfPaintAccumulator = 0;
    const perf = this.perfStats();
    this.perfHud.update(
      {
        fps: perf.fps,
        frameMs: perf.frameMs,
        p50: perf.p50,
        p95: perf.p95,
        drawCalls: perf.drawCalls,
        triangles: perf.triangles,
        geometries: perf.geometries,
        textures: perf.textures,
        heapMb: perf.heapMb,
        physicsMs: this.world.physics.stats.stepMs,
        bodies: this.world.physics.stats.bodies,
        scriptMs: this.scriptMs,
        width: this.renderer.domElement.width,
        height: this.renderer.domElement.height,
        sharp: this.qualityScale * this.renderScale,
        preset: this.statsPreset,
        gpu: (this.gpuShown ??= this.gpu()),
        title: this.mode === 'title',
        place: `x ${this.playerPos.x.toFixed(0)} · z ${this.playerPos.z.toFixed(0)}`,
      },
      performance.now(),
    );
  }

  /** Time the last frames took in our own code, eased. */
  protected scriptMs = 0;
  private gpuShown: string | null = null;
  private statsPreset = '';

  /** #289: what the stats window's events can touch. */
  protected eventHost(): EventHost | null {
    return null;
  }

  protected showStats(on: boolean, preset: string): void {
    this.statsPreset = preset;
    if (on === (this.perfHud !== null)) return;
    if (on) this.perfHud = new PerfHud(document.body, this.eventHost());
    else {
      this.perfHud?.dispose();
      this.perfHud = null;
    }
  }

  /** Rolling 120-frame stats for the debug API and the perf HUD. */
  perfStats(): PerfSnapshot {
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const sample = (q: number): number =>
      sorted.length === 0
        ? 0
        : sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
    const mean = sorted.length === 0 ? 0 : sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const info = this.renderer.info;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      fps: mean > 0 ? 1000 / mean : 0,
      frameMs: this.lastFrameMs,
      p50: sample(0.5),
      p95: sample(0.95),
      worst: sorted.length ? sorted[sorted.length - 1] : 0,
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      heapMb: memory ? memory.usedJSHeapSize / (1024 * 1024) : null,
      samples: sorted.length,
    };
  }

  protected resolveStepWaiters(): void {
    const waiters = this.debugStepWaiters;
    this.debugStepWaiters = [];
    for (const resolve of waiters) resolve();
  }

  protected pixelRatio(): number {
    return Math.max(0.35, renderPixelRatio(this.qualityScale) * this.renderScale);
  }

  protected applyQualityScale(): void {
    const ratio = this.pixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.postFx.setSize(window.innerWidth, window.innerHeight, ratio);
  }

  private readonly adaptive = new Adaptive();
  private resharpen = false;

  /** Keeps the game fluid on weaker cards: the picture gets a little coarser, and nothing else changes (#238). */
  protected updateAdaptiveQuality(raw: number): void {
    if (!this.adaptiveResolution || this.mode !== 'playing' || this.ui.hasOpenPanel() || document.hidden) {
      this.adaptive.pause();
      return;
    }
    if (this.adaptive.frame(raw)) this.resharpen = true;
  }

  /** Before a frame is drawn, never after: a new size empties the canvas, and an empty canvas is a black flash (#238). */
  protected applyAdaptiveQuality(): void {
    if (!this.resharpen) return;
    this.resharpen = false;
    this.qualityScale = this.adaptive.scale;
    this.applyQualityScale();
  }

  debugHits(): {
    count: number;
    recent: Array<{
      source: string;
      weight: HitWeight;
      amount: number;
      crit: boolean;
      dir: { x: number; y: number; z: number };
      point: { x: number; y: number; z: number };
    }>;
  } {
    return { count: this.debugHitCount, recent: [...this.debugHitLog] };
  }

  debugSetSeed(seed: number): void {
    setSeed(seed);
  }

  debugSetTimeScale(scale: number): void {
    this.timeScale = THREE.MathUtils.clamp(Number.isFinite(scale) ? scale : 1, 0.01, 8);
  }

  debugPause(paused = true): void {
    this.debugPaused = paused;
    if (paused) this.debugNeedsRender = true;
    if (!paused) this.resolveStepWaiters();
  }

  /**
   * Advance the paused game by fixed 1/60 s frames (`hz` for another rate). `render: false` runs a
   * simulation-only step: no draw per frame (up to 30 updates per animation
   * frame) and one render once the batch is done, so physics and locomotion
   * checks don't pay for rendering.
   */
  debugStep(frames = 1, options: { render?: boolean; hz?: number } = {}): Promise<void> {
    const render = options.render !== false;
    this.debugStepHz = options.hz ?? 60;
    this.debugPaused = true;
    if (this.debugPendingSteps === 0) this.debugRenderSteps = render;
    else this.debugRenderSteps = this.debugRenderSteps || render;
    this.debugPendingSteps += Math.max(1, Math.min(render ? 600 : 7200, Math.floor(frames)));
    this.debugNeedsRender = true;
    return new Promise<void>((resolve) => {
      this.debugStepWaiters.push(resolve);
    });
  }

  /** The paused branch of the frame loop: pending debug steps, else a redraw on demand. */
  protected runDebugSteps(): void {
    if (this.debugPendingSteps <= 0) {
      if (this.debugNeedsRender) {
        this.debugNeedsRender = false;
        this.renderFrame();
      }
      return;
    }
    const batch = this.debugRenderSteps ? 1 : Math.min(30, this.debugPendingSteps);
    for (let i = 0; i < batch; i++) {
      this.debugPendingSteps -= 1;
      const step = 1 / this.debugStepHz;
      this.elapsed += step;
      try {
        this.update(step);
        this.applyCameraOverride();
        if (this.debugRenderSteps) this.renderFrame();
      } catch (error) {
        console.error('AURELITH encountered an error in a debug step.', error);
      }
    }
    if (this.debugPendingSteps === 0) {
      this.debugNeedsRender = !this.debugRenderSteps;
      this.debugRenderSteps = true;
      this.resolveStepWaiters();
    }
  }

  debugScreenshotReady(frames = 2): Promise<void> {
    if (this.debugPaused) return this.debugStep(frames);
    return new Promise<void>((resolve) => {
      let left = Math.max(1, frames);
      const tick = (): void => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  debugCamera(position: { x: number; y: number; z: number }, look: { x: number; y: number; z: number }): void {
    this.cameraOverride = {
      pos: new THREE.Vector3(position.x, position.y, position.z),
      look: new THREE.Vector3(look.x, look.y, look.z),
    };
    this.debugNeedsRender = true;
  }

  debugView(to: { yaw?: number; pitch?: number } = {}): { yaw: number; pitch: number } {
    this.cameraYaw = to.yaw ?? this.cameraYaw;
    this.cameraPitch = to.pitch ?? this.cameraPitch;
    return { yaw: this.cameraYaw, pitch: this.cameraPitch };
  }

  debugClearCamera(): void {
    this.cameraOverride = null;
  }

  debugPerf(): PerfSnapshot {
    return this.perfStats();
  }

  debugSetMuted(muted: boolean): void {
    this.preferredMuted = muted;
    this.audio.setMuted(muted);
    this.ui.setMuted(muted);
    if (this.pilgrim) this.pilgrim.muted = muted;
  }

  debugCharge(spell: ChargeSpell, ratio = 0.8): void {
    this.chargeState.begin(spell);
    this.chargeState.setRatio(ratio);
    this.ui.wakeHud();
    this.ui.setCharge({
      kind: spell,
      label: spell === 'rasengan' ? 'Rasengan' : spell === 'zoltraak' ? 'Zoltraak' : 'Thunderclap',
      hint: 'Release',
      ratio: this.chargeState.ratio,
    });
    this.debugNeedsRender = true;
  }

  debugFeedbackSet(name: ProfileName, patch: Partial<ImpactProfile>): void {
    this.feedback?.set(name, patch);
  }

  debugFeedback(): ReturnType<FeedbackDirector['stats']> | null {
    return this.feedback ? this.feedback.stats() : null;
  }

  /** Synthetic hit burst for damage-number pooling/perf checks (#6). */
  debugStressHits(count = 200, targetId?: number): void {
    const target =
      (targetId !== undefined
        ? this.enemies.all.find((enemy) => enemy.id === targetId && enemy.alive)
        : this.enemies.all.find((enemy) => enemy.alive)) ?? null;
    if (!target) return;
    for (let i = 0; i < count; i += 1) {
      this.events.emit('hit', {
        target,
        amount: 1 + (i % 7),
        crit: i % 9 === 0,
        dir: new THREE.Vector3(0, 0, 1),
        point: new THREE.Vector3(target.pos.x, target.pos.y + 1, target.pos.z),
        weight: i % 11 === 0 ? 'heavy' : 'light',
        source: 'stress',
      });
    }
    this.debugNeedsRender = true;
  }

  debugImpact(name: ProfileName, point?: { x: number; y: number; z: number }): void {
    this.feedback?.impact(
      name,
      point ? new THREE.Vector3(point.x, point.y, point.z) : undefined,
    );
    this.debugNeedsRender = true;
  }

  debugFeedbackIntensity(intensity: number, reduceFlashes?: boolean): void {
    this.feedback?.setIntensity(intensity);
    if (reduceFlashes !== undefined) this.feedback?.setReduceFlashes(reduceFlashes);
  }

  debugSpawnBoss(): number {
    const boss = this.enemies.spawnBoss(this.pilgrim?.level ?? 1);
    this.debugNeedsRender = true;
    return boss.id;
  }

  debugSetHudScale(scale: number): void {
    this.ui.setHudScale(scale);
  }

  debugSetHudOpacity(opacity: number): void {
    this.ui.setHudOpacity(opacity);
  }

  protected suppressSave = false;

  /** #25: put an art in an art slot (keys 5–0) and save the journey. */
  setLoadoutSlot(slot: number, art: SpellId): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !pilgrim.setLoadoutSlot(slot, art)) return false;
    // A charge or aim held on the slot that changed would release the wrong art.
    this.cancelCharge();
    this.ui.setLoadout(pilgrim.loadout);
    this.ui.renderLoadout();
    this.save();
    return true;
  }

  /** #26: equip an Ultimate (Loadout tab, Training picker, debug) and save. */
  setUltimateChoice(id: UltimateId): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !pilgrim.setUltimate(id)) return false;
    this.ui.setUltimate(id);
    this.save();
    return true;
  }

  protected save(): void {
    // Training runs never touch the main save (#7).
    if (!this.pilgrim || this.suppressSave || this.trainingRun) return;
    this.pilgrim.writeSave(this.world.saveState());
  }

  /** `force` (harness) writes even in debug-started runs, which never save on their own. */
  saveNow(force = false): void {
    const suppressed = this.suppressSave;
    if (force) this.suppressSave = false;
    this.save();
    this.suppressSave = suppressed;
  }

  protected fireHint(key: string, text: string, duration = 4000): void {
    if (this.hintSet.has(key)) return;
    if (this.mode !== 'playing') return;
    this.hintSet.add(key);
    this.ui.showTutorial(text, duration);
  }

  protected projectWorld(x: number, y: number, z: number): { x: number; y: number } | null {
    _screen.set(x, y, z);
    _screen.project(this.camera);
    if (_screen.z < -1 || _screen.z > 1) return null;
    return {
      x: (_screen.x * 0.5 + 0.5) * window.innerWidth,
      y: (-_screen.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  protected showPlayerStatus(text: string): void {
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 2.1, this.playerPos.z);
    if (screen) this.ui.spawnCombatText(screen.x, screen.y, text, 'status');
  }

  /** #224: the hero lost hold of what they were doing: said large, with its own colour and sound, and the lost skill blinks on the bar. */
  protected tellTrouble(kind: Trouble, seconds = 0, lost: string | null = null): void {
    const at = this.projectWorld(this.playerPos.x, this.playerPos.y + 2.95, this.playerPos.z);
    this.ui.showTrouble(kind, seconds, at, lost);
    const [id, gain] = TROUBLE_SOUND[kind];
    this.audio.cue(id, { gain });
  }

  private toldResting = -1;

  /** #219: a skill that still rests was asked for: its name over the hero's head, at most twice a second. */
  protected tellResting(spell: SpellId): void {
    const { pilgrim } = this;
    if (!pilgrim || this.elapsed - this.toldResting < 0.5) return;
    this.toldResting = this.elapsed;
    const left = pilgrim.cooldowns[spell];
    const at = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.6, this.playerPos.z);
    if (at) this.ui.spawnCombatText(at.x + 34, at.y, `${SPELLS[spell].name} on cooldown · ${left < 1 ? left.toFixed(1) : Math.ceil(left)} s`, 'status resting');
  }

  protected showEnemyStatus(enemy: Enemy, text: string): void {
    const screen = this.projectWorld(enemy.pos.x, enemy.pos.y + enemy.model.height + 0.6, enemy.pos.z);
    if (screen) this.ui.spawnCombatText(screen.x, screen.y, text, 'status');
  }

  protected showPlayerHeal(amount: number): void {
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.7, this.playerPos.z);
    if (screen) this.ui.spawnDamage(screen.x, screen.y, amount, 'heal');
  }

  /* Integration points implemented by later subsystem layers. */
  protected startNewJourney(start?: ClassId | WeaponFamily, heroId?: HeroId, sandbox?: boolean, own?: OwnHero | null): void {}
  protected continueJourney(): void {}
  protected beginJourney(
    save: SaveData | null,
    start?: ClassId | WeaponFamily,
    heroId?: HeroId,
    sandbox?: boolean,
    own?: OwnHero | null,
  ): void {
    void own;
    void save;
    void start;
    void heroId;
    void sandbox;
  }
  debugCast(
    spellId: string,
    options?: {
      target?: { x: number; y?: number; z: number };
      charge?: number;
      path?: Array<{ x: number; z: number }>;
    },
  ): boolean {
    void spellId;
    void options;
    return false;
  }
  debugCastTidal(index: number): boolean {
    void index;
    return false;
  }
  startTraining(options: { classId?: ClassId; weapon?: WeaponFamily; hero?: HeroId; own?: OwnHero | null } = {}): void {
    void options;
  }
  protected toggleTrainingPanel(): void {}
  /** #137: the world map (minimap click or its key), in play and over the journal. */
  protected toggleMap(): void {
    if (this.ui.worldMap.isOpen) {
      this.ui.toggleMap();
      return;
    }
    if (this.mode !== 'playing' || this.settingsSheetOpen()) return;
    if (this.trainingRun) {
      this.ui.showTutorial(STRINGS.map.noGrounds, 2600);
      return;
    }
    this.ui.toggleMap();
  }
  /** #253 */
  protected travelTo(place: Place | AreaName): void {
    void place;
  }
  /** `__aurelith.map`. */
  debugMap() {
    const map = this.ui.worldMap;
    return {
      state: () => map.state(),
      toggle: () => this.toggleMap(),
      close: () => map.close(),
      look: (x: number, z: number, scale: number) => map.look(x, z, scale),
      project: (x: number, z: number) => map.project(x, z),
    };
  }
  /** Is the action's bound key (or a hard-wired alternate) held? */
  protected held(action: ActionId): boolean {
    // #228: the guard has a second key (a side button of the mouse).
    return this.bindings.isHeld(this.keys, action) || (action === 'skill7' && this.bindings.isHeld(this.keys, 'guard'));
  }
  protected settingsSheetOpen(): boolean {
    return false;
  }
  openSettings(): void {}
  protected castFromUI(spell: SpellId): void {}
  protected canSwapSkills(): boolean { return false; }
  protected gesture(_gesture: Gesture): void {}
  protected feel(_feeling: Feeling): void {}
  protected interact(): void {}
  /** #235: the view of a talk, over the ordinary camera (`EncounterDirector`). */
  protected talkView(_dt: number): void {}
  /** #281: answer `i` is under the cursor, or taken. */
  protected answerTalk(_i: number, _pick: boolean): void {}
  protected leaveTalk(): boolean {
    return false;
  }
  protected respawn(): void {}
  protected onBossBeat(_enemy: Enemy, _beat: Beat, _x: number, _z: number, _yaw: number): void {}
  protected onBossStep(_enemy: Enemy, _x: number, _z: number, _haste: number): void {}
  protected onBossMark(_mark: Mark): void {}
  protected continueAfterVictory(): void {}
  protected toggleMute(): void {}
  protected performEvade(dirX?: number, dirZ?: number): boolean {
    void dirX;
    void dirZ;
    return false;
  }
  protected jump(): void {}
  protected exitTidal(): void {}
  protected onPanelOpened(): void {}
  /* Filled by InputController (#32). */
  protected enterImmersive(): void {}
  protected syncInputGuards(): void {}
  protected onPanelClosed(): void {}
  protected returnToTitle(): void {}
  protected setAutoEquip(value: boolean): void {}
  protected equipItem(itemId: string): void {}
  protected discardItem(itemId: string): void {}
  protected useItem(uid: string): void {}
  protected sortBag(): void {}
  /* Filled by EncounterDirector (#236). */
  protected shopWish(wish: ShopWish): void {}
  protected shopGift(): boolean {
    return false;
  }
  protected unlockSkill(skillId: SkillId): void {}
  protected onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {}
  protected onNearMiss(source: THREE.Vector3, radius: number): void {}  protected onEnemyDamaged(enemy: Enemy, amount: number, crit: boolean): void {}
  protected onEnemyDeath(enemy: Enemy): void {}
  protected onSoulArrive(enemy: Enemy): void {}
  protected onGroupCleared(groupId: string): void {}
  protected resetSkillModes(): void {}
  protected refreshQuest(): void {}
  protected buildQuestState(): QuestState {
    return {
      lit: { verdant: false, tide: false, sun: false },
      activeShrine: null,
      bossAvailable: false,
      sandbox: false,
      bossActive: false,
      bossDefeated: false,
      capitalSeen: false,
    };
  }
  /** #153: swimming: the arms are not free (`PlayerController`). */
  protected afloat(quiet = false): boolean { void quiet; return false; }
  protected footInWater(at: THREE.Vector3): boolean { void at; return false; }
  protected endAttack(): void {}
  protected cancelCharge(): void {}
  protected cancelCleave(): void {}
  protected loseAim(): void {}
  /** Something ends whatever the hero is casting (#258). */
  protected loseCast(drop: () => void): void {
    drop();
  }
  protected cancelAim(): void {}
  /* #80 builds: filled by EncounterDirector. */
  protected unequipItem(slot: 'weapon' | 'offhand'): void {}
  protected wieldWeapon(family: WeaponFamily): boolean { void family; return false; }
  protected swapBuild(): void {}
  protected carrySecond(family: Beside | null): boolean { void family; return false; }
  protected dropComing(): void {}
  /** #95: whether the weapon should be out; each layer adds what it knows. */
  protected weaponWanted(): boolean {
    return this.inCombat;
  }
  protected wearArmoury(key: string): void {}

  /** Why an art will not answer: not kindled yet, or not with what is worn (#80). */
  protected lockMessage(spell: SpellId): string {
    const name = SPELLS[spell].name;
    const need = this.pilgrim?.kindled(spell) ? this.pilgrim.needFor(spell) : null;
    return need ? `${name} — ${need.toLowerCase()}.` : `${name} sleeps in the Constellation. Press K to kindle it.`;
  }
  protected clearTarget(): void {}
  protected groundAlongRay(ray: THREE.Ray): THREE.Vector3 | null { void ray; return null; }

  /** Physics debug/test surface (#5): world stats and queries, plus click-to-move. */
  /** The place's mood and sound (#128): hold one with `hold(id)`, let go with `hold(null)`. */
  /** #155: a hero of one's own: `wear({ gender, race, … }, name)`, `wear(null)`, and the screen that makes one. */
  debugCreator(): { state: () => unknown; outfit: (outfit: OutfitId | null) => Promise<boolean>; wear: (look: unknown, name?: string) => Promise<boolean>; open: () => void; set: (look: Partial<Look>) => Promise<boolean>; view: (view: 'body' | 'face') => void } {
    return {
      state: () => ({ ...this.ui.creator.state, own: this.pilgrim?.own ?? null, worn: this.mage.lookWorn }),
      wear: (look, name = '') => this.wearOwn(look === null ? null : sanitizeOwn({ look, name })),
      outfit: (outfit) => this.wearOutfit(outfit),
      open: () => this.ui.openCreator(),
      set: (look) => this.ui.creator.set(look),
      view: (view) => this.ui.creator.view(view),
    };
  }

  debugFires(): { name: string; shown: boolean; flames: { at: number[]; w: number; h: number }[] }[] {
    const out: ReturnType<GameBase['debugFires']> = [];
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if ((mesh.material as THREE.Material | undefined)?.name !== 'fires') return;
      const [foot, size] = [mesh.geometry.getAttribute('aFoot'), mesh.geometry.getAttribute('aSize')];
      mesh.updateWorldMatrix(true, false);
      const flames = Array.from({ length: foot.count }, (_, i) => ({ at: new THREE.Vector3().fromBufferAttribute(foot, i).applyMatrix4(mesh.matrixWorld).toArray(), w: size.getX(i), h: size.getY(i) }));
      let shown = true;
      for (let p: THREE.Object3D | null = mesh; p; p = p.parent) shown &&= p.visible;
      out.push({ name: mesh.name, shown, flames: flames.sort((a, b) => b.h - a.h) });
    });
    return out;
  }

  debugArmour(): { state: () => (Harness & { drawn: 'suit' | 'no helmet' | null; size: [tall: number, broad: number] | null }) | null; pence: (n: number) => void; own: (gender: Gender | null) => Promise<boolean> } {
    return {
      state: () => this.pilgrim && { ...structuredClone(this.pilgrim.harness), drawn: this.mage.suitDrawn, size: this.mage.suitSize() },
      pence: (n) => {
        if (this.pilgrim) this.pilgrim.purse.pence = n;
      },
      own: (gender) => this.becomeOwn(gender && { look: { ...PRESETS[gender] }, name: '', bust: null, full: null }),
    };
  }

  debugMood(): { state: () => { id: string; weights: Record<string, number>; lamps: number; sound: unknown }; hold: (id: MoodId | null) => void; armour: (id: string | null, helmet?: boolean) => Promise<boolean>; wear: (attire: Attire, dye?: string) => Promise<boolean>; emote: (mood: Mood, seconds?: number) => void; hour: (h: number | null) => { hour: number; shares: number[]; light: number; night: number }; quality: (steps: number) => void } {
    return {
      state: () => ({ id: mood.id, weights: { ...mood.weights }, lamps: mood.lamps.length, sound: { ...this.audio.scapeStats } }),
      hold: (id) => void (mood.forced = id),
      // #149: put on 'traveller' or 'seaside'.
      wear: (attire, dye) => this.wearAttire(attire, dye),
      // #295: a suit of armour ('grey', 'plume'; null: off), with or without its helmet.
      armour: async (id, helmet = true) => {
        const { loadSuit } = await import('../visuals/armour/suits');
        const model = id && (await loadSuit(this.assets, id));
        this.mage.wearSuit(model || null, helmet);
        return Boolean(model);
      },
      emote: (mood, seconds = 3) => this.mage.emote(mood, seconds),
      // #138: set and hold an hour, or let the day run on from here.
      hour: (h) => {
        if (h === null) mood.held = null;
        else mood.hour = mood.held = h;
        return { hour: mood.hour, shares: [...mood.shares], light: mood.shine, night: mood.night };
      },
      quality: (steps) => this.postFx.water.setQuality(steps),
    };
  }

  /** The weather (#139): `set(0…1)` holds that much rain at once, `set(null)` lets it change by itself, `seek(s)` moves its clock. */
  debugWeather(): { state: () => ReturnType<World['rainState']>; set: (amount: number | null, wet?: number) => void; seek: (clock: number) => void } {
    return {
      state: () => this.world.rainState(this.playerPos.x, this.playerPos.z),
      set: (amount, wet) => (amount === null ? void (weather.forced = null) : weather.set(amount, wet)),
      seek: (clock) => void (weather.clock = clock),
    };
  }

  /** Terrain v2 (#18): stats, carve, ground-cover samples, facets, edits. */
  debugScar(x: number, z: number): number {
    return this.world.scarDepth(x, z);
  }

  debugTerrain(): ReturnType<World['terrainDebug']> {
    return this.world.terrainDebug();
  }

  /** Contact shadows (#19): the hero (on terrain or a formation) and every living enemy. */
  protected placeContactShadows(): void {
    const shadows = this.contactShadows;
    shadows.begin();
    const root = this.mage.root;
    if (root.visible) {
      const ground = this.world.groundAt(root.position.x, root.position.z, root.position.y + 0.4);
      shadows.add(root.position.x, ground, root.position.z, 0.62, root.position.y - ground);
    }
    if (this.enemies) {
      for (const enemy of this.enemies.all) {
        if (!enemy.alive) continue;
        const ground = this.world.heightAt(enemy.pos.x, enemy.pos.z);
        shadows.add(enemy.pos.x, ground, enemy.pos.z, enemy.radius * 1.15, enemy.pos.y - ground);
      }
    }
    shadows.end();
  }

  /** Post stack (#19): what is applied, and the tone-mapping operator for A/B. */
  debugPost(): { state: () => PostFx['state']; toneMapping: (mode: 'agx' | 'aces') => void } {
    return {
      state: () => this.postFx.state,
      toneMapping: (mode) => this.postFx.setToneMapping(mode),
    };
  }

  /** Emberwick (#24): the village's props, villagers, restore and alarms. */
  /** #14 Hollow roster: AI phases, tokens, feet, death FX, the kit. */
  /** #25: the art loadout (`__aurelith.loadout`). */
  debugLoadout(): {
    get: () => Array<string | null>;
    set: (slot: number, art: string | null) => boolean;
    reset: () => void;
    open: () => void;
  } {
    return {
      get: () => [...(this.pilgrim?.loadout ?? [])],
      set: (slot, art) => {
        if (art !== null) return this.setLoadoutSlot(slot, art as SpellId);
        const pilgrim = this.pilgrim;
        if (!pilgrim || !(slot in pilgrim.loadout)) return false;
        pilgrim.loadout[slot] = null;
        this.ui.setLoadout(pilgrim.loadout);
        return true;
      },
      reset: () => {
        const pilgrim = this.pilgrim;
        if (!pilgrim) return;
        this.cancelCharge();
        pilgrim.loadout = defaultLoadout(pilgrim.family);
        this.ui.setLoadout(pilgrim.loadout);
        this.save();
      },
      open: () => {
        this.ui.togglePanel('skills');
        this.ui.showSkillsTab('loadout');
      },
    };
  }

  /** #17: audio cues, metering, ducking log, spatial side check. */
  debugAudio(): {
    state: () => ReturnType<AudioDirector['debugState']>;
    cues: () => string[];
    cue: (id: string, part?: 'release' | 'impact' | 'both', at?: { x: number; y: number; z: number }) => boolean;
    resetMeter: () => void;
    side: (x: number, y: number, z: number) => number;
    init: () => void;
    beds: typeof measureBeds;
    place: AudioDirector['renderPlace'];
    loadPlace: () => void;
  } {
    return {
      beds: measureBeds,
      place: (...args) => this.audio.renderPlace(...args),
      loadPlace: () => this.audio.loadPlace(),
      init: () => this.audio.init(),
      state: () => this.audio.debugState(),
      cues: () => [...CUE_IDS],
      cue: (id, part = 'both', at) => this.audio.cue(id, { part, at }),
      resetMeter: () => this.audio.resetMeter(),
      side: (x, y, z) => {
        const fwd = this.camera.getWorldDirection(new THREE.Vector3());
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        return stereoSide(this.camera.position, fwd, up, { x, y, z });
      },
    };
  }

  /** #16: GPU memory and scene material counts (allocation-stability checks). */
  debugVfx(): { matter: SpellVfx['matter']; kit: (visible: boolean) => void; clear: () => void; orbs: () => ReturnType<SpellVfx['activeOrbs']>; arrows: () => ReturnType<SpellVfx['arrows']['list']>; programs: () => string[]; census: () => Record<string, number>; stats: () => { kit: ReturnType<SpellVfx['kit']['stats']>; matter: { active: number; spawned: number }; geometries: number; textures: number; programs: number; materials: number; objects: number } } {
    return {
      matter: this.vfx.matter,
      kit: (visible) => {
        this.vfx.kit.root.visible = visible;
      },
      clear: () => {
        this.vfx.kit.clear();
        this.vfx.arrows.clear();
      },
      orbs: () => this.vfx.activeOrbs(),
      arrows: () => this.vfx.arrows.list(),
      /** Linked programs, to name one that links late. */
      programs: () => (this.renderer.info.programs ?? []).map((p) => `${p.name}#${p.id}:${p.cacheKey.length}:${/aurelith-[\w-]+/.exec(p.cacheKey)?.[0] ?? p.cacheKey.slice(0, 40)}`),
      census: () => {
        const counts: Record<string, number> = {};
        this.scene.traverse((object) => {
          const key = `${object.type}:${object.name || object.parent?.name || '?'}`;
          counts[key] = (counts[key] ?? 0) + 1;
        });
        return counts;
      },
      stats: () => {
        const materials = new Set<THREE.Material>();
        let objects = 0;
        this.scene.traverse((object) => {
          objects++;
          const material = (object as THREE.Mesh).material;
          if (Array.isArray(material)) for (const m of material) materials.add(m);
          else if (material) materials.add(material);
        });
        const info = this.renderer.info;
        return {
          kit: this.vfx.kit.stats(),
          matter: { active: this.vfx.matter.active, spawned: this.vfx.matter.spawned },
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          programs: info.programs?.length ?? 0,
          materials: materials.size,
          objects,
        };
      },
    };
  }

  /** #154: the bend that makes faces look drawn, and where to find a head. */
  debugFaces(): { bend: (k?: number) => number; at: (name?: string) => { x: number; y: number; z: number; yaw: number; size: number } | null } {
    return {
      bend: (k) => (FACE_BEND.value = k ?? FACE_BEND.value),
      at: (name) => {
        let root: THREE.Object3D | undefined = this.mage.root;
        if (name) {
          const { x, z } = this.mage.root.position;
          let near = Infinity;
          root = undefined;
          this.scene.traverseVisible((o) => {
            if (o.name !== name) return;
            const d = o.getWorldPosition(_faceAt).setY(0).distanceTo(_faceHero.set(x, 0, z));
            if (d < near) [near, root] = [d, o];
          });
        }
        let head: THREE.Object3D | undefined;
        root?.traverseVisible((o) => { if (o.name === 'Head') head = o; });
        if (!head) return null;
        head.updateWorldMatrix(true, false);
        const at = head.localToWorld(new THREE.Vector3(0, 0.055, 0));
        // VRM 0 heads look along their own −Z.
        const to = head.localToWorld(new THREE.Vector3(0, 0.055, -1)).sub(at);
        return { x: at.x, y: at.y, z: at.z, yaw: Math.atan2(to.x, to.z), size: to.length() };
      },
    };
  }

  debugHollow(): {
    list: () => Array<{ id: number; kind: string; elite: boolean; phase: string; phaseTime: number; visual: string; token: boolean; hp: number; maxHp: number; x: number; z: number; air: number; speed: number; facing: number; dying: boolean; clip: number }>;
    feet: (id: number) => Array<{ x: number; y: number; z: number }>;
    fx: () => { motes: number; ash: number; arrows: number; glints: number; hazards: number; tokens: number[] };
    kit: () => { loaded: boolean; clips: number; gait: Record<string, number> };
    force: (id: number, phase: string) => boolean;
    hold: (on: boolean) => void;
    /** A scripted blow: `amount` damage and `stagger` (feedback-profile units) from (dx, dz). */
    hit: (id: number, amount: number, stagger?: number, dx?: number, dz?: number) => boolean;
    /** Give one more life than it was born with. */
    toughen: (id: number, hp: number) => void;
    drive: (id: number, x: number, z: number, speed: number) => boolean;
    /** #60: Cleave scars glowing on survivors. */
    scars: () => number;
  } {
    const enemies = this.enemies;
    return {
      list: () =>
        enemies.all
          .filter((e) => !e.dummy && (e.alive || e.dying))
          .map((e) => ({
            id: e.id,
            kind: e.kind,
            elite: e.elite,
            phase: e.phase,
            phaseTime: e.phaseTime,
            visual: e.alive ? enemies.visualState(e) : 'dead',
            token: e.token,
            hp: e.hp,
            maxHp: e.maxHp,
            x: e.pos.x,
            z: e.pos.z,
            air: e.airHeight,
            speed: e.groundSpeed,
            facing: e.facing,
            dying: e.dying,
            clip: e.model.clipPhase ?? -1,
          })),
      feet: (id) => {
        const e = enemies.all.find((x) => x.id === id);
        const out = [new THREE.Vector3(), new THREE.Vector3()];
        e?.model.footPositions?.(out);
        return out.map((v) => ({ x: v.x, y: v.y, z: v.z }));
      },
      fx: () => ({
        motes: enemies.deathFx.pendingMotes,
        ash: enemies.deathFx.liveAsh,
        arrows: enemies.projectiles.flying,
        glints: enemies.projectiles.glinting,
        hazards: enemies.hazardCount,
        tokens: enemies.tokens,
      }),
      kit: () => {
        const anime = this.animeKit?.templates;
        if (anime?.husk) {
          return { loaded: true, clips: anime.husk.clips.size, gait: Object.fromEntries(anime.husk.gait) };
        }
        const kit = hollowKit();
        return { loaded: Boolean(kit), clips: kit?.clips.size ?? 0, gait: kit ? Object.fromEntries(kit.gaitSpeed) : {} };
      },
      force: (id, phase) => {
        const e = enemies.all.find((x) => x.id === id && x.alive);
        if (!e) return false;
        enemies.forcePhase(e, phase as AiPhase);
        return true;
      },
      hit: (id, amount, stagger = 0.3, dx = 0, dz = 1) => {
        const e = enemies.all.find((x) => x.id === id && x.alive);
        if (!e) return false;
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        enemies.react(e, dir, 0, 0, stagger);
        enemies.damage(e, amount, false, { dir, point: e.pos.clone(), weight: stagger >= 1 ? 'cataclysm' : 'medium', source: 'harness' });
        return true;
      },
      toughen: (id, hp) => {
        const e = enemies.all.find((x) => x.id === id);
        if (e) e.hp = e.maxHp = hp;
      },
      scars: () => enemies.scars.active,
      drive: (id, x, z, speed) => {
        const e = enemies.all.find((x2) => x2.id === id && x2.alive);
        if (!e) return false;
        e.drive = { x, z, speed };
        return true;
      },
      hold: (on) => {
        // Hollows stop attacking and moving toward the hero (harness poses).
        enemies.held = on;
        for (const e of enemies.all) {
          if (e.dummy) continue;
          e.forcedAggro = !on && e.forcedAggro;
          if (on) e.aggro = false;
        }
      },
    };
  }

  debugVillage(): {
    centre: { x: number; z: number; radius: number };
    props: () => ReturnType<World['destruction']['propsNear']>;
    villagers: () => ReturnType<World['villagers']['state']>;
    /** Lastlight's folk (#233). */
    townsfolk: () => ReturnType<World['townsfolk']['state']>;
    /** The house one can walk into (#236): null without its model. */
    home: () => { open: boolean; level: number; rest: string | null; settled: number } | null;
    restore: () => number;
    alarm: (x: number, z: number) => void;
    raid: () => { state: string; raiders: Array<{ id: number; kind: string; x: number; z: number; hp: number }> };
    interact: () => string;
    damaged: () => boolean;
    /** Small fires burning and chapel-bell tolls so far. */
    effects: () => { fires: number; bells: number };
  } {
    return {
      centre: { x: EMBERWICK.x, z: EMBERWICK.z, radius: EMBERWICK.radius },
      props: () => this.world.destruction.propsNear(EMBERWICK.x, EMBERWICK.z, EMBERWICK.radius),
      villagers: () => this.world.villagers.state(),
      townsfolk: () => this.world.townsfolk.state(),
      home: () => {
        const { home } = this.world;
        const { rest } = this.mage;
        return home && { open: home.open, level: home.level, rest: rest.weight > 0 ? rest.kind : null, settled: rest.weight };
      },
      restore: () => this.world.resetRegion('emberwick'),
      alarm: (x, z) => this.world.alarmVillage([{ x, z }]),
      raid: () => ({
        state: this.raid.state,
        raiders: this.enemies.all
          .filter((e) => e.alive && e.groupId === 'raid:emberwick')
          .map((e) => ({ id: e.id, kind: e.kind, x: e.pos.x, z: e.pos.z, hp: e.hp })),
      }),
      interact: () => this.lastInteractLabel,
      damaged: () => this.world.villageDamaged(),
      effects: () => ({ fires: this.world.fires.burning, bells: this.world.bellsRung }),
    };
  }

  /** Voxel formations (#23) of the active zone: info, edits, timing, ground queries. */
  /** Scatter (#20): stats, placements near a point, region at a point, re-seed check. */
  debugScatter(): {
    info: () => World['scatterInfo'];
    near: (x: number, z: number, radius?: number) => ReturnType<NonNullable<World['scatter']>['near']>;
    region: (x: number, z: number) => string;
    deep: (x: number, z: number) => number;
    /** Show or hide every scene object with this name (perf bisection). */
    show: (name: string, visible: boolean) => number;
    tune: (lodScale: number, shadows: boolean) => void;
    casters: () => Record<string, number>;
    grass: () => World['grass']['stats'];
  } {
    return {
      info: () => this.world.scatterInfo,
      near: (x, z, radius = 6) => this.world.scatter?.near(x, z, radius) ?? [],
      region: (x, z) => regionAt(x, z).id,
      deep: (x, z) => this.world.deepWater(x, z),
      tune: (lodScale: number, shadows: boolean) => {
        const field = this.world.scatter;
        if (!field) return;
        field.lodScale = lodScale;
        field.setShadows(shadows);
        field.update(_vecA.set(1e6, 0, 1e6));
      },
      grass: () => ({ ...this.world.grass.stats }),
      casters: () => {
        const out: Record<string, number> = {};
        this.scene.traverseVisible((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || !mesh.castShadow) return;
          const path: string[] = [];
          for (let p: THREE.Object3D | null = o; p && path.length < 3; p = p.parent) if (p.name) path.unshift(p.name);
          const key = path.join('/') || o.type;
          out[key] = (out[key] ?? 0) + 1;
        });
        return out;
      },
      show: (name, visible) => {
        let n = 0;
        this.scene.traverse((o) => {
          if (o.name === name) {
            o.visible = visible;
            n++;
          }
        });
        return n;
      },
    };
  }

  debugVoxels(): {
    info: () => ReturnType<VoxelTerrain['info']>;
    stats: () => (VoxelTerrain['stats'] & { bytes: number; ops: number; worker: VoxelTerrain['workerStats'] }) | null;
    top: (x: number, z: number) => number | null;
    solid: (x: number, y: number, z: number) => boolean;
    carve: (x: number, y: number, z: number, r: number) => number;
    tunnel: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, r: number) => number;
    cut: (path: Array<{ x: number; z: number }>, from: { x: number; z: number }) => number;
    ops: () => number[][];
    ready: () => Promise<void>;
  } {
    const v = (): VoxelTerrain | null => this.world.voxelTerrain;
    return {
      info: () => v()?.info() ?? [],
      stats: () => {
        const t = v();
        return t ? { ...t.stats, bytes: t.bytes, ops: t.editLog.length, worker: { ...t.workerStats } } : null;
      },
      top: (x, z) => v()?.topAt(x, z) ?? null,
      solid: (x, y, z) => v()?.solidAt(x, y, z) ?? false,
      carve: (x, y, z, r) => v()?.carveSphere(x, y, z, r) ?? 0,
      tunnel: (a, b, r) => v()?.carveCapsule(a.x, a.y, a.z, b.x, b.y, b.z, r) ?? 0,
      cut: (path, from) => this.world.slicePath(path, 0.35, from),
      ops: () => (v()?.editLog ?? []).map((op) => op.slice()),
      ready: () => v()?.ready() ?? Promise.resolve(),
    };
  }

  /** Plane slicing (#21): stats, pieces, sources, and a Cleave-shaped cut without the cast. */
  debugSlices(): {
    stats: () => World['slices']['stats'];
    pieces: () => ReturnType<World['slices']['pieceInfo']>;
    sources: () => ReturnType<World['slices']['sourceInfo']>;
    cut: (path: Array<{ x: number; z: number }>, options?: { katana?: boolean; width?: number }) => number;
    plane: (x: number, z: number, normal: { x: number; y: number; z: number }, y?: number) => boolean;
    /** #22: buildings (members standing, timers pending). */
    structures: () => ReturnType<World['structures']['info']>;
    timing: () => World['structures']['timing'];
    /** #22: Voronoi-shatter the standing source nearest (x, z), from an impact at (ix, iy, iz). */
    shatter: (x: number, z: number, impact: { x: number; y: number; z: number }, force?: number) => number;
    /** #60: the last Hollow bodies cut by a Cleave (plane normal, cap tilt in degrees, ms). */
    loose: () => World['slices']['looseCuts'];
  } {
    const slices = this.world.slices;
    return {
      stats: () => ({ ...slices.stats }),
      loose: () => slices.looseCuts.map((c) => ({ ...c, capTilt: [...c.capTilt] })),
      pieces: () => slices.pieceInfo(),
      sources: () => slices.sourceInfo(),
      cut: (path, options = {}) => this.world.slicePath(path, options.width ?? 0.35, this.playerPos, options.katana ? this.camera.position : null),
      plane: (x, z, normal, y) => {
        const found = slices.targetsAlong(x, z, x, z, 0.5);
        const target = found[0];
        if (!target) return false;
        const l = Math.hypot(normal.x, normal.y, normal.z) || 1;
        const n = { x: normal.x / l, y: normal.y / l, z: normal.z / l };
        const py = y ?? target.baseY + Math.min(1.1, target.height * 0.45);
        return slices.sliceNow(target, n.x, n.y, n.z, n.x * x + n.y * py + n.z * z);
      },
      structures: () => this.world.structures.info(),
      timing: () => ({ ...this.world.structures.timing }),
      shatter: (x, z, impact, force = 8) => {
        const list = slices.sourceInfo();
        let best = -1;
        for (let i = 0; i < list.length; i++) {
          if (!list[i].standing) continue;
          if (best < 0 || Math.hypot(list[i].x - x, list[i].z - z) < Math.hypot(list[best].x - x, list[best].z - z)) best = i;
        }
        return best < 0 ? 0 : slices.shatterSource(best, impact, force);
      },
    };
  }

  debugPhysics(): ReturnType<World['physicsDebug']> & {
    walkTo: (x: number, z: number) => void;
    shove: (id: number, dx: number, dz: number, knockback: number) => boolean;
  } {
    return {
      ...this.world.physicsDebug(),
      walkTo: (x: number, z: number) => {
        this.moveTarget = new THREE.Vector3(x, this.world.heightAt(x, z), z);
      },
      shove: (id: number, dx: number, dz: number, knockback: number) => {
        const enemy = this.enemies.all.find((entry) => entry.id === id);
        if (!enemy) return false;
        this.enemies.react(enemy, new THREE.Vector3(dx, 0, dz).normalize(), knockback, 0, 0);
        return true;
      },
    };
  }

  /** Per-entity hero hitstop (#6); the camera keeps moving at real dt. */
  freezeHero(seconds: number): void {
    this.heroFreeze = Math.max(this.heroFreeze, seconds);
    // #17: long hitstops muffle the music (the time-stop feel).
    if (seconds >= 0.06) this.audio.muffleMusic(seconds * 2.5);
  }

  /** Legacy call-site bridge: route cast-level flourishes through profiles. */
  protected impactFrame(kind: 'hit' | 'heavy' | 'critical' | 'magic', accent = '#ffe4a8'): void {
    void accent;
    const profile = kind === 'critical' ? 'crit' : kind === 'heavy' ? 'heavy' : 'medium';
    this.feedback?.impact(profile);
  }
  protected spawnClickRipple(position: THREE.Vector3): void {}
  protected setupInput(): void {}
  protected setupAimMarkers(): void {}
  protected resizeCleaveOverlay(): void {}
  protected restoreTitleScene(): void {}
  protected castSpell(spell: Exclude<SpellId, 'bolt'>): void {}
  protected beginCharge(spell: ChargeSpell): void {}
  protected beginCleave(): void {}
  /** What the hero has stored up or running, for the row above the skill bar: each layer of skills adds its own. */
  protected effects(out: EffectChip[]): void { void out; }
  /* Filled by later layers (CameraDirector, Game). */
  protected update(dt: number): void {}
  protected applyCameraOverride(): void {}
  protected toggleFlight(): void {}

}
