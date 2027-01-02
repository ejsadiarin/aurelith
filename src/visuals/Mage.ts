/**
 * The player hero: Seraphine or Elian, in any of the three class kits (#10).
 *
 * A stable facade over the skinned `HeroRig` (Quaternius base character +
 * outfits on the UAL skeleton, AURELITH's procedural kit, AnimGraph over the
 * UAL 1 + 2 clips). Until `attachAssets()` resolves, and whenever the hero
 * assets are missing, a procedural `FallbackHero` stands in.
 *
 * Origin at the feet, facing +Z. `root.rotation.y` is the facing; the player
 * controller owns `root.rotation.x/z` (lean) and `root.scale` (squash).
 */
import type { SuitModel } from './armour/wear';
import type { Saddle } from './hero/SaddlePose';
import type { Rest } from './hero/RestPose';
import type { Stroke } from './hero/PetHand';
import type { Gesture } from '../game/emotes';
import type { Mood } from './vrm/VrmFace';
import type { ChargeSpell } from '../game/aimShapes';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Attire, ClassId, HeroId } from '../game/types';
import type { AssetLoader } from '../assets/AssetLoader';
import { applyFade, clamp, collectFadeEntries, damp, wrapAngle, type FadeEntry } from './characters/ProceduralKit';
import { ActionTimeline, actionLength, type ActionAnim, type ActionHandlers } from '../combat/AnimEvents';
import { ACTION_ANIMS, TWIN_ANIMS, BASIC_ANIMS, CHARGE_LOOPS, type ActionId } from '../combat/abilityAnims';
import type { CastKind, GraphActionId, PlayOptions } from './hero/AnimGraph';
import type { SwingState } from './hero/WeaponPose';
import { pathOf } from './anim/swingPath';
import type { GroundSampler } from './hero/FootIk';
import { HeroRig, type HeroBody, type OutfitTexture, type RigInput } from './hero/HeroRig';
import { createHeroMaterials, disposeHeroMaterials, type HeroMaterials } from './hero/heroMaterials';
import { FallbackHero } from './hero/procedural/FallbackHero';
import { FEEL } from '../combat/feel';
import { WeaponTrail } from './vfx/WeaponTrail';
import { StaffFx } from './hero/procedural/StaffFx';
import type { NamedSteel } from './hero/procedural/NamedBlade';
import { WeaponModels } from './hero/procedural/WeaponModels';
import { vrmRigRequested } from './vrm/flag';
import { type Look, partFiles } from '../game/looks';
import type { FreeHandCast } from '../combat/freeHand';
import { BLADE_SWINGS } from '../combat/bladeSwings';
import { castSpeed, FAMILY, SECOND_DRAW, type WeaponFamily } from '../game/builds';
import type { SwingSpec } from '../combat/swings';
import { needsWeapon, STANCE, Stance, type StanceForce, type StanceState } from '../game/stance';

export interface MageMotion {
  /** #153: in water too deep to stand: 0 hanging upright … 1 stretched out along it; absent on land. */
  swim?: number;
  /** 0…1 under in a dive. */
  dive?: number;
  wet?: { height: number; amount: number };
  speed: number;
  casting: null | CastKind;
  hurt: boolean;
  /** 0..1 levitation blend, smoothed internally. Optional for compatibility. */
  flight?: number;
  /** Bank angle in radians; positive banks right. Optional. */
  flightBank?: number;
  /** Forward lean in radians; positive leans into travel. Optional. */
  flightPitch?: number;
  /** 0..1 airborne (jump/fall) blend. */
  air?: number;
  /** Vertical speed while airborne, m/s (positive rising). */
  airVelocity?: number;
  /** #163: on the wind, arms spread. */
  glide?: boolean;
  /** 0..1 dash lunge. */
  lunge?: number;
  // --- AnimGraph inputs (#10). All optional: derived from root motion when absent.
  /** World velocity, m/s. */
  velocity?: THREE.Vector3;
  grounded?: boolean;
  /** Seconds since leaving the ground. */
  airTime?: number;
  dashing?: boolean;
  /** Vertical speed, m/s (+ rising). */
  verticalSpeed?: number;
  /** Ground acceleration along travel, m/s². */
  accel?: number;
  /** The speed being run up to, m/s. */
  wanted?: number;
  /** The run is lost: play the death state and hold it. */
  dead?: boolean;
  /** The run is won: play the victory state. */
  victory?: boolean;
  /**
   * #95: a fight, a lock-on or an aim is on, so the weapon should be out.
   * Absent (menus, hero lab): the stance stays as it is.
   */
  engaged?: boolean;
  /**
   * #125: the feet may travel where the body doesn't face (a lock-on). False:
   * the body is turning into its travel, so the stride runs forward all along
   * instead of flashing through a backpedal. Absent: read from the velocity.
   */
  strafe?: boolean;
}

export type { CastKind, GraphActionId, PlayOptions, ActionId, ActionHandlers };

/** `Mage.play()` ids: graph one-shots plus the legacy cast kinds. */
export type MageActionId = GraphActionId | `cast_${CastKind}`;

/** Legacy `cast(kind)` → an ability action with no gameplay handlers. */
const CAST_ACTION: Record<CastKind, Exclude<ActionId, 'basic'> | 'basic'> = {
  bolt: 'basic',
  nova: 'nova',
  beam: 'beam',
  heal: 'mend',
};

const HERO_IDS: readonly HeroId[] = ['seraphine', 'elian'];
const CLASS_IDS: readonly ClassId[] = ['mage', 'warrior', 'ranger'];

/** Seconds a cast keeps the staff glow and palm rune lit. */
const CAST_DURATION: Record<CastKind, number> = { bolt: 0.9, nova: 1.5, beam: 1.15, heal: 1.55 };
/** Airflow → spring acceleration gain for hair and cloth (#13). */
const AIR_DRAG = 3.2;
/** Stiffness (1/s) of the critically damped turn toward the facing: 90 % in 0.22 s. */
const TURN_RATE = 18;
/** #95: seconds a charge gives the draw. */
const STANCE_CHARGE_DRAW = 0.15;
/** Minimum seconds the staff glow holds for an action. */
const GLOW_MIN = 0.6;

