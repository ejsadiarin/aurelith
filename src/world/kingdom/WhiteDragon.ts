import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { MeshShape } from '../../physics/Physics';
import { mood } from '../anime/moods';

/* Its own space: +z is where it looks, y up, the floor under its belly at 0. The castle's: +z out of the gate, y = 0 the hall's floor. */

/** Where it lies in the castle. */
export const LAIR = new THREE.Vector3(-1.4, 0.92, -15.4);
/** The point it turns about in the air, in its own space. */
const HEART = new THREE.Vector3(0, 2.9, 0.4);
/** Over the great arches: here climbing ends and the round over the city begins and ends. */
const GATE_OF_SKY = new THREE.Vector3(0, 133, -12.5);
/** The round over the capital, in the castle's space. It comes in from the side, clear of the tall watchtower. */
const ROUND = new THREE.CatmullRomCurve3(
  ([[0, 133, -12.5], [10, 136, 40], [70, 122, 140], [190, 100, 130], [255, 88, -20], [190, 84, -190], [10, 92, -262], [-190, 86, -190], [-262, 78, 10], [-190, 72, 190], [-40, 70, 250], [120, 84, 215], [215, 104, 70], [150, 124, -25], [60, 132, -18], [0, 133, -12.5]] as const).map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal',
);
const SPEED = 17;
/** Seconds: how long it rests between two flights, gathers itself, climbs, comes down, folds up. */
const TIME = { rest: 75, crouch: 2.4, climb: 9.5, down: 10, fold: 2.6 } as const;
/** It lies down for the night, and wakes, in this many seconds. */
const TO_BED = 7;
/** By then it is on its way home (hours). */
const DAY = { from: 7, to: 18.2, sleep: 20, wake: 6 } as const;
/** So near one has met it. */
const MET = 25;
/** It watches whoever is this near: fully, and no longer (metres from its bed). */
const WATCH = { full: 27, gone: 33 } as const;
/** How far its head turns to a side, up and down from where it rests (radians), and how quickly it follows. */
const GAZE = { side: 1.2, up: 0.5, down: 0.8, rate: 2.1 } as const;
/** How much of that each joint takes, from the neck's root to the head: to the side, and up or down. */
const SHARE: Readonly<Record<string, readonly [number, number]>> = { neck1: [0.06, 0], neck2: [0.16, 0.04], neck3: [0.3, 0.1], neck4: [0.48, 0.2], neck5: [0.7, 0.45], head: [1, 1] };
/** The first time somebody stands before it, it lowers its head: seconds, and radians down each joint. */
const BOW = { down: [0.8, 3], up: [5, 7.6] } as const;
const BOW_BY: Readonly<Record<string, number>> = { neck1: 0.2, neck2: 0.42, neck3: 0.62, neck4: 0.66, neck5: 0.5, head: 0.3 };

/** Where to turn the head from `from` (looking along +z) to see `to`: radians to its left and down. Somebody behind it, or right under its chin, is let go. */
export function gaze(from: THREE.Vector3, to: THREE.Vector3): { side: number; down: number } {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const flat = Math.hypot(x, z);
  const side = Math.atan2(x, z);
  const seen = 1 - THREE.MathUtils.smootherstep(Math.abs(side), 1.9, 2.7);
  return {
    side: THREE.MathUtils.clamp(side, -GAZE.side, GAZE.side) * seen * THREE.MathUtils.smootherstep(flat, 0.5, 3),
    down: Math.atan2(from.y - to.y, flat) * seen,
  };
}

type Dir = readonly [number, number, number];
type Pose = Readonly<Record<string, Dir>>;

