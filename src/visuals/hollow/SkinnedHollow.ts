/**
 * A skinned Hollow (#14): husk, vanguard (elite husk) or archer on the shared
 * KayKit skeleton rig. Implements the v2 enemy-visual contract:
 *
 * - `update(dt, elapsed, motion)` maps the AI state to clips: gait matched to
 *   ground speed, windup slowed so its strike lands when the AI strikes,
 *   airborne, knockdown, plus per-instance phase, rate, scale and tint.
 * - `react(dir)` plays a front or back flinch.
 * - `playDeath(dir)` falls the right way, then dissolves (noise-eroded
 *   edges glowing ember, top first).
 * - The mixer runs every frame near the camera, every 2nd or 4th frame farther out.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { damp, hash01 } from '../characters/ProceduralKit';
import type { EnemyMotion } from '../EnemyModels';
import { HOLLOW_EMBER, type HollowKitData, type HollowTemplate, type HollowVariant } from './HollowKit';

interface Moves {
  idle: string;
  walk: string;
  run: string;
  /** Windup → strike clip and the time (s) its blow lands. */
  attack: string;
  hitAt: number;
  aim?: string;
}

const MOVES: Record<HollowVariant, Moves> = {
  husk: { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', attack: '1H_Melee_Attack_Chop', hitAt: 0.42 },
  vanguard: { idle: '2H_Melee_Idle', walk: 'Walking_A', run: 'Running_A', attack: '2H_Melee_Attack_Chop', hitAt: 0.78 },
  archer: { idle: 'Idle', walk: 'Walking_A', run: 'Running_A', attack: '2H_Ranged_Shoot', hitAt: 0.12, aim: '2H_Ranged_Aiming' },
};

const DISSOLVE_START = 0.55;
const DISSOLVE_TIME = 0.95;

const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();

/** Shared dissolve shader patch: one program for every Hollow body. */
function patchDissolve(material: THREE.MeshToonMaterial, dissolve: { value: number }, height: number): void {
  const uniforms = {
    uDissolve: dissolve,
    uHeight: { value: height },
    uEdge: { value: new THREE.Color(HOLLOW_EMBER).multiplyScalar(3.2) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDissolvePos;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvDissolvePos = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDissolvePos;
uniform float uDissolve;
uniform float uHeight;
uniform vec3 uEdge;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float dissolveField() {
  float top = clamp(vDissolvePos.y / uHeight, 0.0, 1.0);
  return dNoise(vDissolvePos * 7.0) * 0.6 + dNoise(vDissolvePos * 19.0) * 0.15 + (1.0 - top) * 0.25;
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nfloat dField = dissolveField();\nif (uDissolve > 0.0 && dField < uDissolve) discard;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nif (uDissolve > 0.0) totalEmissiveRadiance += uEdge * (1.0 - smoothstep(uDissolve, uDissolve + 0.07, dField));',
      );
  };
  material.customProgramCacheKey = () => 'hollow-dissolve';
}

export class SkinnedHollow {
  readonly root = new THREE.Group();
  readonly height: number;
  readonly variant: HollowVariant;

  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly kit: HollowKitData;
  private readonly template: HollowTemplate;
  private readonly moves: Moves;
  private readonly body: THREE.MeshToonMaterial;
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly owned: THREE.Material[] = [];
  private readonly dissolve = { value: 0 };
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly feet: THREE.Object3D[];
  private readonly rate: number;
  private readonly baseEmissive = new THREE.Color(0x000000);

  private base: THREE.AnimationAction | null = null;
  private baseName = '';
  private oneShot: THREE.AnimationAction | null = null;
  private lastState = '';
  private flashLevel = 0;
  private pending = 0;
  private frame = 0;
  private dying = false;
  private deathTime = 0;
  private disposed = false;
  private lean = 0;

  constructor(scene: THREE.Scene, kit: HollowKitData, variant: HollowVariant, seed: number) {
    this.kit = kit;
    this.variant = variant;
    this.template = kit.templates[variant];
    this.moves = MOVES[variant];
    this.model = cloneSkinned(this.template.scene);
    // Per-instance variation: ±5 % size, rate and a touch of tint.
    const jitter = hash01(seed * 3.17);
    const size = 0.95 + jitter * 0.1;
    this.model.scale.setScalar(this.template.scale * size);
    this.height = this.template.height * size;
    this.rate = 0.9 + hash01(seed * 7.91 + 2) * 0.2;
    this.root.name = `enemy-${variant}`;
    this.root.add(this.model);

    this.body = this.template.body.clone();
    this.body.color.offsetHSL((hash01(seed * 1.3) - 0.5) * 0.04, 0, (hash01(seed * 2.9) - 0.5) * 0.08);
    patchDissolve(this.body, this.dissolve, this.template.rawHeight);
    this.glow = this.template.glow.clone();
    this.owned.push(this.body, this.glow);
    this.model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.material === this.template.body) mesh.material = this.body;
      else if (mesh.material === this.template.glow) mesh.material = this.glow;
      else {
        // Weapons: own copies so the death fade can't touch the template.
        const copy = (mesh.material as THREE.MeshToonMaterial).clone();
        this.owned.push(copy);
        mesh.material = copy;
      }
    });
    // Toe-balls: the planted contact point (#11).
    this.feet = ['toesl', 'toesr'].map((n) => this.model.getObjectByName(n)).filter((b): b is THREE.Object3D => Boolean(b));

    this.mixer = new THREE.AnimationMixer(this.model);
    this.setBase(this.moves.idle, 0);
    // Desync: golden-ratio steps, so Hollows spawned together start well apart (#61).
    if (this.base) this.base.time = ((seed * 0.6180339887) % 1) * this.base.getClip().duration;
    this.frame = Math.floor(hash01(seed * 9.1) * 4);
    scene.add(this.root);
  }

  private action(name: string): THREE.AnimationAction | null {
    let action = this.actions.get(name);
    if (action) return action;
    const clip = this.kit.clips.get(name);
    if (!clip) return null;
    action = this.mixer.clipAction(clip);
    this.actions.set(name, action);
    return action;
  }

  private setBase(name: string, fade: number): void {
    if (name === this.baseName) return;
    const next = this.action(name);
    if (!next) return;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).play();
    if (this.base && fade > 0) next.crossFadeFrom(this.base, fade, false);
    else if (this.base) this.base.stop();
    this.base = next;
    this.baseName = name;
  }

  private play(name: string, timeScale: number, fade = 0.12, from = 0): THREE.AnimationAction | null {
    const next = this.action(name);
    if (!next) return null;
    next.reset();
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.timeScale = timeScale;
    next.time = from;
    next.setEffectiveWeight(1).play();
    const prev = this.oneShot ?? this.base;
    if (prev && prev !== next) next.crossFadeFrom(prev, fade, false);
    if (this.oneShot && this.oneShot !== next) this.oneShot.fadeOut(fade);
    this.oneShot = next;
    return next;
  }

  /** Leave a one-shot and return to the gait. */
  private release(fade = 0.2): void {
    if (!this.oneShot) return;
    const shot = this.oneShot;
    this.oneShot = null;
    if (this.base) {
      this.base.reset().setEffectiveWeight(1).play();
      this.base.crossFadeFrom(shot, fade, false);
    } else shot.fadeOut(fade);
  }

  update(dt: number, _elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    if (this.flashLevel > 0) {
      this.flashLevel = Math.max(0, this.flashLevel - dt * 6);
      this.body.emissive.copy(this.baseEmissive).lerp(_flash, this.flashLevel);
    }
    if (this.dying) {
      this.deathTime += dt;
      const k = (this.deathTime - DISSOLVE_START) / DISSOLVE_TIME;
      this.dissolve.value = k <= 0 ? 0 : Math.min(1.02, 0.02 + k);
      this.glow.color.setHex(HOLLOW_EMBER).multiplyScalar(Math.max(0, 1 - this.deathTime * 1.4));
      this.mixer.update(dt);
      return;
    }

    const state = motion.state ?? (motion.moving ? 'move' : 'idle');
    const stateTime = motion.stateTime ?? 0;
    if (state !== this.lastState) this.enter(state, motion);
    this.lastState = state;

    if (!this.oneShot || state === 'idle' || state === 'move') {
      // Gait: matched to ground speed so the planted foot holds still.
      const speed = Math.max(0, motion.speed);
      if (motion.moving && speed > 0.1) {
        // Walk or run, whichever plays nearer its own pace: the switch sits at
        // the geometric mean of the two calibrated speeds.
        const scale = this.height / this.kit.templates.husk.height;
        const walkPace = (this.kit.gaitSpeed.get(this.moves.walk) ?? 0.6) * scale;
        const runPace = (this.kit.gaitSpeed.get(this.moves.run) ?? 2) * scale;
        const name = motion.backward ? 'Walking_Backwards' : speed < Math.sqrt(walkPace * runPace) ? this.moves.walk : this.moves.run;
        this.setBase(name, 0.22);
        const natural = (this.kit.gaitSpeed.get(name) ?? 1) * scale;
        if (this.base) this.base.timeScale = speed / natural;
      } else {
        this.setBase(this.moves.idle, 0.3);
        if (this.base) this.base.timeScale = this.rate;
      }
    }
    if (this.oneShot && (state === 'idle' || state === 'move') && !this.oneShot.isRunning()) this.release();
    void stateTime;

    // A small lean into the run.
    this.lean = damp(this.lean, motion.moving ? Math.min(0.12, motion.speed * 0.025) : 0, 6, dt);
    this.model.rotation.x = this.lean;

    // Distance LOD: far Hollows animate at 1/2 or 1/4 rate.
    const distance = motion.distance ?? 0;
    const every = distance < 24 ? 1 : distance < 48 ? 2 : distance < 80 ? 4 : 8;
    this.pending += dt;
    this.frame++;
    if (this.frame % every !== 0) return;
    this.mixer.update(this.pending);
    this.pending = 0;
  }

  private enter(state: string, motion: EnemyMotion): void {
    const m = this.moves;
    if (state === 'windup') {
      // Slow the clip so its blow lands as the windup ends.
      const windup = Math.max(0.15, motion.windup ?? 0.6);
      if (m.aim) {
        const aim = this.play(m.aim, 1, 0.15);
        if (aim) aim.setLoop(THREE.LoopRepeat, Infinity);
      } else this.play(m.attack, m.hitAt / windup, 0.12);
    } else if (state === 'attack') {
      if (m.aim) this.play(m.attack, 1.2, 0.06);
      else if (this.oneShot) this.oneShot.timeScale = 1.25;
      else this.play(m.attack, 1.25, 0.06, m.hitAt);
    } else if (state === 'recover') {
      if (this.oneShot && !this.oneShot.isRunning()) this.release(0.25);
    } else if (state === 'airborne') {
      const air = this.play('Jump_Idle', 1, 0.1);
      if (air) air.setLoop(THREE.LoopRepeat, Infinity);
    } else if (state === 'knockdown') {
      this.play('Lie_StandUp', 2.1, 0.1);
    } else if (state === 'spawn') {
      this.play('Spawn_Ground_Skeletons', 2.4, 0);
    } else if (state === 'idle' || state === 'move') {
      if (this.oneShot && (this.lastState === 'windup' || this.lastState === 'airborne')) this.release(0.18);
    }
  }

  /** Directional flinch: hit from the front rocks back, from behind lurches. */
  react(dir: THREE.Vector3): void {
    if (this.dying || this.lastState === 'airborne' || this.lastState === 'knockdown') return;
    _fwd.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const front = _dir.copy(dir).setY(0).normalize().dot(_fwd) < 0;
    this.play(front ? 'Hit_A' : 'Hit_B', 1.5, 0.06);
  }

  flash(): void {
    this.flashLevel = 1;
    this.body.emissive.copy(_flash);
  }

  playDeath(dir?: THREE.Vector3): void {
    if (this.dying) return;
    this.dying = true;
    this.deathTime = 0;
    _fwd.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const front = !dir || _dir.copy(dir).setY(0).normalize().dot(_fwd) < 0;
    // Hit from the front: thrown back (Death_A); from behind: pitched forward (Death_B).
    this.play(front ? 'Death_A' : 'Death_B', front ? 1.3 : 2.2, 0.08);
  }

  get clipPhase(): number {
    return this.base ? this.base.time / Math.max(1e-3, this.base.getClip().duration) : 0;
  }

  /** True once the dissolve has eaten the whole body. */
  get gone(): boolean {
    return this.dying && this.dissolve.value >= 1;
  }

  /** World positions of the two feet (harness foot-drift measurement). */
  footPositions(out: THREE.Vector3[]): void {
    for (let i = 0; i < this.feet.length && i < out.length; i++) this.feet[i].getWorldPosition(out[i]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    for (const m of this.owned) m.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}

const _flash = new THREE.Color(0xffe0c0).multiplyScalar(0.55);
