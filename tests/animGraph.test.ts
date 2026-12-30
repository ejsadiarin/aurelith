/**
 * The hero animation graph on the real clip library (#76), headless: the UAL
 * skeleton of `anims.glb`, no meshes. Scenarios run at 30, 60 and 144 Hz.
 */
import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { poseAt, type ActionAnim } from '../src/combat/AnimEvents';
import { ACTION_ANIMS, BASIC_ANIMS } from '../src/combat/abilityAnims';
import { AnimGraph, type GraphInput } from '../src/visuals/hero/AnimGraph';
import { FootIk } from '../src/visuals/hero/FootIk';
import { MANNERS } from '../src/visuals/vrm/manner';

let gltf: GLTF;

beforeAll(async () => {
  const file = readFileSync('public/assets/models/hero/anims.glb');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  gltf = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '');
});

const BODY = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r'];

class Hero {
  readonly mover = new THREE.Group();
  readonly bones = new Map<string, THREE.Bone>();
  readonly graph: AnimGraph;
  readonly ik: FootIk;
  time = 0;
  /** World velocity and facing. */
  vx = 0;
  vz = 0;
  yaw = 0;
  accel = 0;
  input: GraphInput = { speed: 0, grounded: true, verticalSpeed: 0, flight: 0, dashing: false, dead: false, victory: false, turnRate: 0, accel: 0, localVelocityX: 0, localVelocityZ: 0 };
  private key = 0;
  private action: { spec: ActionAnim; t: number } | null = null;

  constructor(readonly hz: number) {
    const model = gltf.scene.clone(true);
    // The exported nodes are plain objects without a skin; the rig looks for bones.
    const convert = (source: THREE.Object3D): THREE.Object3D => {
      const bone = new THREE.Bone();
      bone.name = source.name;
      bone.position.copy(source.position);
      bone.quaternion.copy(source.quaternion);
      for (const child of source.children) bone.add(convert(child));
      return bone;
    };
    const root = new THREE.Group();
    for (const child of model.children) root.add(convert(child));
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
    });
    this.mover.add(root);
    this.mover.updateMatrixWorld(true);
    this.graph = new AnimGraph(root, gltf.animations, 1);
    this.ik = new FootIk(root, this.bones);
    this.ik.ground = () => 0;
    this.graph.protect(this.ik.touched);
  }

  perform(spec: ActionAnim): void {
    this.action = { spec, t: 0 };
    this.key += 10;
  }

  step(): void {
    const dt = 1 / this.hz;
    this.time += dt;
    this.mover.position.x += this.vx * dt;
    this.mover.position.z += this.vz * dt;
    this.mover.rotation.y = this.yaw;
    this.mover.updateMatrixWorld(true);
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    this.input.speed = Math.hypot(this.vx, this.vz);
    this.input.localVelocityX = this.vx * cos - this.vz * sin;
    this.input.localVelocityZ = this.vx * sin + this.vz * cos;
    this.input.accel = this.accel;
    if (this.action) {
      this.action.t += dt;
      const { spec, t } = this.action;
      if (t >= spec.windup + spec.active + spec.recovery) {
        this.action = null;
        this.graph.setAction(null);
      } else {
        const pose = poseAt(spec, t);
        this.graph.setAction({ ...pose, layer: spec.layer, key: this.key + (pose.clip === spec.clip ? 1 : 0), spec });
      }
    }
    this.graph.update(dt, this.input);
    this.ik.update(dt, { weight: this.graph.feetPlanted ? 1 : 0, idle: this.input.speed < 0.05 && this.graph.state === 'loco' });
    this.mover.updateMatrixWorld(true);
  }

  run(seconds: number, each?: () => void): void {
    for (let i = 0; i < Math.round(seconds * this.hz); i++) {
      this.step();
      each?.();
    }
  }

  /** Bone rotations in hero space. */
  pose(names: readonly string[]): THREE.Quaternion[] {
    const inverse = this.mover.getWorldQuaternion(new THREE.Quaternion()).invert();
    return names.map((name) => this.bones.get(name)!.getWorldQuaternion(new THREE.Quaternion()).premultiply(inverse));
  }

  at(name: string): THREE.Vector3 {
    return this.bones.get(name)!.getWorldPosition(new THREE.Vector3());
  }
}

const DEG = 180 / Math.PI;
const worstAngle = (a: THREE.Quaternion[], b: THREE.Quaternion[]): number => Math.max(...a.map((q, i) => q.angleTo(b[i]) * DEG));

