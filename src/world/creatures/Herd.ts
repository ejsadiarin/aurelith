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

export class Herd {
  readonly mesh: THREE.InstancedMesh;
  readonly clips = new Map<string, Baked>();
  private readonly ones: One[] = [];
  private readonly pose: THREE.InstancedBufferAttribute;
  private readonly poseB: THREE.InstancedBufferAttribute;
  private readonly texture: THREE.DataTexture;

  /** `paint`: the colour of each key (sRGB hex); `scale`: per animal. */
  constructor(name: string, gltf: GLTF, paint: readonly number[], private readonly scales: readonly number[]) {
    let skin: THREE.SkinnedMesh | null = null;
    gltf.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh;
    });
    if (!skin) throw new Error(`creature ${name}: no skinned body`);
    const source = skin as THREE.SkinnedMesh;
    const { data, width, height } = this.bake(gltf, source);
    this.texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;

    const count = scales.length;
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
    material.onBeforeCompile = (shader) => pose(shader, true);
    material.customProgramCacheKey = () => 'aurelith-creature-1';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => pose(shader, false);
    depth.customProgramCacheKey = () => 'aurelith-creature-depth-1';
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.customDepthMaterial = depth;
    this.mesh.name = `creature-${name}`;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const first = [...this.clips.values()][0];
    for (let i = 0; i < count; i++) this.ones.push({ clip: first, time: i * 0.37, last: first, lastTime: 0, fade: 0 });
  }

  /** Seconds a clip lasts (0: it has none by that name). */
  seconds(clip: string): number {
    return this.clips.get(clip)?.seconds ?? 0;
  }

  private bake(gltf: GLTF, source: THREE.SkinnedMesh): { data: Float32Array; width: number; height: number } {
    const { bones, boneInverses } = source.skeleton;
    let rows = 0;
    for (const clip of gltf.animations) {
      const frames = Math.max(2, Math.round(clip.duration * FPS));
      this.clips.set(clip.name, { from: rows, frames, seconds: clip.duration });
      rows += frames;
    }
    const width = bones.length * TEXELS;
    const data = new Float32Array(width * rows * 4);
    const mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      const baked = this.clips.get(clip.name)!;
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
      for (let f = 0; f < baked.frames; f++) {
        // The last frame of a loop is its first: it is not stored twice.
        mixer.setTime((f / baked.frames) * clip.duration);
        gltf.scene.updateMatrixWorld(true);
        for (let b = 0; b < bones.length; b++) {
          _m.multiplyMatrices(bones[b].matrixWorld, boneInverses[b]);
          const e = _m.elements;
          const o = ((baked.from + f) * bones.length + b) * TEXELS * 4;
          for (let r = 0; r < 3; r++) data.set([e[r], e[4 + r], e[8 + r], e[12 + r]], o + r * 4);
        }
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(gltf.scene);
    return { data, width, height: rows };
  }

  /** The body in its bind pose, painted: keys to colours, a little darker underneath. */
  private body(source: THREE.SkinnedMesh, paint: readonly number[]): THREE.BufferGeometry {
    const from = source.geometry;
    const n = from.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const bone = new Float32Array(n * 4);
    const weight = new Float32Array(n * 4);
    const turn = new THREE.Matrix3().getNormalMatrix(source.bindMatrix);
    const colors = paint.map((hex) => new THREE.Color(hex));
    const [P, N, K, J, W] = ['position', 'normal', 'color', 'skinIndex', 'skinWeight'].map((name) => from.getAttribute(name));
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(source.bindMatrix).toArray(pos, i * 3);
      _p.fromBufferAttribute(N, i).applyMatrix3(turn).normalize().toArray(nor, i * 3);
      const c = colors[Math.min(colors.length - 1, Math.round(K.getX(i) * 255))];
      const shade = 0.93 + 0.09 * _p.y;
      col.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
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
    this.pose.setXYZW(i, clip.from + a, clip.from + b, at - f, one.fade * one.fade * (3 - 2 * one.fade));
    this.poseB.setX(i, one.last.from + (Math.floor((one.lastTime / one.last.seconds) * one.last.frames) % one.last.frames));
    _q.setFromEuler(_e.set(-body.pitch, body.yaw, body.roll, 'YXZ'));
    this.mesh.setMatrixAt(i, _m.compose(_p.set(body.x, body.y, body.z), _q, _s.setScalar(this.scales[i])));
  }

  commit(): void {
    this.pose.needsUpdate = this.poseB.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
    this.texture.dispose();
  }
}
