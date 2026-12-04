import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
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
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { HitInfo } from '../game/Enemies';

type GameMode = 'title' | 'intro' | 'playing' | 'dead' | 'victory';

export type QualityPreset = 'low' | 'med' | 'high';

export interface GameOptions {
  /** Show the perf HUD (`?debug=1`). */
  debugHud?: boolean;
  /** Fixed render-scale preset (`?quality=low|med|high`). */
  quality?: QualityPreset;
  /** Seed gameplay RNG before the world is built. */
  seed?: number;
  /** Boot muted (`?mute=1`). */
  muted?: boolean;
}

export interface GameStateSnapshot {
  mode: GameMode;
  fps: number;
  frameMs: number;
  p50: number;
  p95: number;
  drawCalls: number;
  triangles: number;
  player: {
    pos: { x: number; y: number; z: number };
    hp: number;
    maxHp: number;
    focus: number;
    maxFocus: number;
    level: number;
    classId: ClassId | null;
    heroId: HeroId | null;
  } | null;
  enemies: Array<{
    id: number;
    kind: string;
    pos: { x: number; y: number; z: number };
    hp: number;
    maxHp: number;
    state: string;
  }>;
  cooldowns: Record<string, number>;
  timeScale: number;
  seed: number;
  paused: boolean;
  inCombat: boolean;
}

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  p50: number;
  p95: number;
  worst: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  heapMb: number | null;
  samples: number;
}

interface PendingStrike {
  timer: number;
  kind: 'single' | 'area';
  center: THREE.Vector3;
  radius: number;
  baseDamage: number;
  color: number;
  heavy: boolean;
  enemy?: Enemy;
  crit?: boolean;
  scale?: number;
  frame?: 'hit' | 'heavy' | 'critical' | 'magic';
  nova?: boolean;
  craterRadius?: number;
  craterDepth?: number;
}

interface PendingArt {
  timer: number;
  fire: () => void;
}

interface ClickRipple {
  mesh: THREE.Mesh;
  timer: number;
  duration: number;
}

interface PendingBeam {
  timer: number;
  from: THREE.Vector3;
  end: THREE.Vector3;
  damage: number;
}

interface PendingNova {
  timer: number;
  radius: number;
  damage: number;
}

interface InteractTarget {
  kind: 'shrine' | 'crown';
  shrine?: ShrineId;
  label: string;
  distance: number;
}

const INTRO_DURATION = 3.25;
const PLAYER_BOUNDS = { x: 71, zMin: -75, zMax: 71 };
const FLIGHT_BOUNDS = { maxX: 102, minZ: -104, maxZ: 96, ceiling: 128 };
const FLIGHT_COLOR = 0xd8f7ff;
const ARCANE = 0xc8ffe6;
const VOID = 0x8a4dff;
const AZURE = 0x4adfff;
const TIDE = 0x6fd8ee;
const STORM = 0xbfe9ff;
const CHARGE_MAX: Record<'rasengan' | 'zoltraak' | 'thunder', number> = {
  rasengan: 2.35,
  zoltraak: 1.65,
  thunder: 2.1,
};
const CHARGE_KEYS: Record<'rasengan' | 'zoltraak' | 'thunder', string> = {
  rasengan: 'Digit7',
  zoltraak: 'Digit5',
  thunder: 'Digit0',
};
/** Key 8 releases the stance; the remaining eleven keys map to the eleven forms. */
const TIDAL_FORM_TOTALS = TIDAL_FORMS.map((form) => form.cooldown);
const TIDAL_FORM_KEYS: Record<string, number> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
  Digit7: 6,
  Digit9: 7,
  Digit0: 8,
  Minus: 9,
  Equal: 10,
};
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _screen = new THREE.Vector3();

function smoothstep(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function distanceXZ(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function distanceToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 0.0001 ? ((px - ax) * dx + (pz - az) * dz) / lengthSq : 0;
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * clamped), pz - (az + dz * clamped));
}

function hexColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/** Frame-rate independent angular damping along the shortest arc. */
function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = ((target - current + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function parseShrineGroup(groupId: string): ShrineId | null {
  if (!groupId.startsWith('shrine:')) return null;
  const id = groupId.slice('shrine:'.length);
  if (id === 'verdant' || id === 'tide' || id === 'sun') return id;
  return null;
}

export class Game {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private fxaa: ShaderPass;
  private timer = new THREE.Timer();
  private elapsed = 0;
  private mode: GameMode = 'title';
  private started = false;
  private readyShown = false;

  private world: World;
  private mage: Mage;
  private mageLod!: DetailLod;
  private vfx: SpellVfx;
  private audio: AudioDirector;
  private enemies: EnemyManager;
  private ui: UI;
  private pilgrim: Pilgrim | null = null;

  private playerPos = new THREE.Vector3();
  private playerFacing = Math.PI;
  private playerSpeed = 0;
  private castTimer = 0;
  private castKind: 'bolt' | 'nova' | 'beam' | 'heal' = 'bolt';
  private charge: { spell: 'rasengan' | 'zoltraak' | 'thunder'; time: number } | null = null;
  private chargeRatio = 0;
  private cleaveArmed = false;
  private cleaveDrawing = false;
  private cleavePointer: number | null = null;
  private cleaveScreen: Array<{ x: number; y: number }> = [];
  private cleaveWorld: THREE.Vector3[] = [];
  private cleaveCanvas!: HTMLCanvasElement;
  private cleaveCtx: CanvasRenderingContext2D | null = null;
  private tidalTimer = 0;
  private tidalGrace = 0;
  private tidalFormCooldowns = new Array<number>(TIDAL_FORMS.length).fill(0);
  private readonly flight = new FlightController();
  private flightAmount = 0;
  private flightBank = 0;
  private flightPitch = 0;
  private flightSpeed = 0;
  private flightBoosting = false;
  private flightCameraPull = 0;
  private flightCameraRoll = 0;
  private flightEmit = 0;
  private wardTimer = 0;
  private wardHp = 0;
  private wardMaxHp = 1;
  private hurtTimer = 0;
  private moveTarget: THREE.Vector3 | null = null;
  private selectedEnemy: Enemy | null = null;
  private breakTarget: BreakableTarget | null = null;
  private activeShrine: ShrineId | null = null;
  private bossSpawned = false;
  private victoryTimer = 0;
  private victoryShown = false;
  private lastBossClear = 0;

  private keys = new Set<string>();
  private pointerNDC = new THREE.Vector2(0, 0);
  private pointerInside = false;
  private pointerDirty = false;
  private lastAimSample = -1;
  private aimPoint: THREE.Vector3 | null = null;
  private hoveredEnemy: Enemy | null = null;
  private raycaster = new THREE.Raycaster();
  private orbitDragging = false;
  private lastPointer = new THREE.Vector2();
  private cameraYaw = 0;
  private cameraPitch = 0.3;
  private cameraDistance = 9.8;
  private cameraDistanceTarget = 9.8;
  private cameraLookTarget = new THREE.Vector3();
  private cameraLead = new THREE.Vector3();
  private cameraLeadTarget = new THREE.Vector3();
  private aimMarkerTarget = new THREE.Vector3();
  private aimMarkerPlaced = false;
  private dash: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number } | null = null;
  private dashEmit = 0;
  private dashColor = 0x9ff6e7;
  private dashCooldown = 0;
  private jumpOffset = 0;
  private jumpVelocity = 0;
  private airborne = false;
  private hitstop = 0;
  private fovKick = 0;
  private rollKick = 0;

  private frameSamples = 0;
  private frameAccumulator = 0;
  private qualityScale = window.matchMedia?.('(pointer: coarse)')?.matches ? 0.9 : 1;
  private qualityCooldown = 0;
  private qualityWarmup = 0;
  private introFromPos = new THREE.Vector3();
  private introFromLook = new THREE.Vector3();
  private introTime = 0;
  private combatTimer = 0;
  private inCombat = false;
  private currentMood: 'explore' | 'combat' | 'boss' | 'victory' = 'explore';
  private shakeAmount = 0;
  private shakeTime = 0;
  private shakeTimer = 0;
  private strikeQueue: PendingStrike[] = [];
  private pendingBeams: PendingBeam[] = [];
  private pendingNovas: PendingNova[] = [];
  private pendingArts: PendingArt[] = [];
  private clickRipples: ClickRipple[] = [];
  private hintSet = new Set<string>();
  private aimMarker: THREE.Group;
  private aimRing: THREE.Mesh;
  private targetMarker: THREE.Group;
  private targetRing: THREE.Mesh;
  private targetInner: THREE.Mesh;
  private lastInteractLabel = '';
  private lastAlpha = 1;
  private saveAccumulator = 0;
  private panelPaused = false;
  private uiBossVisible = false;
  private preferredMuted = false;
  private disposers: (() => void)[] = [];
  private destroyed = false;

  private readonly options: GameOptions;
  readonly events = new TypedEventBus<CombatEventMap>();
  readonly scheduler = new CombatScheduler();
  private debugHitCount = 0;
  private debugHitLog: Array<{
    source: string;
    weight: HitWeight;
    amount: number;
    crit: boolean;
    dir: { x: number; y: number; z: number };
    point: { x: number; y: number; z: number };
  }> = [];
  private timeScale = 1;
  private debugPaused = false;
  private debugPendingSteps = 0;
  private debugStepWaiters: Array<() => void> = [];
  private debugNeedsRender = true;
  private cameraOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private frameTimes: number[] = [];
  private lastFrameMs = 0;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private perfHud: PerfHud | null = null;
  private perfPaintAccumulator = 0;

  constructor(container: HTMLElement, options: GameOptions = {}) {
    this.options = options;
    this.container = container;
    this.timer.connect(document);
    const canvasHost = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.id = 'game-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute(
      'aria-label',
      'AURELITH. A third-person fantasy role-playing game.',
    );
    canvasHost.appendChild(this.renderer.domElement);
    this.cleaveCanvas = document.getElementById('cleave-overlay') as HTMLCanvasElement;
    this.cleaveCtx = this.cleaveCanvas?.getContext('2d') ?? null;
    this.resizeCleaveOverlay();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8cbdd2);
    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.12,
      560,
    );
    this.camera.position.set(0, 7, 26);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.36,
      0.56,
      0.88,
    );
    this.composer.addPass(this.bloom);
    this.fxaa = new ShaderPass(FXAAShader);
    const captureRatio = Math.min(window.devicePixelRatio || 1, 1.65);
    this.fxaa.material.uniforms['resolution'].value.set(
      1 / (window.innerWidth * captureRatio),
      1 / (window.innerHeight * captureRatio),
    );
    this.composer.addPass(this.fxaa);
    this.composer.addPass(new OutputPass());

    this.world = new World(this.scene, this.renderer);
    this.mage = new Mage(this.scene);
    this.mage.staffOrb.userData.noLod = true;
    this.mage.root.rotation.order = 'YXZ';
    this.mageLod = new DetailLod(this.mage.root, 0.09);
    pruneShadowCasters(this.mage.root, 60);
    this.vfx = new SpellVfx(this.scene);
    this.audio = new AudioDirector();

    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);

    const aim = this.createAimMarker();
    this.aimMarker = aim.group;
    this.aimRing = aim.ring;
    const target = this.createTargetMarker();
    this.targetMarker = target.group;
    this.targetRing = target.ring;
    this.targetInner = target.inner;

    this.enemies = new EnemyManager(this.scene, this.world, this.vfx, {
      onPlayerHit: (amount, heavy, source) => this.onPlayerHit(amount, heavy, source),
      onEnemyDamaged: (enemy, amount, crit) => this.onEnemyDamaged(enemy, amount, crit),
      onEnemyDeath: (enemy) => this.onEnemyDeath(enemy),
      onGroupCleared: (groupId) => this.onGroupCleared(groupId),
    });

    this.ui = new UI({
      onClassChosen: (classId, heroId, sandbox) => this.startNewJourney(classId, heroId, sandbox),
      onContinue: () => this.continueJourney(),
      onSpell: (spell) => this.castFromUI(spell),
      onInteract: () => this.interact(),
      onRespawn: () => this.respawn(),
      onVictoryContinue: () => this.continueAfterVictory(),
      onToggleMute: () => this.toggleMute(),
      onDash: () => this.performShiftDash(),
      onJump: () => this.jump(),
      onTidalForm: (index) => this.castTidalForm(index),
      onTidalExit: () => this.exitTidal('released'),
      onPanelOpened: () => this.onPanelOpened(),
      onPanelClosed: () => this.onPanelClosed(),
      onReturnToTitle: () => this.returnToTitle(),
      onAutoEquipChanged: (value) => this.setAutoEquip(value),
      onEquipItem: (itemId) => this.equipItem(itemId),
      onDiscardItem: (itemId) => this.discardItem(itemId),
      onUnlockSkill: (skillId) => this.unlockSkill(skillId),
    });
    this.ui.attachMinimap(this.world.locations);

    this.restoreTitleScene();
    this.setupInput();
    this.setupResize();
    if (this.options.seed !== undefined) setSeed(this.options.seed);
    this.preferredMuted = Boolean(this.options.muted);
    if (this.options.quality) {
      this.qualityScale =
        this.options.quality === 'low' ? 0.72 : this.options.quality === 'med' ? 0.86 : 1;
    }
    if (this.options.debugHud) this.perfHud = new PerfHud();

    this.applyQualityScale();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  private restoreTitleScene(): void {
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

  ready(): void {
    if (this.readyShown) return;
    this.readyShown = true;
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // Some drivers compile lazily; the first rendered frame will handle it.
    }
    this.ui.hideBoot();
    const save = Pilgrim.load();
    this.preferredMuted = save?.muted ?? localStorage.getItem('aurelith.muted') === '1';
    if (save) {
      if (save.heroId === 'seraphine' || save.heroId === 'elian') this.mage.setHero(save.heroId);
      if (save.classId) this.mage.setClass(save.classId);
    }
    this.ui.showTitle(Pilgrim.hasSave(), save);
    this.ui.setMuted(this.preferredMuted);
  }

  private setupResize(): void {
    const onResize = (): void => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      const ratio = Math.min(window.devicePixelRatio || 1, 1.65);
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setPixelRatio(ratio);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.fxaa.material.uniforms['resolution'].value.set(
        1 / (window.innerWidth * ratio),
        1 / (window.innerHeight * ratio),
      );
      this.resizeCleaveOverlay();
    };
    window.addEventListener('resize', onResize);
    this.disposers.push(() => window.removeEventListener('resize', onResize));
  }

  private resizeCleaveOverlay(): void {
    if (!this.cleaveCanvas || !this.cleaveCtx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cleaveCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    this.cleaveCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
    this.cleaveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawCleaveOverlay();
  }

  private setupInput(): void {
    const canvas = this.renderer.domElement;

    const keydown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (event.code === 'Escape') {
        const handled = this.ui.handleEscape();
        if (!handled && this.mode === 'playing') this.ui.openPanel('journal');
        event.preventDefault();
        return;
      }
      if (this.ui.hasOpenPanel()) {
        if (this.ui.isConfirmOpen()) return;
        if (event.code === 'KeyI') this.ui.togglePanel('gear');
        else if (event.code === 'KeyK') this.ui.togglePanel('skills');
        else if (event.code === 'KeyM') this.toggleMute();
        return;
      }
      if (this.mode === 'title') {
        const interactiveTarget =
          event.target instanceof HTMLElement &&
          event.target.closest('button, a, input, label, select, textarea') !== null;
        if (event.code === 'KeyM') this.toggleMute();
        else if ((event.code === 'Enter' || event.code === 'Space') && !interactiveTarget) {
          event.preventDefault();
          this.ui.activateTitlePrimary();
        }
        return;
      }

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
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
        if (event.code === 'Digit8') {
          this.exitTidal('released');
          return;
        }
        const formIndex = TIDAL_FORM_KEYS[event.code];
        if (formIndex !== undefined) {
          this.castTidalForm(formIndex);
          return;
        }
      }

      switch (event.code) {
        case 'Digit1':
          this.castSpell('starfall');
          break;
        case 'Digit2':
          this.castSpell('nova');
          break;
        case 'Digit3':
          this.castSpell('beam');
          break;
        case 'Digit4':
          this.castSpell('mend');
          break;
        case 'Digit5':
          this.beginCharge('zoltraak');
          break;
        case 'Digit6':
          this.castSpell('purple');
          break;
        case 'Digit7':
          this.beginCharge('rasengan');
          break;
        case 'Digit8':
          this.castSpell('breath');
          break;
        case 'Digit9':
          this.beginCleave();
          break;
        case 'Digit0':
          this.beginCharge('thunder');
          break;
        case 'KeyQ':
          this.castSpell('ward');
          break;
        case 'KeyF':
          this.toggleFlight();
          break;
        case 'Space':
          this.jump();
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          if (!this.flight.active) this.performShiftDash();
          break;
        case 'KeyE':
          this.interact();
          break;
        case 'KeyI':
          this.ui.togglePanel('gear');
          break;
        case 'KeyK':
          this.ui.togglePanel('skills');
          break;
        case 'KeyM':
          this.toggleMute();
          break;
        default:
          break;
      }
    };

    const keyup = (event: KeyboardEvent): void => {
      this.keys.delete(event.code);
      if (!this.charge) return;
      const code = CHARGE_KEYS[this.charge.spell];
      if (event.code === code) this.releaseCharge();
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
      if (this.cleaveArmed) {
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
        } else {
          this.moveTarget = ground.clone();
          this.moveTarget.y = this.world.heightAt(ground.x, ground.z);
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
      this.moveTarget = ground.clone();
      this.moveTarget.y = this.world.heightAt(ground.x, ground.z);
      this.clearTarget();
      this.spawnClickRipple(this.moveTarget);
      this.fireHint('walked', 'The meadow answers. Seek the three Halo Stones.', 3600);
    };

    const pointermove = (event: PointerEvent): void => {
      updatePointer(event);
      if (this.cleaveDrawing) {
        this.appendCleavePoint(event);
        return;
      }
      if (this.orbitDragging) {
        const dx = event.clientX - this.lastPointer.x;
        const dy = event.clientY - this.lastPointer.y;
        this.lastPointer.set(event.clientX, event.clientY);
        this.cameraYaw -= dx * 0.0045;
        this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + dy * 0.0028, 0.19, 0.95);
      }
    };

    const pointerup = (event: PointerEvent): void => {
      if (event.button === 2) {
        this.orbitDragging = false;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        return;
      }
      if (this.cleaveDrawing && event.pointerId === this.cleavePointer) {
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
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.keys.clear();
        this.cancelCharge();
        this.cancelCleave();
      }
    });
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
      canvas.removeEventListener('pointerdown', pointerdown);
      canvas.removeEventListener('pointermove', pointermove);
      canvas.removeEventListener('pointerup', pointerup);
      canvas.removeEventListener('pointercancel', pointerup);
      canvas.removeEventListener('pointerleave', pointerleave);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', contextmenu);
    });
  }

  private createAimMarker(): { group: THREE.Group; ring: THREE.Mesh } {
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

  private createTargetMarker(): {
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

  private animate(): void {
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

  private applyCameraOverride(): void {
    if (!this.cameraOverride) return;
    this.camera.position.copy(this.cameraOverride.pos);
    this.camera.lookAt(this.cameraOverride.look);
  }

  private captureRenderInfo(): void {
    const info = this.renderer.info;
    this.lastDrawCalls = info.render.calls;
    this.lastTriangles = info.render.triangles;
  }

  private renderFrame(): void {
    this.renderer.info.reset();
    this.composer.render();
    this.captureRenderInfo();
  }

  private recordFrame(raw: number): void {
    const ms = Math.min(250, raw * 1000);
    this.lastFrameMs = ms;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    if (!this.perfHud) return;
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
      },
      performance.now(),
    );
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

  private resolveStepWaiters(): void {
    const waiters = this.debugStepWaiters;
    this.debugStepWaiters = [];
    for (const resolve of waiters) resolve();
  }

  private renderPixelRatio(): number {
    const base = Math.min(window.devicePixelRatio || 1, 1.65);
    return Math.max(0.72, base * this.qualityScale);
  }

  private applyQualityScale(): void {
    this.world.setQuality(this.qualityScale);
    const ratio = this.renderPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.fxaa.material.uniforms['resolution'].value.set(
      1 / (window.innerWidth * ratio),
      1 / (window.innerHeight * ratio),
    );
  }

  /**
   * Keeps the experience fluid on weaker GPUs rather than dropping the entire
   * frame rate. Resolution eases down before visual effects are sacrificed.
   */
  private updateAdaptiveQuality(raw: number): void {
    if (this.mode !== 'playing' || this.ui.hasOpenPanel() || document.hidden) {
      this.frameSamples = 0;
      this.frameAccumulator = 0;
      return;
    }
    const sample = Math.min(0.12, Math.max(0.001, raw));
    if (this.qualityWarmup < 2.5) {
      this.qualityWarmup += sample;
      return;
    }
    this.frameAccumulator += sample;
    this.frameSamples += 1;
    this.qualityCooldown -= sample;
    if (this.frameSamples < 120) return;
    const average = this.frameAccumulator / this.frameSamples;
    this.frameSamples = 0;
    this.frameAccumulator = 0;
    if (this.qualityCooldown > 0) return;
    if (average > 0.027 && this.qualityScale > 0.73) {
      this.qualityScale = Math.max(0.72, this.qualityScale - 0.12);
      this.qualityCooldown = 3.5;
      this.applyQualityScale();
    } else if (average < 0.0165 && this.qualityScale < 1) {
      this.qualityScale = Math.min(1, this.qualityScale + 0.05);
      this.qualityCooldown = 5;
      this.applyQualityScale();
    }
  }

  private update(dt: number): void {
    // Heavy impacts earn a beat of stillness; the simulation eases for a few
    // frames while the camera keeps its momentum.
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      dt *= 0.18;
    }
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

  private updateMovement(dt: number): number {
    if (!this.pilgrim || this.pilgrim.dead) return 0;
    if (this.flight.active) return this.updateFlight(dt);
    this.updateJump(dt);
    if (this.dash) {
      const dash = this.dash;
      dash.t += dt;
      const u = Math.min(1, dash.t / dash.dur);
      const ease = 1 - (1 - u) * (1 - u) * (1 - u);
      this.playerPos.x = THREE.MathUtils.lerp(dash.from.x, dash.to.x, ease);
      this.playerPos.z = THREE.MathUtils.lerp(dash.from.z, dash.to.z, ease);
      this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z) + this.jumpOffset;
      this.playerFacing = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
      this.dashEmit -= dt;
      if (this.dashEmit <= 0 && u < 0.92) {
        this.dashEmit = 0.045;
        this.vfx.stepTrail(this.playerPos, this.dashColor);
      }
      if (u >= 1) {
        this.dash = null;
        this.vfx.streakBurst(this.playerPos, this.dashColor, 0.85, 6);
      }
      return 9.2 * (1 - u * 0.55);
    }
    let dx = 0;
    let dz = 0;
    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      dx += forwardX;
      dz += forwardZ;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      dx -= forwardX;
      dz -= forwardZ;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      dx += rightX;
      dz += rightZ;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      dx -= rightX;
      dz -= rightZ;
    }

    const usingKeys = Math.hypot(dx, dz) > 0.01;
    if (usingKeys) {
      this.moveTarget = null;
    } else if (this.moveTarget) {
      dx = this.moveTarget.x - this.playerPos.x;
      dz = this.moveTarget.z - this.playerPos.z;
      if (Math.hypot(dx, dz) < 0.24) {
        this.moveTarget = null;
        return 0;
      }
    }

    const length = Math.hypot(dx, dz);
    if (length < 0.001) {
      const ground = this.world.heightAt(this.playerPos.x, this.playerPos.z);
      this.playerPos.y = this.airborne
        ? ground + this.jumpOffset
        : THREE.MathUtils.damp(this.playerPos.y, ground, 18, dt);
      return 0;
    }
    dx /= length;
    dz /= length;
    const speed = this.pilgrim.stats.moveSpeed * (this.charge ? 0.68 : 1) * (this.tidalTimer > 0 ? 1.1 : 1);
    const arrival = this.moveTarget
      ? 0.28 + 0.72 * smoothstep(Math.min(1, distanceXZ(this.playerPos, this.moveTarget) / 1.6))
      : 1;
    const step = speed * dt * arrival;
    let nextX = THREE.MathUtils.clamp(this.playerPos.x + dx * step, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x);
    let nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * step,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );

    if (this.moveTarget) {
      const remaining = Math.hypot(this.moveTarget.x - nextX, this.moveTarget.z - nextZ);
      if (remaining < 0.2) {
        nextX = this.moveTarget.x;
        nextZ = this.moveTarget.z;
        this.moveTarget = null;
      }
    }

    const nextHeight = this.world.heightAt(nextX, nextZ);
    const currentHeight = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    // Keep the pilgrim off near-vertical cliff faces while allowing rolling meadow slopes.
    const slope = Math.abs(nextHeight - currentHeight) / Math.max(0.001, step);
    if (slope < 2.1) {
      this.playerPos.x = nextX;
      this.playerPos.z = nextZ;
      this.playerPos.y = this.airborne
        ? nextHeight + this.jumpOffset
        : THREE.MathUtils.damp(this.playerPos.y, nextHeight, 24, dt);
      this.playerFacing = Math.atan2(dx, dz);
      return speed * arrival;
    }
    if (this.moveTarget) this.moveTarget = null;
    this.playerFacing = Math.atan2(dx, dz);
    return 0;
  }

  private updateFacing(dt: number): void {
    if (!this.mage) return;
    // While running, the body follows the feet. On a planted cast, it turns to the mark.
    if (this.playerSpeed < 0.2 && this.selectedEnemy?.alive) {
      const dist = distanceXZ(this.playerPos, this.selectedEnemy.pos);
      if (dist < 16) {
        this.playerFacing = Math.atan2(
          this.selectedEnemy.pos.x - this.playerPos.x,
          this.selectedEnemy.pos.z - this.playerPos.z,
        );
      }
    }
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, false);
    void dt;
  }

  private updateMage(dt: number): void {
    if (!this.mage) return;
    this.mageLod.update(this.camera.position.distanceTo(this.playerPos));
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, false);
    const jumpLean = this.airborne
      ? THREE.MathUtils.clamp(this.jumpVelocity * 0.014, -0.07, 0.075)
      : 0;
    const flightLean = this.flightPitch * this.flightAmount;
    this.mage.root.rotation.x = THREE.MathUtils.damp(
      this.mage.root.rotation.x,
      jumpLean + flightLean,
      8.5,
      dt,
    );
    this.mage.root.rotation.z = THREE.MathUtils.damp(
      this.mage.root.rotation.z,
      this.flightBank * this.flightAmount,
      7.5,
      dt,
    );
    if (this.castTimer > 0) this.castTimer = Math.max(0, this.castTimer - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.mage.update(dt, this.elapsed, {
      speed: this.flight.active ? this.flightSpeed : this.playerSpeed,
      casting: this.castTimer > 0 ? this.castKind : null,
      hurt: this.hurtTimer > 0,
      flight: this.flightAmount,
      flightBank: this.flightBank,
      flightPitch: this.flightPitch,
    });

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

  private updateTitleCamera(dt: number, immediate: boolean): void {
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

  private updateIntroCamera(dt: number): void {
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

  private getFollowPosition(): THREE.Vector3 {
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

  private updateFollowCamera(dt: number, slow: boolean): void {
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

  private combatKick(strength: number): void {
    this.fovKick = Math.min(9, this.fovKick + strength);
    this.rollKick += (Math.random() - 0.5) * strength * 0.009;
    this.hitstop = Math.max(this.hitstop, Math.min(0.075, strength * 0.012));
  }

  private updateVictoryCamera(dt: number): void {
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

  private renderHUD(dt: number, inCombat: boolean): void {
    if (!this.pilgrim) return;
    this.ui.updateVitals(this.pilgrim, inCombat);
    if (this.flight.active) {
      this.ui.setFlight({
        speed: this.flightSpeed,
        altitude: this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z),
        landing: this.flight.landing,
        boosting: this.flightBoosting,
      });
      this.ui.setDashCooldown(0);
    } else {
      this.ui.setFlight(null);
      this.ui.setDashCooldown(this.dashCooldown);
    }
    this.ui.setWard(
      this.wardTimer > 0
        ? { remaining: this.wardTimer, ratio: this.wardHp / Math.max(1, this.wardMaxHp) }
        : null,
    );
    this.ui.setTarget(
      this.selectedEnemy?.alive
        ? {
            name: this.enemyDisplayName(this.selectedEnemy),
            hp: this.selectedEnemy.hp,
            maxHp: this.selectedEnemy.maxHp,
            kind: this.selectedEnemy.kind,
            level: this.selectedEnemy.level,
          }
        : null,
    );
    this.ui.updateMinimap(
      this.playerPos,
      this.playerFacing,
      this.selectedEnemy?.alive ? { x: this.selectedEnemy.pos.x, z: this.selectedEnemy.pos.z } : null,
      this.elapsed,
    );
    this.ui.setTidalMode(
      this.tidalTimer > 0,
      this.tidalTimer,
      this.tidalFormCooldowns,
      TIDAL_FORM_TOTALS,
    );

    const boss = this.enemies.activeBoss;
    if (boss) {
      this.ui.setBoss(boss, boss.hp / boss.maxHp);
      this.uiBossVisible = true;
    } else if (this.uiBossVisible) {
      this.ui.hideBoss();
      this.uiBossVisible = false;
    }
    void dt;
  }

  private enemyDisplayName(enemy: Enemy): string {
    if (enemy.kind === 'wisp') return 'Hollow Wisp';
    if (enemy.kind === 'golem') return 'Mossbound Golem';
    return 'The Hollow Warden';
  }

  private updateCombatState(dt: number): void {
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    const nearbyAggro = this.enemies.all.some(
      (enemy) =>
        enemy.alive && enemy.aggro && distanceXZ(this.playerPos, enemy.pos) < 25,
    );
    const bossActive = Boolean(this.enemies.activeBoss);
    this.inCombat = this.combatTimer > 0 || nearbyAggro || bossActive || this.activeShrine !== null;
    if (!this.inCombat && this.mode === 'playing') {
      // The hero recovers in safety; the Pilgrim handles the actual regeneration.
    }
  }

  private updateAudioMood(): void {
    let mood: 'explore' | 'combat' | 'boss' | 'victory' = 'explore';
    if (this.mode === 'victory' || this.victoryTimer > 0) mood = 'victory';
    else if (this.enemies.activeBoss) mood = 'boss';
    else if (this.inCombat) mood = 'combat';
    if (mood !== this.currentMood && this.started) {
      this.currentMood = mood;
      this.audio.setMood(mood);
    }
  }

  private updateAim(): void {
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

  private updateAimMarker(dt: number): void {
    if (this.aimMarker.visible) {
      const follow = 1 - Math.exp(-24 * dt);
      this.aimMarker.position.lerp(this.aimMarkerTarget, follow);
      this.aimRing.scale.setScalar(1 + Math.sin(this.elapsed * 3.2) * 0.075);
    } else {
      this.aimMarkerPlaced = false;
    }
  }

  private updateTargetMarker(): void {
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

  private updateRipples(dt: number): void {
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

  private spawnClickRipple(position: THREE.Vector3): void {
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

  private pickEnemy(): Enemy | null {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    return this.enemies.raycast(this.raycaster);
  }

  /** Slightly forgiving hit test for small or swiftly moving Hollow. */
  private pickEnemyNearScreen(screenX: number, screenY: number, tolerance = 42): Enemy | null {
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

  private groundAtPointer(): THREE.Vector3 | null {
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
  private groundAlongRay(ray: THREE.Ray): THREE.Vector3 | null {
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

  private selectEnemy(enemy: Enemy): void {
    this.selectedEnemy = enemy;
    this.breakTarget = null;
    this.enemies.setSelected(enemy);
    this.moveTarget = null;
  }

  private clearTarget(): void {
    this.selectedEnemy = null;
    this.breakTarget = null;
    this.enemies.setSelected(null);
    this.targetMarker.visible = false;
  }

  private tryBasicAttack(): boolean {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return false;
    if (this.pilgrim.cooldowns.bolt > 0) return false;
    const cls = HERO_CLASSES[this.pilgrim.classId];
    const stats = this.pilgrim.stats;
    const rawDamage = stats.attackPower * cls.basicDamage * (0.92 + rand() * 0.16);
    // A deliberately clicked tree/rock/hut wins over any nearby Hollow.
    if (this.breakTarget) {
      const breakable = this.breakTarget;
      const reach = Math.hypot(this.playerPos.x - breakable.x, this.playerPos.z - breakable.z);
      if (reach <= cls.basicRange + breakable.radius) {
        this.attackBreakable(breakable, cls, rawDamage);
        return true;
      }
      this.showPlayerStatus('Out of range');
      return false;
    }
    let target = this.selectedEnemy;
    if (!target?.alive) {
      target = this.enemies.nearest(this.playerPos, cls.basicRange);
      if (!target) return false;
      this.selectEnemy(target);
    }
    const distance = distanceXZ(this.playerPos, target.pos);
    if (distance > cls.basicRange) {
      this.showPlayerStatus('Out of range');
      return false;
    }
    const facing = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
    this.playerFacing = facing;
    this.combatTimer = 5;
    this.pilgrim.startCooldown('bolt', cls.basicCooldown);
    this.ui.pulseSpell('bolt');
    this.events.emit('cast', {
      id: 'basic',
      source: 'player',
      point: target.pos.clone(),
    });

    if (cls.basicKind === 'cleave') {
      this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.2);
      this.audio.impact(false);
      this.mage.cast('bolt');
      this.castKind = 'bolt';
      this.castTimer = 0.34;
      const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
      const center = this.playerPos.clone().addScaledVector(forward, 2.0);
      center.y = this.world.heightAt(center.x, center.z) + 0.35;
      this.strikeQueue.push({
        timer: 0.1,
        kind: 'area',
        center,
        radius: 2.8,
        baseDamage: rawDamage,
        color: cls.basicColor,
        heavy: false,
      });
      return true;
    }

    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const to = new THREE.Vector3(
      target.pos.x,
      target.pos.y + target.model.height * (cls.basicKind === 'arrow' ? 0.62 : 0.55),
      target.pos.z,
    );
    this.vfx.bolt(from, to, cls.basicColor, cls.basicKind === 'arrow' ? 0.68 : 1);
    this.audio.cast('bolt');
    this.mage.cast('bolt');
    this.castKind = 'bolt';
    this.castTimer = 0.4;
    const rolled = this.rollDamage(rawDamage);
    this.strikeQueue.push({
      timer: cls.basicKind === 'arrow' ? 0.13 : 0.18,
      kind: 'single',
      center: to.clone(),
      radius: 0,
      baseDamage: rolled.damage,
      color: cls.basicColor,
      heavy: false,
      enemy: target,
      crit: rolled.crit,
    });
    return true;
  }

  /** A manual strike at an explicitly clicked tree, boulder or ruin. */
  private attackBreakable(target: BreakableTarget, cls: HeroClassDefinition, rawDamage: number): void {
    if (!this.pilgrim) return;
    const facing = Math.atan2(target.x - this.playerPos.x, target.z - this.playerPos.z);
    this.playerFacing = facing;
    this.combatTimer = 5;
    this.pilgrim.startCooldown('bolt', cls.basicCooldown);
    this.ui.pulseSpell('bolt');
    const groundY = this.world.heightAt(target.x, target.z);
    if (cls.basicKind === 'cleave') {
      this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.2);
      this.audio.impact(false);
      this.mage.cast('bolt');
      this.castKind = 'bolt';
      this.castTimer = 0.34;
      this.strikeQueue.push({
        timer: 0.1,
        kind: 'area',
        center: new THREE.Vector3(target.x, groundY + target.height * 0.4, target.z),
        radius: 2.8,
        baseDamage: rawDamage,
        color: cls.basicColor,
        heavy: false,
      });
    } else {
      this.mage.root.updateMatrixWorld(true);
      const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
      const to = new THREE.Vector3(target.x, groundY + target.height * 0.52, target.z);
      this.vfx.bolt(from, to, cls.basicColor, cls.basicKind === 'arrow' ? 0.68 : 1);
      this.audio.cast('bolt');
      this.mage.cast('bolt');
      this.castKind = 'bolt';
      this.castTimer = 0.4;
      const rolled = this.rollDamage(rawDamage);
      this.strikeQueue.push({
        timer: cls.basicKind === 'arrow' ? 0.13 : 0.18,
        kind: 'single',
        center: to,
        radius: 0,
        baseDamage: rolled.damage,
        color: cls.basicColor,
        heavy: false,
        crit: rolled.crit,
        scale: 0.56,
      });
    }
    this.breakTarget = null;
  }

  private updatePendingArts(dt: number): void {
    if (!this.pilgrim) return;
    for (const art of this.pendingArts) art.timer -= dt;
    const ready = this.pendingArts.filter((art) => art.timer <= 0);
    this.pendingArts = this.pendingArts.filter((art) => art.timer > 0);
    for (const art of ready) art.fire();
  }

  private updatePendingBeams(dt: number): void {
    for (const beam of this.pendingBeams) beam.timer -= dt;
    const ready = this.pendingBeams.filter((beam) => beam.timer <= 0);
    this.pendingBeams = this.pendingBeams.filter((beam) => beam.timer > 0);
    for (const beam of ready) {
      this.vfx.beam(beam.from, beam.end, 0xffd37d);
      const targets = this.enemies.enemiesAlongLine(this.playerPos, beam.end, 1.6);
      for (const enemy of targets) {
        const { damage, crit } = this.rollDamage(beam.damage);
        this.applyHit(enemy, damage, crit, 'beam', 'heavy');
      }
      this.audio.cast('beam');
      this.audio.impact(true);
      this.world.damageDestructionLine(beam.from, beam.end, 1.9, beam.damage, {
        heavy: true,
        color: 0xffd37d,
        craterRadius: 2.3,
        craterDepth: 0.5,
      });
      this.shake(0.32, 0.5);
      this.combatKick(4);
      this.ui.impactFrame('magic', '#ffe0a8');
    }
  }

  private updatePendingNovas(dt: number): void {
    if (!this.pilgrim) return;
    for (const nova of this.pendingNovas) nova.timer -= dt;
    const ready = this.pendingNovas.filter((nova) => nova.timer <= 0);
    this.pendingNovas = this.pendingNovas.filter((nova) => nova.timer > 0);
    for (const nova of ready) {
      const center = this.playerPos.clone();
      this.vfx.nova(_vecA.set(center.x, center.y + 0.18, center.z), 0x8ef3e2, nova.radius);
      this.audio.cast('nova');
      this.audio.impact(false);
      this.shake(0.15, 0.3);
      this.combatKick(2);
      const targets = this.enemies.enemiesInRadius(center, nova.radius);
      for (const enemy of targets) {
        const { damage, crit } = this.rollDamage(nova.damage);
        this.applyHit(enemy, damage, crit, 'nova', 'medium');
        enemy.slowFactor = 0.52;
        enemy.slowTimer = 3.2;
      }
      this.world.damageDestruction(center, nova.radius, nova.damage, {
        heavy: false,
        color: 0x8ef3e2,
        craterRadius: Math.min(3.7, nova.radius * 0.58),
        craterDepth: 0.7,
      });
    }
  }

  private updateStrikes(dt: number): void {
    for (const strike of this.strikeQueue) strike.timer -= dt;
    const ready = this.strikeQueue.filter((strike) => strike.timer <= 0);
    this.strikeQueue = this.strikeQueue.filter((strike) => strike.timer > 0);

    for (const strike of ready) {
      if (strike.kind === 'single') {
        this.vfx.impact(strike.center, strike.color, strike.scale ?? 0.52);
        let killed = false;
        if (strike.enemy?.alive) {
          killed = this.applyHit(
            strike.enemy,
            strike.baseDamage,
            Boolean(strike.crit),
            'basic',
            strike.heavy ? 'heavy' : strike.crit ? 'medium' : 'light',
          );
        }
        this.world.damageDestruction(strike.center, 1.05, strike.baseDamage, {
          heavy: Boolean(strike.crit),
          color: strike.color,
        });
        this.audio.impact(Boolean(strike.crit));
        if (killed && !strike.frame) {
          this.ui.impactFrame('critical', hexColor(strike.color));
          this.shake(0.2, 0.3);
        }
        if (strike.frame) {
          this.ui.impactFrame(strike.frame, hexColor(strike.color));
          this.shake(0.22, 0.3);
          this.combatKick(2.5);
        } else if (strike.crit) {
          this.shake(0.14, 0.24);
          this.combatKick(1.2);
          this.ui.impactFrame('hit', hexColor(strike.color));
        }
      } else {
        if (strike.nova) {
          this.vfx.nova(strike.center, strike.color, strike.radius * 1.08);
        }
        this.vfx.impact(strike.center, strike.color, Math.max(0.7, strike.radius * 0.5));
        const targets = this.enemies.enemiesInRadius(strike.center, strike.radius);
        let killedAny = false;
        for (const enemy of targets) {
          const { damage, crit } = this.rollDamage(strike.baseDamage);
          if (this.applyHit(enemy, damage, crit, 'strike', strike.heavy ? 'heavy' : 'medium')) {
            killedAny = true;
          }
        }
        this.world.damageDestruction(strike.center, strike.radius, strike.baseDamage, {
          heavy: strike.heavy,
          color: strike.color,
          craterRadius:
            strike.craterRadius ?? Math.min(4, Math.max(1.7, strike.radius * 0.72)),
          craterDepth: strike.craterDepth ?? (strike.heavy ? 0.9 : 0.36),
        });
        this.audio.impact(strike.heavy);
        this.shake(strike.heavy ? 0.4 : 0.14, strike.heavy ? 0.55 : 0.22);
        this.combatKick(strike.heavy ? 2.8 : 0.6);
        const impactKind = strike.frame ?? (strike.heavy || killedAny ? 'heavy' : null);
        if (impactKind) this.ui.impactFrame(impactKind, hexColor(strike.color));
      }
    }
  }

  private rollDamage(base: number): { damage: number; crit: boolean } {
    if (!this.pilgrim) return { damage: base, crit: false };
    return rollDamageRoll(
      base,
      this.pilgrim.stats.critChance,
      this.pilgrim.stats.critMultiplier,
      rand,
    );
  }

  /**
   * Apply one damage instance: record hit context, notify the enemy manager
   * and publish `hit` on the bus for feedback/audio/UI subscribers.
   */
  private applyHit(
    enemy: Enemy,
    amount: number,
    crit: boolean,
    source: string,
    weight: HitWeight,
  ): boolean {
    const dir = new THREE.Vector3(enemy.pos.x - this.playerPos.x, 0, enemy.pos.z - this.playerPos.z);
    if (dir.lengthSq() < 1e-6) {
      dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    } else {
      dir.normalize();
    }
    const info: HitInfo = {
      dir,
      point: new THREE.Vector3(
        enemy.pos.x,
        enemy.pos.y + enemy.model.height * 0.55,
        enemy.pos.z,
      ),
      weight,
      source,
    };
    const killed = this.enemies.damage(enemy, amount, crit, info);
    this.events.emit('hit', {
      target: enemy,
      amount: Math.max(1, Math.round(amount)),
      crit,
      dir: dir.clone(),
      point: info.point.clone(),
      weight,
      source,
    });
    this.debugHitCount += 1;
    this.debugHitLog.push({
      source,
      weight,
      amount: Math.max(1, Math.round(amount)),
      crit,
      dir: { x: dir.x, y: dir.y, z: dir.z },
      point: { x: info.point.x, y: info.point.y, z: info.point.z },
    });
    if (this.debugHitLog.length > 40) this.debugHitLog.shift();
    return killed;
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

  private castFromUI(spell: SpellId): void {
    if (spell === 'bolt') {
      this.tryBasicAttack();
      return;
    }
    this.castSpell(spell);
  }

  /** A conjured circle at the staff head that snaps shut as the spell leaves. */
  private spellFlourish(color: number, scale = 1): void {
    if (!this.mage) return;
    this.mage.root.updateMatrixWorld(true);
    const at = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const view = new THREE.Vector3().subVectors(this.camera.position, at);
    this.vfx.sigil(at, view, color, scale);
    this.vfx.streakBurst(at, color, scale * 0.45, 3);
  }

  private castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      this.ui.showTutorial(
        `${meta.name} sleeps in the Constellation. Press K to kindle it.`,
        4200,
      );
      return;
    }
    if (this.tidalTimer > 0 && spell !== 'breath') {
      this.audio.ui();
      this.showPlayerStatus('THE TIDE HAS YOUR VOICE');
      return;
    }
    if (this.cleaveArmed && spell !== 'cleave') this.cancelCleave();
    if (this.charge) this.cancelCharge();
    if (spell === 'breath' && this.tidalTimer > 0) {
      this.exitTidal('released');
      return;
    }
    if (spell === 'cleave') {
      this.beginCleave();
      return;
    }
    if (spell === 'zoltraak' || spell === 'rasengan' || spell === 'thunder') {
      this.executeChargedSpell(spell, 0.42);
      return;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }

    const targetPos = this.getAimTarget(spell);
    if (!this.pilgrim.spendMana(meta.cost)) return;
    this.events.emit('cast', { id: spell, source: 'player', point: targetPos.clone() });

    switch (spell) {
      case 'starfall':
        this.castStarfall(targetPos);
        break;
      case 'nova':
        this.castNova();
        break;
      case 'beam':
        this.castBeam(targetPos);
        break;
      case 'mend':
        this.castMend();
        break;
      case 'step':
        this.castStep(targetPos);
        break;
      case 'ward':
        this.castWard();
        break;
      case 'purple':
        this.castHollowPurple(targetPos);
        break;
      case 'breath':
        this.enterTidalBreathing();
        break;
      default:
        break;
    }

    if (spell !== 'step' && spell !== 'mend' && spell !== 'nova') {
      this.playerFacing = Math.atan2(
        targetPos.x - this.playerPos.x,
        targetPos.z - this.playerPos.z,
      );
    }
    this.pilgrim.startCooldown(spell, meta.cooldown);
    this.combatTimer = 6;
    this.ui.pulseSpell(spell);
    this.fireHint('spell', 'Magic answers intention. Press 1–0 to wield it.', 3800);
  }

  private getAimTarget(spell: Exclude<SpellId, 'bolt'>, maxRange = 22): THREE.Vector3 {
    const fallback = new THREE.Vector3(
      this.playerPos.x + Math.sin(this.playerFacing) * 7,
      this.playerPos.y,
      this.playerPos.z + Math.cos(this.playerFacing) * 7,
    );
    if (this.selectedEnemy?.alive && (spell === 'starfall' || spell === 'beam')) {
      return this.selectedEnemy.pos.clone();
    }
    if (this.aimPoint) {
      const point = this.aimPoint.clone();
      const dist = distanceXZ(this.playerPos, point);
      if (dist > maxRange) {
        point.x = this.playerPos.x + ((point.x - this.playerPos.x) / dist) * maxRange;
        point.z = this.playerPos.z + ((point.z - this.playerPos.z) / dist) * maxRange;
      }
      point.y = this.world.heightAt(point.x, point.z);
      return point;
    }
    return fallback;
  }

  private castStarfall(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    const radius = 4.1;
    const base = this.pilgrim.stats.spellPower * 2.05;
    this.spellFlourish(0xffcf7d, 1.15);
    this.vfx.targetRune(
      _vecA.set(target.x, this.world.heightAt(target.x, target.z) + 0.06, target.z),
      0xffcf7d,
      radius,
      0.62,
    );
    this.vfx.meteor(target, radius, 0xffcf7d);
    this.audio.cast('nova');
    this.mage.cast('nova');
    this.castKind = 'nova';
    this.castTimer = 0.55;
    this.strikeQueue.push({
      timer: 0.84,
      kind: 'area',
      center: target.clone(),
      radius,
      baseDamage: base,
      color: 0xffcf7d,
      heavy: true,
      frame: 'heavy',
    });
    this.shake(0.2, 0.3);
    this.combatKick(2.6);
  }

  private castNova(): void {
    if (!this.pilgrim) return;
    const radius = 6.1 * this.pilgrim.stats.novaScale;
    const damage = this.pilgrim.stats.spellPower * 1.35 * this.pilgrim.stats.novaScale;
    this.spellFlourish(0x8ef3e2, 1.25);
    this.mage.cast('nova');
    this.castKind = 'nova';
    this.castTimer = 0.55;
    this.pendingNovas.push({ timer: 0.34, radius, damage });
  }

  private castBeam(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const direction = new THREE.Vector3()
      .subVectors(target, this.playerPos)
      .setY(0);
    if (direction.lengthSq() < 0.01) direction.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    direction.normalize();
    const end = this.playerPos
      .clone()
      .add(direction.multiplyScalar(22))
      .add(new THREE.Vector3(0, 1.1, 0));
    this.spellFlourish(0xffd37d, 1.25);
    this.audio.cast('beam');
    this.mage.cast('beam');
    this.castKind = 'beam';
    this.castTimer = 0.6;
    this.pendingBeams.push({
      timer: 0.28,
      from,
      end,
      damage: this.pilgrim.stats.spellPower * 3.15,
    });
  }

  private castMend(): void {
    if (!this.pilgrim) return;
    const amount = this.pilgrim.stats.maxHp * 0.35;
    const healed = this.pilgrim.heal(amount);
    this.spellFlourish(0xa9f5c8, 1);
    this.vfx.heal(this.playerPos.clone());
    this.audio.cast('heal');
    this.mage.cast('heal');
    this.castKind = 'heal';
    this.castTimer = 0.5;
    if (healed > 0) {
      this.showPlayerHeal(healed);
    }
    this.ui.updateVitals(this.pilgrim, this.inCombat);
  }

  private beginCharge(spell: 'rasengan' | 'zoltraak' | 'thunder'): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.charge || this.cleaveArmed) {
      this.audio.ui();
      return;
    }
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      this.ui.showTutorial(`${meta.name} sleeps in the Constellation. Press K to kindle it.`, 4200);
      return;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    this.cancelCleave();
    this.charge = { spell, time: 0 };
    this.chargeRatio = 0;
    this.mage.cast(spell === 'rasengan' ? 'bolt' : 'beam');
    this.castKind = spell === 'rasengan' ? 'bolt' : 'beam';
    this.castTimer = 0.42;
    this.audio.ui();
    if (spell === 'rasengan') {
      this.fireHint('charge-rasengan', 'Hold 7 to gather the Rasengan. Release to hurl the spiral.', 4800);
    } else if (spell === 'zoltraak') {
      this.fireHint('charge-zoltraak', 'Tap 5 for a curving Zoltraak. Hold past the mark to charge a sniper shot.', 5000);
    } else {
      this.fireHint('charge-thunder', 'Tap 0 to chain thunder. Hold to call Honoikazuchi no Kami.', 5000);
    }
  }

  /** Draws the held orb and feeds the charge meter. */
  private updateChargeVisual(dt: number): void {
    if (!this.charge) return;
    if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) {
      this.cancelCharge();
      return;
    }
    this.charge.time = Math.min(CHARGE_MAX[this.charge.spell], this.charge.time + dt);
    const ratio = THREE.MathUtils.clamp(this.charge.time / CHARGE_MAX[this.charge.spell], 0, 1);
    this.chargeRatio = ratio;
    this.mage.root.updateMatrixWorld(true);
    const at = this.mage.staffOrb.getWorldPosition(_vecA);
    const radius = this.charge.spell === 'rasengan' ? 0.28 + ratio * 1.5 : 0.16 + ratio * 0.3;
    this.vfx.setChargeOrb(this.charge.spell, at, radius, ratio);

    let label = 'Rasengan';
    let hint = 'Hold to gather · release to hurl';
    if (this.charge.spell === 'zoltraak') {
      const sniper = ratio >= 0.55;
      label = sniper ? 'Long-Range Zoltraak' : 'Zoltraak';
      hint = sniper ? 'Sniper · release to fire' : 'Hold to charge · release to pierce';
    } else if (this.charge.spell === 'thunder') {
      const storm = ratio >= 0.62;
      label = storm ? 'Honoikazuchi no Kami' : 'Thunderclap';
      hint = storm ? 'The dragon answers · release the sky' : 'Hold to call the storm · tap to chain';
    }
    this.ui.setCharge({ kind: this.charge.spell, label, hint, ratio });
  }

  private releaseCharge(): void {
    if (!this.charge) return;
    const charge = this.charge;
    const ratio = THREE.MathUtils.clamp(charge.time / CHARGE_MAX[charge.spell], 0, 1);
    this.charge = null;
    this.chargeRatio = 0;
    this.vfx.setChargeOrb(charge.spell, null, 0, 0);
    if (!this.executeChargedSpell(charge.spell, ratio)) {
      this.ui.setCharge(null);
      return;
    }
    this.ui.setCharge(null);
  }

  private cancelCharge(): void {
    if (!this.charge) return;
    this.vfx.setChargeOrb(this.charge.spell, null, 0, 0);
    this.charge = null;
    this.chargeRatio = 0;
    this.ui.setCharge(null);
  }

  private executeChargedSpell(
    spell: 'rasengan' | 'zoltraak' | 'thunder',
    ratio: number,
  ): boolean {
    if (!this.pilgrim || this.mode !== 'playing' || this.pilgrim.dead) return false;
    const meta = SPELLS[spell];
    if (!this.pilgrim.abilityUnlocked(spell)) {
      this.audio.ui();
      return false;
    }
    if (this.pilgrim.cooldowns[spell] > 0) {
      this.audio.ui();
      return false;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return false;
    }
    if (!this.pilgrim.spendMana(meta.cost)) return false;
    this.events.emit('cast', {
      id: spell,
      source: 'player',
      point: this.playerPos.clone(),
    });

    if (spell === 'zoltraak') this.fireZoltraak(ratio);
    else if (spell === 'rasengan') this.fireRasengan(ratio);
    else this.fireThunder(ratio);

    const extra = spell === 'zoltraak' && ratio >= 0.55 ? 1.8 : spell === 'thunder' && ratio >= 0.62 ? 1.6 : 0;
    this.pilgrim.startCooldown(spell, meta.cooldown + extra + ratio * (spell === 'rasengan' ? 1.2 : 0));
    this.combatTimer = 6;
    this.ui.pulseSpell(spell);
    return true;
  }

  private castWard(): void {
    if (!this.pilgrim) return;
    this.wardTimer = 6.5;
    this.wardMaxHp = this.pilgrim.stats.maxHp * 0.45 + 100;
    this.wardHp = this.wardMaxHp;
    this.spellFlourish(0xc8fbff, 1.45);
    this.vfx.setWard(true, this.playerPos.clone(), 3.2, 1);
    this.vfx.wardImpact(this.playerPos.clone(), 3.2, false);
    this.audio.cast('nova');
    this.audio.impact(false);
    this.mage.cast('nova');
    this.castKind = 'nova';
    this.castTimer = 0.7;
    this.combatTimer = 6;
    this.ui.impactFrame('magic', '#c8fbff');
    this.shake(0.16, 0.28);
    this.fireHint('ward', 'Aegis Ward. The sphere drinks the blow until it shatters.', 5200);
  }

  private updateWard(dt: number): void {
    if (this.wardTimer <= 0) return;
    this.wardTimer = Math.max(0, this.wardTimer - dt);
    if (this.wardTimer <= 0) {
      this.breakWard();
      return;
    }
    this.vfx.setWard(
      true,
      this.playerPos,
      3.2,
      Math.max(0.05, this.wardHp / Math.max(1, this.wardMaxHp)),
    );
  }

  private breakWard(): void {
    if (this.wardTimer <= 0 && this.wardHp <= 0) return;
    this.wardTimer = 0;
    this.wardHp = 0;
    this.vfx.wardBreak(this.playerPos.clone());
    this.vfx.setWard(false, null);
    this.audio.impact(false);
    this.shake(0.3, 0.4);
    this.combatKick(2.2);
  }

  private fireZoltraak(ratio: number): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.55;
    const selected = !charged && this.selectedEnemy?.alive ? this.selectedEnemy : null;
    const aim = selected
      ? new THREE.Vector3(selected.pos.x, selected.pos.y + selected.model.height * 0.55, selected.pos.z)
      : this.getAimTarget('zoltraak', charged ? 82 : 30);
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const dx = aim.x - this.playerPos.x;
    const dz = aim.z - this.playerPos.z;
    const length = Math.hypot(dx, dz);
    const dir = new THREE.Vector3(
      length > 0.01 ? dx / length : Math.sin(this.playerFacing),
      0,
      length > 0.01 ? dz / length : Math.cos(this.playerFacing),
    );
    const end = charged
      ? this.playerPos.clone().addScaledVector(dir, 82).add(new THREE.Vector3(0, 1.15, 0))
      : aim.clone();
    if (charged) end.y = this.world.heightAt(end.x, end.z) + 1.05;
    this.playerFacing = Math.atan2(dir.x, dir.z);

    this.spellFlourish(ARCANE, charged ? 1.75 : 1.1);
    this.vfx.streakBurst(from, ARCANE, charged ? 1.5 : 0.8, charged ? 9 : 5);
    this.vfx.arcaneLaser(from, end, ARCANE, charged ? 0.14 : 0.3, charged ? 0 : 0.55, charged);
    this.audio.cast('beam');
    this.audio.impact(charged);
    this.mage.cast('beam');
    this.castKind = 'beam';
    this.castTimer = charged ? 0.85 : 0.55;

    const damage = this.pilgrim.stats.spellPower * (charged ? 6.4 : 3.25);
    const targets = this.enemies.enemiesAlongLine(this.playerPos, end, charged ? 1.15 : 1.7);
    for (const enemy of targets) {
      const rolled = this.rollDamage(damage);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'zoltraak', charged ? 'heavy' : 'medium');
      enemy.slowFactor = Math.min(enemy.slowFactor, 0.78);
      enemy.slowTimer = Math.max(enemy.slowTimer, 0.8);
    }
    this.world.damageDestructionLine(from, end, charged ? 1.0 : 1.5, damage, {
      heavy: charged,
      color: ARCANE,
      craterRadius: charged ? 1.8 : 0,
      craterDepth: 0.48,
      pushX: dir.x * 0.12,
      pushZ: dir.z * 0.12,
    });
    this.shake(charged ? 0.5 : 0.2, charged ? 0.6 : 0.3);
    this.combatKick(charged ? 5.2 : 2.0);
    this.ui.impactFrame(charged ? 'critical' : 'magic', '#c8ffe6');
    if (charged) {
      this.fireHint('zoltraak-sniper', 'The long Zoltraak does not curve. It simply arrives.', 4600);
    }
  }

  private fireRasengan(ratio: number): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.55;
    const enemy = this.selectedEnemy?.alive ? this.selectedEnemy : null;
    const aim = this.getAimTarget('rasengan', 17);
    const target = enemy
      ? new THREE.Vector3(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z)
      : new THREE.Vector3(aim.x, this.world.heightAt(aim.x, aim.z) + 1.15, aim.z);
    const dx = target.x - this.playerPos.x;
    const dz = target.z - this.playerPos.z;
    this.playerFacing = Math.atan2(dx, dz);
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const radius = 0.62 + ratio * 1.95;
    const blast = 3.1 + ratio * 4.1;
    const damage = this.pilgrim.stats.spellPower * (2.15 + ratio * 4.55);

    this.spellFlourish(AZURE, 1.0 + ratio * 0.8);
    this.vfx.rasenganOrb(from, target, radius, charged);
    this.audio.cast('bolt');
    this.audio.impact(charged);
    this.mage.cast('bolt');
    this.castKind = 'bolt';
    this.castTimer = 0.48;
    this.strikeQueue.push({
      timer: 0.34,
      kind: 'area',
      center: target.clone(),
      radius: blast,
      baseDamage: damage,
      color: AZURE,
      heavy: true,
      frame: charged ? 'critical' : 'magic',
      nova: charged,
      craterRadius: 2.4 + ratio * 4.1,
      craterDepth: 0.62 + ratio * 0.46,
    });
    this.shake(0.24 + ratio * 0.3, 0.35 + ratio * 0.35);
    this.combatKick(2.2 + ratio * 4.2);
  }

  private fireThunder(ratio: number): void {
    if (!this.pilgrim) return;
    const charged = ratio >= 0.62;
    const aim = this.getAimTarget('thunder', 28);
    this.castKind = 'beam';
    this.castTimer = charged ? 0.95 : 0.52;
    this.mage.cast('beam');

    if (!charged) {
      const first =
        this.selectedEnemy?.alive
          ? this.selectedEnemy
          : this.enemies.nearest(aim, 26);
      const points: THREE.Vector3[] = [];
      this.mage.root.updateMatrixWorld(true);
      points.push(this.mage.staffOrb.getWorldPosition(new THREE.Vector3()));
      if (!first) {
        const ground = this.world.heightAt(aim.x, aim.z);
        const strike = new THREE.Vector3(aim.x, ground + 0.15, aim.z);
        this.vfx.lightning(new THREE.Vector3(aim.x, ground + 18, aim.z), strike, STORM, 1.2);
        this.audio.cast('bolt');
        this.audio.impact(false);
        this.world.damageDestruction(aim, 2.1, this.pilgrim.stats.spellPower * 1.8, {
          heavy: false,
          color: STORM,
          craterRadius: 1.3,
          craterDepth: 0.25,
        });
        this.shake(0.16, 0.26);
        return;
      }
      const hit = new Set<Enemy>();
      let current: Enemy | null = first;
      while (current && hit.size < 5) {
        hit.add(current);
        points.push(
          new THREE.Vector3(
            current.pos.x,
            current.pos.y + current.model.height * 0.55,
            current.pos.z,
          ),
        );
        let next: Enemy | null = null;
        let best = 7.2;
        for (const other of this.enemies.all) {
          if (!other.alive || hit.has(other)) continue;
          const distance = distanceXZ(current.pos, other.pos);
          if (distance < best) {
            best = distance;
            next = other;
          }
        }
        current = next;
      }
      this.vfx.chainLightning(points, STORM, 1.15);
      this.audio.cast('bolt');
      this.audio.impact(false);
      const base = this.pilgrim.stats.spellPower * 2.25;
      let step = 0;
      for (const enemy of hit) {
        const rolled = this.rollDamage(base * (1 - step * 0.13));
        this.applyHit(enemy, rolled.damage, rolled.crit, 'thunder', 'medium');
        enemy.slowFactor = Math.min(enemy.slowFactor, 0.62);
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.5);
        step += 1;
      }
      for (let i = 1; i < points.length; i++) {
        this.world.damageDestructionLine(points[i - 1], points[i], 0.8, base * 0.5, {
          heavy: false,
          color: STORM,
        });
      }
      this.playerFacing = Math.atan2(first.pos.x - this.playerPos.x, first.pos.z - this.playerPos.z);
      this.shake(0.28, 0.36);
      this.combatKick(2.4);
      this.ui.impactFrame('magic', '#bfe9ff');
      return;
    }

    const enemy = this.selectedEnemy?.alive ? this.selectedEnemy : null;
    const target = enemy
      ? new THREE.Vector3(enemy.pos.x, enemy.pos.y, enemy.pos.z)
      : new THREE.Vector3(aim.x, this.world.heightAt(aim.x, aim.z), aim.z);
    const sky = new THREE.Vector3(target.x, target.y + 19, target.z);
    this.playerFacing = Math.atan2(target.x - this.playerPos.x, target.z - this.playerPos.z);
    this.spellFlourish(STORM, 1.5);
    this.vfx.lightning(sky, target, STORM, 2.1);
    for (let i = 0; i < 2; i++) {
      const side = (i === 0 ? -1 : 1) * (2.5 + Math.random() * 2.4);
      const branchTarget = new THREE.Vector3(
        target.x + side,
        this.world.heightAt(target.x + side, target.z + (Math.random() - 0.5) * 3),
        target.z + (Math.random() - 0.5) * 3,
      );
      this.vfx.lightning(
        new THREE.Vector3(branchTarget.x, target.y + 16, branchTarget.z),
        branchTarget,
        STORM,
        1.1,
      );
    }
    this.audio.cast('beam');
    this.audio.impact(true);
    this.strikeQueue.push({
      timer: 0.24,
      kind: 'area',
      center: target.clone(),
      radius: 5.4,
      baseDamage: this.pilgrim.stats.spellPower * 5.9,
      color: STORM,
      heavy: true,
      frame: 'critical',
      craterRadius: 3.6,
      craterDepth: 1.02,
    });
    this.shake(0.66, 0.72);
    this.combatKick(7.2);
    this.ui.impactFrame('critical', '#bfe9ff');
    this.fireHint('honoi', 'Honoikazuchi no Kami. The sky remembers how to fall.', 5200);
  }

  private beginCleave(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.cleaveArmed) {
      this.cancelCleave();
      return;
    }
    const meta = SPELLS.cleave;
    if (!this.pilgrim.abilityUnlocked('cleave')) {
      this.audio.ui();
      this.ui.showTutorial('Cleave sleeps in the Constellation. Press K to kindle it.', 4200);
      return;
    }
    if (this.pilgrim.cooldowns.cleave > 0) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < meta.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    this.cancelCharge();
    this.cleaveArmed = true;
    this.cleaveScreen = [];
    this.cleaveWorld = [];
    this.ui.setCleaveArmed(true);
    this.audio.ui();
    this.fireHint('cleave', 'Cleave armed. Drag a line across the world. The cut follows your hand.', 5200);
  }

  private startCleaveStroke(event: PointerEvent): void {
    if (!this.cleaveArmed) return;
    this.cleaveDrawing = true;
    this.cleavePointer = event.pointerId;
    this.cleaveScreen = [{ x: event.clientX, y: event.clientY }];
    this.cleaveWorld = [];
    const ground = this.groundAtScreen(event.clientX, event.clientY);
    if (ground) this.cleaveWorld.push(ground);
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.drawCleaveOverlay();
    event.preventDefault();
  }

  private appendCleavePoint(event: PointerEvent): void {
    if (!this.cleaveDrawing || event.pointerId !== this.cleavePointer) return;
    const lastScreen = this.cleaveScreen[this.cleaveScreen.length - 1];
    if (lastScreen && Math.hypot(event.clientX - lastScreen.x, event.clientY - lastScreen.y) < 3) return;
    const ground = this.groundAtScreen(event.clientX, event.clientY);
    if (!ground) return;
    const lastWorld = this.cleaveWorld[this.cleaveWorld.length - 1];
    if (lastWorld) {
      if (distanceXZ(lastWorld, ground) < 0.28) return;
      let total = 0;
      for (let i = 1; i < this.cleaveWorld.length; i++) {
        total += distanceXZ(this.cleaveWorld[i - 1], this.cleaveWorld[i]);
      }
      total += distanceXZ(lastWorld, ground);
      if (total > 24) return;
    }
    this.cleaveScreen.push({ x: event.clientX, y: event.clientY });
    this.cleaveWorld.push(ground);
    this.drawCleaveOverlay();
  }

  private finishCleaveStroke(): void {
    if (!this.cleaveDrawing || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    this.cleaveDrawing = false;
    if (this.cleavePointer !== null && this.renderer.domElement.hasPointerCapture(this.cleavePointer)) {
      this.renderer.domElement.releasePointerCapture(this.cleavePointer);
    }
    this.cleavePointer = null;
    let total = 0;
    for (let i = 1; i < this.cleaveWorld.length; i++) {
      total += distanceXZ(this.cleaveWorld[i - 1], this.cleaveWorld[i]);
    }
    if (this.cleaveWorld.length < 2 || total < 1.35) {
      this.cleaveScreen = [];
      this.cleaveWorld = [];
      this.drawCleaveOverlay();
      this.showPlayerStatus('DRAW A LONGER LINE');
      return;
    }
    this.executeCleave(this.cleaveWorld.slice());
  }

  private cancelCleaveStroke(): void {
    this.cleaveDrawing = false;
    if (this.cleavePointer !== null && this.renderer.domElement.hasPointerCapture(this.cleavePointer)) {
      this.renderer.domElement.releasePointerCapture(this.cleavePointer);
    }
    this.cleavePointer = null;
    this.cleaveScreen = [];
    this.cleaveWorld = [];
    this.drawCleaveOverlay();
  }

  private cancelCleave(): void {
    this.cleaveArmed = false;
    this.cancelCleaveStroke();
    this.ui.setCleaveArmed(false);
  }

  private drawCleaveOverlay(): void {
    const ctx = this.cleaveCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!this.cleaveArmed || this.cleaveScreen.length < 2) return;
    const points = this.cleaveScreen;
    const trace = (): void => {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(4, 12, 16, 0.82)';
    ctx.lineWidth = 10;
    trace();
    ctx.strokeStyle = 'rgba(242, 168, 210, 0.24)';
    ctx.lineWidth = 16;
    ctx.shadowColor = 'rgba(242, 168, 210, 0.75)';
    ctx.shadowBlur = 18;
    trace();
    ctx.shadowBlur = 9;
    ctx.strokeStyle = 'rgba(255, 226, 244, 0.94)';
    ctx.lineWidth = 2.4;
    trace();
    const tip = points[points.length - 1];
    ctx.fillStyle = 'rgba(255, 244, 250, 0.95)';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private executeCleave(points: THREE.Vector3[]): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.pilgrim.dead) return;
    const meta = SPELLS.cleave;
    if (this.pilgrim.cooldowns.cleave > 0) {
      this.audio.ui();
      this.cancelCleave();
      return;
    }
    if (this.pilgrim.mana < meta.cost || !this.pilgrim.spendMana(meta.cost)) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      this.cancelCleave();
      return;
    }
    this.cleaveArmed = false;
    this.cleaveScreen = [];
    this.cleaveWorld = [];
    this.ui.setCleaveArmed(false);
    this.drawCleaveOverlay();

    const last = points[points.length - 1];
    const previous = points[points.length - 2];
    this.playerFacing = Math.atan2(last.x - previous.x, last.z - previous.z);
    this.pilgrim.startCooldown('cleave', meta.cooldown);
    this.ui.pulseSpell('cleave');
    this.combatTimer = 6;
    this.mage.cast('beam');
    this.castKind = 'beam';
    this.castTimer = 0.62;

    const path = points.map((point) => ({ x: point.x, z: point.z }));
    this.events.emit('cast', { id: 'cleave', source: 'player', point: points[points.length - 1].clone() });
    const damage = this.pilgrim.stats.spellPower * 4.6;
    const targets = this.enemiesAlongPath(points, 1.25);
    for (const enemy of targets) {
      const rolled = this.rollDamage(damage);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'cleave', 'heavy');
      enemy.slowFactor = Math.min(enemy.slowFactor, 0.72);
      enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
    }
    const vfxPoints = points.map(
      (point) => new THREE.Vector3(point.x, this.world.heightAt(point.x, point.z) + 0.72, point.z),
    );
    this.vfx.cleaveSlash(vfxPoints, 0xf2a8d2, 0.62);
    this.world.damageDestructionPath(path, 1.35, damage, {
      heavy: true,
      color: 0xf2a8d2,
      cutDepth: 0.86,
    });
    this.audio.cast('beam');
    this.audio.impact(true);
    this.shake(0.38, 0.48);
    this.combatKick(5.2);
    this.ui.impactFrame('critical', '#f2a8d2');
    this.fireHint('cleave-cut', 'The line remembers. Terrain, timber and Hollow share the same cut.', 4800);
  }

  private enemiesAlongPath(points: THREE.Vector3[], width: number): Enemy[] {
    return resolveAlongPath(this.enemies.all, points, width);
  }

  private groundAtScreen(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const point = this.groundAlongRay(this.raycaster.ray);
    if (!point) return null;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(point.x, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x),
      point.y,
      THREE.MathUtils.clamp(point.z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax),
    );
  }

  private enterTidalBreathing(): void {
    if (!this.pilgrim) return;
    if (this.tidalTimer > 0) {
      this.exitTidal('released');
      return;
    }
    this.tidalTimer = TIDAL_MODE_DURATION;
    this.tidalGrace = 1.4;
    this.tidalFormCooldowns.fill(0);
    this.vfx.setTidalAura(true, this.playerPos.clone());
    this.vfx.nova(_vecA.set(this.playerPos.x, this.playerPos.y + 0.18, this.playerPos.z), TIDE, 5.4);
    this.spellFlourish(TIDE, 1.3);
    this.audio.cast('nova');
    this.audio.impact(false);
    this.mage.cast('nova');
    this.castKind = 'nova';
    this.castTimer = 0.8;
    this.ui.showTutorial('Tidal Breathing. 1–7 · 9 · 0 · - · = cast the eleven Water Forms. Press 8 to release.', 6200);
    this.ui.impactFrame('magic', '#a9efff');
    this.shake(0.22, 0.36);
  }

  private updateTidalMode(dt: number): void {
    if (this.tidalTimer <= 0) return;
    if (!this.pilgrim || this.pilgrim.dead) {
      this.exitTidal('death');
      return;
    }
    for (let i = 0; i < this.tidalFormCooldowns.length; i++) {
      this.tidalFormCooldowns[i] = Math.max(0, this.tidalFormCooldowns[i] - dt);
    }
    this.tidalTimer = Math.max(0, this.tidalTimer - dt);
    this.tidalGrace = Math.max(0, this.tidalGrace - dt);
    this.pilgrim.mana = Math.max(0, this.pilgrim.mana - TIDAL_MODE_DRAIN * dt);
    this.vfx.setTidalAura(true, this.playerPos);
    if (this.tidalTimer <= 0) {
      this.exitTidal('expired');
    } else if (this.tidalGrace <= 0 && this.pilgrim.mana <= 0.2) {
      this.exitTidal('drained');
    }
  }

  private exitTidal(reason: string): void {
    if (this.tidalTimer <= 0 && !this.vfx) return;
    const wasActive = this.tidalTimer > 0;
    this.tidalTimer = 0;
    this.tidalGrace = 0;
    this.vfx.setTidalAura(false);
    this.ui.setTidalMode(false, 0, [], []);
    this.tidalFormCooldowns.fill(0);
    if (!wasActive) return;
    if (reason === 'released') {
      this.audio.ui();
      this.ui.showTutorial('The tide releases. Water returns to water.', 3000);
    } else if (reason === 'drained') {
      this.ui.showTutorial('The breath runs dry. Focus the tide before you call it again.', 4200);
    } else if (reason === 'expired') {
      this.ui.showTutorial('Tidal Breathing fades. The eleven forms return to the deep.', 3800);
    }
  }

  private castTidalForm(index: number): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.tidalTimer <= 0 || this.pilgrim.dead) return;
    const form = TIDAL_FORMS[index];
    if (!form) return;
    if (this.tidalFormCooldowns[index] > 0.02) {
      this.audio.ui();
      return;
    }
    if (this.pilgrim.mana < form.cost) {
      this.audio.ui();
      this.showPlayerStatus('NOT ENOUGH FOCUS');
      return;
    }
    if (!this.pilgrim.spendMana(form.cost)) return;
    this.events.emit('cast', {
      id: `tidal:${index}`,
      source: 'player',
      point: this.playerPos.clone(),
    });
    this.tidalFormCooldowns[index] = Math.max(
      0.35,
      form.cooldown * (1 - this.pilgrim.stats.cooldownReduction),
    );
    this.combatTimer = 6;
    this.ui.pulseTidalForm(index);
    this.audio.ui();
    const formCast =
      index === 4 ? 'heal' : index === 1 || index === 7 || index === 10 ? 'nova' : index === 3 || index === 6 ? 'beam' : 'bolt';
    this.mage.cast(formCast);
    this.castKind = formCast;
    this.castTimer = index === 7 || index === 9 ? 0.7 : 0.46;

    const origin = this.playerPos.clone();
    const aim = this.getAimTarget('breath', 17);
    const facing = Math.atan2(aim.x - origin.x, aim.z - origin.z);
    this.playerFacing = facing;
    const base = this.pilgrim.stats.spellPower;
    const forward = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));

    const damageTargets = (center: THREE.Vector3, radius: number, damage: number, slow = 0.8): void => {
      for (const enemy of this.enemies.enemiesInRadius(center, radius)) {
        const rolled = this.rollDamage(damage);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'tidal', 'medium');
        if (slow > 0) {
          enemy.slowFactor = Math.min(enemy.slowFactor, slow);
          enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
        }
      }
    };

    switch (index) {
      case 0: {
        this.vfx.tidalForm(0, origin, facing, 9.4);
        const damage = base * 2.25;
        for (const enemy of this.enemiesInCone(origin, facing, 9.4, 1.15)) {
          const rolled = this.rollDamage(damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, 'tidal', 'light');
        }
        this.world.damageDestructionCone(origin, facing, 9.4, damage, {
          heavy: true,
          color: TIDE,
        });
        this.audio.cast('beam');
        this.audio.impact(false);
        this.shake(0.22, 0.32);
        this.combatKick(3.2);
        this.ui.impactFrame('magic', '#a9efff');
        break;
      }
      case 1: {
        this.vfx.tidalForm(1, origin, facing, 5.5);
        const damage = base * 1.85;
        damageTargets(origin, 5.5, damage, 0.7);
        this.world.damageDestruction(origin, 5.5, damage, {
          heavy: false,
          color: TIDE,
          craterRadius: 2.0,
          craterDepth: 0.4,
        });
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.35);
        this.audio.cast('nova');
        this.shake(0.16, 0.26);
        break;
      }
      case 2: {
        this.vfx.tidalForm(2, origin, facing, 8.2);
        for (let i = 0; i < 3; i++) {
          this.pendingArts.push({
            timer: i * 0.14,
            fire: () => {
              const danceOrigin = this.playerPos.clone();
              for (const enemy of this.enemiesInCone(danceOrigin, facing, 8.2, 0.9)) {
                const rolled = this.rollDamage(base * 0.82);
                this.applyHit(enemy, rolled.damage, rolled.crit, 'tidal', 'medium');
              }
              this.world.damageDestructionCone(danceOrigin, facing, 8.2, base * 0.82, {
                heavy: false,
                color: TIDE,
              });
            },
          });
        }
        this.audio.cast('beam');
        this.shake(0.12, 0.24);
        break;
      }
      case 3: {
        this.vfx.tidalForm(3, origin, facing, 10.5);
        for (let i = 0; i < 4; i++) {
          this.pendingArts.push({
            timer: i * 0.12,
            fire: () => {
              const from = this.playerPos.clone();
              const end = from.clone().addScaledVector(forward, 10.5).add(new THREE.Vector3(0, 1.0, 0));
              const targets = this.enemies.enemiesAlongLine(from, end, 1.4);
              for (const enemy of targets) {
                const rolled = this.rollDamage(base * 0.8);
                this.applyHit(enemy, rolled.damage, rolled.crit, 'tidal', 'medium');
              }
              this.world.damageDestructionLine(from, end, 1.5, base * 0.8, {
                heavy: false,
                color: TIDE,
              });
            },
          });
        }
        this.audio.cast('beam');
        this.shake(0.16, 0.28);
        break;
      }
      case 4: {
        this.vfx.tidalForm(4, origin, facing, 6.8);
        this.vfx.heal(origin);
        const healed = this.pilgrim.heal(this.pilgrim.stats.maxHp * 0.22);
        if (healed > 0) this.showPlayerHeal(healed);
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.6);
        this.audio.cast('heal');
        this.ui.impactFrame('magic', '#c9f7de');
        break;
      }
      case 5: {
        this.vfx.tidalForm(5, origin, facing, 6.4);
        for (let i = 0; i < 3; i++) {
          this.pendingArts.push({
            timer: i * 0.22,
            fire: () => {
              const center = this.playerPos.clone();
              damageTargets(center, 6.4, base * 0.72, 0.58);
              this.world.damageDestruction(center, 6.4, base * 0.72, {
                heavy: false,
                color: TIDE,
              });
            },
          });
        }
        this.audio.cast('nova');
        this.shake(0.2, 0.4);
        break;
      }
      case 6: {
        this.vfx.tidalForm(6, origin, facing, 15);
        const end = origin.clone().addScaledVector(forward, 15).add(new THREE.Vector3(0, 1.0, 0));
        const damage = base * 4.5;
        for (const enemy of this.enemies.enemiesAlongLine(origin, end, 1.1)) {
          const rolled = this.rollDamage(damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, 'tidal', 'heavy');
        }
        this.world.damageDestructionLine(origin, end, 1.0, damage, {
          heavy: true,
          color: TIDE,
          craterRadius: 1.8,
          craterDepth: 0.45,
        });
        this.audio.cast('beam');
        this.audio.impact(true);
        this.shake(0.34, 0.45);
        this.combatKick(4.2);
        this.ui.impactFrame('critical', '#a9efff');
        break;
      }
      case 7: {
        const basin = new THREE.Vector3(
          aim.x,
          this.world.heightAt(aim.x, aim.z) + 0.1,
          aim.z,
        );
        this.vfx.tidalForm(7, basin, facing, 4.8);
        this.strikeQueue.push({
          timer: 0.18,
          kind: 'area',
          center: basin,
          radius: 4.8,
          baseDamage: base * 3.35,
          color: TIDE,
          heavy: true,
          frame: 'magic',
          craterRadius: 3.2,
          craterDepth: 0.78,
        });
        this.audio.cast('nova');
        this.audio.impact(true);
        this.shake(0.44, 0.52);
        this.combatKick(5.2);
        break;
      }
      case 8: {
        this.vfx.tidalForm(8, origin, facing, 8.4);
        const damage = base * 1.75;
        damageTargets(origin, 8.4, damage, 0.72);
        this.world.damageDestruction(origin, 8.4, damage, {
          heavy: false,
          color: TIDE,
          craterRadius: 2.1,
          craterDepth: 0.36,
        });
        this.audio.cast('beam');
        this.shake(0.2, 0.32);
        break;
      }
      case 9: {
        this.vfx.tidalForm(9, origin, facing, 8.6);
        for (let i = 0; i < 4; i++) {
          this.pendingArts.push({
            timer: i * 0.38,
            fire: () => {
              const center = this.playerPos.clone();
              const radius = 5.2 + i * 1.05;
              const damage = base * (0.7 + i * 0.2);
              damageTargets(center, radius, damage, 0.7);
              this.world.damageDestruction(center, radius, damage, {
                heavy: i === 3,
                color: TIDE,
                craterRadius: i === 3 ? 3.1 : 0,
                craterDepth: 0.5,
              });
              if (i === 3) {
                this.audio.impact(true);
                this.shake(0.34, 0.48);
                this.combatKick(4.4);
                this.ui.impactFrame('heavy', '#a9efff');
              }
            },
          });
        }
        this.audio.cast('nova');
        break;
      }
      default: {
        this.vfx.tidalForm(10, origin, facing, 9.0);
        this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.35);
        this.pilgrim.grantShield(this.pilgrim.stats.maxHp * 0.18, 5);
        const damage = base * 3.15;
        damageTargets(origin, 9.0, damage, 0.4);
        this.world.damageDestruction(origin, 9.0, damage, {
          heavy: true,
          color: TIDE,
          craterRadius: 2.6,
          craterDepth: 0.52,
        });
        this.audio.cast('nova');
        this.audio.impact(true);
        this.shake(0.42, 0.6);
        this.combatKick(5.8);
        this.ui.impactFrame('critical', '#c9fbff');
        break;
      }
    }
  }

  private castHollowPurple(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    const enemy = this.selectedEnemy?.alive ? this.selectedEnemy : null;
    const origin = this.playerPos.clone();
    const center = (enemy?.pos ?? target).clone();
    this.playerFacing = Math.atan2(center.x - origin.x, center.z - origin.z);
    this.spellFlourish(VOID, 1.8);
    this.audio.cast('nova');
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    this.vfx.streakBurst(from, 0xff4f83, 1.2, 6);
    this.vfx.streakBurst(from, AZURE, 1.2, 6);
    this.vfx.convergence(from);
    const dx = center.x - origin.x;
    const dz = center.z - origin.z;
    const length = Math.hypot(dx, dz);
    const dir = new THREE.Vector3(
      length > 0.01 ? dx / length : Math.sin(this.playerFacing),
      0,
      length > 0.01 ? dz / length : Math.cos(this.playerFacing),
    );
    const end = origin.clone().addScaledVector(dir, 34).add(new THREE.Vector3(0, 1.15, 0));
    this.vfx.hollowPurpleOrb(from, end, 3.35);
    this.mage.cast('beam');
    this.castKind = 'beam';
    this.castTimer = 0.95;
    const pathPoints: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pathPoints.push({
        x: THREE.MathUtils.lerp(origin.x, end.x, t),
        z: THREE.MathUtils.lerp(origin.z, end.z, t),
      });
    }
    this.pendingArts.push({
      timer: 0.66,
      fire: () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        const damage = this.pilgrim.stats.spellPower * 6.6;
        const targets = this.enemies.enemiesAlongLine(origin, end, 3.3);
        for (const enemy of targets) {
          const rolled = this.rollDamage(damage);
          this.applyHit(enemy, rolled.damage, rolled.crit, 'purple', 'cataclysm');
          enemy.slowFactor = Math.min(enemy.slowFactor, 0.55);
          enemy.slowTimer = Math.max(enemy.slowTimer, 1.8);
        }
        this.world.damageDestructionPath(pathPoints, 3.1, damage, {
          heavy: true,
          color: 0xc9a0ff,
          cutDepth: 0.95,
        });
        this.audio.cast('beam');
        this.audio.impact(true);
        this.shake(0.74, 0.85);
        this.combatKick(8);
        this.ui.impactFrame('critical', '#c9a0ff');
      },
    });
  }

  private enemiesInCone(
    origin: THREE.Vector3,
    facing: number,
    radius: number,
    halfAngle: number,
  ): Enemy[] {
    return resolveCone(this.enemies.all, origin, facing, radius, halfAngle);
  }

  private updateJump(dt: number): void {
    if (!this.airborne) return;
    this.jumpVelocity -= 16.5 * dt;
    this.jumpOffset += this.jumpVelocity * dt;
    if (this.jumpOffset <= 0) {
      this.jumpOffset = 0;
      this.jumpVelocity = 0;
      this.airborne = false;
      this.vfx.jumpDust(this.playerPos.clone(), 0xf0e2c4, 1.2);
    }
  }

  private jump(): void {
    if (
      !this.pilgrim ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.pilgrim.dead ||
      this.flight.active
    ) {
      return;
    }
    if (this.airborne) {
      this.enterFlight(true);
      return;
    }
    this.airborne = true;
    this.jumpVelocity = 5.6;
    this.jumpOffset = 0.001;
    this.vfx.jumpDust(this.playerPos.clone(), 0xf0e2c4, 0.85);
    this.audio.jump();
  }

  private toggleFlight(): void {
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
    this.enterFlight(false);
  }

  private enterFlight(fromDoubleJump: boolean): void {
    if (!this.pilgrim || this.flight.active) return;
    this.cancelCharge();
    this.cancelCleave();
    this.clearTarget();
    this.moveTarget = null;
    this.dash = null;
    this.dashCooldown = 0;
    this.airborne = false;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    const ground = this.world.heightAt(this.playerPos.x, this.playerPos.z);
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
    this.combatTimer = Math.max(this.combatTimer, 2);
  }

  private updateFlight(dt: number): number {
    if (!this.pilgrim || !this.flight.active) return 0;
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const lift =
      (this.keys.has('Space') ? 1 : 0) -
      (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight') ? 1 : 0);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const wasBoosting = this.flightBoosting;
    const frame = this.flight.update(
      dt,
      this.playerPos,
      { forward, strafe, lift, boost, yaw: this.cameraYaw },
      (x, z) => this.world.heightAt(x, z),
      FLIGHT_BOUNDS,
    );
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

  private finishFlightLanding(): void {
    if (!this.pilgrim) return;
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.flightAmount = 0;
    this.flightBank = 0;
    this.flightPitch = 0;
    this.flightSpeed = 0;
    this.flightBoosting = false;
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.vfx.flightLand(this.playerPos.clone(), FLIGHT_COLOR);
    this.audio.jump();
    this.ui.showTutorial('The wind sets you down. Press F to take flight again.', 3600);
    this.showPlayerStatus('TOUCHED DOWN');
  }

  private performShiftDash(): void {
    if (
      !this.pilgrim ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.pilgrim.dead ||
      this.dash ||
      this.dashCooldown > 0
    ) {
      return;
    }
    let dx = 0;
    let dz = 0;
    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      dx += forwardX;
      dz += forwardZ;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      dx -= forwardX;
      dz -= forwardZ;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      dx += rightX;
      dz += rightZ;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      dx -= rightX;
      dz -= rightZ;
    }
    if (Math.hypot(dx, dz) < 0.01) {
      dx = -Math.sin(this.cameraYaw);
      dz = -Math.cos(this.cameraYaw);
    }
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const distance = 3.4;
    const from = this.playerPos.clone();
    const nextX = THREE.MathUtils.clamp(
      this.playerPos.x + dx * distance,
      -PLAYER_BOUNDS.x,
      PLAYER_BOUNDS.x,
    );
    const nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * distance,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.dashColor = HERO_CLASSES[this.pilgrim.classId].dashColor;
    this.dash = { from, to, t: 0, dur: 0.14 };
    this.dashEmit = 0;
    this.dashCooldown = 0.5;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.12);
    this.vfx.stepTrail(from, this.dashColor);
    this.vfx.streakBurst(from, this.dashColor, 0.55, 4);
    this.audio.dash();
    this.fovKick = Math.min(9, this.fovKick + 3.4);
    this.rollKick += (Math.random() - 0.5) * 0.012;
  }

  private castStep(target: THREE.Vector3): void {
    if (!this.pilgrim) return;
    let dx = target.x - this.playerPos.x;
    let dz = target.z - this.playerPos.z;
    let length = Math.hypot(dx, dz);
    if (length < 0.5) {
      dx = Math.sin(this.playerFacing);
      dz = Math.cos(this.playerFacing);
      length = 1;
    }
    dx /= length;
    dz /= length;
    const distance = Math.min(6.6, Math.max(2.8, length));
    const from = this.playerPos.clone();
    const nextX = THREE.MathUtils.clamp(
      this.playerPos.x + dx * distance,
      -PLAYER_BOUNDS.x,
      PLAYER_BOUNDS.x,
    );
    const nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * distance,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.5);
    this.dash = { from, to, t: 0, dur: 0.16 };
    this.dashColor = 0x9ff6e7;
    this.dashEmit = 0;
    this.vfx.aetherstep(
      from.clone().setY(this.world.heightAt(from.x, from.z)),
      to,
      0x9ff6e7,
    );
    this.audio.cast('bolt');
    this.mage.cast('bolt');
    this.castKind = 'bolt';
    this.castTimer = 0.32;
    this.shake(0.1, 0.22);
    this.combatKick(4.2);
  }

  private updateVictoryCountdown(dt: number): void {
    if (this.victoryTimer <= 0) return;
    this.victoryTimer -= dt;
    if (this.victoryTimer > 1.7 && this.lastBossClear <= 0) {
      this.lastBossClear = this.elapsed;
    }
    if (this.victoryTimer <= 1.6 && this.lastBossClear > 0) {
      if (this.elapsed - this.lastBossClear > 0.4) {
        this.enemies.clearAllEnemies(false);
        this.enemies.clearHazards();
        this.lastBossClear = -1;
      }
    }
    if (this.victoryTimer <= 0 && !this.victoryShown) {
      this.victoryShown = true;
      this.resetSkillModes();
      this.mode = 'victory';
      this.playerSpeed = 0;
      this.clearTarget();
      this.aimMarker.visible = false;
      this.ui.setInteraction(null);
      this.ui.showVictory(
        this.pilgrim?.playTime ?? 0,
        this.pilgrim?.level ?? 1,
        this.pilgrim?.itemsFound ?? 0,
      );
      this.audio.setMood('victory');
      this.audio.victory();
      this.currentMood = 'victory';
      this.save();
    }
  }

  private updateInteractionTarget(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.victoryTimer > 0) {
      this.setInteractPrompt(null);
      return;
    }
    if (
      this.flight.active &&
      this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z) > 3.2
    ) {
      this.setInteractPrompt(null);
      return;
    }
    if (this.activeShrine) {
      this.setInteractPrompt(null);
      return;
    }
    let target: InteractTarget | null = null;
    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      if (this.pilgrim.litShrines[id]) continue;
      const location = this.world.locations.shrines[id];
      const distance = distanceXZ(this.playerPos, location);
      if (distance < 5.4 && (!target || distance < target.distance)) {
        target = {
          kind: 'shrine',
          shrine: id,
          label: 'Awaken the Halo Stone',
          distance,
        };
      }
    }

    const allLit = this.pilgrim.sandbox || this.pilgrim.litShrineCount >= 3;
    if (
      allLit &&
      !this.bossSpawned &&
      !this.pilgrim.bossDefeated &&
      distanceXZ(this.playerPos, this.world.locations.crown) < 8.6
    ) {
      target = {
        kind: 'crown',
        label: 'Face the Hollow Warden',
        distance: distanceXZ(this.playerPos, this.world.locations.crown),
      };
    }
    this.setInteractPrompt(target);
    if (target?.kind === 'shrine') {
      this.fireHint('shrine', 'Press E at the Halo Stone. The Hollow will come to stop you.', 4500);
    }
  }

  private currentInteractTarget: InteractTarget | null = null;

  private setInteractPrompt(target: InteractTarget | null): void {
    this.currentInteractTarget = target;
    this.lastInteractLabel = target?.label ?? '';
    this.ui.setInteraction(target ? target.label : null);
  }

  private interact(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const target = this.currentInteractTarget;
    if (!target) return;
    if (target.kind === 'shrine' && target.shrine) {
      this.beginShrineEncounter(target.shrine);
    } else if (target.kind === 'crown') {
      this.beginBossEncounter();
    }
  }

  private beginShrineEncounter(id: ShrineId): void {
    if (!this.pilgrim || this.activeShrine || this.pilgrim.litShrines[id]) return;
    this.activeShrine = id;
    this.clearTarget();
    this.enemies.spawnShrineWave(id, this.pilgrim.level);
    this.audio.bossAwaken();
    this.shake(0.28, 0.65);
    const name =
      id === 'verdant' ? 'Stone of Moss' : id === 'tide' ? 'Stone of Tide' : 'Stone of Embers';
    this.ui.showBanner(
      'A HALO STONE STIRS',
      name,
      'The Hollow are drawn to the light. Break them.',
      4800,
    );
    this.refreshQuest();
    this.setInteractPrompt(null);
  }

  private beginBossEncounter(): void {
    if (!this.pilgrim || this.bossSpawned || this.pilgrim.bossDefeated) return;
    if (!this.pilgrim.sandbox && this.pilgrim.litShrineCount < 3) return;
    this.bossSpawned = true;
    this.activeShrine = null;
    this.clearTarget();
    this.moveTarget = null;
    const crown = this.world.locations.crown;
    const entryZ = crown.z + 11;
    this.playerPos.set(crown.x, this.world.heightAt(crown.x, entryZ), entryZ);
    this.playerFacing = Math.PI;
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
    this.fovKick = 0;
    this.rollKick = 0;
    this.camera.position.copy(this.getFollowPosition());
    this.cameraLookTarget.copy(this.playerPos).add(_vecA.set(0, 1.55, 0));
    this.camera.lookAt(this.cameraLookTarget);
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 1.5);
    const boss = this.enemies.spawnBoss(this.pilgrim.level);
    this.audio.bossAwaken();
    this.audio.setMood('boss');
    this.currentMood = 'boss';
    this.vfx.crownAwaken(this.world.locations.crown.clone());
    this.shake(0.8, 0.9);
    this.ui.showBanner(
      'THE CROWNLESS ARCH',
      'The Hollow Warden',
      'The dark that ate the sun turns to face you.',
      5200,
    );
    this.ui.setBoss(boss, 1);
    this.uiBossVisible = true;
    this.refreshQuest();
    this.setInteractPrompt(null);
  }

  private onGroupCleared(groupId: string): void {
    const id = parseShrineGroup(groupId);
    if (!id || !this.pilgrim) return;
    if (this.activeShrine === id) {
      this.completeShrine(id);
    }
  }

  private completeShrine(id: ShrineId): void {
    if (!this.pilgrim || this.pilgrim.litShrines[id]) return;
    this.pilgrim.addShrineLight(id);
    this.activeShrine = null;
    this.world.awakenShrine(id, true);
    const location = this.world.locations.shrines[id];
    this.vfx.waystone(location.clone());
    this.audio.waystone();
    this.pilgrim.addSkillPoints(2);
    this.pilgrim.gainXp(48);
    this.pilgrim.heal(this.pilgrim.stats.maxHp * 0.25);
    const item = createItem({
      minRarity: 'epic',
      level: this.pilgrim.level + 1,
    });
    this.awardItem(item);
    this.audio.levelUp();
    this.questRefreshAfterDelay();
    this.save();
    this.ui.updateVitals(this.pilgrim, this.inCombat);

    if (this.pilgrim.litShrineCount >= 3) {
      this.world.awakenCrown(true);
      this.vfx.crownAwaken(this.world.locations.crown.clone());
      this.audio.bossAwaken();
      this.ui.showBanner(
        'THREE LIGHTS, ONE DAWN',
        'The Way Opens',
        'The Crownless Arch remembers your name.',
        5600,
      );
      this.ui.toast(
        'legendary',
        'THE PILGRIMAGE',
        'The Crownless Arch is open',
        'Walk north beneath the arch. The Hollow Warden waits.',
        6500,
      );
    } else {
      const name =
        id === 'verdant' ? 'The Stone of Moss' : id === 'tide' ? 'The Stone of Tide' : 'The Stone of Embers';
      this.ui.showBanner(
        'A HALO STONE SINGS',
        name,
        'The valley remembers a little more light.',
        5000,
      );
      this.ui.toast(
        'epic',
        'STARLIGHT',
        '+2 Starlight',
        'Press K to kindle the Constellation.',
        6000,
      );
    }
    this.fireHint('constellation', 'Press K to kindle a star in the Constellation.', 5000);
    this.refreshQuest();
  }

  private questRefreshAfterDelay(): void {
    // Immediate HUD update ensures dots respond before the banner fully appears.
    this.refreshQuest();
  }

  private onEnemyDamaged(enemy: Enemy, amount: number, crit: boolean): void {
    this.combatTimer = 6;
    const screen = this.projectWorld(
      enemy.pos.x,
      enemy.pos.y + enemy.model.height * 0.62,
      enemy.pos.z,
    );
    if (screen) {
      this.ui.spawnDamage(screen.x, screen.y, amount, crit ? 'crit' : 'normal');
    }
    if (crit) this.shake(0.1, 0.18);
  }

  private onEnemyDeath(enemy: Enemy): void {
    if (!this.pilgrim) return;
    this.events.emit('kill', {
      target: enemy,
      dir: enemy.lastHit?.dir.clone() ?? new THREE.Vector3(),
      weight: enemy.lastHit?.weight ?? 'medium',
    });
    this.combatTimer = 6;
    this.audio.enemyDeath();
    const xp = enemy.xp;
    const levelResult = this.pilgrim.gainXp(xp);
    if (levelResult.levels > 0) {
      this.audio.levelUp();
      this.vfx.levelUp(this.playerPos.clone());
      this.ui.toast(
        'legendary',
        'STARLIGHT',
        `Level ${this.pilgrim.level}`,
        'A new star waits in the Constellation. Press K.',
        6500,
      );
      this.fireHint('level', 'A new star waits in the Constellation. Press K to kindle it.', 5200);
      this.shake(0.18, 0.35);
    } else if (enemy.kind === 'golem') {
      this.ui.toast('common', 'AETHER', `+${xp}`, 'The valley drinks the dark.', 1900);
    }

    const dropChance = enemy.kind === 'wisp' ? 0.15 : enemy.kind === 'golem' ? 0.42 : 1;
    if (rand() < dropChance) {
      const minRarity = enemy.kind === 'warden' ? 'legendary' : enemy.kind === 'golem' ? 'rare' : 'common';
      const item = createItem({
        minRarity,
        level: this.pilgrim.level + (enemy.kind === 'warden' ? 1 : 0),
      });
      this.awardItem(item);
    }

    if (enemy.isBoss) {
      this.handleBossDefeated();
    } else if (this.selectedEnemy === enemy) {
      const next = this.enemies.nearest(this.playerPos, 11, enemy);
      if (next) this.selectEnemy(next);
      else this.clearTarget();
    }

    if (this.pilgrim.skillPoints > 0) this.ui.updateBadges();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    this.save();
  }

  private handleBossDefeated(): void {
    if (!this.pilgrim || this.pilgrim.bossDefeated) return;
    this.ui.impactFrame('critical', '#ffd27a');
    this.pilgrim.bossDefeated = true;
    this.pilgrim.invuln = 6;
    this.combatTimer = 0;
    this.bossSpawned = false;
    this.victoryTimer = 3.5;
    this.lastBossClear = this.elapsed;
    this.world.awakenCrown(true);
    this.vfx.crownAwaken(this.world.locations.crown.clone());
    this.audio.bossAwaken();
    this.ui.hideBoss();
    this.uiBossVisible = false;
    this.ui.showBanner(
      'THE HOLLOW SUN IS STILL',
      'The Dawn Remembers',
      'The fields will bloom for another hundred years.',
      4500,
    );
    const legendary = createItem({ minRarity: 'legendary', level: (this.pilgrim.level ?? 1) + 2 });
    this.awardItem(legendary);
    this.refreshQuest();
    this.save();
  }

  private awardItem(item: ReturnType<typeof createItem>): void {
    if (!this.pilgrim) return;
    const current = this.pilgrim.equipped[item.slot];
    const comparison = current ? itemScore(item) - itemScore(current) : 99;
    const result = this.pilgrim.addItem(item);
    if (result.action === 'equipped') {
      this.ui.toast(
        item.rarity,
        comparison > 0 ? 'RELIC EQUIPPED' : 'RELIC TAKEN',
        item.name,
        `${this.enemySlotLabel(item.slot)} · ${itemScore(item)} power`,
        item.rarity === 'common' ? 3600 : 5200,
      );
      this.ui.markNewItems(0);
    } else if (result.action === 'stored') {
      this.ui.markNewItems(1);
      this.ui.toast(
        item.rarity,
        'RELIC ADDED TO SATCHEL',
        item.name,
        'Press I to compare and equip.',
        item.rarity === 'common' ? 3800 : 5400,
      );
      if (item.rarity !== 'common') {
        this.ui.showLoot(item, this.pilgrim.equipped[item.slot]);
      }
    } else {
      this.ui.toast('common', 'SATCHEL FULL', 'The relic is lost to the grass', 'Discard something in your satchel.', 3800);
    }
    this.ui.refreshPanels();
    this.ui.updateBadges();
    this.save();
  }

  private enemySlotLabel(slot: string): string {
    if (slot === 'staff') return 'Staff';
    if (slot === 'robe') return 'Raiment';
    if (slot === 'circlet') return 'Circlet';
    return 'Relic';
  }

  private onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.wardTimer > 0 && this.wardHp > 0) {
      const absorbed = Math.min(this.wardHp, amount);
      this.wardHp -= absorbed;
      amount -= absorbed;
      this.vfx.wardImpact(this.playerPos.clone(), 3.2, heavy);
      const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.8, this.playerPos.z);
      if (screen) this.ui.spawnCombatText(screen.x, screen.y, `AEGIS −${Math.round(absorbed)}`, 'status');
      this.audio.impact(false);
      this.shake(0.08, 0.18);
      if (this.wardHp <= 0.5) this.breakWard();
      if (amount <= 0.5) {
        this.ui.updateVitals(this.pilgrim, true);
        return;
      }
    }
    const result = this.pilgrim.takeDamage(amount);
    if (result.actual <= 0 && result.absorbed <= 0) return;
    this.events.emit('playerHurt', {
      amount: Math.round(result.actual),
      heavy,
      source: source.clone(),
    });
    this.combatTimer = 6;
    this.hurtTimer = 0.45;
    this.mage.hurt();
    this.audio.hurt();
    this.ui.flashDamage();
    this.shake(heavy ? 0.5 : 0.22, heavy ? 0.6 : 0.3);
    this.combatKick(heavy ? 2.6 : 1.0);
    if (heavy) this.ui.impactFrame('hit', '#ff9a7c');
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.45, this.playerPos.z);
    if (screen) {
      this.ui.spawnCombatText(screen.x, screen.y, `−${Math.round(result.actual || result.absorbed)}`, 'hurt');
    }
    this.ui.updateVitals(this.pilgrim, true);
    if (result.died) {
      this.handlePlayerDeath(source);
    }
  }

  private handlePlayerDeath(source: THREE.Vector3): void {
    if (!this.pilgrim) return;
    this.resetSkillModes();
    this.mode = 'dead';
    this.playerSpeed = 0;
    this.castTimer = 0;
    this.dash = null;
    this.dashCooldown = 0;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.airborne = false;
    this.hitstop = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.clearTarget();
    this.aimMarker.visible = false;
    this.ui.showDeath();
    this.ui.setInteraction(null);
    this.mage.setTransparent(0.42);
    this.lastAlpha = 0.42;
    this.audio.setMood('explore');
    this.currentMood = 'explore';
    this.vfx.impact(
      _vecA.set(source.x, source.y + 0.5, source.z),
      0xff7658,
      0.9,
    );
    this.save();
  }

  private respawn(): void {
    if (!this.pilgrim) return;
    this.resetSkillModes();
    this.ui.hideDeath();
    this.pilgrim.respawn();
    this.mode = 'playing';
    this.activeShrine = null;
    this.bossSpawned = false;
    this.victoryTimer = 0;
    this.playerPos.copy(this.world.locations.start);
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerFacing = Math.PI;
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, true);
    this.mage.setTransparent(1);
    this.lastAlpha = 1;
    this.moveTarget = null;
    this.strikeQueue = [];
    this.pendingBeams = [];
    this.pendingNovas = [];
    this.pendingArts = [];
    this.scheduler.clear();
    this.enemies.resetForRespawn();
    this.clearTarget();
    this.ui.hideBoss();
    this.uiBossVisible = false;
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
    this.fovKick = 0;
    this.rollKick = 0;
    this.camera.position.copy(this.getFollowPosition());
    this.cameraLookTarget.copy(this.playerPos).add(_vecA.set(0, 1.55, 0));
    this.camera.lookAt(this.cameraLookTarget);
    this.refreshQuest();
    this.ui.setQuest(this.buildQuestState());
    this.ui.showTutorial('The light returns. The Halo Stones are patient.', 4400);
    this.save();
  }

  private toggleMute(): void {
    if (!this.pilgrim) {
      this.preferredMuted = !this.preferredMuted;
      localStorage.setItem('aurelith.muted', this.preferredMuted ? '1' : '0');
      this.audio.setMuted(this.preferredMuted);
      this.ui.setMuted(this.preferredMuted);
      return;
    }
    this.pilgrim.muted = !this.pilgrim.muted;
    this.preferredMuted = this.pilgrim.muted;
    localStorage.setItem('aurelith.muted', this.preferredMuted ? '1' : '0');
    this.audio.setMuted(this.pilgrim.muted);
    this.ui.setMuted(this.pilgrim.muted);
    this.audio.ui();
    this.save();
  }

  private setAutoEquip(value: boolean): void {
    if (!this.pilgrim) return;
    this.pilgrim.autoEquip = value;
    this.audio.ui();
    this.ui.refreshPanels();
    this.save();
  }

  private equipItem(itemId: string): void {
    if (!this.pilgrim) return;
    const item = this.pilgrim.inventory.find((entry) => entry.id === itemId);
    if (!item) return;
    const replaced = this.pilgrim.equipFromInventory(itemId);
    this.audio.pickup(RARITY_INDEX[item.rarity]);
    this.ui.toast(item.rarity, 'RELIC EQUIPPED', item.name, replaced ? `${replaced.name} returned to your satchel.` : 'A new shape of light.', 3800);
    this.ui.refreshPanels();
    this.ui.updateBadges();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    this.save();
  }

  private discardItem(itemId: string): void {
    if (!this.pilgrim) return;
    this.pilgrim.discard(itemId);
    this.audio.ui();
    this.ui.refreshPanels();
    this.save();
  }

  private unlockSkill(skillId: SkillId): void {
    if (!this.pilgrim) return;
    const result = this.pilgrim.unlockSkill(skillId);
    if (!result.ok) {
      this.audio.ui();
      this.ui.toast('common', 'THE CONSTELLATION', result.reason, 'The stars wait for those who are ready.', 3200);
      this.ui.refreshPanels();
      return;
    }
    this.audio.levelUp();
    this.vfx.levelUp(this.playerPos.clone());
    const mythic = skillId === 'zoltraak' || skillId === 'purple' || skillId === 'rasengan' || skillId === 'breath';
    this.ui.toast(
      'legendary',
      mythic ? 'A MYTHIC ART REMEMBERS' : 'A STAR IS KINDLED',
      result.nodeName ?? 'A new light',
      mythic ? 'Its key is waiting on the mythic rail. Press 5 – 8.' : 'Your covenant with the dawn grows brighter.',
      5200,
    );
    this.ui.refreshPanels();
    this.ui.updateVitals(this.pilgrim, this.inCombat);
    this.save();
  }

  private startNewJourney(
    classId: ClassId = 'mage',
    heroId: HeroId = 'seraphine',
    sandbox = false,
  ): void {
    Pilgrim.clearSave();
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(null, classId, heroId, sandbox);
  }

  private continueJourney(): void {
    const save = Pilgrim.load();
    if (!save) {
      this.ui.showClassSelect();
      return;
    }
    this.ui.hideVictory();
    this.ui.hideDeath();
    this.beginJourney(save);
  }

  private beginJourney(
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

  private refreshQuest(): void {
    if (!this.pilgrim) return;
    this.ui.setQuest(this.buildQuestState());
    this.ui.updateBadges();
  }

  private buildQuestState(): QuestState {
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

  private resetSkillModes(): void {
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

  private onPanelOpened(): void {
    this.panelPaused = true;
    this.keys.clear();
    this.aimMarker.visible = false;
    this.cancelCharge();
    this.cancelCleave();
    this.audio.ui();
  }

  private onPanelClosed(): void {
    this.panelPaused = false;
  }

  private returnToTitle(): void {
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

  private continueAfterVictory(): void {
    this.ui.hideVictory();
    this.mode = 'playing';
    this.victoryTimer = 0;
    this.audio.setMood('explore');
    this.currentMood = 'explore';
    this.ui.showTutorial('The fields are quiet. Wander in the light.', 4000);
    this.save();
  }

  /* ------------------------------------------------------------------ */
  /* Debug / test API support (#2). Public but only wired up by the      */
  /* guarded DebugApi module; production builds without ?debug=1 never   */
  /* install it.                                                         */
  /* ------------------------------------------------------------------ */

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

  debugStep(frames = 1): Promise<void> {
    this.debugPaused = true;
    this.debugPendingSteps += Math.max(1, Math.min(600, Math.floor(frames)));
    this.debugNeedsRender = true;
    return new Promise<void>((resolve) => {
      this.debugStepWaiters.push(resolve);
    });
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

  private suppressSave = false;

  private save(): void {
    if (!this.pilgrim || this.suppressSave) return;
    this.pilgrim.writeSave();
  }

  saveNow(): void {
    this.save();
  }

  private fireHint(key: string, text: string, duration = 4000): void {
    if (this.hintSet.has(key)) return;
    if (this.mode !== 'playing') return;
    this.hintSet.add(key);
    this.ui.showTutorial(text, duration);
  }

  /** Dust, shake, hit-stop and the one-time discovery hint for destruction. */
  private applyDestructionFeedback(): void {
    const events = this.world.drainDestructionEvents();
    for (const ev of events) {
      _vecA.set(ev.x, ev.y, ev.z);
      this.vfx.destructionBurst(
        _vecA,
        ev.scale,
        ev.dustColor,
        ev.color,
        ev.kind === 'crater',
        ev.big,
      );
      if (ev.kind === 'propHit') continue;
      this.events.emit('worldDamage', {
        kind: ev.kind === 'crater' ? 'crater' : 'prop',
        point: new THREE.Vector3(ev.x, ev.y, ev.z),
        radius: ev.scale,
        amount: ev.scale,
      });
      this.audio.impact(ev.big);
      this.shake(ev.shake, ev.shakeDuration);
      this.combatKick(ev.kick);
      if (ev.kind === 'propBreak') {
        this.fireHint(
          'destruction',
          'The old works yield. Cleave timber, crack stone, and the meadow remembers.',
          4600,
        );
        if (ev.big) this.ui.impactFrame('heavy', hexColor(ev.color));
      } else {
        this.fireHint(
          'destruction',
          'The old works yield. Cleave timber, crack stone, and the meadow remembers.',
          4600,
        );
      }
    }
  }

  private shake(amount: number, duration: number): void {
    this.shakeAmount = amount;
    this.shakeTime = duration;
    this.shakeTimer = duration;
  }

  private projectWorld(x: number, y: number, z: number): { x: number; y: number } | null {
    _screen.set(x, y, z);
    _screen.project(this.camera);
    if (_screen.z < -1 || _screen.z > 1) return null;
    return {
      x: (_screen.x * 0.5 + 0.5) * window.innerWidth,
      y: (-_screen.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  private showPlayerStatus(text: string): void {
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 2.1, this.playerPos.z);
    if (screen) this.ui.spawnCombatText(screen.x, screen.y, text, 'status');
  }

  private showPlayerHeal(amount: number): void {
    const screen = this.projectWorld(this.playerPos.x, this.playerPos.y + 1.7, this.playerPos.z);
    if (screen) this.ui.spawnDamage(screen.x, screen.y, amount, 'heal');
  }

  private updateBossUI(): void {
    if (!this.enemies.activeBoss && this.uiBossVisible) {
      this.ui.hideBoss();
      this.uiBossVisible = false;
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const dispose of this.disposers) dispose();
    this.enemies.dispose();
    this.vfx.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}

const RARITY_INDEX: Record<string, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};
