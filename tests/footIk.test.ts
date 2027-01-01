import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { kneesOut } from '../src/debug/MotionProbe';
import { FootIk } from '../src/visuals/hero/FootIk';

/** A UAL-named pelvis + two legs: thigh 0.45, calf 0.42, ankle 0.08 above the sole. */
function rig(): { model: THREE.Group; bones: Map<string, THREE.Bone> } {
  const model = new THREE.Group();
  const bones = new Map<string, THREE.Bone>();
  const make = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    parent.add(bone);
    bones.set(name, bone);
    return bone;
  };
  const pelvis = make('pelvis', model, 0, 0.94, 0);
  for (const [side, x] of [['l', 0.1], ['r', -0.1]] as const) {
    const thigh = make(`thigh_${side}`, pelvis, x, -0.02, 0);
    // A slightly bent knee, like a real stance.
    const calf = make(`calf_${side}`, thigh, 0, -0.45, 0.03);
    const foot = make(`foot_${side}`, calf, 0, -0.39, -0.03);
    make(`ball_${side}`, foot, 0, -0.06, 0.12);
  }
  model.updateMatrixWorld(true);
  return { model, bones };
}

describe('foot IK (#11 Part B)', () => {
  it('leaves the pose alone on flat ground', () => {
    const { model, bones } = rig();
    const ik = new FootIk(model, bones);
    ik.ground = () => 0;
    const before = bones.get('foot_l')!.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 30; i++) ik.update(1 / 60, { weight: 1, idle: false });
    const after = bones.get('foot_l')!.getWorldPosition(new THREE.Vector3());
    expect(after.distanceTo(before)).toBeLessThan(1e-3);
  });

  it('plants both feet on a 30° slope and drops the pelvis', () => {
    const { model, bones } = rig();
    const ik = new FootIk(model, bones);
    const k = Math.tan(Math.PI / 6);
    ik.ground = (x) => x * k;
    const pelvisY = bones.get('pelvis')!.position.y;
    // Re-run from the animated pose each frame, as the graph does.
    const pose = [...bones.values()].map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
    for (let i = 0; i < 90; i++) {
      for (const entry of pose) {
        entry.bone.quaternion.copy(entry.q);
        entry.bone.position.copy(entry.p);
      }
      model.updateMatrixWorld(true);
      ik.update(1 / 60, { weight: 1, idle: false });
    }
    for (const clearance of ik.clearances) expect(Math.abs(clearance)).toBeLessThan(0.04);
    expect(bones.get('pelvis')!.position.y).toBeLessThan(pelvisY - 0.02);
  });

  it('bends a leg further forward, not further aside: the knee stays as far out as its clip has it (#287)', () => {
    const { model, bones } = rig();
    // A nearly straight leg whose knee stands 2 cm outside.
    bones.get('calf_l')!.position.x = 0.02;
    bones.get('foot_l')!.position.x = -0.02;
    const ik = new FootIk(model, bones);
    const k = Math.tan((22 * Math.PI) / 180);
    ik.ground = (_x, z) => z * k;
    const pose = [...bones.values()].map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
    let most = 0;
    for (let i = 0; i < 120; i++) {
      for (const { bone, q, p } of pose) (bone.quaternion.copy(q), bone.position.copy(p));
      model.position.set(0, (i / 60) * k * 2, (i / 60) * 2);
      // The foot ahead: the ground there is higher, the knee has to give.
      bones.get('thigh_l')!.rotation.x = -0.5;
      model.updateMatrixWorld(true);
      ik.update(1 / 60, { weight: 1, idle: false });
      if (i > 30) most = Math.max(most, kneesOut(bones, model)[0]);
    }
    expect(most).toBeLessThan(3.5);
  });

  it('locks planted feet while idling as the body turns', () => {
    const { model, bones } = rig();
    const ik = new FootIk(model, bones);
    ik.ground = () => 0;
    for (let i = 0; i < 30; i++) ik.update(1 / 60, { weight: 1, idle: true });
    // The toe-ball is the locked contact point (the ankle may pivot around it).
    const planted = bones.get('ball_l')!.getWorldPosition(new THREE.Vector3());
    model.rotation.y = 0.15;
    model.updateMatrixWorld(true);
    for (let i = 0; i < 30; i++) ik.update(1 / 60, { weight: 1, idle: true });
    const held = bones.get('ball_l')!.getWorldPosition(new THREE.Vector3());
    expect(Math.hypot(held.x - planted.x, held.z - planted.z)).toBeLessThan(0.01);
  });
});

describe('turning on the spot (#125)', () => {
  /** The body eases through `angle` like the game's own turn; the feet step after it. */
  const spin = (angle: number, idle: boolean): { worst: number; after: number } => {
    const { model, bones } = rig();
    const ik = new FootIk(model, bones);
    ik.ground = () => 0;
    const pose = [...bones.values()].map((b) => b.quaternion.clone());
    const restore = (): void => [...bones.values()].forEach((b, i) => b.quaternion.copy(pose[i]));
    const frame = (): void => {
      restore();
      model.updateMatrixWorld(true);
      ik.update(1 / 60, { weight: 1, idle });
    };
    for (let i = 0; i < 30; i++) frame();
    let yaw = 0;
    let speed = 0;
    let worst = 0;
    let after = 0;
    for (let i = 0; i < 40; i++) {
      const drive = speed - 18 * (angle - yaw);
      const ease = Math.exp(-18 / 60);
      yaw = angle + (-(angle - yaw) + drive / 60) * ease;
      speed = (speed - (18 * drive) / 60) * ease;
      model.rotation.y = yaw;
      frame();
      const twist = Math.max(...ik.twists.map(Math.abs));
      worst = Math.max(worst, twist);
      if (i === 34) after = twist;
    }
    return { worst, after };
  };

  it('takes the feet along: never far behind the hips, and there when the turn ends', () => {
    for (const angle of [Math.PI / 2, Math.PI]) {
      for (const idle of [true, false]) {
        const { worst, after } = spin(angle, idle);
        expect(worst).toBeLessThan(0.8);
        // Running, the gait's own next step takes up what is left.
        if (idle) expect(after).toBeLessThan(0.25);
      }
    }
  });
});
