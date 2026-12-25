import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DYES, PARTS, partColours } from '../src/game/attire';
import type { Attire, HeroId } from '../src/game/types';
import { noTints, setTints } from '../src/visuals/vrm/tint';

describe('own colours for clothes', () => {
  it('knows a colour for every part in every ready-made dye', () => {
    for (const hero of ['seraphine', 'elian'] as HeroId[]) {
      for (const attire of Object.keys(DYES) as Attire[]) {
        for (const { id } of DYES[attire]) {
          const colours = partColours(hero, attire, id);
          expect(colours).toHaveLength(PARTS[hero][attire].length);
          for (const c of colours) expect(c).toMatch(/^#[0-9a-f]{6}$/);
        }
      }
    }
  });

  it('leaves the paint alone until a part is given a colour', () => {
    const tints = noTints();
    const off = new THREE.Vector4(0, 0, 0, 0);
    expect(tints.value.every((t) => t.equals(off))).toBe(true);
    setTints(tints, 'seraphine', 'seaside', [null, '#7a2be0']);
    expect(tints.value[0].equals(off)).toBe(true);
    expect(tints.value[1].w).toBe(1);
    setTints(tints, 'seraphine', 'seaside', []);
    expect(tints.value.every((t) => t.equals(off))).toBe(true);
  });
});
