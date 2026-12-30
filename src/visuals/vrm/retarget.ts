/**
 * Clip retargeting onto a VRM humanoid (#75). Pure: skeletons in, clips out.
 *
 * Both skeletons share bone names (see `humanoid.ts`) but not rest poses,
 * local axes or proportions. For each bone the source's world rotation is
 * carried over as a change from its rest pose, after turning the target's
 * rest limb onto the source's (`alignment`), so an arm that points somewhere
 * in the clip points there on the VRM whatever its rest pose was.
 *
 * Legs are then solved again so the feet land where the clip puts them: the
 * hips travel scaled by leg length, the ankles follow the scaled source
 * ankles, and the lowest point of each sole keeps the clip's height. That
 * takes care of different thigh/shin ratios, heels and foot sizes, and costs
 * nothing at runtime: it happens once, at load.
 */
import * as THREE from 'three';
import { PoseFrame, type Manner } from './manner';

export interface RestBone {
  /** Rest position and rotation in character space (feet at y 0, facing +Z). */
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
}

export type RestPose = ReadonlyMap<string, RestBone>;

/** Samples per second of the baked clips (the source library is keyed at 30). */
const RATE = 30;
/** Keep knees a hair short of straight, so they never pop. */
const MAX_REACH = 0.9985;

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** Read the current pose of named nodes as a rest pose, in `root`'s space. */
export function captureRest(root: THREE.Object3D, nodes: ReadonlyMap<string, THREE.Object3D>): Map<string, RestBone> {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const out = new Map<string, RestBone>();
  for (const [name, node] of nodes) {
    out.set(name, {
      position: node.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse),
      rotation: node.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQ),
    });
  }
  return out;
}

