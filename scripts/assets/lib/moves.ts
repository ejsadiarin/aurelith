/**
 * Clips of Mesh2Motion (CC0) on the UAL skeleton (#143): the heroes' own gaits.
 * Carried over with the same code that puts clips on the anime heroes
 * (`retarget.ts`), so rest poses that differ cost nothing. A gait is started
 * where the left foot of ours is, because all gaits share one phase.
 */
import { readFileSync } from 'node:fs';
import type { Document } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { retargetClips } from '../../../src/visuals/vrm/retarget';

export interface MoveSpec {
  /** File name in Mesh2Motion's human/animations. */
  file: string;
  /** Clip name in our library. */
  name: string;
  /** Our loop whose left foot it steps with. */
  inStepWith?: string;
  /** Danced round the hero's own spot, wherever the clip was made. */
  centred?: boolean;
}

const SRC = '.cache/assets-src/mesh2motion/human/animations';

async function load(data: Uint8Array): Promise<GLTF> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, '');
}

/** Middle of the time the left ball is on the ground, 0..1. */
function leftStance(root: THREE.Object3D, clip: THREE.AnimationClip): number {
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const ball = root.getObjectByName('ball_l') as THREE.Object3D;
  const at = new THREE.Vector3();
  const y = Array.from({ length: 96 }, (_, i) => {
    mixer.setTime((i / 96) * clip.duration);
    root.updateMatrixWorld(true);
    return ball.getWorldPosition(at).y;
  });
  mixer.stopAllAction();
  const low = Math.min(...y) + 0.02;
  let [sin, cos] = [0, 0];
  y.forEach((v, i) => {
    if (v > low) return;
    sin += Math.sin((i / 96) * Math.PI * 2);
    cos += Math.cos((i / 96) * Math.PI * 2);
  });
  return (Math.atan2(sin, cos) / (Math.PI * 2) + 1) % 1;
}

/** The same loop, begun `by` (0..1) of its length later; its last key repeats the first. */
function begin(clip: THREE.AnimationClip, by: number): void {
  for (const track of clip.tracks) {
    const size = track.getValueSize();
    const sample = (track as unknown as { createInterpolant(result: Float32Array): THREE.Interpolant }).createInterpolant(new Float32Array(size));
    const values = new Float32Array(track.times.length * size);
    track.times.forEach((_, i) => {
      const t = ((i / (track.times.length - 1) + by) % 1) * clip.duration;
      values.set(sample.evaluate(t) as unknown as ArrayLike<number>, i * size);
    });
    values.copyWithin((track.times.length - 1) * size, 0, size);
    track.values = values;
  }
}

/** Bring the hips' middle over the clip back over the root. */
function centre(root: THREE.Object3D, clip: THREE.AnimationClip): void {
  const pelvis = root.getObjectByName('pelvis') as THREE.Object3D;
  const track = clip.tracks.find((t) => t.name === 'pelvis.position');
  if (!track || !pelvis.parent) return;
  root.updateMatrixWorld(true);
  const off = new THREE.Vector3();
  for (let i = 0; i < track.values.length; i += 3) off.add(pelvis.parent.localToWorld(new THREE.Vector3().fromArray(track.values, i)));
  off.divideScalar(track.values.length / 3).setY(0);
  const by = pelvis.parent.worldToLocal(off.clone()).sub(pelvis.parent.worldToLocal(new THREE.Vector3()));
  for (let i = 0; i < track.values.length; i += 3) new THREE.Vector3().fromArray(track.values, i).sub(by).toArray(track.values, i);
}

/** Read the clips and bring them onto the skeleton of `library` (a GLB with our clips). */
export async function readMoves(library: Uint8Array, specs: readonly MoveSpec[]): Promise<THREE.AnimationClip[]> {
  const ours = await load(library);
  const nodes = new Map<string, THREE.Object3D>();
  ours.scene.traverse((o) => {
    if (o.name && o !== ours.scene && o.name !== 'root' && !/leaf|Armature|Scene/.test(o.name)) nodes.set(o.name, o);
  });
  return Promise.all(
    specs.map(async ({ file, name, inStepWith, centred }) => {
      const theirs = await load(readFileSync(`${SRC}/${file}.glb`));
      theirs.scene.traverse((o) => {
        if (o.name === 'head') o.name = 'Head';
      });
      const [clip] = theirs.animations;
      for (const track of clip.tracks) track.name = track.name.replace(/^head\./, 'Head.');
      // Under a neutral name: the retargeter leaves out the heroes' own clips (`OWN_CLIP`).
      clip.name = 'move';
      const [made] = retargetClips({ root: theirs.scene, clips: [clip] }, { root: ours.scene, nodes });
      made.name = name;
      if (centred) centre(ours.scene, made);
      const model = inStepWith ? ours.animations.find((c) => c.name === inStepWith) : undefined;
      if (model) begin(made, (leftStance(ours.scene, made) - leftStance(ours.scene, model) + 1) % 1);
      return made;
    }),
  );
}

/** Add clips to a glTF document whose nodes carry our bone names. */
export function addClips(doc: Document, clips: readonly THREE.AnimationClip[]): void {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const clip of clips) {
    const animation = doc.createAnimation(clip.name);
    for (const track of clip.tracks) {
      const [bone, property] = track.name.split('.');
      const node = nodes.get(bone);
      if (!node) continue;
      const turns = property === 'quaternion';
      const input = doc.createAccessor().setType('SCALAR').setArray(Float32Array.from(track.times)).setBuffer(buffer);
      const output = doc.createAccessor().setType(turns ? 'VEC4' : 'VEC3').setArray(Float32Array.from(track.values)).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
      const channel = doc.createAnimationChannel().setTargetNode(node).setTargetPath(turns ? 'rotation' : 'translation').setSampler(sampler);
      animation.addSampler(sampler).addChannel(channel);
    }
  }
}
