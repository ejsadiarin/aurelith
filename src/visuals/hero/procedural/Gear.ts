/**
 * AURELITH's procedural identity kit on the UAL skeleton (#10): staff,
 * sword and shield, bow and quiver, circlet, belt, breastplate, pauldrons,
 * the Dawnsworn skirt, and cape specs. Rigid pieces are children of bones;
 * the skirt is skinned to the pelvis and thighs so it follows the stride.
 *
 * Everything is placed in character space at bind pose (origin at the feet,
 * +Z forward, +Y up) and converted into each bone's local frame, so it fits
 * both heroes' proportions.
 */
import * as THREE from 'three';
import type { ClassId, HeroId } from '../../../game/types';
import { TAU, revolve, type Ring } from '../../characters/ProceduralKit';
import type { HeroMaterials } from '../heroMaterials';
import type { CapeSpec } from './Cape';

export interface KitContext {
  hero: HeroId;
  bones: Map<string, THREE.Bone>;
  mats: HeroMaterials;
  model: THREE.Object3D;
}

/** A held item eased toward a carry angle in character space (staff, bow, long weapons). */
export interface Upright {
  object: THREE.Object3D;
  /** Bind-pose local rotation in the hand. */
  rest: THREE.Quaternion;
  /** Upright target relative to the hero root. */
  target: THREE.Quaternion;
  /** 0..1 pull toward upright while not casting. */
  weight: number;
}

/** A kit's clothing and armour; what the hands hold is `Arms.ts` (#88). */
export interface ClassKit {
  objects: THREE.Object3D[];
  /** Spring cloths: the cape and the class accessory (#13). */
  cloths: CapeSpec[];
}

export interface ClassKits extends Record<ClassId, ClassKit> {
  palm: THREE.Object3D;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

/** World (bind-pose, character space) position of a bone. */
export function bonePos(ctx: KitContext, name: string): THREE.Vector3 {
  const bone = ctx.bones.get(name);
  return bone ? bone.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
}

/** Parent `object` to `bone` keeping a character-space pose. */
export function attach(bone: THREE.Object3D, object: THREE.Object3D, position: THREE.Vector3, quaternion = new THREE.Quaternion()): THREE.Object3D {
  bone.updateWorldMatrix(true, false);
  _m.compose(position, quaternion, _s);
  _m2.copy(bone.matrixWorld).invert().multiply(_m);
  _m2.decompose(object.position, object.quaternion, object.scale);
  bone.add(object);
  return object;
}

export interface Grip {
  bone: THREE.Bone;
  /** Character-space grip centre. */
  position: THREE.Vector3;
  /** Character-space frame: +Y through the fist (pinky → index), +Z out of the palm. */
  quaternion: THREE.Quaternion;
  /** Unit vectors in character space. */
  shaft: THREE.Vector3;
  palm: THREE.Vector3;
  fingers: THREE.Vector3;
}

/** The fist's grip frame from the hand and finger bones (bind pose). */
export function handGrip(ctx: KitContext, side: 'l' | 'r'): Grip | null {
  const hand = ctx.bones.get(`hand_${side}`);
  if (!hand) return null;
  const h = bonePos(ctx, `hand_${side}`);
  const middle = bonePos(ctx, `middle_01_${side}`);
  const index = bonePos(ctx, `index_01_${side}`);
  const pinky = bonePos(ctx, `pinky_01_${side}`);
  const fingers = middle.clone().sub(h);
  const length = fingers.length();
  fingers.normalize();
  const shaft = index.clone().sub(pinky).normalize();
  // Orthogonalize the shaft against the fingers; the palm faces down in the bind pose.
  shaft.addScaledVector(fingers, -shaft.dot(fingers)).normalize();
  const palm = new THREE.Vector3().crossVectors(fingers, shaft).normalize();
  if (palm.y > 0) palm.negate();
  const position = h.clone().addScaledVector(fingers, length * 0.62).addScaledVector(palm, 0.028);
  const x = new THREE.Vector3().crossVectors(shaft, palm).normalize();
  const basis = new THREE.Matrix4().makeBasis(x, shaft, palm);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
  return { bone: hand, position, quaternion, shaft, palm, fingers };
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

/* ------------------------------------------------------------------ */
/* Weapons                                                              */
/* ------------------------------------------------------------------ */

/** Dawnsworn staff along +Y, grip at the origin. Returns the crystal focus. */
export function buildStaff(m: HeroMaterials): { group: THREE.Group; focus: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'staff';
  const below = 0.62;
  const above = 1.02;
  const shaft = mesh(new THREE.CylinderGeometry(0.014, 0.017, below + above, 7), m.wood);
  shaft.position.y = (above - below) / 2;
  group.add(shaft);
  for (const y of [-below + 0.02, -0.07, 0.08, above - 0.02]) {
    const band = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.026, 8), m.gold);
    band.position.y = y;
    group.add(band);
  }
  // Crescent crown cradling the crystal.
  const crown = new THREE.Group();
  crown.position.y = above + 0.1;
  group.add(crown);
  const ring = mesh(new THREE.TorusGeometry(0.085, 0.009, 6, 22, Math.PI * 1.55), m.gold);
  ring.rotation.z = -Math.PI * 0.27 - Math.PI / 2;
  crown.add(ring);
  for (const side of [-1, 1]) {
    const prong = mesh(new THREE.ConeGeometry(0.012, 0.09, 5), m.goldBright);
    prong.position.set(side * 0.06, 0.07, 0);
    prong.rotation.z = -side * 0.5;
    crown.add(prong);
  }
  const collar = mesh(new THREE.ConeGeometry(0.03, 0.08, 7), m.gold);
  collar.position.y = above + 0.0;
  collar.rotation.x = Math.PI;
  group.add(collar);
  const focus = new THREE.Object3D();
  focus.name = 'staff-focus';
  focus.position.y = above + 0.1;
  group.add(focus);
  return { group, focus };
}

