import { describe, expect, it } from 'vitest';
import { loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import { migrateSave, Pilgrim, type SaveData } from '../src/game/Pilgrim';

// #107: Cleave, Hollow Purple and Dawnbringer left the skill bar for the Ultimate key.
describe('a bar the player edited, from before the three became Ultimates', () => {
  const edited = ['nova', 'zoltraak', 'purple', 'rasengan', 'mirror', 'dawnbringer', 'starfall', 'ward', 'mend', null] as unknown as LoadoutSlot[];

  it('fills their keys, puts the guard on C and keeps the rest where it was (#215)', () => {
    const bar = loadoutFor('staff', edited);
    // Hollow Purple's key takes the staff's next skill; Starfall moves off C onto the key the mirror left.
    expect([bar[0], bar[1], bar[3], bar[4]]).toEqual(['nova', 'zoltraak', 'rasengan', 'starfall']);
    expect(bar[2]).toBe('cannon');
    expect(bar.slice(5)).toEqual([null, 'mirror', 'cloister', 'mend', null]);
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
