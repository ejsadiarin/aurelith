import type * as Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Line } from '../../game/talk';
import { Stance } from '../../game/stance';
import type { Physics } from '../../physics/Physics';
import type { RigInput } from '../../visuals/hero/HeroRig';
import type { Rest, Seat } from '../../visuals/hero/RestPose';
import type { VrmHeroRig } from '../../visuals/vrm/VrmHeroRig';
import { THRONE_UP } from './hall';
import { advisorVoice, type KingPlace } from './king';
import type { Voice } from './voices';

/** Where he stands in the castle's space (see `KingBody`): on the throne's top step at the king's head, turned a little to him. */
export const BESIDE = { at: new THREE.Vector3(-1.95, THRONE_UP + 0.9, 0.35), yaw: 0.22 };
/** Drawn from here in, m. */
const SEEN = 70;

/** At attention: heels together, the back straight, the left forearm before the waist, the right hand behind it. */
export const FORMAL: Seat = {
  turns: { pelvis: [0, 0, 0], spine_02: [-0.04, 0, 0], neck_01: [0.03, 0, 0], Head: [0.05, 0, 0] },
  limbs: {
    thigh_l: ['calf_l', 0.03, -1, 0.01], calf_l: ['foot_l', -0.02, -1, -0.03], foot_l: ['ball_l', 0.3, -0.45, 0.85],
    thigh_r: ['calf_r', -0.03, -1, 0.01], calf_r: ['foot_r', 0.02, -1, -0.03], foot_r: ['ball_r', -0.3, -0.45, 0.85],
    upperarm_l: ['lowerarm_l', 0.3, -0.94, 0.06], lowerarm_l: ['hand_l', -0.78, 0.02, 0.62], hand_l: ['middle_01_l', -0.98, -0.02, 0.12],
    upperarm_r: ['lowerarm_r', -0.3, -0.9, -0.3], lowerarm_r: ['hand_r', 0.72, -0.28, -0.6], hand_r: ['middle_01_r', 0.95, -0.1, -0.2],
  },
};

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Sebastian, the king's advisor (#276; assets-src/characters/sebastian.py): beside the throne at any hour, whether his king is there or not. */
export class Advisor {
  readonly group = new THREE.Group();
  private readonly home: number;
  private readonly rest: Rest = { kind: 'sit', weight: 1, at: new THREE.Vector3(), seat: FORMAL };
  private readonly input: RigInput;
  private body: Rapier.Collider | null;
  private facing: number;
  private wanted: number;
  private greeted = 0;
  private talks = 0;
  private speaks = false;
  private far = Infinity;

  constructor(readonly rig: VrmHeroRig, castle: THREE.Object3D, private readonly physics: Physics) {
    this.group.name = 'advisor';
    castle.updateWorldMatrix(true, false);
    this.home = this.facing = this.wanted = _e.setFromQuaternion(castle.getWorldQuaternion(_q)).y + BESIDE.yaw;
    const { root } = rig;
    root.position.copy(BESIDE.at);
    castle.localToWorld(root.position);
    root.rotation.y = this.home;
    root.updateWorldMatrix(true, true);
    // As high as the legs are long, both of them straight.
    rig.bones.get('pelvis')!.getWorldPosition(this.rest.at);
    this.rest.at.set(root.position.x, this.rest.at.y - 0.004, root.position.z);
    rig.emptyHands = true;
    rig.setClass('mage', 'runehands');
    const stance = new Stance();
    stance.force('rest', true);
    this.input = {
      speed: 0, grounded: true, verticalSpeed: 0, flight: 0, dashing: false, dead: false, victory: false, turnRate: 0, accel: 0,
      localVelocityX: 0, localVelocityZ: 0, elapsed: 0, airflow: new THREE.Vector3(), mood: 'calm', stance, rest: this.rest,
    };
    const { x, y, z } = root.position;
    this.body = physics.addCylinder(x, y, z, 0.32, 1.9);
    this.group.add(root);
  }

  update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    const { root } = this.rig;
    this.far = Math.hypot(root.position.x - hero.x, root.position.z - hero.z);
    root.visible = this.far < SEEN;
    if (!root.visible) return;
    this.greeted = Math.max(0, this.greeted - dt);
    this.facing += wrap((this.greeted > 0 || this.speaks ? this.wanted : this.home) - this.facing) * (1 - Math.exp(-3.5 * dt));
    root.rotation.y = this.facing;
    this.input.elapsed = elapsed;
    this.input.mood = this.speaks ? 'tender' : 'calm';
    this.rig.update(dt, this.input);
  }

  near(x: number, z: number, reach: number): number | null {
    const d = Math.hypot(this.rig.root.position.x - x, this.rig.root.position.z - z);
    return this.rig.root.visible && d < reach + 0.4 ? d : null;
  }

  face(out: THREE.Vector3): boolean {
    const head = this.rig.bones.get('Head');
    if (!head || this.far > 12) return false;
    head.getWorldPosition(out);
    out.y += 0.06;
    return true;
  }

  /** He turns to whoever speaks to him, no further than manners allow. */
  greet(x: number, z: number): void {
    this.greeted = 2.5;
    const to = Math.atan2(x - this.rig.root.position.x, z - this.rig.root.position.z);
    this.wanted = this.home + THREE.MathUtils.clamp(wrap(to - this.home), -1.1, 1.1);
  }

  voice(place: KingPlace, hour: number): Voice {
    return advisorVoice(place, this.talks, hour);
  }

  said(line: Line | null): void {
    if (this.speaks && !line) this.talks++;
    this.speaks = line !== null;
  }

  dispose(): void {
    this.physics.removeCollider(this.body);
    this.body = null;
    this.rig.dispose();
    this.group.removeFromParent();
  }
}
