/**
 * What the hands hold (#88): every weapon family built once, attached to the
 * hand bones and hidden; switching only flips visibility, so it costs nothing
 * and every program is linked by the boot warm-up. Both rigs use this.
 */
import * as THREE from 'three';
import { easyGrip, gripFrame } from '../../anim/swingPath';
import { FAMILY, WEAPON_FAMILIES, type WeaponFamily } from '../../../game/builds';
import { BowString } from './BowString';
import {
  attach,
  bonePos,
  buildBow,
  buildGreataxe,
  buildKatana,
  buildQuiver,
  buildRuneBand,
  buildShield,
  buildSpear,
  buildStaff,
  buildSword,
  buildTwinBlade,
  buildWand,
  handGrip,
  type Grip,
  type KitContext,
  type Upright,
} from './Gear';

/** A weapon in a hand and its bind pose there. */
export interface Held {
  object: THREE.Object3D;
  rest: THREE.Quaternion;
}

/**
 * A two-handed ready stance, held while idle or walking: where the right hand
 * carries the haft, and where along it the left hand takes hold. Character
 * space, offsets from the chest for a 0.52 m arm (+X is the hero's left).
 */
export interface TwoHand {
  grip: THREE.Vector3;
  /** Right hand frame: +Y the haft, +Z out of the palm. */
  frame: THREE.Quaternion;
  /** Left hand, metres along the haft from the right, and its turn about the haft. */
  along: number;
  twist: number;
  /** Where the right elbow points (the left one mirrors it), where the swings' own rule would flare it or put it into the ribs. */
  elbow?: THREE.Vector3;
}

/** #213: where a hand carries its weapon on the run (hero space, from the chest, for a 0.52 m arm). */
export interface Hold {
  at: THREE.Vector3;
  frame: THREE.Quaternion;
  /** #238: how much of the arm's swing the hand keeps on the run, where the usual share would bring the weapon to the body. */
  swing?: number;
}
export interface RunHold {
  r?: Hold;
  l?: Hold;
  /** Held like this standing and walking too. */
  still?: boolean;
}

export interface Arm {
  objects: THREE.Object3D[];
  held: Held[];
  /** Spell origin (`Mage.staffOrb` parent). */
  focus: THREE.Object3D;
  /** #176: the left palm, where the hands themselves are the weapon. */
  leftFocus?: THREE.Object3D;
  /** Smear end; its parent's origin is the grip. */
  tip: THREE.Object3D;
  /** The other blade's, when the left hand holds one too. */
  offTip?: THREE.Object3D;
  uprights: Upright[];
  twoHand?: TwoHand;
  /** #213: left to the clip's fists, a weapon swung round with the arms and through the body. */
  run?: RunHold;
  /** #83: the one at the hip (hung there by `WeaponCarry`), for `ScabbardHold` to slip over the blade. */
  scabbard?: { object: THREE.Object3D; position: THREE.Vector3; rest: THREE.Quaternion; /** The left hand has it (`Sheathing`). */ busy?: boolean };
  /** Finger curl per hand. */
  fists: { r: boolean; l: boolean };
}

export interface Arms {
  /** #109: the bow's string and the arrow on it, and the hand that draws them. */
  bow: BowString;
  stringHand: THREE.Object3D;
  families: Record<WeaponFamily, Arm>;
  shield: THREE.Object3D;
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A ready stance from the way the haft points and each palm faces. */
function twoHand(grip: THREE.Vector3, shaft: THREE.Vector3, along: number, palmR: THREE.Vector3, palmL: THREE.Vector3): TwoHand {
  const y = shaft.normalize();
  const frame = (palm: THREE.Vector3): THREE.Quaternion => {
    const z = palm.addScaledVector(y, -palm.dot(y)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(0, 0, 0).crossVectors(y, z), y, z));
  };
  const right = frame(palmR);
  const turn = right.clone().invert().multiply(frame(palmL));
  return { grip, frame: right, along, twist: 2 * Math.atan2(turn.y, turn.w) };
}

