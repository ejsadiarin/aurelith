import * as THREE from 'three';
import { coastZ } from '../atlas';
import { waterMaterial } from './WaterPass';

/** The coast is followed this far each way; beyond it the sea is open. */
const REACH = 1760;
const OPEN = 5200;
/** Rows of the sheet, metres out from the waterline; the first lies under the sand. */
const ROWS = [-48, -24, -8, 6, 22, 45, 80, 160, 420];

/**
 * The sea (#136): one flat sheet from under the sand to beyond the horizon,
 * at height 0. Where it is shallow and where it breaks is read from the land
 * under it in the frame, so it needs no map of its own: islands and river
 * mouths get their surf for free.
 */
export function buildSea(): THREE.Mesh {
  const xs = [-OPEN, -3000, -2200];
  for (let x = -REACH; x <= REACH; x += 14) xs.push(x);
  xs.push(2200, 3000, OPEN);
  const pos: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  const wide = ROWS.length + 1;
  xs.forEach((x, i) => {
    const edge = coastZ(x);
    for (let j = 0; j < wide; j++) {
      const out = ROWS[j];
      pos.push(x, 0, j < ROWS.length ? edge + out : OPEN);
      // Drift toward the shore; z: how much of the swash a point takes; ripple size.
      flow.push(0.35, -0.94, j < 5 ? 1 : 0, 2.6);
      if (i === 0 || j === 0) continue;
      const [a, b, c, d] = [(i - 1) * wide + j - 1, i * wide + j - 1, (i - 1) * wide + j, i * wide + j];
      index.push(a, c, b, b, c, d);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, waterMaterial(true));
  mesh.name = 'the-sea';
  // Under rivers and ponds where they meet.
  mesh.renderOrder = -1;
  return mesh;
}
