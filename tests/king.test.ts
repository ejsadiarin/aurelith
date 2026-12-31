import { describe, expect, it } from 'vitest';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import type { SaveData } from '../src/game/types';
import { seatBetween, type Seat } from '../src/visuals/hero/RestPose';
import { advisorVoice, kingPlace, kingSays, kingVoice, kingWish, mayMove, UNSEEN } from '../src/world/kingdom/king';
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
    expect(kingVoice('city', 2).name).not.toContain('Darius');
    expect(kingVoice('throne', 0).name).toBe('Darius Dragonheart');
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
  it('remembers the talks; older saves begin at the first', () => {
    const hero = new Pilgrim();
    hero.kingTalks = 4;
    expect(new Pilgrim(hero.toSave()).kingTalks).toBe(4);
    const old = { ...hero.toSave(), version: 21 } as SaveData;
    delete old.kingTalks;
    const save = migrateSave(old) as SaveData;
    expect([save.version, new Pilgrim(save).kingTalks]).toEqual([SAVE_VERSION, 0]);
  });
});

describe('Sebastian, his advisor (#276)', () => {
  it('has something to say wherever the king is, short enough for the box, and not the same twice in a row', () => {
    for (const place of ['throne', 'dragon', 'city'] as const) {
      const said = [0, 1, 2, 3].map((n) => advisorVoice(place, n));
      for (const { name, lines } of said) {
        expect(name).toBe('Sebastian');
        for (const line of lines) expect(line.length).toBeLessThan(150);
      }
      for (let n = 1; n < said.length; n++) expect(said[n].lines).not.toEqual(said[n - 1].lines);
    }
  });
  it('introduces himself and the king at the first meeting', () => {
    expect(advisorVoice('throne', 0).lines.join(' ')).toMatch(/Sebastian.*His Majesty/);
  });
});