/** Sunblade longsword along +Y from the grip. */
export function buildSword(m: HeroMaterials): { group: THREE.Group; focus: THREE.Object3D; tip: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'sword';
  const grip = mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.2, 7), m.leather);
  group.add(grip);
  const pommel = mesh(new THREE.OctahedronGeometry(0.03, 0), m.gold);
  pommel.position.y = -0.12;
  group.add(pommel);
  const guard = mesh(new THREE.BoxGeometry(0.26, 0.03, 0.045), m.gold);
  guard.position.y = 0.11;
  group.add(guard);
  for (const side of [-1, 1]) {
    const tip = mesh(new THREE.OctahedronGeometry(0.022, 0), m.goldBright);
    tip.position.set(side * 0.14, 0.11, 0);
    group.add(tip);
  }
  const blade = new THREE.Shape();
  const half = 0.034;
  blade.moveTo(-half, 0);
  blade.lineTo(half, 0);
  blade.lineTo(half * 0.86, 0.78);
  blade.lineTo(0, 0.9);
  blade.lineTo(-half * 0.86, 0.78);
  blade.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 1 });
  bladeGeo.translate(0, 0, -0.004);
  const bladeMesh = mesh(bladeGeo, m.blade);
  bladeMesh.position.y = 0.125;
  group.add(bladeMesh);
  const fuller = mesh(new THREE.BoxGeometry(0.008, 0.6, 0.02), m.steelDark);
  fuller.position.y = 0.46;
  group.add(fuller);
  const focus = new THREE.Object3D();
  focus.name = 'sword-focus';
  focus.position.y = 0.16;
  group.add(focus);
  const tip = new THREE.Object3D();
  tip.name = 'sword-tip';
  tip.position.y = 1.0;
  group.add(tip);
  return { group, focus, tip };
}

/** Round crimson shield, face along +Z, centre at the origin. */
export function buildShield(m: HeroMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shield';
  const face = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.035, 28), m.crimson);
  face.rotation.x = Math.PI / 2;
  group.add(face);
  const rim = mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 32), m.gold);
  rim.position.z = 0.012;
  group.add(rim);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const spoke = mesh(new THREE.BoxGeometry(0.012, 0.25, 0.006), m.goldBright, false);
    spoke.position.set(Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0.021);
    spoke.rotation.z = -a;
    group.add(spoke);
  }
  const boss = mesh(new THREE.SphereGeometry(0.07, 14, 8, 0, TAU, 0, Math.PI / 2), m.steel);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = 0.018;
  group.add(boss);
  const strap = mesh(new THREE.BoxGeometry(0.05, 0.2, 0.02), m.leather);
  strap.position.z = -0.03;
  group.add(strap);
  return group;
}

