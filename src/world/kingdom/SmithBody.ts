import type * as Rapier from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { newFriend, type Friend } from '../../game/friends';
import type { Choice, Line } from '../../game/talk';
import { Stance } from '../../game/stance';
import type { Physics } from '../../physics/Physics';
import type { RigInput } from '../../visuals/hero/HeroRig';
import type { Rest, Seat } from '../../visuals/hero/RestPose';
import type { NamedSteel } from '../../visuals/hero/procedural/NamedBlade';
import { CelKit } from '../../visuals/vrm/celKit';
import type { VrmHeroRig } from '../../visuals/vrm/VrmHeroRig';
import { mood } from '../anime/moods';
import type { Stand } from './plan';
import { bladeNews, smithHears, smithParts, smithTakes, smithTalk, type Offered } from './smithTalk';
import { bar, ForgeAir, furniture, hammer, HAMMER, mug, TONGS, tongs } from './smithTools';
import type { SmithKnows } from './smithTopics';
import { BLOW, FORGE, SmithRound, standsAt, swingOf, type Act } from './smithWork';
import type { Voice } from './voices';

/** Drawn from here in, m: beyond it nothing of him is there. */
const SEEN = 60;

type Limbs = Seat['limbs'];
/** Feet planted a shoulder's width apart, the back straight. */
const FEET: Limbs = {
  thigh_l: ['calf_l', 0.16, -1, 0.1], calf_l: ['foot_l', 0.04, -1, -0.1], foot_l: ['ball_l', 0.34, -0.42, 0.85],
  thigh_r: ['calf_r', -0.16, -1, 0.1], calf_r: ['foot_r', -0.04, -1, -0.1], foot_r: ['ball_r', -0.34, -0.42, 0.85],
};
const arm = (s: 'l' | 'r', up: readonly [number, number, number], low: readonly [number, number, number], hand = low): Limbs => ({
  [`upperarm_${s}`]: [`lowerarm_${s}`, ...up], [`lowerarm_${s}`]: [`hand_${s}`, ...low], [`hand_${s}`]: [`middle_01_${s}`, ...hand],
});
const pose = (back: number, head: number, left: Limbs, right: Limbs, legs = FEET, twist = 0): Seat => ({
  turns: { pelvis: [0, 0, 0], spine_02: [back, twist, 0], neck_01: [head * 0.4, 0, 0], Head: [head * 0.6, -twist * 0.6, 0] }, limbs: { ...legs, ...left, ...right },
});
/** The left hand holds the iron on the anvil. */
const HOLDS = arm('l', [0.42, -0.78, 0.46], [-0.42, -0.28, 0.86]);
const FIST_L = arm('l', [0.72, -0.62, -0.3], [-0.52, -0.62, 0.6], [-0.7, -0.6, 0.3]);
const FIST_R = arm('r', [-0.72, -0.62, -0.3], [0.52, -0.62, 0.6], [0.7, -0.6, 0.3]);
const RAISED = pose(-0.06, 0.24, HOLDS, arm('r', [-0.62, -0.1, 0.4], [-0.1, 0.96, 0.05], [0, 0.85, -0.3]), FEET, -0.16);
const STRUCK = pose(0.26, 0.2, HOLDS, arm('r', [-0.4, -0.72, 0.55], [0.3, -0.3, 0.9]), FEET, 0.1);
const POSES: Readonly<Record<Exclude<Act, 'strike'> | 'lean' | 'proud' | 'carry' | 'drink', Seat>> = {
  // The back of the forearm over the brow.
  wipe: pose(-0.03, -0.12, HOLDS, arm('r', [-0.74, 0.22, 0.64], [0.7, 0.6, 0.02], [0.86, 0.3, -0.05])),
  quench: pose(0.3, 0.12, arm('l', [0.2, -0.75, 0.62], [-0.16, -0.55, 0.82]), FIST_R),
  heat: pose(0.1, 0.02, arm('l', [0.2, -0.6, 0.72], [-0.1, 0.06, 1]), FIST_R),
  // Both hands on the hammer that stands on its head on the anvil.
  lean: pose(0.06, -0.04, FIST_L, arm('r', [-0.36, -0.75, 0.52], [0.3, -0.16, 0.92], [0.2, -0.4, 0.88])),
  proud: pose(-0.04, -0.02, FIST_L, FIST_R),
  carry: pose(0, 0, arm('l', [0.3, -0.92, 0.12], [-0.1, -0.25, 0.95]), arm('r', [-0.36, -0.92, 0.02], [0.02, -0.8, 0.45])),
  rest: pose(0.14, 0.02, arm('l', [0.42, -0.8, 0.38], [-0.3, -0.42, 0.85]), arm('r', [-0.4, -0.78, 0.44], [0.1, -0.1, 0.98]), {
    thigh_l: ['calf_l', 0.42, -0.1, 0.9], calf_l: ['foot_l', 0.06, -1, 0.02], foot_l: ['ball_l', 0.34, -0.4, 0.85],
    thigh_r: ['calf_r', -0.42, -0.1, 0.9], calf_r: ['foot_r', -0.06, -1, 0.1], foot_r: ['ball_r', -0.34, -0.4, 0.85],
  }),
  drink: pose(-0.08, -0.34, arm('l', [0.42, -0.8, 0.38], [-0.3, -0.42, 0.85]), arm('r', [-0.42, -0.2, 0.88], [0.66, 0.74, -0.14], [0.8, 0.4, -0.42]), {
    thigh_l: ['calf_l', 0.42, -0.1, 0.9], calf_l: ['foot_l', 0.06, -1, 0.02], foot_l: ['ball_l', 0.34, -0.4, 0.85],
    thigh_r: ['calf_r', -0.42, -0.1, 0.9], calf_r: ['foot_r', -0.06, -1, 0.1], foot_r: ['ball_r', -0.34, -0.4, 0.85],
  }),
};
const copy = (s: Seat): Seat => structuredClone(s) as Seat;
/** `out` goes the share `k` of the way to `to`. */
function toward(out: Seat, to: Seat, k: number): void {
  for (const name in out.turns) for (let i = 0; i < 3; i++) (out.turns[name] as unknown as number[])[i] += (to.turns[name][i] - out.turns[name][i]) * k;
  for (const name in out.limbs) for (let i = 1; i < 4; i++) (out.limbs[name] as unknown as number[])[i] += ((to.limbs[name][i] as number) - (out.limbs[name][i] as number)) * k;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _iron = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** What he needs of the game: his memory of the player, what is in their bag for him, and somebody who hears the hammer. */
export interface SmithHost {
  memory(): Friend | null;
  knows(): SmithKnows;
  offered(): Offered[];
  /** Out of the bag, or false if it is gone. */
  give(id: string): boolean;
  day(): number;
  parted(): void;
  /** The sword he makes for them, with their name on it; null without its files. */
  steel(): Promise<NamedSteel | null>;
  /** It is theirs. */
  bestow(): void;
  sound(what: 'strike' | 'quench', at: THREE.Vector3): void;
}
const NOBODY: SmithKnows = { name: 'traveller', family: 'katana', stones: 0, warden: false, king: 0 };

/** Borin Emberhand at his forge (#285; assets-src/characters/smith.py): `smithWork.ts` says what he does, `smithTalk.ts` what he says. */
export class SmithBody {
  readonly group = new THREE.Group();
  host: SmithHost | null = null;
  readonly round = new SmithRound();
  /** For pictures: he stays at this. */
  held: Act | null = null;
  private readonly shop: THREE.Matrix4;
  private readonly along: number;
  private readonly cel = new CelKit();
  private readonly iron = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private readonly hammer: THREE.Group;
  private readonly tongs: THREE.Group;
  private readonly bar: THREE.Mesh;
  private readonly mug: THREE.Group;
  private readonly stands: THREE.Group;
  private readonly air = new ForgeAir();
  private readonly bodies: Rapier.Collider[] = [];
  private readonly seat = copy(POSES.proud);
  private readonly aim = copy(RAISED);
  private readonly rest: Rest = { kind: 'sit', weight: 1, at: new THREE.Vector3(), seat: this.seat };
  private readonly input: RigInput;
  private readonly nobody = newFriend();
  private readonly hipsHigh: number;
  /** Where the hammer meets the steel, where the tub's water is, and where the hammer lies when nobody holds it: world. */
  private readonly steel = new THREE.Vector3();
  private readonly water = new THREE.Vector3();
  private body: Rapier.Collider | null = null;
  private stood = '';
  private line: Line | null = null;
  private before = { bond: 0, step: 0, talks: 0 };
  private saidThings = 0;
  private greeted = 0;
  private wanted = 0;
  private facing = 0;
  private far = Infinity;
  private hissed = false;
  /** Blows struck, and how far from the steel the hammer's head was at the last one, m. */
  private blows = 0;
  private gap = 0;
  /** 0 the hammer up … 1 down; how far the mug is at his mouth. */
  private sip = 0;

  constructor(readonly rig: VrmHeroRig, shop: Stand, private readonly physics: Physics) {
    this.group.name = 'smith';
    this.shop = new THREE.Matrix4().makeRotationY(shop.yaw).setPosition(shop.x, shop.y, shop.z);
    this.along = shop.yaw;
    const { root } = rig;
    root.updateWorldMatrix(true, true);
    this.hipsHigh = (rig.bones.get('pelvis')?.getWorldPosition(_v).y ?? 0.6) - root.position.y - 0.012;
    rig.emptyHands = true;
    // The kit without a scabbard; `update` closes both hands on what is laid into them.
    rig.setClass('mage', 'runehands');
    const stance = new Stance();
    stance.force('rest', true);
    this.input = {
      speed: 0, grounded: true, verticalSpeed: 0, flight: 0, dashing: false, dead: false, victory: false, turnRate: 0, accel: 0,
      localVelocityX: 0, localVelocityZ: 0, elapsed: 0, airflow: new THREE.Vector3(), mood: 'calm', stance, rest: this.rest,
    };
    const { anvil, floor, top, tub, keg } = FORGE;
    this.steel.set(anvil.x, top + 0.012, anvil.z).applyMatrix4(this.shop);
    this.water.set(tub.x, floor + tub.high + 0.02, tub.z).applyMatrix4(this.shop);
    this.air.floor = shop.y + floor + 0.01;
    this.stands = this.made(furniture());
    this.stands.matrixAutoUpdate = false;
    this.stands.matrix.copy(this.shop);
    this.hammer = this.made(hammer());
    this.tongs = this.made(tongs());
    this.bar = new THREE.Mesh(bar(), this.iron);
    this.tongs.add(this.bar);
    this.mug = this.made(mug());
    this.group.add(root, this.stands, this.hammer, this.tongs, this.mug, this.air.group);
    for (const [q, r, h] of [[tub, 0.32, tub.high], [keg, 0.27, keg.high]] as const) {
      _v.set(q.x, floor, q.z).applyMatrix4(this.shop);
      this.bodies.push(physics.addCylinder(_v.x, _v.y, _v.z, r, h));
    }
    this.facing = this.wanted = this.along + this.round.yaw;
    this.place(0);
    this.stand();
  }

  private made(geometry: THREE.BufferGeometry): THREE.Group {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, this.cel.look.surface);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }

  /** Nobody walks through him; while he walks he gives way himself. */
  private stand(): void {
    const at = this.round.walks ? '' : this.round.at;
    if (at === this.stood) return;
    this.stood = at;
    this.physics.removeCollider(this.body);
    this.body = null;
    if (!at) return;
    const { x, y, z } = this.rig.root.position;
    this.body = this.physics.addCylinder(x, y, z, 0.36, 1.35);
  }

  /** The sword he makes for a close friend: offered, in the making, lying there. */
  private get news(): ReturnType<typeof bladeNews> {
    return bladeNews(this.memory, this.host?.day() ?? 0);
  }

  /** It lies on the anvil until it is taken. */
  private show(ready: boolean): void {
    if (this.gift) this.gift.visible = ready;
    if (!ready || this.gift || this.asked) return;
    this.asked = true;
    void this.host?.steel().then((steel) => {
      const family = this.host?.knows().family === 'katana' ? 'katana' : 'longsword';
      const model = steel?.models[family];
      if (!steel || !model) return;
      const gift = (this.gift = new THREE.Group());
      const { surface, outline } = this.cel.look;
      gift.name = 'smith-gift';
      gift.add(new THREE.Mesh(model.body.geometry, surface), steel.engraving(family));
      if (outline) gift.add(new THREE.Mesh(model.body.hull, outline));
      gift.children[0].castShadow = true;
      // Flat along the anvil, its grip over the horn, its name to be read by whoever stands before it.
      const { anvil, top } = FORGE;
      gift.matrixAutoUpdate = false;
      gift.matrix.copy(this.shop).multiply(_m.makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, 0, anvil.turn - Math.PI / 2)).setPosition(anvil.x - 0.42 * Math.cos(anvil.turn), top + 0.028, anvil.z + 0.42 * Math.sin(anvil.turn)));
      this.group.add(gift);
    });
  }
  private gift: THREE.Group | null = null;
  private asked = false;

  private get talks(): boolean {
    return this.line !== null;
  }

  private place(dt: number): void {
    const { round } = this;
    const { root } = this.rig;
    root.position.set(round.x, standsAt(round.x, round.z), round.z).applyMatrix4(this.shop);
    const tub = Math.atan2(FORGE.tub.x - round.x, FORGE.tub.z - round.z);
    const work = this.along + (round.act === 'quench' && !round.walks && !this.talks ? tub : round.yaw);
    const to = (this.greeted > 0 || this.talks) && !round.walks ? this.along + round.yaw + THREE.MathUtils.clamp(wrap(this.wanted - this.along - round.yaw), -0.95, 0.95) : work;
    this.facing += wrap(to - this.facing) * (1 - Math.exp(-(round.walks ? 8 : 5) * dt));
    root.rotation.y = this.facing;
  }

  update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    const { round, rig } = this;
    const { root } = rig;
    this.far = Math.hypot(root.position.x - hero.x, root.position.z - hero.z);
    this.group.visible = root.visible = this.far < SEEN;
    if (!root.visible) return;
    this.greeted = Math.max(0, this.greeted - dt);
    if (this.held && (round.act !== this.held || round.walks)) round.jump(this.held);
    const { news } = this;
    // Done: he stands behind it and waits. In the making: he works through the night.
    const waits = news === 'ready' && round.at === 'anvil' && !round.walks;
    this.show(news === 'ready');
    const lands = round.update(dt, this.held ? (this.held === 'rest' ? 22 : 12) : news === 'ready' || news === 'busy' ? 12 : mood.hour, this.talks || waits);
    this.place(dt);
    this.stand();
    if (lands) {
      this.air.burst(this.steel, 9 + Math.floor(Math.random() * 7), round.heat);
      this.host?.sound('strike', this.steel);
    }
    const act = round.walks ? null : round.act;
    const still = this.talks || this.greeted > 0 || waits;
    // What the hands do, and how fast they get there.
    const blow = act === 'strike' ? round.t % BLOW.every : 0;
    if (act === null) toward(this.seat, POSES.carry, 1 - Math.exp(-7 * dt));
    else if (act === 'strike' && !(still && (blow < 0.12 || blow > BLOW.lands + 0.2))) {
      const k = swingOf(blow);
      toward(this.aim, RAISED, 1);
      toward(this.aim, STRUCK, k);
      toward(this.seat, this.aim, 1 - Math.exp(-26 * dt));
    } else {
      this.sip = act === 'rest' && !this.talks ? THREE.MathUtils.smoothstep(Math.sin(elapsed * 0.62), 0.82, 0.95) : 0;
      const to = act === 'rest' ? (this.sip > 0.5 ? POSES.drink : POSES.rest) : waits ? POSES.proud : still ? (act === 'heat' ? POSES.heat : POSES.lean) : POSES[act === 'strike' ? 'lean' : act];
      toward(this.seat, to, 1 - Math.exp(-(act === 'rest' ? 3.4 : 6.5) * dt));
    }
    // Breath, and with a full chest behind every word.
    const breath = Math.sin(elapsed * (this.talks ? 2.6 : 1.7)) * 0.012;
    const spine = this.seat.turns.spine_02 as unknown as number[];
    spine[0] -= breath * dt * 8;
    const sits = act === 'rest';
    this.rest.weight = THREE.MathUtils.clamp(this.rest.weight + (act === null ? -dt / 0.3 : dt / 0.45), 0, 1);
    this.rest.at.set(root.position.x, root.position.y + (sits ? FORGE.keg.high + 0.12 : this.hipsHigh), root.position.z);
    this.input.elapsed = elapsed;
    this.input.speed = act === null && !this.talks ? 0.85 : 0;
    this.input.localVelocityZ = this.input.speed;
    this.input.mood = this.talks ? 'tender' : sits ? 'tender' : 'calm';
    rig.update(dt, this.input);
    // What it carries (nothing) would open them again.
    rig.graph.setGrip(true, true);
    this.hold(act, still);
    this.hammer.visible = this.tongs.visible = !waits;
    // What lies in the tongs is a whole blade this time.
    const long = news === 'busy' ? 2.2 : 1;
    this.bar.scale.y = long;
    this.bar.position.y = TONGS * 0.86 * (1 - long);
    if (lands) {
      this.blows++;
      this.gap = _w.set(0, HAMMER, 0).applyQuaternion(this.hammer.quaternion).add(this.hammer.position).distanceTo(this.steel);
    }
    // In the water it hisses once and steams until it is cold.
    const dips = act === 'quench' && !still && round.t > 0.9;
    if (dips && !this.hissed) this.host?.sound('quench', this.water);
    this.hissed = dips;
    if (dips && round.t < 3.1) this.air.puff(this.water, dt);
    this.air.update(dt);
    const h = round.heat;
    this.iron.color.copy(_iron.setRGB(0.09 + 2.6 * h ** 1.4, 0.09 + 1.05 * h ** 2.4, 0.1 + 0.22 * h ** 4));
  }

  /** The palm of a hand, world. */
  private palm(side: 'l' | 'r', out: THREE.Vector3): THREE.Vector3 {
    const [a, b] = [this.rig.bones.get(`hand_${side}`), this.rig.bones.get(`middle_01_${side}`)];
    a!.getWorldPosition(out);
    return b ? out.lerp(b.getWorldPosition(_w), 0.82) : out;
  }

  /** Something long along `dir` (world) from `at`, its face to the ground. */
  private lay(thing: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3): void {
    _y.copy(dir).normalize();
    _z.copy(UP).addScaledVector(_y, -UP.dot(_y));
    if (_z.lengthSq() < 1e-4) _z.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    _z.normalize();
    _x.crossVectors(_y, _z);
    thing.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    thing.position.copy(at);
  }

  /** The body's own way (x its left, y up, z ahead), world. */
  private way(x: number, y: number, z: number): THREE.Vector3 {
    const [s, c] = [Math.sin(this.facing), Math.cos(this.facing)];
    return _x.set(x * c + z * s, y, -x * s + z * c);
  }

  /** Each tool is in the hand that needs it, or lies on the anvil. */
  private hold(act: Act | null, still: boolean): void {
    const { round, hammer, tongs, mug } = this;
    const atAnvil = act === 'strike' || act === 'wipe' || act === 'quench';
    const turn = this.along + FORGE.anvil.turn;
    mug.visible = act === 'rest';
    if (mug.visible) {
      this.palm('r', _v);
      this.lay(mug, _v, this.way(0.05, 1, this.sip * -0.9));
      mug.rotateY(-Math.PI / 2);
    }
    if (atAnvil && act !== 'quench') {
      this.palm('r', _v);
      const down = act === 'strike' && !(still && round.t % BLOW.every > BLOW.lands + 0.2) ? swingOf(round.t % BLOW.every) : still ? 1 : 0;
      // The head comes down exactly on the steel.
      _d.copy(this.steel).addScaledVector(UP, 0.075).sub(_v).normalize();
      const up = act === 'wipe' ? this.way(0.1, 0.5, 0.86) : this.way(-0.1, 0.72, -0.62);
      this.lay(hammer, _v, up.normalize().lerp(_d, down ** 1.5));
    } else {
      // Laid across the anvil's end.
      _v.set(FORGE.anvil.x + 0.32, FORGE.top + 0.045, FORGE.anvil.z - 0.16).applyMatrix4(this.shop);
      this.lay(hammer, _v, _w.set(Math.sin(turn + 0.5), 0.02, Math.cos(turn + 0.5)));
    }
    if (act === 'rest' || (still && atAnvil)) {
      _v.set(FORGE.anvil.x - 0.42, FORGE.top + 0.016, FORGE.anvil.z + 0.1).applyMatrix4(this.shop);
      this.lay(tongs, _v, _w.set(Math.cos(turn), 0, -Math.sin(turn)));
    } else {
      this.palm('l', _v);
      if (act === 'strike' || act === 'wipe') _d.copy(this.steel).sub(_v);
      else if (act === 'quench') _d.copy(this.water).addScaledVector(UP, round.t < 0.7 ? 0.35 : -0.22).sub(_v);
      else _d.copy(this.way(0, act === 'heat' ? 0.05 : -0.15, 1));
      this.lay(tongs, _v, _d);
    }
  }

  /** For pictures and checks. */
  put(act: Act | null): void {
    this.held = act;
    if (act) {
      this.round.jump(act);
      this.facing = this.along + this.round.yaw;
      this.stood = '-';
    }
  }

  state(): { act: Act; walks: boolean; heat: number; line: string | null; at: number[]; memory: Friend; far: number; yaw: number; blows: number; gap: number } {
    const { round } = this;
    return { act: round.act, walks: round.walks, heat: round.heat, line: this.line?.text ?? null, at: this.rig.root.position.toArray(), memory: this.memory, far: this.far, yaw: this.facing, blows: this.blows, gap: this.gap };
  }

  // ---- talking ---------------------------------------------------------------

  private get memory(): Friend {
    return this.host?.memory() ?? this.nobody;
  }

  /** Over the anvil one speaks to him from the street's side. */
  near(x: number, z: number, reach: number): number | null {
    const d = Math.hypot(this.rig.root.position.x - x, this.rig.root.position.z - z);
    return this.rig.root.visible && d < reach + 0.7 ? d : null;
  }

  face(out: THREE.Vector3): boolean {
    const head = this.rig.bones.get('Head');
    if (!head || this.far > 12) return false;
    head.getWorldPosition(out);
    out.y += 0.12;
    return true;
  }

  greet(x: number, z: number): void {
    this.greeted = 1.6;
    this.wanted = Math.atan2(x - this.rig.root.position.x, z - this.rig.root.position.z);
  }

  voice(): Voice {
    const talk = (): ReturnType<typeof smithTalk> => smithTalk(this.memory, this.host?.knows() ?? NOBODY, this.host?.offered() ?? [], this.host?.day() ?? 0, mood.hour);
    return {
      name: 'Borin Emberhand', trade: 'Master smith', lines: [],
      get talk() {
        return talk();
      },
    };
  }

  said(line: Line | null): void {
    const { memory } = this;
    if (line && !this.line) {
      this.before = { bond: memory.bond, step: memory.step, talks: memory.talks };
      this.saidThings = 0;
    }
    const over = this.line !== null && line === null;
    this.line = line;
    if (!over) return;
    this.greeted = 0;
    smithParts(memory, this.before, this.saidThings, this.host?.day() ?? 0);
    this.host?.parted();
  }

  hears(choice: Choice): void {
    const id = choice.id.startsWith('gift=') ? choice.id.slice(5) : null;
    const thing = id && this.host?.offered().find((o) => o.id === id);
    if (thing && this.host?.give(thing.id)) smithTakes(this.memory, thing.kind, this.host.day());
    // Before it is noted: afterwards it is no longer in the making.
    const theirs = choice.id.startsWith('blade=') && this.news === 'ready';
    this.saidThings += smithHears(this.memory, choice, this.host?.knows() ?? NOBODY, this.host?.day() ?? 0);
    if (theirs) this.host?.bestow();
  }

  dispose(): void {
    for (const b of [...this.bodies, this.body]) this.physics.removeCollider(b);
    this.body = null;
    for (const thing of [this.hammer, this.tongs, this.mug, this.stands]) thing.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.iron.dispose();
    this.air.dispose();
    this.cel.dispose();
    this.rig.dispose();
    this.group.removeFromParent();
  }
}
