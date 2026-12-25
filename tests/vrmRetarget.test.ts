import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mapHumanoid } from '../src/visuals/vrm/humanoid';
import { MANNERS } from '../src/visuals/vrm/manner';
import { alignment, captureRest, frame, retargetClips } from '../src/visuals/vrm/retarget';

/** Joint positions in character space, feet on y 0, facing +Z. */
type Joints = Record<string, [parent: string | null, x: number, y: number, z: number]>;

const HAND = (side: 1 | -1, s: string, x: number, y: number, k: number): Joints => {
  const out: Joints = {};
  for (const [finger, z] of [['index', 0.03], ['middle', 0.01], ['ring', -0.01], ['pinky', -0.03]] as const) {
    out[`${finger}_01${s}`] = [`hand${s}`, side * (x + 0.09 * k), y, z * k];
    out[`${finger}_02${s}`] = [`${finger}_01${s}`, side * (x + 0.12 * k), y, z * k];
    out[`${finger}_03${s}`] = [`${finger}_02${s}`, side * (x + 0.14 * k), y, z * k];
  }
  return out;
};

function human(k: { leg: number; arm: number; heel: number; shoulder: number }): Joints {
  const hip = 0.09 + k.heel + 0.84 * k.leg;
  const joints: Joints = {
    root: [null, 0, 0, 0],
    pelvis: ['root', 0, hip + 0.04, 0],
    spine_01: ['pelvis', 0, hip + 0.14, 0],
    spine_02: ['spine_01', 0, hip + 0.26, 0],
    spine_03: ['spine_02', 0, hip + 0.38, 0],
    neck_01: ['spine_03', 0, hip + 0.56, 0],
    Head: ['neck_01', 0, hip + 0.64, 0],
  };
  for (const [s, side] of [['_l', 1], ['_r', -1]] as const) {
    const y = hip + 0.5;
    joints[`clavicle${s}`] = ['spine_03', side * 0.03, y, 0];
    joints[`upperarm${s}`] = [`clavicle${s}`, side * k.shoulder, y, 0];
    joints[`lowerarm${s}`] = [`upperarm${s}`, side * (k.shoulder + 0.27 * k.arm), y, 0];
    joints[`hand${s}`] = [`lowerarm${s}`, side * (k.shoulder + 0.52 * k.arm), y, 0];
    Object.assign(joints, HAND(side, s, k.shoulder + 0.52 * k.arm, y, k.arm));
    joints[`thigh${s}`] = ['pelvis', side * 0.09, hip, 0];
    joints[`calf${s}`] = [`thigh${s}`, side * 0.09, 0.09 + k.heel + 0.42 * k.leg, 0.01];
    joints[`foot${s}`] = [`calf${s}`, side * 0.09, 0.09 + k.heel, 0];
    joints[`ball${s}`] = [`foot${s}`, side * 0.09, 0.025, 0.13];
  }
  return joints;
}

/** Build bones at those positions; `twist` gives each bone its own rest rotation. */
function build(joints: Joints, twist: (name: string) => THREE.Quaternion): { root: THREE.Object3D; nodes: Map<string, THREE.Object3D> } {
  const root = new THREE.Object3D();
  const nodes = new Map<string, THREE.Object3D>();
  const world = new Map<string, THREE.Matrix4>();
  for (const [name, [parent, x, y, z]] of Object.entries(joints)) {
    const bone = new THREE.Bone();
    bone.name = name;
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), twist(name), new THREE.Vector3(1, 1, 1));
    world.set(name, matrix);
    const local = parent ? (world.get(parent) as THREE.Matrix4).clone().invert().multiply(matrix) : matrix.clone();
    local.decompose(bone.position, bone.quaternion, bone.scale);
    (parent ? (nodes.get(parent) as THREE.Object3D) : root).add(bone);
    nodes.set(name, bone);
  }
  root.updateMatrixWorld(true);
  return { root, nodes };
}

/** A UAL-like source: every bone's Y runs along the limb, elbows bending along local +Z. */
function ual(joints: Joints): (name: string) => THREE.Quaternion {
  return (name) => {
    if (/^(upperarm|lowerarm|hand)/.test(name)) {
      const side = name.endsWith('_l') ? 1 : -1;
      const y = new THREE.Vector3(side, 0, 0);
      const z = new THREE.Vector3(0, 0, 1);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
    }
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(joints[name][1] * 2, 0.2, 0.1));
  };
}

const identity = (): THREE.Quaternion => new THREE.Quaternion();
/** VRM 1.0 files may give raw bones any rest rotation. */
const scrambled = (name: string): THREE.Quaternion => {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(h % 5, h % 3, h % 7));
};

