import { describe, expect, it } from 'vitest';
import { GUARDS, heldBlow, heldDone, isGuardSkill, parryRefund, towerBlow, towerDone, towerThrow } from '../src/combat/guards';
import { canUse, requirementLabel, weaponAllows, WEAPON_FAMILIES } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { BUFF_SLOTS, LOADOUT_ARTS, SKILL_ROLE, SKILL_SLOTS, defaultLoadout, loadoutFor, roleMix, type LoadoutSlot, GUARD_SLOT, isGuard, leftBehind } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';

describe('guard rules (#97)', () => {
  it('a timed parry gives back half the Focus and most of the cooldown', () => {
    expect(parryRefund(8, 1.5)).toEqual({ focus: 4, cooldown: 0.375 });
    expect(GUARDS.parry.cooldown).toBe(1.5);
  });

  it('mirror and parry answer as they go up, then hold the front for Focus (#221)', () => {
    for (const id of ['mirror', 'parry'] as const) {
      const g = GUARDS[id];
      expect(heldBlow(id, g.window, false, true, 0)).toBe('timed');
      expect(heldBlow(id, g.window + 0.05, true, false, 50)).toEqual({ cost: g.blow });
      expect(heldBlow(id, g.window + 0.05, true, true, 50)).toEqual({ cost: g.heavy });
      expect(heldBlow(id, g.window + 0.05, true, true, 5)).toBe('break');
      expect(heldBlow(id, g.window + 0.05, false, false, 50)).toBe('through');
      expect([heldDone(id, 0.1, false), heldDone(id, 0.4, false), heldDone(id, g.max - 0.1, true), heldDone(id, g.max, true)]).toEqual([false, true, false, true]);
    }
  });

  it('tower throws them off as it comes down, farther for each blow held, up to a limit', () => {
    expect(towerThrow(1)).toBeGreaterThan(towerThrow(0));
    expect(towerThrow(50)).toBe(GUARDS.tower.throws.most);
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
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('mirror', f))).toEqual(['staff', 'wand', 'runehands']);
    for (const art of ['parry', 'tower', 'shieldrush', 'sunwheel', 'toll'] as const) {
      expect(WEAPON_FAMILIES.filter((f) => weaponAllows(art, f)), art).toEqual([]);
      expect(canUse(art, { family: 'wand', attunement: [], shieldWorn: true }).ok, art).toBe(true);
      expect(canUse(art, { family: 'longsword', attunement: [] })).toEqual({ ok: false, need: 'Needs a shield' });
    }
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
  it('every weapon has a guard of its own on C, the shield brings Parry (#221)', () => {
    const own: Record<string, string> = { katana: 'ebb', twinblades: 'ebb', longsword: 'oath', greataxe: 'unbowed', spear: 'breakwater', bow: 'featherstep' };
    for (const family of WEAPON_FAMILIES) {
      const bar = defaultLoadout(family);
      expect(bar).toHaveLength(SKILL_SLOTS + BUFF_SLOTS);
      expect(bar[GUARD_SLOT], family).toBe(own[family] ?? 'mirror');
      expect(bar.filter(isGuard), family).toHaveLength(1);
      for (const art of bar) if (art) expect(weaponAllows(art, family), `${family} ${art}`).toBe(true);
      expect(defaultLoadout(family, 'shield')[GUARD_SLOT]).toBe('parry');
    }
  });

  it('keeps the signature skills', () => {
    expect(defaultLoadout('katana').slice(0, 4)).toEqual(['flashcut', 'thunderstep', 'galedraw', 'skyclap']);
    expect(defaultLoadout('longsword', 'shield').slice(0, 3)).toEqual(['shieldrush', 'toll', 'sunder']);
    expect(defaultLoadout('longsword')).toContain('rally');
  });

  it('an untouched old default takes the new one; a changed bar stays', () => {
    const old: (string | null)[] = ['starfall', 'zoltraak', 'purple', 'rasengan', 'beam', 'thunder', 'nova', 'ward', 'mend', null];
    expect(loadoutFor('staff', old)).toEqual(defaultLoadout('staff'));
    const katana: (string | null)[] = ['flashcut', 'stillwater', 'petal', 'reed', 'moonfang', 'cleave', 'hundredfold', 'breath', 'corona', null];
    expect(loadoutFor('katana', katana)).toEqual(defaultLoadout('katana'));
    const changed: LoadoutSlot[] = ['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', 'parry', 'hundredfold', 'breath', 'corona', null];
    // #215: the five on Q to Z stay, what stood on C finds no key; #221: the parry became the katana's own guard.
    const now = loadoutFor('katana', changed);
    expect(now).toEqual(['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', null, 'ebb', 'breath', 'corona', null]);
    expect(leftBehind(changed, now)).toEqual(['parry', 'hundredfold']);
    expect(loadoutFor('katana', now)).toEqual(now);
  });
});
