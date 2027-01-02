import * as THREE from 'three';
import { armourMaterial, SCENE_LIGHT, type ArmourMaps } from './armourLook';
import { Drape } from './drape';

/** Metres to a pixel of the sheets (`PX` in forge.py). */
const PX = 0.00233;
/** The suit's own joints, in the sheet's pixels: the same table, in the same order, as assets-src/blender/armour/bind.py. */
const CENTRE = { hips: [0, 355, 1092], spine: [0, 308, 1089], chest: [0, 268, 1088], upperChest: [0, 222, 1092], neck: [0, 133, 1102], head: [0, 97, 1096] } as const;
const LEFT = {
  Shoulder: [12, 148, 1104], UpperArm: [79, 166, 1119], LowerArm: [118, 300, 1116], Hand: [146, 402, 1083],
  ThumbMetacarpal: [143, 411, 1063], ThumbProximal: [134, 430, 1054], ThumbDistal: [131, 447, 1051],
  IndexProximal: [155, 444.5, 1057], IndexIntermediate: [152, 463.5, 1054.5], IndexDistal: [144, 477, 1053],
  MiddleProximal: [155, 444.5, 1067.5], MiddleIntermediate: [152, 465.5, 1066.5], MiddleDistal: [144, 481, 1066],
  RingProximal: [155, 444.5, 1078], RingIntermediate: [152, 464.5, 1078.5], RingDistal: [144, 479, 1079],
  LittleProximal: [155, 444.5, 1088], LittleIntermediate: [152, 461, 1090], LittleDistal: [144, 473, 1091],
  UpperLeg: [42, 372, 1090], LowerLeg: [60, 568, 1092], Foot: [75, 772, 1106], Toes: [88, 812, 1050],
} as const;
/** The joint a bone runs to. Trunk, neck, head and feet stand as they were modelled and are not turned. */
const RUNS: Readonly<Record<string, string>> = {
  hips: 'spine', spine: 'chest', chest: 'upperChest', upperChest: 'neck', neck: 'head', Shoulder: 'UpperArm', UpperArm: 'LowerArm', LowerArm: 'Hand', Hand: 'MiddleProximal',
  ThumbMetacarpal: 'ThumbProximal', ThumbProximal: 'ThumbDistal', UpperLeg: 'LowerLeg', LowerLeg: 'Foot',
  ...Object.fromEntries(['Index', 'Middle', 'Ring', 'Little'].flatMap((f) => [[`${f}Proximal`, `${f}Intermediate`], [`${f}Intermediate`, `${f}Distal`]])),
};

interface Joint { name: string; at: THREE.Vector3; to: string | null; limb: boolean }
const metres = ([d, y, s]: readonly number[], side = 1): THREE.Vector3 => new THREE.Vector3(d * side * PX, (830 - y) * PX, (1096 - s) * PX);
/** In the order of the files' bone numbers. */
const JOINTS: readonly Joint[] = [
  ...Object.entries(CENTRE).map(([name, at]) => ({ name, at: metres(at), to: RUNS[name] ?? null, limb: false })),
  ...(['left', 'right'] as const).flatMap((side) => Object.entries(LEFT).map(([part, at]) => ({ name: side + part, at: metres(at, side === 'left' ? 1 : -1), to: RUNS[part] ? side + RUNS[part] : null, limb: true }))),
];
export const ARMOUR_BONES: readonly string[] = JOINTS.map((j) => j.name);
const HEAD = ARMOUR_BONES.indexOf('head');

/** How broad a body is against the one the suits were built over, by how far apart its shoulders are. */
const breadth = (shoulder: number): number => 1 + 0.45 * (shoulder / (LEFT.UpperArm[0] * PX) - 1);

const _q = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Where each of the suit's bones lies on a body at rest: suit space → the body's own space. A bone is turned into the body's, drawn out or
 * in along itself to its length, and made as broad as the body is: so one suit fits every build without a model of its own.
 * `rest`: the body's joints, facing +z with its left on +x.
 */
