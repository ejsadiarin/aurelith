import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Body } from './brain';

/**
 * Many of one kind in a single draw (#140): every clip is baked once into a
 * texture of bone matrices, and each animal only says which moment of which
 * clip it is in. Clips cross-fade on the way.
 */
const FPS = 24;
/** Seconds from one clip into the next. */
const FADE = 0.28;
const TEXELS = 3;
/** Layers the fur is grown from, and from how near the eye (m) it is drawn. */
const SHELLS = 14;
const FUR_NEAR = 26;

/** What an animal is painted with (sRGB). `parts` by `PART` of scripts/assets/groom.ts, where they differ from `PARTS`. */
export interface Coat {
  base: number;
  dark: number;
  light: number;
  mark: number;
  iris: number;
  parts?: Partial<Record<number, number>>;
  /** Longest fur, in the body's own units (0: none). */
  fur: number;
  /** 1: groomed, its hair barely seen and no fold drawn in; the wild ones: 0. */
  sleek?: number;
}
/** nose, iris, pupil, glint, lid, mouth, horn, beak, skin, mane, whisker */
const PARTS = [0, 0x2a1e24, 0, 0x120c14, 0xffffff, 0x241820, 0x8a3a44, 0x4a3a38, 0xf2a53c, 0xe39a8e, 0x2a1e28, 0xfff6ec];

interface Baked {
  from: number;
  frames: number;
  seconds: number;
}

