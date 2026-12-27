import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ACTION_ANIMS, type ActionId } from '../src/combat/abilityAnims';
import { FAMILIES, Noon, Tempo, crescendoCuts, crescendoLast, eclipseDamage, meteorShare, pullShare, spearSeconds, tipShare, unbowedDamage } from '../src/combat/families';
import { attackOf } from '../src/combat/elements/table';
import { AIM_SHAPES, type AimSpell } from '../src/game/aimShapes';
import { ART_REQUIREMENT, WEAPON_FAMILIES, canUse, weaponAllows, type WeaponFamily } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { SLOT_CATEGORY, defaultLoadout, loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';

const SETS: Partial<Record<WeaponFamily, readonly SpellId[]>> = {
  spear: ['undertow', 'icicle', 'skybolt', 'heron'],
  twinblades: ['windshear', 'emberbrand', 'thunderstep', 'crescendo'],
  longsword: ['emberbrand'],
  greataxe: ['sunfall', 'noon'],
  katana: ['thunderstep', 'eclipsecut', 'winteredge'],
};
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
    expect(defaultLoadout('spear').slice(0, 7)).toEqual(['undertow', 'icicle', 'skybolt', 'stormlance', 'stormpoints', null, 'breakwater']);
    const old: (SpellId | null)[] = ['moonfang', 'cleave', 'parry', null, null, null, null, 'breath', 'corona', null];
    expect(loadoutFor('spear', old)).toEqual(defaultLoadout('spear'));
    const mine: LoadoutSlot[] = ['heron', 'moonfang', null, null, null, null, 'parry', 'breath', 'corona', null];
    // #221: the parry went with the shield.
    expect(loadoutFor('spear', mine)).toEqual(mine.map((art) => (art === 'parry' ? 'breakwater' : art)));
  });

  it('so do the twin longswords’; the longsword and the katana find the shared ones in the pool', () => {
    expect(defaultLoadout('twinblades')).toEqual(['swallow', 'windshear', 'wake', 'thunderstep', 'crescendo', null, 'ebb', 'corona', 'emberbrand', null]);
    const old: (SpellId | null)[] = ['hundredfold', 'cleave', 'moonfang', 'parry', null, null, null, 'corona', null, null];
    expect(loadoutFor('twinblades', old)).toEqual(defaultLoadout('twinblades'));
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('emberbrand', f))).toEqual(['longsword', 'twinblades']);
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('thunderstep', f))).toEqual(['katana', 'twinblades']);
  });

  it('the greataxe’s bar is all fire (#110); the dark is the katana’s alone', () => {
    expect(defaultLoadout('greataxe')).toEqual(['sunrend', 'faultline', 'cinderquake', 'sunfall', 'dayarc', null, 'unbowed', 'noon', 'corona', null]);
    const old: (SpellId | null)[] = ['faultline', 'cleave', 'moonfang', 'parry', null, null, null, 'corona', null, null];
    expect(loadoutFor('greataxe', old)).toEqual(defaultLoadout('greataxe'));
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('eclipsecut', f))).toEqual(['katana']);
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('winteredge', f))).toEqual(['katana']);
    for (const id of ['eclipsecut', 'winteredge'] as const) expect(defaultLoadout('katana')).not.toContain(id);
  });

  it('the blow comes when the pose says so', () => {
    expect(ACTION_ANIMS.sunfall.windup).toBeCloseTo(FAMILIES.sunfall.crouch + FAMILIES.sunfall.air, 5);
    expect(ACTION_ANIMS.eclipsecut.windup).toBe(FAMILIES.eclipsecut.tell);
    expect(ACTION_ANIMS.eclipsecut_k.windup).toBe(FAMILIES.eclipsecut.quick);
    expect(ACTION_ANIMS.noon.windup).toBe(FAMILIES.noon.raise);
    expect(ACTION_ANIMS.winteredge.windup).toBe(FAMILIES.winteredge.tell);
    expect(ACTION_ANIMS.windshear.windup).toBe(FAMILIES.windshear.tell);
    expect(ACTION_ANIMS.emberbrand.windup).toBe(FAMILIES.emberbrand.light);
    expect(ACTION_ANIMS.thunderstep.windup).toBe(FAMILIES.thunderstep.tell);
    expect(ACTION_ANIMS.crescendo.windup).toBe(FAMILIES.crescendo.first);
    expect(ACTION_ANIMS.crescendo_last.windup).toBe(FAMILIES.crescendo.gather);
    expect(ACTION_ANIMS.overbalanced.cancelableAfter).toBe(FAMILIES.crescendo.open);
    expect(ACTION_ANIMS.undertow.windup).toBe(FAMILIES.undertow.tell);
    expect(ACTION_ANIMS.undertow_haul.windup).toBe(FAMILIES.undertow.pull);
    expect(ACTION_ANIMS.icicle.windup).toBe(FAMILIES.icicle.tell);
    expect(ACTION_ANIMS.skybolt.windup).toBe(FAMILIES.skybolt.throw);
    expect(ACTION_ANIMS.heron.windup).toBeCloseTo(FAMILIES.heron.plant + FAMILIES.heron.air, 5);
  });
});

