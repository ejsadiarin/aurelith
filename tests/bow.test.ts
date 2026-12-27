/** #218: the bow's rules, pure. */
import { describe, expect, it } from 'vitest';
import { BOW, BOW_SKILLS, besideWay, fallPlace, fanTurn, longshotDamage } from '../src/combat/bow';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { CUES } from '../src/audio/cues';
import { SPELLS } from '../src/game/content';
import { ART_ICONS } from '../src/ui/artIcons';
import { Pilgrim, type SaveData } from '../src/game/Pilgrim';
import { GUARD_SLOT, assignFor, defaultLoadout, onFiveKeys } from '../src/game/loadout';

describe('the bow (#218)', () => {
  it('a Longshot is worth more the farther it flew, up to a point', () => {
    const s = BOW.longshot;
    expect(longshotDamage(0)).toBeCloseTo(s.near);
    expect(longshotDamage(s.from)).toBeCloseTo(s.far);
    expect(longshotDamage(s.length)).toBeCloseTo(s.far);
    for (let d = 1; d <= s.from; d++) expect(longshotDamage(d)).toBeGreaterThan(longshotDamage(d - 1));
  });

  it('Fivefold is an even fan, the same on both sides', () => {
    const turns = Array.from({ length: BOW.fivefold.arrows }, (_, i) => fanTurn(i));
    expect(turns[2]).toBeCloseTo(0);
    expect(turns[0]).toBeCloseTo(-turns[4]);
    expect(Math.abs(turns[0])).toBeCloseTo(BOW.fivefold.half);
  });

  it('Arrowfall stays in its circle and spreads over it', () => {
    const at = { x: 0, z: 0 };
    const quarters = new Set<string>();
    for (let i = 0; i < BOW.arrowfall.waves * BOW.arrowfall.perWave; i++) {
      fallPlace(i, at);
      expect(Math.hypot(at.x, at.z)).toBeLessThanOrEqual(BOW.arrowfall.radius);
      quarters.add(`${at.x > 0}${at.z > 0}`);
    }
    expect(quarters.size).toBe(4);
  });

  it('knows how far beside its way somebody stands', () => {
    expect(besideWay(1, 5, 0, 0, 0, 10)).toMatchObject({ gap: 1, u: 0.5 });
    expect(besideWay(0, 13, 0, 0, 0, 10).gap).toBeCloseTo(3);
    expect(besideWay(3, 4, 0, 0, 0, 0).gap).toBeCloseTo(5);
  });

  it('every skill lets go when the pose does, and has a sound, a picture and a range that fits', () => {
    for (const id of ['longshot', 'fivefold', 'arrowfall', 'homeward', 'horizon'] as const) expect(ACTION_ANIMS[id].windup, id).toBeCloseTo(BOW[id].tell, 5);
    expect(ACTION_ANIMS.partingshot.windup).toBeCloseTo(BOW.partingshot.looses, 5);
    for (const id of [...BOW_SKILLS, 'horizon'] as const) {
      expect(CUES[id], id).toBeTruthy();
      expect(id in ART_ICONS, id).toBe(true);
      expect(SPELLS[id].requiresSkill, id).toBeUndefined();
    }
  });
});

describe('five skill keys (#215)', () => {
  it('a bar of seven: guard to C, X and C into the gaps, the rest is named', () => {
    const { bar, left } = onFiveKeys(['flashcut', 'parry', 'petal', null, 'reed', 'moonfang', 'silence', 'corona', null, null]);
    expect(bar.slice(0, 7)).toEqual(['flashcut', 'moonfang', 'petal', 'silence', 'reed', null, 'parry']);
    expect(left).toEqual([]);
    // #221: Oath's Answer is a guard now, and Tower Guard a skill: it takes the key that came free.
    expect(onFiveKeys(['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', 'parry', 'tower'])).toEqual({ bar: ['shieldrush', 'tower', 'sunder', 'hallow', 'verdict', null, 'oath'], left: ['parry'] });
    const five = defaultLoadout('bow');
    expect(onFiveKeys(five).bar).toEqual(five);
  });

  it('an old save comes in under the new rule, and the player hears what found no key', () => {
    const p = new Pilgrim(null, 'katana', 'seraphine', true);
    const seven = ['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', 'parry', 'hundredfold', 'breath', 'corona', null] as const;
    const back = new Pilgrim({ ...p.toSave(), loadout: [...seven], second: 'greataxe' } as SaveData);
    expect(back.loadout).toEqual(['moonfang', 'stillwater', 'petal', 'reed', 'flashcut', null, 'ebb', 'breath', 'corona', null]);
    expect([back.leftOut.arts, back.leftOut.second, back.second]).toEqual([['parry', 'hundredfold'], 'greataxe', null]);
    // Once is enough.
    expect(new Pilgrim(back.toSave()).leftOut).toEqual({ arts: [], second: null });
  });

  it('refuses a guard of the other weapon on C', () => {
    const bow = defaultLoadout('bow');
    expect(assignFor(bow, GUARD_SLOT, 'mirror', 'bow')).toEqual(bow);
    expect(assignFor(bow, 4, 'lodestone', 'bow')[4]).toBe('lodestone');
  });
});
