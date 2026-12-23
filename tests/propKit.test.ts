import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createIO } from '../scripts/assets/io';
import { sliceSoup, soupBounds, soupVolume, wholeSoup } from '../src/destruction/Slicer';
import { MeshBuilder } from '../src/world/geometry';
import { addPropModel, splitParts, type PropPart } from '../src/world/props/PropKit';

/** The shipped GLB as the loader hands it over (quantized, `_PART` lowercased). */
async function load(name: string): Promise<PropPart[]> {
  const doc = await (await createIO()).read(`public/assets/models/props/${name}.glb`);
  const node = doc.getRoot().listNodes().find((n) => n.getMesh())!;
  const prim = node.getMesh()!.listPrimitives()[0];
  const g = new THREE.BufferGeometry();
  for (const [semantic, key] of [['POSITION', 'position'], ['COLOR_0', 'color'], ['_PART', '_part']]) {
    const a = prim.getAttribute(semantic)!;
    g.setAttribute(key, new THREE.BufferAttribute(a.getArray()!, a.getElementSize(), a.getNormalized()));
  }
  g.setIndex(new THREE.BufferAttribute(prim.getIndices()!.getArray()!, 1));
  return splitParts(g, new THREE.Matrix4().fromArray(node.getWorldMatrix()), node.getExtras().solid as number[]);
}

const triangles = (parts: PropPart[]): number => parts.reduce((n, p) => n + p.geometry.getAttribute('position').count / 3, 0);

describe('Blender props', () => {
  it('the crate is a 0.9 m box of closed parts within its budget', async () => {
    const parts = await load('crate');
    expect(parts).toHaveLength(34);
    expect(triangles(parts)).toBeLessThanOrEqual(500);
    expect(parts.filter((p) => p.solid)).toHaveLength(4); // the core and three lid boards
    // Outward winding: every part encloses a positive volume.
    for (const p of parts) {
      const position = p.geometry.getAttribute('position').array as Float32Array;
      expect(soupVolume(wholeSoup(position, new Float32Array(position.length)))).toBeGreaterThan(0);
    }
    const b = new MeshBuilder({ solids: 0.3 });
    addPropModel(b, parts, new THREE.Matrix4());
    const g = b.build();
    const box = g.boundingBox!;
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y).toBeGreaterThan(0.88);
    expect(box.max.y).toBeLessThan(0.96);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.88);
    expect(box.max.x - box.min.x).toBeLessThan(1);
    expect((g.userData.solids as unknown[]).length).toBe(4);
  });

  it('keeps the colours it was painted with', async () => {
    const parts = await load('crate');
    const b = new MeshBuilder();
    addPropModel(b, parts, new THREE.Matrix4());
    const painted = b.build().getAttribute('color').array as Float32Array;
    const source = parts.flatMap((p) => [...p.colors]);
    for (let f = 0; f < source.length / 3; f++) for (let k = 0; k < 3; k++) expect(Math.abs(painted[f * 9 + k] - source[f * 3 + k])).toBeLessThan(0.05); // neighbouring facets melt a little (softShade)
  });

  it('slices like a procedural prop: volume kept, both halves real', async () => {
    const b = new MeshBuilder();
    addPropModel(b, await load('crate'), new THREE.Matrix4());
    const g = b.build();
    const soup = wholeSoup(g.getAttribute('position').array as Float32Array, g.getAttribute('color').array as Float32Array, g.userData.parts as Int32Array);
    const l = Math.hypot(0.4, 1, 0.2);
    const cut = sliceSoup(soup, 0.4 / l, 1 / l, 0.2 / l, 0.42);
    const before = soupVolume(soup);
    expect(Math.abs(soupVolume(cut.above!) + soupVolume(cut.below!) - before) / before).toBeLessThan(0.01);
    expect(soupBounds(cut.below!)[1]).toBeLessThan(0.05);
  });
});