export function fit(rest: ReadonlyMap<string, THREE.Vector3>): Map<string, THREE.Matrix4> {
  const g = breadth(Math.abs(rest.get('leftUpperArm')?.x ?? LEFT.UpperArm[0] * PX));
  const suit = new Map(JOINTS.map((j) => [j.name, j]));
  const out = new Map<string, THREE.Matrix4>();
  for (const { name, at, to, limb } of JOINTS) {
    const here = rest.get(name);
    if (!here) continue;
    const target = to ? rest.get(to) : undefined;
    const m = new THREE.Matrix4();
    if (target && to) {
      _a.subVectors(suit.get(to)!.at, at);
      _b.subVectors(target, here);
      const along = THREE.MathUtils.clamp(_b.length() / _a.length(), 0.6, 1.5);
      if (limb) {
        // Stretch along the suit's own bone, then turn that into the body's.
        _a.normalize();
        _b.normalize();
        const k = along - g;
        const { x, y, z } = _a;
        m.set(g + k * x * x, k * x * y, k * x * z, 0, k * x * y, g + k * y * y, k * y * z, 0, k * x * z, k * y * z, g + k * z * z, 0, 0, 0, 0, 1);
        m.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(_q.setFromUnitVectors(_a, _b)));
      } else m.makeScale(g, along, g);
    } else {
      // Fingertips go with the joint before them.
      const before = JOINTS.find((j) => j.to === name);
      const kept = before && limb && !/Foot|Toes/.test(name) ? out.get(before.name) : undefined;
      if (kept) m.extractRotation(kept).scale(_a.setScalar(g));
      else m.makeScale(g, g, g);
    }
    m.setPosition(0, 0, 0);
    _a.copy(at).applyMatrix4(m);
    m.setPosition(here.x - _a.x, here.y - _a.y, here.z - _a.z);
    out.set(name, m);
  }
  return out;
}

/** A suit as its file brings it: bone numbers and weights, but no skin. Made once, worn by many. */
export interface SuitModel { geometry: THREE.BufferGeometry; maps: ArmourMaps; /** A cape of its own, which may be left out (the king's). */ cape: THREE.BufferGeometry | null }

/** Plain numbers in the suit's own metres, with the head's triangles last, so that the helmet can be left out. */
export function readSuit(scene: THREE.Object3D, maps: ArmourMaps): SuitModel | null {
  const found: THREE.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) found.push(o as THREE.Mesh); });
  const cape = found.find((mesh) => mesh.name === 'cape');
  const body = found.find((mesh) => mesh !== cape);
  const geometry = body && plain(body);
  return geometry ? { geometry, maps, cape: (cape && plain(cape)) ?? null } : null;
}

function plain(mesh: THREE.Mesh): THREE.BufferGeometry | null {
  const { index } = mesh.geometry;
  if (!index || !mesh.geometry.getAttribute('skinIndex')) return null;
  const from = mesh.geometry;
  const geometry = new THREE.BufferGeometry();
  const position = from.getAttribute('position');
  const metre = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) _a.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray(metre, i * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(metre, 3));
  for (const name of ['normal', 'uv', 'skinIndex', 'skinWeight']) geometry.setAttribute(name, from.getAttribute(name));
  const bone = from.getAttribute('skinIndex');
  const [body, head]: [number[], number[]] = [[], []];
  for (let i = 0; i < index.count; i += 3) (bone.getX(index.getX(i)) === HEAD ? head : body).push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  geometry.setIndex([...body, ...head]);
  geometry.userData.body = body.length;
  return geometry;
}

/** The suit on one body. `bones`: by humanoid name; `skin`: any skinned mesh of that body, whose space and rest it shares. */
export class WornSuit {
  readonly mesh: THREE.SkinnedMesh;
  /** Hangs in `mesh`, on the same bones. */
  readonly cape: THREE.SkinnedMesh | null = null;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly cloth: THREE.MeshStandardMaterial | null = null;

