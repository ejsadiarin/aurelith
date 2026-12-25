/**
 * A wrapped skirt that opens when she runs (#149). Round the hips it hangs from
 * a ring of bones (`Sec_Fan<i>_0`, from `seraphine.py`), and each has two places:
 *
 * - standing and walking, it goes with the thigh under it, so the skirt stays shut and no knee comes through;
 * - running, it slides round to the back like a curtain and trails: her legs are free and the cloth is gathered, never stretched.
 *
 * All sums are done in the space the model was built in: front −z, her left −x.
 */
import * as THREE from 'three';
import { clamp, damp } from '../characters/ProceduralKit';

/** m/s: shut up to the first, fully open from the second. */
const SHUT = 2.6;
const OPEN = 4.6;
/** Where the two edges lie when it is open: turns from the front by her left side, radians. */
const EDGES = [THREE.MathUtils.degToRad(66), THREE.MathUtils.degToRad(298)] as const;
/** The ring's shape is fuller than a round at its corners (`FULL` in seraphine.py). */
const FULL = 0.72;
/** How far the cloth trails while it is open, and how far it stays clear of a leg that swings back. */
const TRAIL = 0.3;
const CLEAR = 0.14;
/** Gathered cloth stands a little further off the body, m. */
const EASE = 0.022;

interface Fan {
  bone: THREE.Bone;
  /** The bone's place in the built model, and from there back to its own space. */
  rest: THREE.Matrix4;
  at: THREE.Vector3;
  /** Its turn round her, shut and open. */
  shut: number;
  open: number;
  /** 1 her left leg's, 0 her right leg's. */
  left: number;
}

const _d = new THREE.Matrix4();
const _hips = new THREE.Matrix4();
const _x = new THREE.Matrix4();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _t = new THREE.Quaternion();
const _y = new THREE.Vector3(0, 1, 0);
const _ax = new THREE.Vector3(1, 0, 0);

const full = (v: number): number => Math.sign(v) * Math.abs(v) ** FULL;

export class OpenSkirt {
  private readonly legs = [new THREE.Matrix4(), new THREE.Matrix4()];
  private readonly turns = [new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly back = [0, 0];
  /** 0 shut, 1 open. */
  amount = 0;

  private constructor(
    private readonly fans: Fan[],
    private readonly hips: THREE.Object3D,
    private readonly hipsInverse: THREE.Matrix4,
    private readonly thighs: { bone: THREE.Object3D; inverse: THREE.Matrix4 }[],
    private readonly wide: number,
    private readonly deep: number,
    private readonly middle: number,
  ) {}

  static of(scene: THREE.Object3D, left: THREE.Object3D | undefined, right: THREE.Object3D | undefined): OpenSkirt | null {
    let skeleton: THREE.Skeleton | null = null;
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!skeleton && mesh.isSkinnedMesh && mesh.skeleton.bones.some((b) => /Sec_Fan\d/.test(b.name))) skeleton = mesh.skeleton;
    });
    if (!skeleton || !left || !right) return null;
    const { bones, boneInverses } = skeleton as THREE.Skeleton;
    const inverse = (bone: THREE.Object3D): THREE.Matrix4 => boneInverses[bones.indexOf(bone as THREE.Bone)];
    // By their numbers: merging the skeletons shuffles the bones, and the turns below are counted in the order they were wound.
    const order = (b: THREE.Bone): number => Number(/Sec_Fan(\d+)/.exec(b.name)?.[1]);
    const found = bones.filter((b) => /Sec_Fan\d/.test(b.name)).sort((a, b) => order(a) - order(b));
    const hips = found[0].parent as THREE.Object3D;
    if (![hips, left, right].every(inverse)) return null;
    const rests = found.map((bone) => inverse(bone).clone().invert());
    const places = rests.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
    const [zs, xs] = [places.map((p) => p.z), places.map((p) => Math.abs(p.x))];
    const [middle, deep, wide] = [(Math.min(...zs) + Math.max(...zs)) / 2, (Math.max(...zs) - Math.min(...zs)) / 2, Math.max(...xs)];
    const turn = (p: THREE.Vector3): number => {
      const [s, c] = [-p.x / wide, -(p.z - middle) / deep].map((v) => Math.sign(v) * Math.abs(v) ** (1 / FULL));
      return Math.atan2(s, c);
    };
    // In the order they were wound: from the slit on her left round the back, and past the front again.
    let last = 0;
    const shut = places.map((p) => {
      let a = turn(p);
      while (a < last - 0.5) a += Math.PI * 2;
      return (last = a);
    });
    const fans = found.map((bone, i): Fan => {
      const k = (shut[i] - shut[0]) / (shut[shut.length - 1] - shut[0]);
      const side = clamp(-places[i].x / wide / 0.9 + 0.5, 0, 1);
      return { bone, rest: rests[i], at: places[i], shut: shut[i], open: EDGES[0] + (EDGES[1] - EDGES[0]) * k, left: side * side * (3 - 2 * side) };
    });
    return new OpenSkirt(fans, hips, inverse(hips), [left, right].map((bone) => ({ bone, inverse: inverse(bone) })), wide, deep, middle);
  }

  /** After the pose is set and the world matrices are fresh, before the springs. */
  update(dt: number, speed: number): void {
    const k = clamp((speed - SHUT) / (OPEN - SHUT), 0, 1);
    this.amount = damp(this.amount, k * k * (3 - 2 * k), 7, dt);
    // The model's space, as the hips carry it now.
    _hips.multiplyMatrices(this.hips.matrixWorld, this.hipsInverse).invert();
    this.thighs.forEach(({ bone, inverse }, i) => {
      this.legs[i].multiplyMatrices(bone.matrixWorld, inverse).premultiply(_hips);
      this.legs[i].decompose(_p, this.turns[i], _s);
      _a.set(0, -1, 0).applyQuaternion(this.turns[i]);
      this.back[i] = Math.atan2(_a.z, -_a.y);
    });
    for (const fan of this.fans) {
      _a.copy(fan.at).applyMatrix4(this.legs[0]);
      _b.copy(fan.at).applyMatrix4(this.legs[1]);
      _p.lerpVectors(_b, _a, fan.left);
      _q.slerpQuaternions(this.turns[1], this.turns[0], fan.left);
      if (this.amount > 0.001) {
        _b.set(-(this.wide + EASE) * full(Math.sin(fan.open)), fan.at.y, this.middle - (this.deep + EASE) * full(Math.cos(fan.open)));
        const behind = this.back[0] * fan.left + this.back[1] * (1 - fan.left);
        const trail = clamp(Math.max(TRAIL, behind + CLEAR), 0, 1.1);
        // It hangs from the waist: what leans back also lies further back here.
        _b.z += Math.tan(Math.min(trail, 0.8)) * 0.21;
        _r.setFromAxisAngle(_ax, -trail).multiply(_t.setFromAxisAngle(_y, fan.open - fan.shut));
        _p.lerp(_b, this.amount);
        _q.slerp(_r, this.amount);
      }
      // The model's movement at this bone, put into the hips' own space.
      _x.makeTranslation(-fan.at.x, -fan.at.y, -fan.at.z);
      _d.compose(_p, _q, _one).multiply(_x).multiply(fan.rest).premultiply(this.hipsInverse);
      _d.decompose(fan.bone.position, fan.bone.quaternion, fan.bone.scale);
      fan.bone.updateMatrix();
      fan.bone.updateMatrixWorld(true);
    }
  }
}
