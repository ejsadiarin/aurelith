import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { DragonSays } from '../../audio/spatial';
import type { Physics } from '../../physics/Physics';
import { mood } from '../anime/moods';
import { DragonBody } from './DragonBody';

/* Its own space: +z is where it looks, y up, the floor under its belly at 0. The castle's: +z out of the gate, y = 0 the hall's floor. */

/** Where it lies in the castle. */
export const LAIR = new THREE.Vector3(-1.4, 0.92, -15.4);
/** The point it turns about in the air, in its own space. */
const HEART = new THREE.Vector3(0, 2.9, 0.4);
/** Over the great arches: here climbing ends and the round over the city begins and ends. */
const GATE_OF_SKY = new THREE.Vector3(0, 133, -12.1);
/** The round over the capital, in the castle's space. It comes in from the side, clear of the tall watchtower. */
const ROUND = new THREE.CatmullRomCurve3(
  ([[0, 133, -12.1], [10, 136, 40], [70, 122, 140], [190, 100, 130], [255, 88, -20], [190, 84, -190], [10, 92, -262], [-190, 86, -190], [-262, 78, 10], [-190, 72, 190], [-40, 70, 250], [120, 84, 215], [215, 104, 70], [150, 124, -25], [60, 132, -18], [0, 133, -12.1]] as const).map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal',
);
const SPEED = 17;
// Finely measured: else its speed would jump from one stretch to the next.
ROUND.arcLengthDivisions = 1600;
const LONG = ROUND.getLength();
/**
 * Halfway round it rests on the keep's crown and looks out over the city, across the parapet on the side where neither the watchtower
 * nor the arches stand in its way: the forefeet on two merlons, the hind feet on the roof. Measured on the castle's own stones
 * (tests/dragon.test.ts lays rays); a changed keep in caldrath_castle.py needs a new look at this.
 */
export const PERCH = new THREE.Vector3(-11.33, 86.2, -45.4);
const PERCH_YAW = -Math.PI / 2;
/** Metres along the round where it leaves for the crown, and where it is back on its way. */
const ASIDE = { from: 900, to: 1290 } as const;

/** A way made of bows: each [bend out of its start, bend into its end, end]. */
function bows(from: THREE.Vector3, ...rest: ReadonlyArray<readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]>): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.arcLengthDivisions = 800;
  let a = from;
  for (const [b, c, d] of rest) {
    path.add(new THREE.CubicBezierCurve3(a, b, c, d));
    a = d;
  }
  return path;
}
const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** A point of the round, and another `ahead` metres along its line there: so a bow joins it without a kink. */
const onRound = (s: number, ahead = 0): THREE.Vector3 => ROUND.getPointAt(s / LONG).addScaledVector(ROUND.getTangentAt(s / LONG), ahead);
/** Behind the keep it comes in high over the crown's stone claws and sinks between them. */
const TO_PERCH = bows(onRound(ASIDE.from), [onRound(ASIDE.from, 90), v3(-82, 108, -175), v3(-54, 110, -112)], [v3(-52, 112.2, -80), v3(-39, 131, -45.4), PERCH]);
/** Off the parapet, over the roofs of the western city and back into the round. */
const FROM_PERCH = bows(PERCH, [v3(-13, 104, -45.4), v3(-62, 96, -43), v3(-125, 87, -38)], [v3(-191, 83.4, -32), onRound(ASIDE.to, -72), onRound(ASIDE.to)]);
const TO_LONG = TO_PERCH.getLength();
const FROM_LONG = FROM_PERCH.getLength();
/** Seconds (`doze`: asleep after it was roused): how long it rests between two flights, gathers itself, climbs, comes down, folds up. */
const TIME = { rest: 75, crouch: 2.4, climb: 9.5, down: 12.5, fold: 4.2, perch: 46, spread: 1.8, doze: 45 } as const;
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
/**
 * On the keep's crown: it sits upright like a lion on a gatepost, haunches and hind feet as they rest, the forefeet four metres higher on
 * the parapet, the wings folded along the raised back, the tail laid behind it before the watchtower.
 */
