import { describe, expect, it } from 'vitest';
import { loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import { migrateSave, Pilgrim, type SaveData } from '../src/game/Pilgrim';

// #107: Cleave, Hollow Purple and Dawnbringer left the skill bar for the Ultimate key.
describe('a bar the player edited, from before the three became Ultimates', () => {
  const edited = ['nova', 'zoltraak', 'purple', 'rasengan', 'mirror', 'dawnbringer', 'starfall', 'ward', 'mend', null] as unknown as LoadoutSlot[];

  it('fills their keys with skills of the weapon and keeps the rest where it was', () => {
    const bar = loadoutFor('staff', edited);
    edited.forEach((art, i) => {
      if (i === 2 || i === 5) expect(bar[i], `key ${i}`).toBeTruthy();
      else expect(bar[i], `key ${i}`).toBe((art as string) === 'ward' ? 'cloister' : art);
    });
    expect(bar).not.toContain('purple');
    expect(bar).not.toContain('dawnbringer');
    const held = bar.filter(Boolean);
    expect(new Set(held).size).toBe(held.length);
  });

  it('still knows which keys they were after the save is migrated', () => {
    const save: SaveData = { ...new Pilgrim(null, 'mage').toSave(), loadout: edited };
    const migrated = migrateSave(save)!;
    expect(loadoutFor('staff', migrated.loadout)).toEqual(loadoutFor('staff', edited));
  });
});
