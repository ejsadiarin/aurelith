import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HAIRS, OUTFITS, partFiles, PRESETS, RACES, randomLook, sanitizeLook, sanitizeOwn, lookName } from '../src/game/looks';
import { joinVrm, readGlb } from '../src/visuals/vrm/join';
import { migrateSave, Pilgrim } from '../src/game/Pilgrim';
import { rand, setSeed } from '../src/core/rng';

const DIR = 'public/assets/models/vrm/created';
const load = (name: string): ArrayBuffer => {
  const b = readFileSync(`${DIR}/${name}.vrm`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const every = (['female', 'male'] as const).flatMap((gender) => RACES.flatMap((race) => Object.keys(HAIRS[gender]).flatMap((hair) => [null, ...OUTFITS].map((outfit) => ({ gender, race, hair, outfit })))));

describe('a hero put together from parts (#155)', () => {
  it('has a file for every choice', () => {
    for (const look of every) for (const name of partFiles(look)) expect(existsSync(`${DIR}/${name}.vrm`), name).toBe(true);
  });

  it('joins any three into one sound file', () => {
    // Each hairstyle and each outfit at least once.
    for (const look of every.filter((_, i) => i % 5 === 0)) {
      const parts = partFiles(look);
      const { json, bin } = readGlb(joinVrm(parts.map(load)));
      const names = json.nodes.map((n: { name: string }) => n.name);
      expect(new Set(names).size).toBe(names.length);
      const up = new Map<number, number>();
      json.nodes.forEach((n: { children?: number[] }, i: number) => {
        for (const c of n.children ?? []) {
          expect(up.has(c)).toBe(false);
          up.set(c, i);
        }
      });
      const reaches = (i: number): boolean => (up.has(i) ? reaches(up.get(i)!) : i === 0);
      for (const skin of json.skins) {
        expect(skin.joints.length).toBeLessThanOrEqual(256);
        expect(json.accessors[skin.inverseBindMatrices].count).toBe(skin.joints.length);
        for (const j of skin.joints) expect(reaches(j)).toBe(true);
      }
      let triangles = 0;
      for (const mesh of json.meshes) for (const p of mesh.primitives) {
        expect(json.materials[p.material]).toBeDefined();
        const points = json.accessors[p.attributes.POSITION].count;
        for (const a of Object.values(p.attributes) as number[]) expect(json.accessors[a].count).toBe(points);
        triangles += json.accessors[p.indices].count / 3;
      }
      expect(triangles).toBeLessThan(47_000);
      for (const v of json.bufferViews) {
        const packed = v.extensions?.EXT_meshopt_compression;
        const [from, size, room] = packed ? [packed.byteOffset, packed.byteLength, bin.length] : [v.byteOffset, v.byteLength, bin.length];
        expect(from + size).toBeLessThanOrEqual(room);
        if (packed) expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(json.buffers[1].byteLength);
      }
      const vrm = json.extensions.VRM;
      expect(vrm.materialProperties).toHaveLength(json.materials.length);
      expect(vrm.materialProperties.map((m: { name: string }) => m.name)).toEqual(json.materials.map((m: { name: string }) => m.name));
      for (const g of vrm.secondaryAnimation.boneGroups) {
        for (const b of g.bones) expect(names[b]).toMatch(/^J_Sec_/);
        for (const c of g.colliderGroups) expect(vrm.secondaryAnimation.colliderGroups[c]).toBeDefined();
      }
    }
  });
});

describe('the recipe', () => {
  it('starts from both presets without clothes', () => {
    expect(PRESETS.female.outfit).toBeNull();
    expect(PRESETS.male.outfit).toBeNull();
  });

  it('survives a save, and nonsense becomes something that can be built', () => {
    setSeed(7);
    for (let i = 0; i < 200; i++) {
      const look = randomLook(rand);
      expect(sanitizeLook(JSON.parse(JSON.stringify(look)))).toEqual(look);
      expect(look.outfit).not.toBeNull();
    }
    const odd = sanitizeLook({ gender: 'male', hair: 'hime', skin: 'green', hairColour: -4, eyes: 3, outfit: 'none' })!;
    expect(odd.hair).toBe('a');
    expect(odd.hairColour).toBeNull();
    expect(sanitizeLook({ gender: 'robot' })).toBeNull();
    expect(sanitizeOwn({ look: PRESETS.male, name: '  A very long name that never ends ', bust: 'javascript:alert(1)' })).toEqual({ look: PRESETS.male, name: 'A very long name tha', bust: null, full: null });
  });

  it('is kept with the journey; older saves have none', () => {
    const pilgrim = new Pilgrim(null, 'katana');
    expect(pilgrim.hero.name).toBe('Seraphine');
    pilgrim.setOwn({ look: { ...PRESETS.male, race: 'elf' }, name: 'Ash', bust: null, full: null });
    const back = new Pilgrim(JSON.parse(JSON.stringify(pilgrim.toSave())));
    expect(back.hero.name).toBe('Ash');
    expect(back.heroId).toBe('elian');
    expect(back.own?.look.race).toBe('elf');
    expect(lookName(PRESETS.male)).toBe('Elian');
    const { own: _own, ...old } = pilgrim.toSave();
    void _own;
    expect(new Pilgrim(migrateSave({ ...old, version: 17 })).own).toBeNull();
  });
});
