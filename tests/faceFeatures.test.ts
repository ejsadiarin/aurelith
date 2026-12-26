import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EYES, MOUTHS, NOSES, OWN_FACE, type EyesId, type FaceChoice, type Gender, type MouthId, type NoseId } from '../src/game/looks';
import { moveFeature, type FaceMarks } from '../src/visuals/vrm/features';

const marks: FaceMarks = { x: 0, unit: 0.041, eye: 1.76, nose: 1.732, lips: 1.7 };
const genders: Gender[] = ['female', 'male'];
const every: FaceChoice[] = (Object.keys(EYES) as EyesId[]).flatMap((eyes) => (Object.keys(NOSES) as NoseId[]).flatMap((nose) => (Object.keys(MOUTHS) as MouthId[]).map((mouth) => ({ eyes, nose, mouth }))));
const at = (x: number, y: number, z = -0.09) => new THREE.Vector3(x, y, z);
const moved = (p: THREE.Vector3, g: Gender, c: FaceChoice) => moveFeature(p, 'face', marks, g, c);

describe('eyes, noses and mouths of the creator (#155)', () => {
  it('has four eyes, three noses, three mouths, and all go together', () => expect(every).toHaveLength(36));

  it('leaves the two heroes as they are drawn', () => {
    for (const g of genders) for (const piece of ['face', 'iris', 'brow'] as const) for (const y of [1.66, 1.7, 1.73, 1.76, 1.79]) {
      const p = at(0.03, y);
      expect(moveFeature(p, piece, marks, g, OWN_FACE).distanceTo(p)).toBeLessThan(1e-9);
    }
  });

  it('is the same on both sides, and leaves jaw, ears and forehead alone', () => {
    for (const g of genders) for (const c of every) {
      for (const y of [1.7, 1.732, 1.76]) {
        const [l, r] = [moved(at(0.03, y), g, c), moved(at(-0.03, y), g, c)];
        expect(l.x).toBeCloseTo(-r.x, 9);
        expect(l.y).toBeCloseTo(r.y, 9);
      }
      for (const p of [at(0.09, 1.76), at(0.075, 1.7), at(0, 1.85), at(0, 1.64)]) expect(moved(p, g, c).distanceTo(p)).toBeLessThan(0.0008);
    }
  });

  it('never folds: what lay above stays above, what lay outside stays outside', () => {
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    for (const g of genders) for (const c of every) {
      for (let x = 0; x < 0.085; x += 0.003) for (let y = 1.66; y < 1.81; y += 0.003) {
        moveFeature(at(x, y), 'face', marks, g, c, a);
        expect(moveFeature(at(x, y + 0.001), 'face', marks, g, c, b).y).toBeGreaterThan(a.y);
        expect(moveFeature(at(x + 0.001, y), 'face', marks, g, c, b).x).toBeGreaterThan(a.x);
      }
    }
  });
});
