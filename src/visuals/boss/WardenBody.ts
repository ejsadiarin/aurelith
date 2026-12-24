import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { EnemyMotion } from '../EnemyModels';
import { SpringBones } from '../anim/SpringBones';
import { BladeWake } from './BladeWake';
import { gait, MOVES, STRIDE, type MoveName } from './moves';
import { AT, live, performMove, POSE_SIZE, strainAt, type Move, type Pose } from './pose';
import { WardenRig } from './WardenRig';
import { wardenMaterial, wardenUniforms } from './wardenMaterial';

/** How quickly one move becomes the next (1/s, critically damped): the old one is carried on, never dropped. */
const CARRY = 7.5;
/** Along the blade from the grip (m): where the fire starts, and the point. */
const NEAR = 2.2;
const TIP = 7.25;
/** Steps of the wake within one frame. */
const ARC = 3;
/** Seconds: it kneels down dead, then burns away. */
const DEATH = { rest: 3.6, burn: 3.4 } as const;

const _v = new THREE.Vector3();
const _near = new THREE.Vector3();
const _far = new THREE.Vector3();
const _q = new THREE.Quaternion();

const DEAD: MoveName = 'fall';

/**
 * The Hollow Warden's body (#152): the Blender model on its own mover. The AI
 * names a move (`act`); between moves it stands, walks and charges by the
 * ground it covers. Cape, loincloth and mane swing on springs.
 */
export class WardenBody {
  readonly root = new THREE.Group();
  readonly height = 8.4;
  readonly falls = true;
  readonly lasts = DEATH.rest + DEATH.burn + 0.4;
  readonly slow = 2.2;
  /** Fires when a foot takes its weight: 0 right, 1 left. */
  onStep: ((x: number, z: number, haste: number) => void) | null = null;

  private readonly model = new THREE.Group();
  private readonly rig: WardenRig;
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly springs = new SpringBones();
  private readonly uniforms = wardenUniforms();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly wake = new BladeWake();
  private readonly now: Pose = new Float32Array(POSE_SIZE);
  private readonly shown: Pose = new Float32Array(POSE_SIZE);
  private readonly last: Pose = new Float32Array(POSE_SIZE);
  private readonly speed: Pose = new Float32Array(POSE_SIZE);
  private readonly carry: Pose = new Float32Array(POSE_SIZE);
  private readonly carrySpeed: Pose = new Float32Array(POSE_SIZE);
  private readonly ahead: Pose = new Float32Array(POSE_SIZE);
  private move: MoveName | null = null;
  private moveTime = 0;
  /** A move run by someone else's clock (the arrival). */
  private held = false;
  private phase = 0;
  private go = 0;
  private haste = 0;
  private lastYaw = 0;
  private started = false;
  private switched = false;
  private dying = false;
  private deathTime = 0;
  private fury = 1;
  /** A blow rocks it: pitch and yaw of the chest on a spring. */
  private readonly rock = { pitch: 0, yaw: 0, vp: 0, vy: 0 };
  private readonly was = new THREE.Vector3();
  private disposed = false;

