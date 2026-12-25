import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { BossBody, type BossSpec } from './BossBody';
import { gait, MOVES, STRIDE, type MoveName } from './moves';
import { WardenRig } from './WardenRig';
import { wardenMaterial, wardenUniforms, type WardenUniforms } from './wardenMaterial';

const spec = (): BossSpec<MoveName> => ({
  name: 'warden', height: 8.4, slow: 2.2, carry: 7.5, size: 1,
  // It kneels down dead, then burns away.
  death: { move: 'fall', rest: 3.6, burn: 3.4 },
  blade: { near: 2.2, tip: 7.25, life: 0.42, steps: 3 },
  wake: 'fire',
  moves: MOVES, stride: STRIDE, gait,
  rig: (bones) => new WardenRig(bones),
  uniforms: wardenUniforms(),
  material: (u) => wardenMaterial(u as WardenUniforms),
  hang(springs, bones) {
    const chain = (names: string[]): THREE.Object3D[] => names.map((n) => bones.get(n)!);
    for (const s of ['l', 'c', 'r']) springs.addChain(chain(['spine_03', ...[0, 1, 2, 3, 4].map((k) => `cape_${s}${k}`)]), { stiffness: 2.4, drag: 0.055, gravity: 11, hitRadius: 0.16, windScale: 1 }, 1.2);
    springs.addChain(chain(['pelvis', 'loin_0', 'loin_1', 'loin_2', 'loin_3']), { stiffness: 1.6, drag: 0.06, gravity: 11, hitRadius: 0.1, windScale: 0.8 }, 0.85);
    springs.addChain(chain(['Head', 'mane_0', 'mane_1', 'mane_2']), { stiffness: 9, drag: 0.09, gravity: 5, hitRadius: 0.2, windScale: 0.7 }, 0.5);
    const ball = (bone: string, x: number, y: number, z: number, radius: number): void => springs.addCollider({ bone: bones.get(bone)!, offset: new THREE.Vector3(x, y, z), radius });
    ball('spine_03', 0, 0.2, 0.1, 1.05);
    ball('spine_01', 0, 0.1, 0.1, 0.85);
    ball('pelvis', 0, 0, 0.1, 0.9);
    for (const s of ['l', 'r']) {
      ball(`thigh_${s}`, 0, -0.5, 0, 0.62);
      ball(`calf_${s}`, 0, -0.3, 0, 0.55);
    }
  },
});

/** The Hollow Warden's body (#152). Cape, loincloth and mane swing on springs. */
export class WardenBody extends BossBody<MoveName> {
  constructor(scene: THREE.Object3D, gltf: GLTF) {
    super(scene, gltf, spec());
  }
}
