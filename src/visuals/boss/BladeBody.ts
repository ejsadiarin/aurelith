import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { EnemyMotion } from '../EnemyModels';
import { BladeRig } from './BladeRig';
import { bladeMaterial, bladeUniforms, type BladeSheet, type BladeUniforms } from './bladeMaterial';
import { bladeGait, BLADE_MOVES, BLADE_STRIDE, type BladeMove, type Heading } from './bladeMoves';
import { BossBody, type BossSpec } from './BossBody';
import { AT } from './pose';

/** Against the model's own metres. */
const SIZE = 1.12;

const spec = (way: Heading, sheet: BladeSheet): BossSpec<BladeMove> => ({
  name: 'blade', height: 2.05, slow: 2.6, carry: 15, size: 0.22,
  death: { move: 'farewell', rest: 5.4, burn: 2.6 },
  blade: { near: 0.62, tip: 1.76, life: 0.26, steps: 9 },
  wake: 'ink',
  wind: [-4.6, 0.9, -1.2],
  moves: BLADE_MOVES, stride: { walk: BLADE_STRIDE.walk * SIZE, charge: BLADE_STRIDE.charge * SIZE },
  gait: (phase, go, haste, time, out) => bladeGait(phase, go, haste, time, out, way),
  rig: (bones) => new BladeRig(bones),
  uniforms: bladeUniforms(sheet),
  material: (u) => bladeMaterial(u as BladeUniforms),
  hang(springs, bones) {
    // Gravity and stiffness count by the 120th of a second, wind in m/s²: 0.08 is what a stone feels.
    const chain = (root: string, name: string, n: number): THREE.Object3D[] => [bones.get(root)!, ...Array.from({ length: n }, (_, k) => bones.get(`${name}${k}`)!)];
    for (const s of ['l', 'r']) {
      for (const d of ['f', 'o', 'b', 'i']) springs.addChain(chain(`calf_${s}`, `hem_${s}${d}`, 3), d === 'i' ? { stiffness: 0.7, drag: 0.25, gravity: 0.15, hitRadius: 0.02, windScale: 0.2 } : { stiffness: 0.4, drag: 0.3, gravity: 0.34, hitRadius: 0.03, windScale: 0.3 }, 0.16);
      for (const d of ['f', 'b', 'u']) springs.addChain(chain(`lowerarm_${s}`, `slv_${s}${d}`, 3), { stiffness: 0.09, drag: 0.13, gravity: 0.2, hitRadius: 0.02, windScale: 0.7 }, 0.115);
    }
    for (const q of ['a', 'c', 'e', 'g', 'h', 'j']) springs.addChain(chain('pelvis', `tail_${q}`, 4), { stiffness: 0.08, drag: 0.17, gravity: 0.17, hitRadius: 0.035, windScale: 0.7 }, 0.18);
    // The scarf is nearly all air: it never quite comes down.
    springs.addChain(chain('spine_03', 'scarf_m', 9), { stiffness: 0.012, drag: 0.11, gravity: 0.042, hitRadius: 0.03, windScale: 1.5 }, 0.185);
    springs.addChain(chain('spine_03', 'scarf_n', 7), { stiffness: 0.012, drag: 0.12, gravity: 0.05, hitRadius: 0.03, windScale: 1.4 }, 0.17);
    springs.addChain(chain('Head', 'hair_', 5), { stiffness: 0.05, drag: 0.12, gravity: 0.09, hitRadius: 0.03, windScale: 1.0 }, 0.1);
    springs.addChain(chain('pelvis', 'cord_', 4), { stiffness: 0.01, drag: 0.05, gravity: 0.12, hitRadius: 0.02, windScale: 0.3 }, 0.085);
    springs.addChain(chain('sword', 'tass_', 3), { stiffness: 0.004, drag: 0.04, gravity: 0.12, hitRadius: 0.005, windScale: 0.5 }, 0.06);
    springs.addChain(chain('saya', 'lace_', 3), { stiffness: 0.004, drag: 0.04, gravity: 0.12, hitRadius: 0.005, windScale: 0.5 }, 0.075);
    const ball = (bone: string, to: readonly [number, number, number], radius: number, from: readonly [number, number, number] = [0, 0, 0]): void => springs.addCollider({ bone: bones.get(bone)!, offset: new THREE.Vector3(...from), radius, tail: new THREE.Vector3(...to) });
    ball('spine_02', [0, 0.18, 0], 0.13);
    ball('pelvis', [0, 0.1, 0], 0.135);
    for (const s of ['l', 'r']) {
      ball(`thigh_${s}`, [0, -0.4, 0], 0.115);
      ball(`calf_${s}`, [0, -0.36, 0], 0.075);
    }
  },
});

/** A foot that stands where it was put until it is told to go. */
interface Foot {
  at: number;
  x: number;
  z: number;
  yaw: number;
  /** On its way (0–1), or down (1). */
  step: number;
  fromX: number;
  fromZ: number;
  fromYaw: number;
  held: boolean;
}

