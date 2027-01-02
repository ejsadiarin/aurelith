/**
 * One anime Hollow (#124): the same enemy-visual contract as the older bodies
 * (`SkinnedHollow`), on the heroes' own clips. The AI state picks the clip; a
 * windup is slowed so its blow lands when the AI strikes; the gait follows the
 * ground covered. Wraiths and the winged hover, sway and flap on top.
 */
import * as THREE from 'three';
import { DizzyPose } from '../anim/Dizzy';
import { DEATH } from './DeathFx';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { MToonMaterial } from '@pixiv/three-vrm';
import { damp, hash01 } from '../characters/ProceduralKit';
import type { EnemyMotion } from '../EnemyModels';
import { DrawnFace, shareFace } from '../vrm/drawnFace';
import type { SuitModel } from '../armour/wear';
import { dyeBody, type Dye, type Rank } from './dye';
import { KnightSuit } from './knightSuit';
import { ownMaterial, type AnimeTemplate, type AnimeVariant, type HollowUniforms } from './AnimeKit';

/** Beyond this the outline is thinner than a pixel. */
const OUTLINE_FAR = 34;

const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();

const _bone = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

export class AnimeHollow {
  readonly root = new THREE.Group();
  readonly height: number;
  readonly variant: AnimeVariant;

  /** The winged one drops out of the sky; the rest fall where they stand. */
  readonly falls: boolean;

  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly uniforms: HollowUniforms = { dissolve: { value: 0 }, flash: { value: 0 } };
  private readonly surface: MToonMaterial;
  private readonly outline: MToonMaterial;
  private readonly weapon: THREE.Object3D | null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly feet: THREE.Object3D[];
  private readonly wings: Array<{ bone: THREE.Object3D; side: number; outer: boolean }> = [];
  private readonly rate: number;
  private readonly size: number;
  private readonly hovers: boolean;
  private readonly offset: number;

  /** #283: other clips to stand and walk in than the body's own (a knight on watch, on the march). */
  stands: string | null = null;
  walks: string | null = null;

  private base: THREE.AnimationAction | null = null;
  private baseName = '';
  private oneShot: THREE.AnimationAction | null = null;
  private lastState = '';
  private pending = 0;
  private frame: number;
  private dying = false;
  private deathTime = 0;
  private disposed = false;
  private lean = 0;
  private flap = 0;
  private spread = 0;

  constructor(
    scene: THREE.Object3D,
    private readonly template: AnimeTemplate,
    seed: number,
    /** #266: people of a crowd: the tone of their cloth and hair. */
    readonly tone?: Dye,
  ) {
    this.variant = template.variant;
    this.falls = this.variant !== 'flyer';
    this.model = cloneSkinned(template.scene);
    const big = this.variant === 'warden';
    this.size = big ? 1 : 0.95 + hash01(seed * 3.17) * 0.1;
    this.model.scale.setScalar(template.scale * this.size);
    this.height = template.spec.height * this.size;
    this.rate = template.spec.pace * (0.92 + hash01(seed * 7.91 + 2) * 0.16);
    this.offset = hash01(seed * 5.3) * 20;
    this.hovers = this.variant === 'wisp' || this.variant === 'flyer';
    this.root.name = `enemy-${this.variant}`;
    this.root.add(this.model);

    this.surface = ownMaterial(template.surface, this.uniforms);
    this.outline = ownMaterial(template.outline, this.uniforms);
    if (!big && !tone) this.surface.color.offsetHSL(0, 0, (hash01(seed * 2.9) - 0.5) * 0.12);
    if (tone) dyeBody(this.surface, { value: tone });
    const body = this.model.getObjectByName('hollow-body') as THREE.SkinnedMesh;
    body.material = [this.surface, this.outline];
    const drawn = DrawnFace.of(body);
    if (drawn) {
      shareFace(this.surface, drawn.uniforms);
      shareFace(this.outline, drawn.uniforms);
      body.onBeforeRender = (_renderer, _scene, camera) => drawn.watch(camera);
    }
    this.weapon = this.model.getObjectByName('hollow-weapon') ?? null;
    this.feet = ['ball_l', 'ball_r'].map((n) => this.model.getObjectByName(n)).filter((b): b is THREE.Object3D => Boolean(b));
    for (const side of ['l', 'r'] as const) for (const part of ['a', 'b'] as const) {
      const bone = this.model.getObjectByName(`wing_${part}_${side}`);
      if (bone) this.wings.push({ bone, side: side === 'l' ? 1 : -1, outer: part === 'b' });
    }

    this.dizzy = new DizzyPose((name) => this.model.getObjectByName(name));
    this.mixer = new THREE.AnimationMixer(this.model);
    this.setBase(template.spec.moves.idle, 0);
    // Golden-ratio steps, so Hollows spawned together start well apart (#61).
    if (this.base) this.base.time = ((seed * 0.6180339887) % 1) * this.base.getClip().duration;
    this.mixer.update(0);
    this.frame = Math.floor(hash01(seed * 9.1) * 4);
    scene.add(this.root);
  }

