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
import { FloatingWeapon, floats } from './FloatingWeapon';
import { Sheathing } from './Sheathing';
import { reach, setWorld, type SwingState } from './WeaponPose';

type Side = 'l' | 'r';

interface Item {
  held: Held;
  /** The grip's own place in the hand. */
  home: THREE.Vector3;
  /** The rest place: a node on the body with the weapon's transform there. */
  anchor: THREE.Object3D;
  /** Its own rest place, and those it has as the second weapon (#160). */
  places: { own: THREE.Object3D; deep: THREE.Object3D; mirror: THREE.Object3D };
  sheath: THREE.Object3D | null;
  /** The arm that reaches for it (none: it swings round by itself). */
  arm: { upper: THREE.Bone; lower: THREE.Bone; hand: THREE.Bone } | null;
  /** Where along the weapon (+Y) the hand takes hold while it is away. */
  grab: number;
  /** Hero-space: the way out of the scabbard, the elbow, and the swing round the body. */
  pull: THREE.Vector3;
  pole: THREE.Vector3;
  arc: THREE.Vector3;
  /** Where it was last seen (hero space), and from there on its way after a change of weapons (#176): seconds left. */
  shown: { p: THREE.Vector3; q: THREE.Quaternion };
  from: { p: THREE.Vector3; q: THREE.Quaternion };
  left: number;
}

/** From the grip to the mouth of the scabbard, along the blade, m. */
const KATANA_MOUTH = 0.14;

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
/** Seconds a weapon let go of takes home, or one without a scabbard into the hand. */
const HOMEWARD = 0.24;
const _m = new THREE.Matrix4();
/** A walking staff stands nearly plumb. */
const PLUMB = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0, -0.06));

/** Carried in the right hand at rest: the long shafts are walked with. */
/** #160: at rest beside another weapon. */
const AWAY = { weapon: 0, reach: 0, out: 0 } as const;
/** How much further from the back the second weapon hangs when the first is there too, m. */
const BEHIND = 0.075;
/** Which way a weapon on the back leans: its top over the left (1) or right shoulder. Absent: it hangs at a hip. */
const LEAN: Partial<Record<WeaponFamily, -1 | 0 | 1>> = { twinblades: 0, greataxe: -1, bow: 1, staff: 1, spear: 1 };

const walkingStaff = (family: WeaponFamily): boolean => family === 'staff' || family === 'spear';

/** Where the hand rests: on the katana's scabbard below the guard, on the longsword's grip. */
const HILT_REST = { katana: KATANA_MOUTH + 0.055, longsword: -0.02 } as const;

/** Which of its places the second weapon takes, so the two never lie in each other. */
export function placeBeside(first: WeaponFamily, second: WeaponFamily): 'own' | 'deep' | 'mirror' {
  const a = LEAN[first];
  const b = LEAN[second];
  const hip = (family: WeaponFamily): boolean => family === 'katana' || family === 'longsword';
  if (a === undefined || b === undefined) return hip(first) && hip(second) ? 'deep' : 'own';
  return a === b ? 'mirror' : 'deep';
}

