import { describe, expect, it } from 'vitest';
import { Pilgrim } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';

describe('Pilgrim stats and saves', () => {
  it('round-trips a save without losing progression', () => {
    const pilgrim = new Pilgrim(undefined, 'ranger', 'elian', false);
    pilgrim.gainXp(200);
    pilgrim.litShrines.sun = true;
    pilgrim.bossDefeated = true;
    pilgrim.autoEquip = false;
    const save = pilgrim.toSave();
    const restored = new Pilgrim(save);
    expect(restored.classId).toBe('ranger');
    expect(restored.heroId).toBe('elian');
    expect(restored.level).toBe(pilgrim.level);
    expect(restored.xp).toBe(pilgrim.xp);
    expect(restored.litShrines.sun).toBe(true);
    expect(restored.bossDefeated).toBe(true);
    expect(restored.autoEquip).toBe(false);
    expect(restored.equipped.weapon?.id).toBe(pilgrim.equipped.weapon?.id);
  });

  it('restores defaults from a sparse legacy save', () => {
    const legacy = {
      version: 0,
      heroId: 'not-a-hero',
      classId: 'not-a-class',
      shrine: { verdant: true },
    } as unknown as SaveData;
    const pilgrim = new Pilgrim(legacy);
    expect(pilgrim.heroId).toBe('seraphine');
    expect(pilgrim.classId).toBe('mage');
    expect(pilgrim.level).toBe(1);
    expect(pilgrim.hp).toBe(pilgrim.stats.maxHp);
    expect(pilgrim.mana).toBe(pilgrim.stats.maxMana);
  });

  it('sandbox grants every skill, level 15 and full focus', () => {
    const pilgrim = new Pilgrim(undefined, 'warrior', 'seraphine', true);
    expect(pilgrim.sandbox).toBe(true);
    expect(pilgrim.level).toBe(15);
    expect(pilgrim.skills.size).toBeGreaterThan(10);
    expect(pilgrim.mana).toBe(pilgrim.stats.maxMana);
    expect(pilgrim.hp).toBe(pilgrim.stats.maxHp);
  });

  it('unlocks a skill only when points and prerequisites allow', () => {
    const pilgrim = new Pilgrim(undefined, 'warrior', 'seraphine', false);
    const first = pilgrim.unlockSkill('ember');
    expect(first.ok).toBe(true);
    expect(pilgrim.skillPoints).toBe(0);
    const second = pilgrim.unlockSkill('crit');
    expect(second.ok).toBe(false);
  });
});