/** Veilrunner recurve bow: limbs along ±Y from the grip, string on −Z. */
export function buildBow(m: HeroMaterials): { group: THREE.Group; focus: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'bow';
  const points: THREE.Vector3[] = [];
  const half = 0.68;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = (t * 2 - 1) * half;
    const u = Math.abs(y) / half;
    // Belly forward (+Z) with recurved tips.
    const z = 0.13 * (1 - u * u) - 0.05 * Math.max(0, u - 0.82) * 8;
    points.push(new THREE.Vector3(0, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const limb = mesh(new THREE.TubeGeometry(curve, 24, 0.014, 5, false), m.wood);
  group.add(limb);
  const grip = mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.13, 7), m.leather);
  grip.position.z = 0.13;
  group.add(grip);
  for (const sign of [-1, 1]) {
    const nock = mesh(new THREE.SphereGeometry(0.014, 6, 4), m.gold);
    nock.position.copy(points[sign < 0 ? 0 : 16]);
    group.add(nock);
  }
  const top = points[16];
  const bottom = points[0];
  const stringGeo = new THREE.CylinderGeometry(0.0025, 0.0025, top.distanceTo(bottom), 3);
  const string = mesh(stringGeo, m.string, false);
  string.position.copy(top).add(bottom).multiplyScalar(0.5);
  group.add(string);
  // Grip sits at the origin; shift so the hand holds the riser.
  group.position.z = -0.13;
  const wrapper = new THREE.Group();
  wrapper.add(group);
  const focus = new THREE.Object3D();
  focus.name = 'bow-focus';
  focus.position.set(0, 0.05, 0.02);
  wrapper.add(focus);
  return { group: wrapper, focus };
}

/* ------------------------------------------------------------------ */
/* Weapon families (#88). All lie along +Y with the right hand at the   */
/* origin, flat in XY; −X is the knuckle side, where a lone edge goes. */
/* ------------------------------------------------------------------ */

export interface Weapon {
  group: THREE.Group;
  focus: THREE.Object3D;
  tip: THREE.Object3D;
}

function weapon(name: string, focusY: number, tipY: number, tipX = 0): Weapon {
  const group = new THREE.Group();
  group.name = name;
  const focus = new THREE.Object3D();
  focus.name = `${name}-focus`;
  focus.position.y = focusY;
  const tip = new THREE.Object3D();
  tip.name = `${name}-tip`;
  tip.position.set(tipX, tipY, 0);
  group.add(focus, tip);
  return { group, focus, tip };
}

function part(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, y = 0, x = 0, z = 0, shadow = true): THREE.Mesh {
  const m = mesh(geometry, material, shadow);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

/** A flat forged plate from an outline in XY, centred on Z. */
function plate(shape: THREE.Shape, depth: number, bevel: number): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 1, curveSegments: 14 });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function outline(points: ReadonlyArray<readonly [number, number]>): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Night-steel katana: a slim single edge sweeping back, small oval guard, wrapped two-hand grip. */
export function buildKatana(m: HeroMaterials): Weapon {
  const w = weapon('katana', 0.14, 0.93, 0.07);
  const g = w.group;
  part(g, new THREE.CylinderGeometry(0.016, 0.017, 0.29, 8), m.wineDeep, -0.055);
  for (let i = 0; i < 6; i++) {
    for (const z of [-1, 1]) {
      const knot = part(g, new THREE.OctahedronGeometry(0.011, 0), m.goldBright, -0.18 + i * 0.045, 0, z * 0.015, false);
      knot.scale.set(0.8, 1.3, 0.4);
    }
  }
  part(g, new THREE.CylinderGeometry(0.02, 0.019, 0.03, 8), m.steelDark, -0.212);
  const guard = part(g, new THREE.CylinderGeometry(0.047, 0.047, 0.011, 18), m.steelDark, 0.097);
  guard.scale.set(1, 1, 0.72);
  const rim = part(g, new THREE.TorusGeometry(0.046, 0.0045, 5, 20), m.gold, 0.097);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1, 0.72, 1);
  part(g, new THREE.BoxGeometry(0.038, 0.035, 0.014), m.gold, 0.12);
  // Curve: the back (+X) and the edge (−X) sweep together toward +X.
  const blade = new THREE.Shape();
  blade.moveTo(-0.019, 0.125);
  blade.lineTo(0.015, 0.125);
  blade.quadraticCurveTo(0.014, 0.55, 0.08, 0.95);
  blade.quadraticCurveTo(0.042, 0.92, 0.03, 0.855);
  blade.quadraticCurveTo(-0.022, 0.52, -0.019, 0.125);
  part(g, plate(blade, 0.006, 0.004), m.blade);
  const spine = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.007, 0.13, 0), new THREE.Vector3(0.006, 0.55, 0), new THREE.Vector3(0.063, 0.9, 0));
  part(g, new THREE.TubeGeometry(spine, 16, 0.0062, 4, false), m.steelDark, 0, 0, 0, false);
  return w;
}

