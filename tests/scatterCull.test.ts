import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Physics } from '../src/physics/Physics';
import type { SliceField } from '../src/destruction/SliceField';
import { NatureKit } from '../src/world/scatter/NatureKit';
import type { Placement } from '../src/world/scatter/rules';
import { ScatterField } from '../src/world/scatter/ScatterField';

/** #240: only trees in view are drawn, only those the shadow map holds cast. */
describe('scatter culling (#240)', () => {
  const placements: Placement[] = [];
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) {
    placements.push({ id: placements.length, family: 'round', kind: 'tree', x: x * 9, z: z * 9, yaw: x, scale: 1 + (Math.abs(x + z) % 3) * 0.4, tint: 0, region: 'halo-fields', destructible: false });
  }
  const wind = { uTime: { value: 0 }, uWindStrength: { value: 0 } } as unknown as ConstructorParameters<typeof ScatterField>[3];
  // Nothing is solid: a body-less world is enough for what is drawn.
  const anything: unknown = new Proxy(() => anything, { get: () => anything, apply: () => anything });
  const field = new ScatterField({ physics: anything as Physics, slices: {} as SliceField, heightAt: () => 0, hit: () => undefined }, NatureKit.procedural(), placements, wind);
  const eye = new THREE.Vector3(0, 3, 0);
  field.update(eye, 0);
  field.update(eye, 1);

  const frustum = (camera: THREE.Camera): THREE.Frustum => {
    camera.updateMatrixWorld();
    return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  const meshes = field.group.children.filter((o) => o.name === 'scatter') as THREE.InstancedMesh[];
  const at = (m: THREE.InstancedMesh, i: number): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(m.instanceMatrix.array, i * 16));
  const drawnNow = (): THREE.Vector3[] => meshes.flatMap((m) => Array.from({ length: m.visible ? m.count : 0 }, (_, i) => at(m, i)));
  const missingFrom = (list: THREE.Vector3[], held: THREE.Frustum): Placement[] =>
    placements.filter((p) => held.containsPoint(new THREE.Vector3(p.x, 1.5, p.z)) && !list.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 0.01));
  const shaded = (m: THREE.InstancedMesh): number => {
    const call = [null, null, null, null, null, null, null] as unknown as Parameters<THREE.Object3D['onBeforeShadow']>;
    m.onBeforeShadow(...call);
    const n = m.count;
    m.onAfterShadow(...call);
    return n;
  };
  const sun = new THREE.OrthographicCamera(-30, 30, 30, -30, 1, 250);
  sun.position.set(40, 90, 20);
  sun.lookAt(0, 0, 0);

  it('draws every tree whose trunk is in view, whichever way one turns, and leaves out most of the rest', () => {
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    camera.position.copy(eye);
    for (let turn = 0; turn < 12; turn++) {
      camera.rotation.y = turn * 0.55;
      const view = frustum(camera);
      field.cull(view, frustum(sun));
      const drawn = drawnNow();
      expect(missingFrom(drawn, view)).toEqual([]);
      expect(drawn.length).toBeLessThan(placements.length * 0.6);
      for (const m of meshes) expect((field.group.children[field.group.children.indexOf(m) - 1] as THREE.InstancedMesh).count).toBe(m.count);
    }
  });

  it('casts from every tree in the shadow map, seen or not, and hands the count back afterwards', () => {
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    camera.position.set(0, 3, 400);
    camera.rotation.y = Math.PI;
    field.cull(frustum(camera), frustum(sun));
    const casting: THREE.Vector3[] = [];
    for (const m of meshes) {
      expect(m.count).toBe(0);
      const n = m.visible && m.castShadow ? shaded(m) : 0;
      expect(m.count).toBe(0);
      for (let i = 0; i < n; i++) casting.push(at(m, i));
    }
    expect(missingFrom(casting, frustum(sun))).toEqual([]);
    expect(casting.length).toBeLessThan(placements.length);
  });

  it('moves nothing while the camera stands still (#245)', () => {
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    camera.position.copy(eye);
    camera.rotation.y = 0.8;
    const [view, shade] = [frustum(camera), frustum(sun)];
    field.cull(view, shade);
    field.cull(view, shade);
    const before = meshes.map((m) => m.instanceMatrix.version);
    field.cull(view, shade);
    expect(meshes.map((m) => m.instanceMatrix.version)).toEqual(before);
  });
});