  constructor(private readonly scene: THREE.Object3D, gltf: GLTF) {
    const source = gltf.scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
    // One Warden at a time: the loaded skeleton is copied so a second fight starts clean.
    const bones = source.skeleton.bones.map((b) => {
      const copy = new THREE.Bone();
      copy.name = b.name;
      return copy;
    });
    source.skeleton.bones.forEach((b, i) => {
      const at = source.skeleton.bones.indexOf(b.parent as THREE.Bone);
      if (at >= 0) bones[at].add(bones[i]);
    });
    const inverses = source.skeleton.boneInverses.map((m) => m.clone());
    // Where each bone rests, from its bind matrix; the mesh may be quantized, so the root's says how big a unit is.
    const root = bones.findIndex((b) => b.name === 'root');
    this.uniforms.uRest.value.copy(inverses[root]);
    const unit = inverses[root].clone().invert();
    const rest = inverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().multiply(unit).invert()));
    bones.forEach((b, i) => {
      const at = bones.indexOf(b.parent as THREE.Bone);
      b.position.copy(rest[i]);
      if (at >= 0) b.position.sub(rest[at]);
      this.bones.set(b.name, b);
    });
    this.material = wardenMaterial(this.uniforms);
    const mesh = new THREE.SkinnedMesh(source.geometry, this.material);
    mesh.name = 'warden-body';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.model.add(bones[root], mesh);
    mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    this.root.name = 'enemy-warden';
    this.root.add(this.model);
    this.rig = new WardenRig(this.bones);
    const chain = (names: string[]): THREE.Object3D[] => names.map((n) => this.bones.get(n)!);
    for (const s of ['l', 'c', 'r']) this.springs.addChain(chain(['spine_03', ...[0, 1, 2, 3, 4].map((k) => `cape_${s}${k}`)]), { stiffness: 2.4, drag: 0.055, gravity: 11, hitRadius: 0.16, windScale: 1 }, 1.2);
    this.springs.addChain(chain(['pelvis', 'loin_0', 'loin_1', 'loin_2', 'loin_3']), { stiffness: 1.6, drag: 0.06, gravity: 11, hitRadius: 0.1, windScale: 0.8 }, 0.85);
    this.springs.addChain(chain(['Head', 'mane_0', 'mane_1', 'mane_2']), { stiffness: 9, drag: 0.09, gravity: 5, hitRadius: 0.2, windScale: 0.7 }, 0.5);
    const ball = (bone: string, x: number, y: number, z: number, radius: number): void => this.springs.addCollider({ bone: this.bones.get(bone)!, offset: new THREE.Vector3(x, y, z), radius });
    ball('spine_03', 0, 0.2, 0.1, 1.05);
    ball('spine_01', 0, 0.1, 0.1, 0.85);
    ball('pelvis', 0, 0, 0.1, 0.9);
    for (const s of ['l', 'r']) {
      ball(`thigh_${s}`, 0, -0.5, 0, 0.62);
      ball(`calf_${s}`, 0, -0.3, 0, 0.55);
    }
    gait(0, 0, 0, 0, this.shown);
    this.last.set(this.shown);
    this.rig.apply(this.shown);
    scene.add(this.root, this.wake.mesh);
  }

  /** Begin a move; it runs to its end and hands the body back to its feet. */
  act(name: MoveName, from = 0): void {
    if (this.dying || this.disposed) return;
    this.move = name;
    this.moveTime = from;
    this.held = false;
    this.switched = true;
  }

  /** Leave whatever it is doing. */
  stop(): void {
    if (!this.move || this.dying) return;
    this.move = null;
    this.held = false;
    this.switched = true;
  }

  get acting(): MoveName | null {
    return this.move;
  }

  /** The arrival's clock drives the move; null: it is free. */
  present(clip: string | null, time = 0): void {
    if (clip === null) {
      if (this.held) this.stop();
      return;
    }
    if (this.move !== clip) {
      this.act(clip as MoveName, time);
      // Out of nothing, under black: there is no pose to carry on.
      this.started = false;
    }
    this.held = true;
    this.moveTime = time;
  }

  /** How hard the sun burns in it: 1 as it comes, more with every phase. */
  set rage(value: number) {
    this.fury = value;
  }

  private target(out: Pose, time: number, elapsed: number): Pose {
    if (this.move) {
      const move = MOVES[this.move] as Move;
      performMove(move, time, out);
      return this.dying ? out : live(out, elapsed, strainAt(move, time));
    }
    return gait(this.phase, this.go, this.haste, elapsed, out);
  }

  update(dt: number, elapsed: number, motion: EnemyMotion): void {
    if (this.disposed) return;
    const u = this.uniforms;
    u.uTime.value = elapsed;
    if (u.uFlash.value > 0) u.uFlash.value = Math.max(0, u.uFlash.value - dt * 6);
    if (this.dying) {
      this.deathTime += dt;
      u.uDissolve.value = Math.max(0, (this.deathTime - DEATH.rest) / DEATH.burn) * 1.02;
      if (u.uDissolve.value > 0.6) this.root.traverse((o) => { o.castShadow = false; });
    }
    this.walk(dt, motion);
    if (this.move && !this.held) {
      this.moveTime += dt;
      if (!this.dying && this.moveTime >= MOVES[this.move].length) {
        this.move = null;
        this.switched = true;
      }
    }
    this.target(this.now, this.moveTime, elapsed);
    if (this.switched && dt > 0) {
      // What it was doing goes on by itself and dies away under the new move.
      this.target(this.ahead, this.moveTime + 1 / 60, elapsed + 1 / 60);
      for (let i = 0; i < POSE_SIZE; i++) {
        this.carry[i] = this.started ? this.shown[i] - this.now[i] : 0;
        this.carrySpeed[i] = this.started ? THREE.MathUtils.clamp(this.speed[i] - (this.ahead[i] - this.now[i]) * 60, -14, 14) : 0;
      }
      this.switched = false;
      this.started = true;
    }
    const k = Math.exp(-CARRY * dt);
    for (let i = 0; i < POSE_SIZE; i++) {
      const pull = (this.carrySpeed[i] + CARRY * this.carry[i]) * dt;
      this.carry[i] = (this.carry[i] + pull) * k;
      this.carrySpeed[i] = (this.carrySpeed[i] - CARRY * pull) * k;
      this.last[i] = this.shown[i];
      this.shown[i] = this.now[i] + this.carry[i];
      if (dt > 0) this.speed[i] = (this.shown[i] - this.last[i]) / dt;
    }
    this.sway(dt);
    u.uFury.value = Math.max(0, this.shown[AT.fury]) * this.fury;
    this.rig.apply(this.shown);
    this.root.updateMatrixWorld(true);
    // The cloth hangs in the air it is dragged through.
    if (dt > 0) {
      _v.subVectors(this.root.position, this.was).divideScalar(dt);
      if (_v.lengthSq() > 900) {
        this.springs.reset();
        _v.set(0, 0, 0);
      }
      this.springs.force.set(-_v.x * 1.5 + Math.sin(elapsed * 0.8) * 1.4, Math.sin(elapsed * 1.7) * 0.6, -_v.z * 1.5 + Math.cos(elapsed * 0.63) * 1.6);
      this.springs.update(dt);
    }
    this.was.copy(this.root.position);
    const cut = this.move ? (MOVES[this.move] as Move).cut : undefined;
    const cutting = cut !== undefined && this.moveTime >= cut[0] && this.moveTime <= cut[1];
    const heat = 0.75 + 0.35 * this.fury;
    if (!cutting) this.wake.update(dt, null, null);
    // A blow this fast turns far in one frame: the sheet follows the real arc, not its chords.
    else for (let s = 1; s <= ARC; s++) {
      if (s < ARC) for (let i = 0; i < POSE_SIZE; i++) this.ahead[i] = this.last[i] + ((this.shown[i] - this.last[i]) * s) / ARC;
      this.rig.apply(s < ARC ? this.ahead : this.shown);
      this.blade(_near, _far);
      this.wake.update(dt / ARC, _near, _far, heat, 0.42, s === ARC);
    }
  }

  /** Two places on the blade, in the world: over the guard, and the point. */
  blade(near: THREE.Vector3, far: THREE.Vector3): void {
    const sword = this.bones.get('sword')!;
    sword.updateWorldMatrix(true, false);
    near.set(0, 0, NEAR).applyMatrix4(sword.matrixWorld);
    far.set(0, 0, TIP).applyMatrix4(sword.matrixWorld);
  }

  /** Where a bone is, in the world (the furnace, the claw). */
  place(bone: string, out: THREE.Vector3, x = 0, y = 0, z = 0): THREE.Vector3 {
    const b = this.bones.get(bone)!;
    b.updateWorldMatrix(true, false);
    return out.set(x, y, z).applyMatrix4(b.matrixWorld);
  }

  private walk(dt: number, motion: EnemyMotion): void {
    const speed = motion.moving && !this.dying ? Math.max(0, motion.speed) : 0;
    // Turning on the spot, it steps round.
    const yaw = this.root.rotation.y;
    let turn = yaw - this.lastYaw;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    this.lastYaw = yaw;
    const stepping = dt > 0 ? Math.min(2.2, Math.abs(turn / dt) * 1.3) : 0;
    const pace = Math.max(speed, stepping);
    const want = THREE.MathUtils.smoothstep(pace, 0.15, 1.2) * (speed >= stepping ? 1 : 0.55);
    this.go = THREE.MathUtils.damp(this.go, want, 5, dt);
    this.haste = THREE.MathUtils.damp(this.haste, THREE.MathUtils.smoothstep(speed, 3.4, 6.5), 4, dt);
    const before = this.phase;
    this.phase += ((pace * dt) / (STRIDE.walk + (STRIDE.charge - STRIDE.walk) * this.haste)) * (motion.backward ? -1 : 1);
    if (this.go > 0.35 && !this.move && this.onStep) {
      // Each foot comes down at the head of its own half of the stride.
      for (const side of [0, 1]) {
        if (Math.floor(before + side * 0.5) === Math.floor(this.phase + side * 0.5)) continue;
        this.place(side ? 'ball_l' : 'ball_r', _v);
        this.onStep(_v.x, _v.z, this.haste);
      }
    }
  }

  private sway(dt: number): void {
    const r = this.rock;
    r.vp += (-r.pitch * 90 - r.vp * 11) * dt;
    r.vy += (-r.yaw * 90 - r.vy * 11) * dt;
    r.pitch += r.vp * dt;
    r.yaw += r.vy * dt;
    this.shown[AT.chest] += r.pitch;
    this.shown[AT.chest + 1] += r.yaw;
    this.shown[AT.head] += r.pitch * 0.8;
  }

  /** A blow moves something this heavy only a little: it shows, and it goes on. */
  react(dir: THREE.Vector3): void {
    if (this.dying) return;
    _v.copy(dir).setY(0).normalize().applyQuaternion(_q.copy(this.root.quaternion).invert());
    this.rock.vp = THREE.MathUtils.clamp(this.rock.vp + _v.z * 0.9, -2, 2);
    this.rock.vy = THREE.MathUtils.clamp(this.rock.vy + _v.x * 0.9, -2, 2);
  }

  flash(): void {
    this.uniforms.uFlash.value = 1;
  }

  playDeath(): void {
    if (this.dying) return;
    this.act(DEAD);
    this.dying = true;
    this.deathTime = 0;
  }

  ashPoint(out: THREE.Vector3): void {
    const names = ['spine_03', 'spine_01', 'Head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'thigh_l', 'thigh_r', 'cape_c2'];
    this.place(names[Math.floor(Math.random() * names.length)], out, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8);
  }

  get gone(): boolean {
    return this.dying && this.uniforms.uDissolve.value >= 1;
  }

  get clipPhase(): number {
    return this.phase - Math.floor(this.phase);
  }

  footPositions(out: THREE.Vector3[]): void {
    for (const [i, name] of ['ball_l', 'ball_r'].entries()) if (out[i]) this.place(name, out[i]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.material.dispose();
    this.wake.dispose();
    (this.root.getObjectByName('warden-body') as THREE.SkinnedMesh).skeleton.dispose();
    this.scene.remove(this.root);
  }
}