/** One of the twin longswords: a waisted blade on a down-swept guard, violet-bound. */
export function buildTwinBlade(m: HeroMaterials): Weapon {
  const w = weapon('twinblade', 0.15, 0.93);
  const g = w.group;
  part(g, new THREE.CylinderGeometry(0.015, 0.017, 0.19, 7), m.plum);
  const pommel = part(g, new THREE.ConeGeometry(0.024, 0.06, 6), m.gold, -0.12);
  pommel.rotation.x = Math.PI;
  for (const side of [-1, 1]) {
    const quillon = part(g, new THREE.ConeGeometry(0.018, 0.13, 6), m.gold, 0.085, side * 0.055);
    quillon.rotation.z = -side * 2.05;
  }
  part(g, new THREE.OctahedronGeometry(0.031, 0), m.steelDark, 0.105);
  const blade = outline([[-0.026, 0.12], [0.026, 0.12], [0.02, 0.36], [0.036, 0.7], [0, 0.93], [-0.036, 0.7], [-0.02, 0.36]]);
  part(g, plate(blade, 0.007, 0.005), m.blade);
  part(g, new THREE.BoxGeometry(0.008, 0.52, 0.02), m.gold, 0.41, 0, 0, false);
  return w;
}

/** Double-bitted war axe on a long ash haft, the right hand near its foot. */
export function buildGreataxe(m: HeroMaterials): Weapon {
  const w = weapon('greataxe', 0.9, 1.13);
  const g = w.group;
  part(g, new THREE.CylinderGeometry(0.022, 0.025, 1.36, 8), m.wood, 0.38);
  part(g, new THREE.CylinderGeometry(0.0265, 0.0265, 0.22, 8), m.leather, 0.0);
  part(g, new THREE.CylinderGeometry(0.0255, 0.0255, 0.14, 8), m.leather, 0.4);
  for (const y of [-0.28, -0.13, 0.13, 0.32, 0.48, 0.72]) part(g, new THREE.CylinderGeometry(0.03, 0.03, 0.028, 8), m.gold, y);
  const butt = part(g, new THREE.ConeGeometry(0.032, 0.1, 6), m.steelDark, -0.34);
  butt.rotation.x = Math.PI;
  part(g, new THREE.CylinderGeometry(0.043, 0.043, 0.2, 8), m.steelDark, 0.9);
  for (const side of [-1, 1]) {
    const bit = new THREE.Shape();
    bit.moveTo(side * 0.03, 0.83);
    bit.quadraticCurveTo(side * 0.13, 0.81, side * 0.2, 0.68);
    bit.quadraticCurveTo(side * 0.34, 0.9, side * 0.2, 1.13);
    bit.quadraticCurveTo(side * 0.13, 0.99, side * 0.03, 0.97);
    bit.closePath();
    part(g, plate(bit, 0.016, 0.008), m.steel);
    const edge = new THREE.QuadraticBezierCurve3(new THREE.Vector3(side * 0.202, 0.69, 0), new THREE.Vector3(side * 0.335, 0.9, 0), new THREE.Vector3(side * 0.202, 1.12, 0));
    part(g, new THREE.TubeGeometry(edge, 14, 0.011, 4, false), m.blade);
    const gem = part(g, new THREE.OctahedronGeometry(0.026, 0), m.gold, 0.9, side * 0.085);
    gem.scale.set(1.6, 0.8, 0.8);
  }
  part(g, new THREE.ConeGeometry(0.03, 0.17, 4), m.blade, 1.11);
  return w;
}

/** Ash spear with a long leaf blade and a crimson tassel; the right hand a third from the butt. */
export function buildSpear(m: HeroMaterials): Weapon {
  const w = weapon('spear', 1.14, 1.55);
  const g = w.group;
  part(g, new THREE.CylinderGeometry(0.015, 0.018, 1.82, 8), m.wood, 0.28);
  part(g, new THREE.CylinderGeometry(0.0205, 0.0205, 0.2, 8), m.leather, 0.0);
  part(g, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), m.leather, 0.38);
  for (const y of [-0.6, -0.11, 0.11, 0.29, 0.47, 1.13]) part(g, new THREE.CylinderGeometry(0.023, 0.023, 0.025, 8), m.gold, y);
  const butt = part(g, new THREE.ConeGeometry(0.024, 0.11, 6), m.steelDark, -0.68);
  butt.rotation.x = Math.PI;
  part(g, new THREE.ConeGeometry(0.055, 0.17, 9, 1, true), m.crimson, 1.08);
  part(g, new THREE.CylinderGeometry(0.02, 0.026, 0.08, 8), m.gold, 1.18);
  for (const side of [-1, 1]) {
    const lug = part(g, new THREE.ConeGeometry(0.014, 0.09, 4), m.gold, 1.22, side * 0.045);
    lug.rotation.z = -side * 1.15;
  }
  const leaf = new THREE.Shape();
  leaf.moveTo(-0.016, 1.2);
  leaf.lineTo(0.016, 1.2);
  leaf.quadraticCurveTo(0.085, 1.33, 0, 1.57);
  leaf.quadraticCurveTo(-0.085, 1.33, -0.016, 1.2);
  part(g, plate(leaf, 0.01, 0.006), m.blade);
  part(g, new THREE.BoxGeometry(0.008, 0.27, 0.025), m.steelDark, 1.34, 0, 0, false);
  return w;
}