/** Orientation whose X runs along `primary` and whose Y leans toward `secondary`. */
export function frame(primary: THREE.Vector3, secondary: THREE.Vector3, out = new THREE.Quaternion()): THREE.Quaternion {
  _x.copy(primary).normalize();
  _y.copy(secondary).addScaledVector(_x, -secondary.dot(_x));
  if (_y.lengthSq() < 1e-8) {
    _y.set(Math.abs(_x.y) < 0.9 ? 0 : 1, Math.abs(_x.y) < 0.9 ? 1 : 0, 0);
    _y.addScaledVector(_x, -_y.dot(_x));
  }
  _y.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** Next joint down each limb: the direction a bone points. */
function childOf(name: string): string | null {
  const side = name.slice(-2);
  const base = name.slice(0, -2);
  const next: Record<string, string> = { upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', thigh: 'calf', calf: 'foot' };
  if (next[base]) return `${next[base]}${side}`;
  const finger = /^(thumb|index|middle|ring|pinky)_0([12])$/.exec(base);
  return finger ? `${finger[1]}_0${Number(finger[2]) + 1}${side}` : null;
}

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);
/** −1..1, without corners. */
const soft = (x: number): number => x / Math.sqrt(1 + x * x);

/** Back of the hand → palm axis pair for a side: across the knuckles, and the palm normal. */
function handAxes(rest: RestPose, side: string): { across: THREE.Vector3; normal: THREE.Vector3 } | null {
  const hand = rest.get(`hand${side}`);
  const middle = rest.get(`middle_01${side}`);
  const index = rest.get(`index_01${side}`);
  const pinky = rest.get(`pinky_01${side}`);
  if (!hand || !middle || !index || !pinky) return null;
  const across = index.position.clone().sub(pinky.position);
  const along = middle.position.clone().sub(hand.position);
  return { across, normal: new THREE.Vector3().crossVectors(along, across).normalize() };
}

/**
 * A bone's anatomical frame at rest: along the limb, with the bend direction
 * as the second axis. Null when the bone carries its rotation over as is
 * (spine, head, shoulders, feet: both rest poses stand upright).
 */
function limbFrame(rest: RestPose, name: string, source: boolean): THREE.Quaternion | null {
  const bone = rest.get(name);
  if (!bone) return null;
  const side = name.slice(-2);
  let child = childOf(name);
  // A last finger joint points where the one before it does.
  let from = bone;
  const tip = /^(thumb|index|middle|ring|pinky)_03(_[lr])$/.exec(name);
  if (tip) {
    child = name;
    from = rest.get(`${tip[1]}_02${tip[2]}`) ?? bone;
  }
  const to = child ? rest.get(child) : undefined;
  if (!to || to === from) return null;
  const along = to.position.clone().sub(from.position);
  if (along.lengthSq() < 1e-10) return null;
  if (/^(thigh|calf)/.test(name)) return frame(along, FORWARD);
  if (/^(upperarm|lowerarm)/.test(name)) {
    // Elbows bend forward from a T-pose. UAL's own rest twists the arm a
    // little; its hinge is the bone's local X, so it bends along local +Z.
    return frame(along, source ? _v.set(0, 0, 1).applyQuaternion(bone.rotation) : FORWARD);
  }
  const axes = handAxes(rest, side);
  if (!axes) return null;
  return frame(along, name.startsWith('hand') ? axes.across : axes.normal);
}

/**
 * Per bone, the constant C with `targetWorld(t) = sourceWorld(t) · C`:
 * C = sourceRest⁻¹ · (sourceFrame · targetFrame⁻¹) · targetRest.
 */
export function alignment(source: RestPose, target: RestPose): Map<string, THREE.Quaternion> {
  const out = new Map<string, THREE.Quaternion>();
  for (const [name, bone] of target) {
    const from = source.get(name);
    if (!from) continue;
    const constant = from.rotation.clone().invert();
    const a = limbFrame(source, name, true);
    const b = limbFrame(target, name, false);
    if (a && b) constant.multiply(a).multiply(b.invert());
    out.set(name, constant.multiply(bone.rotation).normalize());
  }
  return out;
}

interface SourceNode {
  name: string;
  parent: number;
  restP: THREE.Vector3;
  restQ: THREE.Quaternion;
  worldP: THREE.Vector3;
  worldQ: THREE.Quaternion;
  positions: THREE.Interpolant | null;
  rotations: THREE.Interpolant | null;
}

/** Flattened source skeleton, parents first; samples clips without touching the scene. */
class SourceSampler {
  readonly nodes: SourceNode[] = [];
  private readonly index = new Map<string, number>();

  constructor(root: THREE.Object3D) {
    const visit = (object: THREE.Object3D, parent: number): void => {
      const at = this.nodes.length;
      this.index.set(object.name, at);
      this.nodes.push({
        name: object.name,
        parent,
        restP: object.position.clone(),
        restQ: object.quaternion.clone(),
        worldP: new THREE.Vector3(),
        worldQ: new THREE.Quaternion(),
        positions: null,
        rotations: null,
      });
      for (const child of object.children) visit(child, at);
    };
    for (const child of root.children) visit(child, -1);
  }

  bind(clip: THREE.AnimationClip | null): void {
    for (const node of this.nodes) {
      node.positions = null;
      node.rotations = null;
    }
    for (const track of clip?.tracks ?? []) {
      const [name, property] = track.name.split('.');
      const node = this.nodes[this.index.get(name) ?? -1];
      if (!node) continue;
      const interpolant = (track as unknown as { createInterpolant(result?: Float32Array): THREE.Interpolant }).createInterpolant();
      if (property === 'position') node.positions = interpolant;
      else if (property === 'quaternion') node.rotations = interpolant;
    }
  }

  evaluate(time: number): void {
    for (const node of this.nodes) {
      const p = node.positions?.evaluate(time) as ArrayLike<number> | undefined;
      const r = node.rotations?.evaluate(time) as ArrayLike<number> | undefined;
      if (p) node.worldP.set(p[0], p[1], p[2]);
      else node.worldP.copy(node.restP);
      if (r) node.worldQ.set(r[0], r[1], r[2], r[3]).normalize();
      else node.worldQ.copy(node.restQ);
      if (node.parent < 0) continue;
      const parent = this.nodes[node.parent];
      node.worldP.applyQuaternion(parent.worldQ).add(parent.worldP);
      node.worldQ.premultiply(parent.worldQ);
    }
  }

  get(name: string): SourceNode | null {
    return this.nodes[this.index.get(name) ?? -1] ?? null;
  }

  rest(): Map<string, RestBone> {
    this.bind(null);
    this.evaluate(0);
    return new Map(this.nodes.map((n) => [n.name, { position: n.worldP.clone(), rotation: n.worldQ.clone() }]));
  }
}

/** Contact points of one foot at rest, in the ankle's and the toes' rest frames. */
interface Sole {
  heel: THREE.Vector3;
  ball: THREE.Vector3;
  toe: THREE.Vector3;
}

function soleOf(rest: RestPose, side: string): Sole | null {
  const foot = rest.get(`foot${side}`);
  if (!foot) return null;
  const ball = rest.get(`ball${side}`);
  const at = (p: THREE.Vector3, x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x - p.x, y - p.y, z - p.z);
  const front = ball?.position ?? foot.position.clone().add(_v.set(0, 0, 0.12));
  const length = Math.max(0.06, front.z - foot.position.z);
  // Character-space offsets; they turn with the change from rest.
  return {
    heel: at(foot.position, foot.position.x, 0, foot.position.z - length * 0.35),
    ball: at(foot.position, front.x, 0, front.z),
    toe: at(front, front.x, 0, front.z + length * 0.45),
  };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ahead = new THREE.Vector3();
const _out = new THREE.Vector3();
/** Furthest a knee may point across the body, radians. */
const INWARD = 0.3;
const _turn = new THREE.Quaternion();

/** Height of the lowest sole point given the ankle position and the foot/toe turns from rest. */
function soleHeight(sole: Sole, ankle: THREE.Vector3, turn: THREE.Quaternion, toeTurn: THREE.Quaternion): number {
  const heel = _a.copy(sole.heel).applyQuaternion(turn).y;
  const ball = _b.copy(sole.ball).applyQuaternion(turn).y;
  // The toe offset hangs from the ball joint, which sits above the ball's contact point.
  const joint = _c.copy(sole.ball).setY(sole.ball.y - sole.toe.y).applyQuaternion(turn).y;
  const toe = joint + _a.copy(sole.toe).applyQuaternion(toeTurn).y;
  return ankle.y + Math.min(heel, ball, toe);
}

/** Clips made for one hero (`takes`): never played under their own name. */
const OWN_CLIP = /_(Her|Him)$/;

export interface RetargetSource {
  /** Root of the clip file's own skeleton. */
  root: THREE.Object3D;
  clips: readonly THREE.AnimationClip[];
}

export interface RetargetTarget {
  /** Character root: feet at its origin, facing +Z. */
  root: THREE.Object3D;
  /** UAL name → node, in rest pose. */
  nodes: ReadonlyMap<string, THREE.Object3D>;
  /** Stance width: how far the feet stand from the hips' centre line, against the clip's (1). */
  stance?: number;
  /** #132: the hero's own bearing, put into every frame. */
  manner?: Manner;
}

/** Bake every clip onto the target's own bones. Track names use the UAL bone names. */
export function retargetClips(source: RetargetSource, target: RetargetTarget): THREE.AnimationClip[] {
  const sampler = new SourceSampler(source.root);
  const from = sampler.rest();
  const to = captureRest(target.root, target.nodes);
  const constants = alignment(from, to);
  const names = [...target.nodes.keys()].filter((name) => constants.has(name));

  // Each bone's local rotation needs its parent's animated world rotation:
  // the nearest mapped ancestor's, times the fixed offset between them.
  const byNode = new Map<THREE.Object3D, string>();
  for (const name of names) byNode.set(target.nodes.get(name) as THREE.Object3D, name);
  const rootQ = target.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const parents = new Map<string, { name: string | null; offset: THREE.Quaternion }>();
  for (const name of names) {
    const node = target.nodes.get(name) as THREE.Object3D;
    const parent = node.parent as THREE.Object3D;
    let ancestor: THREE.Object3D | null = parent;
    while (ancestor && ancestor !== target.root && !byNode.has(ancestor)) ancestor = ancestor.parent;
    const mapped = ancestor ? (byNode.get(ancestor) ?? null) : null;
    const parentRest = parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQ);
    const offset = mapped ? (to.get(mapped) as RestBone).rotation.clone().invert().multiply(parentRest) : parentRest;
    parents.set(name, { name: mapped, offset });
  }

  const length = (rest: RestPose, side: string): number => {
    const [hip, knee, ankle] = ['thigh', 'calf', 'foot'].map((b) => rest.get(`${b}${side}`)?.position);
    return hip && knee && ankle ? hip.distanceTo(knee) + knee.distanceTo(ankle) : 0;
  };
  const scale = length(from, '_l') > 0 && length(to, '_l') > 0 ? length(to, '_l') / length(from, '_l') : 1;
  const pelvis = target.nodes.get('pelvis');
  const pelvisFrom = from.get('pelvis')?.position ?? new THREE.Vector3();
  const pelvisTo = to.get('pelvis')?.position ?? new THREE.Vector3();
  const pelvisSpace = new THREE.Matrix4();
  if (pelvis?.parent) pelvisSpace.copy(pelvis.parent.matrixWorld).invert().multiply(target.root.matrixWorld);
  const legs = (['_l', '_r'] as const).flatMap((side) => {
    const soleFrom = soleOf(from, side);
    const soleTo = soleOf(to, side);
    const has = ['thigh', 'calf', 'foot'].every((b) => constants.has(`${b}${side}`));
    if (!soleFrom || !soleTo || !has) return [];
    const at = (rest: RestPose, b: string): RestBone => rest.get(`${b}${side}`) as RestBone;
    return [
      {
        side,
        goal: new THREE.Vector3(),
        /** Standing straight: the knee gives forward, not in toward the other. */
        ahead: false,
        yaw: 0,
        soleFrom,
        soleTo,
        hip: at(to, 'thigh').position.clone().sub(pelvisTo),
        shin: at(to, 'calf').position.clone().sub(at(to, 'thigh').position),
        ankle: at(to, 'foot').position.clone().sub(at(to, 'calf').position),
        footFrom: at(from, 'foot'),
        footTo: at(to, 'foot'),
        ballFrom: from.get(`ball${side}`),
      },
    ];
  });

  const world = new Map<string, THREE.Quaternion>(names.map((name) => [name, new THREE.Quaternion()]));
  const pelvisAt = new THREE.Vector3();
  const ankleAt = new THREE.Vector3();
  const footTurn = new THREE.Quaternion();
  const toeTurn = new THREE.Quaternion();

  const manner = target.manner;
  const held = manner ? new PoseFrame(world, to) : null;
  // A clip of the hero's own takes the place, and the name, of the shared one.
  const byName = new Map(source.clips.map((clip) => [clip.name, clip]));
  const jobs = source.clips.filter((c) => !OWN_CLIP.test(c.name)).map((shared) => {
    const clip = byName.get(manner?.takes[shared.name]?.from ?? '') ?? shared;
    return { clip, name: shared.name, duration: manner?.takes[shared.name]?.seconds ?? clip.duration };
  });
  for (const [name, { from: base, seconds }] of Object.entries(manner?.extra ?? {})) {
    const clip = source.clips.find((c) => c.name === base);
    if (clip) jobs.push({ clip, name, duration: seconds ?? clip.duration });
  }

  return jobs.map(({ clip, name: clipName, duration }) => {
    sampler.bind(clip);
    const count = Math.max(2, Math.round(duration * RATE) + 1);
    const times = Float32Array.from({ length: count }, (_, i) => (i / (count - 1)) * duration);
    const values = new Map(names.map((name) => [name, new Float32Array(count * 4)]));
    const travel = new Float32Array(count * 3);
    const longer = manner?.takes[clipName]?.stride ?? 1;

    for (let f = 0; f < count; f++) {
      // A clip longer than its source runs it slower, so it still closes its loop.
      sampler.evaluate((times[f] * clip.duration) / duration);
      for (const name of names) {
        const node = sampler.get(name) as SourceNode;
        (world.get(name) as THREE.Quaternion).copy(node.worldQ).multiply(constants.get(name) as THREE.Quaternion);
      }
      const pelvisNode = sampler.get('pelvis');
      if (pelvisNode) pelvisAt.copy(pelvisNode.worldP).sub(pelvisFrom).multiplyScalar(scale).add(pelvisTo);
      const centre = pelvisAt.x;
      if (held && manner) {
        held.begin(clipName, times[f], duration);
        held.much = clip.name === clipName ? 1 : (manner.takes[clipName]?.much ?? 1);
        held.pelvis.copy(pelvisAt);
        const [l, r] = ['foot_l', 'foot_r'].map((name) => sampler.get(name)?.worldP);
        if (l && r) {
          held.load = soft((r.y - l.y) / 0.07);
          held.lead = soft((l.z - r.z) / 0.3);
        }
        manner.pose(held);
        pelvisAt.copy(held.pelvis);
      }

      for (const leg of legs) {
        const thigh = world.get(`thigh${leg.side}`) as THREE.Quaternion;
        const calf = world.get(`calf${leg.side}`) as THREE.Quaternion;
        const footNode = sampler.get(`foot${leg.side}`) as SourceNode;
        // Where the clip puts this foot, scaled to these legs.
        footTurn.copy(footNode.worldQ).multiply(_turn.copy(leg.footFrom.rotation).invert());
        const own = held?.feet[leg.side === '_l' ? 'l' : 'r'];
        const ballNode = sampler.get(`ball${leg.side}`);
        if (own?.flat) {
          footTurn.identity();
          toeTurn.identity();
          for (const [bone, q] of [['thigh', thigh], ['calf', calf], ['foot', world.get(`foot${leg.side}`)], ['ball', world.get(`ball${leg.side}`)]] as const) {
            const still = to.get(`${bone}${leg.side}`);
            if (still) q?.copy(still.rotation);
          }
        } else if (ballNode && leg.ballFrom) toeTurn.copy(ballNode.worldQ).multiply(_turn.copy(leg.ballFrom.rotation).invert());
        else toeTurn.copy(footTurn);
        if (own && own.calm > 0) {
          // Only off the ground: the heel still rises before the toes let go.
          const free = Math.min(1, Math.max(0, (soleHeight(leg.soleFrom, footNode.worldP, footTurn, toeTurn) * scale - 0.01) / 0.05)) * own.calm;
          for (const [bone, turn] of [['foot', footTurn], ['ball', toeTurn]] as const) {
            const q = world.get(`${bone}${leg.side}`);
            _c.copy(FORWARD).applyQuaternion(turn);
            _turn.setFromAxisAngle(SIDE, Math.atan2(_c.y, Math.hypot(_c.x, _c.z)) * free);
            turn.premultiply(_turn);
            q?.premultiply(_turn);
          }
        }
        const height = own?.flat ? 0 : soleHeight(leg.soleFrom, footNode.worldP, footTurn, toeTurn) * scale * (own?.lift ?? 1);
        ankleAt.copy(footNode.worldP).sub(leg.footFrom.position).multiplyScalar(scale).add(leg.footTo.position);
        ankleAt.x = centre + (ankleAt.x - centre) * (held ? held.stance : (target.stance ?? 1));
        ankleAt.z = pelvisAt.z + (ankleAt.z - pelvisAt.z) * longer;
        if (own) {
          if (own.at) {
            ankleAt.x = own.hang === null ? own.at[0] : pelvisAt.x + own.at[0];
            ankleAt.z = own.hang === null ? own.at[1] : pelvisAt.z + own.at[1];
          }
          ankleAt.z += own.dz;
          const s = leg.side === '_l' ? 1 : -1;
          if (own.hang !== null) {
            // Off the ground the leg is the hero's own: it hangs from the hip, the knee forward.
            const at = (bone: string): RestBone => to.get(`${bone}${leg.side}`) as RestBone;
            ankleAt.y = pelvisAt.y + leg.hip.y - own.hang * (leg.shin.length() + leg.ankle.length());
            thigh.setFromAxisAngle(SIDE, -0.5).multiply(at('thigh').rotation);
            calf.setFromAxisAngle(SIDE, 0.3).multiply(at('calf').rotation);
            _turn.setFromAxisAngle(SIDE, own.point);
            world.get(`foot${leg.side}`)?.copy(at('foot').rotation).premultiply(_turn);
            world.get(`ball${leg.side}`)?.copy((to.get(`ball${leg.side}`) ?? at('foot')).rotation).premultiply(_turn);
          }
          _turn.setFromAxisAngle(UP, s * own.knee);
          thigh.premultiply(_turn);
          calf.premultiply(_turn);
          _turn.setFromAxisAngle(UP, s * own.out);
          world.get(`foot${leg.side}`)?.premultiply(_turn);
          world.get(`ball${leg.side}`)?.premultiply(_turn);
        }
        ankleAt.y += height - soleHeight(leg.soleTo, ankleAt, footTurn, toeTurn);
        if (own) ankleAt.y += own.dy;
        leg.goal.copy(ankleAt);
        leg.ahead = own?.flat ?? false;
        leg.yaw = own ? (leg.side === '_l' ? own.knee : -own.knee) : 0;
      }
      const hips = world.get('pelvis') as THREE.Quaternion;
      const hipsRest = (to.get('pelvis') as RestBone).rotation;
      // A bearing may ask more of a leg than its length: the hips give way, not the soles.
      if (held) {
        let drop = 0;
        for (const leg of legs) {
          _a.copy(leg.hip).applyQuaternion(_turn.copy(hipsRest).invert().premultiply(hips)).add(pelvisAt).sub(leg.goal);
          const most = (leg.shin.length() + leg.ankle.length()) * MAX_REACH;
          const flat = _a.x * _a.x + _a.z * _a.z;
          if (flat < most * most) drop = Math.max(drop, _a.y - Math.sqrt(most * most - flat));
        }
        pelvisAt.y -= Math.min(drop, 0.12);
      }
      for (const leg of legs) solveLeg(leg, pelvisAt, hips, hipsRest, world.get(`thigh${leg.side}`) as THREE.Quaternion, world.get(`calf${leg.side}`) as THREE.Quaternion, to, leg.goal, manner?.knees ?? 0.5);

      for (const name of names) {
        const parent = parents.get(name) as { name: string | null; offset: THREE.Quaternion };
        _q.copy(parent.offset);
        if (parent.name) _q.premultiply(world.get(parent.name) as THREE.Quaternion);
        _q.invert().multiply(world.get(name) as THREE.Quaternion).normalize();
        _q.toArray(values.get(name) as Float32Array, f * 4);
      }
      _v.copy(pelvisAt).applyMatrix4(pelvisSpace).toArray(travel, f * 3);
    }

    const tracks: THREE.KeyframeTrack[] = names.map(
      (name) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values.get(name) as Float32Array),
    );
    if (pelvis) tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, travel));
    return new THREE.AnimationClip(clipName, duration, tracks);
  });
}

