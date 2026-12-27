import { describe, expect, it } from 'vitest';
import { WEAPON_FAMILIES, canBeSecond, pairAllows, weaponAllows, wielderOf, SCHOOLS, type WeaponFamily } from '../src/game/builds';
import { GUARD_SLOT, LOADOUT_ARTS, ULTIMATES, defaultLoadout, isLent } from '../src/game/loadout';
import { Pilgrim, SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import { createItem } from '../src/game/content';
import { placeBeside } from '../src/visuals/hero/WeaponCarry';
import type { SaveData } from '../src/game/types';

const pairs = WEAPON_FAMILIES.flatMap((a) => WEAPON_FAMILIES.filter((b) => b !== a && canBeSecond(b)).map((b) => [a, b] as const));
const arts = [...LOADOUT_ARTS, ...ULTIMATES];

function sandbox(first: WeaponFamily): Pilgrim {
  const p = new Pilgrim(null, first, 'seraphine', true);
  if (p.equipped.offhand) p.unequip('offhand');
  return p;
}

describe('a second weapon (#160)', () => {
  it('changes no stat, basic attack or kit, whatever the pair', () => {
    for (const [first, second] of pairs) {
      const p = sandbox(first);
      const alone = JSON.stringify([p.stats, p.heroClass, p.classId, p.family, p.focus, p.powerScore, p.equippedScore]);
      expect(p.setSecond(second), `${first} + ${second}`).toBe(true);
      expect(JSON.stringify([p.stats, p.heroClass, p.classId, p.family, p.focus, p.powerScore, p.equippedScore]), `${first} + ${second}`).toBe(alone);
    }
  });

  it('greataxe, spear and staff are never the second one (#215)', () => {
    for (const big of ['greataxe', 'spear', 'staff'] as const) {
      const p = sandbox('katana');
      expect([p.setSecond(big), p.second], big).toEqual([false, null]);
    }
  });

  it('opens exactly what either weapon knows, and the first one casts what both know', () => {
    for (const [first, second] of pairs) {
      const p = sandbox(first);
      p.setSecond(second);
      for (const art of arts) {
        const can = weaponAllows(art, first) || weaponAllows(art, second);
        expect(p.needFor(art) === null, `${first} + ${second}: ${art}`).toBe(can);
        expect(p.wielder(art)).toBe(weaponAllows(art, first) ? first : can ? second : null);
        expect(pairAllows(art, first, second)).toBe(can);
      }
    }
  });

  it('casts with the schools its own weapon and the raiment have', () => {
    const katana = { family: 'katana', attunement: [] } as const;
    expect(wielderOf('starfall', katana, { family: 'staff', attunement: ['solar'] })).toBe('staff');
    expect(wielderOf('starfall', katana, { family: 'staff', attunement: ['frost'] })).toBeNull();
    // The hands lack the school; the wand beside them has it.
    expect(wielderOf('mend', { family: 'runehands', attunement: [] }, { family: 'wand', attunement: ['light'] })).toBe('wand');
    expect(SCHOOLS.length).toBe(9);
  });

  it('keeps the bar as long as it was, and what the pair knows on it through a save', () => {
    const p = sandbox('katana');
    p.setSecond('runehands');
    const size = p.loadout.length;
    expect(p.setLoadoutSlot(0, 'lodestone')).toBe(true);
    expect(p.loadout).toHaveLength(size);
    const back = new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData);
    expect(back.second).toBe('runehands');
    expect(back.loadout[0]).toBe('lodestone');
    expect(back.wielder('lodestone')).toBe('runehands');
    // #215: put down, its key goes back to a skill of the first weapon's own.
    expect(back.setSecond(null)).toBe(true);
    expect(back.needFor('lodestone')).not.toBeNull();
    expect(back.loadout).not.toContain('lodestone');
    expect(weaponAllows(back.loadout[0]!, 'katana')).toBe(true);
  });

  it('lends one skill: a second one takes the key of the first (#215)', () => {
    const p = sandbox('katana');
    p.setSecond('runehands');
    p.setLoadoutSlot(0, 'lodestone');
    p.setLoadoutSlot(2, 'recoil');
    expect(p.loadout.filter((art) => isLent(art, 'katana'))).toEqual(['recoil']);
    expect(p.loadout[2]).toBe('recoil');
    // The guard is always the first weapon's.
    p.setLoadoutSlot(GUARD_SLOT, 'mirror');
    expect(p.loadout[GUARD_SLOT]).toBe('parry');
  });

  it('keeps a blade skill of the second blade through a save', () => {
    const p = sandbox('katana');
    p.setSecond('twinblades');
    p.setLoadoutSlot(1, 'swallow');
    expect(new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData).loadout[1]).toBe('swallow');
  });

  it('shares one place with the shield: whichever comes last has it', () => {
    const p = new Pilgrim(null, 'longsword', 'elian', true);
    expect(p.equipped.offhand).not.toBeNull();
    expect(p.setSecond('wand')).toBe(true);
    expect(p.equipped.offhand).toBeNull();
    expect(p.wearArmoury('offhand:shield')).toBe(true);
    expect(p.second).toBeNull();
  });

  it('changes places when the second weapon is taken in hand', () => {
    const p = sandbox('katana');
    p.setSecond('wand');
    expect(p.wield('wand')).toBe(true);
    expect([p.family, p.second]).toEqual(['wand', 'katana']);
    // What is too big to be the second one goes into the backpack.
    p.wield('staff');
    p.setSecond('katana');
    p.wield('katana');
    expect([p.family, p.second]).toEqual(['katana', null]);
  });

  it('is only there while a weapon of its family is carried, bare hands always', () => {
    const p = new Pilgrim(null, 'katana');
    expect(p.setSecond('twinblades')).toBe(false);
    expect(p.setSecond('katana')).toBe(false);
    expect(p.setSecond('runehands')).toBe(true);
    const axe = createItem({ slot: 'weapon', family: 'twinblades', level: 1, minRarity: 'common' });
    axe.mastery = 1;
    p.addItem(axe);
    expect(p.setSecond('twinblades')).toBe(true);
    p.discard(axe.id);
    expect(p.second).toBeNull();
  });

  it('belongs to the build: H swaps it with everything else', () => {
    const p = sandbox('katana');
    p.setSecond('runehands');
    p.swapBuild();
    p.setSecond('wand');
    p.swapBuild();
    expect(p.second).toBe('runehands');
    p.swapBuild();
    expect(p.second).toBe('wand');
  });

  it('leaves older saves with one weapon', () => {
    const old = { ...Pilgrim.makeStarterSave(), version: 13 } as SaveData;
    delete old.second;
    const migrated = migrateSave(old)!;
    expect(migrated.version).toBe(SAVE_VERSION);
    const p = new Pilgrim(migrated);
    expect(p.second).toBeNull();
    expect(p.loadout).toEqual(defaultLoadout(p.family));
  });

  it('never hangs two weapons in one place', () => {
    expect(placeBeside('katana', 'longsword')).toBe('deep');
    expect(placeBeside('katana', 'greataxe')).toBe('own');
    expect(placeBeside('staff', 'spear')).toBe('mirror');
    expect(placeBeside('greataxe', 'bow')).toBe('deep');
    expect(placeBeside('greataxe', 'wand')).toBe('own');
  });
});