/** Run a scenario and return the worst angular acceleration, degrees per 60 Hz frame², of the upper body. */
function jolt(hero: Hero, scenario: (hero: Hero, sample: () => void) => void): number {
  const local = (): THREE.Quaternion[] => BODY.map((name) => hero.bones.get(name)!.quaternion.clone());
  let last: THREE.Quaternion[] | null = null;
  let spin: THREE.Vector3[] | null = null;
  let worst = 0;
  const scale = (hero.hz / 60) ** 2;
  scenario(hero, () => {
    const now = local();
    const before = last;
    last = now;
    if (!before) return;
    const next = now.map((q, i) => {
      const d = q.clone().multiply(before[i].clone().invert());
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      return new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(2 * DEG);
    });
    if (spin) for (let i = 0; i < next.length; i++) worst = Math.max(worst, next[i].distanceTo(spin[i]) * scale);
    spin = next;
  });
  return worst;
}

describe('hero animation graph (#76)', () => {
  it('has a loop for every travel direction, and strafes at the speed the feet cover', () => {
    const names = gltf.animations.map((clip) => clip.name);
    for (const gait of ['Walk', 'Jog']) for (const d of ['FL', 'L', 'LB', 'BL', 'B', 'BR', 'RB', 'R', 'FR']) expect(names).toContain(`${gait}_${d}_Loop`);
    // Planted toe-balls stay put while strafing and backing away at a jog.
    for (const [vx, vz] of [[5.2, 0], [-5.2, 0], [0, -5.2], [3.7, 3.7], [-3.7, -3.7]]) {
      const hero = new Hero(60);
      hero.vx = vx;
      hero.vz = vz;
      hero.run(1);
      const drifts: number[] = [];
      const start: Array<THREE.Vector3 | null> = [null, null];
      const last: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
      hero.run(2, () => {
        (['ball_l', 'ball_r'] as const).forEach((name, side) => {
          const p = hero.at(name);
          if (hero.ik.ballClearances[side] < 0.03) start[side] ??= p.clone();
          else if (start[side]) {
            drifts.push(Math.hypot(last[side].x - start[side]!.x, last[side].z - start[side]!.z));
            start[side] = null;
          }
          last[side].copy(p);
        });
      });
      drifts.sort((a, b) => a - b);
      expect(drifts.length, `${vx},${vz}`).toBeGreaterThan(3);
      expect(drifts[Math.floor(drifts.length / 2)], `${vx},${vz}`).toBeLessThan(0.03);
    }
  });

  it('keeps the chest and head on the target while the feet go anywhere', () => {
    for (let i = 0; i < 8; i++) {
      const hero = new Hero(60);
      const rest = hero.pose(['spine_03', 'Head']);
      hero.vx = Math.sin((i * Math.PI) / 4) * 5.2;
      hero.vz = Math.cos((i * Math.PI) / 4) * 5.2;
      hero.run(1);
      // Average over a stride: the yaw the upper body holds away from the facing.
      const yaw = [0, 0];
      let n = 0;
      hero.run(1, () => {
        hero.pose(['spine_03', 'Head']).forEach((q, k) => {
          const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q.multiply(rest[k].clone().invert()));
          yaw[k] += Math.atan2(f.x, f.z) * DEG;
        });
        n++;
      });
      expect(Math.abs(yaw[0] / n), `chest ${i * 45}°`).toBeLessThan(25);
      expect(Math.abs(yaw[1] / n), `head ${i * 45}°`).toBeLessThan(8);
    }
  });

  const stop = (hero: Hero, sample: () => void): void => {
    hero.vz = 5.2;
    hero.run(1.1);
    let v = 5.2;
    hero.accel = -26;
    hero.run(0.6, () => {
      v = Math.max(0, v - 30 / hero.hz);
      hero.vz = v;
      if (v === 0) hero.accel = 0;
      sample();
    });
  };
  const start = (hero: Hero, sample: () => void): void => {
    hero.run(0.5);
    let v = 0;
    hero.accel = 20;
    hero.run(0.5, () => {
      v = Math.min(5.2, v + 26 / hero.hz);
      hero.vz = v;
      if (v === 5.2) hero.accel = 0;
      sample();
    });
  };
  const interrupted = (hero: Hero, sample: () => void): void => {
    hero.run(0.5);
    hero.perform(ACTION_ANIMS.nova);
    // From the end of the strike: the strike itself is meant to snap.
    hero.run(0.34);
    hero.run(0.4, sample);
    hero.vz = 5.2;
    hero.run(0.4, sample);
  };
  const reversal = (hero: Hero, sample: () => void): void => {
    hero.vx = 5.2;
    hero.run(1, () => undefined);
    hero.vx = -5.2;
    hero.run(0.6, sample);
  };

  it('starts, stops, cast → run and strafe reversals have no pops in the upper body', () => {
    const worst = { start: jolt(new Hero(60), start), stop: jolt(new Hero(60), stop), interrupted: jolt(new Hero(60), interrupted), reversal: jolt(new Hero(60), reversal) };
    for (const [id, value] of Object.entries(worst)) expect(value, id).toBeLessThan({ start: 8, stop: 4, interrupted: 12, reversal: 12 }[id as "start"]);
  });

  it('lands in the same poses at 30, 60 and 144 Hz', () => {
    const poses = (hz: number): THREE.Quaternion[][] => {
      const hero = new Hero(hz);
      const out: THREE.Quaternion[][] = [];
      const mark = (): number => out.push(hero.pose(BODY));
      hero.run(0.5);
      hero.perform(BASIC_ANIMS.longsword[0]);
      hero.run(0.3);
      mark();
      hero.run(0.2);
      mark();
      hero.perform(BASIC_ANIMS.longsword[1]);
      hero.run(0.3);
      mark();
      hero.run(1.5);
      mark();
      hero.vx = 3;
      hero.vz = 2;
      hero.run(0.5);
      mark();
      hero.vx = hero.vz = 0;
      hero.run(0.8);
      mark();
      return out;
    };
    const reference = poses(60);
    for (const hz of [30, 144]) {
      poses(hz).forEach((pose, i) => expect(worstAngle(pose, reference[i]), `${hz} Hz, mark ${i}`).toBeLessThan(hz === 30 ? 9 : 5));
    }
  });

  it('leaves the legs to the gait when a blow is struck on the run', () => {
    const plain = new Hero(60);
    const striking = new Hero(60);
    const legs = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r'];
    for (const hero of [plain, striking]) {
      hero.vz = 5.2;
      hero.run(1);
    }
    striking.perform(BASIC_ANIMS.longsword[0]);
    for (let i = 0; i < 30; i++) {
      plain.step();
      striking.step();
      expect(worstAngle(plain.pose(legs), striking.pose(legs))).toBeLessThan(4);
    }
    expect(worstAngle(plain.pose(BODY), striking.pose(BODY))).toBeGreaterThan(30);
  });

  it('a vault turns the body once over and ends upright', () => {
    const hero = new Hero(60);
    hero.run(0.4);
    hero.vz = -10;
    hero.input.dashing = true;
    hero.perform(ACTION_ANIMS.vault);
    let turned = 0;
    let lowest = Infinity;
    let highest = 0;
    let last = hero.pose(['pelvis'])[0];
    hero.run(0.42, () => {
      const now = hero.pose(['pelvis'])[0];
      turned += last.angleTo(now) * DEG;
      last = now;
      const up = hero.at('Head').y - hero.at('pelvis').y;
      lowest = Math.min(lowest, up);
      highest = Math.max(highest, hero.at('pelvis').y);
    });
    expect(turned).toBeGreaterThan(330);
    expect(lowest).toBeLessThan(-0.3);
    expect(highest).toBeGreaterThan(1.2);
    hero.vz = 0;
    hero.input.dashing = false;
    hero.run(0.6);
    expect(hero.at('Head').y - hero.at('pelvis').y).toBeGreaterThan(0.45);
  });
});

