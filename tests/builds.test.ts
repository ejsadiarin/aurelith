import { describe, expect, it } from 'vitest';
import {
  ART_REQUIREMENT, FAMILY, WEAPON_FAMILIES, attunementOf, canSwapBuild, canUse, focusMultiplier, focusOf, SCHOOLS,
  masteryLevel, masteryXpFor, pairAllows, weaponAllows, WEAPON_INFO,
} from '../src/game/builds';
import { BOW_SKILLS } from '../src/combat/bow';
import { HERO_CLASSES } from '../src/game/classes';
import { ARMOURY, SPELLS, armouryItem, createItem } from '../src/game/content';
import { BAG_CAPACITY } from '../src/game/inventory';
import { DEFAULT_LOADOUT, LOADOUT_SIZE, defaultLoadout, fitsSlot, sanitizeLoadout } from '../src/game/loadout';
import { Pilgrim, SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import type { ClassId, Item, SaveData, SpellId } from '../src/game/types';

const CLASSES: ClassId[] = ['mage', 'warrior', 'ranger'];

/** A pre-v10 save: classes, a `staff` slot, no weights or schools. */
function oldSave(classId: ClassId, version: number, skills: string[] = []): SaveData {
  const relic = (slot: string, id: string): Item =>
    ({ id, name: 'Starfall Scepter', slot, rarity: 'epic', level: 7, power: 31, hp: 4, mana: 5, crit: 6, haste: 7, move: 1, flavor: 'x' }) as Item;
  return {
    version,
    classId,
    heroId: 'seraphine',
    level: 7,
    xp: 12,
    skillPoints: 0,
    skills,
    bag: [{ kind: 'gear', item: relic('staff', 'bag-staff') }, { kind: 'consumable', id: 'draught', count: 2 }],
    inventory: [relic('staff', 'bag-staff')],
    equipped: { staff: relic('staff', 'worn-staff'), robe: relic('robe', 'worn-robe'), circlet: null, charm: null },
    autoEquip: true,
    shrinesLit: { verdant: true, tide: false, sun: false },
    bossDefeated: false,
    itemsFound: 3,
    playTime: 100,
    muted: false,
    savedAt: 1,
    // The default bar of those days, seven skills long.
    loadout: ['starfall', 'zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'cloister', 'mend', 'corona'],
    world: { version: 1, edits: [], ruins: ['hut'], voxel: [], felled: [] },
  } as unknown as SaveData;
}

describe('builds (#80)', () => {
  it('every art has a requirement; only the basic and the dash are free', () => {
    expect(Object.keys(ART_REQUIREMENT).sort()).toEqual(Object.keys(SPELLS).sort());
    const free = (Object.keys(ART_REQUIREMENT) as SpellId[]).filter((a) => ART_REQUIREMENT[a].kind === 'free');
    expect(free.sort()).toEqual(['bolt', 'step']);
  });

  it('blade arts need a blade, spells a casting weapon and the school', () => {
    expect(canUse('cleave', { family: 'spear', attunement: [] })).toEqual({ ok: true });
    expect(canUse('cleave', { family: 'staff', attunement: ['solar'] })).toEqual({ ok: false, need: 'Needs a blade' });
    expect(canUse('nova', { family: 'staff', attunement: ['solar'] })).toEqual({ ok: false, need: 'Needs Frost attunement' });
    expect(canUse('nova', { family: 'runehands', attunement: ['frost'] })).toEqual({ ok: true });
    expect(canUse('nova', { family: 'longsword', attunement: ['frost'] }).ok).toBe(false);
    // #218: the bow has its own skills, no other blade's and no spell.
    for (const art of Object.keys(ART_REQUIREMENT) as SpellId[]) {
      expect(canUse(art, { family: 'bow', attunement: [...SCHOOLS] }).ok, art).toBe(['bolt', 'step', ...BOW_SKILLS, 'horizon'].includes(art));
    }
    for (const family of WEAPON_FAMILIES) expect(canUse('step', { family, attunement: [] }).ok).toBe(true);
  });

  it('attunement is the union; a one-school raiment focuses it', () => {
    expect(attunementOf([{ schools: ['storm', 'solar'] }, null, { schools: ['light', 'solar'] }])).toEqual(['solar', 'storm', 'light']);
    expect(focusOf({ schools: ['frost'] })).toBe('frost');
    expect(focusOf({ schools: ['frost', 'storm'] })).toBeNull();
    expect(focusMultiplier('nova', 'frost')).toBeCloseTo(1.2);
    expect(focusMultiplier('thunder', 'frost')).toBe(1);
    expect(focusMultiplier('basic', 'frost')).toBe(1);
  });

  it('the three outfits keep the old classes’ basics and stats', () => {
    for (const id of CLASSES) {
      const p = new Pilgrim(null, id);
      const cls = HERO_CLASSES[id];
      expect(p.classId).toBe(id);
      expect([p.basicRange, p.basicCooldown, p.heroClass.basicDamage]).toEqual([cls.basicRange, cls.basicCooldown, cls.basicDamage]);
      expect(p.stats.maxHp).toBe(Math.round((130 + 18) * cls.hpMul));
      expect(p.stats.damageReduction).toBeCloseTo(cls.damageReduction);
    }
    expect(FAMILY.katana.basicCooldown).toBeLessThan(FAMILY.greataxe.basicCooldown);
    expect(FAMILY.runehands.basicRange).toBeLessThan(FAMILY.wand.basicRange);
  });

  it('criticals are rare: under 10 % on a new journey, never above 20 %', () => {
    for (const family of WEAPON_FAMILIES) {
      expect(new Pilgrim(null, family).stats.critChance).toBeLessThan(0.1);
      expect(new Pilgrim(null, family, 'seraphine', true).stats.critChance).toBeLessThanOrEqual(0.2);
    }
  });

  it('a two-handed weapon stows the off-hand, never loses it, and refuses with a full bag', () => {
    const p = new Pilgrim(null, 'warrior');
    p.autoEquip = false;
    const shield = p.equipped.offhand!;
    const axe = { ...createItem({ slot: 'weapon', family: 'greataxe' }), mastery: 1 };
    p.addItem(axe);
    while (!p.bagFull) p.addConsumable('draught', 5);
    expect(p.equipRefusal(axe)).toContain('No room');
    expect(p.equipFromBag(axe.id)).toBeNull();
    expect(p.equipped.offhand?.id).toBe(shield.id);
    p.bag.pop();
    expect(p.equipFromBag(axe.id)).not.toBeNull();
    expect(p.equipped.offhand).toBeNull();
    expect(p.bag.length).toBe(BAG_CAPACITY);
    expect(p.bag.some((e) => e.uid === shield.id)).toBe(true);
    expect(p.equipRefusal(shield)).toContain('one-handed');
  });

  it('mastery levels 1–20 and gates weapons', () => {
    expect(masteryLevel(0)).toBe(1);
    expect(masteryLevel(masteryXpFor(10))).toBe(10);
    expect(masteryLevel(1e9)).toBe(20);
    const p = new Pilgrim(null, 'mage');
    const fine = createItem({ slot: 'weapon', family: 'katana', minRarity: 'legendary' });
    expect(p.equipRefusal(fine)).toBe('Needs Katana mastery 10.');
    p.mastery.katana = masteryXpFor(10);
    expect(p.equipRefusal(fine)).toBeNull();
    expect(p.gainMastery(20)).toBe(2);
    expect(p.mastery.staff).toBe(20);
  });

  it('refuses unusable arts, remembers loadouts per family and swaps two builds', () => {
    const p = new Pilgrim(null, 'mage');
    p.autoEquip = false;
    expect(p.setLoadoutSlot(0, 'moonfang')).toBe(false);
    expect(p.setLoadoutSlot(0, 'nova')).toBe(true);
    const staffArts = [...p.loadout];
    const staff = p.equipped.weapon!.id;
    expect(p.swapBuild()).toBe(true); // B starts as a copy
    const sword = createItem({ slot: 'weapon', family: 'longsword' });
    sword.mastery = 1;
    p.addItem(sword);
    p.equipFromBag(sword.id);
    expect(p.setLoadoutSlot(0, 'moonfang')).toBe(true);
    const swordArts = [...p.loadout];
    expect(p.swapBuild()).toBe(true);
    expect([p.equipped.weapon?.id, p.activeBuild]).toEqual([staff, 0]);
    expect(p.loadout).toEqual(staffArts);
    const restored = new Pilgrim(p.toSave());
    expect(restored.swapBuild()).toBe(true);
    expect(restored.equipped.weapon?.id).toBe(sword.id);
    expect(restored.loadout).toEqual(swordArts);
    expect(canSwapBuild(4.9, false)).toBe(false);
    expect(canSwapBuild(5, false)).toBe(true);
    expect(canSwapBuild(0, true)).toBe(true);
  });

  it('bare hands survive a save and are runehands', () => {
    const p = new Pilgrim(null, 'mage');
    expect(p.unequip('weapon')).toBe(true);
    const restored = new Pilgrim(p.toSave());
    expect([restored.family, restored.classId, restored.equipped.weapon]).toEqual(['runehands', 'mage', null]);
  });

  it('the sandbox unlocks everything, but the held weapon decides the arts (#85)', () => {
    const p = new Pilgrim(null, 'staff', 'seraphine', true);
    for (const entry of ARMOURY) expect(armouryItem(entry.key), entry.key).not.toBeNull();
    expect(p.masteryLevel('katana')).toBe(20);
    expect(p.ownedFamilies()).toEqual(WEAPON_FAMILIES);
    for (const art of ['breath', 'cleave', 'moonfang', 'hundredfold', 'corona', 'requiem'] as const) {
      expect(p.abilityUnlocked(art), art).toBe(false);
      // #83: a family-bound art names its weapons.
      expect(p.needFor(art)).toBe(art === 'breath' ? 'Needs a katana or spear' : art === 'hundredfold' ? 'Needs a katana or twin longswords' : 'Needs a blade');
    }
    expect(p.setLoadoutSlot(0, 'moonfang')).toBe(false);
    // Every school counts as attuned, whatever is worn.
    p.wearArmoury('robe:light:none');
    for (const art of ['nova', 'purple', 'starfall', 'sanctum'] as const) expect(p.abilityUnlocked(art), art).toBe(true);
    expect(p.wield('katana')).toBe(true);
    for (const art of ['breath', 'cleave', 'moonfang', 'requiem'] as const) expect(p.abilityUnlocked(art), art).toBe(true);
    for (const art of ['nova', 'purple', 'cloister', 'sanctum'] as const) expect(p.abilityUnlocked(art), art).toBe(false);
    expect(p.setLoadoutSlot(0, 'purple')).toBe(false);
    expect(p.wield('runehands')).toBe(true);
    expect([p.family, p.equipped.weapon, p.abilityUnlocked('nova'), p.abilityUnlocked('cleave')]).toEqual(['runehands', null, true, false]);
    expect(p.wield('longsword')).toBe(true);
    expect(p.equipped.offhand?.weight).toBeDefined();
  });

  it('every weapon starts with usable arts on its keys and its own ultimate (#85)', () => {
    for (const family of WEAPON_FAMILIES) {
      for (const p of [new Pilgrim(null, family), new Pilgrim(null, family, 'seraphine', true)]) {
        expect(p.family).toBe(family);
        expect(p.loadout).toEqual(defaultLoadout(family, p.beside));
        expect(p.loadout).toHaveLength(LOADOUT_SIZE);
        const held = p.loadout.filter((art) => art !== null);
        // #215: five skills, the guard, a buff at least.
        expect(held.length, family).toBeGreaterThanOrEqual(7);
        expect([p.loadout.slice(0, 5).every(Boolean), p.loadout[5], Boolean(p.loadout[6])], family).toEqual([true, null, true]);
        held.forEach((art) => expect(pairAllows(art, family, p.beside), `${family} ${art}`).toBe(true));
        p.loadout.forEach((art, i) => art && expect(fitsSlot(art, i)).toBe(true));
        expect(weaponAllows(p.ultimate, family), `${family} ultimate`).toBe(true);
        for (const art of WEAPON_INFO[family].opens) expect(weaponAllows(art, family), `${family} offers ${art}`).toBe(true);
      }
      // A new journey can cast something at once.
      const p = new Pilgrim(null, family);
      expect(p.loadout.some((art) => art && p.abilityUnlocked(art)), family).toBe(true);
    }
    expect(new Pilgrim(null, 'runehands').equipped.weapon).toBeNull();
    expect(new Pilgrim(null, 'longsword').equipped.offhand).not.toBeNull();
    expect(new Pilgrim(null, 'twinblades').equipped.offhand).toBeNull();
  });

  it('empty slots survive save and load; each weapon remembers its own bar (#85)', () => {
    const p = new Pilgrim(null, 'katana', 'seraphine', true);
    expect(p.loadout.filter((art) => art === null).length).toBeGreaterThan(0);
    const katana = [...p.loadout];
    expect(new Pilgrim(p.toSave()).loadout).toEqual(katana);
    expect(sanitizeLoadout(katana)).toEqual(katana);
    p.wield('staff');
    expect([p.loadout, p.ultimate]).toEqual([defaultLoadout('staff'), 'purple']);
    expect(p.setLoadoutSlot(0, 'gravity')).toBe(true);
    p.wield('katana');
    expect([p.loadout, p.ultimate]).toEqual([katana, 'cleave']);
    p.wield('staff');
    expect(p.loadout[0]).toBe('gravity');
  });

  it('every journey carries a common bow as a second weapon (#85)', () => {
    for (const family of WEAPON_FAMILIES) {
      const p = new Pilgrim(null, family);
      const bows = p.bag.filter((e) => e.kind === 'gear' && e.item.family === 'bow');
      expect(bows, family).toHaveLength(family === 'bow' ? 0 : 1);
      if (family === 'bow') continue;
      expect(p.equipped.weapon?.family ?? 'runehands').toBe(family);
      expect(p.wield('bow')).toBe(true);
      expect([p.equipped.weapon?.rarity, p.loadout]).toEqual(['common', defaultLoadout('bow')]);
    }
  });

  it('an older bow save keeps its arts for the weapon packed beside it (#85)', () => {
    const skills = ['mend', 'breath', 'cleave'];
    const p = new Pilgrim(migrateSave(oldSave('ranger', 9, skills)));
    expect([p.family, p.loadout]).toEqual(['bow', defaultLoadout('bow')]);
    expect(p.builds[1]?.items.weapon).toBe('spare-wand');
    expect(p.wield('wand')).toBe(true);
    // #220: Cloister was on 1: that key is free now.
    expect(p.loadout).toEqual([...DEFAULT_LOADOUT.slice(0, 7), null, 'mend', 'corona']);
    expect(p.abilityUnlocked('nova')).toBe(true);
  });

  it('a journey takes up only weapons it carries (#85)', () => {
    const p = new Pilgrim(null, 'katana');
    p.autoEquip = false;
    expect(p.ownedFamilies()).toEqual(['katana', 'runehands', 'bow']);
    expect(p.wield('staff')).toBe(false);
    p.addItem({ ...createItem({ slot: 'weapon', family: 'staff' }), mastery: 1 });
    expect(p.ownedFamilies()).toEqual(['katana', 'staff', 'runehands', 'bow']);
    expect(p.wield('staff')).toBe(true);
    expect(p.family).toBe('staff');
    expect(p.wield('katana')).toBe(true);
  });

  it('remembers what the hero wears (#149)', () => {
    const p = new Pilgrim(null, 'staff');
    expect(p.attire).toBe('traveller');
    p.attire = 'seaside';
    expect(new Pilgrim(p.toSave()).attire).toBe('seaside');
    expect(new Pilgrim({ ...p.toSave(), attire: 'crown' as never }).attire).toBe('traveller');
    // Colours: her swimsuit is ivory until another is chosen.
    expect(p.dyes).toMatchObject({ traveller: 'mage', seaside: 'ivory' });
    // A save from before the new Seraphine moves to her drawn colours, and since v17 so does Elian's; a colour chosen after that stays.
    const old = { ...p.toSave(), version: 14, dyes: { traveller: 'weapon', seaside: 'coral' } };
    expect(new Pilgrim(old).dyes).toMatchObject({ traveller: 'mage', seaside: 'coral' });
    expect(new Pilgrim({ ...old, heroId: 'elian' }).dyes.traveller).toBe('mage');
    expect(new Pilgrim({ ...old, version: 16, heroId: 'elian' }).dyes.traveller).toBe('mage');
    expect(new Pilgrim({ ...old, version: SAVE_VERSION, heroId: 'elian' }).dyes.traveller).toBe('weapon');
    p.dyes.seaside = 'coral';
    expect(new Pilgrim(p.toSave()).dyes.seaside).toBe('coral');
    expect(new Pilgrim({ ...p.toSave(), dyes: { seaside: 'plaid' } }).dyes.seaside).toBe('ivory');
  });

  it('a v10 save keeps its builds and gets a morning (#138)', () => {
    const { hour: _hour, ...rest } = new Pilgrim(null, 'katana').toSave();
    void _hour;
    const p = new Pilgrim(migrateSave({ ...rest, version: 10 })!);
    expect(p.builds).toEqual(rest.builds);
    expect(p.hour).toBe(9);
    p.hour = 21.5;
    expect(new Pilgrim(p.toSave()).hour).toBe(21.5);
  });

  it('migrates every older version without losing anything', () => {
    // Builds came with v10: what is older is made into them.
    for (let version = 1; version < 10; version++) {
      for (const classId of CLASSES) {
        const skills = ['zoltraak', 'purple', 'rasengan', 'cleave', 'thunder', 'breath', 'mend'];
        const old = oldSave(classId, version, skills);
        const migrated = migrateSave(old)!;
        expect(migrated.version).toBe(SAVE_VERSION);
        expect([migrated.level, migrated.xp]).toEqual([7, 12]);
        expect(migrated.shrinesLit).toEqual(old.shrinesLit);
        if (version > 1) expect(migrated.world?.ruins).toEqual(['hut']);
        const p = new Pilgrim(migrated);
        const family = classId === 'mage' ? 'staff' : classId === 'warrior' ? 'longsword' : 'bow';
        expect(p.equipped.weapon).toMatchObject({ id: 'worn-staff', family, rarity: 'epic', level: 7, power: 31, crit: 6, haste: 7 });
        expect(p.bag.some((e) => e.kind === 'gear' && e.item.id === 'bag-staff')).toBe(true);
        expect(p.bag.some((e) => e.kind === 'consumable' && e.count === 2)).toBe(true);
        // Every kindled, slotted art can be used by one of the two builds.
        const kindled = old.loadout!.flatMap((a) => (a && p.kindled(a) ? [a] : []));
        const usable = new Set(kindled.filter((a) => p.needFor(a) === null));
        const spareBlade = p.bag.some((e) => e.kind === 'gear' && e.item.id === 'spare-longsword');
        if (p.builds[1]) {
          p.swapBuild();
          for (const a of kindled) if (p.needFor(a) === null) usable.add(a);
        }
        for (const art of kindled) {
          const viaSpare = spareBlade && ART_REQUIREMENT[art].kind === 'blade';
          expect(usable.has(art) || viaSpare, `${classId} v${version} ${art}`).toBe(true);
        }
      }
    }
  });
});
