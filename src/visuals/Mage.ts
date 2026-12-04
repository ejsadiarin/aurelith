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
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { ClassId, HeroId } from '../game/types';
import type { AssetLoader } from '../assets/AssetLoader';
import { applyFade, clamp, collectFadeEntries, damp, wrapAngle, type FadeEntry } from './characters/ProceduralKit';
import type { CastKind, GraphActionId, PlayOptions } from './hero/AnimGraph';
import type { GroundSampler } from './hero/FootIk';
import { HeroRig, type OutfitTexture, type RigInput } from './hero/HeroRig';
import { createHeroMaterials, disposeHeroMaterials, type HeroMaterials } from './hero/heroMaterials';
import { FallbackHero } from './hero/procedural/FallbackHero';
import { StaffFx } from './hero/procedural/StaffFx';

export interface MageMotion {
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
  /** The run is lost: play the death state and hold it. */
  dead?: boolean;
  /** The run is won: play the victory state. */
  victory?: boolean;
}

export type { CastKind, GraphActionId, PlayOptions };

const HERO_IDS: readonly HeroId[] = ['seraphine', 'elian'];
const CLASS_IDS: readonly ClassId[] = ['mage', 'warrior', 'ranger'];

/** Seconds a cast keeps the staff glow and palm rune lit. */
const CAST_DURATION: Record<CastKind, number> = { bolt: 0.9, nova: 1.5, beam: 1.15, heal: 1.55 };

const OUTFIT_TEXTURES: Record<OutfitTexture, string> = {
  dawnsworn: 'hero-tex-dawnsworn',
  sunblade: 'hero-tex-sunblade',
  veilrunner: 'hero-tex-veilrunner',
};

const _velocity = new THREE.Vector3();
const _position = new THREE.Vector3();

export class Mage {
  readonly root = new THREE.Group();
  readonly handAnchor = new THREE.Object3D();
  readonly staffOrb: THREE.Mesh;

  private readonly spin = new THREE.Group();
  private readonly mats: HeroMaterials;
  private readonly fx: StaffFx;
  private readonly rigs: Partial<Record<HeroId, HeroRig>> = {};
  private fallback: FallbackHero | null;
  private fadeEntries: FadeEntry[] = [];
  private alphaApplied = 1;
  private ground: GroundSampler | null = null;
  private hero: HeroId = 'seraphine';
  private classId: ClassId = 'mage';

  private currentFacing = 0;
  private targetFacing = 0;
  private turnRate = 0;
  private flightW = 0;
  private speedSmoothed = 0;
  private accel = 0;
  private readonly lastPosition = new THREE.Vector3();
  private hasLastPosition = false;
  private readonly velocity = new THREE.Vector3();

