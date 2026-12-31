import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { MToonMaterial } from '@pixiv/three-vrm';
import { hash01 } from '../../visuals/characters/ProceduralKit';
import { ownMaterial, type AnimeKitData, type AnimeTemplate } from '../../visuals/hollow/AnimeKit';
import { AnimeHollow } from '../../visuals/hollow/AnimeHollow';
import { dye, toneOf, toneOfRank, type Dye } from '../../visuals/hollow/dye';
import { faceUniforms } from '../../visuals/vrm/drawnFace';
import { momentOf, outNow, type Moment, type Person, type Who } from './people';
import { LAID } from './plan';
import { voiceOf, type Voice } from './voices';

/** Metres from the eye: a body of its own up to `near`, then two lighter drawings of the crowd, then nobody. */
const REACH = { near: 17, leave: 20, mid: 46, far: 185 } as const;
/** So many at once have a body of their own. */
const BODIES = 12;
/** Triangles aimed at in the two lighter drawings. */
const LIGHT = [3600, 1100] as const;
const FPS = { idle: 12, walk: 30 } as const;
/** People step onto the paving: it lies a hand above the land. */
const PAVED = LAID;
/** As long as another body stands in for one that is still being made. */
const INSTEAD: Readonly<Record<Who, Who>> = { man: 'man', man2: 'man2', woman: 'woman', woman2: 'woman2', guard: 'man2', knight: 'woman2', pupil: 'man', pupilf: 'woman', noble: 'man2', noblef: 'woman2', ranked: 'guard', rover: 'man', roverf: 'woman' };

/** The bones of an instance, read from a texture: one row a frame, three texels a bone. */
const BONE_PARS = /* glsl */ `
uniform highp sampler2D uBones;
attribute float aFrame;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
mat4 crowdBone( float i ) {
  int x = int( i ) * 3;
  int y = int( aFrame );
  return transpose( mat4( texelFetch( uBones, ivec2( x, y ), 0 ), texelFetch( uBones, ivec2( x + 1, y ), 0 ), texelFetch( uBones, ivec2( x + 2, y ), 0 ), vec4( 0.0, 0.0, 0.0, 1.0 ) ) );
}
mat4 crowdSkin() {
  return crowdBone( skinIndex.x ) * skinWeight.x + crowdBone( skinIndex.y ) * skinWeight.y + crowdBone( skinIndex.z ) * skinWeight.z + crowdBone( skinIndex.w ) * skinWeight.w;
}`;

const skinned = (vertex: string): string =>
  vertex
    .replace('#include <common>', `#include <common>\n${BONE_PARS}`)
    .replace('#include <skinbase_vertex>', 'mat4 crowdM = crowdSkin();')
    .replace('#include <skinnormal_vertex>', 'objectNormal = mat3( crowdM ) * objectNormal;')
    .replace('#include <skinning_vertex>', 'transformed = ( crowdM * vec4( transformed, 1.0 ) ).xyz;');

/** The depth shader names its bones only when normals are wanted: it gets them where they are used. */
const shadowed = (vertex: string): string => vertex.replace('#include <common>', `#include <common>\n${BONE_PARS}`).replace('#include <skinning_vertex>', 'transformed = ( crowdSkin() * vec4( transformed, 1.0 ) ).xyz;');

/** Rows of the texture a clip takes, and how it runs. */
interface Reel {
  row: number;
  frames: number;
  seconds: number;
}

interface Cast {
  template: AnimeTemplate;
  idle: Reel;
  walk: Reel;
  drill: Reel | null;
  /** Metres one stride of the walk covers at size 1. */
  stride: number;
  drawings: Array<{ mesh: THREE.InstancedMesh; frame: THREE.InstancedBufferAttribute; tone: THREE.InstancedBufferAttribute; used: number }>;
  bones: THREE.DataTexture;
}