  private suit: KnightSuit | null = null;

  /** #283: a knight of rank up close in a real suit; null: as painted. */
  wearSuit(model: SuitModel | null, rank: Rank = 'grey'): void {
    if (this.suit?.suit === (model ?? undefined) && (!this.suit || this.suit.rank === rank)) return;
    this.suit?.dispose();
    const body = this.model.getObjectByName('hollow-body') as THREE.SkinnedMesh<THREE.BufferGeometry, MToonMaterial[]>;
    this.suit = model && new KnightSuit(model, rank, body, (name) => this.model.getObjectByName(name));
  }

  private action(name: string): THREE.AnimationAction | null {
    let action = this.actions.get(name);
    if (action) return action;
    const clip = this.template.clips.get(name);
    if (!clip) return null;
    action = this.mixer.clipAction(clip);
    this.actions.set(name, action);
    return action;
  }

  private setBase(name: string, fade: number): void {
    if (name === this.baseName) return;
    const next = this.action(name);
    if (!next) return;
    const phase = this.clipPhase;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).play();
    // Each keeps its own place in the stride from clip to clip.
    next.time = phase * next.getClip().duration;
    if (this.base && fade > 0) next.crossFadeFrom(this.base, fade, false);
    else if (this.base) this.base.stop();
    this.base = next;
    this.baseName = name;
  }

  private play(name: string, timeScale: number, fade = 0.12, from = 0): THREE.AnimationAction | null {
    const next = this.action(name);
    // A clip that is also the gait keeps looping there.
    if (!next || next === this.base) return null;
    next.reset();
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.timeScale = timeScale;
    next.time = from;
    next.setEffectiveWeight(1).play();
    const prev = this.oneShot ?? this.base;
    if (prev && prev !== next) next.crossFadeFrom(prev, fade, false);
    this.oneShot = next;
    return next;
  }

  /** #152: hold a clip at a moment of it; null hands the body back to its state. */
  present(clip: string | null, time = 0, fade = 0.5): void {
    if (clip === null) {
      if (this.presented) this.release(0.45);
      this.presented = null;
      return;
    }
    if (this.presented !== clip) {
      this.presented = clip;
      this.play(clip, 0, Math.max(fade, 0.02), time);
    }
    if (this.oneShot) this.oneShot.time = Math.min(time, this.oneShot.getClip().duration - 0.01);
  }

  private presented: string | null = null;

  /** Seconds; 0 without such a clip. */
  clipLength(name: string): number {
    return this.template.clips.get(name)?.duration ?? 0;
  }

  /** Stunned: its upper body goes round. */
  private readonly dizzy: DizzyPose;

  /** Leave a one-shot and return to the gait. */
  private release(fade = 0.2): void {
    const shot = this.oneShot;
    if (!shot) return;
    this.oneShot = null;
    if (this.base) {
      // Where it left off, not from the top: a pack that rose together must not breathe together.
      const { time } = this.base;
      this.base.reset().setEffectiveWeight(1).play();
      this.base.time = time;
      this.base.crossFadeFrom(shot, fade, false);
    } else shot.fadeOut(fade);
  }

  update(dt: number, elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    const { flash, dissolve } = this.uniforms;
    if (flash.value > 0) flash.value = Math.max(0, flash.value - dt * 6);
    if (this.dying) {
      this.dizzy.lift();
      this.deathTime += dt;
      const k = (this.deathTime / this.slow - DEATH.rest) / DEATH.burn;
      dissolve.value = k <= 0 ? 0 : Math.min(1.02, 0.02 + k);
      if (this.weapon && k > 0.42) this.weapon.visible = false;
      // The shadow doesn't thin with the body: it goes when half of it has.
      if (k > 0.5 && this.shaded) {
        this.shaded = false;
        this.model.traverse((o) => { o.castShadow = false; });
      }
      this.mixer.update(dt);
      return;
    }

    const state = motion.state ?? (motion.moving ? 'move' : 'idle');
    if (state !== this.lastState) this.enter(state, motion);
    this.lastState = state;
    const { moves } = this.template.spec;

    if (!this.oneShot || state === 'idle' || state === 'move') {
      const speed = Math.max(0, motion.speed);
      if (motion.moving && speed > 0.1 && !this.hovers) {
        const strolls = this.walks ?? moves.walk;
        const walk = this.pace(strolls);
        const run = this.pace(moves.run);
        const name = motion.backward ? 'Walk_B_Loop' : speed < Math.sqrt(walk * run) * 1.02 ? strolls : moves.run;
        this.setBase(name, 0.22);
        if (this.base) this.base.timeScale = speed / this.pace(name);
      } else {
        this.setBase(this.stands ?? moves.idle, 0.3);
        if (this.base) this.base.timeScale = this.rate;
      }
    }
    if (this.oneShot && !this.presented && (state === 'idle' || state === 'move') && !this.oneShot.isRunning()) this.release();

    const push = this.hovers ? 0.05 : 0.02;
    this.lean = damp(this.lean, motion.moving ? Math.min(this.hovers ? 0.45 : 0.1, motion.speed * push) : 0, 6, dt);
    const clock = elapsed + this.offset;
    this.model.rotation.x = this.lean;
    this.model.rotation.z = 0;
    if (this.variant === 'wisp') {
      this.model.position.y = 0.2 + Math.sin(clock * 1.9) * 0.07;
      this.model.rotation.z = Math.sin(clock * 1.3) * 0.05;
    }

    const distance = motion.distance ?? 0;
    this.outline.visible = distance < OUTLINE_FAR * Math.max(1, this.height / 2);
    // Far Hollows animate at 1/2 to 1/8 rate.
    const every = distance < 24 ? 1 : distance < 48 ? 2 : distance < 80 ? 4 : 8;
    this.pending += dt;
    this.frame++;
    if (this.frame % every !== 0) return;
    this.dizzy.lift();
    this.liftHead();
    this.mixer.update(this.pending);
    this.turnHead(this.pending);
    this.dizzy.lay(this.pending, (motion.dizzy ?? 0) > 0.05, clock);
    if (this.wings.length > 0) this.beat(this.pending, state);
    this.pending = 0;
  }

  /** Wings: slow strokes aloft, drawn up and back for a dive, folded in it. */
  private beat(dt: number, state: string): void {
    const diving = state === 'attack';
    this.flap += dt * (state === 'windup' ? 5 : diving ? 2 : 8.5);
    this.spread = damp(this.spread, state === 'windup' ? 0.6 : diving ? -0.7 : 0, 9, dt);
    const stroke = Math.sin(this.flap);
    for (const { bone, side, outer } of this.wings) {
      const lag = outer ? Math.sin(this.flap - 0.9) * 0.45 : stroke * 0.55;
      bone.rotation.set(0, side * (diving ? 0.5 : outer ? 0.1 : 0.15), -side * (lag + this.spread * (outer ? 0.4 : 0.8)));
    }
  }

  private pace(name: string): number {
    return (this.template.gait.get(name) ?? 1) * this.size;
  }

  private enter(state: string, motion: EnemyMotion): void {
    const { moves } = this.template.spec;
    const { hitAt } = this.template;
    if (state === 'windup') {
      const windup = Math.max(0.15, motion.windup ?? 0.6);
      if (moves.aim) this.play(moves.aim, 1, 0.18)?.setLoop(THREE.LoopRepeat, Infinity);
      else this.play(moves.attack, hitAt / windup, 0.12);
    } else if (state === 'attack') {
      if (moves.aim) this.play(moves.attack, 1.2, 0.06);
      else if (this.oneShot) this.oneShot.timeScale = 1.1;
      else this.play(moves.attack, 1.1, 0.06, hitAt);
    } else if (state === 'recover') {
      if (this.oneShot && !this.oneShot.isRunning()) this.release(0.25);
    } else if (state === 'airborne') {
      this.play('Jump_Loop', 1, 0.1)?.setLoop(THREE.LoopRepeat, Infinity);
    } else if (state === 'knockdown') {
      this.play('LayToIdle', 2.1, 0.1);
    } else if (state === 'spawn') {
      if (!this.hovers) this.play('LayToIdle', 2.2, 0);
    } else if (state === 'idle' || state === 'move') {
      if (this.oneShot && (this.lastState === 'windup' || this.lastState === 'airborne')) this.release(0.18);
    }
  }

  /** A blow rocks it: from the front on the head, from behind on the chest. */
  react(dir: THREE.Vector3): void {
    if (this.dying || this.lastState === 'airborne' || this.lastState === 'knockdown') return;
    _fwd.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const front = _dir.copy(dir).setY(0).normalize().dot(_fwd) < 0;
    this.play(front ? 'Hit_Head' : 'Hit_Chest', 1.4, 0.06);
  }

  flash(): void {
    this.uniforms.flash.value = 1;
  }

  playDeath(): void {
    if (this.dying) return;
    this.dying = true;
    this.deathTime = 0;
    this.outline.visible = true;
    this.play('Death01', this.height > 3 ? 0.85 : 1.55, 0.1);
  }

  /** #266: carry on where a drawing in the crowd left off: the same gait at the same point of it, without a fade. */
  takeUp(moving: boolean, speed: number, phase: number): void {
    const { moves } = this.template.spec;
    this.oneShot?.stop();
    this.oneShot = null;
    const walk = this.walks ?? moves.walk;
    this.setBase(moving ? walk : (this.stands ?? moves.idle), 0);
    if (!this.base) return;
    this.base.stopFading().setEffectiveWeight(1).play();
    this.base.time = phase * this.base.getClip().duration;
    this.base.timeScale = moving ? speed / this.pace(walk) : this.rate;
    this.pending = 0;
    this.liftHead();
    this.turned = 0;
    this.regard = null;
    this.mixer.update(0);
  }

  /** #283: those who march in step are set to their place in it, not left to run. */
  step(phase: number): void {
    if (this.base && this.baseName === (this.walks ?? this.template.spec.moves.walk)) this.base.time = (phase - Math.floor(phase)) * this.base.getClip().duration;
  }

  /** #283: the head turns to somebody (a point in the world), as far as a neck goes; null: back to its duty. */
  regard: THREE.Vector3 | null = null;
  private turned = 0;
  private readonly heads: Array<{ bone: THREE.Object3D; was: THREE.Quaternion; share: number }> = [];

  private turnHead(dt: number): void {
    if (this.heads.length === 0) {
      if (!this.regard) return;
      for (const [name, share] of [['neck_01', 0.4], ['Head', 0.6]] as const) {
        const bone = this.model.getObjectByName(name);
        if (bone) this.heads.push({ bone, was: bone.quaternion.clone(), share });
      }
    }
    let want = 0;
    if (this.regard) {
      this.root.worldToLocal(_dir.copy(this.regard));
      want = THREE.MathUtils.clamp(Math.atan2(_dir.x, _dir.z), -1.15, 1.15);
      if (_dir.z < -0.4) want = 0;
    }
    this.turned = damp(this.turned, want, 4, dt);
    for (const head of this.heads) {
      head.was.copy(head.bone.quaternion);
      // The raw bones stand upright: about their own Y is about the neck.
      head.bone.quaternion.premultiply(_turn.setFromAxisAngle(_up, this.turned * head.share));
    }
  }

  /** The mixer writes a joint only when it changes: it gets its own back first. */
  private liftHead(): void {
    for (const head of this.heads) head.bone.quaternion.copy(head.was);
  }

  get clipPhase(): number {
    return this.base ? this.base.time / Math.max(1e-3, this.base.getClip().duration) : 0;
  }

  /** Seconds from the killing blow until nothing is left. */
  get lasts(): number {
    return DEATH.end * this.slow;
  }

  /** A giant takes longer to come down and to burn. */
  get slow(): number {
    return this.height > 3 ? 1.9 : 1;
  }

  /** A place on the body as it lies, for the ash that comes off it. */
  ashPoint(out: THREE.Vector3): void {
    // What it held goes the same way, along its length.
    if (this.weapon?.visible && Math.random() < 0.4) {
      const shaft = this.weapon.children[0] ?? this.weapon;
      shaft.localToWorld(out.set(0, -0.3 + 1.35 * Math.random(), 0));
      return;
    }
    this.shell ??= this.shellBones();
    const bone = this.shell[Math.floor(Math.random() * this.shell.length)];
    bone.getWorldPosition(out);
    if (bone.parent) out.lerp(_bone.setFromMatrixPosition(bone.parent.matrixWorld), Math.random());
  }

  private shaded = true;
  private shell: THREE.Object3D[] | null = null;

  private shellBones(): THREE.Object3D[] {
    const bones: THREE.Object3D[] = [];
    this.model.traverse((o) => { if (/^(spine_|neck_|Head$|upperarm_|lowerarm_|hand_|thigh_|calf_|foot_|pelvis)/.test(o.name)) bones.push(o); });
    return bones.length > 0 ? bones : [this.root];
  }

  /** True once the dissolve has eaten the whole body. */
  get gone(): boolean {
    return this.dying && this.uniforms.dissolve.value >= 1;
  }

  /** World positions of the two toe-balls (harness foot-drift measurement). */
  footPositions(out: THREE.Vector3[]): void {
    for (let i = 0; i < this.feet.length && i < out.length; i++) this.feet[i].getWorldPosition(out[i]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.suit?.dispose();
    this.surface.dispose();
    this.outline.dispose();
    // Geometry, textures and weapons belong to the template.
    this.model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) mesh.skeleton.dispose();
    });
    this.root.removeFromParent();
    this.root.clear();
  }
}