const SOURCE = human({ leg: 1, arm: 1, heel: 0, shoulder: 0.17 });
const TARGET = human({ leg: 0.93, arm: 0.88, heel: 0.05, shoulder: 0.12 });

/** Key a pose: world-space turns applied to the source's rest pose. */
function clipOf(source: ReturnType<typeof build>, turns: Array<Record<string, THREE.Euler>>, pelvis: THREE.Vector3[] = []): THREE.AnimationClip {
  const rest = new Map([...source.nodes].map(([name, node]) => [name, node.quaternion.clone()]));
  const p0 = (source.nodes.get('pelvis') as THREE.Object3D).position.clone();
  const names = [...source.nodes.keys()];
  const times = turns.map((_, i) => i / 2);
  const values = new Map<string, number[]>(names.map((name) => [name, []]));
  const travel: number[] = [];
  turns.forEach((turn, k) => {
    for (const name of names) {
      const node = source.nodes.get(name) as THREE.Object3D;
      node.quaternion.copy(rest.get(name) as THREE.Quaternion);
      if (turn[name]) {
        node.parent?.updateWorldMatrix(true, false);
        const parentQ = (node.parent as THREE.Object3D).getWorldQuaternion(new THREE.Quaternion());
        const world = parentQ.clone().multiply(node.quaternion).premultiply(new THREE.Quaternion().setFromEuler(turn[name]));
        node.quaternion.copy(parentQ.invert().multiply(world));
      }
      node.quaternion.toArray(values.get(name) as number[], k * 4);
    }
    const parentQ = (source.nodes.get('root') as THREE.Object3D).getWorldQuaternion(new THREE.Quaternion()).invert();
    p0.clone().add((pelvis[k] ?? new THREE.Vector3()).clone().applyQuaternion(parentQ)).toArray(travel, k * 3);
  });
  for (const name of names) (source.nodes.get(name) as THREE.Object3D).quaternion.copy(rest.get(name) as THREE.Quaternion);
  source.root.updateMatrixWorld(true);
  const tracks: THREE.KeyframeTrack[] = names.map((name) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values.get(name) as number[]));
  tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, travel));
  return new THREE.AnimationClip('test', times[times.length - 1], tracks);
}

function pose(target: ReturnType<typeof build>, clip: THREE.AnimationClip, time: number): (name: string) => THREE.Vector3 {
  const mixer = new THREE.AnimationMixer(target.root);
  mixer.clipAction(clip).play();
  mixer.setTime(time);
  target.root.updateMatrixWorld(true);
  return (name) => (target.nodes.get(name) as THREE.Object3D).getWorldPosition(new THREE.Vector3());
}

const dir = (at: (n: string) => THREE.Vector3, a: string, b: string): THREE.Vector3 => at(b).sub(at(a)).normalize();