describe('fire for the axe, storm for the katana and the spear (#110, #111)', () => {
  const NEW = ['sunrend', 'cinderquake', 'dayarc', 'unbowed', 'galedraw', 'skyclap', 'stormlance'] as const;

  it('the blow comes when the pose says so', () => {
    for (const id of ['sunrend', 'cinderquake', 'dayarc', 'galedraw', 'stormlance'] as const) expect(ACTION_ANIMS[id].windup, id).toBeCloseTo(FAMILIES[id].tell, 5);
    expect(ACTION_ANIMS.skyclap.windup).toBeCloseTo(FAMILIES.skyclap.tell + FAMILIES.skyclap.air, 5);
    expect(ACTION_ANIMS.unbowed.windup).toBe(FAMILIES.unbowed.hold);
    expect(ACTION_ANIMS.risingsun.windup).toBe(FAMILIES.risingsun.gather);
    for (const id of NEW) expect(ACTION_ANIMS[id].cancelableAfter, id).toBeGreaterThan(ACTION_ANIMS[id].windup);
  });

  it('the axe is fire, the katana wind and storm, the lance storm', () => {
    for (const id of ['sunrend', 'cinderquake', 'dayarc', 'unbowed', 'sunfall', 'faultline', 'risingsun']) expect(attackOf(id)?.element, id).toBe('solar');
    for (const id of ['flashcut', 'galedraw']) expect(attackOf(id)?.element, id).toBe('gale');
    for (const id of ['thunderstep', 'skyclap', 'stormlance', 'skybolt']) expect(attackOf(id)?.element, id).toBe('storm');
  });

  it('a meteor goes up fast, waits, and falls faster and faster', () => {
    const { top, fall } = FAMILIES.sunfall;
    expect(meteorShare(0, top, fall)).toBe(0);
    expect(meteorShare(1, top, fall)).toBe(0);
    expect(meteorShare(top / 2, top, fall)).toBeGreaterThan(0.75);
    expect(meteorShare((top + fall) / 2, top, fall)).toBe(1);
    const at = (u: number): number => meteorShare(fall + (1 - fall) * u, top, fall);
    expect(at(0.25) - at(0.5)).toBeLessThan(at(0.75) - at(0.999));
  });

  it('Unbowed gives back more for more, up to a point', () => {
    expect(unbowedDamage(0, 100)).toBe(FAMILIES.unbowed.damage);
    expect(unbowedDamage(15, 100)).toBeGreaterThan(unbowedDamage(5, 100));
    expect(unbowedDamage(500, 100)).toBe(FAMILIES.unbowed.damage + FAMILIES.unbowed.most);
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

describe('the twin longswords', () => {
  it('tempo counts a swing once, stops at its most, and goes with a miss or a rest', () => {
    const t = new Tempo();
    expect(t.hit(0)).toBe(true);
    expect(t.hit(0.02)).toBe(false); // the same swing through a second target
    for (let i = 1; i < 20; i++) t.hit(i * 0.3);
    expect(t.count).toBe(FAMILIES.tempo.most);
    expect(t.pace).toBeCloseTo(0.85, 5);
    t.settle(19 * 0.3 + 3.9);
    expect(t.count).toBe(FAMILIES.tempo.most);
    t.settle(19 * 0.3 + 4.1);
    expect(t.count).toBe(0);
    t.hit(20);
    expect(t.drop()).toBe(1);
    expect(t.count).toBe(0);
  });

  it('Crescendo grows with it, and never past a full one', () => {
    expect(crescendoCuts(0)).toBe(3);
    expect(crescendoCuts(5)).toBe(5);
    expect(crescendoCuts(10)).toBe(8);
    expect(crescendoCuts(99)).toBe(8);
    expect(crescendoLast(10)).toBeGreaterThan(crescendoLast(0) * 1.7);
    // At no tempo it is weaker than any other skill of the weapon; full, it is the strongest.
    const total = (n: number): number => crescendoCuts(n) * FAMILIES.crescendo.damage + crescendoLast(n);
    expect(total(0)).toBeLessThan(FAMILIES.windshear.damage * 2);
    expect(total(10)).toBeGreaterThan(4);
    expect(total(10)).toBeLessThan(5.5);
  });
});

describe('the greataxe', () => {
  const run = (n: Noon, seconds: number, ground: 'fire' | 'water' | null = null): boolean => {
    let burnt = false;
    for (let i = 0; i < Math.round(seconds * 60); i++) burnt = n.step(1 / 60, ground) || burnt;
    return burnt;
  };

  it('High Noon climbs with time and blows, then burns out, once, and passes', () => {
    const n = new Noon();
    expect(n.damage).toBe(1);
    n.begin();
    const start = n.damage;
    run(n, 3);
    const alone = n.damage;
    expect(alone).toBeGreaterThan(start);
    for (let i = 0; i < 6; i++) n.landed();
    n.struck();
    expect(n.damage).toBeGreaterThan(alone + 0.15);
    expect(n.damage).toBeLessThanOrEqual(1 + FAMILIES.noon.damage);
    expect(n.burning).toBe(true);
    expect(run(n, 7.1)).toBe(true);
    expect(n.high).toBe(false);
    expect(n.damage).toBe(FAMILIES.noon.weak);
    n.landed(); // nothing to climb now
    expect(n.power).toBe(0);
    expect(run(n, FAMILIES.noon.out + 0.1)).toBe(false);
    expect(n.damage).toBe(1);
  });

  it('fire feeds it, water holds it down; time alone never brings it to its height', () => {
    const at = (ground: 'fire' | 'water' | null): number => {
      const n = new Noon();
      n.begin();
      run(n, 6, ground);
      return n.power;
    };
    expect(at('fire')).toBeGreaterThan(at(null));
    expect(at('water')).toBeLessThan(at(null));
    const n = new Noon();
    n.begin();
    run(n, 9.9);
    expect(n.power).toBeLessThan(0.8);
  });

  it('Eclipse Edge grows with what it swallowed, to a limit; the katana’s is lighter', () => {
    expect(eclipseDamage(2, false)).toBeGreaterThan(eclipseDamage(0, false));
    expect(eclipseDamage(9, false)).toBe(eclipseDamage(FAMILIES.eclipsecut.most, false));
    expect(eclipseDamage(0, true)).toBeLessThan(eclipseDamage(0, false));
  });
});
