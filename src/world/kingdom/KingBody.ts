import type * as Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { seatBetween, type Rest, type Seat } from '../../visuals/hero/RestPose';
import type { RigInput } from '../../visuals/hero/HeroRig';
import type { Stroke } from '../../visuals/hero/PetHand';
import { readModel } from '../../visuals/hero/procedural/WeaponModels';
import { CelKit } from '../../visuals/vrm/celKit';
import type { SuitModel, WornSuit } from '../../visuals/armour/wear';
import type { VrmHeroRig } from '../../visuals/vrm/VrmHeroRig';
import { Stance } from '../../game/stance';
import type { Physics } from '../../physics/Physics';
import { mood } from '../anime/moods';
import type { Choice, Line } from '../../game/talk';
import { kingPlace, kingVoice, kingWish, mayMove, type KingPlace } from './king';
import { newMemory, type KingMemory } from './kingMemory';
import { KingShade } from './kingShade';
import { kingHears, kingParts } from './kingTalk';
import type { KingKnows } from './kingTopics';
import { Turning, type KingBeat } from './kingTurn';
import { THRONE_UP } from './hall';
import { onAxis } from './plan';
import type { Voice } from './voices';
import { LAIR, type WhiteDragon } from './WhiteDragon';
import { WhiteFlame } from './WhiteFlame';
import { gloom } from '../anime/gloom';

/** What of his clothes says that he is the king: off in the city. In his armour (#295) that is the crown alone; the cape stays. */
const REGAL = /Regal(Crown|Robe|Mantle)/;
/** Drawn from here in, m. */
const SEEN = 110;

interface Sitting {
  /** Hips in the castle's space (y = 0 the hall's floor, +z out of the gate); which way he faces there. */
  hips: THREE.Vector3;
  yaw: number;
  seat: Seat;
}

/**
 * The throne (`throne` in caldrath_hall.py), on its dais of `THRONE_UP`; over that: seat 1.48 high from z -0.5 to 0.48 and x ±0.56, armrests at x ±0.56…0.84, their tops 1.98, the step
 * under his feet 0.93. At ease he lies across it, face up (the owner's sketch): the neck on one armrest and the head hanging back over it, both legs over the other,
 * a hand on his belly, an arm hanging down before the seat.
 */
export const LOUNGE: Sitting = {
  hips: new THREE.Vector3(-0.13, THRONE_UP + 1.72, 0.22),
  yaw: Math.PI / 2,
  seat: {
    turns: { pelvis: [-0.86, 0, 0], spine_02: [-0.12, 0, 0.03], neck_01: [-0.6, 0, 0.1], Head: [-0.72, 0, 0.18] },
    limbs: {
      thigh_l: ['calf_l', 0.1, 0.63, 0.77], calf_l: ['foot_l', 0.04, -0.1, 1], foot_l: ['ball_l', 0.2, 0.72, 0.6],
      thigh_r: ['calf_r', -0.1, 0.7, 0.71], calf_r: ['foot_r', -0.05, -0.2, 1], foot_r: ['ball_r', -0.25, 0.62, 0.7],
      upperarm_l: ['lowerarm_l', 0.4, 0.3, 0.87], lowerarm_l: ['hand_l', -0.9, 0.32, 0.3], hand_l: ['middle_01_l', -0.9, -0.4, 0.2],
      upperarm_r: ['lowerarm_r', -0.5, -0.86, 0.12], lowerarm_r: ['hand_r', -0.2, -0.97, 0.14], hand_r: ['middle_01_r', -0.08, -0.97, 0.24],
    },
  },
};
/** In earnest: upright on its front edge, bent to whoever stands there, the hands on his knees. */
export const UPRIGHT: Sitting = {
  hips: new THREE.Vector3(0, THRONE_UP + 1.62, 0.14),
  yaw: 0,
  seat: {
    turns: { pelvis: [0.1, 0, 0], spine_02: [0.2, 0, 0], neck_01: [-0.1, 0, 0], Head: [-0.02, 0, 0] },
    limbs: {
      thigh_l: ['calf_l', 0.36, -0.08, 0.9], calf_l: ['foot_l', 0.02, -1, 0.06], foot_l: ['ball_l', 0.25, -0.38, 0.9],
      thigh_r: ['calf_r', -0.36, -0.08, 0.9], calf_r: ['foot_r', -0.02, -1, 0.06], foot_r: ['ball_r', -0.25, -0.38, 0.9],
      upperarm_l: ['lowerarm_l', 0.42, -0.8, 0.42], lowerarm_l: ['hand_l', -0.12, -0.5, 0.85], hand_l: ['middle_01_l', -0.1, -0.5, 0.8],
      upperarm_r: ['lowerarm_r', -0.42, -0.8, 0.42], lowerarm_r: ['hand_r', 0.12, -0.5, 0.85], hand_r: ['middle_01_r', 0.1, -0.5, 0.8],
    },
  },
};
/** The throne's own top step, where his feet are. */
const STEP = THRONE_UP + 0.93;
/** Beside the dragon's chin: which way from it he stands (radians, the castle's), how far (m), how much he is turned from it, how far his hand goes to and fro. */
export const BY_CHIN = { way: -0.75, far: 0.66, aside: -0.35, along: 0.1 };
/** The sword leans on the throne: grip up, its point on the step. */
export const SWORD = { at: new THREE.Vector3(-1.17, THRONE_UP + 0.91, -0.34), turn: new THREE.Euler(0, 1.35, -0.25, 'ZYX') };
/** The crown, forgotten on the seat when he goes out. */
export const CROWN = { at: new THREE.Vector3(0.1, THRONE_UP + 1.5, 0.1), turn: new THREE.Euler(0.05, 0.3, 0.12) };
/** In the city: before the market's great fountain. */
export const IN_CITY = { f: 343, s: 5.5, yaw: 0.5 };