interface One {
  clip: Baked;
  time: number;
  last: Baked;
  lastTime: number;
  fade: number;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _p0 = new THREE.Vector3();
const _f0 = new THREE.Vector3();
const _f1 = new THREE.Vector3();
const _f2 = new THREE.Vector3();
const _f3 = new THREE.Vector3();

const POSE_GLSL = /* glsl */ `
  uniform highp sampler2D uPoses;
  attribute vec4 aPose; // row now, next row, between them; how much of the last clip is left
  attribute float aPoseB; // its row
  attribute vec4 aBone;
  attribute vec4 aWeight;
  mat4 poseBone(int bone, int row) {
    vec4 a = texelFetch(uPoses, ivec2(bone * 3, row), 0);
    vec4 b = texelFetch(uPoses, ivec2(bone * 3 + 1, row), 0);
    vec4 c = texelFetch(uPoses, ivec2(bone * 3 + 2, row), 0);
    return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
  }
  mat4 poseAt(int row) {
    ivec4 k = ivec4(aBone + 0.5);
    return poseBone(k.x, row) * aWeight.x + poseBone(k.y, row) * aWeight.y + poseBone(k.z, row) * aWeight.z + poseBone(k.w, row) * aWeight.w;
  }
  mat4 posed() {
    mat4 m = poseAt(int(aPose.x + 0.5)) * (1.0 - aPose.z) + poseAt(int(aPose.y + 0.5)) * aPose.z;
    if (aPose.w > 0.004) m = m * (1.0 - aPose.w) + poseAt(int(aPoseB + 0.5)) * aPose.w;
    return m;
  }
`;

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

const CELLS_GLSL = /* glsl */ `
  float cHash(vec3 p) { p = fract(p * vec3(0.1031, 0.11369, 0.13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  /** Nearest of the scattered strands: x distance, y its own number. */
  vec2 strand(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec2 best = vec2(9.0, 0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(x, y, z);
      float h = cHash(i + g);
      vec3 r = g + vec3(h, fract(h * 17.31), fract(h * 41.7)) - f;
      float d = dot(r, r);
      if (d < best.x) best = vec2(d, fract(h * 7.77));
    }
    return vec2(sqrt(best.x), best.y);
  }
`;

/** What is painted finer than the mesh: short hair, rows of feathers, wet noses and eyes. */
function detail(shader: Shader): void {
  shader.vertexShader = `attribute vec3 aGroom;\nvarying vec3 vGroom;\nvarying vec3 vRest;\n${shader.vertexShader}`.replace('#include <color_vertex>', '#include <color_vertex>\nvGroom = aGroom;\nvRest = position;');
  shader.fragmentShader = `uniform float uSleek;\nvarying vec3 vGroom;\nvarying vec3 vRest;\n${CELLS_GLSL}\n${shader.fragmentShader}`
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      if (vGroom.y < 0.5) {
        // Hair lies along the body: long, thin cells.
        vec2 lie = strand(vRest * vec3(58.0, 44.0, 17.0));
        diffuseColor.rgb *= mix(0.86 + 0.24 * lie.y - 0.1 * smoothstep(0.35, 0.75, lie.x), 0.99 + 0.03 * lie.y, uSleek);
        if (vGroom.z > 0.05) {
          // Feathers in staggered rows, each pale at its rim.
          vec2 q = vec2(abs(vRest.x) * 11.0, vRest.z * 9.0 + abs(vRest.x) * 2.0);
          float row = floor(q.y);
          vec2 c = vec2(fract(q.x + 0.5 * mod(row, 2.0)) - 0.5, fract(q.y));
          float rim = length(vec2(c.x * 1.5, c.y * 0.9));
          diffuseColor.rgb *= mix(1.0, 0.8 + 0.3 * smoothstep(0.1, 0.72, rim) - 0.34 * smoothstep(0.74, 0.84, rim), vGroom.z);
          diffuseColor.rgb *= 1.0 - 0.12 * vGroom.z * smoothstep(0.05, 0.0, abs(c.x));
        }
      } else if (vGroom.y > 9.5 && vGroom.y < 10.5) {
        vec2 lock_ = strand(vRest * vec3(40.0, 13.0, 40.0));
        diffuseColor.rgb *= mix(0.7 + 0.75 * lock_.y * smoothstep(0.7, 0.1, lock_.x), 0.94 + 0.1 * lock_.y, uSleek);
      }`,
    )
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (vGroom.y > 3.5 && vGroom.y < 4.5) totalEmissiveRadiance += vec3(0.55);\n  if (vGroom.y > 1.5 && vGroom.y < 2.5) totalEmissiveRadiance += diffuseColor.rgb * 0.22;');
}

/** Fur: each layer keeps only the strands that reach it, combed back and sagging. */
function strands(shader: Shader): void {
  shader.vertexShader = `attribute vec3 aGroom;\nuniform float uFur;\nvarying vec3 vRest;\nvarying vec2 vTuft;\n${shader.vertexShader}`.replace(
    'vec3 transformed = (stance * vec4(position, 1.0)).xyz;',
    `float aShell = float(gl_InstanceID % ${SHELLS} + 1) / ${SHELLS}.0;
    vec3 lay = vec3(0.0, -0.32, -1.0);
    lay = normalize(lay - normal * dot(lay, normal) + vec3(0.0, 0.0, -1e-4));
    float tall = uFur * aGroom.x;
    vec3 grown = position + (normal * aShell * (1.0 - 0.3 * aShell) + lay * aShell * aShell * 0.75) * tall;
    vec3 transformed = (stance * vec4(grown, 1.0)).xyz;
    vRest = position;
    vTuft = vec2(aShell, aGroom.x);`,
  );
  shader.fragmentShader = `varying vec3 vRest;\nvarying vec2 vTuft;\n${CELLS_GLSL}\n${shader.fragmentShader}`.replace(
    '#include <color_fragment>',
    `#include <color_fragment>
    // Locks of hair, and single hairs in them.
    vec2 tuft = strand(vRest * 30.0);
    vec2 hair = strand(vRest * 74.0);
    float reach = 0.45 + 0.55 * mix(hair.y, tuft.y, 0.5) - 0.3 * tuft.x;
    if (vTuft.x > reach || hair.x > 0.62 * (1.0 - vTuft.x / max(reach, 0.05)) + 0.12) discard;
    diffuseColor.rgb *= mix(0.64, 1.16, vTuft.x) * (0.9 + 0.2 * hair.y);`,
  );
}

/** The same numbers, moved on once every `SHELLS` copies: all layers of one animal stand as it does. */
function perAnimal(from: THREE.InstancedBufferAttribute): THREE.InstancedBufferAttribute {
  return new THREE.InstancedBufferAttribute(from.array, from.itemSize, from.normalized, SHELLS).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
}

/**
 * The furry part of a body. The card draws it once per layer: copy k of the draw is layer k mod `SHELLS` of
 * animal k / `SHELLS`. (Kept once per layer, the coats alone held 230 MB, #217.)
 */
function shells(body: THREE.BufferGeometry): THREE.BufferGeometry {
  const groom = body.getAttribute('aGroom');
  const index = body.index!.array;
  const kept: number[] = [];
  const slot = new Map<number, number>();
  const tris: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const three = [index[t], index[t + 1], index[t + 2]];
    if (three.some((v) => groom.getY(v) > 0.5 || groom.getX(v) < 0.03)) continue;
    for (const v of three) {
      let k = slot.get(v);
      if (k === undefined) {
        k = kept.length;
        slot.set(v, k);
        kept.push(v);
      }
      tris.push(k);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'aGroom', 'aBone', 'aWeight']) {
    const a = body.getAttribute(name);
    const data = new Float32Array(kept.length * a.itemSize);
    kept.forEach((v, i) => {
      for (let c = 0; c < a.itemSize; c++) data[i * a.itemSize + c] = a.getComponent(v, c);
    });
    g.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  for (const name of ['aPose', 'aPoseB']) g.setAttribute(name, perAnimal(body.getAttribute(name) as THREE.InstancedBufferAttribute));
  return g;
}

const BAKED = new WeakMap<GLTF, { texture: THREE.DataTexture; clips: Map<string, Baked> }>();

export class Herd {
  readonly mesh: THREE.InstancedMesh;
  readonly clips = new Map<string, Baked>();
  private readonly boneNames: string[];
  /** From the body as it was built into the packed file's own scale. */
  private readonly packed: THREE.Matrix4;
  private readonly ones: One[] = [];
  private readonly pose: THREE.InstancedBufferAttribute;
  private readonly poseB: THREE.InstancedBufferAttribute;
  /** Where every animal is and how it stands; the draw gets only those in the picture (`draw`). */
  private readonly places: Float32Array;
  private readonly poses: Float32Array;
  private readonly posesB: Float32Array;
  private shown: number;
  private readonly order: number[] = [];
  private readonly texture: THREE.DataTexture;
  /** The fur: the same animals, layer over layer. Null for smooth ones. */
  readonly coat: THREE.InstancedMesh | null = null;

  /** `scales`: one per animal. */
  constructor(name: string, gltf: GLTF, paint: Coat, private readonly scales: number[], carry: Readonly<Record<string, number>> = {}, private readonly sideways = false) {
    let skin: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh;
    });
    if (!skin) throw new Error(`creature ${name}: no skinned body`);
    const source = skin as THREE.SkinnedMesh;
    // The packer squeezes positions into whole numbers and lets the bones' inverses undo it.
    gltf.scene.updateMatrixWorld(true);
    const { bones, boneInverses } = source.skeleton;
    const k = Math.max(0, bones.findIndex((b) => b.name === 'head'));
    this.packed = new THREE.Matrix4().multiplyMatrices(bones[k].matrixWorld, boneInverses[k]).invert();
    this.boneNames = source.skeleton.bones.map((b) => b.name);
    // Two groups of one kind move alike (`carry` goes by kind too): their clips are baked once.
    let moves = BAKED.get(gltf);
    if (!moves) {
      const { data, width, height } = this.bake(gltf, source, carry);
      const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
      texture.minFilter = texture.magFilter = THREE.NearestFilter;
      texture.needsUpdate = true;
      moves = { texture, clips: new Map(this.clips) };
      BAKED.set(gltf, moves);
    }
    for (const [name, clip] of moves.clips) this.clips.set(name, clip);
    this.texture = moves.texture;

    const count = scales.length;
    this.shown = count;
    this.places = new Float32Array(count * 16);
    this.poses = new Float32Array(count * 4);
    this.posesB = new Float32Array(count);
    const geometry = this.body(source, paint);
    this.pose = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.poseB = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aPose', this.pose);
    geometry.setAttribute('aPoseB', this.poseB);
    const poses = { value: this.texture };
    const pose = (shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, normals: boolean): void => {
      shader.uniforms.uPoses = poses;
      shader.vertexShader = `${POSE_GLSL}\n${shader.vertexShader}`.replace('#include <begin_vertex>', `${normals ? '' : 'mat4 stance = posed();\n'}vec3 transformed = (stance * vec4(position, 1.0)).xyz;`);
      if (normals) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'mat4 stance = posed();\nvec3 objectNormal = normalize(mat3(stance) * normal);');
    };
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, dithering: true });
    material.onBeforeCompile = (shader) => {
      pose(shader, true);
      shader.uniforms.uSleek = { value: paint.sleek ?? 0 };
      detail(shader);
    };
    material.customProgramCacheKey = () => 'aurelith-creature-5';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => pose(shader, false);
    depth.customProgramCacheKey = () => 'aurelith-creature-depth-1';
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.customDepthMaterial = depth;
    this.mesh.name = `creature-${name}`;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    if (paint.fur > 0) {
      const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, dithering: true });
      fur.onBeforeCompile = (shader) => {
        pose(shader, true);
        shader.uniforms.uFur = { value: paint.fur };
        strands(shader);
      };
      fur.customProgramCacheKey = () => 'aurelith-creature-fur-3';
      const grown = shells(geometry);
      this.coat = new THREE.InstancedMesh(grown, fur, 0);
      // The same animals: the numbers of poses and places are shared, not copied.
      this.coat.instanceMatrix = perAnimal(this.mesh.instanceMatrix);
      this.coat.count = count * SHELLS;
      this.coat.name = `creature-${name}-fur`;
      this.coat.receiveShadow = true;
      this.coat.frustumCulled = false;
      this.mesh.add(this.coat);
    }
    const first = [...this.clips.values()][0];
    for (let i = 0; i < count; i++) this.ones.push({ clip: first, time: i * 0.37, last: first, lastTime: 0, fade: 0 });
  }

  /** Animals `a` and `b` change places in the draw: who is always shown comes first. */
  swap(a: number, b: number): void {
    [this.scales[a], this.scales[b]] = [this.scales[b], this.scales[a]];
    [this.ones[a], this.ones[b]] = [this.ones[b], this.ones[a]];
  }

  /** Animal `i` is this big from now on. */
  scale(i: number, to: number): void {
    this.scales[i] = to;
  }

  /** Draw only the first `n`. */
  show(n: number): void {
    this.shown = n;
    if (n === 0) this.mesh.visible = false;
  }

  /** Somebody of this group is about. */
  get awake(): boolean {
    return this.shown > 0;
  }

  /**
   * #238: hand the card the animals that can be in the picture, nearest first, and fur only for those close by.
   * Whole herds with fourteen layers of fur each, most of them behind the camera, were a third of every frame.
   */
  draw(eye: THREE.Vector3, inView: (x: number, y: number, z: number, radius: number) => boolean): void {
    const { places, order } = this;
    const far = (i: number): number => Math.hypot(places[i * 16 + 12] - eye.x, places[i * 16 + 13] - eye.y, places[i * 16 + 14] - eye.z);
    order.length = 0;
    for (let i = 0; i < this.shown; i++) {
      const size = this.scales[i];
      const d = far(i);
      // Smaller than a few pixels: nobody sees it.
      if (d > 60 + size * 220) continue;
      if (inView(places[i * 16 + 12], places[i * 16 + 13] + size, places[i * 16 + 14], size * 1.6 + 3)) order.push(i);
    }
    order.sort((a, b) => far(a) - far(b));
    const to = this.mesh.instanceMatrix.array as Float32Array;
    const pose = this.pose.array as Float32Array;
    const poseB = this.poseB.array as Float32Array;
    let furry = 0;
    order.forEach((i, k) => {
      for (let c = 0; c < 16; c++) to[k * 16 + c] = places[i * 16 + c];
      for (let c = 0; c < 4; c++) pose[k * 4 + c] = this.poses[i * 4 + c];
      poseB[k] = this.posesB[i];
      if (far(i) < FUR_NEAR) furry++;
    });
    this.mesh.count = order.length;
    this.mesh.visible = order.length > 0;
    if (this.coat) {
      this.coat.count = furry * SHELLS;
      this.coat.visible = furry > 0;
    }
    if (order.length > 0) this.commit();
  }

  /** Seconds a clip lasts (0: it has none by that name). */
  seconds(clip: string): number {
    return this.clips.get(clip)?.seconds ?? 0;
  }

  private bake(gltf: GLTF, source: THREE.SkinnedMesh, carry: Readonly<Record<string, number>>): { data: Float32Array; width: number; height: number } {
    const { bones, boneInverses } = source.skeleton;
    let rows = 0;
    for (const clip of gltf.animations) {
      const frames = Math.max(2, Math.round(clip.duration * FPS));
      this.clips.set(clip.name, { from: rows, frames, seconds: clip.duration });
      rows += frames;
    }
    const width = bones.length * TEXELS;
    const data = new Float32Array(width * rows * 4);
    // Bones carried another way than the clip has them: a cat's tail, a shiba's curl.
    const carried = bones.filter((b) => carry[b.name]).map((b) => [b, carry[b.name]] as const);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      const baked = this.clips.get(clip.name)!;
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
      for (let f = 0; f < baked.frames; f++) {
        // The last frame of a loop is its first: it is not stored twice.
        mixer.setTime((f / baked.frames) * clip.duration);
        for (const [bone, turn] of carried) bone.rotateX(turn);
        gltf.scene.updateMatrixWorld(true);
        for (let b = 0; b < bones.length; b++) {
          _m.multiplyMatrices(bones[b].matrixWorld, boneInverses[b]);
          const e = _m.elements;
          const o = ((baked.from + f) * bones.length + b) * TEXELS * 4;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[o + r * 4 + c] = e[c * 4 + r];
        }
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(gltf.scene);
    return { data, width, height: rows };
  }

  /** The body in its bind pose, painted by its markings. */
  private body(source: THREE.SkinnedMesh, paint: Coat): THREE.BufferGeometry {
    const from = source.geometry;
    const n = from.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const groom = new Float32Array(n * 3);
    const bone = new Float32Array(n * 4);
    const weight = new Float32Array(n * 4);
    const turn = new THREE.Matrix3().getNormalMatrix(source.bindMatrix);
    const [base, dark, light, mark] = [paint.base, paint.dark, paint.light, paint.mark].map((hex) => new THREE.Color(hex));
    const parts = PARTS.map((hex, k) => new THREE.Color(k === 2 ? paint.iris : (paint.parts?.[k] ?? hex)));
    const [P, N, K, G, J, W] = ['position', 'normal', 'color', '_groom', 'skinIndex', 'skinWeight'].map((name) => from.getAttribute(name));
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(source.bindMatrix).toArray(pos, i * 3);
      _p.fromBufferAttribute(N, i).applyMatrix3(turn).normalize().toArray(nor, i * 3);
      const part = Math.round((G.getY(i) * 255) / 20);
      const fold = K.getW(i);
      if (part === 0) c.copy(base).lerp(mark, K.getZ(i)).lerp(dark, K.getX(i)).lerp(light, K.getY(i));
      else c.copy(parts[part] ?? base);
      c.multiplyScalar(1 - 0.38 * fold);
      c.toArray(col, i * 3);
      groom.set([G.getX(i), part, G.getZ(i)], i * 3);
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += W.getComponent(i, k);
      for (let k = 0; k < 4; k++) {
        bone[i * 4 + k] = J.getComponent(i, k);
        weight[i * 4 + k] = W.getComponent(i, k) / (sum || 1);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGroom', new THREE.BufferAttribute(groom, 3));
    g.setAttribute('aBone', new THREE.BufferAttribute(bone, 4));
    g.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4));
    if (from.index) g.setIndex(Array.from(from.index.array));
    return g;
  }

  /** Put animal `i` where its brain says. */
  set(i: number, body: Body, dt: number): void {
    const one = this.ones[i];
    const clip = this.clips.get(body.clip) ?? one.clip;
    if (clip !== one.clip) {
      one.last = one.clip;
      one.lastTime = one.time;
      one.clip = clip;
      one.time = 0;
      one.fade = 1;
    }
    one.time += dt * body.pace;
    one.fade = Math.max(0, one.fade - dt / FADE);
    const at = (one.time / clip.seconds) * clip.frames;
    const f = Math.floor(at);
    // Rising and landing are played once and held.
    const once = body.clip === 'rise' || body.clip === 'land';
    const a = once ? Math.min(clip.frames - 1, f) : f % clip.frames;
    const b = once ? Math.min(clip.frames - 1, f + 1) : (f + 1) % clip.frames;
    this.poses.set([clip.from + a, clip.from + b, at - f, one.fade * one.fade * (3 - 2 * one.fade)], i * 4);
    this.posesB[i] = one.last.from + (Math.floor((one.lastTime / one.last.seconds) * one.last.frames) % one.last.frames);
    _q.setFromEuler(this.sideways ? _e.set(-body.roll, body.yaw - Math.PI / 2, -body.pitch, 'YXZ') : _e.set(-body.pitch, body.yaw, body.roll, 'YXZ'));
    _m.compose(_p.set(body.x, body.y, body.z), _q, _s.setScalar(this.scales[i])).toArray(this.places, i * 16);
  }

  /** Where a point of the body at rest is now, in the world: on `bone` of animal `i`. */
  locate(i: number, bone: string, at: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const k = Math.max(0, this.boneNames.indexOf(bone));
    const data = this.texture.image.data as unknown as Float32Array;
    _p.copy(at).applyMatrix4(this.packed);
    out.set(0, 0, 0);
    const add = (row: number, share: number): void => {
      if (share <= 0) return;
      const o = (row * this.boneNames.length + k) * TEXELS * 4;
      const c = (r: number): number => (data[o + r * 4] * _p.x + data[o + r * 4 + 1] * _p.y + data[o + r * 4 + 2] * _p.z + data[o + r * 4 + 3]) * share;
      out.x += c(0);
      out.y += c(1);
      out.z += c(2);
    };
    const [from, to, part, left] = this.poses.subarray(i * 4, i * 4 + 4);
    add(from, (1 - part) * (1 - left));
    add(to, part * (1 - left));
    add(this.posesB[i], left);
    _m.fromArray(this.places, i * 16);
    return out.applyMatrix4(_m);
  }

  /** The body at rest (`locate`'s space) → the world, for things that ride on `bone` of animal `i`. */
  frame(i: number, bone: string, out: THREE.Matrix4): THREE.Matrix4 {
    this.locate(i, bone, _p0.set(0, 0, 0), _f0);
    this.locate(i, bone, _p0.set(1, 0, 0), _f1).sub(_f0);
    this.locate(i, bone, _p0.set(0, 1, 0), _f2).sub(_f0);
    this.locate(i, bone, _p0.set(0, 0, 1), _f3).sub(_f0);
    return out.makeBasis(_f1, _f2, _f3).setPosition(_f0);
  }

  /** Its points at rest, those of `part` 0 (the bare body). */
  bare(): Float32Array {
    const [at, groom] = [this.mesh.geometry.getAttribute('position'), this.mesh.geometry.getAttribute('aGroom')];
    const back = this.packed.clone().invert();
    const out: number[] = [];
    for (let i = 0; i < at.count; i++) if (groom.getY(i) < 0.5) out.push(..._p0.fromBufferAttribute(at, i).applyMatrix4(back));
    return new Float32Array(out);
  }

  /** Leave out the triangles of `part` that lie where `where` says (at rest): something else is worn there. */
  strip(part: number, where: (at: THREE.Vector3) => boolean): void {
    const g = this.mesh.geometry;
    const [at, groom, index] = [g.getAttribute('position'), g.getAttribute('aGroom'), g.index!.array];
    const back = this.packed.clone().invert();
    const kept: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      const v = index[t];
      if (Math.round(groom.getY(v)) === part && where(_p0.fromBufferAttribute(at, v).applyMatrix4(back))) continue;
      kept.push(v, index[t + 1], index[t + 2]);
    }
    g.setIndex(kept);
  }

  private commit(): void {
    this.pose.needsUpdate = this.poseB.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
    if (this.coat?.visible) {
      for (const name of ['aPose', 'aPoseB']) this.coat.geometry.getAttribute(name).needsUpdate = true;
      this.coat.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.coat?.geometry.dispose();
    (this.coat?.material as THREE.Material | undefined)?.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
    this.texture.dispose();
  }
}