  private castKind: CastKind | null = null;
  private castTime = 0;
  private motionCastLast: CastKind | null = null;
  private motionHurtLast = false;
  private spellGlow = 0;
  private palmIntensity = 0;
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
  }

  /**
   * Build the skinned heroes from the preloaded hero assets. Resolves `false`
   * (keeping the fallback) when the files are missing.
   */
  async attachAssets(assets: AssetLoader): Promise<boolean> {
    const [anims, ...textures] = await Promise.all([
      assets.load<GLTF>('hero-anims'),
      ...Object.values(OUTFIT_TEXTURES).map((id) => assets.load<THREE.Texture>(id)),
      ...HERO_IDS.map((hero) => assets.load<GLTF>(`hero-${hero}`)),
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
    for (const hero of HERO_IDS) {
      const instance = assets.instance(`hero-${hero}`);
      if (!instance) continue;
      const rig = new HeroRig(hero, { scene: instance.root, clips: anims.animations, clipRoot: anims.scene, textures: outfit }, this.mats);
      rig.root.visible = false;
      rig.setGround(this.ground);
      this.rigs[hero] = rig;
      this.spin.add(rig.root);
    }
    if (!this.rigs.seraphine && !this.rigs.elian) return false;
    this.fallback?.dispose();
    this.fallback = null;
    this.applyLook();
    return true;
  }

  /** Terrain height under a point, for foot IK (#11). */
  setGroundSampler(sampler: GroundSampler | null): void {
    this.ground = sampler;
    for (const rig of Object.values(this.rigs)) rig?.setGround(sampler);
  }

  /** The skinned rig in use, or null while the fallback stands in. */
  get rig(): HeroRig | null {
    return this.rigs[this.hero] ?? null;
  }

  setHero(hero: HeroId): void {
    if (!HERO_IDS.includes(hero)) return;
    this.hero = hero;
    this.applyLook();
  }

  /** Swap the visible class kit. Safe at any point in the model lifecycle. */
  setClass(classId: ClassId): void {
    if (!CLASS_IDS.includes(classId)) return;
    this.classId = classId;
    this.applyLook();
  }

  setFacing(yaw: number, immediate = false): void {
    this.targetFacing = yaw;
    if (immediate) {
      this.currentFacing = yaw;
      this.root.rotation.y = yaw;
      this.turnRate = 0;
    }
  }

  cast(kind: CastKind): void {
    this.startCast(kind);
  }

  /** Play a named graph action (#12 adds class attack sets). */
  play(actionId: GraphActionId, opts?: PlayOptions): void {
    if (actionId.startsWith('cast_')) {
      this.startCast(actionId.slice(5) as CastKind, opts);
      return;
    }
    this.rig?.graph.play(actionId, opts);
  }

  hurt(): void {
    this.rig?.graph.play('hurt');
  }

  setTransparent(alpha: number): void {
    this.alphaApplied = applyFade(this.fadeEntries, alpha, this.alphaApplied);
  }

  update(dt: number, elapsed: number, motion: MageMotion): void {
    dt = clamp(dt, 0, 1 / 20);

    // External cast/hurt triggers (idempotent per state change).
    if (motion.casting !== null) {
      if (motion.casting !== this.motionCastLast && !(this.castKind === motion.casting && this.castTime < CAST_DURATION[motion.casting])) {
        this.startCast(motion.casting);
      }
      this.motionCastLast = motion.casting;
    } else {
      this.motionCastLast = null;
    }
    if (motion.hurt && !this.motionHurtLast) this.hurt();
    this.motionHurtLast = motion.hurt;

    // Facing: shortest-angle damped turn.
    const before = this.currentFacing;
    const delta = wrapAngle(this.targetFacing - this.currentFacing);
    if (Math.abs(delta) > 0.0001) {
      this.currentFacing += delta * (1 - Math.exp(-9 * dt));
      this.root.rotation.y = this.currentFacing;
    }
    if (dt > 0.00001) {
      const raw = wrapAngle(this.currentFacing - before) / dt;
      this.turnRate = damp(this.turnRate, clamp(raw, -7, 7), 7, dt);
    }

    // Root-motion velocity (teleports and respawns read as zero).
    this.root.getWorldPosition(_position);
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
    if (this.castKind) {
      this.castTime += dt;
      if (this.castTime >= CAST_DURATION[this.castKind]) this.castKind = null;
    }
    const casting = this.castKind !== null;
    this.spellGlow = damp(this.spellGlow, casting ? 1 : 0, casting ? 13 : 4, dt);
    this.palmIntensity = damp(this.palmIntensity, casting && this.classId === 'mage' ? 1 : 0, casting ? 14 : 5, dt);

    const input = this.rigInput;
    const sin = Math.sin(this.currentFacing);
    const cos = Math.cos(this.currentFacing);
    input.speed = this.flightW > 0.5 ? Math.hypot(this.velocity.x, this.velocity.z) : this.speedSmoothed;
    input.grounded = motion.grounded ?? !((motion.air ?? 0) > 0.5);
    input.verticalSpeed = motion.verticalSpeed ?? motion.airVelocity ?? this.velocity.y;
    input.flight = this.flightW;
    input.dashing = motion.dashing ?? (motion.lunge ?? 0) > 0.5;
    input.dead = motion.dead ?? false;
    input.victory = motion.victory ?? false;
    input.turnRate = this.turnRate;
    input.accel = motion.accel ?? this.accel;
    input.localVelocityX = this.velocity.x * cos - this.velocity.z * sin;
    input.localVelocityZ = this.velocity.x * sin + this.velocity.z * cos;
    input.elapsed = elapsed;

    const rig = this.rig;
    if (rig) rig.update(dt, input);
    else this.fallback?.update(dt, this.speedSmoothed);
    this.fx.update(dt, elapsed, this.spellGlow, this.palmIntensity, this.alphaApplied);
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
    return rig ? { skinned: true, hero: this.hero, classId: this.classId, ...rig.graph.debug(), feet: rig.feet() } : { skinned: false };
  }

  dispose(): void {
    for (const rig of Object.values(this.rigs)) rig?.dispose();
    this.fallback?.dispose();
    this.fx.dispose();
    disposeHeroMaterials(this.mats);
    this.root.removeFromParent();
  }

  private startCast(kind: CastKind, opts?: PlayOptions): void {
    this.castKind = kind;
    this.castTime = 0;
    this.spellGlow = Math.max(this.spellGlow, 0.35);
    this.rig?.graph.play(`cast_${kind}`, opts);
  }

  private applyLook(): void {
    this.root.name = this.hero === 'elian' ? 'Elian' : 'Seraphine';
    for (const hero of HERO_IDS) {
      const rig = this.rigs[hero];
      if (!rig) continue;
      rig.root.visible = hero === this.hero;
      if (hero === this.hero) rig.setClass(this.classId);
    }
    this.fallback?.setLook(this.hero, this.classId);
    this.mountFocus();
    this.fadeEntries = collectFadeEntries(this.root);
    const alpha = this.alphaApplied;
    this.alphaApplied = 1;
    this.setTransparent(alpha);
  }

  private mountFocus(): void {
    const rig = this.rig;
    const focus = rig ? rig.focus[this.classId] : this.fallback?.focus;
    const palm = rig ? rig.palm : this.fallback?.palm;
    if (focus) this.fx.mount(focus, this.classId);
    if (palm) {
      palm.add(this.handAnchor);
      palm.add(this.fx.palmGlow);
    }
  }
}