/**
 * A scabbard in its sword's own frame (#95): the blade slides down into it, so
 * it sits wherever the sheathed weapon rests.
 */
export function buildScabbard(m: HeroMaterials, kind: 'katana' | 'longsword' | 'twinblades'): THREE.Group {
  const group = new THREE.Group();
  group.name = `scabbard-${kind}`;
  const band = (y: number, x: number, width: number, height: number, material: THREE.Material): void => {
    part(group, new THREE.BoxGeometry(width, height, kind === 'twinblades' ? 0.036 : 0.052), material, y, x);
  };
  if (kind === 'katana') {
    const shape = new THREE.Shape();
    // Just outside the blade's own two curves, edge and back.
    shape.moveTo(-0.03, 0.11);
    shape.lineTo(0.027, 0.11);
    shape.quadraticCurveTo(0.028, 0.55, 0.096, 0.96);
    shape.lineTo(0.08, 0.982);
    shape.quadraticCurveTo(0.042, 0.945, 0.022, 0.875);
    shape.quadraticCurveTo(-0.034, 0.53, -0.03, 0.11);
    part(group, plate(shape, 0.026, 0.006), m.wineDeep);
    band(0.13, -0.002, 0.062, 0.035, m.gold);
    band(0.3, -0.001, 0.058, 0.05, m.crimson);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.05, 0.046), m.gold);
    cap.position.set(0.078, 0.95, 0);
    cap.rotation.z = -0.5;
    group.add(cap);
    return group;
  }
  const twin = kind === 'twinblades';
  // Cut to each blade's own outline: the twin's is waisted.
  const tip = twin ? 0.965 : 1.03;
  const sides: ReadonlyArray<readonly [number, number]> = twin ? [[0.033, 0.125], [0.028, 0.36], [0.044, 0.7], [0, tip]] : [[0.046, 0.125], [0.046, tip - 0.2], [0, tip]];
  const left = sides.slice(0, -1).reverse().map(([x, y]) => [-x, y] as const);
  part(group, plate(outline([...left.slice(-1), ...sides, ...left.slice(0, -1)]), twin ? 0.018 : 0.024, twin ? 0.004 : 0.006), twin ? m.plum : m.leather);
  band(0.145, 0, twin ? 0.078 : 0.108, 0.035, m.gold);
  band(0.36, 0, twin ? 0.064 : 0.102, 0.02, m.gold);
  if (!twin) band(tip - 0.2, 0, 0.102, 0.024, m.gold);
  const chape = part(group, new THREE.ConeGeometry(twin ? 0.022 : 0.036, 0.1, 4), m.gold, tip - 0.04);
  chape.scale.set(1, 1, 0.55);
  return group;
}

/** A short wand: gold claws round the crystal (the focus orb itself is the crystal). */
export function buildWand(m: HeroMaterials): Weapon {
  const w = weapon('wand', 0.48, 0.56);
  const g = w.group;
  part(g, new THREE.CylinderGeometry(0.017, 0.015, 0.16, 7), m.leather, -0.005);
  part(g, new THREE.OctahedronGeometry(0.025, 0), m.gold, -0.1);
  part(g, new THREE.CylinderGeometry(0.012, 0.018, 0.34, 7), m.wood, 0.245);
  for (const y of [0.08, 0.4]) part(g, new THREE.CylinderGeometry(0.022, 0.022, 0.024, 8), m.gold, y);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    const claw = part(g, new THREE.ConeGeometry(0.01, 0.13, 4), m.goldBright, 0.455, Math.cos(a) * 0.034, Math.sin(a) * 0.034, false);
    claw.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
  }
  return w;
}

/**
 * Runehands: a lit band round the wrist and a small sigil over the palm, in the
 * grip's frame (+Z out of the palm, `along` the fingers' sign on X). Glow only:
 * the materials are the focus crystal's own, so no new program.
 */
export function buildRuneBand(m: HeroMaterials, along: 1 | -1): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rune-band';
  const wrist = -along * 0.07;
  for (const [dx, radius, tube, material] of [
    [0, 0.058, 0.0065, m.aether],
    [-along * 0.036, 0.066, 0.0035, m.aether],
    [0, 0.06, 0.016, m.aetherGlowSoft],
  ] as const) {
    const ring = part(group, new THREE.TorusGeometry(radius, tube, 5, 26), material, 0, wrist + dx, -0.028, false);
    ring.rotation.y = Math.PI / 2;
    ring.receiveShadow = false;
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const glyph = part(group, new THREE.OctahedronGeometry(0.012, 0), m.aether, Math.cos(a) * 0.086, wrist, -0.028 + Math.sin(a) * 0.086, false);
    glyph.scale.set(1.8, 0.7, 0.7);
  }
  part(group, new THREE.TorusGeometry(0.042, 0.0036, 4, 26), m.aether, 0, 0, 0.018, false);
  part(group, new THREE.OctahedronGeometry(0.014, 0), m.aether, 0, 0, 0.022, false);
  return group;
}

