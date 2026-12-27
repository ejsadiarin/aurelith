import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { BLADE_SWINGS } from '../src/combat/bladeSwings';
import { BLADES, HeldGuard, REED_CUTS, ReedFlurry, fromFront, oathDamage, petalLanding, reedRoll, stillwaterDamage } from '../src/combat/blades';
import { attackOf } from '../src/combat/elements/table';
import { AIM_SHAPES, createAimResult, resolveAim, type AimSpell } from '../src/game/aimShapes';
import { WEAPON_FAMILIES, canUse, requirementLabel, weaponAllows, type WeaponFamily } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { BUFF_ARTS, SKILL_ARTS, SLOT_CATEGORY, defaultLoadout, loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import { Pilgrim } from '../src/game/Pilgrim';
import type { SpellId } from '../src/game/types';

const KATANA = ['flashcut', 'stillwater', 'petal', 'reed'] as const;
const LONGSWORD = ['oath', 'sunder', 'rally'] as const;
const ALL = [...KATANA, ...LONGSWORD];
const families = (art: SpellId): WeaponFamily[] => WEAPON_FAMILIES.filter((f) => weaponAllows(art, f));

describe('blade skills (#83): who may use them', () => {
  it('each belongs to one weapon and says so in plain words', () => {
    for (const art of KATANA) expect(families(art), art).toEqual(['katana']);
    for (const art of LONGSWORD) expect(families(art), art).toEqual(['longsword']);
    expect(canUse('flashcut', { family: 'longsword', attunement: [] })).toEqual({ ok: false, need: 'Needs a katana' });
    expect(canUse('rally', { family: 'staff', attunement: [] })).toEqual({ ok: false, need: 'Needs a longsword' });
    expect(requirementLabel('flashcut')).toBe('Katana');
    expect(requirementLabel('hundredfold')).toBe('Katana or twin longswords');
  });

  it('the shared blade arts follow the design table', () => {
    expect(families('breath')).toEqual(['katana', 'spear']);
    // #107: the water path is the katana's; the spear has the thrust and the whirlpool.
    for (let i = 1; i <= 11; i++) expect(families(`tide${i}` as SpellId), `tide${i}`).toEqual(i === 6 || i === 7 ? ['katana', 'spear'] : ['katana']);
    expect(families('hundredfold')).toEqual(['katana', 'twinblades']);
    for (const art of ['cleave', 'moonfang', 'corona', 'requiem'] as const) expect(families(art), art).toEqual(['katana', 'longsword', 'twinblades', 'greataxe', 'spear']);
    expect(canUse('breath', { family: 'greataxe', attunement: [] })).toEqual({ ok: false, need: 'Needs a katana or spear' });
  });

  it('hold in the sandbox too, and are known from the start of a journey', () => {
    for (const sandbox of [true, false]) {
      const p = new Pilgrim(null, 'katana', 'seraphine', sandbox);
      for (const art of KATANA) expect(p.abilityUnlocked(art), art).toBe(true);
      for (const art of LONGSWORD) {
        expect(p.abilityUnlocked(art), art).toBe(false);
        expect(p.setLoadoutSlot(SLOT_CATEGORY[art] === 'buff' ? 7 : 0, art)).toBe(false);
      }
    }
  });

  it('open the bars, are appended to the pools and have everything a skill needs', () => {
    expect(defaultLoadout('katana').slice(0, 4)).toEqual(['flashcut', 'thunderstep', 'galedraw', 'skyclap']);
    expect(defaultLoadout('longsword').slice(0, 3)).toEqual(['sunder', 'hallow', 'verdict']);
    expect(defaultLoadout('longsword', 'shield').slice(0, 3)).toEqual(['shieldrush', 'toll', 'sunder']);
    expect(defaultLoadout('longsword')[7]).toBe('rally');
    expect(SKILL_ARTS.slice(SKILL_ARTS.indexOf('bastion'), SKILL_ARTS.indexOf('stonebreaker') + 1)).toEqual(['bastion', ...KATANA, 'shieldrush', 'oath', 'sunder', 'parry', 'mirror', 'tower', 'upheaval', 'boulder', 'faultline', 'stonebreaker']);
    expect(BUFF_ARTS).toContain('rally');
    for (const art of ALL) {
      expect(CUES[art], art).toBeTruthy();
      if (art !== 'reed') expect(AIM_SHAPES[art as AimSpell], art).toBeTruthy();
      expect(SPELLS[art].requiresSkill).toBeUndefined();
      expect(SPELLS[art].cooldown).toBeGreaterThanOrEqual(4);
      expect(SPELLS[art].cooldown).toBeLessThanOrEqual(14);
      if (art !== 'rally') expect(attackOf(art, 'warrior'), art).not.toBeNull();
    }
  });
});

describe('older bars (#83)', () => {
  const formerKatana: (SpellId | null)[] = ['hundredfold', 'moonfang', 'cleave', null, null, null, null, 'breath', 'corona', null];
  it('an untouched one takes the new default', () => {
    expect(loadoutFor('katana', formerKatana)).toEqual(defaultLoadout('katana'));
    expect(loadoutFor('longsword', ['cleave', 'moonfang', 'hundredfold', null, null, null, null, 'breath', 'corona', null])).toEqual(defaultLoadout('longsword'));
  });
  it('a chosen one keeps every art its blade still knows, key by key', () => {
    const mine: LoadoutSlot[] = ['moonfang', 'hundredfold', null, 'reed', null, null, null, 'corona', 'breath', null];
    expect(loadoutFor('katana', mine)).toEqual(mine);
    expect(loadoutFor('longsword', mine)).toEqual(['moonfang', null, null, null, null, null, null, 'corona', null, null]);
    expect(loadoutFor('greataxe', mine)).toEqual(['moonfang', null, null, null, null, null, null, 'corona', null, null]);
  });
  it('the key of an art that became an Ultimate takes the next skill of the weapon’s own bar (#107)', () => {
    const mine = ['moonfang', 'cleave', 'flashcut', null, null, null, null, 'corona', null, null];
    expect(loadoutFor('katana', mine)).toEqual(['moonfang', 'thunderstep', 'flashcut', null, null, null, null, 'corona', null, null]);
    expect(loadoutFor('staff', ['purple', 'starfall', 'dawnbringer', null, null, null, null, 'ward', null, null])).toEqual(['zoltraak', 'starfall', 'cannon', null, null, null, null, null, null, null]);
  });
  it('a save goes through it for the weapon in hand and every remembered one', () => {
    const p = new Pilgrim(null, 'spear', 'seraphine', true);
    const save = p.toSave();
    save.loadout = ['moonfang', 'hundredfold', 'heron', null, null, null, null, 'breath', 'corona', null];
    save.familyLoadouts = { katana: formerKatana as LoadoutSlot[] };
    const again = new Pilgrim(save);
    expect(again.loadout).toEqual(['moonfang', null, 'heron', null, null, null, null, 'breath', 'corona', null]);
    again.wield('katana');
    expect(again.loadout).toEqual(defaultLoadout('katana'));
  });
});

describe('a held guard', () => {
  it('takes blows only inside its window, and remembers them', () => {
    const g = new HeldGuard(0.6);
    expect(g.take(10, 1)).toBe(false);
    g.raise(1);
    expect(g.take(10, 1.3)).toBe(true);
    expect(g.take(5, 1.6)).toBe(true);
    expect([g.held, g.blows, g.perfect]).toEqual([15, 2, false]);
    expect(g.take(10, 1.61)).toBe(false);
    g.raise(3);
    expect([g.held, g.blows]).toEqual([0, 0]);
    g.lower();
    expect(g.take(10, 3.1)).toBe(false);
  });

  it('raised at the last moment it answers harder', () => {
    const g = new HeldGuard(0.6);
    g.raise(2);
    g.take(1, 2.1);
    expect(g.perfect).toBe(true);
    expect(stillwaterDamage(true)).toBeGreaterThan(stillwaterDamage(false));
  });

  it("Oath's Answer grows with what was held, up to its cap", () => {
    const { base, most, full } = BLADES.oath;
    expect(oathDamage(0, 200, false)).toBeCloseTo(base);
    expect(oathDamage(200 * full * 0.5, 200, false)).toBeCloseTo((base + most) / 2);
    expect(oathDamage(1e6, 200, false)).toBe(most);
    expect(oathDamage(1e6, 200, true)).toBe(most);
  });
});

describe('Reed Storm', () => {
  const run = (heldFor: number): { cuts: number; t: number } => {
    const f = new ReedFlurry();
    f.start();
    let cuts = 0;
    let t = 0;
    while (!f.ended && t < 5) {
      t += 1 / 60;
      cuts += f.step(1 / 60, t <= heldFor);
    }
    return { cuts, t };
  };
  it('a tap gives a few cuts, a hold many, never past its limit', () => {
    expect(run(0).cuts).toBe(BLADES.reed.least);
    expect(run(0.8).cuts).toBeGreaterThan(BLADES.reed.least);
    const full = run(9);
    expect(full.cuts).toBe(REED_CUTS);
    expect(full.t).toBeLessThanOrEqual(BLADES.reed.max + 0.02);
  });
  it('cuts cross each other', () => {
    for (let i = 0; i < 14; i++) expect(Math.sign(reedRoll(i))).toBe(-Math.sign(reedRoll(i + 1)));
  });
});

describe('where they go', () => {
  it('Falling Petal lands behind its target, or on the aimed point', () => {
    const out = { x: 0, z: 0 };
    petalLanding({ x: 0, z: 0 }, { x: 0, z: 5 }, { x: 0, z: 5, radius: 0.6 }, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.z).toBeCloseTo(5.6 + BLADES.petal.past);
    expect(petalLanding({ x: 0, z: 0 }, { x: 3, z: 1 }, null, out)).toEqual({ x: 3, z: 1 });
    // Standing on the target: past it, the way the hero aims.
    petalLanding({ x: 2, z: 2 }, { x: 9, z: 2 }, { x: 2, z: 2, radius: 0.6 }, out);
    expect(out.x).toBeGreaterThan(3.5);
  });

  it('the previews are as long as the dashes', () => {
    const aim = (spell: AimSpell, z: number) => resolveAim(spell, { heroX: 0, heroZ: 0, facing: 0, cursorX: 0, cursorZ: z, ratio: 0, novaScale: 1 }, createAimResult());
    expect(aim('flashcut', 3).length).toBe(12);
    expect(aim('shieldrush', 30).length).toBe(7);
    expect(aim('sunder', 2).length).toBe(BLADES.sunder.length);
    expect(aim('petal', 30).pointZ).toBe(BLADES.petal.range);
  });

  it('a shield covers the front only', () => {
    expect(fromFront(0, 0, 0, 0, 4)).toBe(true);
    expect(fromFront(0, 0, 0, 3, 2)).toBe(true);
    expect(fromFront(0, 0, 0, 0, -4)).toBe(false);
    expect(fromFront(0, 0, 0, 4, 0)).toBe(false);
  });
});

describe('the bodies keep the rules’ time', () => {
  it('windups are the tells, and a missed Flashcut stands open for its 0.4 s', () => {
    expect(ACTION_ANIMS.flashcut.windup).toBe(BLADES.flashcut.tell);
    expect(ACTION_ANIMS.flashcut_miss.cancelableAfter).toBe(BLADES.flashcut.missOpen);
    expect(ACTION_ANIMS.flashcut.cancelableAfter).toBeGreaterThan(BLADES.flashcut.tell + BLADES.flashcut.dash + BLADES.flashcut.opens);
    expect(ACTION_ANIMS.stillwater.windup).toBe(BLADES.stillwater.window);
    expect(ACTION_ANIMS.petal.windup).toBeCloseTo(BLADES.petal.crouch + BLADES.petal.air);
    expect(ACTION_ANIMS.shieldrush.windup).toBe(BLADES.shieldrush.brace);
    expect(ACTION_ANIMS.oath.windup).toBe(BLADES.oath.window);
    expect(ACTION_ANIMS.sunder.windup).toBe(BLADES.sunder.windup);
  });
  it('every path has rising keys and says both hands', () => {
    for (const [id, spec] of Object.entries(BLADE_SWINGS)) {
      const keys = spec.keys as ReadonlyArray<{ t: number }>;
      keys.forEach((k, i) => i > 0 && expect(k.t, id).toBeGreaterThan(keys[i - 1].t));
      expect(keys[0].t).toBe(0);
    }
  });
});