const _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The Faceless Blade's body (#161). */
export class BladeBody extends BossBody<BladeMove> {
  private readonly way: Heading;
  private readonly prev = new THREE.Vector3(Infinity, 0, 0);
  private readonly feet: Foot[] = [AT.footR, AT.footL].map((at) => ({ at, x: 0, z: 0, yaw: 0, step: 1, fromX: 0, fromZ: 0, fromYaw: 0, held: false }));
  /** Metres a second over the ground, as it really goes. */
  private pace = 0;

  constructor(scene: THREE.Object3D, gltf: GLTF, sheet: BladeSheet) {
    const way: Heading = { x: 0, z: 1 };
    super(scene, gltf, spec(way, sheet));
    this.way = way;
    // A head over a man's height, with the hat.
    this.model.scale.setScalar(SIZE);
  }

  /** The ink runs down its mask with every phase. */
  override set rage(value: number) {
    (this.uniforms as BladeUniforms).uInk.value = Math.min(1, Math.max(0, value - 1));
  }

  protected override settle(dt: number, _motion: EnemyMotion): void {
    // Which way it is going, seen from itself.
    const pos = this.root.position;
    if (!Number.isFinite(this.prev.x)) this.prev.copy(pos);
    _p.subVectors(pos, this.prev).setY(0).divideScalar(dt);
    this.prev.copy(pos);
    const speed = _p.length();
    this.pace += (speed - this.pace) * Math.min(1, dt * 20);
    if (speed > 0.3 && speed < 30) {
      _p.applyAxisAngle(UP, -this.root.rotation.y).normalize();
      const k = 1 - Math.exp(-9 * dt);
      this.way.x += (_p.x - this.way.x) * k;
      this.way.z += (_p.z - this.way.z) * k;
    }
    this.plant(dt);
  }

  /** Between its strides a foot stays where it is on the ground; turned or carried too far from it, it steps after. */
  private plant(dt: number): void {
    const yaw = this.root.rotation.y;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const { x: ox, z: oz } = this.root.position;
    const p = this.shown;
    const loose = this.model.rotation.y !== 0 || this.pace > 5.5 || (!this.move && this.pace > 0.35);
    for (const [i, f] of this.feet.entries()) {
      const wantX = ox + (p[f.at] * cos + p[f.at + 2] * sin) * SIZE;
      const wantZ = oz + (p[f.at + 2] * cos - p[f.at] * sin) * SIZE;
      const wantYaw = yaw + p[f.at + 3];
      if (loose || !f.held || p[f.at + 1] > 0.045) {
        // It goes as it is posed; what it was off by dies away.
        const k = f.held ? 1 : 1 - Math.exp(-16 * dt);
        if (f.held && !loose) f.held = false;
        if (loose) {
          f.x += (wantX - f.x) * (Math.hypot(wantX - f.x, wantZ - f.z) > 1 ? 1 : 1 - Math.exp(-22 * dt));
          f.z += (wantZ - f.z) * (Math.hypot(wantX - f.x, wantZ - f.z) > 1 ? 1 : 1 - Math.exp(-22 * dt));
          if (!this.move && this.pace > 0.35) [f.x, f.z] = [wantX, wantZ];
          f.yaw = wantYaw;
          f.held = false;
        } else {
          f.x += (wantX - f.x) * k;
          f.z += (wantZ - f.z) * k;
          f.yaw += (wantYaw - f.yaw) * k;
          if (p[f.at + 1] <= 0.045 && Math.hypot(wantX - f.x, wantZ - f.z) < 0.03) f.held = true;
        }
        f.step = 1;
      } else {
        const off = Math.hypot(wantX - f.x, wantZ - f.z) + Math.abs(Math.atan2(Math.sin(wantYaw - f.yaw), Math.cos(wantYaw - f.yaw))) * 0.18;
        const other = this.feet[1 - i];
        if (f.step >= 1 && off > (other.step < 1 ? 0.42 : 0.13)) {
          f.step = 0;
          [f.fromX, f.fromZ, f.fromYaw] = [f.x, f.z, f.yaw];
        }
        if (f.step < 1) {
          f.step = Math.min(1, f.step + dt / (off > 0.5 ? 0.1 : 0.19));
          const u = f.step * f.step * (3 - 2 * f.step);
          f.x = f.fromX + (wantX - f.fromX) * u;
          f.z = f.fromZ + (wantZ - f.fromZ) * u;
          f.yaw = f.fromYaw + (wantYaw - f.fromYaw) * u;
          p[f.at + 1] += 0.055 * Math.sin(Math.PI * f.step);
          if (f.step >= 1) this.onStep?.(f.x, f.z, 0.2);
        }
      }
      const [dx, dz] = [(f.x - ox) / SIZE, (f.z - oz) / SIZE];
      p[f.at] = dx * cos - dz * sin;
      p[f.at + 2] = dx * sin + dz * cos;
      p[f.at + 3] = f.yaw - yaw;
    }
  }
}