export function buildQuiver(m: HeroMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'quiver';
  const body = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.52, 9, 1, true), m.leather);
  group.add(body);
  const base = mesh(new THREE.CircleGeometry(0.05, 9), m.leatherLight);
  base.rotation.x = Math.PI / 2;
  base.position.y = -0.26;
  group.add(base);
  const rim = mesh(new THREE.TorusGeometry(0.06, 0.008, 5, 14), m.gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.26;
  group.add(rim);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const shaft = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.62, 4), m.wood, false);
    shaft.position.set(Math.cos(a) * 0.028, 0.1, Math.sin(a) * 0.028);
    group.add(shaft);
    const fletch = mesh(new THREE.ConeGeometry(0.014, 0.08, 3), m.forest, false);
    fletch.position.set(Math.cos(a) * 0.028, 0.42, Math.sin(a) * 0.028);
    group.add(fletch);
  }
  return group;
}

/* ------------------------------------------------------------------ */
/* Clothing and armour                                                  */
/* ------------------------------------------------------------------ */

function buildCirclet(m: HeroMaterials, radius: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'circlet';
  const band = mesh(new THREE.TorusGeometry(radius, 0.006, 5, 30), m.gold);
  band.rotation.x = Math.PI / 2;
  group.add(band);
  const gem = mesh(new THREE.OctahedronGeometry(0.016, 0), m.aether, false);
  gem.position.set(0, 0.012, radius + 0.004);
  gem.scale.set(0.8, 1.3, 0.6);
  group.add(gem);
  for (const side of [-1, 1]) {
    const leaf = mesh(new THREE.ConeGeometry(0.008, 0.05, 4), m.goldBright, false);
    leaf.position.set(side * radius * 0.42, 0.018, radius * 0.9);
    leaf.rotation.z = -side * 0.7;
    group.add(leaf);
  }
  return group;
}

function buildBelt(m: HeroMaterials, rx: number, rz: number, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.name = 'belt';
  const rings: Ring[] = [
    { y: -0.022, rx, rz },
    { y: 0.022, rx: rx * 0.98, rz: rz * 0.98 },
  ];
  group.add(mesh(revolve(rings, 22), material));
  const buckle = mesh(new THREE.TorusGeometry(0.028, 0.007, 5, 12), m.gold);
  buckle.position.set(0, 0, rz + 0.004);
  group.add(buckle);
  const gem = mesh(new THREE.OctahedronGeometry(0.012, 0), m.aether, false);
  gem.position.set(0, 0, rz + 0.008);
  group.add(gem);
  return group;
}

function buildBreastplate(m: HeroMaterials, width: number, depth: number, height: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'breastplate';
  const rings: Ring[] = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const swell = Math.sin(t * Math.PI) * 0.12 + 0.94;
    rings.push({ y: t * height - height / 2, rx: (width / 2) * swell * (1 - t * 0.12), rz: (depth / 2) * swell });
  }
  group.add(mesh(revolve(rings, 18), m.steel));
  const crest = mesh(new THREE.ConeGeometry(0.05, 0.11, 4), m.gold);
  crest.rotation.x = Math.PI;
  crest.position.set(0, height * 0.12, depth / 2 + 0.01);
  crest.scale.set(1, 1, 0.3);
  group.add(crest);
  const trim = mesh(new THREE.TorusGeometry(width / 2 * 0.96, 0.009, 4, 24), m.gold);
  trim.rotation.x = Math.PI / 2;
  trim.scale.set(1, depth / width, 1);
  trim.position.y = -height / 2 + 0.01;
  group.add(trim);
  return group;
}

