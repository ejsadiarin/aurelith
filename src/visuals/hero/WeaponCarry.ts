/**
 * Where each weapon is carried when it is not in the hand (#95): scabbards on
 * the body, and the way of the weapon and the drawing hand between there and
 * the grip. The weapon stays a child of its hand bone, so clones and
 * afterimages copy it as before; only its local transform changes. Runs after
 * the arms are solved and `UprightHold` has turned what is held.
 */
import * as THREE from 'three';
import { WEAPON_FAMILIES, type WeaponFamily } from '../../game/builds';
import type { Stance } from '../../game/stance';
import type { AnimGraph } from './AnimGraph';
import type { Arms, Held } from './procedural/Arms';
import { attach, bonePos, buildScabbard, type KitContext } from './procedural/Gear';
import type { ScabbardKind } from './procedural/WeaponModels';
import { reach, setWorld } from './WeaponPose';

type Side = 'l' | 'r';

interface Item {
  held: Held;
  /** The grip's own place in the hand. */
  home: THREE.Vector3;
  /** The rest place: a node on the body with the weapon's transform there. */
  anchor: THREE.Object3D;
  sheath: THREE.Object3D | null;
  /** The arm that reaches for it (none: it swings round by itself). */
  arm: { upper: THREE.Bone; lower: THREE.Bone; hand: THREE.Bone } | null;
  /** Where along the weapon (+Y) the hand takes hold while it is away. */
  grab: number;
  /** Hero-space: the way out of the scabbard, the elbow, and the swing round the body. */
  pull: THREE.Vector3;
  pole: THREE.Vector3;
  arc: THREE.Vector3;
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

const _root = new THREE.Quaternion();
const _rootInv = new THREE.Quaternion();
const _restP = new THREE.Vector3();
const _restQ = new THREE.Quaternion();
const _handP = new THREE.Vector3();
const _handQ = new THREE.Quaternion();
const _goalP = new THREE.Vector3();
const _goalQ = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _pole = new THREE.Vector3();
/** A walking staff stands nearly plumb. */
const PLUMB = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0, -0.06));

/** Carried in the right hand at rest: the long shafts are walked with. */
const walkingStaff = (family: WeaponFamily): boolean => family === 'staff' || family === 'spear';

export class WeaponCarry {
  private readonly items: Record<WeaponFamily, Item[]>;
  private readonly shield: Item | null = null;
  private readonly sheaths: Array<{ family: WeaponFamily; object: THREE.Object3D }> = [];

