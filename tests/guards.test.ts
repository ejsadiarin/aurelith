import { describe, expect, it } from 'vitest';
import { GUARDS, isGuardSkill, mirrorBlow, mirrorDone, parryPhase, parryRefund, towerBlow, towerDone } from '../src/combat/guards';
import { canUse, requirementLabel, weaponAllows, WEAPON_FAMILIES, FAMILY } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { BUFF_SLOTS, LOADOUT_ARTS, SKILL_ROLE, SKILL_SLOTS, defaultLoadout, loadoutFor, roleMix, type LoadoutSlot, GUARD_SLOT, leftBehind } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';

describe('guard rules (#97)', () => {
  it('parry: 0.3 s window, then hardly open (#221)', () => {
    expect([0, 0.3, 0.31, 0.42, 0.43].map(parryPhase)).toEqual(['window', 'window', 'open', 'open', 'done']);
  });

  it('a timed parry gives back half the Focus and most of the cooldown', () => {
    expect(parryRefund(8, 1.5)).toEqual({ focus: 4, cooldown: 0.375 });
    expect(GUARDS.parry.cooldown).toBe(1.5);
  });

  it('the mirror answers as it goes up, then holds the front for Focus (#221)', () => {
    expect(mirrorBlow(0.35, false, true, 0)).toBe('return');
    expect(mirrorBlow(0.4, true, false, 50)).toEqual({ cost: GUARDS.mirror.blow });
    expect(mirrorBlow(0.4, true, true, 50)).toEqual({ cost: GUARDS.mirror.heavy });
    expect(mirrorBlow(0.4, true, true, 5)).toBe('break');
    expect(mirrorBlow(0.4, false, false, 50)).toBe('through');
    expect([mirrorDone(0.1, false), mirrorDone(0.4, false), mirrorDone(2.9, true), mirrorDone(3, true)]).toEqual([false, true, false, true]);
  });

  it('tower: perfect as it goes up, then Focus per blow; the back is open', () => {
    expect(towerBlow(0.1, true, false, 0)).toEqual({ kind: 'perfect' });
    expect(towerBlow(0.1, false, false, 50)).toEqual({ kind: 'through' });
    expect(towerBlow(1, true, false, 50)).toEqual({ kind: 'block', cost: GUARDS.tower.blow, push: 0 });
    expect(towerBlow(1, true, true, 50)).toEqual({ kind: 'block', cost: GUARDS.tower.heavy, push: GUARDS.tower.push });
    expect(towerBlow(1, true, true, 5)).toEqual({ kind: 'break' });
  });

  it('tower: held up to 2.5 s, down when the key is let go', () => {
    expect(towerDone(0.1, false)).toBe(false);
    expect(towerDone(0.3, false)).toBe(true);
    expect(towerDone(2.4, true)).toBe(false);
    expect(towerDone(2.5, true)).toBe(true);
  });

  it('who may use which', () => {
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('parry', f))).toEqual(['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'bow']);
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('mirror', f))).toEqual(['staff', 'wand', 'runehands']);
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('tower', f))).toEqual(['longsword']);
    // No school needed: a bare raiment still raises a mirror.
    expect(canUse('mirror', { family: 'staff', attunement: [] }).ok).toBe(true);
    expect(requirementLabel('mirror')).toBe('Staff, wand or hands');
    for (const id of ['parry', 'mirror', 'tower'] as const) {
      expect(isGuardSkill(id)).toBe(true);
      expect(SPELLS[id].requiresSkill).toBeUndefined();
      expect(SKILL_ROLE[id]).toBe('defence');
    }
  });
});

describe('roles (#97)', () => {
  it('every ability has one', () => {
    for (const id of Object.keys(SPELLS) as SpellId[]) expect(SKILL_ROLE[id], id).toBeDefined();
    for (const id of LOADOUT_ARTS) expect(['attack', 'defence', 'movement', 'support']).toContain(SKILL_ROLE[id]);
  });

  it('says the mix in one line', () => {
    expect(roleMix(['starfall', 'nova', 'beam', 'purple', 'cleave', null])).toBe('5 attack, 0 defence: glass cannon');
    expect(roleMix(['starfall', 'nova', 'beam', 'purple', 'cleave', 'parry', 'petal'])).toBe('5 attack, 1 defence, 1 movement');
    expect(roleMix([])).toBe('0 attack, 0 defence');
  });
});

describe('default bars (#97)', () => {
  const guardOf = (bar: LoadoutSlot[]): LoadoutSlot[] => bar.filter((a) => a && (isGuardSkill(a) || a === 'ebb'));

  it('katana and twin longswords step back on C, the others parry, casters hold the mirror (#215, #222)', () => {
    for (const family of WEAPON_FAMILIES) {
      const bar = defaultLoadout(family);
      expect(bar).toHaveLength(SKILL_SLOTS + BUFF_SLOTS);
      const guard = FAMILY[family].casting ? 'mirror' : family === 'katana' || family === 'twinblades' ? 'ebb' : 'parry';
      expect(guardOf(bar), family).toEqual([guard]);
      expect(bar[GUARD_SLOT]).toBe(guard);
      for (const art of bar) if (art) expect(weaponAllows(art, family), `${family} ${art}`).toBe(true);
    }
  });

  it('keeps the signature skills', () => {
    expect(defaultLoadout('katana').slice(0, 4)).toEqual(['flashcut', 'thunderstep', 'galedraw', 'skyclap']);
    expect(defaultLoadout('longsword').slice(0, 3)).toEqual(['shieldrush', 'oath', 'sunder']);
    expect(defaultLoadout('longsword')).toContain('rally');
  });

  it('an untouched old default takes the new one; a changed bar stays', () => {
    const old: (string | null)[] = ['starfall', 'zoltraak', 'purple', 'rasengan', 'beam', 'thunder', 'nova', 'ward', 'mend', null];
    expect(loadoutFor('staff', old)).toEqual(defaultLoadout('staff'));
    const katana: (string | null)[] = ['flashcut', 'stillwater', 'petal', 'reed', 'moonfang', 'cleave', 'hundredfold', 'breath', 'corona', null];
    expect(loadoutFor('katana', katana)).toEqual(defaultLoadout('katana'));
    const changed: LoadoutSlot[] = ['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', 'parry', 'hundredfold', 'breath', 'corona', null];
    // #215: the five on Q to Z stay, the parry goes to C, and what stood there finds no key.
    const now = loadoutFor('katana', changed);
    expect(now).toEqual(['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', null, 'parry', 'breath', 'corona', null]);
    expect(leftBehind(changed, now)).toEqual(['hundredfold']);
    expect(loadoutFor('katana', now)).toEqual(now);
  });
});