const SIT: Pose = {
  spine: [0, 0.82, 0.57], chest: [0, 0.88, 0.47], breast: [0, 0.88, 0.47], neck1: [0, 0.95, 0.3], neck2: [0, 0.98, 0.16], neck3: [0, 0.98, 0.2], neck4: [0, 0.86, 0.5], neck5: [0, 0.5, 0.86], head: [0, -0.1, 1],
  legFL: [0.295, -0.955, -0.035], shinFL: [-0.161, -0.527, 0.835], pawFL: [0, -0.14, 0.99], legBL: [0.814, -0.562, 0.145], shinBL: [-0.78, 0.356, -0.515], pawBL: [0.06, -0.799, 0.599], toeBL: [0, -0.07, 1],
  armL: [0.55, 0.16, -0.78], foreL: [0.12, 0.8, 0.59], f1L: [0.05, -0.82, -0.56], f2L: [0.1, -0.87, -0.46], f3L: [0.1, -0.92, -0.36], f4L: [0.04, -0.96, -0.26],
  tail1: [0.45, -0.36, -0.82], tail2: [0.75, -0.36, -0.55], tail3: [0.95, -0.2, 0.3], tail4: [0.4, -0.11, 0.92], tail5: [-0.15, -0.05, 0.99], tail6: [-0.55, -0.02, 0.83], tail7: [-0.88, 0, 0.42],
};
/** Its chin is being scratched: the neck laid out beside the throne, so that the hall sees them, its jaw at the height of a man's chest. */
export const TEND: Pose = {
  breast: [0.15, 0.1, 1], neck1: [0.6, 0.15, 0.8], neck2: [0.85, 0, 0.55], neck3: [0.85, -0.1, 0.5], neck4: [0.7, -0.33, 0.62], neck5: [0.55, -0.24, 0.8], head: [0.42, 0.02, 0.9],
};
/** Roused (#281): it rises behind the throne, the neck high and bent over it, and looks down on whoever stands there. */
const ROUSED: Pose = {
  breast: [0, 0.7, 0.8], neck1: [0, 0.92, 0.5], neck2: [0, 0.8, 0.65], neck3: [0, 0.5, 0.88], neck4: [0, 0.12, 1], neck5: [0, -0.2, 0.98], head: [0, -0.42, 0.92],
};
/** Seconds in which it starts up, and in which it lies down again; how far it opens its wings. */
const ROUSE = { up: 1.5, down: 4, wings: 0.62 } as const;
/** Seconds it takes to lay its head down to him, and to raise it again. */
const TO_HIM = 3.4;
const SPINE_UP = ['hips', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'];
const SPINE_ON = ['spine', 'chest', 'breast', 'neck1', 'neck2', 'neck3', 'neck4', 'neck5', 'head'];
const FINGERS = [0.16, 0.74, 1.24, 1.72];

/** The point of a beat where a stroke down is heard: the wings have just turned over (the clap comes a seventh of a second in). */
const STROKE = 1.8;
/** How high a wing stands at this point of the beat (radians over the level); carried high or between walls it beats with less. */
const liftAt = (beat: number, raise: number, narrow: number): number => 0.16 + raise + (0.52 - 0.35 * raise) * (1 - 0.45 * narrow) * Math.sin(beat);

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
  sit: THREE.Vector3;
  tend: THREE.Vector3;
  roused: THREE.Vector3;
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

/** An angle by its shorter way. */
const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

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

type Doing = 'rest' | 'crouch' | 'climb' | 'round' | 'settle' | 'perch' | 'leave' | 'down' | 'fold';

/**
 * The white dragon of Caldrath (#265; model and bones: assets-src/blender/world/caldrath_dragon.py). It lies in the castle's
 * open court, sleeps by night, and by day, once the player has met it, follows them with its head, climbs out between the great arches and flies a round
 * over the city. A pose is a list of directions its bones point in; the joints follow. Bones keep their length.
 */
export class WhiteDragon {
  readonly group = new THREE.Group();
  /** The player has stood before it (saved with the pilgrim): only then does it fly. */
  met = false;
  /** The king is with it (#276): it lays its head down to him. */
  attended = false;
  /** He means to come (#288): it stays home, and lies as it lay. He only ever moves unseen, so that can take long. */
  awaited = false;
  private tend = 0;
  /** The king has turned grave: it wakes, starts up behind him and stares. */
  roused = false;
  private alarm = 0;
  /** Seconds it still sleeps after it was roused (#288). */
  private doze = 0;
  /** Under its jaw, in the head bone's own space. */
  private readonly jaw = new THREE.Vector3();
  /** Somebody stands before it now. */
  near = false;
  /** Where it is solid; without it, it is only seen. */
  physics: Physics | null = null;
  private solid: DragonBody | null = null;
  /** What it does that can be heard: how strongly (0–1), and where in the world. */
  onSound: ((says: DragonSays, strength: number, at: THREE.Vector3) => void) | null = null;
  /** Its breath: 1 while it draws in, -1 while it lets go. */
  private drawing = 0;
  private lungs = 0;
  /** How quickly the wings beat now (radians a second). */
  private pace = 0;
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
  /** How far it sits upright, how high it carries its wings over the beat's middle, how fast it goes on its way. */
  private sit = 0;
  private raise = 0;
  /** How far it draws in its wings, and carries its tail up and to the left: so both stay clear of the watchtower and the stone claws. */
  private narrow = 0;
  private tailUp = 0;
  private speed = 0;
  /** How deep it breathes: less on the wing. */
  private calm = 1;
  private bank = 0;
  private yaw = 0;
  private nose = 0;
  private time = 0;
  /** How far the head is turned now, and how fast it turns: it has weight, it neither starts nor stops at once. */
  private readonly look = { side: 0, down: 0, sideBy: 0, downBy: 0 };
  /** Seconds into its greeting; below 0 it waits to be awake, `null` when there is none. */
  private greeting: number | null = null;
  private readonly headAt = new THREE.Vector3();
  private headDown = 0;
  private readonly course = { rise: 0, pitch: 0, bank: 0 };
  /** Seconds it sits on the crown this time. */
  private stay: number = TIME.perch;
  private readonly at = LAIR.clone();
  private readonly turn = new THREE.Quaternion();
  private readonly face = new THREE.Vector3(0, 0, 1);

  constructor(gltf: GLTF, private readonly ember: THREE.MeshBasicMaterial) {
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
      this.joints.push({ bone, parent: this.by.get(bone.parent?.name ?? '') ?? -1, rest, dir, up: new THREE.Vector3(), turn: new THREE.Quaternion(), sleep: pose(SLEEP), fly: pose(FLY), sit: pose(SIT), tend: pose(TEND), roused: pose(ROUSED), wing, part: name.startsWith('arm') ? 'arm' : name.startsWith('fore') ? 'fore' : (FINGERS[Number(name[1]) - 1] ?? 0), tail: name.startsWith('tail') ? Number(name[4]) : 0, neck: name.startsWith('neck') || name === 'head', leg: /^(leg|shin|paw|toe)/.test(name), to: new THREE.Vector3() });
    }
    // Its back, carried along the spine both ways; a wing's back is its outer side.
    this.carry(SPINE_ON, (j) => j.dir, (j, u) => void j.up.copy(u));
    this.carry(SPINE_UP, (j) => j.dir, (j, u) => void j.up.copy(u));
    for (const j of this.joints) if (j.wing) j.up.set(j.wing, 0, 0).addScaledVector(j.dir, -j.dir.x * j.wing).normalize();
    const head = this.joints[this.by.get('head') ?? -1];
    if (head) {
      head.bone.getWorldPosition(this.headAt);
      this.headDown = -Math.asin(head.dir.y);
      this.findJaw(head);
    }
    if (this.body) this.solid = new DragonBody(this.body, this.joints.map((j) => ({ bone: j.bone, turn: j.rest, at: j.bone.getWorldPosition(new THREE.Vector3()) })));
    this.group.add(model);
    this.pose(0);
  }

  /** Seconds since it began what it does; for pictures and checks. */
  state(): { doing: Doing; asleep: number; clock: number; along: number; at: [number, number, number]; look: [number, number]; greeting: number | null } {
    return { doing: this.doing, asleep: this.asleep, clock: this.clock, along: this.along, at: this.at.toArray(), look: [this.look.side, this.look.down], greeting: this.greeting };
  }

  /** For pictures and checks: begin something now, `into` seconds in it. */
  begin(doing: Doing, into = 0): void {
    this.doing = doing;
    this.clock = into;
    this.along = into * SPEED;
    this.stay = TIME.perch;
    this.speed = doing === 'leave' && !into ? 1 : SPEED;
  }

  /** #289: it lies down and sleeps a while, by day too. */
  lie(): void {
    if (this.doing !== 'rest') this.begin('rest');
    this.doze = TIME.doze;
  }

  /** The skin under the right of its jaw, where he stands: as modelled, what hangs lowest there behind the beard's spikes. */
  private findJaw(head: Joint): void {
    const mesh = this.body;
    if (!mesh) return;
    const { position, skinIndex, skinWeight, color } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const own = mesh.skeleton.bones.indexOf(head.bone);
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(head.dir, -head.dir.y).normalize();
    const points: THREE.Vector3[] = [];
    let long = 0;
    for (let i = 0; i < position.count; i++) {
      let share = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === own) share += skinWeight.getComponent(i, k);
      // Its alpha tells scales from horn.
      if (share < 0.6 || color.getW(i) < 0.2) continue;
      const p = new THREE.Vector3().fromBufferAttribute(position, i).sub(this.headAt);
      points.push(p);
      long = Math.max(long, p.dot(head.dir));
    }
    let low = Infinity;
    for (const p of points) {
      const along = p.dot(head.dir) / long;
      if (along < 0.3 || along > 0.42 || p.x > -0.22 || p.x < -0.42) continue;
      if (p.dot(up) < low) {
        low = p.dot(up);
        this.jaw.copy(p);
      }
    }
    this.jaw.applyQuaternion(_q.copy(head.rest).invert());
  }

  /** Under its chin, in the world; `false` while its head is not down with him. */
  chin(out: THREE.Vector3): boolean {
    const head = this.joints[this.by.get('head') ?? -1]?.bone;
    if (!head) return false;
    head.updateWorldMatrix(true, false);
    const { elements: e } = head.matrixWorld;
    out.copy(this.jaw).applyQuaternion(head.getWorldQuaternion(_r)).add(_to.set(e[12], e[13], e[14]));
    return this.tend > 0.9;
  }

  /** For pictures: its head down with him at once. */
  settleToHim(): void {
    this.begin('rest');
    this.tend = this.attended ? 1 : 0;
  }

  /** It is about to pass through the roof of its court, or in the middle of it. */
  get passing(): boolean {
    const { doing, at } = this;
    return doing === 'crouch' || (doing === 'climb' && at.y < 56) || (doing === 'down' && at.y < 104 && at.y > 24);
  }

  /** How far it has started up, 0 … 1. */
  get alert(): number {
    return this.alarm;
  }

  /** Its head, in the world. */
  headOf(out: THREE.Vector3): THREE.Vector3 {
    return this.joints[this.by.get('head') ?? -1]?.bone.getWorldPosition(out) ?? out.copy(this.group.position);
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
    // Roused and calm again it lies down for good, its head on the floor, and sleeps a while.
    if (this.attended || this.doing !== 'rest') this.doze = 0;
    else if (this.roused) this.doze = TIME.doze;
    else if (this.asleep === 1) this.doze = Math.max(0, this.doze - dt);
    const lies = this.doing === 'rest' && !this.roused && (night || this.doze > 0);
    this.asleep = THREE.MathUtils.clamp(this.asleep + ((lies ? 1 : -1) * dt) / TO_BED, 0, 1);
    this.near = this.home && hero.distanceTo(LAIR) < MET && hero.y < 30;
    if (this.near && !this.met && this.greeting === null) {
      this.greeting = -1;
      // It has rested long enough before: it does not fly off the moment somebody comes.
      if (this.doing === 'rest') this.clock = 0;
    }
    this.tend = THREE.MathUtils.clamp(this.tend + ((this.attended && !this.roused && this.doing === 'rest' && this.asleep === 0 ? 1 : -1) * dt) / (this.roused ? ROUSE.up : TO_HIM), 0, 1);
    const rouse = this.roused && this.doing === 'rest';
    this.alarm = THREE.MathUtils.clamp(this.alarm + (rouse ? dt / ROUSE.up : -dt / ROUSE.down), 0, 1);
    this.act(dt, hour);
    this.watch(dt, hero);
    const alarm = smooth(this.alarm, 0, 1);
    const sleep = smooth(this.asleep, 0, 1) * (1 - alarm);
    this.calm = THREE.MathUtils.damp(this.calm, this.home || this.doing === 'perch' ? 1 : 0.3, 1.5, dt);
    const breath = this.breath.value;
    // Counted on, not worked out from the clock: falling asleep, it would pant.
    this.lungs += (0.9 - 0.25 * sleep) * dt;
    this.breath.value = Math.sin(this.lungs + 0.5 * Math.sin(this.time * 0.9)) * (this.calm + 0.5 * sleep);
    const drawing = Math.sign(this.breath.value - breath);
    // On the wing its breath is lost in the wind.
    if (drawing && drawing !== this.drawing && this.calm > 0.9) this.say(drawing > 0 ? 'in' : 'out', 1, 'head');
    if (drawing) this.drawing = drawing;
    if (this.lids) this.lids.visible = this.alarm < 0.12 && (sleep > 0.9 || this.tend > 0.9 || (this.calm > 0.6 && this.time % 6.3 < 0.16));
    // Its eyes burn cold.
    this.ember.color.setRGB(1 - 0.1 * alarm, 1 + 1.3 * alarm, 1 + 48 * alarm);
    // Between the hall's fires warm light holds against the blue shade; under the open sky it is plain white.
    const warm = 1 - smooth(this.at.y, 14, 45);
    this.hide.color.setRGB(1 + 0.12 * warm, 1, 1 - 0.14 * warm);
    this.hide.emissive.setRGB(0.24 + 0.18 * warm, 0.245 + 0.1 * warm, 0.25 + 0.01 * warm);
    this.pose(sleep);
    // The model turns about its heart.
    this.group.quaternion.copy(this.turn);
    this.group.position.copy(HEART).applyQuaternion(this.turn).negate().add(HEART).add(this.at);
    if (!this.physics || !this.solid) return;
    const near = this.home && DragonBody.near(hero, LAIR);
    if (near) this.group.updateWorldMatrix(true, true);
    this.solid.follow(this.physics, near);
  }

  /** Lets hear what it does, from one of its joints. */
  private say(says: DragonSays, strength: number, joint: string): void {
    const bone = this.joints[this.by.get(joint) ?? -1]?.bone;
    if (bone && this.onSound) this.onSound(says, strength, bone.getWorldPosition(_to));
  }

  /** Awake on its bed, it follows whoever it has met with its head. */
  private watch(dt: number, hero: THREE.Vector3): void {
    const { look } = this;
    const awake = this.doing === 'rest' && (this.asleep === 0 || this.alarm > 0.3);
    if (this.greeting !== null) {
      if (this.greeting >= 0 || awake) this.greeting = Math.max(0, this.greeting) + dt;
      if (this.greeting > BOW.up[1] || !this.home) this.greeting = null;
    }
    let side = 0;
    let down = 0;
    if (awake && (this.met || this.alarm > 0) && hero.y < 30) {
      const held = (1 - smooth(hero.distanceTo(LAIR), WATCH.full, WATCH.gone)) * (1 - this.tend);
      const to = gaze(this.headAt, _to.copy(hero).sub(LAIR).setY(hero.y - LAIR.y + 1.3));
      side = to.side * held;
      down = THREE.MathUtils.clamp(to.down - this.headDown, -GAZE.up, GAZE.down) * held;
    }
    if (this.doing === 'perch') {
      // From up there it looks over the city, slowly, from one end to the other.
      const calm = smooth(this.clock, 1, 5) * (1 - smooth(this.clock, this.stay - 4, this.stay - 1));
      side = 0.75 * Math.sin((this.clock - 3) * 0.24) * calm;
      down = (0.16 + 0.12 * Math.sin(this.clock * 0.17)) * calm;
    }
    // A spring without overshoot.
    const k = GAZE.rate * (1 + this.alarm);
    look.sideBy += (k * k * (side - look.side) - 2 * k * look.sideBy) * dt;
    look.downBy += (k * k * (down - look.down) - 2 * k * look.downBy) * dt;
    look.side += look.sideBy * dt;
    look.down += look.downBy * dt;
  }

  /** Whoever stands where it lays its head or a paw is moved aside. */
  makeRoom(dt: number, feet: THREE.Vector3): boolean {
    return this.physics !== null && this.solid !== null && this.home && this.solid.aside(dt, feet, this.physics);
  }

  private act(dt: number, hour: number): void {
    const t = this.clock;
    let wings = 0;
    let pitch = 0;
    let bank = 0;
    let rate = 0;
    let sit = 0;
    let raise = 0;
    let narrow = 0;
    let tailUp = 0;
    if (this.doing === 'rest') {
      this.at.copy(LAIR);
      this.face.set(0, 0, 1);
      if (this.attended || this.awaited || this.alarm > 0) this.clock = Math.min(t, TIME.rest - 20);
      else if (this.met && t > TIME.rest && this.asleep === 0 && hour > DAY.from && hour < DAY.to) this.begin('crouch');
    } else if (this.doing === 'crouch') {
      const k = smooth(t / TIME.crouch, 0, 1);
      this.at.copy(LAIR);
      this.at.y -= 0.25 * Math.sin(k * Math.PI);
      wings = 0.42 * k;
      if (t >= 0.5 && t - dt < 0.5) this.say('claw', 0.7, 'pawFL');
      if (t > TIME.crouch) {
        this.say('land', 0.7, 'hips');
        this.begin('climb');
      }
    } else if (this.doing === 'climb') {
      const k = Math.min(1, t / TIME.climb);
      // Slower at the top, where it lies down on the air.
      const up = k * k * (1.6 + 0.7 * k - 1.3 * k * k);
      this.at.lerpVectors(LAIR, GATE_OF_SKY, smooth(k, 0, 0.5)).setY(THREE.MathUtils.lerp(LAIR.y, GATE_OF_SKY.y, up));
      wings = THREE.MathUtils.lerp(0.42, 1, smooth(k, 0.05, 0.4));
      // Between the arches there is only just room for it: it goes up straight, and lies down on the air above them.
      pitch = -(1.15 + 0.25 * smooth(k, 0.3, 0.5)) * smooth(k, 0, 0.18) * (1 - smooth(k, 0.84, 1));
      narrow = smooth(k, 0.4, 0.55) * (1 - smooth(k, 0.85, 1));
      rate = 6.4 - 1.6 * k;
      // Its one call, as it comes out over the arches: the whole city hears it.
      if (k >= 0.8 && k - dt / TIME.climb < 0.8) this.say('call', 1, 'head');
      if (k >= 1) this.begin('round');
    } else if (this.doing === 'round') {
      const before = this.along;
      this.along += Math.min(SPEED * (0.2 + 0.8 * smooth(this.along, -8, 45)), Math.sqrt(4 + 2.9 * Math.max(0, LONG - this.along))) * dt;
      if (before < ASIDE.from && this.along >= ASIDE.from && hour > DAY.from && hour < DAY.to) {
        const over = this.along - ASIDE.from;
        this.begin('settle');
        this.along = over;
        this.glide(TO_PERCH, TO_LONG, over);
      } else this.glide(ROUND, LONG, this.along);
      ({ pitch, bank } = this.course);
      wings = 1;
      // It beats when it climbs, and now and then; between, it glides.
      rate = 1.1 + 3.4 * Math.max(smooth(this.course.rise, -0.02, 0.12), smooth(Math.sin(this.time * 0.42), 0.1, 0.7), 1 - smooth(this.along, 0, 90));
      if (this.doing === 'round' && this.along >= LONG) this.begin('down');
    } else if (this.doing === 'settle') {
      // It brakes with its wings, turns to the city as it sinks, and sits down.
      const left = Math.max(0, TO_LONG - this.along);
      this.speed = Math.min(this.speed, Math.sqrt(0.5 + 2 * 1.45 * left));
      this.along += this.speed * dt;
      this.glide(TO_PERCH, TO_LONG, this.along);
      const near = 1 - smooth(left, 27, 80);
      const yaw = Math.atan2(this.face.x, this.face.z);
      // It swings a little too far and back: so its tail passes before the watchtower.
      const a = THREE.MathUtils.lerp(yaw, PERCH_YAW - 0.24 * smooth(left, 14, 30), near);
      this.face.set(Math.sin(a), 0, Math.cos(a));
      sit = 1 - smooth(left, 9, 27);
      pitch = THREE.MathUtils.lerp(this.course.pitch, -0.5 * smooth(left, 9, 24), near);
      bank = this.course.bank * (1 - near);
      wings = 1 - 0.25 * (1 - smooth(left, 4, 20));
      raise = 1.32 * (1 - smooth(left, 6, 24));
      narrow = 1 - smooth(left, 26, 60);
      tailUp = 1;
      rate = 1.6 + 4.2 * (1 - smooth(left, 30, 95));
      if (left < 0.02) {
        this.say('land', 0.8, 'pawFL');
        this.begin('perch');
      }
    } else if (this.doing === 'perch') {
      this.at.copy(PERCH);
      this.face.set(Math.sin(PERCH_YAW), 0, Math.cos(PERCH_YAW));
      // Evening calls it home.
      if (hour < DAY.from || hour > DAY.to) this.stay = Math.min(this.stay, Math.max(t + 3, TIME.fold + 2));
      const open = smooth(t, this.stay - TIME.spread, this.stay);
      // It shifts its grip once it sits, and before it leaps.
      for (const [when, foot] of [[1.1, 'pawFR'], [this.stay - 1.4, 'pawFL']] as const) if (t >= when && t - dt < when) this.say('claw', 0.8, foot);
      // Once in between it lifts its wings high over the city: a sign one sees from the streets.
      const shown = Math.min(smooth(t, 14, 16.5), 1 - smooth(t, 23, 25.6), 1 - smooth(t, this.stay - 5, this.stay - 3));
      sit = 1;
      raise = 1.32;
      narrow = 1;
      tailUp = Math.max(1 - smooth(t, 0.4, 4.6), smooth(t, this.stay - 4, this.stay - 0.4));
      wings = Math.max(0.75 * (1 - smooth(t, 0, 2.6)), 0.8 * open, 0.8 * shown);
      if (t > this.stay) {
        this.say('claw', 1, 'pawFR');
        this.begin('leave');
      }
    } else if (this.doing === 'leave') {
      this.speed = Math.min(SPEED, this.speed + 5 * dt);
      this.along += this.speed * dt;
      const over = this.along - FROM_LONG;
      this.glide(FROM_PERCH, FROM_LONG, this.along);
      const off = smooth(this.along, 0, 22);
      sit = 1 - smooth(this.along, 8, 24);
      const yaw = Math.atan2(this.face.x, this.face.z);
      const a = THREE.MathUtils.lerp(PERCH_YAW, yaw, off);
      this.face.set(Math.sin(a), 0, Math.cos(a));
      pitch = this.course.pitch * off;
      bank = this.course.bank * off;
      wings = THREE.MathUtils.lerp(0.8, 1, off);
      raise = 1.32 * (1 - smooth(this.along, 8, 26));
      narrow = 1 - smooth(this.along, 20, 34);
      tailUp = 1;
      rate = 1.6 + 4.4 * (1 - smooth(this.along, 40, 120));
      if (over >= 0) {
        this.begin('round');
        this.along = ASIDE.to + over;
      }
    } else if (this.doing === 'down') {
      const k = Math.min(1, t / TIME.down);
      this.at.lerpVectors(GATE_OF_SKY, LAIR, smooth(k, 0.45, 1)).setY(THREE.MathUtils.lerp(GATE_OF_SKY.y, LAIR.y, smooth(k, 0.04, 1)));
      // It comes in along the arches and turns to the throne before it sinks between them: across them its wings have no room.
      const a = THREE.MathUtils.lerp(-Math.PI / 2, 0, smooth(k, 0, 0.24));
      this.face.set(Math.sin(a), 0, Math.cos(a));
      pitch = -(0.7 + 0.7 * (1 - smooth(k, 0.55, 0.72))) * smooth(k, 0.06, 0.24) * (1 - smooth(k, 0.86, 1));
      narrow = smooth(k, 0.15, 0.3) * (1 - smooth(k, 0.55, 0.7));
      wings = THREE.MathUtils.lerp(1, 0.5, smooth(k, 0.6, 1));
      rate = 5.6;
      if (k > 0.75) tailUp = 1;
      if (k >= 1) {
        this.say('land', 1, 'hips');
        this.begin('fold');
      }
    } else {
      this.at.copy(LAIR);
      this.face.set(0, 0, 1);
      wings = 0.5 * (1 - smooth(t, 0, 2.6));
      tailUp = 0.9 * (1 - smooth(t, 0, TIME.fold));
      if (t > TIME.fold) this.begin('rest');
    }
    this.wings = THREE.MathUtils.damp(this.wings, wings, 7, dt);
    this.bank = THREE.MathUtils.damp(this.bank, bank, 1.6, dt);
    this.sit = THREE.MathUtils.damp(this.sit, sit, 6, dt);
    this.raise = THREE.MathUtils.damp(this.raise, raise, 3, dt);
    this.narrow = THREE.MathUtils.damp(this.narrow, narrow, 3, dt);
    this.tailUp = THREE.MathUtils.damp(this.tailUp, tailUp, 3, dt);
    const stroke = Math.floor((this.beat - STROKE) / (Math.PI * 2));
    this.beat += rate * dt;
    this.pace = THREE.MathUtils.damp(this.pace, rate, 6, dt);
    // Every stroke down is heard; a glide is silent.
    if (this.wings > 0.4 && Math.floor((this.beat - STROKE) / (Math.PI * 2)) > stroke) {
      const force = smooth(this.pace, 1.6, 5) * (1 - 0.3 * this.raise);
      if (force > 0.03) this.say('wing', force, 'breast');
    }
    // Sitting, the wings come to rest at the top of a beat: the leap begins with a stroke down.
    if (this.doing === 'perch' || this.doing === 'crouch') this.beat = THREE.MathUtils.damp(this.beat, 1.7 + Math.PI * 2 * Math.round((this.beat - 1.7) / (Math.PI * 2)), 1.2, dt);
    // It comes round and noses up or down with weight, also from one way into the next.
    const yaw = Math.atan2(this.face.x, this.face.z);
    this.yaw = yaw + wrap(this.yaw - yaw) * Math.exp(-5 * dt);
    this.nose = THREE.MathUtils.damp(this.nose, pitch, 5, dt);
    this.turn.setFromAxisAngle(Y, this.yaw);
    this.turn.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), this.nose)).multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), this.bank));
  }

  /** Puts it `s` metres along a way, looking where it leads; the slope and the lean of the bend go into `course`. */
  private glide(way: THREE.Curve<THREE.Vector3>, long: number, s: number): void {
    const u = Math.min(1, s / long);
    way.getPointAt(u, this.at);
    way.getTangentAt(u, _to);
    way.getTangentAt(Math.min(1, u + 14 / long), _c);
    const { course } = this;
    course.rise = _to.y;
    course.bank = THREE.MathUtils.clamp((_to.z * _c.x - _to.x * _c.z) * 2.4, -0.75, 0.75);
    course.pitch = -Math.asin(THREE.MathUtils.clamp(_to.y, -1, 1));
    if (Math.hypot(_to.x, _to.z) > 1e-3) this.face.set(_to.x, 0, _to.z).normalize();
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
    const { sit, raise, narrow } = this;
    const aside = narrow * this.tailUp;
    // How much of it the air carries: when it sits only the wings are still spread.
    // The tail lies down last and rises first.
    const air = Math.max(wings * (1 - sit), j.tail ? this.tailUp : 0);
    out.copy(j.dir).lerp(j.sleep, sleep).lerp(j.sit, sit);
    if (j.wing) {
      // Shoulder first, then elbow, then the hand: a beat runs outward.
      const lift = (late: number): number => liftAt(beat - late, raise, narrow);
      const up = Math.max(0, Math.cos(beat - 0.4)) * 0.3;
      const hand = lift(1.0);
      if (j.part === 'arm') _b.set(Math.cos(lift(0)), Math.sin(lift(0)), 0.1 - up * 0.5);
      else if (j.part === 'fore') _b.set(Math.cos(lift(0.45)), Math.sin(lift(0.45)), 0.34 + up);
      else {
        const fan = j.part * (1 - 0.55 * narrow) + up * 0.7;
        _b.set(Math.cos(fan) * Math.cos(hand), Math.cos(fan) * Math.sin(hand) + 0.05 * Math.sin(beat - 1.9), -Math.sin(fan));
      }
      _b.x *= j.wing;
      out.lerp(_b.normalize(), Math.max(wings, ROUSE.wings * smooth(this.alarm, 0.15, 1)));
      // Between watchtower and claws it folds its hands outward, not back.
      if (typeof j.part === 'number') out.x += j.wing * narrow * 1.4 * wings * (1 - wings);
      return out.normalize();
    }
    const { tail } = j;
    if (tail) {
      _b.set(0.05 * tail * (1 - 0.8 * aside) * Math.sin(time * 0.8 - tail * 0.55) - this.bank * 0.09 * tail + (tail < 4 ? 0.56 : 0.05) * aside, -0.05 + 0.045 * tail * (1 - 0.6 * aside) * Math.sin(beat - 1 - tail * 0.5) + 0.62 * aside, -1).normalize();
      // The tail lies curled the long way round: it opens from its root.
      const open = smooth(air * 1.7 - tail * 0.1, 0, 1);
      out.normalize();
      if (sit > 0.5) {
        // Between watchtower and stone claws there is room only above it: each piece is lifted over.
        const over = tail > 3 ? 4 * open * (1 - open) : 0;
        out.lerp(_b, open).y += 0.9 * over;
        out.x += 0.4 * over;
      } else {
        // From its curl and back each piece swings round by the left, never through itself.
        let from = Math.atan2(out.x, -out.z);
        if (from < -Math.PI / 2) from += Math.PI * 2;
        const a = from + (Math.atan2(_b.x, -_b.z) - from) * open;
        const y = THREE.MathUtils.lerp(out.y, _b.y, open);
        const flat = Math.sqrt(1 - y * y);
        out.set(Math.sin(a) * flat, y, -Math.cos(a) * flat);
      }
      if (air < 0.02) out.x += 0.035 * tail * Math.sin(time * 0.35 - tail * 0.7) * (1 - 0.8 * Math.max(sleep, sit));
      return out.normalize();
    }
    out.lerp(j.fly, j.neck ? smooth(air, 0.1, 1) : air);
    if (j.neck || j.bone.name === 'breast') out.lerp(j.tend, smooth(this.tend, 0, 1)).lerp(j.roused, smooth(this.alarm, 0, 1));
    if (j.neck) {
      // It looks about a little, and into the bend when it flies one.
      const calm = (1 - sleep) * (1 - 0.85 * this.tend);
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
    const bow = greeting === null || this.tend > 0 ? 0 : smooth(greeting, BOW.down[0], BOW.down[1]) * (1 - smooth(greeting, BOW.up[0], BOW.up[1]));
    for (const j of joints) {
      const share = SHARE[j.bone.name];
      if (!share) continue;
      _q.setFromAxisAngle(Y, look.side * share[0]).multiply(_r.setFromAxisAngle(X, look.down * share[1] + bow * BOW_BY[j.bone.name]));
      j.turn.premultiply(_q);
    }
    const lift = liftAt(this.beat - 0.5, this.raise, this.narrow);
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