describe('the heroes’ own gaits (#143)', () => {
  const clip = (name: string): THREE.AnimationClip => gltf.animations.find((c) => c.name === name) as THREE.AnimationClip;

  /** Middle of the left foot's time on the ground, 0..1. */
  const step = (name: string): number => {
    const root = gltf.scene.clone(true);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(clip(name)).play();
    const ball = root.getObjectByName('ball_l') as THREE.Object3D;
    const y = Array.from({ length: 60 }, (_, i) => {
      mixer.setTime((i / 60) * clip(name).duration);
      root.updateMatrixWorld(true);
      return ball.getWorldPosition(new THREE.Vector3()).y;
    });
    const low = Math.min(...y) + 0.02;
    let [sin, cos] = [0, 0];
    y.forEach((v, i) => {
      if (v <= low) [sin, cos] = [sin + Math.sin((i / 60) * Math.PI * 2), cos + Math.cos((i / 60) * Math.PI * 2)];
    });
    return Math.atan2(sin, cos) / (Math.PI * 2);
  };

  it('are in the library, and close their loop', () => {
    for (const { takes } of Object.values(MANNERS)) {
      for (const [ours, { from }] of Object.entries(takes)) {
        expect(clip(ours), ours).toBeDefined();
        expect(clip(from), from).toBeDefined();
        for (const track of clip(from).tracks) {
          const size = track.getValueSize();
          const [a, b] = [track.values.slice(0, size), track.values.slice(-size)];
          const same = Math.abs(a.reduce((sum, v, i) => sum + v * b[i], 0));
          if (size === 4) expect(same, `${from} ${track.name}`).toBeGreaterThan(0.999);
        }
      }
    }
  });

  it('step with the gaits they are blended with', () => {
    const walk = step('Walk_Loop');
    for (const { takes } of Object.values(MANNERS)) {
      for (const [name, { from }] of Object.entries(takes)) {
        // Who stands takes no steps.
        if (name === 'Idle_Loop') continue;
        const off = step(from) - walk;
        expect(Math.abs(off - Math.round(off)), from).toBeLessThan(0.05);
      }
    }
  });
});
