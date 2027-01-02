import { describe, expect, it } from 'vitest';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';
import { seatBetween, type Seat } from '../src/visuals/hero/RestPose';
import { advisorVoice, kingPlace, kingSays, kingVoice, kingWish, mayMove, UNSEEN } from '../src/world/kingdom/king';
import { newMemory } from '../src/world/kingdom/kingMemory';
import { IN_CITY, LOUNGE, UPRIGHT } from '../src/world/kingdom/KingBody';
import { kingdomPlan, onAxis } from '../src/world/kingdom/plan';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const HOURS = Array.from({ length: 48 }, (_, i) => i / 2);

describe('where Darius is (#276)', () => {
  it('sits on his throne at the first meeting, whatever the hour', () => {
    for (const hour of HOURS) for (const home of [true, false]) expect(kingPlace(0, hour, home)).toBe('throne');
  });
  it('is found in all three places by day, and never abroad at night', () => {
    expect(new Set([1, 2, 3].map((n) => kingPlace(n, 12, true)))).toEqual(new Set(['throne', 'dragon', 'city']));
    for (let n = 0; n < 9; n++) expect(kingPlace(n, 23, true)).toBe('throne');
  });
  it('does not wait beside an empty bed, but the dragon hears that he wants to come', () => {
    expect([kingWish(1, 12), kingPlace(1, 12, false)]).toEqual(['dragon', 'throne']);
  });
  it('goes only while nobody can see him come or go', () => {
    const [a, b] = [[0, 0], [330, 0]] as const;
    expect(mayMove([165, 0], a, b)).toBe(true);
    expect(mayMove([UNSEEN - 5, 0], a, b)).toBe(false);
    expect(mayMove([330 - UNSEEN + 5, 0], a, b)).toBe(false);
  });
});

describe('in the city he stands in nobody\'s way (#276)', () => {
  const terrain = new Terrain(VALLEY_LAYOUT);
  const { people } = kingdomPlan((x, z) => terrain.baseHeightAt(x, z), 'built');
  const [x, z] = onAxis(IN_CITY.f, IN_CITY.s);
  it('no walk leads through him, and nobody stands where he does', () => {
    let least = Infinity;
    for (const p of people) {
      const pts = p.walk?.pts ?? [[p.x, p.z] as const];
      for (let i = 0; i < pts.length; i++) {
        const [a, b] = [pts[i], pts[Math.min(i + 1, pts.length - 1)]];
        const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
        const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        least = Math.min(least, Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z));
      }
    }
    expect(least).toBeGreaterThan(0.8);
  });
});

describe('what he says', () => {
  const talks = Array.from({ length: 30 }, (_, n) => ({ n, lines: kingSays(kingPlace(n, 12, true), n) }));
  it('has words for the first meeting alone, grave ones among them', () => {
    expect(talks[0].lines.some((l) => l.grave)).toBe(true);
    for (const { lines } of talks.slice(1)) expect(lines).not.toBe(talks[0].lines);
  });
  it('begins every talk lightly and never ends one gravely', () => {
    for (const { lines } of talks) expect([lines[0].grave, lines[lines.length - 1].grave]).toEqual([undefined, undefined]);
  });
  it('says something else at the next visit to a place, and goes by another name in the city', () => {
    for (const place of ['throne', 'dragon', 'city'] as const) expect(new Set([1, 4, 7].map((n) => kingSays(place, n))).size).toBe(3);
    const knows = { name: 'Elian', stones: 0, warden: false, family: 'katana' } as const;
    expect(kingVoice('city', newMemory(2), knows).name).not.toContain('Darius');
    expect(kingVoice('throne', newMemory(), knows).name).toBe('Darius Dragonheart');
  });
});

describe('his seat', () => {
  it('goes from one pose to the other over the same bones', () => {
    expect(Object.keys(LOUNGE.seat.limbs)).toEqual(Object.keys(UPRIGHT.seat.limbs));
    expect(Object.keys(LOUNGE.seat.turns)).toEqual(Object.keys(UPRIGHT.seat.turns));
    const out = JSON.parse(JSON.stringify(LOUNGE.seat)) as Seat;
    for (const [k, seat] of [[1, UPRIGHT.seat], [0, LOUNGE.seat]] as const) {
      seatBetween(LOUNGE.seat, UPRIGHT.seat, k, out);
      for (const name in seat.limbs) for (let i = 1; i < 4; i++) expect(out.limbs[name][i]).toBeCloseTo(seat.limbs[name][i] as number, 9);
      for (const name in seat.turns) seat.turns[name].forEach((v, i) => expect(out.turns[name][i]).toBeCloseTo(v, 9));
    }
  });
});

describe('the save', () => {
  it('keeps what Darius remembers', () => {
    const hero = new Pilgrim();
    hero.king = { talks: 6, bond: 12, step: 1, heard: ['ford1', 'joke1'], told: { nick: 'Sparrow', food: 'soup' } };
    const save = hero.toSave();
    expect(new Pilgrim(save).king).toEqual(hero.king);
    hero.king.heard.push('later');
    expect(save.king!.heard).toHaveLength(2);
  });
  it('v22 only counted the talks: they are friends by now, and he does not say his first words again (#281)', () => {
    const old = { ...new Pilgrim().toSave(), version: 22, kingTalks: 5 } as SaveData;
    delete old.king;
    const save = migrateSave(old) as SaveData;
    expect([save.version, save.kingTalks]).toEqual([SAVE_VERSION, undefined]);
    expect(new Pilgrim(save).king).toMatchObject({ talks: 5, bond: 10, step: 0, heard: ['dragon0', 'city0', 'throne0', 'dragon1'] });
  });
  it('older saves begin at the first talk, and nonsense does no harm', () => {
    const old = { ...new Pilgrim().toSave(), version: 21 } as SaveData;
    delete old.king;
    expect(new Pilgrim(migrateSave(old)!).king).toEqual(newMemory());
    const bad = { ...new Pilgrim().toSave(), king: { talks: -3, bond: 'x', heard: [1, 'a', 'a'], told: { nick: 7 } } } as unknown as SaveData;
    expect(new Pilgrim(bad).king).toEqual({ talks: 0, bond: 0, step: 0, heard: ['a'], told: {} });
  });
});

describe('Sebastian, his advisor (#276)', () => {
  it('has something to say wherever the king is, short enough for the box, and not the same twice in a row', () => {
    for (const place of ['throne', 'dragon', 'city'] as const) {
      const said = [0, 1, 2, 3].map((n) => advisorVoice(place, n, 11));
      for (const { name, lines } of said) {
        expect(name).toBe('Sebastian');
        for (const line of lines) expect(line.length).toBeLessThan(150);
      }
      for (let n = 1; n < said.length; n++) expect(said[n].lines).not.toEqual(said[n - 1].lines);
    }
  });
  it('introduces himself and the king at the first meeting', () => {
    expect(advisorVoice('throne', 0, 11).lines.join(' ')).toMatch(/Sebastian.*His Majesty/);
  });
});
