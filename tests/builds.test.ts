import { describe, expect, it } from 'vitest';
import {
  ART_REQUIREMENT, FAMILY, WEAPON_FAMILIES, attunementOf, canSwapBuild, canUse, focusMultiplier, focusOf,
  masteryLevel, masteryXpFor,
} from '../src/game/builds';
import { HERO_CLASSES } from '../src/game/classes';
import { ARMOURY, SPELLS, armouryItem, createItem } from '../src/game/content';
import { BAG_CAPACITY } from '../src/game/inventory';
import { DEFAULT_LOADOUT, LOADOUT_ARTS } from '../src/game/loadout';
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
    loadout: [...DEFAULT_LOADOUT],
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
    expect(p.setLoadoutSlot(0, 'cleave')).toBe(false);
    expect(p.setLoadoutSlot(0, 'nova')).toBe(true);
    const staffArts = [...p.loadout];
    const staff = p.equipped.weapon!.id;
    expect(p.swapBuild()).toBe(true); // B starts as a copy
    const sword = createItem({ slot: 'weapon', family: 'longsword' });
    p.addItem(sword);
    p.equipFromBag(sword.id);
    expect(p.setLoadoutSlot(0, 'cleave')).toBe(true);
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

  it('the sandbox locks nothing', () => {
    const p = new Pilgrim(null, 'ranger', 'seraphine', true);
    for (const entry of ARMOURY) expect(armouryItem(entry.key), entry.key).not.toBeNull();
    p.wearArmoury('weapon:greataxe');
    p.unequip('weapon');
    expect(p.masteryLevel('katana')).toBe(20);
    for (const art of LOADOUT_ARTS) expect(p.abilityUnlocked(art), art).toBe(true);
    for (const art of LOADOUT_ARTS) expect(p.setLoadoutSlot(art === 'ward' || art === 'mend' || art === 'breath' || art === 'corona' ? 7 : 0, art)).toBe(true);
  });

  it('migrates every older version without losing anything', () => {
    for (let version = 1; version < SAVE_VERSION; version++) {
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
        const kindled = old.loadout!.filter((a) => p.kindled(a));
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