const copy = (s: Seat): Seat => ({ turns: Object.fromEntries(Object.entries(s.turns).map(([k, v]) => [k, [...v]])) as unknown as Seat['turns'], limbs: Object.fromEntries(Object.entries(s.limbs).map(([k, v]) => [k, [...v]])) as unknown as Seat['limbs'] });
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

/** On his feet, in earnest: feet set apart, the shoulders wide, the hands closed at his sides, the chin down. */
export const STERN: Seat = {
  turns: { pelvis: [0, 0, 0], spine_02: [-0.05, 0, 0], neck_01: [0.05, 0, 0], Head: [0.1, 0, 0] },
  limbs: {
    thigh_l: ['calf_l', 0.17, -1, 0.05], calf_l: ['foot_l', 0.05, -1, -0.06], foot_l: ['ball_l', 0.42, -0.45, 0.85],
    thigh_r: ['calf_r', -0.17, -1, 0.05], calf_r: ['foot_r', -0.05, -1, -0.06], foot_r: ['ball_r', -0.42, -0.45, 0.85],
    upperarm_l: ['lowerarm_l', 0.4, -0.92, -0.05], lowerarm_l: ['hand_l', 0.12, -0.95, 0.3], hand_l: ['middle_01_l', 0.02, -0.96, 0.26],
    upperarm_r: ['lowerarm_r', -0.4, -0.92, -0.05], lowerarm_r: ['hand_r', -0.12, -0.95, 0.3], hand_r: ['middle_01_r', -0.02, -0.96, 0.26],
  },
};

/** What Darius needs of the game: his memory of the player, what is known of them, and somebody who hears him turn grave. */
export interface KingHost {
  memory(): KingMemory | null;
  knows(): KingKnows;
  parted(): void;
  beat(beat: KingBeat, at: THREE.Vector3): void;
}