  constructor(
    ctx: KitContext,
    private readonly arms: Arms,
    finish: (piece: THREE.Object3D) => void = () => {},
    /** Nearer to the body than its bones say, for slim hips (m). */
    slim = 0,
  ) {
    const hips = bonePos(ctx, 'pelvis');
    const chest = bonePos(ctx, 'spine_03');
    /** Out from the middle of the body to just clear of a hip. */
    const side = Math.abs(bonePos(ctx, 'thigh_l').x - hips.x) + 0.1 - slim;
    const back = chest.z - 0.15;
    const limb = (s: Side): Item['arm'] => {
      const upper = ctx.bones.get(`upperarm_${s}`);
      const lower = ctx.bones.get(`lowerarm_${s}`);
      const hand = ctx.bones.get(`hand_${s}`);
      return upper && lower && hand ? { upper, lower, hand } : null;
    };
    const fitted = new Set<THREE.Object3D>();
    const items = Object.fromEntries(WEAPON_FAMILIES.map((id) => [id, []])) as unknown as Record<WeaponFamily, Item[]>;
    /**
     * A rest place: the weapon's grip at `at`, its +Y along `along`, and its −X
     * (`edge`, where a lone edge goes) or its flat (`flat`) facing one way.
     */
    const place = (
      held: Held,
      bone: 'pelvis' | 'spine_03',
      at: THREE.Vector3,
      along: THREE.Vector3,
      face: { edge: THREE.Vector3 } | { flat: THREE.Vector3 },
      rest: { arm?: Side; grab?: number; pull?: THREE.Vector3; pole?: THREE.Vector3; arc?: THREE.Vector3; sheath?: THREE.Object3D | null },
    ): Item => {
      const y = along.clone().normalize();
      const x = v(0, 0, 0);
      const z = v(0, 0, 0);
      if ('edge' in face) {
        x.copy(face.edge).addScaledVector(y, -face.edge.dot(y)).normalize().negate();
        z.crossVectors(x, y);
      } else {
        z.copy(face.flat).addScaledVector(y, -face.flat.dot(y)).normalize();
        x.crossVectors(y, z);
      }
      const anchor = new THREE.Object3D();
      anchor.name = 'rest-place';
      const parent = ctx.bones.get(bone);
      if (parent) attach(parent, anchor, at, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
      const sheath = rest.sheath ?? null;
      if (sheath) {
        anchor.add(sheath);
        if (!fitted.has(sheath)) finish(sheath);
      }
      return {
        held,
        home: held.object.position.clone(),
        anchor,
        sheath,
        arm: rest.arm ? limb(rest.arm) : null,
        grab: rest.grab ?? 0,
        pull: rest.pull ?? v(0, 0, 0),
        pole: rest.pole ?? v(-0.6, -0.5, 0.3),
        arc: rest.arc ?? v(0, 0, 0),
      };
    };
    const add = (family: WeaponFamily, ...rest: Parameters<typeof place> extends [Held, ...infer R] ? R : never): void => {
      const held = arms.families[family].held[items[family].length];
      if (!held) return;
      const item = place(held, ...rest);
      items[family].push(item);
      if (item.sheath) this.sheaths.push({ family, object: item.sheath });
    };

    /** #152: cut to the modelled blade where there is one. */
    const scabbard = (kind: ScabbardKind, mirrored = false): THREE.Object3D => {
      const sheath = ctx.dress?.scabbard(kind, mirrored);
      if (sheath) fitted.add(sheath);
      return sheath ?? buildScabbard(ctx.mats, kind);
    };
    const up = v(0, 1, 0);
    const rearward = v(0, 0, -1);
    /** Drawn from the hip forward and across; from the back up over the shoulder. */
    const hipArc = v(0.1, 0, 0.18);
    const backArc = v(-0.38, 0.2, 0);
    // Katana: thrust through the sash at the left hip, edge up, hilt forward.
    const katana = v(0.24, -0.42, -0.88).normalize();
    add('katana', 'pelvis', v(hips.x + side + 0.03, hips.y + 0.1, hips.z + 0.17), katana, { edge: up }, { arm: 'r', pull: katana.clone().multiplyScalar(-0.3), arc: hipArc, sheath: scabbard('katana') });
    const worn = items.katana[0]?.sheath;
    if (worn) arms.families.katana.scabbard = { object: worn, position: worn.position.clone(), rest: worn.quaternion.clone() };
    const sword = v(0.24, -0.74, -0.63).normalize();
    add('longsword', 'pelvis', v(hips.x + side + 0.05, hips.y + 0.08, hips.z + 0.09), sword, { flat: v(1, 0, 0.3) }, { arm: 'r', pull: sword.clone().multiplyScalar(-0.34), arc: hipArc, sheath: scabbard('longsword') });
    // Twin longswords: crossed on the back, a hilt over each shoulder.
    for (const s of [1, -1] as const) {
      const blade = v(0.46 * s, -0.89, 0).normalize();
      add('twinblades', 'spine_03', v(-0.2 * s, chest.y + 0.23, back - (s > 0 ? 0 : 0.038)), blade, { flat: rearward }, {
        arm: s > 0 ? 'r' : 'l',
        pull: blade.clone().multiplyScalar(-0.24),
        pole: v(-0.8 * s, 0.25, 0.5),
        arc: v(-0.3 * s, 0.2, 0),
        sheath: scabbard('twinblades', s < 0),
      });
    }
    // The greataxe on the back, head up over the right shoulder.
    add('greataxe', 'spine_03', v(0.17, hips.y, back - 0.055), v(-0.48, 0.88, 0), { flat: rearward }, { arm: 'r', grab: 0.52, pull: v(0, 0.08, -0.05), pole: v(-0.85, 0.1, 0.45), arc: backArc });
    add('bow', 'spine_03', v(0.01, chest.y - 0.08, back - 0.07), v(0.56, 0.83, 0), { flat: v(0, 0, -1) }, { arm: 'l', grab: 0.34, pole: v(0.85, 0.1, 0.45), arc: v(0.38, 0.2, 0) });
    // Wand: tucked in the belt at the right hip, grip up.
    add('wand', 'pelvis', v(hips.x - side - 0.07, hips.y + 0.14, hips.z + 0.02), v(-0.16, -0.95, -0.27), { flat: v(-1, 0, 0) }, { arm: 'r', pole: v(-0.7, -0.1, -0.7), arc: v(-0.12, 0, 0.1) });

    const shield = arms.shield;
    if (shield.parent) {
      // Face outward on the back.
      this.shield = place({ object: shield, rest: shield.quaternion.clone() }, 'spine_03', v(0, chest.y - 0.24, back - 0.01), up, { flat: rearward }, { arc: v(0.34, 0.05, 0) });
    }
    this.items = items;
    this.show('staff');
  }

  /** The scabbards of what is carried stay on the body, drawn or not. */
  show(family: WeaponFamily): void {
    for (const sheath of this.sheaths) sheath.object.visible = sheath.family === family;
  }

  update(stance: Stance, family: WeaponFamily, graph: AnimGraph, root: THREE.Object3D): void {
    const arm = this.arms.families[family];
    const away = stance.relaxed && stance.reach < 0.3;
    // At rest the hands are open, but for the walking staff.
    graph.setGrip(away ? walkingStaff(family) : arm.fists.r, away ? false : arm.fists.l || this.arms.shield.visible);
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    _rootInv.copy(_root).invert();
    for (const item of this.items[family]) this.move(item, stance);
    if (this.shield && this.arms.shield.visible) this.move(this.shield, stance);
    if (walkingStaff(family) && stance.drawn < 1) this.plant(arm.held[0], 1 - stance.drawn);
  }

  /** A staff or spear stays in the hand and stands upright beside the walker. */
  private plant(held: Held, weight: number): void {
    const hand = held.object.parent;
    if (!hand) return;
    hand.updateWorldMatrix(true, false);
    hand.getWorldQuaternion(_handQ);
    _q.copy(_handQ).multiply(held.object.quaternion);
    _q.slerp(_goalQ.copy(_root).multiply(PLUMB), weight);
    held.object.quaternion.copy(_handQ.invert().multiply(_q));
  }

  private move(item: Item, stance: Stance): void {
    const object = item.held.object;
    const hand = object.parent;
    if (!hand) return;
    object.position.copy(item.home);
    // The shield's turn is nobody else's to set.
    if (item === this.shield) object.quaternion.copy(item.held.rest);
    if (stance.weapon >= 1 && stance.reach <= 0) return;

    // The reaching hand takes the plain grip, not the carry angle.
    object.quaternion.slerp(item.held.rest, stance.reach);
    item.anchor.updateWorldMatrix(true, false);
    item.anchor.matrixWorld.decompose(_restP, _restQ, _s);
    const scale = _s.y;
    _axis.set(0, 1, 0).applyQuaternion(_restQ);
    // Out of the scabbard, and along the weapon from where the hand took it to the grip.
    const grab = item.grab * (1 - stance.out) * scale;
    const arm = item.arm;
    if (arm && stance.reach > 0.001) {
      _goalQ.copy(_restQ).multiply(_q.copy(object.quaternion).invert());
      _goalP.copy(_restP).addScaledVector(_axis, grab).addScaledVector(_p.copy(item.pull).applyQuaternion(_root), stance.out);
      arm.hand.updateWorldMatrix(true, false);
      arm.hand.matrixWorld.decompose(_handP, _handQ, _s);
      _goalP.sub(_p.copy(item.home).multiplyScalar(_s.x).applyQuaternion(_goalQ));
      _goalP.lerpVectors(_handP, _goalP, stance.reach);
      _goalQ.slerp(_handQ, 1 - stance.reach);
      arm.upper.updateWorldMatrix(true, true);
      reach(arm.upper, arm.lower, arm.hand, _goalP, _pole.copy(item.pole).normalize().applyQuaternion(_root));
      setWorld(arm.hand, _goalQ);
    }

    hand.updateWorldMatrix(true, false);
    hand.matrixWorld.decompose(_handP, _handQ, _s);
    // Where the hand has it…
    _goalQ.copy(_handQ).multiply(object.quaternion);
    _goalP.copy(item.home).applyMatrix4(hand.matrixWorld);
    _goalP.addScaledVector(_p.set(0, 1, 0).applyQuaternion(_goalQ), -grab);
    // …and on the way there from its rest place, swung clear of the body.
    const w = stance.weapon;
    _goalP.lerpVectors(_restP, _goalP, w);
    _goalP.addScaledVector(_p.copy(item.arc).applyQuaternion(_root), Math.sin(Math.PI * w));
    _q.copy(_restQ).slerp(_goalQ, w);
    object.quaternion.copy(_handQ.invert()).multiply(_q);
    object.position.copy(hand.worldToLocal(_goalP));
  }
}
