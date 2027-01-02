import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { SUIT_IDS } from '../src/game/suits';
import { ARMOUR_BONES, fit, WornSuit } from '../src/visuals/armour/wear';

const PX = 0.00233;
/** The table the suits are weighted by, read from the Blender side. */
function table(): Map<string, number[]> {
  const src = readFileSync('assets-src/blender/armour/bind.py', 'utf8');
  return new Map([...src.slice(0, src.indexOf('NEXT =')).matchAll(/"(\w+)": \(([-\d., ]+)\)/g)].map(([, name, at]) => [name, at.split(',').map(Number)]));
}
const own = (): Map<string, THREE.Vector3> => {
  const t = table();
  return new Map(ARMOUR_BONES.map((name) => {
    const side = /^(left|right)([A-Z]\w*)/.exec(name);
    const [d, y, s] = t.get(side ? side[2] : name)!;
    return [name, new THREE.Vector3(d * (side?.[1] === 'right' ? -1 : 1) * PX, (830 - y) * PX, (1096 - s) * PX)];
  }));
};

describe('a suit of armour on a body (#295)', () => {
  it('has one table of joints, in Blender and in the game', () => {
    expect(ARMOUR_BONES).toHaveLength(table().size * 2 - 6);
    for (const name of table().keys()) expect(ARMOUR_BONES.some((b) => b === name || b === `left${name}`), name).toBe(true);
  });
  it('lies as it was made on a body with the same joints', () => {
    const rest = own();
    for (const [name, m] of fit(rest)) {
      const p = rest.get(name)!.clone().add(new THREE.Vector3(0.03, -0.05, 0.04));
      expect(p.clone().applyMatrix4(m).distanceTo(p), name).toBeLessThan(1e-3);
    }
  });
  it('brings both ends of every limb to the joints of a smaller body with its arms out', () => {
    const rest = own();
    const arm = ['UpperArm', 'LowerArm', 'Hand', 'MiddleProximal'];
    arm.forEach((part, i) => rest.set(`left${part}`, new THREE.Vector3(0.14 + [0, 0.25, 0.46, 0.54][i], 1.4, 0)));
    const at = own();
    const fitted = fit(rest);
    for (let i = 0; i < 3; i++) for (const end of [i, i + 1]) expect(at.get(`left${arm[end]}`)!.clone().applyMatrix4(fitted.get(`left${arm[i]}`)!).distanceTo(rest.get(`left${arm[end]}`)!), arm[i] + end).toBeLessThan(2e-3);
  });
  it('is the same wherever in the world it is put on', () => {
    const model = { geometry: new THREE.BufferGeometry(), maps: { color: new THREE.Texture(), normal: new THREE.Texture(), orm: new THREE.Texture() } };
    const at = (x: number, z: number): number[] => {
      const bones = [...own()].map(([name, p]) => {
        const bone = new THREE.Bone();
        bone.name = name;
        bone.position.copy(p);
        return bone;
      });
      const skin = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
      const body = new THREE.Group().add(skin, ...bones);
      body.updateMatrixWorld(true);
      skin.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
      body.position.set(x, 9, z);
      body.updateMatrixWorld(true);
      return new WornSuit(model, new Map(bones.map((b) => [b.name, b])), skin).mesh.skeleton.boneInverses.flatMap((m) => m.elements);
    };
    const here = at(0, 0);
    at(-1600, 460).forEach((v, i) => expect(v).toBeCloseTo(here[i], 4));
  });
  it('every suit’s file: no corner without a direction or a bone', async () => {
    await MeshoptDecoder.ready;
    // The king's white one is worn by him alone, his old black one by anybody; their capes are meshes of their own, so that the game can leave them out.
    for (const id of new Set<string>([...SUIT_IDS, 'king', 'black'])) {
      const b = readFileSync(`public/assets/models/armour/${id}.glb`);
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
      const meshes: THREE.Mesh[] = [];
      gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      expect(meshes.map((m) => m.name), id).toEqual(id === 'king' || id === 'black' ? ['armour', 'cape'] : ['armour']);
      for (const mesh of meshes) {
        const { normal, skinWeight } = mesh.geometry.attributes;
        let bad = 0;
        for (let i = 0; i < normal.count; i++) if (!(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.5 && skinWeight.getX(i) + skinWeight.getY(i) > 0.5)) bad++;
        expect(bad, `${id} ${mesh.name}`).toBe(0);
      }
    }
  });
});