interface Soul {
  person: Person;
  now: Moment;
  y: number;
  size: number;
  late: number;
  /** Spoken to: seconds they still stay with whoever it is, and which way they look. */
  held: number;
  /** The hero is in their way. */
  waits: boolean;
  facing: number;
  far: number;
  /** On the street at this hour. */
  abroad: boolean;
  body: AnimeHollow | null;
  tone: Dye;
}

/** What everybody of a rank wears alike. */
const PLAIN: ReadonlySet<Who> = new Set(['guard', 'knight', 'pupil', 'pupilf']);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _ball = new THREE.Sphere();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Everybody in Caldrath (#266). Where they are says `people.ts`; the nearest dozen have bodies of their own
 * (`AnimeHollow`, as in the towns), the rest are one instanced draw a kind and distance, their poses baked into a texture.
 */
export class Crowd {
  readonly group = new THREE.Group();
  private readonly souls: Soul[];
  private readonly cast = new Map<Who, Cast>();
  private readonly pool = new Map<Who, AnimeHollow[]>();
  private readonly near: Soul[] = [];
  /** Milliseconds each kind took to prepare. */
  private readonly took = new Map<Who, number>();
  private made = 0;
  private clock = 0;
  private hour = 12;
  private readonly hero = new THREE.Vector3(0, -1e4, 0);

  constructor(people: readonly Person[], ground: (x: number, z: number) => number, private readonly kit: AnimeKitData) {
    this.group.name = 'crowd';
    this.souls = people.map((person) => ({
      person,
      now: { x: person.x, z: person.z, yaw: person.yaw, gone: 0, moving: false },
      y: person.y ?? ground(person.x, person.z) + PAVED,
      size: 0.95 + hash01(person.seed * 3.17) * 0.1,
      late: 0,
      held: 0,
      waits: false,
      facing: 0,
      far: Infinity,
      abroad: true,
      body: null,
      tone: person.rank ? toneOfRank(person.rank, new THREE.Vector4()) : toneOf(person.seed, PLAIN.has(person.who), new THREE.Vector4()),
    }));
    this.ground = ground;
  }

  private readonly ground: (x: number, z: number) => number;

  /** Prepare one kind; those still missing are played by another. Called one a task. */
  async dress(who: Who): Promise<void> {
    const template = this.kit.templates[who];
    if (!template || this.cast.has(who)) return;
    await MeshoptSimplifier.ready;
    const from = performance.now();
    this.cast.set(who, this.bake(who, template));
    this.took.set(who, Math.round(performance.now() - from));
    // Whoever was played by another gets their own body now.
    for (const soul of [...this.near]) if (soul.person.who === who && soul.body?.variant !== who) this.release(soul);
  }

  private bake(who: Who, template: AnimeTemplate): Cast {
    const model = cloneSkinned(template.scene);
    model.scale.setScalar(template.scale);
    const body = model.getObjectByName('hollow-body') as THREE.SkinnedMesh;
    const { bones, boneInverses } = body.skeleton;
    const mixer = new THREE.AnimationMixer(model);
    const { moves } = template.spec;
    const reels = [moves.idle, moves.walk, ...(moves.drill && template.clips.has(moves.drill) ? [moves.drill] : [])].map((name, i) => {
      const clip = template.clips.get(name) as THREE.AnimationClip;
      return { clip, frames: Math.min(110, Math.max(2, Math.round(clip.duration * (i ? FPS.walk : FPS.idle)))) };
    });
    const rows = reels.reduce((sum, r) => sum + r.frames, 0);
    const data = new Uint16Array(bones.length * 3 * rows * 4);
    let row = 0;
    const [idle, walk, drill = null] = reels.map(({ clip, frames }): Reel => {
      const from = row;
      const action = mixer.clipAction(clip).reset().play();
      for (let k = 0; k < frames; k++, row++) {
        mixer.setTime((k / frames) * clip.duration);
        model.updateMatrixWorld(true);
        for (let b = 0; b < bones.length; b++) {
          const e = _m.multiplyMatrices(bones[b].matrixWorld, boneInverses[b]).multiply(body.bindMatrix).elements;
          const at = (row * bones.length + b) * 12;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[at + r * 4 + c] = THREE.DataUtils.toHalfFloat(e[c * 4 + r]);
        }
      }
      action.stop();
      return { row: from, frames, seconds: clip.duration };
    });
    mixer.uncacheRoot(model);
    const texture = new THREE.DataTexture(data, bones.length * 3, rows, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.needsUpdate = true;

    const surface = ownMaterial(template.surface, { dissolve: { value: 0 }, flash: { value: 0 } }) as MToonMaterial;
    const face = faceUniforms();
    face.uFaceBend.value = 0;
    Object.assign(surface.uniforms, face, { uBones: { value: texture } });
    surface.vertexShader = skinned(surface.vertexShader).replace('void main() {', 'attribute vec4 aDye;\nvarying vec4 vDye;\nvoid main() {\n  vDye = aDye;');
    dye(surface, 'vDye', 'varying vec4 vDye;');
    surface.needsUpdate = true;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.uBones = { value: texture };
      shader.vertexShader = shadowed(shader.vertexShader);
    };
    depth.customProgramCacheKey = () => 'aurelith-crowd-depth';

    const many = this.souls.filter(({ person }) => person.who === who || INSTEAD[person.who] === who).length;
    const source = body.geometry;
    const whole = Uint32Array.from((source.index as THREE.BufferAttribute).array).slice(0, source.groups[0]?.count ?? undefined);
    const drawings = LIGHT.map((aim, i) => {
      const g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'faceLock']) {
        const a = source.getAttribute(name);
        if (a) g.setAttribute(name, a);
      }
      g.setIndex(new THREE.BufferAttribute(lighter(source, whole, aim), 1));
      const frame = new THREE.InstancedBufferAttribute(new Float32Array(many), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aFrame', frame);
      const tone = new THREE.InstancedBufferAttribute(new Float32Array(many * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aDye', tone);
      const mesh = new THREE.InstancedMesh(g, surface, many);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.name = `crowd-${who}-${i}`;
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;
      mesh.castShadow = i === 0;
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.visible = false;
      this.group.add(mesh);
      return { mesh, frame, tone, used: 0 };
    });
    return { template, idle, walk, drill, stride: (template.gait.get(moves.walk) ?? 1) * walk.seconds, drawings, bones: texture };
  }

  private castOf(who: Who): [Who, Cast] | null {
    const own = this.cast.get(who);
    if (own) return [who, own];
    const other = this.cast.get(INSTEAD[who]);
    return other ? [INSTEAD[who], other] : null;
  }

  /** Move everybody on. `hero`: people do not walk through the player. */
  update(dt: number, elapsed: number, hour: number, hero: THREE.Vector3): void {
    this.clock = elapsed;
    this.hour = hour;
    this.hero.copy(hero);
    for (const soul of this.near) {
      const { now, person, body } = soul;
      if (!body) continue;
      const walking = now.moving || soul.waits;
      soul.waits = false;
      if (soul.held > 0) {
        soul.held -= dt;
        soul.late += dt;
        now.moving = false;
        now.yaw = soul.facing;
      } else if (walking) {
        now.moving = true;
        const [dx, dz] = [hero.x - now.x, hero.z - now.z];
        const ahead = dx * Math.sin(now.yaw) + dz * Math.cos(now.yaw);
        if (ahead > 0 && ahead < 1.3 && Math.abs(dx * Math.cos(now.yaw) - dz * Math.sin(now.yaw)) < 0.6 && Math.abs(hero.y - soul.y) < 2) {
          soul.late += dt;
          soul.waits = true;
          now.moving = false;
        }
      }
      body.root.position.set(now.x, soul.y, now.z);
      const { rotation } = body.root;
      rotation.y += Math.atan2(Math.sin(now.yaw - rotation.y), Math.cos(now.yaw - rotation.y)) * (1 - Math.exp(-9 * dt));
      const { drill } = this.cast.get(body.variant as Who)?.template.spec.moves ?? {};
      const clip = person.drills && soul.held <= 0 && drill ? body.clipLength(drill) : 0;
      body.present(clip > 0 ? drill! : null, clip > 0 ? this.stroke(clip) : 0, 0.15);
      body.update(dt, elapsed, { moving: now.moving, speed: now.moving ? (person.walk?.speed ?? 0) : 0, distance: soul.far });
    }
  }

  /** Whoever stands nearest within reach and can be spoken to. */
  nearest(x: number, z: number, reach: number): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    for (const soul of this.near) {
      const distance = Math.hypot(soul.now.x - x, soul.now.z - z);
      if (distance < (best?.distance ?? reach)) best = { id: this.souls.indexOf(soul), distance };
    }
    return best;
  }

  /** The middle of somebody's face; false once they are too far to talk. */
  face(id: number, out: THREE.Vector3): boolean {
    const soul = this.souls[id];
    if (!soul?.body) return false;
    const head = soul.body.root.getObjectByName('Head');
    if (!head) return false;
    head.getWorldPosition(out);
    out.y += 0.06;
    return true;
  }

  /** Whoever with a body of their own stands within `reach` of a spot. */
  standing(x: number, z: number, reach: number): Moment | null {
    for (const { now } of this.near) if (Math.hypot(now.x - x, now.z - z) < reach) return now;
    return null;
  }

  /** Those near enough to be spoken to. */
  *talkers(): Generator<number> {
    for (const soul of this.near) yield this.souls.indexOf(soul);
  }

  greet(id: number, x: number, z: number): void {
    const soul = this.souls[id];
    if (!soul) return;
    soul.held = 2.5;
    soul.facing = Math.atan2(x - soul.now.x, z - soul.now.z);
  }

  voice(id: number, visit?: number): Voice {
    return voiceOf(this.souls[id].person, visit);
  }

  /** Right before a frame is drawn. */
  cull(eye: THREE.Vector3, seen: THREE.Frustum, shade: THREE.Frustum): void {
    for (const { drawings } of this.cast.values()) for (const d of drawings) d.used = 0;
    let wish: Soul | null = null;
    let best = Infinity;
    for (const soul of this.souls) {
      const { person, now } = soul;
      // Far ones are asked where they are only now and then: nobody can see it.
      if (soul.far > REACH.far + 60 && (person.seed + Math.floor(this.clock * 4)) % 16 !== 0) continue;
      momentOf(person, this.clock - soul.late, now);
      if (soul.held > 0 || soul.waits) now.moving = false;
      if (soul.held > 0) now.yaw = soul.facing;
      const d = Math.hypot(now.x - eye.x, now.z - eye.z, soul.y - eye.y);
      soul.far = d;
      // Whoever stands by the hero has a body too, however far off the camera is.
      const close = Math.min(d, Math.hypot(now.x - this.hero.x, now.z - this.hero.z, soul.y - this.hero.y) + 6);
      if (d > REACH.far) {
        if (soul.body) this.release(soul);
        continue;
      }
      if (person.walk) soul.y = this.ground(now.x, now.z) + PAVED;
      _ball.center.set(now.x, soul.y + 1, now.z);
      _ball.radius = 1.4;
      const visible = seen.intersectsSphere(_ball);
      // Nobody comes or goes while one looks at them, unless far away.
      if (soul.abroad !== outNow(person, this.hour) && (!visible || d > 90)) soul.abroad = !soul.abroad;
      if (!soul.abroad) {
        if (soul.body) this.release(soul);
        continue;
      }
      if (soul.body) {
        if (close < REACH.leave) {
          soul.body.root.visible = visible || shade.intersectsSphere(_ball);
          continue;
        }
        this.release(soul);
      }
      if (close < REACH.near && (!wish || close < best)) {
        wish = soul;
        best = close;
      }
      if (!visible && (d > REACH.mid || !shade.intersectsSphere(_ball))) continue;
      const found = this.castOf(person.who);
      if (!found) continue;
      const [, cast] = found;
      const drawing = cast.drawings[d < REACH.mid ? 0 : 1];
      const strikes = person.drills && soul.held <= 0 ? cast.drill : null;
      const phase = strikes ? this.stroke(strikes.seconds) / strikes.seconds : this.phaseOf(soul, cast);
      const reel = strikes ?? (now.moving ? cast.walk : cast.idle);
      drawing.frame.array[drawing.used] = reel.row + (Math.floor(phase * reel.frames) % reel.frames);
      _m.compose(_p.set(now.x, soul.y, now.z), _q.setFromAxisAngle(UP, now.yaw), _s.setScalar(soul.size));
      _m.toArray(drawing.mesh.instanceMatrix.array, drawing.used * 16);
      soul.tone.toArray(drawing.tone.array, drawing.used * 4);
      drawing.used++;
    }
    if (wish) this.embody(wish);
    for (const { drawings } of this.cast.values()) for (const { mesh, frame, tone, used } of drawings) {
      mesh.count = used;
      mesh.visible = used > 0;
      if (used === 0) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, used * 16);
      mesh.instanceMatrix.needsUpdate = true;
      frame.clearUpdateRanges();
      frame.addUpdateRange(0, used);
      frame.needsUpdate = true;
      tone.clearUpdateRanges();
      tone.addUpdateRange(0, used * 4);
      tone.needsUpdate = true;
    }
  }

  /** Seconds into the stroke everybody in the yard makes together; between two they wait for the call. */
  private stroke(long: number): number {
    return Math.min(long * 0.995, this.clock % (long + 1.1));
  }

  /** Where in their clip: feet by the metres walked, breath by the time. */
  private phaseOf(soul: Soul, cast: Cast): number {
    const { now, person, size } = soul;
    const p = now.moving ? now.gone / (cast.stride * size) : ((this.clock * cast.template.spec.pace) / cast.idle.seconds) + person.seed * 0.618;
    return p - Math.floor(p);
  }

  /** One a frame gets a body of their own. */
  private embody(soul: Soul): void {
    const found = this.castOf(soul.person.who);
    if (!found) return;
    const [who, cast] = found;
    const free = this.pool.get(who);
    let body = free?.pop();
    if (!body) {
      if (this.made >= BODIES) {
        // Somebody of another kind rests: give theirs up.
        const spare = [...this.pool.values()].find((list) => list.length > 0)?.pop();
        if (!spare) return;
        spare.dispose();
        this.made--;
      }
      body = new AnimeHollow(this.group, cast.template, soul.person.seed, new THREE.Vector4());
      this.made++;
    }
    body.tone?.copy(soul.tone);
    body.root.visible = true;
    body.root.scale.setScalar((soul.size * cast.template.spec.height) / body.height);
    body.takeUp(soul.now.moving, soul.person.walk?.speed ?? 0, this.phaseOf(soul, cast));
    body.root.position.set(soul.now.x, soul.y, soul.now.z);
    body.root.rotation.y = soul.now.yaw;
    soul.body = body;
    this.near.push(soul);
  }

  private release(soul: Soul): void {
    const { body } = soul;
    if (!body) return;
    body.root.visible = false;
    body.present(null);
    soul.waits = false;
    soul.held = 0;
    const who = body.variant as Who;
    (this.pool.get(who) ?? this.pool.set(who, []).get(who)!).push(body);
    soul.body = null;
    this.near.splice(this.near.indexOf(soul), 1);
  }

  /** For pictures: one of each asked for (a kind, or a rank of knighthood) in a row from (x, z) on, looking along `yaw`. */
  lineUp(x: number, z: number, yaw: number, wanted: readonly string[], gap = 1.15, back = 0): void {
    const taken = new Set<Soul>();
    // Whoever stands about there goes home.
    for (const s of this.souls) if (Math.hypot(s.now.x - x, s.now.z - z) < 24) Object.assign(s.person, { hours: [-1, -1] });
    for (const s of this.souls) if (s.person.hours?.[0] === -1) {
      s.abroad = false;
      if (s.body) this.release(s);
    }
    wanted.forEach((want, i) => {
      const soul = this.souls.find((s) => !taken.has(s) && (s.person.rank ?? s.person.who) === want) ?? this.souls.find((s) => !taken.has(s) && want === 'black' && s.person.rank === 'grey');
      if (!soul) return;
      if (want === 'black') toneOfRank('black', soul.tone);
      taken.add(soul);
      const [px, pz] = [x + Math.cos(yaw) * gap * i - Math.sin(yaw) * back, z - Math.sin(yaw) * gap * i - Math.cos(yaw) * back];
      Object.assign(soul.person, { x: px, z: pz, yaw, walk: undefined, hours: undefined, drills: undefined, y: undefined });
      soul.y = this.ground(px, pz) + PAVED;
      soul.far = 0;
      soul.abroad = true;
      if (soul.body) this.release(soul);
    });
  }

  /** For checks: who is near, how many are drawn, and the triangles of the light drawings. */
  state(): { people: number; bodies: number; drawn: number[]; triangles: Record<string, number[]>; near: Array<{ who: Who; x: number; z: number; far: number; moving: boolean; yaw: number }>; walker: { x: number; z: number; yaw: number } | null; dressing: Record<string, number> } {
    const drawn = [0, 0];
    const walker = this.souls.filter((s) => s.now.moving && s.abroad).sort((a, b) => a.far - b.far)[0]?.now;
    const triangles: Record<string, number[]> = {};
    for (const [who, { drawings }] of this.cast) {
      triangles[who] = drawings.map((d) => (d.mesh.geometry.index?.count ?? 0) / 3);
      drawings.forEach((d, i) => (drawn[i] += d.used));
    }
    return { people: this.souls.length, bodies: this.near.length, drawn, triangles, near: this.near.map(({ person, now, far }) => ({ who: person.who, x: now.x, z: now.z, far, moving: now.moving, yaw: now.yaw })), walker: walker ? { x: walker.x, z: walker.z, yaw: walker.yaw } : null, dressing: Object.fromEntries(this.took) };
  }

  dispose(): void {
    for (const soul of [...this.near]) this.release(soul);
    for (const list of this.pool.values()) for (const body of list) body.dispose();
    for (const { drawings, bones } of this.cast.values()) {
      bones.dispose();
      for (const { mesh } of drawings) {
        // Its points belong to the body it was made from.
        for (const name of Object.keys(mesh.geometry.attributes)) if (name !== 'aFrame' && name !== 'aDye') mesh.geometry.deleteAttribute(name);
        mesh.geometry.dispose();
        mesh.dispose();
      }
    }
  }
}

/** Fewer triangles over the same points. */
function lighter(source: THREE.BufferGeometry, index: Uint32Array, triangles: number): Uint32Array {
  const [at, normal, uv] = ['position', 'normal', 'uv'].map((name) => source.getAttribute(name));
  const position = new Float32Array(at.count * 3);
  const extra = new Float32Array(at.count * 5);
  for (let i = 0; i < at.count; i++) {
    position.set([at.getX(i), at.getY(i), at.getZ(i)], i * 3);
    extra.set([normal.getX(i), normal.getY(i), normal.getZ(i), uv.getX(i), uv.getY(i)], i * 5);
  }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, 5, [0.3, 0.3, 0.3, 1, 1], null, triangles * 3, 0.06, ['Permissive']);
  return out;
}