  constructor(readonly model: SuitModel, bones: ReadonlyMap<string, THREE.Object3D>, skin: THREE.SkinnedMesh, gain = 1.6) {
    const rests = new Map<string, THREE.Matrix4>();
    // Not `bindMatrixInverse`: three keeps the way from wherever the body stands in there.
    const home = skin.bindMatrix.clone().invert();
    for (const [name, bone] of bones) {
      const i = skin.skeleton.bones.indexOf(bone as THREE.Bone);
      if (i >= 0) rests.set(name, new THREE.Matrix4().multiplyMatrices(home, skin.skeleton.boneInverses[i].clone().invert()));
    }
    // A body of the older kind looks along -z.
    const left = new THREE.Vector3().setFromMatrixPosition(rests.get('leftUpperArm') ?? new THREE.Matrix4());
    const facing = new THREE.Matrix4().makeRotationY(left.x < 0 ? Math.PI : 0);
    const joints = new Map([...rests].map(([name, m]) => [name, new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(facing)]));
    const fitted = fit(joints);
    const order: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    for (const name of ARMOUR_BONES) {
      // A bone this body lacks: the next one up that it has.
      const has = rests.has(name) ? name : /Thumb/.test(name) ? `${name.startsWith('left') ? 'left' : 'right'}Hand` : 'hips';
      order.push(bones.get(has) as THREE.Bone);
      const on = (fitted.get(name) ?? fitted.get(has) ?? new THREE.Matrix4()).clone().premultiply(facing);
      inverses.push((rests.get(has) ?? new THREE.Matrix4()).clone().invert().multiply(on));
    }
    this.material = armourMaterial(model.maps, SCENE_LIGHT, gain);
    // The numbers are shared by all who wear it; only how much of them is drawn is one's own.
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(model.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(model.geometry.index);
    this.mesh = new THREE.SkinnedMesh(geometry, this.material);
    this.mesh.name = 'worn-suit';
    this.mesh.position.copy(skin.position);
    this.mesh.quaternion.copy(skin.quaternion);
    this.mesh.scale.copy(skin.scale);
    this.mesh.bind(new THREE.Skeleton(order, inverses), new THREE.Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    if (!model.cape) return;
    const drape = new Drape();
    this.cloth = drape.lay(armourMaterial(model.maps, SCENE_LIGHT, gain));
    this.cape = new THREE.SkinnedMesh(model.cape, this.cloth);
    const bone = (name: string): THREE.Object3D => order[ARMOUR_BONES.indexOf(name)];
    const legs = ['left', 'right'].map((side) => ({ hip: bone(`${side}UpperLeg`), knee: bone(`${side}LowerLeg`), ankle: bone(`${side}Foot`) }));
    const [hips, spine] = [bone('hips'), bone('spine')];
    this.cape.onBeforeRender = () => drape.follow(legs, hips, spine);
    this.cape.name = 'worn-cape';
    this.cape.bind(this.mesh.skeleton, new THREE.Matrix4());
    this.cape.castShadow = this.cape.receiveShadow = true;
    this.cape.frustumCulled = false;
    this.mesh.add(this.cape);
  }

  get materials(): THREE.MeshStandardMaterial[] {
    return this.cloth ? [this.material, this.cloth] : [this.material];
  }

  helmet(on: boolean): void {
    this.mesh.geometry.setDrawRange(0, on ? Infinity : (this.model.geometry.userData.body as number));
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    for (const material of this.materials) material.dispose();
  }
}

/** A suit on nobody, only to build what draws it before somebody puts it on: a bone or two, the same material. */
export function suitAhead(model: SuitModel): { group: THREE.Group; dispose: () => void } {
  const bone = new THREE.Bone();
  const material = armourMaterial(model.maps, SCENE_LIGHT, 1.6);
  const materials = [material];
  const skeleton = new THREE.Skeleton([bone], [new THREE.Matrix4()]);
  const group = new THREE.Group();
  group.add(bone);
  const hang = (geometry: THREE.BufferGeometry, look: THREE.Material): void => {
    const mesh = new THREE.SkinnedMesh(geometry, look);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  hang(model.geometry, material);
  if (model.cape) {
    materials.push(new Drape().lay(armourMaterial(model.maps, SCENE_LIGHT, 1.6)));
    hang(model.cape, materials[1]);
  }
  return { group, dispose: () => { skeleton.dispose(); for (const m of materials) m.dispose(); } };
}