export class WeaponCarry {
  private readonly items: Record<WeaponFamily, Item[]>;
  private readonly shield: Item | null = null;
  private readonly floating: FloatingWeapon;
  /** The katana's way into its scabbard and out. */
  private readonly sheathing: Sheathing;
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
    this.floating = new FloatingWeapon(chest.y);
    /** Out from the middle of the body to just clear of a hip. */
    const side = Math.abs(bonePos(ctx, 'thigh_l').x - hips.x) + 0.1 - slim;
    const back = chest.z - 0.15;
    const limb = (s: Side): Item['arm'] => {
      const upper = ctx.bones.get(`upperarm_${s}`);
      const lower = ctx.bones.get(`lowerarm_${s}`);
      const hand = ctx.bones.get(`hand_${s}`);
      return upper && lower && hand ? { upper, lower, hand } : null;
    };
    /** The turn that points +Y along `y` with the flat toward `z` (at right angles). */
    const facing = (y: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(0, 0, 0).crossVectors(y, z), y, z));
    const rearward = v(0, 0, -1);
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
      const seat = (on: 'pelvis' | 'spine_03', where: THREE.Vector3, turn: THREE.Quaternion): THREE.Object3D => {
        const node = new THREE.Object3D();
        node.name = 'rest-place';
        const parent = ctx.bones.get(on);
        if (parent) attach(parent, node, where, turn);
        return node;
      };
      const turn = facing(y, z);
      const anchor = seat(bone, at, turn);
      // #160: as the second weapon it hangs behind the first one, leaning the other way if they would lie along each other…
      const places = { own: anchor, deep: anchor, mirror: anchor };
      if (bone === 'spine_03') {
        const behind = at.clone().add(v(0, 0, -BEHIND));
        places.deep = seat(bone, behind, turn);
        places.mirror = seat(bone, behind.setX(2 * chest.x - at.x), facing(v(-y.x, y.y, y.z), v(-z.x, z.y, z.z)));
      } else if (rest.sheath) {
        // …and a second blade for the same hip goes on the back, its hilt over the left shoulder.
        places.deep = places.mirror = seat('spine_03', v(chest.x + 0.19, chest.y + 0.23, back - 0.02), facing(v(-0.42, -0.9, 0).normalize(), rearward));
      }
      const sheath = rest.sheath ?? null;
      if (sheath) {
        anchor.add(sheath);
        if (!fitted.has(sheath)) finish(sheath);
      }
      return {
        held,
        home: held.object.position.clone(),
        anchor,
        places,
        sheath,
        arm: rest.arm ? limb(rest.arm) : null,
        grab: rest.grab ?? 0,
        pull: rest.pull ?? v(0, 0, 0),
        pole: rest.pole ?? v(-0.6, -0.5, 0.3),
        arc: rest.arc ?? v(0, 0, 0),
        shown: { p: v(0, 0, 0), q: new THREE.Quaternion() },
        from: { p: v(0, 0, 0), q: new THREE.Quaternion() },
        left: 0,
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
    /** Drawn from the hip forward and across; from the back up over the shoulder. */
    const hipArc = v(0.1, 0, 0.18);
    const backArc = v(-0.38, 0.2, 0);
    // Katana: thrust through the sash at the left hip, edge up, hilt forward.
    const katana = v(0.24, -0.42, -0.88).normalize();
    add('katana', 'pelvis', v(hips.x + side + 0.03, hips.y + 0.1, hips.z + 0.17), katana, { edge: up }, { arm: 'r', pull: katana.clone().multiplyScalar(-0.3), arc: hipArc, sheath: scabbard('katana') });
    const worn = items.katana[0]?.sheath;
    if (worn) arms.families.katana.scabbard = { object: worn, position: worn.position.clone(), rest: worn.quaternion.clone() };
    const sword = v(0.34, -0.66, -0.67).normalize();
    add('longsword', 'pelvis', v(hips.x + side + 0.05, hips.y + 0.08, hips.z + 0.09), sword, { flat: v(1, 0, 0.3) }, { arm: 'r', pull: sword.clone().multiplyScalar(-0.34), arc: hipArc, sheath: scabbard('longsword') });
    // Twin longswords: crossed on the back, a hilt over each shoulder.
    for (const s of [1, -1] as const) {
      const blade = v(0.46 * s, -0.89, 0).normalize();
      add('twinblades', 'spine_03', v(-0.165 * s, chest.y + 0.285, back - (s > 0 ? 0.035 : 0.073)), blade, { flat: rearward }, {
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
    add('wand', 'pelvis', v(hips.x - side - 0.01 - slim * 0.5, hips.y + 0.04, hips.z - 0.17), v(-0.16, -0.95, -0.27), { flat: v(-1, 0, 0) }, { arm: 'r', pole: v(-0.7, -0.1, -0.7), arc: v(-0.12, 0, 0.1) });
    // #160: the long shafts are walked with; only beside another weapon do they go on the back.
    add('staff', 'spine_03', v(chest.x - 0.13, chest.y - 0.34, back - 0.04), v(0.46, 0.89, 0), { flat: rearward }, {});
    add('spear', 'spine_03', v(chest.x - 0.13, chest.y - 0.34, back - 0.04), v(0.46, 0.89, 0), { flat: rearward }, {});

    const shield = arms.shield;
    if (shield.parent) {
      // Face outward on the back.
      this.shield = place({ object: shield, rest: shield.quaternion.clone() }, 'spine_03', v(0, chest.y - 0.065, back - 0.06), up, { flat: rearward }, { arc: v(0.34, 0.05, 0) });
    }
    this.items = items;
    this.sheathing = new Sheathing(ctx, KATANA_MOUTH);
    this.show('staff');
  }

  /**
   * The scabbards of what is carried stay on the body, drawn or not. `second`
   * (#160) is carried beside `first` and makes way for it.
   */
  show(first: WeaponFamily, second: WeaponFamily | null = null): void {
    for (const sheath of this.sheaths) sheath.object.visible = sheath.family === first || sheath.family === second;
    const place = second === null ? 'own' : placeBeside(first, second);
    for (const family of WEAPON_FAMILIES) for (const item of this.items[family]) {
      const anchor = item.places[family === second ? place : 'own'];
      if (item.sheath && item.anchor !== anchor) anchor.add(item.sheath);
      item.anchor = anchor;
      // Back to the grip: whoever holds it next finds it there.
      item.held.object.position.copy(item.home);
      item.held.object.quaternion.copy(item.held.rest);
    }
  }

  /** #213: whether a scabbard hangs at the left hip. */
  atHip(...worn: Array<WeaponFamily | null>): boolean {
    return worn.some((family) => family === 'katana' || family === 'longsword');
  }

  /**
   * #247: in the saddle nothing is walked with: a spear goes on the back, a
   * staff floats beside the rider, and both hands are for the reins.
   */
  mounted = false;
  private rode = false;

  /** The shaft that is walked with is out of the hand, or on its way back to it. */
  shaftAway(family: WeaponFamily): boolean {
    return this.mounted || (walkingStaff(family) && (this.items[family][0]?.left ?? 0) > 0);
  }

  /** A long shaft leaves the hand for the ride, and comes back to it. */
  private seat(dt: number, item: Item, family: WeaponFamily, root: THREE.Object3D): void {
    if (this.mounted !== this.rode) {
      item.from.p.copy(item.shown.p);
      item.from.q.copy(item.shown.q);
      item.left = HOMEWARD;
      if (this.mounted && family === 'staff') this.floating.release(item.from.p, item.from.q, family);
    }
    if (!this.mounted) return;
    this.move(item, AWAY);
    if (family !== 'staff') return;
    item.left = 0;
    this.floating.update(dt, item.held, family, true, null, root, true);
  }

  /** #247: which sword hangs there, if it is not worn on the back beside another. */
  hipSword(...worn: Array<WeaponFamily | null>): 'katana' | 'longsword' | null {
    for (const family of worn) {
      if (family !== 'katana' && family !== 'longsword') continue;
      const item = this.items[family][0];
      if (item && item.anchor === item.places.own) return family;
    }
    return null;
  }

  /** #238: the sword put away at the left hip, for the free hand to rest on: its node (+Y along the blade) and how far along it, m. */
  hilt(...worn: Array<WeaponFamily | null>): { at: THREE.Object3D; along: number } | null {
    const family = this.hipSword(...worn);
    return family && { at: this.items[family][0].anchor, along: HILT_REST[family] };
  }

  /** #176: a weapon is put away and another taken up: both go on from where they are now. */
  handOver(): void {
    for (const family of WEAPON_FAMILIES) for (const item of this.items[family]) {
      item.from.p.copy(item.shown.p);
      item.from.q.copy(item.shown.q);
      item.left = item.held.object.visible ? HOMEWARD : 0;
    }
    this.caught = this.floating.aloft;
  }
  /** What is taken up now was floating: it comes to the hand, not out of a belt. */
  private caught: WeaponFamily | null = null;

  /** The rest of the way home, or into the hand. */
  private travel(item: Item, dt: number, root: THREE.Object3D): void {
    if (item.left <= 0) return;
    item.left -= dt;
    const u = Math.min(1, 1 - item.left / HOMEWARD);
    const e = u * u * (3 - 2 * u);
    const object = item.held.object;
    const hand = object.parent;
    if (!hand) return;
    hand.updateWorldMatrix(true, false);
    object.updateMatrix();
    _m.multiplyMatrices(hand.matrixWorld, object.matrix).decompose(_goalP, _goalQ, _s);
    _p.copy(item.from.p).addScaledVector(item.arc, Math.sin(Math.PI * e) * 0.8);
    root.localToWorld(_p);
    _goalP.lerpVectors(_p, _goalP, e);
    _q.copy(_root).multiply(item.from.q).slerp(_goalQ, e);
    hand.getWorldQuaternion(_handQ);
    object.quaternion.copy(_handQ.invert()).multiply(_q);
    object.position.copy(hand.worldToLocal(_goalP));
  }

  /** Remember where it is seen now. */
  private note(item: Item, root: THREE.Object3D): void {
    const object = item.held.object;
    if (!object.parent) return;
    object.parent.updateWorldMatrix(true, false);
    object.updateMatrix();
    _m.multiplyMatrices(object.parent.matrixWorld, object.matrix).decompose(_p, _q, _s);
    item.shown.p.copy(root.worldToLocal(_p));
    item.shown.q.copy(_rootInv).multiply(_q);
  }

  /** `other`: the weapon that is worn while `family` is in use (#160); a staff or wand floats, led by the `swing` of the free hand (#176). */
  update(dt: number, stance: Stance, family: WeaponFamily, graph: AnimGraph, root: THREE.Object3D, other: WeaponFamily | null = null, swing: SwingState | null = null, taken = 0): void {
    const arm = this.arms.families[family];
    const away = stance.relaxed && stance.reach < 0.3;
    // At rest the hands are open, but for the walking staff.
    graph.setGrip(away ? walkingStaff(family) || this.mounted : arm.fists.r, away ? this.mounted : arm.fists.l || this.arms.shield.visible);
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    _rootInv.copy(_root).invert();
    if (stance.weapon >= 1 && stance.reach <= 0 || this.caught !== family) this.caught = null;
    if (!walkingStaff(family) && !this.caught && !this.slide(dt, stance, family, graph, root)) for (const item of this.items[family]) this.move(item, stance);
    if (other) for (const item of this.items[other]) this.move(item, AWAY);
    if (floats(other)) {
      const item = this.items[other][0];
      // Out of the hand into the air, not by way of the back.
      if (item.left > 0) this.floating.release(item.from.p, item.from.q, other);
      item.left = 0;
      this.floating.update(dt, item.held, other, !stance.relaxed || (this.mounted && other === 'staff'), swing, root, this.mounted);
    } else if (!this.mounted || family !== 'staff') this.floating.rest();
    if (this.shield && this.arms.shield.visible) this.move(this.shield, stance);
    if (walkingStaff(family)) this.seat(dt, this.items[family][0], family, root);
    this.rode = this.mounted;
    if (walkingStaff(family) && !this.mounted && stance.drawn < 1) this.plant(arm.held[0], (1 - stance.drawn) * (1 - taken) ** 3);
    // One that comes out of a scabbard is brought by the hand itself (`move`).
    for (const item of this.items[family]) if (!item.arm || family === 'wand') this.travel(item, dt, root);
    if (other) for (const item of this.items[other]) this.travel(item, dt, root);
    for (const item of this.items[family]) this.note(item, root);
    if (other) for (const item of this.items[other]) this.note(item, root);
  }

  /** A katana goes home along its scabbard; false when the plain way has it. */
  private slide(dt: number, stance: Stance, family: WeaponFamily, graph: AnimGraph, root: THREE.Object3D): boolean {
    const { scabbard } = this.arms.families.katana;
    const item = this.items.katana[0];
    if (!scabbard || !item) return false;
    // On the back beside another blade it has no left hand to help it.
    const calm = family === 'katana' && stance.calm && item.anchor === item.places.own;
    const on = this.sheathing.update(dt, 1 - stance.drawn, calm, stance.state === 'drawing', item.held.object, item.home, item.anchor, scabbard, root);
    scabbard.busy = on && calm;
    if (scabbard.busy) graph.setGrip(this.sheathing.fists.r, this.sheathing.fists.l);
    return on;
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

  private move(item: Item, stance: Pick<Stance, 'weapon' | 'reach' | 'out'>): void {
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