function buildPauldron(m: HeroMaterials, radius: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'pauldron';
  for (let i = 0; i < 2; i++) {
    const plate = mesh(new THREE.SphereGeometry(radius * (1 - i * 0.18), 12, 6, 0, TAU, 0, Math.PI * 0.42), i === 0 ? m.steel : m.steelDark);
    plate.position.y = -i * 0.04;
    group.add(plate);
  }
  const rim = mesh(new THREE.TorusGeometry(radius * 0.92, 0.008, 4, 18), m.gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = radius * 0.24;
  group.add(rim);
  return group;
}

/**
 * Dawnsworn skirt: a flared lathe from the waist to above the knee, skinned
 * to the pelvis and thighs so the panels follow each stride.
 */
function buildSkirt(ctx: KitContext, material: THREE.Material, hem: THREE.Material): THREE.SkinnedMesh | null {
  const pelvis = ctx.bones.get('pelvis');
  const thighL = ctx.bones.get('thigh_l');
  const thighR = ctx.bones.get('thigh_r');
  if (!pelvis || !thighL || !thighR) return null;
  const pPelvis = bonePos(ctx, 'pelvis');
  const pThighL = bonePos(ctx, 'thigh_l');
  const pCalfL = bonePos(ctx, 'calf_l');
  const male = ctx.hero === 'elian';
  const waistY = pPelvis.y + (male ? 0.1 : 0.08);
  const hemY = male ? pCalfL.y - 0.18 : pCalfL.y + 0.1;
  const hipHalf = Math.abs(pThighL.x - pPelvis.x) + 0.1;
  const segments = 28;
  const rows = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const indices: number[] = [];
  // Which side is the hero's left: thigh_l's x sign.
  const leftSign = Math.sign(pThighL.x - pPelvis.x) || 1;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const y = waistY + (hemY - waistY) * t;
    const flare = 1 + t * (male ? 0.24 : 0.4);
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * TAU;
      const x = Math.sin(a) * hipHalf * flare;
      const z = Math.cos(a) * hipHalf * 0.82 * flare + 0.01;
      positions.push(x, y, z);
      uvs.push(s / segments, 1 - t);
      const side = Math.sin(a) * leftSign; // +1 on the left thigh's side
      const legShare = Math.min(1, t * 1.15) * 0.78;
      const left = legShare * THREE.MathUtils.clamp(0.5 + side * 0.9, 0, 1);
      const right = legShare - left;
      skinIndex.push(0, 1, 2, 0);
      skinWeight.push(1 - legShare, left, right, 0);
    }
  }
  // Elian's coat opens at the front below the belt; Seraphine's skirt is closed.
  const open = (s: number, r: number): boolean => {
    if (!male || r < 1) return false;
    const a = ((s + 0.5) / segments) * TAU;
    const fromFront = Math.min(a, TAU - a);
    return fromFront < 0.32 * Math.min(1, r / 2);
  };
  const cloth: number[] = [];
  const band: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let s = 0; s < segments; s++) {
      if (open(s, r)) continue;
      const a = r * (segments + 1) + s;
      const b = a + segments + 1;
      (r === rows - 1 ? band : cloth).push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  indices.push(...cloth, ...band);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Two materials: cloth and a gold hem band on the last row.
  geometry.addGroup(0, cloth.length, 0);
  geometry.addGroup(cloth.length, band.length, 1);
  const skirt = new THREE.SkinnedMesh(geometry, [material, hem]);
  skirt.name = 'kit-skirt';
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  skirt.frustumCulled = false;
  ctx.model.add(skirt);
  ctx.model.updateMatrixWorld(true);
  skirt.bind(new THREE.Skeleton([pelvis, thighL, thighR]), skirt.matrixWorld);
  return skirt;
}

/* ------------------------------------------------------------------ */
/* Kits                                                                 */
/* ------------------------------------------------------------------ */