/** Asleep: the neck laid down before it, the head on the floor between the paws, wings drawn close. L = its own left (+x); R mirrors. */
const SLEEP: Pose = {
  breast: [0, -0.12, 1], neck1: [0.3, -0.5, 0.85], neck2: [0.42, -0.42, 0.85], neck3: [0.2, -0.24, 0.95], neck4: [-0.2, -0.1, 0.97], neck5: [-0.5, -0.05, 0.85], head: [-0.55, -0.03, 0.85],
  armL: [0.52, 0.12, -0.84], foreL: [0.12, 0.3, 0.95], f1L: [0, -0.08, -1], f2L: [0.08, -0.2, -0.97], f3L: [0.12, -0.33, -0.93], f4L: [0.08, -0.45, -0.89],
};
/** In the air: stretched out, legs laid back. The wings are worked out beat by beat. */
const FLY: Pose = {
  hips: [0, 0, -1], spine: [0, 0.02, 1], chest: [0, 0.04, 1], breast: [0, 0.16, 1], neck1: [0, 0.3, 0.95], neck2: [0, 0.26, 0.96], neck3: [0, 0.1, 1], neck4: [0, -0.06, 1], neck5: [0, -0.12, 1], head: [0, -0.16, 1],
  legFL: [0.3, -0.45, -0.84], shinFL: [0, -0.1, 0.99], pawFL: [0, -0.86, -0.5], legBL: [0.36, -0.86, -0.18], shinBL: [0.03, -0.32, -0.95], pawBL: [0.02, -0.5, -0.86], toeBL: [0, -0.88, -0.47],
};
const SPINE_UP = ['hips', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'];
const SPINE_ON = ['spine', 'chest', 'breast', 'neck1', 'neck2', 'neck3', 'neck4', 'neck5', 'head'];
const FINGERS = [0.16, 0.74, 1.24, 1.72];

interface Joint {
  bone: THREE.Bone;
  parent: number;
  /** As modelled, in the dragon's space. */
  rest: THREE.Quaternion;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  /** Now. */
  turn: THREE.Quaternion;
  sleep: THREE.Vector3;
  fly: THREE.Vector3;
  wing: 0 | 1 | -1;
  /** Which part of a wing: shoulder, elbow, or how far a finger is fanned. */
  part: 'arm' | 'fore' | number;
  tail: number;
  neck: boolean;
  leg: boolean;
  to: THREE.Vector3;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _to = new THREE.Vector3();
const _up = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const smooth = THREE.MathUtils.smootherstep;

/** The turn that takes one pair (way, back) to another. */
function turnTo(out: THREE.Quaternion, d0: THREE.Vector3, u0: THREE.Vector3, d1: THREE.Vector3, u1: THREE.Vector3): THREE.Quaternion {
  const basis = (d: THREE.Vector3, u: THREE.Vector3, q: THREE.Quaternion): THREE.Quaternion => {
    _a.crossVectors(u, d).normalize();
    _b.crossVectors(d, _a);
    return q.setFromRotationMatrix(_m.makeBasis(_a, _b, d));
  };
  basis(d0, u0, _r).invert();
  return basis(d1, u1, out).multiply(_r);
}

const DRAGON_PARS = /* glsl */ `
varying vec3 vDrP;
varying float vDrA;
vec3 drHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** Scales: x the way to the nearest seam, y the scale's own number, z how far from its middle. */
vec3 drScales(vec3 q) {
  vec3 cell = floor(q), at = fract(q);
  float a = 9.0, b = 9.0, own = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 h = drHash(cell + o);
    float d = length(o + 0.18 + h * 0.64 - at);
    if (d < a) { b = a; a = d; own = h.x; } else if (d < b) b = d;
  }
  return vec3(b - a, own, a);
}
`;

/** Pearl scales drawn in the model's own space, as it was modelled: they stay where they are when it moves. */
function dragonHide(breath: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  material.name = 'white-dragon';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.drBreath = breath;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDrP;\nvarying float vDrA;\nuniform float drBreath;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
  vDrP = position;
  vDrA = color.a;
  // The flanks rise and fall. By place alone, so that all parts move together.
  float drAt = smoothstep(6.5, 1.0, length((position - vec3(0.0, 2.6, 0.6)) * vec3(0.8, 1.0, 0.75)));
  transformed.xy += (position.xy - vec2(0.0, 1.4)) * vec2(0.034, 0.024) * drBreath * drAt * smoothstep(0.2, 1.6, position.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DRAGON_PARS}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float drSeam = 0.0, drDome = 0.0;
  {
    float px = length(fwidth(vDrP));
    float near = vDrA * (1.0 - smoothstep(0.05, 0.16, px));
    if (near > 0.01) {
      // Small on the face, broad on the flanks.
      vec3 s = drScales(vDrP * mix(7.5, 4.3, smoothstep(0.4, 1.0, vDrA)));
      drSeam = (1.0 - smoothstep(0.03, 0.03 + 0.14 + px * 3.0, s.x)) * near;
      drDome = (0.55 - s.z) * near;
      diffuseColor.rgb *= 1.0 + (s.y - 0.5) * 0.16 * near + drDome * 0.18;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.74, 0.68, 0.64), drSeam * 0.6);
    }
  }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
  {
    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
    float h = drDome * 0.12 - drSeam * 0.03;
    vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
    float det = dot(dx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    normal = normalize(abs(det) * normal - g);
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  material.customProgramCacheKey = () => 'aurelith-dragon-2';
  return material;
}

type Doing = 'rest' | 'crouch' | 'climb' | 'round' | 'down' | 'fold';

/**
 * The white dragon of Caldrath (#265; model and bones: assets-src/blender/world/caldrath_dragon.py). It lies in the castle's
 * open court, sleeps by night, and by day, once the player has met it, follows them with its head, climbs out between the great arches and flies a round
 * over the city. A pose is a list of directions its bones point in; the joints follow. Bones keep their length.
 */
export class WhiteDragon {
  readonly group = new THREE.Group();
  /** The player has stood before it (saved with the pilgrim): only then does it fly. */
  met = false;
  /** Somebody stands before it now. */
  near = false;
  /** Its body has settled in a new place, or left: `null` while it is out. */
  onSettle: ((shape: (() => MeshShape) | null) => void) | null = null;
  private settled: 'awake' | 'asleep' | 'out' | '' = '';
  private body: THREE.SkinnedMesh | null = null;
  private readonly breath = { value: 0 };
  private readonly hide = dragonHide(this.breath);
  private readonly joints: Joint[] = [];
  private readonly by = new Map<string, number>();
  private lids: THREE.Object3D | null = null;
  private doing: Doing = 'rest';
  private clock = 0;
  private asleep = 0;
  private wings = 0;
  private beat = 0;
  private along = 0;
  private bank = 0;
  private time = 0;
  /** How far the head is turned now, and how fast it turns: it has weight, it neither starts nor stops at once. */
  private readonly look = { side: 0, down: 0, sideBy: 0, downBy: 0 };
  /** Seconds into its greeting; below 0 it waits to be awake, `null` when there is none. */
  private greeting: number | null = null;
  private readonly headAt = new THREE.Vector3();
  private headDown = 0;
  private readonly length = ROUND.getLength();
  private readonly at = LAIR.clone();
  private readonly turn = new THREE.Quaternion();
  private readonly face = new THREE.Vector3(0, 0, 1);

  constructor(gltf: GLTF, ember: THREE.Material) {
    this.group.name = 'white-dragon';
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const { hide } = this;
    let bones: THREE.Bone[] = [];
    const plain = new Map<THREE.Skeleton, THREE.Skeleton>();
    model.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      const eyes = o.name.includes('eyes');
      o.material = eyes ? ember : hide;
      o.castShadow = !eyes;
      o.receiveShadow = !eyes;
      // The file holds its points squeezed into small numbers; the shader wants metres.
      const n = o.geometry.getAttribute('position').count;
      const metres = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) o.getVertexPosition(i, _a).applyMatrix4(o.matrixWorld).toArray(metres, i * 3);
      o.geometry.setAttribute('position', new THREE.BufferAttribute(metres, 3));
      let skeleton = plain.get(o.skeleton);
      if (!skeleton) plain.set(o.skeleton, (skeleton = new THREE.Skeleton(o.skeleton.bones)));
      o.bind(skeleton, o.matrixWorld);
      // Its bounds are those of the resting body.
      o.frustumCulled = false;
      if (o.name.includes('lids')) this.lids = o;
      else if (!eyes) this.body = o;
      if (!bones.length) bones = o.skeleton.bones;
    });
    // Parents before children.
    const ordered: THREE.Bone[] = [];
    bones[0]?.parent && model.traverse((o) => void (o instanceof THREE.Bone && bones.includes(o) && ordered.push(o)));
    for (const bone of ordered) {
      const rest = bone.getWorldQuaternion(new THREE.Quaternion());
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(rest).normalize();
      const name = bone.name;
      const wing = /^(arm|fore|f\d)/.test(name) ? (name.endsWith('L') ? 1 : -1) : 0;
      this.by.set(name, this.joints.length);
      const pose = (p: Pose): THREE.Vector3 => {
        const own = p[name];
        if (own) return new THREE.Vector3(...own).normalize();
        const twin = name.endsWith('R') ? p[`${name.slice(0, -1)}L`] : undefined;
        return twin ? new THREE.Vector3(-twin[0], twin[1], twin[2]).normalize() : dir.clone();
      };
      this.joints.push({ bone, parent: this.by.get(bone.parent?.name ?? '') ?? -1, rest, dir, up: new THREE.Vector3(), turn: new THREE.Quaternion(), sleep: pose(SLEEP), fly: pose(FLY), wing, part: name.startsWith('arm') ? 'arm' : name.startsWith('fore') ? 'fore' : (FINGERS[Number(name[1]) - 1] ?? 0), tail: name.startsWith('tail') ? Number(name[4]) : 0, neck: name.startsWith('neck') || name === 'head', leg: /^(leg|shin|paw|toe)/.test(name), to: new THREE.Vector3() });
    }
    // Its back, carried along the spine both ways; a wing's back is its outer side.
    this.carry(SPINE_ON, (j) => j.dir, (j, u) => void j.up.copy(u));
    this.carry(SPINE_UP, (j) => j.dir, (j, u) => void j.up.copy(u));
    for (const j of this.joints) if (j.wing) j.up.set(j.wing, 0, 0).addScaledVector(j.dir, -j.dir.x * j.wing).normalize();
    const head = this.joints[this.by.get('head') ?? -1];
    if (head) {
      head.bone.getWorldPosition(this.headAt);
      this.headDown = -Math.asin(head.dir.y);
    }
    this.group.add(model);
    this.pose(0);
  }

  /** Seconds since it began what it does; for pictures and checks. */
  state(): { doing: Doing; asleep: number; clock: number; at: [number, number, number]; look: [number, number]; greeting: number | null } {
    return { doing: this.doing, asleep: this.asleep, clock: this.clock, at: this.at.toArray(), look: [this.look.side, this.look.down], greeting: this.greeting };
  }

  /** For pictures and checks: begin something now, `into` seconds in it. */
  begin(doing: Doing, into = 0): void {
    this.doing = doing;
    this.clock = into;
    this.along = doing === 'round' ? into * SPEED : 0;
  }

  get home(): boolean {
    return this.doing === 'rest' || this.doing === 'crouch' || this.doing === 'fold';
  }

  /** `hero`: where the player stands, in the castle's space. */
  update(dt: number, hero: THREE.Vector3): void {
    const { hour } = mood;
    this.time += dt;
    this.clock += dt;
    const night = hour >= DAY.sleep || hour < DAY.wake;
    this.asleep = THREE.MathUtils.clamp(this.asleep + ((night && this.doing === 'rest' ? 1 : -1) * dt) / TO_BED, 0, 1);
    this.near = this.home && hero.distanceTo(LAIR) < MET && hero.y < 30;
    if (this.near && !this.met && this.greeting === null) {
      this.greeting = -1;
      // It has rested long enough before: it does not fly off the moment somebody comes.
      if (this.doing === 'rest') this.clock = 0;
    }
    this.act(dt, hour);
    this.watch(dt, hero);
    const sleep = smooth(this.asleep, 0, 1);
    this.breath.value = Math.sin(this.time * (0.9 - 0.25 * sleep) + 0.5 * Math.sin(this.time * 0.9)) * (this.home ? 1 + 0.5 * sleep : 0.3);
    if (this.lids) this.lids.visible = sleep > 0.45 || (this.home && this.time % 6.3 < 0.16);
    // Between the hall's fires warm light holds against the blue shade; under the open sky it is plain white.
    const warm = 1 - smooth(this.at.y, 14, 45);
    this.hide.color.setRGB(1 + 0.12 * warm, 1, 1 - 0.14 * warm);
    this.hide.emissive.setRGB(0.24 + 0.18 * warm, 0.245 + 0.1 * warm, 0.25 + 0.01 * warm);
    this.pose(sleep);
    // The model turns about its heart.
    this.group.quaternion.copy(this.turn);
    this.group.position.copy(HEART).applyQuaternion(this.turn).negate().add(HEART).add(this.at);
    const now = !this.home ? 'out' : this.asleep === 1 ? 'asleep' : this.asleep === 0 && this.doing === 'rest' ? 'awake' : this.settled;
    if (now !== this.settled) {
      this.settled = now;
      this.onSettle?.(now === 'out' ? null : this.shape);
    }
  }

  /** Awake on its bed, it follows whoever it has met with its head. */
  private watch(dt: number, hero: THREE.Vector3): void {
    const { look } = this;
    const awake = this.doing === 'rest' && this.asleep === 0;
    if (this.greeting !== null) {
      if (this.greeting >= 0 || awake) this.greeting = Math.max(0, this.greeting) + dt;
      if (this.greeting > BOW.up[1] || !this.home) this.greeting = null;
    }
    let side = 0;
    let down = 0;
    if (awake && this.met && hero.y < 30) {
      const held = 1 - smooth(hero.distanceTo(LAIR), WATCH.full, WATCH.gone);
      const to = gaze(this.headAt, _to.copy(hero).sub(LAIR).setY(hero.y - LAIR.y + 1.3));
      side = to.side * held;
      down = THREE.MathUtils.clamp(to.down - this.headDown, -GAZE.up, GAZE.down) * held;
    }
    // A spring without overshoot.
    const k = GAZE.rate;
    look.sideBy += (k * k * (side - look.side) - 2 * k * look.sideBy) * dt;
    look.downBy += (k * k * (down - look.down) - 2 * k * look.downBy) * dt;
    look.side += look.sideBy * dt;
    look.down += look.downBy * dt;
  }

  /** Its skin as it lies now, in the world. */
  private readonly shape = (): MeshShape => {
    const mesh = this.body!;
    mesh.updateWorldMatrix(true, true);
    mesh.skeleton.update();
    const n = mesh.geometry.getAttribute('position').count;
    const v = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) mesh.getVertexPosition(i, _a).applyMatrix4(mesh.matrixWorld).toArray(v, i * 3);
    return { v, index: Uint32Array.from(mesh.geometry.index!.array) };
  };

  private act(dt: number, hour: number): void {
    const t = this.clock;
    let wings = 0;
    let pitch = 0;
    let bank = 0;
    let rate = 0;
    if (this.doing === 'rest') {
      this.at.copy(LAIR);
      this.face.set(0, 0, 1);
      if (this.met && t > TIME.rest && this.asleep === 0 && hour > DAY.from && hour < DAY.to) this.begin('crouch');
    } else if (this.doing === 'crouch') {
      const k = smooth(t / TIME.crouch, 0, 1);
      this.at.copy(LAIR);
      this.at.y -= 0.25 * Math.sin(k * Math.PI);
      wings = 0.42 * k;
      if (t > TIME.crouch) this.begin('climb');
    } else if (this.doing === 'climb') {
      const k = Math.min(1, t / TIME.climb);
      const up = k * k * (1.6 - 0.6 * k);
      this.at.lerpVectors(LAIR, GATE_OF_SKY, smooth(k, 0, 0.5)).setY(THREE.MathUtils.lerp(LAIR.y, GATE_OF_SKY.y, up));
      wings = THREE.MathUtils.lerp(0.42, 1, smooth(k, 0.05, 0.4));
      pitch = -1.15 * smooth(k, 0, 0.18) * (1 - smooth(k, 0.72, 1));
      rate = 6.4 - 1.6 * k;
      if (k >= 1) this.begin('round');
    } else if (this.doing === 'round') {
      this.along += SPEED * dt * (0.55 + 0.45 * smooth(this.along, 0, 60));
      const u = Math.min(1, this.along / this.length);
      ROUND.getPointAt(u, this.at);
      ROUND.getTangentAt(u, _to);
      ROUND.getTangentAt(Math.min(1, u + 14 / this.length), _c);
      bank = THREE.MathUtils.clamp((_to.z * _c.x - _to.x * _c.z) * 2.4, -0.75, 0.75);
      pitch = -Math.asin(THREE.MathUtils.clamp(_to.y, -1, 1));
      this.face.set(_to.x, 0, _to.z).normalize();
      wings = 1;
      // It beats when it climbs, and now and then; between, it glides.
      rate = 1.1 + 3.4 * Math.max(smooth(_to.y, -0.02, 0.12), smooth(Math.sin(this.time * 0.42), 0.1, 0.7), 1 - smooth(this.along, 0, 90));
      if (u >= 1) this.begin('down');
    } else if (this.doing === 'down') {
      const k = Math.min(1, t / TIME.down);
      this.at.lerpVectors(GATE_OF_SKY, LAIR, smooth(k, 0.45, 1)).setY(THREE.MathUtils.lerp(GATE_OF_SKY.y, LAIR.y, k + 0.16 * Math.sin(k * Math.PI)));
      // It comes in along the arches and turns to the throne on its way down.
      const a = THREE.MathUtils.lerp(-Math.PI / 2, 0, smooth(k, 0, 0.6));
      this.face.set(Math.sin(a), 0, Math.cos(a));
      pitch = -0.62 * smooth(k, 0.05, 0.3) * (1 - smooth(k, 0.86, 1));
      wings = THREE.MathUtils.lerp(1, 0.5, smooth(k, 0.6, 1));
      rate = 5.6;
      if (k >= 1) this.begin('fold');
    } else {
      this.at.copy(LAIR);
      this.face.set(0, 0, 1);
      wings = 0.5 * (1 - smooth(t / TIME.fold, 0, 1));
      if (t > TIME.fold) this.begin('rest');
    }
    this.wings = THREE.MathUtils.damp(this.wings, wings, 7, dt);
    this.bank = THREE.MathUtils.damp(this.bank, bank, 1.6, dt);
    this.beat += rate * dt;
    this.turn.setFromAxisAngle(Y, Math.atan2(this.face.x, this.face.z));
    this.turn.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), pitch)).multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), this.bank));
  }

  /** The back's direction, carried from bone to bone by the smallest turn. */
  private carry(names: readonly string[], dirOf: (j: Joint) => THREE.Vector3, give: (j: Joint, up: THREE.Vector3) => void): void {
    _up.set(0, 1, 0);
    _c.set(0, 0, names[0] === 'hips' ? -1 : 1);
    for (const name of names) {
      const i = this.by.get(name);
      if (i === undefined) continue;
      const j = this.joints[i];
      const d = dirOf(j);
      _up.applyQuaternion(_q.setFromUnitVectors(_c, d));
      _c.copy(d);
      give(j, _up);
    }
  }

  private wanted(j: Joint, sleep: number, out: THREE.Vector3): THREE.Vector3 {
    const { wings, beat, time } = this;
    out.copy(j.dir).lerp(j.sleep, sleep);
    if (j.wing) {
      // Shoulder first, then elbow, then the hand: a beat runs outward.
      const lift = (late: number): number => 0.16 + 0.52 * Math.sin(beat - late);
      const up = Math.max(0, Math.cos(beat - 0.4)) * 0.3;
      const hand = lift(1.0);
      if (j.part === 'arm') _b.set(Math.cos(lift(0)), Math.sin(lift(0)), 0.1 - up * 0.5);
      else if (j.part === 'fore') _b.set(Math.cos(lift(0.45)), Math.sin(lift(0.45)), 0.34 + up);
      else {
        const fan = j.part + up * 0.7;
        _b.set(Math.cos(fan) * Math.cos(hand), Math.cos(fan) * Math.sin(hand) + 0.05 * Math.sin(beat - 1.9), -Math.sin(fan));
      }
      _b.x *= j.wing;
      return out.lerp(_b.normalize(), wings).normalize();
    }
    const { tail } = j;
    if (tail) {
      _b.set(0.05 * tail * Math.sin(time * 0.8 - tail * 0.55) - this.bank * 0.09 * tail, -0.05 + 0.045 * tail * Math.sin(beat - 1 - tail * 0.5), -1).normalize();
      // The tail lies curled the long way round: it opens from its root.
      out.lerp(_b, smooth(wings * 1.7 - tail * 0.1, 0, 1));
      if (wings < 0.02) out.x += 0.035 * tail * Math.sin(time * 0.35 - tail * 0.7) * (1 - 0.8 * sleep);
      return out.normalize();
    }
    out.lerp(j.fly, j.neck ? smooth(wings, 0.1, 1) : wings);
    if (j.neck) {
      // It looks about a little, and into the bend when it flies one.
      const calm = 1 - sleep;
      out.x += (0.035 * Math.sin(time * 0.31) + 0.02 * Math.sin(time * 0.77)) * calm + this.bank * 0.12;
      out.y += 0.02 * Math.sin(time * 0.9 - 0.7) * calm;
    }
    return out.normalize();
  }

  private pose(sleep: number): void {
    const { joints } = this;
    for (const j of joints) this.wanted(j, sleep, j.to);
    const way = (j: Joint): THREE.Vector3 => j.to;
    const set = (j: Joint, up: THREE.Vector3): void => void turnTo(j.turn, j.dir, j.up, way(j), up);
    this.carry(SPINE_ON, way, set);
    this.carry(SPINE_UP, way, set);
    // The gaze turns each joint of the neck whole, its back with it: so the head stays upright.
    const { look, greeting } = this;
    const bow = greeting === null ? 0 : smooth(greeting, BOW.down[0], BOW.down[1]) * (1 - smooth(greeting, BOW.up[0], BOW.up[1]));
    for (const j of joints) {
      const share = SHARE[j.bone.name];
      if (!share) continue;
      _q.setFromAxisAngle(Y, look.side * share[0]).multiply(_r.setFromAxisAngle(X, look.down * share[1] + bow * BOW_BY[j.bone.name]));
      j.turn.premultiply(_q);
    }
    const lift = 0.16 + 0.52 * Math.sin(this.beat - 0.5);
    for (const j of joints) {
      if (j.wing) {
        // The outer side of a folded wing is the upper side of a spread one.
        _c.copy(j.up).lerp(_b.set(-Math.sin(lift) * j.wing, Math.cos(lift), 0), this.wings);
        const to = way(j);
        _c.addScaledVector(to, -_c.dot(to)).normalize();
        set(j, _c);
      } else if (j.leg) j.turn.setFromUnitVectors(j.dir, way(j));
      const parent = j.parent < 0 ? null : joints[j.parent];
      // World turn = own turn of the modelled one; a bone wants it against its parent.
      j.bone.quaternion.copy(parent ? _q.copy(parent.turn).multiply(parent.rest).invert() : _q.identity()).multiply(_r.copy(j.turn).multiply(j.rest));
    }
  }
}