/** Turn `thigh` and `calf` (world) so the ankle reaches `goal`; the knee keeps the clip's bend plane. */
function solveLeg(
  leg: { side: string; hip: THREE.Vector3; shin: THREE.Vector3; ankle: THREE.Vector3; ahead: boolean; yaw: number },
  pelvisAt: THREE.Vector3,
  pelvisQ: THREE.Quaternion,
  pelvisRest: THREE.Quaternion,
  thigh: THREE.Quaternion,
  calf: THREE.Quaternion,
  rest: RestPose,
  goal: THREE.Vector3,
  open: number,
): void {
  const thighRest = (rest.get(`thigh${leg.side}`) as RestBone).rotation;
  const calfRest = (rest.get(`calf${leg.side}`) as RestBone).rotation;
  const hip = _a.copy(leg.hip).applyQuaternion(_turn.copy(pelvisRest).invert().premultiply(pelvisQ)).add(pelvisAt);
  const toKnee = _b.copy(leg.shin).applyQuaternion(_turn.copy(thighRest).invert().premultiply(thigh));
  const toAnkle = _c.copy(leg.ankle).applyQuaternion(_turn.copy(calfRest).invert().premultiply(calf));
  const l1 = toKnee.length();
  const l2 = toAnkle.length();
  _axis.subVectors(goal, hip);
  const d = THREE.MathUtils.clamp(_axis.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * MAX_REACH);
  _axis.normalize();
  _bend.copy(leg.ahead ? _z.set(Math.sin(leg.yaw), 0, Math.cos(leg.yaw)) : toKnee);
  _bend.addScaledVector(_axis, -_bend.dot(_axis));
  // A straight leg has no bend of its own: the shin says which way it folds.
  if (_bend.lengthSq() < 1e-6) _bend.copy(toAnkle).negate().addScaledVector(_axis, toAnkle.dot(_axis));
  if (_bend.lengthSq() < 1e-8) _bend.copy(FORWARD).addScaledVector(_axis, -FORWARD.dot(_axis));
  _bend.normalize();
  // Knees point where the body faces: past `open` to the outside they are brought back, or the legs make a diamond.
  _ahead.copy(FORWARD).applyQuaternion(_turn.copy(pelvisRest).invert().premultiply(pelvisQ));
  _ahead.addScaledVector(_axis, -_ahead.dot(_axis));
  if (_ahead.lengthSq() > 0.05) {
    _ahead.normalize();
    const outward = leg.side === '_l' ? -1 : 1;
    const angle = Math.atan2(_out.crossVectors(_ahead, _bend).dot(_axis), _ahead.dot(_bend)) * outward;
    const most = angle > open ? open + (angle - open) * 0.12 : angle < -INWARD ? -INWARD : angle;
    if (most !== angle) _bend.copy(_ahead).applyAxisAngle(_axis, most * outward);
  }
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  _knee.copy(_axis).multiplyScalar(along).addScaledVector(_bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
  thigh.premultiply(_turn.setFromUnitVectors(_x.copy(toKnee).normalize(), _y.copy(_knee).normalize()));
  _z.copy(_axis).multiplyScalar(d).sub(_knee).normalize();
  calf.premultiply(_turn.setFromUnitVectors(_x.copy(toAnkle).normalize(), _z));
}