export function buildClassKits(ctx: KitContext): ClassKits {
  const m = ctx.mats;
  const bones = ctx.bones;
  const male = ctx.hero === 'elian';
  const head = bones.get('Head');
  const chest = bones.get('spine_03');
  const pelvis = bones.get('pelvis');
  const gripL = handGrip(ctx, 'l');
  const pHead = bonePos(ctx, 'Head');
  const pChest = bonePos(ctx, 'spine_03');
  const pPelvis = bonePos(ctx, 'pelvis');
  const pArmL = bonePos(ctx, 'upperarm_l');
  const pArmR = bonePos(ctx, 'upperarm_r');
  const shoulderSpan = pArmL.distanceTo(pArmR);

  // Palm anchor for spell glows (left hand, slightly off the palm).
  const palm = new THREE.Object3D();
  palm.name = 'palm';
  if (gripL) attach(gripL.bone, palm, gripL.position.clone().addScaledVector(gripL.palm, 0.03));

  // --- Dawnsworn (mage) -----------------------------------------------
  const mage: ClassKit = { objects: [], cloths: [] };
  const skirt = buildSkirt(ctx, male ? m.wineDeep : m.plum, m.gold);
  if (skirt) mage.objects.push(skirt);
  if (pelvis) {
    const belt = buildBelt(m, 0.165 * (male ? 1.05 : 1), 0.125, m.wine);
    attach(pelvis, belt, new THREE.Vector3(0, pPelvis.y + (male ? 0.1 : 0.085), 0.0));
    mage.objects.push(belt);
  }
  const beltY = pPelvis.y + (male ? 0.1 : 0.085);
  const leftX = Math.sign(bonePos(ctx, 'thigh_l').x - pPelvis.x) || 1;
  mage.cloths.push(
    { name: 'cape', material: m.wine, trim: m.gold, width: shoulderSpan * 0.95, length: male ? 1.05 : 0.88, bone: 'spine_03' },
    // A gold-trimmed sash falling from the belt on the left hip.
    {
      name: 'sash',
      material: m.wineDeep,
      trim: m.gold,
      width: 0.07,
      hemWidth: 0.08,
      length: male ? 0.55 : 0.48,
      bone: 'pelvis',
      top: new THREE.Vector3(pPelvis.x + leftX * 0.14, beltY - 0.02, pPelvis.z + 0.07),
      columns: 1,
      joints: 3,
      wrap: 0,
      facing: 1,
      settings: { stiffness: 0.45, drag: 0.26, gravity: 0.8, hitRadius: 0.02 },
    },
  );

  // --- Sunblade (warrior) ---------------------------------------------
  const warrior: ClassKit = { objects: [], cloths: [] };
  if (chest) {
    const plate = buildBreastplate(m, shoulderSpan * 1.08, male ? 0.33 : 0.31, male ? 0.36 : 0.32);
    attach(chest, plate, new THREE.Vector3(0, pChest.y + 0.035, pChest.z + 0.035));
    warrior.objects.push(plate);
  }
  for (const side of ['l', 'r'] as const) {
    const arm = bones.get(`upperarm_${side}`);
    if (!arm) continue;
    const p = bonePos(ctx, `upperarm_${side}`);
    const pauldron = buildPauldron(m, male ? 0.1 : 0.088);
    const outward = Math.sign(p.x - pChest.x);
    attach(arm, pauldron, p.clone().add(new THREE.Vector3(outward * 0.035, 0.03, 0)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -outward * 0.35));
    warrior.objects.push(pauldron);
  }
  if (pelvis) {
    const belt = buildBelt(m, 0.17 * (male ? 1.05 : 1), 0.13, m.leather);
    attach(pelvis, belt, new THREE.Vector3(0, pPelvis.y + (male ? 0.1 : 0.085), 0));
    warrior.objects.push(belt);
  }
  warrior.cloths.push(
    { name: 'cape', material: m.crimson, trim: m.gold, width: shoulderSpan * 1.0, length: male ? 1.05 : 0.95, bone: 'spine_03' },
    // A tabard panel hanging over the front of the legs.
    {
      name: 'tabard',
      material: m.crimson,
      trim: m.gold,
      width: 0.2,
      hemWidth: 0.22,
      length: male ? 0.46 : 0.4,
      bone: 'pelvis',
      top: new THREE.Vector3(pPelvis.x, pPelvis.y + (male ? 0.08 : 0.065), pPelvis.z + 0.13),
      columns: 2,
      joints: 3,
      wrap: 0.02,
      facing: 1,
      settings: { stiffness: 0.8, drag: 0.32, gravity: 1.0, hitRadius: 0.025 },
    },
  );

  // --- Veilrunner (ranger) --------------------------------------------
  const ranger: ClassKit = { objects: [], cloths: [] };
  const pNeck = bonePos(ctx, 'neck_01');
  ranger.cloths.push(
    { name: 'cape', material: m.forest, trim: m.leatherLight, width: shoulderSpan * 0.9, length: male ? 0.95 : 0.85, bone: 'spine_03' },
    // Scarf tails knotted at the back of the neck.
    ...[-1, 1].map((side) => ({
      name: `scarf${side < 0 ? 'L' : 'R'}`,
      material: m.wine,
      trim: m.leatherLight,
      width: 0.055,
      hemWidth: 0.05,
      length: 0.42 + (side > 0 ? 0.06 : 0),
      bone: 'spine_03',
      top: new THREE.Vector3(pNeck.x + side * 0.035, pNeck.y - 0.03, pChest.z - 0.13),
      columns: 1,
      joints: 3,
      wrap: 0,
      facing: -1 as const,
      settings: { stiffness: 0.35, drag: 0.22, gravity: 0.75, hitRadius: 0.02, windScale: 1.4 },
    })),
  );

  // --- Shared identity --------------------------------------------------
  if (head && !male) {
    const circlet = buildCirclet(m, 0.088);
    attach(head, circlet, new THREE.Vector3(0, pHead.y + 0.105, pHead.z + 0.012), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.18));
    for (const kit of [mage, warrior]) kit.objects.push(circlet);
  }

  return { mage, warrior, ranger, palm };
}