/** Darius in the world (#276): a hero's body on the throne, by the dragon or in the city; `king.ts` says where, and what he says. */
export class KingBody {
  readonly group = new THREE.Group();
  host: KingHost | null = null;
  private readonly nobody = newMemory();
  place: KingPlace = 'throne';
  /** For pictures: stays where he was put. */
  held: KingPlace | null = null;
  /** For pictures: grave or not, whatever he says. */
  forced: boolean | null = null;
  private line: Line | null = null;
  /** The bond at the start of this talk, and what it has gained since. */
  private before = { bond: 0, step: 0, talks: 0 };
  private gained = 0;
  private readonly turn = new Turning();
  /** How high his hips are when both legs are straight (m over his feet). */
  private hipsHigh = 1;
  /** The castle's turn about the world's up. */
  private readonly along: number;
  private facing = 0;
  private wanted = 0;
  private greeted = 0;
  private far = Infinity;
  private regal: THREE.Object3D[] = [];
  /** His white harness; null without its files: then he wears the black one he was modelled in. */
  private readonly suit: WornSuit | null;
  private readonly things = new THREE.Group();
  private readonly crown: THREE.Object3D | null;
  private readonly fire: THREE.Object3D | null;
  private readonly cel = new CelKit();
  private readonly shade: KingShade;
  private readonly flame: WhiteFlame;
  private readonly seat = copy(LOUNGE.seat);
  private readonly rest: Rest = { kind: 'sit', weight: 0, at: new THREE.Vector3(), seat: this.seat };
  private readonly stroke: Stroke = { on: false, from: new THREE.Vector3(), to: new THREE.Vector3(), tall: true, under: true };
  private readonly spots: Record<KingPlace, THREE.Vector3>;
  private readonly input: RigInput = {
    speed: 0, grounded: true, verticalSpeed: 0, flight: 0, dashing: false, dead: false, victory: false, turnRate: 0, accel: 0,
    localVelocityX: 0, localVelocityZ: 0, elapsed: 0, airflow: new THREE.Vector3(), mood: 'calm', stance: this.easy(),
  };