const OUTFIT_TEXTURES: Record<OutfitTexture, string> = {
  dawnsworn: 'hero-tex-dawnsworn',
  sunblade: 'hero-tex-sunblade',
  veilrunner: 'hero-tex-veilrunner',
};

/** Chest over the ground, and the steepest a basic attack points, for `aimPitch`. */
/** #109: the string hand has the arrow on the string from here (s); the bow stays on its target this long after. */
const BOW_STAYS = 0.3;
const CHEST_HEIGHT = 1.25;
const MAX_AIM = 0.6;
/** Seconds without an attack after which the rotation starts over. */
const BASIC_REST = 0.9;
/** Half the width of a thrust's streak, m, and how early a swing's trail starts. */
const THRUST_WIDTH = 0.035;
const TRAIL_LEAD = 0.07;

const _velocity = new THREE.Vector3();
const _smearBase = new THREE.Vector3();
const _smearTip = new THREE.Vector3();
const _position = new THREE.Vector3();

/** What a created hero's body can do besides (#155). */
type CreatedBody = HeroBody & { wearLook(look: Look): void; emptyHands: boolean };

export class Mage {
  /** #17: footsteps from the foot-IK plant events (skinned hero only). */
  onFootPlant: ((side: number, at: THREE.Vector3) => void) | null = null;

  readonly root = new THREE.Group();
  readonly handAnchor = new THREE.Object3D();
  readonly staffOrb: THREE.Mesh;

  private readonly spin = new THREE.Group();
  private readonly mats: HeroMaterials;
  private readonly fx: StaffFx;
  private readonly trail = new WeaponTrail();
  /** The left blade's, for a pair (#89); the same program. */
  private readonly offTrail = new WeaponTrail();
  private trailing = false;
  /** Pitch from the chest to what the running attack is aimed at. */
  private aimPitch = 0;
  private swing: SwingState | null = null;
  /** #109: what the bow does this frame. */
  private readonly bow = { nocked: false, aimed: false };
  private readonly rigs: Partial<Record<HeroId, HeroBody>> = {};
  /** #149: their traveller's clothes and what else has been worn, by `hero:attire`. */
  private readonly wardrobe = new Map<string, HeroBody>();
  private attire: Attire = 'traveller';
  private dye = 'weapon';
  private dress: ((hero: HeroId, attire: Attire) => Promise<HeroBody | null>) | null = null;
  /** A new body needs its shaders before it is seen. */
  onDress: ((root: THREE.Object3D) => Promise<unknown>) | null = null;
  private fallback: FallbackHero | null;
  private fadeEntries: FadeEntry[] = [];
  private alphaApplied = 1;
  private ground: GroundSampler | null = null;
  private hero: HeroId = 'seraphine';
  private classId: ClassId = 'mage';
  /** #88: the weapon family in hand (`runehands`: none) and whether a shield is worn. */
  private family: WeaponFamily = 'staff';
  private shield = false;
  /** #160: the build's first weapon and the one it carries beside it; `family` is whichever is in use. */
  private first: WeaponFamily = 'staff';
  private second: WeaponFamily | null = null;

  /** #95: drawn or put away. */
  private readonly drawing = new Stance();
  private currentFacing = 0;
  private targetFacing = 0;
  private turnRate = 0;
  /** Yaw velocity of the damped turn, rad/s. */
  private facingSpeed = 0;
  private flightW = 0;
  private speedSmoothed = 0;
  private accel = 0;
  private readonly lastPosition = new THREE.Vector3();
  private hasLastPosition = false;
  private readonly velocity = new THREE.Vector3();

