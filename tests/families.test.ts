import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ACTION_ANIMS, type ActionId } from '../src/combat/abilityAnims';
import { FAMILIES, pullShare, spearSeconds, tipShare } from '../src/combat/families';
import { attackOf } from '../src/combat/elements/table';
import { AIM_SHAPES, type AimSpell } from '../src/game/aimShapes';
import { ART_REQUIREMENT, WEAPON_FAMILIES, canUse, weaponAllows, type WeaponFamily } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { SLOT_CATEGORY, defaultLoadout, loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';

const SETS: Partial<Record<WeaponFamily, readonly SpellId[]>> = { spear: ['undertow', 'icicle', 'skybolt', 'heron'] };
const ALL = [...new Set(Object.values(SETS).flat())];

describe('the other blades and the elemental blade skills (#83, #101)', () => {
  it('each has a slot, an aim, a sound, an element and a place in the table', () => {
    for (const id of ALL) {
      expect(SLOT_CATEGORY[id], id).toBeTruthy();
      expect(AIM_SHAPES[id as AimSpell], id).toBeTruthy();
      expect(CUES[id], id).toBeTruthy();
      expect(ACTION_ANIMS[id as Exclude<ActionId, 'basic'>], id).toBeTruthy();
      expect(SPELLS[id].cooldown, id).toBeGreaterThanOrEqual(6);
      if (SLOT_CATEGORY[id] === 'skill') expect(attackOf(id), id).not.toBeNull();
    }
  });

  it('they ask for the weapon, never for an attunement', () => {
    for (const [family, ids] of Object.entries(SETS) as Array<[WeaponFamily, readonly SpellId[]]>) {
      for (const id of ids) {
        expect(ART_REQUIREMENT[id].kind, id).toBe('blade');
        expect(canUse(id, { family, attunement: [] }).ok, `${family} ${id}`).toBe(true);
        expect(canUse(id, { family: 'staff', attunement: ['solar', 'tide', 'frost', 'storm', 'gale', 'void'] }).ok, id).toBe(false);
      }
    }
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('undertow', f))).toEqual(['spear']);
  });

  it('the spear’s bar is full; an untouched older one takes it, a changed one stays', () => {
    expect(defaultLoadout('spear').slice(0, 7)).toEqual(['moonfang', 'cleave', 'parry', 'undertow', 'icicle', 'skybolt', 'heron']);
    const old: LoadoutSlot[] = ['moonfang', 'cleave', 'parry', null, null, null, null, 'breath', 'corona', null];
    expect(loadoutFor('spear', old)).toEqual(defaultLoadout('spear'));
    const mine: LoadoutSlot[] = ['cleave', 'moonfang', 'parry', null, null, null, null, 'breath', 'corona', null];
    expect(loadoutFor('spear', mine)).toEqual(mine);
  });

  it('the blow comes when the pose says so', () => {
    expect(ACTION_ANIMS.undertow.windup).toBe(FAMILIES.undertow.tell);
    expect(ACTION_ANIMS.undertow_haul.windup).toBe(FAMILIES.undertow.pull);
    expect(ACTION_ANIMS.icicle.windup).toBe(FAMILIES.icicle.tell);
    expect(ACTION_ANIMS.skybolt.windup).toBe(FAMILIES.skybolt.throw);
    expect(ACTION_ANIMS.heron.windup).toBeCloseTo(FAMILIES.heron.plant + FAMILIES.heron.air, 5);
  });
});

describe('the spear', () => {
  it('only the last part of the reach is the point', () => {
    expect(tipShare(1, 5)).toBe(1);
    expect(tipShare(4.9, 5)).toBe(FAMILIES.tip.damage);
    // Undertow stops them there, and the vault lands that far away.
    expect(tipShare(FAMILIES.heron.past + 0.6, FAMILIES.heron.reach)).toBe(FAMILIES.tip.damage);
  });

  it('the pull starts with a jerk, never goes back, and ends', () => {
    let last = -1;
    for (let t = 0; t <= FAMILIES.undertow.pull + 0.05; t += 1 / 60) {
      const s = pullShare(t);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(last).toBe(1);
    expect(pullShare(FAMILIES.undertow.pull / 2)).toBeGreaterThan(0.6);
  });

  it('the spear is never away for long', () => {
    const s = FAMILIES.skybolt;
    expect(spearSeconds(s.range) + s.wait + s.back).toBeLessThan(1.6);
    expect(spearSeconds(0)).toBeGreaterThan(0);
  });
});