  constructor(readonly rig: VrmHeroRig, sword: GLTF | null, armour: SuitModel | null, private readonly castle: THREE.Object3D, ground: (x: number, z: number) => number, private readonly dragon: () => WhiteDragon | null, private readonly physics: Physics) {
    this.group.name = 'king';
    castle.updateWorldMatrix(true, false);
    this.along = _e.setFromQuaternion(castle.getWorldQuaternion(_q)).y;
    const [cx, cz] = onAxis(IN_CITY.f, IN_CITY.s);
    this.spots = { throne: castle.localToWorld(new THREE.Vector3(0, STEP, 0)), dragon: castle.localToWorld(LAIR.clone()), city: new THREE.Vector3(cx, ground(cx, cz), cz) };
    rig.emptyHands = true;
    // The one kit whose hands are open.
    rig.setClass('mage', 'runehands');
    rig.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && REGAL.test([mesh.material].flat()[0].name)) this.regal.push(mesh);
    });
    // While the body still stands as it was modelled.
    rig.root.updateWorldMatrix(true, true);
    this.hipsHigh = (rig.bones.get('pelvis')?.getWorldPosition(_v).y ?? 1) - rig.root.position.y - 0.03;
    this.crown = this.crownAlone();
    this.shade = new KingShade(rig.vrm);
    this.suit = armour && rig.wearSuit(armour, false);
    if (this.suit) {
      for (const material of this.suit.materials) this.shade.steel(material);
      this.regal = this.regal.filter((o) => /RegalCrown/.test([(o as THREE.Mesh).material].flat()[0].name));
    }
    this.flame = new WhiteFlame(rig.bones);
    this.things.name = 'king-things';
    castle.matrixWorld.decompose(this.things.position, this.things.quaternion, this.things.scale);
    this.fire = sword && this.lean(sword);
    if (this.crown) this.things.add(this.crown);
    this.group.add(rig.root, this.things, this.flame.mesh);
    this.settle();
  }

  /** Nothing drawn: he stands as people stand, not on guard. */
  private easy(): Stance {
    const stance = new Stance();
    stance.force('rest', true);
    return stance;
  }

  private lean(gltf: GLTF): THREE.Object3D | null {
    const model = readModel(gltf.scene, 'kingsword');
    if (!model) return null;
    const { surface, outline } = this.cel.look;
    this.cel.look.glow.value = 0.9;
    const blade = new THREE.Group();
    const body = new THREE.Mesh(model.body.geometry, surface);
    body.castShadow = body.receiveShadow = true;
    blade.add(body);
    if (outline) blade.add(new THREE.Mesh(model.body.hull, outline));
    let fire: THREE.Object3D | null = null;
    if (model.float) {
      fire = new THREE.Mesh(model.float.geometry, surface);
      fire.position.copy(model.float.pivot);
      blade.add(fire);
    }
    // Modelled point up: it stands on its point.
    blade.rotation.x = Math.PI;
    blade.position.y = 1.19;
    const stand = new THREE.Group();
    stand.name = 'kingsword';
    stand.position.copy(SWORD.at);
    stand.rotation.copy(SWORD.turn);
    stand.add(blade);
    this.things.add(stand);
    return fire;
  }

  /** The crown as a thing of its own, about the middle of its lower rim. */
  private crownAlone(): THREE.Object3D | null {
    const worn = this.regal.find((o) => /RegalCrown/.test([(o as THREE.Mesh).material].flat()[0].name)) as THREE.SkinnedMesh | undefined;
    if (!worn?.isSkinnedMesh) return null;
    worn.updateWorldMatrix(true, true);
    worn.skeleton.update();
    const { geometry } = worn;
    const index = geometry.index as THREE.BufferAttribute;
    const kept = new Map<number, number>();
    const order = Array.from(index.array, (v) => {
      if (!kept.has(v)) kept.set(v, kept.size);
      return kept.get(v) as number;
    });
    const [position, normal, uv] = [new Float32Array(kept.size * 3), new Float32Array(kept.size * 3), new Float32Array(kept.size * 2)];
    const box = new THREE.Box3();
    const [normals, uvs] = [geometry.getAttribute('normal'), geometry.getAttribute('uv')];
    const turn = worn.getWorldQuaternion(new THREE.Quaternion());
    for (const [from, to] of kept) {
      worn.getVertexPosition(from, _v).applyMatrix4(worn.matrixWorld);
      box.expandByPoint(_v);
      _v.toArray(position, to * 3);
      _v.fromBufferAttribute(normals, from).applyQuaternion(turn).normalize().toArray(normal, to * 3);
      uv.set([uvs.getX(from), uvs.getY(from)], to * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(order);
    for (const group of geometry.groups) g.addGroup(group.start, group.count, group.materialIndex);
    const middle = box.getCenter(new THREE.Vector3());
    g.translate(-middle.x, -box.min.y, -middle.z);
    const mesh = new THREE.Mesh(g, worn.material);
    mesh.name = 'king-crown';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.copy(CROWN.at);
    mesh.rotation.copy(CROWN.turn);
    return mesh;
  }

  private body: Rapier.Collider | null = null;

  /** Nobody walks through him; on the throne the throne itself is in the way. */
  private stand(): void {
    this.physics.removeCollider(this.body);
    const { x, y, z } = this.rig.root.position;
    this.body = this.place === 'throne' ? null : this.physics.addCylinder(x, y, z, 0.38, 2);
  }

  /** Put him where he is now, at once. */
  private settle(): void {
    const city = this.place === 'city';
    for (const part of this.regal) part.visible = !city;
    if (this.crown) this.crown.visible = city;
    // On the throne he would lie on it, and it would hang through the seat.
    if (this.suit?.cape) this.suit.cape.visible = this.place !== 'throne';
    this.rest.weight = this.place === 'throne' ? 1 : 0;
    this.rest.seat = this.place === 'throne' ? this.seat : STERN;
    this.stroke.on = this.stands = false;
    this.facing = this.wanted = this.along + (city ? IN_CITY.yaw : 0);
    this.rig.root.position.copy(this.spots[this.place]);
    this.rig.root.rotation.y = this.facing;
    this.rig.resetSprings();
    this.stand();
  }

  /** For pictures and checks. */
  put(place: KingPlace | null, grave: boolean | null = this.forced): void {
    this.held = place;
    this.forced = grave;
    if (place && place !== this.place) {
      this.place = place;
      this.settle();
      this.turn.jump(grave === true);
    }
  }

  private get memory(): KingMemory {
    return this.host?.memory() ?? this.nobody;
  }

  state(): { place: KingPlace; talks: number; grave: number; far: number; line: string | null; at: number[]; chin: boolean } {
    return { place: this.place, talks: this.memory.talks, grave: this.turn.flame, far: this.far, line: this.line?.text ?? null, at: this.rig.root.position.toArray(), chin: this.stroke.on };
  }

  /** `hero`: where the player stands. */
  update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    const dragon = this.dragon();
    const wish = this.held ?? kingWish(this.memory.talks, mood.hour);
    const place = this.held ?? kingPlace(this.memory.talks, mood.hour, dragon?.home ?? false);
    if (!this.line && place !== this.place) {
      const [a, b] = [this.spots[this.place], this.spots[place]];
      if (mayMove([hero.x, hero.z], [a.x, a.z], [b.x, b.z])) {
        this.place = place;
        this.settle();
      }
    }
    if (dragon) {
      dragon.attended = this.place === 'dragon';
      dragon.awaited = wish === 'dragon';
    }
    const { root } = this.rig;
    this.far = Math.hypot(root.position.x - hero.x, root.position.z - hero.z);
    // His meshes are never culled by the camera: far off they must not be there at all.
    root.visible = this.far < SEEN;
    this.things.visible = Math.hypot(this.things.position.x - hero.x, this.things.position.z - hero.z) < SEEN;
    if (!root.visible) {
      if (dragon) dragon.roused = false;
      gloom.dark = gloom.light = 0;
      this.flame.mesh.visible = false;
      return;
    }
    const { turn } = this;
    const grave = this.forced ?? Boolean(this.line?.grave);
    const beat = turn.update(dt, grave);
    if (beat) this.host?.beat(beat, _v.copy(root.position).setY(root.position.y + 1));
    const k = turn.pose * turn.pose * (3 - 2 * turn.pose);
    // The smile goes first of all.
    this.input.mood = grave ? (turn.shade > 0.05 ? 'angry' : 'calm') : this.line ? 'victory' : 'tender';
    if (this.place === 'throne') this.sit(k);
    else {
      if (this.place === 'dragon') this.byDragon(dragon, k);
      this.rest.weight = k;
      this.rest.at.set(root.position.x, root.position.y + this.hipsHigh, root.position.z);
    }
    this.greeted = Math.max(0, this.greeted - dt);
    if (this.place === 'city') {
      const at = this.greeted > 0 ? this.wanted : this.along + IN_CITY.yaw;
      this.facing += wrap(at - this.facing) * (1 - Math.exp(-6 * dt));
      root.rotation.y = this.facing;
    }
    this.input.elapsed = elapsed;
    this.input.rest = this.rest;
    this.input.stroke = this.stroke;
    // The air runs to him and up; when the flame breaks out it throws hair and cape high, and then only carries them.
    this.input.airflow.set(Math.sin(elapsed * 0.7) * 0.25, turn.draw * 1.6, Math.cos(elapsed * 0.5) * 0.2);
    this.input.charge = 0.1 * turn.draw + 0.14 * turn.flame + 0.5 * turn.burst;
    this.rig.update(dt * (1 - 0.94 * turn.still), this.input);
    const head = this.rig.bones.get('Head')?.getWorldPosition(_v).y ?? root.position.y + 1.8;
    this.shade.set(turn.shade, turn.eyes, root.position.y, head);
    this.flame.foot.copy(root.position);
    if (this.place === 'throne') this.flame.foot.set(0, STEP, 0.55).applyMatrix4(this.castle.matrixWorld);
    this.flame.ground = this.place === 'throne' ? 0.9 : 2.6;
    this.flame.update(dt, turn.flame, turn.draw, turn.burst);
    this.darken(dragon, grave, elapsed);
    if (this.fire) {
      this.fire.scale.set(1 + 0.05 * Math.sin(elapsed * 2.3), 1 + 0.035 * Math.sin(elapsed * 3.1 + 1), 1);
      this.cel.look.glow.value = 0.85 + 0.1 * Math.sin(elapsed * 2.1) + 0.5 * turn.flame;
    }
  }

  /** The air round him: light and colour go as the shadow climbs him, and his dragon starts up. In the open city less of it. */
  private darken(dragon: WhiteDragon | null, grave: boolean, elapsed: number): void {
    const { turn } = this;
    if (dragon) dragon.roused = grave && this.place !== 'city' && turn.breath + turn.shade > 0.05;
    const near = 1 - THREE.MathUtils.smoothstep(this.far, 14, 30);
    gloom.at.copy(this.rig.root.position).setY(this.rig.root.position.y + 1.1);
    // Before the shadow has reached his face the hall is dark already.
    const gone = 1 - Math.min(1, 0.45 * turn.breath + 0.75 * turn.shade + 0.4 * turn.flame);
    gloom.dark = near * (1 - gone * gone) * (this.place === 'city' ? 0.72 : 1);
    gloom.light = near * (turn.flame * (0.8 + 0.12 * Math.sin(elapsed * 9.1) * Math.sin(elapsed * 5.3)) + 2.2 * turn.burst);
  }

  private sit(k: number): void {
    const { root } = this.rig;
    seatBetween(LOUNGE.seat, UPRIGHT.seat, k, this.seat);
    // The breath he draws lifts his chest.
    (this.seat.turns.spine_02 as [number, number, number])[0] -= 0.13 * this.turn.breath;
    this.rest.at.lerpVectors(LOUNGE.hips, UPRIGHT.hips, k);
    // Swinging both legs back over the armrest he rises a little.
    this.rest.at.y += 0.16 * Math.sin(Math.PI * k);
    root.position.set(this.rest.at.x, STEP, this.rest.at.z);
    this.castle.localToWorld(root.position);
    this.castle.localToWorld(this.rest.at);
    root.rotation.y = this.along + THREE.MathUtils.lerp(LOUNGE.yaw, UPRIGHT.yaw, k);
  }

  /** Beside its chin, wherever that came to lie. */
  private stands = false;

  private byDragon(dragon: WhiteDragon | null, k: number): void {
    if (!dragon) return;
    const { root } = this.rig;
    const there = dragon.chin(_v);
    if (!there) this.stands = false;
    if (there && !this.stands) {
      this.stands = true;
      // He stands where its chin came to lie.
      const way = this.along + BY_CHIN.way;
      this.spots.dragon.set(_v.x + Math.sin(way) * BY_CHIN.far, this.castle.localToWorld(this.stroke.from.copy(LAIR)).y, _v.z + Math.cos(way) * BY_CHIN.far);
      root.position.copy(this.spots.dragon);
      root.rotation.y = this.facing = way + Math.PI + BY_CHIN.aside;
      this.stand();
    }
    // In earnest he takes his hand from it.
    this.stroke.on = there && k < 0.15;
    if (!there) return;
    const [x, z] = [Math.sin(this.along) * BY_CHIN.along, Math.cos(this.along) * BY_CHIN.along];
    this.stroke.from.set(_v.x - x, _v.y, _v.z - z);
    this.stroke.to.set(_v.x + x, _v.y, _v.z + z);
  }

  // ---- talking ---------------------------------------------------------------

  /** How far he is, if he can be spoken to from there: on his throne from the foot of its steps. */
  near(x: number, z: number, reach: number): number | null {
    const { x: kx, z: kz } = this.rig.root.position;
    const d = Math.hypot(kx - x, kz - z);
    return this.rig.root.visible && d < reach + (this.place === 'throne' ? 2.2 : 0.4) ? d : null;
  }

  face(out: THREE.Vector3): boolean {
    const head = this.rig.bones.get('Head');
    if (!head || this.far > 12) return false;
    head.getWorldPosition(out);
    out.y += 0.06;
    return true;
  }

  greet(x: number, z: number): void {
    this.greeted = 2.5;
    this.wanted = Math.atan2(x - this.rig.root.position.x, z - this.rig.root.position.z);
  }

  voice(): Voice {
    return kingVoice(this.place, this.memory, this.host?.knows() ?? { name: 'traveller', stones: 0, warden: false, family: 'katana' });
  }

  /** Which of his lines is up; null: they part. */
  said(line: Line | null): void {
    const { memory } = this;
    if (line && !this.line) {
      this.before = { bond: memory.bond, step: memory.step, talks: memory.talks };
      this.gained = 0;
    }
    const over = this.line !== null && line === null;
    this.line = line;
    if (!over) return;
    kingParts(memory, this.place, this.before);
    this.host?.parted();
  }

  hears(choice: Choice): void {
    this.gained += kingHears(this.memory, choice, this.host?.knows() ?? { name: 'traveller', stones: 0, warden: false, family: 'katana' }, this.gained);
  }

  /** A grave line waits until he has turned. */
  get ready(): boolean {
    return !this.line?.grave || this.turn.ready;
  }

  dispose(): void {
    this.physics.removeCollider(this.body);
    this.body = null;
    if (this.crown) (this.crown as THREE.Mesh).geometry.dispose();
    gloom.dark = gloom.light = 0;
    this.flame.dispose();
    this.cel.dispose();
    this.rig.dispose();
    this.group.removeFromParent();
  }
}