  private castKind: CastKind | null = null;
  private castTime = 0;
  private glowFor = 0;
  /** Ability timeline (#12): release markers fire gameplay on the pose clock. */
  private readonly timeline = new ActionTimeline();
  private actionKey = 0;
  /** Changes with every `perform`, not with a clip inside one: a swing runs on through it. */
  private swingKey = 0;
  private stageClip = '';
  private basicIndex = -1;
  /** Seconds since the last basic attack ended. */
  private sinceBasic = Infinity;
  private chargeSpell: ChargeSpell | null = null;
  private chargeRatio = 0;
  private motionCastLast: CastKind | null = null;
  private motionHurtLast = false;
  /** Seconds the face still shows the last blow (#75). */
  private hurtT = 0;
  private spellGlow = 0;
  private palmIntensity = 0;
  /** #148: the head under the free hand, while an animal is petted. */
  /** #236: where they sit or lie. */
  readonly rest: Rest = { kind: 'sit', weight: 0, at: new THREE.Vector3() };
  /** #239: set by whoever moves the hero while they ride. */
  readonly saddle: Saddle = { mounted: false, weight: 0, pace: 0, bend: 0, swing: 0, hands: [new THREE.Vector3(), new THREE.Vector3()] };
  /** #261: whether the clothes shade each other; the played hero's do. */
  set selfShade(on: boolean) {
    this.rigInput.selfShade = on;
  }
  readonly stroke: Stroke = { on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), tall: false };
  private readonly rigInput: RigInput = {
    speed: 0,
    grounded: true,
    verticalSpeed: 0,
    flight: 0,
    dashing: false,
    dead: false,
    victory: false,
    turnRate: 0,
    accel: 0,
    localVelocityX: 0,
    localVelocityZ: 0,
    elapsed: 0,
    airflow: new THREE.Vector3(),
  };

  constructor(scene: THREE.Scene) {
    this.root.name = 'Seraphine';
    this.spin.name = 'hero-spin';
    this.root.add(this.spin);
    this.mats = createHeroMaterials();
    this.fx = new StaffFx(this.mats);
    this.staffOrb = this.fx.orb;
    this.fallback = new FallbackHero(this.mats);
    this.spin.add(this.fallback.root);
    this.mountFocus();
    this.fadeEntries = collectFadeEntries(this.root);
    this.setFacing(0, true);
    scene.add(this.root);
    scene.add(this.trail.mesh, this.offTrail.mesh);
  }

  /**
   * Build the skinned heroes from the preloaded hero assets. Resolves `false`
   * (keeping the fallback) when the files are missing. `vrm` asks for the
   * anime heroes (#75); each falls back to the classic rig on its own.
   */
  async attachAssets(assets: AssetLoader, vrm = vrmRigRequested(), heroes: readonly HeroId[] = HERO_IDS): Promise<boolean> {
    const weaponsReady = WeaponModels.load(assets);
    const [anims, ...textures] = await Promise.all([
      assets.load<GLTF>('hero-anims'),
      ...Object.values(OUTFIT_TEXTURES).map((id) => assets.load<THREE.Texture>(id)),
      ...heroes.map((hero) => assets.load<GLTF>(`hero-${hero}`)),
    ]);
    if (!anims || anims.animations.length === 0) return false;
    const outfit: Partial<Record<OutfitTexture, THREE.Texture>> = {};
    (Object.keys(OUTFIT_TEXTURES) as OutfitTexture[]).forEach((key, i) => {
      const texture = textures[i] as THREE.Texture | null;
      if (!texture) return;
      // glTF UV convention (outfit UVs tile past 0..1, so repeat).
      texture.flipY = false;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      outfit[key] = texture;
    });
    const weapons = await weaponsReady;
    // #75: ?rig=vrm. A hero without a usable VRM keeps the classic rig.
    const avatars = vrm
      ? await import('./vrm').then((module) => module.loadVrmHeroes(heroes, assets, anims, this.mats, 'traveller', weapons)).catch(() => ({}) as Partial<Record<HeroId, HeroBody>>)
      : {};
    if (vrm) this.dress = async (hero, attire) => (await (await import('./vrm')).loadVrmHeroes([hero], assets, anims, this.mats, attire, weapons))[hero] ?? null;
    if (vrm) this.create = async (look) => (await import('./vrm')).loadCreated(look, assets, anims, this.mats, weapons);
    for (const hero of heroes) {
      let rig: HeroBody | undefined = avatars[hero];
      if (!rig) {
        const instance = assets.instance(`hero-${hero}`);
        if (!instance) continue;
        rig = new HeroRig(hero, { scene: instance.root, clips: anims.animations, clipRoot: anims.scene, textures: outfit }, this.mats, weapons);
      }
      this.welcome(rig);
      this.rigs[hero] = rig;
      this.wardrobe.set(`${hero}:traveller`, rig);
    }
    if (heroes.length > 0 && !this.rigs.seraphine && !this.rigs.elian) return false;
    this.fallback?.dispose();
    this.fallback = null;
    this.applyLook();
    return true;
  }

  private welcome(rig: HeroBody): void {
    rig.root.visible = false;
    rig.setGround(this.ground);
    rig.footIk.onPlant = (side, at) => this.onFootPlant?.(side, at);
    this.spin.add(rig.root);
  }

  /** #149: put on another set of clothes. Resolves false when there is none for this hero. */
  async setAttire(attire: Attire, dye = this.dye): Promise<boolean> {
    this.attire = attire;
    this.dye = dye;
    // A created hero wears what their look says.
    if (this.look) return false;
    const { hero } = this;
    const key = `${hero}:${attire}`;
    let rig = this.wardrobe.get(key);
    if (!rig) {
      const made = await this.dress?.(hero, attire);
      if (!made) return false;
      this.welcome(made);
      await this.onDress?.(made.root);
      this.wardrobe.set(key, made);
      rig = made;
    }
    // Changed their mind while it was on its way.
    if (this.attire !== attire) return false;
    const worn = this.rigs[hero];
    if (worn && worn !== rig) worn.root.visible = false;
    this.rigs[hero] = rig;
    rig.dye = this.dye;
    this.applyLook();
    return true;
  }

  /** #155: a hero of the player's own instead of the two we know. */
  private look: Look | null = null;
  /** Bodies put on from now on show no weapon. */
  emptyHands = false;
  private created: { files: string; rig: CreatedBody } | null = null;
  private create: ((look: Look) => Promise<CreatedBody>) | null = null;

  /**
   * Take on `look`, or be Seraphine or Elian again (null). Colours and faces change at once, other hair, ears or clothes when their
   * files are in. Resolves false when they can't be had or another choice came in between.
   */
  async setLook(look: Look | null): Promise<boolean> {
    this.look = look;
    const last = this.created;
    if (!look) {
      this.created = null;
      if (last) {
        for (const hero of HERO_IDS) if (this.rigs[hero] === last.rig) this.rigs[hero] = this.wardrobe.get(`${hero}:traveller`);
        last.rig.dispose();
        this.applyLook();
      }
      return true;
    }
    this.hero = look.gender === 'male' ? 'elian' : 'seraphine';
    const files = partFiles(look).join();
    // Whoever has that body stands in until the first look is here.
    if (!last) this.applyLook();
    let next = last;
    if (last?.files !== files) {
      const rig = await this.create?.(look).catch((error: unknown) => {
        console.warn("AURELITH assets: this look can't be put together", error);
        return null;
      });
      if (!rig) return false;
      this.welcome(rig);
      await this.onDress?.(rig.root);
      if (this.look !== look) {
        rig.dispose();
        return false;
      }
      next = { files, rig };
    }
    if (!next) return false;
    next.rig.wearLook(look);
    next.rig.emptyHands = this.emptyHands;
    this.created = next;
    for (const hero of HERO_IDS) if (last && this.rigs[hero] === last.rig) this.rigs[hero] = this.wardrobe.get(`${hero}:traveller`);
    const worn = this.rigs[this.hero];
    if (worn && worn !== next.rig) worn.root.visible = false;
    this.rigs[this.hero] = next.rig;
    if (last && last !== next) last.rig.dispose();
    this.applyLook();
    return true;
  }

  /** The files of the created hero that is worn, or null. */
  get lookWorn(): string | null {
    return this.created && this.rigs[this.hero] === this.created.rig ? this.created.files : null;
  }

  /** #295: armour over whoever is played, whatever body they have; null takes it off. */
  wearSuit(model: SuitModel | null, helmet = true): void {
    this.suit = { model, helmet };
    this.rig?.wearSuit?.(model, helmet);
  }
  private suit: { model: SuitModel | null; helmet: boolean } = { model: null, helmet: true };

  /** What the picture really shows, for the checks. */
  get suitDrawn(): 'suit' | 'no helmet' | null {
    const suit = this.rig?.root.getObjectByName('worn-suit') as THREE.Mesh | undefined;
    return suit?.visible ? (suit.geometry.drawRange.count === Infinity ? 'suit' : 'no helmet') : null;
  }

  /** How tall and broad it is drawn, in metres; for the checks. */
  suitSize(): [tall: number, broad: number] | null {
    const suit = this.rig?.root.getObjectByName('worn-suit') as THREE.SkinnedMesh | undefined;
    if (!suit) return null;
    suit.updateWorldMatrix(true, false);
    suit.computeBoundingBox();
    const size = suit.boundingBox!.getSize(new THREE.Vector3());
    return [size.y, Math.max(size.x, size.z)];
  }

  get wearsSuit(): boolean {
    return this.suit.model !== null;
  }

  /** Own colours for what the hero wears now; null: every outfit as dyed. */
  paint(colours: ReadonlyArray<string | null> | null): void {
    if (colours) this.rig?.paint?.(colours);
    else for (const rig of this.wardrobe.values()) rig.paint?.([]);
  }

  /** Terrain height under a point, for foot IK (#11). */
  setGroundSampler(sampler: GroundSampler | null): void {
    this.ground = sampler;
    for (const rig of [...Object.values(this.rigs), ...this.wardrobe.values()]) rig?.setGround(sampler);
  }

  /** The skinned rig in use, or null while the fallback stands in. */
  get rig(): HeroBody | null {
    return this.rigs[this.hero] ?? null;
  }

  setHero(hero: HeroId): void {
    if (!HERO_IDS.includes(hero)) return;
    this.hero = hero;
    this.applyLook();
    if (this.wardrobe.has(`${hero}:traveller`)) void this.setAttire(this.attire);
  }

  /** Swap the visible class kit. Safe at any point in the model lifecycle. */
  setClass(classId: ClassId): void {
    if (!CLASS_IDS.includes(classId)) return;
    this.setWeapon(classId === 'mage' ? 'staff' : classId === 'warrior' ? 'longsword' : 'bow', classId === 'warrior');
  }

  /** #88: what is held decides the models, the hold and the attacks. */
  setWeapon(family: WeaponFamily, shield = false, second: WeaponFamily | null = null): void {
    if (family !== this.family) this.basicIndex = -1;
    this.family = this.first = family;
    this.second = second === family ? null : second;
    this.shield = shield;
    this.classId = FAMILY[family].kit;
    this.applyLook();
  }

  /** The weapon in use (#160): the first, but for a skill of the second. */
  get hand(): WeaponFamily {
    return this.family;
  }

  /** #160: use the other of the two worn weapons, out of its place within `seconds`. False when it is in use, or isn't worn. */
  take(family: WeaponFamily, seconds: number): boolean {
    if (family === this.family || (family !== this.first && family !== this.second)) return false;
    this.family = family;
    this.basicIndex = -1;
    this.classId = FAMILY[family].kit;
    this.rig?.take(family, family === this.first ? this.second : this.first, this.first);
    this.endFree();
    this.mountFocus();
    this.drawing.swap(seconds);
    return true;
  }

  /** #176: the windup a weapon is drawn into, held until its skill is performed. */
  private leading: SwingSpec | null = null;

  /** The body goes into the windup of `skill` while its weapon is still on the way. */
  lead(skill: string): void {
    const id = skill as ActionId;
    const swing = ((this.family === 'twinblades' && TWIN_ANIMS[id]) || ACTION_ANIMS[id as keyof typeof ACTION_ANIMS])?.swing ?? null;
    if (swing) this.swingKey++;
    this.leading = swing;
  }

  endLead(): void {
    this.leading = null;
  }

  /** #176: a spell of `lender` cast with the free hand, and the seconds its gathering takes. */
  private free: { cast: FreeHandCast; lender: WeaponFamily; lead: number; time: number; begun: boolean } | null = null;

  /** The weapon whose skill is being cast: the one in the hand, or the one lending to the free hand (#176). */
  get casting(): WeaponFamily {
    return this.free?.lender ?? this.family;
  }

  /**
   * #176: the free hand starts on `cast` while the weapon stays where it is. The
   * `perform` of one of its actions runs on from there, any other ends it. Until
   * then it stays gathered; `ready`: it is so from the start.
   */
  gather(cast: FreeHandCast, lender: WeaponFamily, lead: number, ready = false): void {
    this.free = { cast, lender, lead, time: ready ? lead : 0, begun: false };
    this.aimPitch = 0;
    this.swingKey++;
    this.basicIndex = -1;
    this.drawing.act(lead);
    // The arms are the gesture's, not the charge clip's.
    this.rig?.graph.setCharge(null, 0);
    this.mountFocus();
  }

  /** #176: the free hand gathers (or holds a charge), its spell not yet begun. */
  get gathering(): boolean {
    return this.free !== null && !this.free.begun;
  }

  /** Seconds the free hand still has to gather. */
  get gatherLeft(): number {
    return this.free ? this.free.lead - this.free.time : 0;
  }

  /** The free hand has nothing more to cast. */
  endFree(): void {
    this.leading = null;
    if (!this.free) return;
    this.free = null;
    this.mountFocus();
  }

  /** #160: the running action waits this long before it starts. */
  wait(seconds: number): void {
    this.waiting = Math.max(this.waiting, seconds);
  }

  private waiting = 0;

  setFacing(yaw: number, immediate = false): void {
    this.targetFacing = yaw;
    if (immediate) {
      this.currentFacing = yaw;
      this.root.rotation.y = yaw;
      this.turnRate = 0;
      this.facingSpeed = 0;
    }
  }

  /** #95: `rest`, `drawing`, `ready` or `sheathing`. */
  get stance(): StanceState {
    return this.drawing.state;
  }

  /**
   * #95: hold the weapon out or away (`null`: the rules again); `snap` skips the
   * draw. An attack or cast always brings it out.
   */
  setStance(stance: StanceForce, snap = false): void {
    this.drawing.force(stance, snap);
  }

  /** #247: both hands are for the reins. */
  putAway(): void {
    this.drawing.putAway();
  }

  /** #95: draw or put away by hand. */
  toggleStance(): void {
    this.drawing.toggle();
  }

  /** #95: the stance in numbers (debug API). */
  stanceState(): { state: StanceState; forced: StanceForce; drawn: number; weapon: number; reach: number } {
    const { state, forced, drawn, weapon, reach } = this.drawing;
    return { state, forced, drawn, weapon, reach };
  }

  /** Legacy cast: plays the matching ability pose without gameplay handlers. */
  cast(kind: CastKind): void {
    this.perform(CAST_ACTION[kind]);
  }

  /**
   * Run an ability action (#12). `handlers.release` (and any other markers in
   * the action's `events`) fire from Mage.update when the pose crosses them.
   * Starting an action while another is pending fires its markers first. `at` is
   * what it is aimed at (world): weapons and hands point up or down to it (#89).
   */
  perform(id: ActionId, handlers: ActionHandlers = {}, at?: THREE.Vector3): ActionAnim {
    let spec: ActionAnim;
    const lead = this.leading;
    this.leading = null;
    // #176: what comes after the free hand's spell is the held weapon's again.
    const own = this.free && !this.free.begun ? this.free.cast.actions.get(id) : undefined;
    if (!own) this.endFree();
    const free = this.free;
    if (free && own) {
      spec = own;
      free.begun = true;
    } else if (id === 'basic') {
      // #86: the weapon's swings in rotation, never the same twice running.
      const set = BASIC_ANIMS[this.family];
      // #89: after a rest the hero is back in the ready stance, and so is the rotation.
      if (this.sinceBasic > BASIC_REST) this.basicIndex = -1;
      this.sinceBasic = 0;
      this.basicIndex = (this.basicIndex + 1) % set.length;
      spec = set[this.basicIndex];
    } else {
      spec = (this.family === 'twinblades' && TWIN_ANIMS[id]) || ACTION_ANIMS[id];
    }
    this.aimPitch = 0;
    if (at) {
      const { x, y, z } = this.root.position;
      this.aimPitch = clamp(Math.atan2(at.y - y - CHEST_HEIGHT, Math.max(1, Math.hypot(at.x - x, at.z - z))), -MAX_AIM, MAX_AIM);
    }
    // #95: drawn on the way to the release, never before it may start.
    if (needsWeapon(id)) this.drawing.act(spec.windup);
    this.timeline.start(id, spec, handlers);
    this.actionKey++;
    // The gathering and the spell are one movement, and so are the draw and the blow.
    if (!free && (!lead || lead !== spec.swing)) this.swingKey++;
    this.stageClip = '';
    this.castKind = id === 'mend' ? 'heal' : 'bolt';
    this.castTime = 0;
    this.glowFor = Math.max(GLOW_MIN, actionLength(spec));
    this.spellGlow = Math.max(this.spellGlow, 0.35);
    return spec;
  }

  /** #109: where an arrow leaves from: its own point on the string, or the bow. */
  arrowPoint(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.rig?.nockedPoint(out) ? out : this.staffOrb.getWorldPosition(out);
  }

  /** Graph one-shots (hurt, knockdown, death, victory, fidget, interact, idle) or a legacy cast id. */
  play(actionId: MageActionId, opts?: PlayOptions): void {
    if (actionId.startsWith('cast_')) {
      this.cast(actionId.slice(5) as CastKind);
      return;
    }
    if (actionId === 'idle') this.timeline.abort();
    this.rig?.graph.play(actionId as GraphActionId, opts);
  }

  /** A hit reaction; `from` (world) makes the flinch directional. */
  /** #223: a blow landed on them: the body flashes, `strength` 0…1. */
  struck(color: number, strength: number): void {
    this.rig?.look?.flash(color, strength);
  }

  /** #227: the colour of what they suffer; amount 0: nothing. */
  wearState(color: number, amount: number): void {
    this.rig?.look?.wear(color, amount);
  }

  hurt(from?: THREE.Vector3): void {
    this.hurtT = 0.45;
    const rig = this.rig;
    if (!rig) return;
    if (from) {
      // Push direction: from the source toward the hero, in hero-local space.
      const dx = this.root.position.x - from.x;
      const dz = this.root.position.z - from.z;
      const sin = Math.sin(this.currentFacing);
      const cos = Math.cos(this.currentFacing);
      rig.graph.flinchFrom(dx * cos - dz * sin, dx * sin + dz * cos);
    }
    rig.graph.play('hurt');
  }

  /** Heavy hit: fall and get up. Root-locked while down. */
  knockdown(from?: THREE.Vector3): void {
    this.timeline.abort();
    this.hurt(from);
    this.rig?.graph.play('knockdown');
  }

  /** Hold a charge loop (Zoltraak, Rasengan, Thunder) with intensity 0..1; null releases it. */
  setCharge(spell: ChargeSpell | null, ratio = 0): void {
    if (spell && spell !== this.chargeSpell) this.drawing.act(STANCE_CHARGE_DRAW);
    this.chargeSpell = spell;
    this.chargeRatio = ratio;
    this.rig?.graph.setCharge(spell && !this.free ? CHARGE_LOOPS[spell] : null, ratio);
  }

  /** Dash/jump cancel: true when no action blocks it (the recovery is cancelled). */
  tryCancelAction(): boolean {
    return this.timeline.tryCancel();
  }

  /** Drop pending actions without firing them (death, respawn, run reset). */
  abortActions(): void {
    this.timeline.abort();
    if (this.free?.begun) this.endFree();
    this.drawing.reset();
    this.rig?.resetSprings();
    this.setCharge(null);
    this.rig?.graph.setAction(null);
  }

  /** Seconds left of a stun: the hero reels and can do nothing. */
  stunned = 0;

  stun(seconds: number): void {
    this.abortActions();
    this.stunned = Math.max(this.stunned, seconds);
  }

  /** Big arts, knockdowns and a stun hold the player still. */
  get rootLocked(): boolean {
    return this.stunned > 0 || this.timeline.rootLocked || this.rig?.graph.state === 'knockdown';
  }

  /** Current action (debug/metrics). */
  get action(): { id: string | null; phase: string; time: number; cancelable: boolean; windup: number } {
    return { id: this.timeline.id, phase: this.timeline.phase, time: this.timeline.time, cancelable: this.timeline.cancelable, windup: this.timeline.spec?.windup ?? 0 };
  }

  /** #68: the head joint in the world, for the close-up camera; false without a skinned hero. */
  headPosition(out: THREE.Vector3): boolean {
    const head = this.rig?.bones.get('Head');
    if (!head) return false;
    head.getWorldPosition(out);
    return true;
  }

  setTransparent(alpha: number): void {
    this.alphaApplied = applyFade(this.fadeEntries, alpha, this.alphaApplied);
  }

  update(dt: number, elapsed: number, motion: MageMotion): void {
    dt = clamp(dt, 0, 1 / 20);

    // Legacy motion.casting (castTimer) only lights the staff; the pose comes
    // from perform(). Hurt still triggers on its rising edge.
    if (motion.casting !== null && motion.casting !== this.motionCastLast && this.timeline.id === null) {
      this.castKind = motion.casting;
      this.castTime = 0;
      this.glowFor = CAST_DURATION[motion.casting];
    }
    this.motionCastLast = motion.casting;
    if (motion.hurt && !this.motionHurtLast) this.hurt();
    this.motionHurtLast = motion.hurt;
    if (motion.dead) {
      this.endFree();
      this.abortActions();
    }

    // Facing: shortest-angle damped turn.
    const before = this.currentFacing;
    const delta = wrapAngle(this.targetFacing - this.currentFacing);
    if (Math.abs(delta) > 0.0001) {
      // Critically damped: the body eases into the turn instead of snapping (#76).
      const ease = Math.exp(-TURN_RATE * dt);
      const drive = this.facingSpeed - TURN_RATE * delta;
      this.currentFacing = this.targetFacing + (-delta + drive * dt) * ease;
      this.facingSpeed = (this.facingSpeed - TURN_RATE * drive * dt) * ease;
      this.root.rotation.y = this.currentFacing;
    } else this.facingSpeed = 0;
    if (dt > 0.00001) {
      const raw = wrapAngle(this.currentFacing - before) / dt;
      this.turnRate = damp(this.turnRate, clamp(raw, -7, 7), 7, dt);
    }

    // Root-motion velocity (teleports and respawns read as zero).
    this.root.getWorldPosition(_position);
    // A teleport/blink/respawn would fling hair and cloth: snap them to the pose.
    const jumped = this.hasLastPosition && _position.distanceToSquared(this.lastPosition) > 2.2 * 2.2;
    if (jumped) this.rig?.resetSprings();
    if (motion.velocity) {
      this.velocity.copy(motion.velocity);
    } else if (this.hasLastPosition && dt > 0.00001) {
      _velocity.subVectors(_position, this.lastPosition).divideScalar(dt);
      if (_velocity.lengthSq() > 40 * 40) _velocity.set(0, 0, 0);
      this.velocity.lerp(_velocity, 1 - Math.exp(-18 * dt));
    }
    this.lastPosition.copy(_position);
    this.hasLastPosition = true;

    // The controller already accelerates speed and eases flight in (#11 A), so
    // the rig takes both as-is: one smoothing stage, no lag behind the body.
    const previousSpeed = this.speedSmoothed;
    this.speedSmoothed = Math.max(0, motion.speed);
    this.accel = damp(this.accel, dt > 0 ? (this.speedSmoothed - previousSpeed) / dt : 0, 6, dt);
    this.flightW = clamp(motion.flight ?? 0, 0, 1);

    // Cast glow clocks.
    // Ability timeline: fires release markers, then poses the action.
    // #120: a spell goes as fast as the hands that cast it.
    const held = Math.min(this.waiting, dt);
    this.waiting = this.timeline.id ? this.waiting - held : 0;
    this.timeline.update((dt - held) * (this.timeline.id ? castSpeed(this.casting, this.timeline.id) * (this.timeline.id === 'basic' ? FEEL.swingPace : 1) : 1));
    if (this.timeline.id !== 'basic') this.sinceBasic += dt;
    const pose = this.timeline.pose();
    const spec = this.timeline.spec;
    if (pose && spec) {
      if (pose.clip !== this.stageClip) {
        this.stageClip = pose.clip;
        this.actionKey++;
      }
      this.rig?.graph.setAction({ clip: pose.clip, time: pose.time, turn: pose.turn, hop: pose.hop, layer: spec.layer, key: this.actionKey, spec });
    } else {
      this.stageClip = '';
      this.rig?.graph.setAction(null);
    }
    const free = this.free;
    // #176: the gathering, held at its end while a charge goes on; an action that has to wait for it waits.
    const gathers = free !== null && (!free.begun || (free.time < free.lead && this.timeline.time <= 0));
    const leading = !gathers && !pose ? this.leading : null;
    const path = gathers ? free.cast.gather : pose ? spec?.swing : (leading ?? undefined);
    if (path) {
      if (gathers) free.time = Math.min(free.lead, free.time + dt);
      // A new state per movement only: the clock moves on in place.
      if (!this.swing || this.swing.key !== this.swingKey) this.swing = { path: pathOf(path), time: 0, key: this.swingKey, blend: leading ? SECOND_DRAW : (spec?.blend ?? 0.12), aim: this.aimPitch };
      if (free) {
        this.swing.path = pathOf(path);
        this.swing.aim = this.aimPitch;
      }
      this.swing.time = gathers ? free.time : leading ? 0 : this.timeline.time + (free?.lead ?? 0);
    } else this.swing = null;
    this.rigInput.swing = this.swing;
    this.rigInput.stance = this.drawing;
    const nock = this.family === 'bow' ? spec?.swing?.nock : undefined;
    const drawing = nock !== undefined && spec !== null;
    this.bow.nocked = drawing && this.timeline.time > nock && this.timeline.time < spec.windup;
    this.bow.aimed = drawing && this.timeline.time < spec.windup + BOW_STAYS;
    this.rigInput.bow = this.bow;
    if (this.chargeSpell && !this.free) this.rig?.graph.setCharge(CHARGE_LOOPS[this.chargeSpell], this.chargeRatio);
    if (this.castKind) {
      this.castTime += dt;
      if (this.castTime >= this.glowFor) this.castKind = null;
    }
    const casting = this.castKind !== null;
    this.spellGlow = damp(this.spellGlow, casting ? 1 : 0, casting ? 13 : 4, dt);
    const charging = this.chargeSpell !== null;
    this.spellGlow = Math.max(this.spellGlow, charging ? 0.4 + 0.6 * this.chargeRatio : 0);
    this.palmIntensity = damp(this.palmIntensity, (casting || charging || (free !== null && !free.begun)) && (this.classId === 'mage' || free !== null) ? 1 : 0, casting ? 14 : 5, dt);

    if (motion.engaged !== undefined) {
      const busy = (this.timeline.id !== null && needsWeapon(this.timeline.id)) || this.chargeSpell !== null;
      this.drawing.pace = this.family === 'katana' ? STANCE.katana : STANCE;
      if (this.hurtT > 0) this.drawing.struck();
      this.drawing.update(dt, motion.engaged, busy);
    }

    const input = this.rigInput;
    const sin = Math.sin(this.currentFacing);
    const cos = Math.cos(this.currentFacing);
    input.speed = this.flightW > 0.5 ? Math.hypot(this.velocity.x, this.velocity.z) : this.speedSmoothed;
    input.grounded = motion.grounded ?? !((motion.air ?? 0) > 0.5);
    input.verticalSpeed = motion.verticalSpeed ?? motion.airVelocity ?? this.velocity.y;
    input.flight = this.flightW;
    input.glide = motion.glide ?? false;
    input.dashing = motion.dashing ?? (motion.lunge ?? 0) > 0.5;
    input.dead = motion.dead ?? false;
    input.victory = motion.victory ?? false;
    input.turnRate = this.turnRate;
    input.accel = motion.accel ?? this.accel;
    input.wanted = motion.wanted;
    input.localVelocityX = this.velocity.x * cos - this.velocity.z * sin;
    input.localVelocityZ = this.velocity.x * sin + this.velocity.z * cos;
    if (motion.strafe === false && input.grounded) {
      input.localVelocityZ = Math.hypot(this.velocity.x, this.velocity.z);
      input.localVelocityX = 0;
    }
    input.elapsed = elapsed;
    input.swim = motion.swim;
    input.dive = motion.dive ?? 0;
    input.wet = motion.wet;
    input.stroke = this.stroke;
    input.saddle = this.saddle;
    input.rest = this.rest;
    this.stunned = input.dead ? 0 : Math.max(0, this.stunned - dt);
    input.stunned = this.stunned;
    input.charge = this.chargeSpell ? this.chargeRatio : 0;
    input.glow = this.spellGlow;
    this.hurtT = Math.max(0, this.hurtT - dt);
    // A face put on by hand gives way to a fight.
    if (this.moved.chosen && (this.timeline.id !== null || this.chargeSpell !== null || this.hurtT > 0)) this.moved.for = 0;
    input.mood = input.dead ? 'dead' : input.victory ? 'victory' : this.hurtT > 0 || this.stunned > 0 ? 'hurt' : this.moved.for > 0 ? this.moved.mood : this.gesturing && this.gestureMood ? this.gestureMood : this.stroke.on ? 'tender' : this.rest.weight > 0.6 && this.rest.kind === 'lie' ? 'asleep' : this.actionMood();
    this.moved.for = Math.max(0, this.moved.for - dt);
    // Air on hair and cloth: a slow golden-hour breeze minus the body's own
    // velocity, so the cape streams when running and lifts when falling.
    const gust = 0.55 + 0.45 * Math.sin(elapsed * 0.63) * Math.sin(elapsed * 1.7 + 1.3);
    input.airflow.set(0.9 * gust - this.velocity.x, -this.velocity.y * 0.8, 0.45 * gust - this.velocity.z).multiplyScalar(AIR_DRAG);
    // On a glide the wind comes from below too, and never quite evenly.
    if (motion.glide) input.airflow.multiplyScalar(2.1).y += 6 + 2.5 * Math.sin(elapsed * 5.3) + 1.5 * Math.sin(elapsed * 8.9 + 0.7);
    // Under water hair and cloth drift: slow, and lifted.
    if (motion.swim !== undefined) input.airflow.multiplyScalar(0.55).y += 7;

    const rig = this.rig;
    if (rig) rig.update(dt, input);
    else this.fallback?.update(dt, this.speedSmoothed);
    this.fx.update(dt, elapsed, this.spellGlow, this.palmIntensity, this.alphaApplied, this.drawing.drawn);
    this.updateTrail(dt, elapsed);
  }

  /** Smoothed 0..1 levitation blend (read-only, useful for debugging). */
  get flightWeight(): number {
    return this.flightW;
  }

  /** Triangles of the visible hero (one body, one class kit). */
  triangleCount(): number {
    let count = 0;
    this.root.traverseVisible((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const index = mesh.geometry.getIndex();
      const position = mesh.geometry.getAttribute('position');
      count += index ? index.count / 3 : position ? position.count / 3 : 0;
    });
    return Math.floor(count);
  }

  /** Graph state for the debug API and clip review. */
  animState(): Record<string, unknown> {
    const rig = this.rig;
    return rig
      ? { skinned: true, vrm: rig.faceState !== undefined, face: rig.faceState ?? null, hero: this.hero, classId: this.classId, ...rig.graph.debug(), feet: rig.feet(), action: this.action, rootLocked: this.rootLocked, springMs: rig.springMs }
      : { skinned: false, action: this.action };
  }

  dispose(): void {
    this.look = null;
    for (const rig of new Set([...(this.created ? [this.created.rig] : []), ...Object.values(this.rigs), ...this.wardrobe.values()])) rig?.dispose();
    this.fallback?.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.offTrail.dispose();
    disposeHeroMaterials(this.mats);
    this.root.removeFromParent();
  }

  /** Sweep the weapon trails from late windup through the active window (#13). */
  private updateTrail(dt: number, elapsed: number): void {
    const spec = this.timeline.spec;
    const t = this.timeline.time;
    const swing = spec?.swing;
    const from = spec ? (swing ? spec.windup - TRAIL_LEAD : spec.windup * 0.55) : 0;
    const live = Boolean(spec?.smear) && spec !== null && t > from && t < spec.windup + spec.active;
    const way = swing?.trail ?? 'r';
    const right = live && way !== 'l' ? (this.rig?.tip ?? null) : null;
    const left = live && (way === 'l' || way === 'both') ? (this.rig?.offTip ?? null) : null;
    this.sweep(this.trail, right, way === 'thrust');
    this.sweep(this.offTrail, left, false);
    this.trailing = live;
    this.trail.update(dt, right !== null, elapsed);
    this.offTrail.update(dt, left !== null, elapsed);
  }

  private sweep(trail: WeaponTrail, tip: THREE.Object3D | null, thrust: boolean): void {
    if (!tip?.parent) return;
    if (!this.trailing) trail.begin(this.trailColor());
    tip.getWorldPosition(_smearTip);
    if (thrust) {
      // A point drives along its own shaft: draw its line, not a sweep.
      _smearBase.copy(_smearTip);
      _smearBase.y -= THRUST_WIDTH;
      _smearTip.y += THRUST_WIDTH;
    } else {
      // Only the outer blade sweeps: the band starts 40% of the way out.
      tip.parent.getWorldPosition(_smearBase);
      _smearBase.lerp(_smearTip, 0.4);
    }
    trail.push(_smearBase, _smearTip);
  }

  private readonly moved: { mood: Mood; for: number; chosen: boolean } = { mood: 'laugh', for: 0, chosen: false };
  private gestureMood: Mood | null = null;

  /** Something happened that shows on the face for a moment (#149). */
  emote(mood: Mood, seconds: number, chosen = false): void {
    this.moved.mood = mood;
    this.moved.for = seconds;
    this.moved.chosen = chosen;
  }

  /** A gesture of the emote wheel (#207); false when the body is busy. */
  gesture(gesture: Gesture): boolean {
    if (this.timeline.id !== null || this.chargeSpell !== null || !this.rig?.graph.emote(gesture)) return false;
    this.drawing.putAway();
    this.gestureMood = gesture.mood ?? null;
    return true;
  }

  get faceMood(): string {
    return this.rigInput.mood ?? 'calm';
  }

  /** Whether a gesture is going on. */
  get gesturing(): boolean {
    return this.rig?.graph.state === 'emote';
  }

  /** Bearing down through the windup, a shout as it lands. */
  private actionMood(): NonNullable<RigInput['mood']> {
    const phase = this.timeline.phase;
    if (phase === 'active') return 'strike';
    return phase === 'windup' || this.chargeSpell !== null ? 'focus' : 'calm';
  }

  /** School colour: water forms sea-blue, Cleave void-rose, Sunblade gold, Dawnsworn aether. */
  private trailColor(): number {
    const id = this.timeline.id ?? '';
    if (id.startsWith('tidal')) return 0x8fe3ff;
    if (id === 'cleave') return 0xff8fb6;
    // #83: plain steel in the light.
    if (id in BLADE_SWINGS) return 0xdfe8ee;
    return this.classId === 'warrior' ? 0xfff0c8 : 0xa6fff0;
  }

  /** #285: a sword that bears their name; whoever set it disposes it. */
  private named: NamedSteel | null = null;
  setNamedBlade(steel: NamedSteel | null): void {
    if (this.named === steel) return;
    this.named = steel;
    for (const rig of new Set([...Object.values(this.rigs), ...this.wardrobe.values()])) rig?.nameBlade?.(steel);
    this.applyLook();
  }

  private applyLook(): void {
    this.root.name = this.hero === 'elian' ? 'Elian' : 'Seraphine';
    for (const hero of HERO_IDS) {
      const rig = this.rigs[hero];
      if (!rig) continue;
      rig.root.visible = hero === this.hero;
      if (hero === this.hero) {
        // New clothes in the middle of a borrowed skill: they are the first weapon's.
        rig.setClass(FAMILY[this.first].kit, this.first, this.shield, this.second);
        if (this.family !== this.first) rig.take(this.family, this.first, this.first);
        rig.nameBlade?.(this.named);
        rig.wearSuit?.(this.suit.model, this.suit.helmet);
      }
    }
    this.fallback?.setLook(this.hero, this.classId, this.family, this.shield);
    this.mountFocus();
    this.fadeEntries = collectFadeEntries(this.root);
    const alpha = this.alphaApplied;
    this.alphaApplied = 1;
    this.setTransparent(alpha);
  }

  private mountFocus(): void {
    const rig = this.rig;
    const lender = this.free?.lender;
    const hand = this.free?.cast.hand ?? 'l';
    const focus = rig ? (lender ? rig.focusOf(lender, hand) : rig.focus) : this.fallback?.focus;
    // Beside a bow it is the right palm that glows.
    const palm = rig ? (lender && hand === 'r' ? rig.focusOf(lender, 'r') : rig.palm) : this.fallback?.palm;
    if (focus) this.fx.mount(focus, lender ?? this.family, rig?.dressed ?? false);
    if (palm) {
      palm.add(this.handAnchor);
      palm.add(this.fx.palmGlow);
    }
  }
}
