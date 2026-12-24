/** #152: the modelled weapons take the procedural ones' places in the hands and fit their scabbards. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { WEAPON_FAMILIES } from '../src/game/builds';
import { createHeroMaterials, createWeaponLook } from '../src/visuals/hero/heroMaterials';
import { buildFallbackArms } from '../src/visuals/hero/procedural/Arms';
import { buildQuiver, buildShield, buildSword } from '../src/visuals/hero/procedural/Gear';
import { SHEATHS, WeaponDress, WeaponModels, WORN_MODELS, type ModelId, type ScabbardKind } from '../src/visuals/hero/procedural/WeaponModels';

const scenes: Partial<Record<ModelId, THREE.Object3D>> = {};
let models: WeaponModels;
const mats = createHeroMaterials();
const look = createWeaponLook(mats.gradient);

beforeAll(async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const family of [...WEAPON_FAMILIES, ...WORN_MODELS]) {
    const file = readFileSync(`public/assets/models/weapons/${family}.glb`);
    const gltf = await new Promise<GLTF>((resolve, reject) => loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '', resolve, reject));
    scenes[family] = gltf.scene;
  }
  models = new WeaponModels(scenes);
});

/** Share of triangles whose winding agrees with their normals. */
function facing(geometry: THREE.BufferGeometry): number {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const index = geometry.getIndex() as THREE.BufferAttribute;
  const [a, b, c, m] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  let agree = 0;
  let all = 0;
  for (let i = 0; i < index.count; i += 3) {
    const at = [0, 1, 2].map((k) => index.getX(i + k));
    a.fromBufferAttribute(p, at[0]);
    b.fromBufferAttribute(p, at[1]).sub(a);
    c.fromBufferAttribute(p, at[2]).sub(a);
    b.cross(c);
    if (b.length() < 1e-9) continue;
    all++;
    if (b.dot(m.fromBufferAttribute(n, at[0])) > 0) agree++;
  }
  return agree / all;
}

describe('modelled weapons', () => {
  it.each(WEAPON_FAMILIES)('%s keeps its frame, and its mirror is one', (family) => {
    const box = models.get(family)!.body.geometry;
    box.computeBoundingBox();
    const { min, max } = box.boundingBox as THREE.Box3;
    if (family === 'runehands') expect(max.x - min.x).toBeLessThan(0.36);
    else {
      expect(min.y).toBeLessThan(-0.12);
      expect(max.y).toBeGreaterThan(0.5);
    }
    const other = models.get(family, true)!.body.geometry;
    other.computeBoundingBox();
    expect((other.boundingBox as THREE.Box3).max.x).toBeCloseTo(-min.x, 4);
    expect(facing(box)).toBeGreaterThan(0.97);
    expect(facing(other)).toBeGreaterThan(0.97);
  });

  it.each(['katana', 'longsword', 'twinblades'] as ScabbardKind[])('%s slides into its scabbard', (kind) => {
    const profile = SHEATHS[kind];
    const position = models.get(kind)!.body.geometry.getAttribute('position');
    let out = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const next = profile.findIndex(([at]) => at >= y);
      // The guard, its wings and the sword's halo stand outside.
      if (next < 1 || (kind !== 'katana' && y < 0.36 && Math.abs(x) > 0.054) || (kind !== 'longsword' && y < 0.2 && x < -0.042)) continue;
      const [a, b] = [profile[next - 1], profile[next]];
      const k = (y - a[0]) / (b[0] - a[0]);
      const [l, r, t] = [1, 2, 3].map((n) => THREE.MathUtils.lerp(a[n], b[n], k));
      // Six-sided: flat for the middle 60 %, then down to the edge.
      const half = (r - l) / 2;
      const u = Math.abs(x - (l + r) / 2) / half;
      const room = t * Math.min(1, (1 - u) / 0.4);
      if (u > 1 || Math.abs(z) > room + 0.0005) out = Math.max(out, u > 1 ? (u - 1) * half + 0.001 : Math.abs(z) - room);
    }
    expect(out, 'metres outside').toBe(0);
    expect(profile[profile.length - 1][0]).toBeGreaterThan((models.get(kind)!.body.geometry.boundingBox ?? new THREE.Box3()).max.y);
  });

  it('replaces only what is drawn, and leaves a family without a file alone', () => {
    const dress = new WeaponDress(new WeaponModels({ longsword: scenes.longsword }), look);
    const sword = buildSword(mats);
    const meshes = (): THREE.Mesh[] => sword.group.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[];
    expect(dress.wear(sword.group, 'katana')).toBe(false);
    expect(meshes().length).toBeGreaterThan(4);
    expect(dress.wear(sword.group, 'longsword')).toBe(true);
    expect(meshes()).toHaveLength(1);
    expect(sword.focus.parent).toBe(sword.group);
    expect(sword.tip.parent).toBe(sword.group);
    expect(dress.scabbard('longsword')).not.toBeNull();
    expect(dress.scabbard('katana')).toBeNull();
  });

  it('hangs cloth down and never lets it loose', () => {
    const dress = new WeaponDress(models, look);
    const { group } = buildSword(mats);
    dress.wear(group, 'katana');
    const cloth = group.getObjectByName('katana-cloth') as THREE.Object3D;
    group.rotation.z = 1;
    for (let i = 0; i < 400; i++) {
      group.updateMatrixWorld(true);
      dress.update(1 / 60, 'katana', 1, 0);
    }
    expect(2 * Math.acos(Math.abs(cloth.quaternion.w))).toBeLessThan(2.31);
    group.updateMatrixWorld(true);
    const end = new THREE.Vector3(0.05, -0.18, 0).applyMatrix4(cloth.matrixWorld).sub(cloth.getWorldPosition(new THREE.Vector3()));
    expect(end.normalize().y).toBeLessThan(-0.9);
  });

  it.each([['shield', buildShield], ['quiver', buildQuiver]] as const)('the %s is worn in place of the drawn one', (id, build) => {
    const group = build(mats);
    expect(new WeaponDress(models, look).wear(group, id)).toBe(true);
    const drawn = group.getObjectByName(`${id}-model`) as THREE.Mesh;
    expect(facing(drawn.geometry)).toBeGreaterThan(0.97);
    // No ivory or gold of the old round shield and quiver is left beside it.
    expect(group.children.filter((o) => (o as THREE.Mesh).isMesh && !o.name.startsWith(id))).toHaveLength(0);
  });

  it('the fallback hero still carries the procedural ones', () => {
    const root = new THREE.Group();
    buildFallbackArms(mats, root);
    let modelled = 0;
    root.traverse((o) => void (modelled += Number(o.name.endsWith('-model'))));
    expect(modelled).toBe(0);
  });
});