describe('VRM retargeting (#75)', () => {
  it('builds right-handed limb frames, and survives a parallel reference', () => {
    const q = frame(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1));
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(q).y).toBeCloseTo(-1);
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).z).toBeCloseTo(1);
    const p = frame(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1));
    expect(p.length()).toBeCloseTo(1);
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(p).z).toBeCloseTo(1);
  });

  it('keeps the rest pose at rest, whatever the bones’ own axes', () => {
    for (const twist of [identity, scrambled]) {
      const source = build(SOURCE, ual(SOURCE));
      const target = build(TARGET, twist);
      const before = captureRest(target.root, target.nodes);
      const [clip] = retargetClips({ root: source.root, clips: [clipOf(source, [{}, {}])] }, target);
      const at = pose(target, clip, 0.25);
      for (const [name, rest] of before) {
        // Knees stay a hair off straight, so legs may settle by a centimetre.
        expect(at(name).distanceTo(rest.position), name).toBeLessThan(/calf|thigh|foot|ball/.test(name) ? 0.03 : 1e-4);
      }
    }
  });

  it('points limbs where the clip points them, across rest poses and proportions', () => {
    const turns = {
      upperarm_l: new THREE.Euler(0, 0, -1.2),
      lowerarm_l: new THREE.Euler(0, -1.4, 0),
      upperarm_r: new THREE.Euler(0, 1.1, 0.4),
      spine_01: new THREE.Euler(0.3, 0, 0),
      Head: new THREE.Euler(0, 0.6, 0),
      index_02_l: new THREE.Euler(0, 0, -0.9),
    };
    for (const twist of [identity, scrambled]) {
      const source = build(SOURCE, ual(SOURCE));
      const target = build(TARGET, twist);
      const clip = clipOf(source, [turns, turns]);
      const [out] = retargetClips({ root: source.root, clips: [clip] }, target);
      const a = pose(source, clip, 0.2);
      const b = pose(target, out, 0.2);
      for (const [from, to] of [['upperarm_l', 'lowerarm_l'], ['lowerarm_l', 'hand_l'], ['hand_l', 'middle_01_l'], ['index_02_l', 'index_03_l'], ['upperarm_r', 'lowerarm_r'], ['spine_01', 'spine_02']]) {
        expect(dir(a, from, to).angleTo(dir(b, from, to)), `${from} → ${to}`).toBeLessThan(0.01);
      }
    }
  });

  it('turns a target whose rest pose is an A-pose onto a T-pose clip', () => {
    const drooped: Joints = { ...TARGET };
    // Lower the left arm 40° about the shoulder.
    const shoulder = TARGET.upperarm_l;
    const angle = -0.7;
    for (const name of Object.keys(TARGET).filter((n) => n.endsWith('_l') && /arm|hand|index|middle|ring|pinky/.test(n))) {
      const [parent, x, y, z] = TARGET[name];
      const dx = x - shoulder[1];
      const dy = y - shoulder[2];
      drooped[name] = [parent, shoulder[1] + dx * Math.cos(angle) - dy * Math.sin(angle), shoulder[2] + dx * Math.sin(angle) + dy * Math.cos(angle), z];
    }
    const source = build(SOURCE, ual(SOURCE));
    const target = build(drooped, scrambled);
    const [clip] = retargetClips({ root: source.root, clips: [clipOf(source, [{}, {}])] }, target);
    const at = pose(target, clip, 0.1);
    expect(dir(at, 'upperarm_l', 'lowerarm_l').x).toBeGreaterThan(0.999);
    // The middle finger starts a little forward of the wrist at rest too.
    expect(Math.abs(dir(at, 'hand_l', 'middle_01_l').y)).toBeLessThan(0.01);
  });

  it('puts soles on the ground at the clip’s height, heels and shorter legs included', () => {
    const crouch = {
      thigh_l: new THREE.Euler(-0.9, 0, 0),
      calf_l: new THREE.Euler(0.8, 0, 0),
      thigh_r: new THREE.Euler(-0.9, 0, 0),
      calf_r: new THREE.Euler(0.8, 0, 0),
    };
    // Feet flat: undo the leg's turn at the ankle.
    const flat = { ...crouch, foot_l: new THREE.Euler(0.1, 0, 0), foot_r: new THREE.Euler(0.1, 0, 0) };
    const source = build(SOURCE, ual(SOURCE));
    const probe = pose(source, clipOf(source, [flat, flat]), 0);
    const sink = probe('foot_l').y - 0.09;
    source.nodes.forEach((node) => node.updateMatrix());
    const fresh = build(SOURCE, ual(SOURCE));
    const drop = new THREE.Vector3(0, -sink, 0);
    const clip = clipOf(fresh, [flat, flat], [drop, drop]);
    const target = build(TARGET, scrambled);
    const [out] = retargetClips({ root: fresh.root, clips: [clip] }, target);
    const at = pose(target, out, 0.1);
    for (const s of ['_l', '_r']) {
      expect(at(`foot${s}`).y).toBeCloseTo(TARGET[`foot${s}`][2], 2);
      expect(at(`ball${s}`).y).toBeCloseTo(TARGET[`ball${s}`][2], 2);
      // The knee still folds forward.
      expect(at(`calf${s}`).z).toBeGreaterThan(at(`thigh${s}`).z + 0.05);
    }
    // Hips drop in proportion to the legs.
    const a = pose(fresh, clip, 0.1);
    expect(TARGET.pelvis[2] - at('pelvis').y).toBeCloseTo((SOURCE.pelvis[2] - a('pelvis').y) * 0.93, 2);
  });

  it('narrows the stance without lifting the feet', () => {
    const wide = { thigh_l: new THREE.Euler(0, 0, 0.3), thigh_r: new THREE.Euler(0, 0, -0.3) };
    const feet = (stance: number): number[] => {
      const source = build(SOURCE, ual(SOURCE));
      const target = build(TARGET, identity);
      const [out] = retargetClips({ root: source.root, clips: [clipOf(source, [wide, wide])] }, { ...target, stance });
      const at = pose(target, out, 0.1);
      return [at('foot_l').x - at('foot_r').x, at('foot_l').y];
    };
    const [full, y1] = feet(1);
    const [slim, y2] = feet(0.6);
    expect(slim / full).toBeCloseTo(0.6, 1);
    expect(Math.abs(y1 - y2)).toBeLessThan(0.03);
  });

  it('gives each hero a bearing of their own, feet on the ground (#132)', () => {
    const still = (hero: keyof typeof MANNERS, name: string): ((bone: string) => THREE.Vector3) => {
      const source = build(SOURCE, ual(SOURCE));
      const target = build(TARGET, identity);
      const clip = clipOf(source, [{}, {}]);
      clip.name = 'Idle_Loop';
      const out = retargetClips({ root: source.root, clips: [clip] }, { ...target, manner: MANNERS[hero] });
      return pose(target, out.find((c) => c.name === name) as THREE.AnimationClip, 0.1);
    };
    const her = still('seraphine', 'Idle_Loop');
    const him = still('elian', 'Idle_Loop');
    const width = (at: (b: string) => THREE.Vector3): number => at('foot_l').x - at('foot_r').x;
    // He stands broader than she does, but with his feet under him (#149).
    expect(width(him)).toBeGreaterThan(width(her) * 1.5);
    expect(width(him)).toBeLessThan(0.26);
    // Straight legs: no knee bows out past its hip and foot.
    for (const s of ['_l', '_r']) {
      const [hip, knee, foot] = ['thigh', 'calf', 'foot'].map((b) => him(`${b}${s}`));
      expect(Math.abs(knee.x)).toBeLessThan(Math.max(Math.abs(hip.x), Math.abs(foot.x)) + 0.02);
      expect(hip.distanceTo(foot)).toBeGreaterThan((hip.distanceTo(knee) + knee.distanceTo(foot)) * 0.97);
    }
    // Both stand straight: the weight between the feet, hips and shoulders level, the head over them (owner, 2026-12-25).
    for (const at of [her, him]) {
      expect(Math.abs(at('pelvis').x)).toBeLessThan(0.01);
      expect(Math.abs(at('thigh_r').y - at('thigh_l').y)).toBeLessThan(0.006);
      expect(Math.abs(at('upperarm_r').y - at('upperarm_l').y)).toBeLessThan(0.01);
      expect(Math.hypot(at('Head').x - at('pelvis').x, at('Head').z - at('pelvis').z)).toBeLessThan(0.04);
      expect(Math.abs(at('foot_l').z - at('foot_r').z)).toBeLessThan(0.01);
      for (const s of ['_l', '_r']) expect(at(`foot${s}`).y).toBeCloseTo(TARGET[`foot${s}`][2], 1);
    }
    // At rest the arms hang beside them, nearly at full length, alike on both sides.
    for (const at of [still('seraphine', 'Idle_Rest'), still('elian', 'Idle_Rest')]) {
      for (const s of ['_l', '_r']) {
        const [upper, lower, hand] = ['upperarm', 'lowerarm', 'hand'].map((b) => at(`${b}${s}`));
        expect(upper.y - hand.y).toBeGreaterThan((upper.distanceTo(lower) + lower.distanceTo(hand)) * 0.92);
        expect(Math.abs(hand.x)).toBeGreaterThan(Math.abs(upper.x));
      }
      expect(Math.abs(at('hand_l').x + at('hand_r').x)).toBeLessThan(0.02);
    }
  });

  it('aligns only bones both skeletons have', () => {
    const source = build(SOURCE, ual(SOURCE));
    const target = build(TARGET, identity);
    target.nodes.set('tail', new THREE.Object3D());
    const constants = alignment(captureRest(source.root, source.nodes), captureRest(target.root, target.nodes));
    expect(constants.has('tail')).toBe(false);
    expect(constants.has('hand_l')).toBe(true);
  });

  it('maps VRM humanoids to UAL names, with one to three spine bones', () => {
    const node = (names: string[]) => (name: string) => (names.includes(name) ? Object.assign(new THREE.Object3D(), { name }) : null);
    const full = mapHumanoid(node(['hips', 'spine', 'chest', 'upperChest', 'leftHand', 'leftThumbMetacarpal', 'rightLittleDistal', 'leftToes']));
    expect(full.get('spine_03')?.name).toBe('upperChest');
    expect(full.get('hand_l')?.name).toBe('leftHand');
    expect(full.get('thumb_01_l')?.name).toBe('leftThumbMetacarpal');
    expect(full.get('pinky_03_r')?.name).toBe('rightLittleDistal');
    expect(full.get('ball_l')?.name).toBe('leftToes');
    const two = mapHumanoid(node(['spine', 'chest']));
    expect([two.get('spine_01')?.name, two.get('spine_02'), two.get('spine_03')?.name]).toEqual(['spine', undefined, 'chest']);
    expect(mapHumanoid(node(['spine'])).get('spine_03')?.name).toBe('spine');
  });
});
