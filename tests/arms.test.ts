/** #88: the held family is the only weapon shown, and the shield only beside a one-handed one. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FAMILY, WEAPON_FAMILIES } from '../src/game/builds';
import { createHeroMaterials } from '../src/visuals/hero/heroMaterials';
import { buildFallbackArms, showArms } from '../src/visuals/hero/procedural/Arms';

const root = new THREE.Group();
const arms = buildFallbackArms(createHeroMaterials(), root);

/** Every mesh that would be drawn: visible itself and up to the root. */
function drawn(): Set<THREE.Object3D> {
  const out = new Set<THREE.Object3D>();
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) out.add(o);
  });
  return out;
}

const meshesOf = (objects: THREE.Object3D[]): THREE.Object3D[] => {
  const out: THREE.Object3D[] = [];
  for (const object of objects) object.traverse((o) => void ((o as THREE.Mesh).isMesh && out.push(o)));
  return out;
};

describe('weapon families on the hero', () => {
  it.each(WEAPON_FAMILIES)('%s shows its own pieces and nothing else', (family) => {
    for (const shield of [false, true]) {
      showArms(arms, family, shield);
      // #109: the arrow is on the string only while it is drawn.
      const expected = meshesOf(arms.families[family].objects).filter((o) => o.name !== 'nocked-arrow');
      if (shield && FAMILY[family].hands === 1) expected.push(...meshesOf([arms.shield]));
      expect(expected.length).toBeGreaterThan(0);
      expect(drawn()).toEqual(new Set(expected));
    }
  });

  it('gives every family its own focus and a tip clear of the grip', () => {
    const focuses = new Set(WEAPON_FAMILIES.map((family) => arms.families[family].focus));
    expect(focuses.size).toBe(WEAPON_FAMILIES.length);
    root.updateMatrixWorld(true);
    for (const family of WEAPON_FAMILIES) {
      const { tip } = arms.families[family];
      expect(tip.parent).not.toBeNull();
      const reach = tip.getWorldPosition(new THREE.Vector3()).distanceTo((tip.parent as THREE.Object3D).getWorldPosition(new THREE.Vector3()));
      expect(reach, family).toBeGreaterThan(0.12);
    }
  });

  it('pairs the twin blades and puts two-handed stances on the long weapons', () => {
    expect(arms.families.twinblades.held).toHaveLength(2);
    expect(arms.families.twinblades.held[0].object.parent?.name).toBe('hand_r');
    expect(arms.families.twinblades.held[1].object.parent?.name).toBe('hand_l');
    for (const family of ['katana', 'greataxe', 'spear'] as const) expect(arms.families[family].twoHand).toBeDefined();
  });
});
