import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { liftFlames } from '../src/world/anime/fires';

const WARM = [1, 0.4, 0.05];
/** A box of one colour, its foot at y. */
const box = (x: number, y: number, w: number, h: number, colour: readonly number[]): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, w).toNonIndexed().translate(x, y + h / 2, 0);
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => colour).flat(), 3));
  return g;
};
const join = (...gs: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'color']) out.setAttribute(name, new THREE.Float32BufferAttribute(gs.flatMap((g) => [...(g.getAttribute(name).array as Float32Array)]), 3));
  return out;
};

describe('flames out of a model (#282)', () => {
  it('skins within one another are one flame; coals, glass and stone stay', () => {
    const { left, flames } = liftFlames(join(
      box(0, 1, 0.4, 1, WARM), box(0, 1.1, 0.2, 0.6, [1, 0.7, 0.2]),
      box(3, 1, 0.1, 0.2, WARM),
      box(6, 1, 0.3, 0.1, WARM), box(9, 1, 0.3, 1, [1, 0.72, 0.5]), box(12, 1, 0.3, 1, [0.3, 0.3, 0.3]),
    ));
    expect(flames.map(({ x, y, h }) => [x, y, h].map((v) => +v.toFixed(3)))).toEqual([[0, 1, 1], [3, 1, 0.2]]);
    expect(left.index!.count).toBe(3 * 36);
  });
  it('a tongue that leans within a fire goes with it, a coal does not', () => {
    const fire = [box(0, 0, 0.6, 1.5, WARM)];
    const { left, flames } = liftFlames(join(...fire, box(0.2, 0.1, 0.8, 0.5, WARM), box(0.25, 0, 0.2, 0.1, WARM)));
    expect(flames).toHaveLength(1);
    expect(left.index!.count).toBe(36);
  });
  it('nothing warm: the mesh as it was', () => {
    const g = box(0, 0, 1, 2, [0.2, 0.4, 0.9]);
    expect(liftFlames(g)).toEqual({ left: g, flames: [] });
  });
});