/** The same with straight wrists: each palm lies as the forearm brings it, from an elbow that hangs along `elbow`. */
function atEase(grip: THREE.Vector3, shaft: THREE.Vector3, along: number, elbow: THREE.Vector3): TwoHand {
  const y = shaft.clone().normalize();
  const palm = (side: 'l' | 'r', hand: THREE.Vector3): THREE.Vector3 => {
    const s = side === 'l' ? 1 : -1;
    // Upper arm hanging from the shoulder, the elbow beside the waist.
    const from = v(s * 0.15, -0.15, 0.02);
    return v(0, 0, 1).applyQuaternion(gripFrame(side, y, hand.clone().sub(from)));
  };
  return { ...twoHand(grip, shaft, along, palm('r', grip), palm('l', grip.clone().addScaledVector(y, along))), elbow };
}

const TWO_HAND: Partial<Record<WeaponFamily, TwoHand>> = {
  // At ease before the waist, a little to the left: the elbows hang beside it, the forearms run straight into the hands.
  katana: atEase(v(-0.055, -0.13, 0.335), v(0.14, 0.78, 0.62), -0.15, v(-0.62, -1, -0.15)),
  greataxe: twoHand(v(-0.19, -0.33, 0.21), v(0.6, 0.76, 0.22), 0.4, v(0.2, -0.1, -1), v(-0.2, 0.1, -1)),
  spear: twoHand(v(-0.24, -0.34, 0.09), v(0.46, 0.3, 0.83), 0.38, v(1, 0.3, -0.2), v(-0.3, 1, -0.2)),
};

const hold = (side: 'l' | 'r', at: THREE.Vector3, shaft: THREE.Vector3): Hold => ({ at, frame: easyGrip(side, at, shaft.normalize()) });
/**
 * On the run each weapon has its place beside the body, its point ahead and a
 * little outward, so neither chest nor thighs ever come near it (#213).
 */
const RUN: Partial<Record<WeaponFamily, RunHold>> = {
  katana: { r: hold('r', v(-0.35, -0.31, 0.21), v(-0.22, 0.34, 0.91)) },
  // A shield and a heavy blade: they swing less than a light one.
  longsword: { r: { ...hold('r', v(-0.33, -0.34, 0.14), v(-0.26, 0.42, 0.87)), swing: 0.2 }, still: true },
  twinblades: { r: hold('r', v(-0.34, -0.34, 0.1), v(-0.36, -0.16, 0.92)), l: hold('l', v(0.34, -0.34, 0.1), v(0.36, -0.16, 0.92)), still: true },
  // Over the shoulder, its weight behind.
  greataxe: { r: { ...hold('r', v(-0.25, -0.1, 0.27), v(-0.24, 0.62, -0.75)), swing: 0.12 } },
  // Its shaft reaches back past the coat: less swing, a hand's breadth farther out.
  spear: { r: { ...hold('r', v(-0.39, -0.35, 0.07), v(0.01, 0.15, 0.99)), swing: 0.2 } },
  // Long and at a nearly straight arm: more swing stretched it, and every flinch went into the elbow.
  staff: { r: { ...hold('r', v(-0.4, -0.34, 0.08), v(0.02, 0.36, 0.93)), swing: 0.26 } },
  wand: { r: hold('r', v(-0.29, -0.28, 0.24), v(-0.2, 0.55, 0.81)), still: true },
  bow: { l: hold('l', v(0.4, -0.32, 0.12), v(0.12, 0.42, 0.9)), still: true },
};
/** The shield on its forearm, before the left side. */
export const SHIELD_RUN: Hold = { at: v(0.25, -0.1, 0.27), frame: gripFrame('l', v(0.36, 0.93, 0.06), v(-0.8, 0.3, 0.5)), swing: 0.15 };

/** Carry angle while the arms are free (Euler about the hero root) and its pull. */
const CARRY: Partial<Record<WeaponFamily, { x: number; z: number; weight: number }>> = {
  staff: { x: 0.14, z: -0.1, weight: 0.85 },
  bow: { x: 0.1, z: 0.12, weight: 0.65 },
  // #176: held out ahead; pointing back it looked sheathed.
  katana: { x: 1.2, z: 0.32, weight: 0.8 },
  wand: { x: 0.75, z: 0.15, weight: 0.6 },
  // Low ready, points down and apart so the pair never crosses.
  twinblades: { x: 2.2, z: 0.5, weight: 0.7 },
  greataxe: { x: -0.55, z: 0.4, weight: 0.8 },
  spear: { x: 1.15, z: 0.08, weight: 0.85 },
};

/**
 * Build every family on a hero at bind pose. `finish` turns a built piece into
 * the rig's own look (the anime heroes weld each into one cel mesh).
 */
export function buildArms(ctx: KitContext, finish: (piece: THREE.Object3D) => void = () => {}): Arms {
  const m = ctx.mats;
  const right = handGrip(ctx, 'r');
  const left = handGrip(ctx, 'l');
  const loose = new THREE.Object3D();
  loose.name = 'arms-loose';
  ctx.model.add(loose);
  const place = <T extends THREE.Object3D>(grip: Grip | null, object: T): T => {
    if (grip) attach(grip.bone, object, grip.position, grip.quaternion);
    else loose.add(object);
    return object;
  };
  const held = (object: THREE.Object3D): Held => ({ object, rest: object.quaternion.clone() });
  const arm = (family: WeaponFamily, built: { group: THREE.Object3D; focus: THREE.Object3D; tip: THREE.Object3D }, grip = right): Arm => {
    place(grip, built.group);
    if (!ctx.dress?.wear(built.group, family, grip === left && family !== 'bow')) finish(built.group);
    const main = held(built.group);
    return {
      objects: [built.group],
      held: [main],
      focus: built.focus,
      tip: built.tip,
      uprights: carried(family, main, 1),
      twoHand: TWO_HAND[family],
      // Seraphine stands with her wand raised (`StaffStand`).
      run: family === 'wand' && ctx.hero === 'seraphine' ? { ...RUN.wand, still: false } : RUN[family],
      fists: { r: grip === right, l: grip === left || TWO_HAND[family] !== undefined },
    };
  };
  const carried = (family: WeaponFamily, item: Held, side: 1 | -1): Upright[] => {
    const carry = CARRY[family];
    if (!carry) return [];
    const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(carry.x, 0, carry.z * side));
    return [{ ...item, target, weight: carry.weight }];
  };
  const end = (group: THREE.Object3D, y: number): THREE.Object3D => {
    const o = new THREE.Object3D();
    o.name = 'tip';
    o.position.y = y;
    group.add(o);
    return o;
  };

  const staff = buildStaff(m);
  const bow = buildBow(m);
  const bowTip = end(bow.group, 0.68);

  const twinR = arm('twinblades', buildTwinBlade(m));
  const second = buildTwinBlade(m);
  place(left, second.group);
  // The mirror of the first, as the hands are.
  if (!ctx.dress?.wear(second.group, 'twinblades', true)) finish(second.group);
  twinR.objects.push(second.group);
  const off = held(second.group);
  twinR.held.push(off);
  twinR.uprights.push(...carried('twinblades', off, -1));
  twinR.fists.l = true;
  twinR.offTip = second.tip;

  // Runehands: no weapon, a band on each hand; the right palm is the focus.
  const bands: THREE.Object3D[] = [];
  const palm = new THREE.Object3D();
  palm.name = 'rune-focus';
  const leftPalm = new THREE.Object3D();
  leftPalm.name = 'rune-focus-left';
  leftPalm.position.set(0, 0, 0.05);
  const reach = new THREE.Object3D();
  reach.name = 'rune-tip';
  for (const [grip, along] of [[right, -1], [left, 1]] as const) {
    const band = place(grip, buildRuneBand(m, along));
    // Modelled for the left hand.
    ctx.dress?.wear(band, 'runehands', along === -1);
    bands.push(band);
    if (along === -1) {
      palm.position.set(0, 0, 0.05);
      // The sweep runs from the wrist out past the fingers.
      reach.position.set(-0.16, 0, 0);
      band.add(palm, reach);
    } else band.add(leftPalm);
  }
  const runehands: Arm = { objects: bands, held: [], uprights: [], focus: palm, leftFocus: leftPalm, tip: reach, fists: { r: false, l: false } };

  const quiver = buildQuiver(m);
  const chest = ctx.bones.get('spine_03');
  if (chest) {
    const at = bonePos(ctx, 'spine_03');
    attach(chest, quiver, v(0.04, at.y + 0.04, at.z - 0.155), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0, 0.5)));
  } else loose.add(quiver);
  if (!ctx.dress?.wear(quiver, 'quiver')) finish(quiver);
  const bowArm = arm('bow', { group: bow.group, focus: bow.focus, tip: bowTip }, left);
  bowArm.objects.push(quiver);
  // The welded bow bends about its grip; the string and the arrow are their own.
  const limbs = new THREE.Object3D();
  limbs.name = 'bow-limbs';
  for (const child of [...bow.group.children]) if (child !== bow.focus && child !== bowTip) limbs.add(child);
  bow.group.add(limbs);
  const string = new BowString(bow.group, [limbs], m.string);
  const stringHand = new THREE.Object3D();
  stringHand.name = 'string-hand';
  place(right, stringHand);

  const shield = buildShield(m);
  const forearm = ctx.bones.get('lowerarm_l');
  if (forearm && left) {
    // Face points away from the palm (back of the forearm).
    const back = left.palm.clone().negate();
    // Its crown toward the elbow: in the guard, where the hand hangs below it, the sun stands upright.
    const up = left.fingers.clone().negate();
    const x = new THREE.Vector3().crossVectors(up, back).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, back));
    attach(forearm, shield, bonePos(ctx, 'lowerarm_l').lerp(bonePos(ctx, 'hand_l'), 0.55).addScaledVector(back, 0.075), q);
  } else loose.add(shield);
  if (!ctx.dress?.wear(shield, 'shield')) finish(shield);

  const families: Record<WeaponFamily, Arm> = {
    katana: arm('katana', buildKatana(m)),
    longsword: arm('longsword', buildSword(m)),
    twinblades: twinR,
    greataxe: arm('greataxe', buildGreataxe(m)),
    spear: arm('spear', buildSpear(m)),
    staff: arm('staff', { group: staff.group, focus: staff.focus, tip: end(staff.group, 1.14) }),
    wand: arm('wand', buildWand(m)),
    runehands,
    bow: bowArm,
  };
  const arms: Arms = { families, shield, bow: string, stringHand };
  showArms(arms, 'staff', false);
  return arms;
}

/** The held family shows, and the one carried beside it (#160); the shield only beside a one-handed weapon. */
export function showArms(arms: Arms, family: WeaponFamily, shield: boolean, other: WeaponFamily | null = null): void {
  for (const id of WEAPON_FAMILIES) for (const object of arms.families[id].objects) object.visible = false;
  for (const object of arms.families[family].objects) object.visible = true;
  if (other) for (const object of arms.families[other].objects) object.visible = true;
  const worn = shield && FAMILY[family].hands === 1;
  arms.shield.visible = worn;
}

/** The same weapons beside the no-assets hero (#88): no hands, so each stands where one would be (right is −X). */
export function buildFallbackArms(m: KitContext['mats'], parent: THREE.Object3D): Arms {
  // A skeleton of just the hands, palms down as in the bind pose.
  const bones = new Map<string, THREE.Bone>();
  const bone = (name: string, x: number, y: number, z: number): void => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones.set(name, b);
  };
  for (const [side, x] of [['l', 0.3], ['r', -0.3]] as const) {
    const out = Math.sign(x);
    bone(`lowerarm_${side}`, x * 0.85, 1.1, 0.08);
    bone(`hand_${side}`, x, 0.95, 0.08);
    bone(`middle_01_${side}`, x + out * 0.08, 0.95, 0.08);
    bone(`index_01_${side}`, x + out * 0.08, 0.95, 0.1);
    bone(`pinky_01_${side}`, x + out * 0.08, 0.95, 0.06);
  }
  bone('spine_03', 0, 1.25, 0);
  parent.updateWorldMatrix(true, true);
  const arms = buildArms({ hero: 'seraphine', bones, mats: m, model: parent });
  // Stand what is held upright, leaning a little forward.
  const up = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0, 0));
  const world = new THREE.Quaternion();
  for (const arm of Object.values(arms.families)) {
    for (const held of arm.held) (held.object.parent as THREE.Object3D).getWorldQuaternion(world), held.object.quaternion.copy(world.invert()).multiply(up);
  }
  return arms;
}
