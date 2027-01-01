import { describe, expect, it } from 'vitest';
import { BONDS, dayOf, friendStep, giftCounts, MOST_A_VISIT, newFriend, readFriends, type Friend } from '../src/game/friends';
import type { WeaponFamily } from '../src/game/builds';
import { createItem } from '../src/game/content';
import { CONSUMABLES, gearEntry } from '../src/game/inventory';
import { PRICE } from '../src/game/market';
import { migrateSave, Pilgrim } from '../src/game/Pilgrim';
import { STORES } from '../src/game/stores';
import { TalkRun, type Choice } from '../src/game/talk';
import type { SaveData } from '../src/game/types';
import { letterSize } from '../src/visuals/hero/procedural/NamedBlade';
import { bladeNews, forTheSmith, GIFTS, handover, SMITH_SCENES, smithHears, smithParts, smithTakes, smithTalk, thanksFor, thingOf, type Offered, type SmithGift } from '../src/world/kingdom/smithTalk';
import { SMITH_TOPICS, type SmithKnows } from '../src/world/kingdom/smithTopics';

const knows: SmithKnows = { name: 'Elian', family: 'katana', stones: 1, warden: true, king: 1 };
const KINDS = Object.keys(GIFTS) as SmithGift[];
const some = (kind: SmithGift): Offered => ({ id: kind, kind, name: 'Dawn Ring' });
type Pick = (choices: readonly Choice[], turn: number) => number;

/** One whole talk; what was said and heard in it. */
function visit(friend: Friend, day: number, o: { topics?: number; pick?: Pick; who?: SmithKnows; bag?: Offered[]; hour?: number } = {}): { lines: string[]; ids: string[]; most: number } {
  const { topics = 4, pick = () => 0, who = knows, bag = [], hour = 12 } = o;
  const talk = smithTalk(friend, who, bag, day, hour);
  const before = { bond: friend.bond, step: friend.step, talks: friend.talks };
  const run = new TalkRun(talk.open, talk);
  const [lines, ids] = [[run.line.text], [] as string[]];
  let [said, most] = [0, 0];
  for (let i = 0; i < 300 && !run.over; i++) {
    if (run.choices.length === 0) run.next();
    else {
      most = Math.max(most, run.choices.length);
      const bye = run.choices.findIndex((c) => c.bye);
      const choice = run.choose(ids.length < topics || bye < 0 ? Math.min(pick(run.choices, ids.length), run.choices.length - 1) : bye)!;
      ids.push(choice.id);
      const gift = bag.find((g) => `gift=${g.id}` === choice.id);
      if (gift) smithTakes(friend, gift.kind, day);
      said += smithHears(friend, choice, who, day);
    }
    if (!run.over) lines.push(run.line.text);
  }
  expect(run.over).toBe(true);
  smithParts(friend, before, said, day);
  return { lines, ids, most };
}

describe('what the smith has to say (#285)', () => {
  const answers = [
    ...SMITH_TOPICS.flatMap((t) => [t.answer, ...(t.then ?? []).map((c) => c.answer), ...Object.values(t.vary?.[1] ?? {})]),
    ...Object.values(SMITH_SCENES).flatMap((s) => s.choices.map((c) => c.answer)),
  ].filter((a) => a.length > 0).map((a) => a.map((l) => l.text));
  const thanks = KINDS.flatMap((k) => [0, 1, 2, 3].map((n) => [...thanksFor(k, n)]));
  it('is a great deal, each thing once', () => {
    expect(answers.length).toBeGreaterThan(100);
    expect(new Set(SMITH_TOPICS.map((t) => t.id)).size).toBe(SMITH_TOPICS.length);
    expect(new Set([...answers, ...thanks].map((a) => a[0])).size).toBe(answers.length + thanks.length);
  });
  it('fits the box', () => {
    for (const a of [...answers, ...thanks, ...Object.values(SMITH_SCENES).map((s) => [...s.open])]) for (const l of a) expect(l.length, l).toBeLessThan(195);
    for (const t of SMITH_TOPICS) expect(t.say.length, t.say).toBeLessThan(66);
  });
  it('every tale hangs on a part that comes at or before its friendship, and every question is taken up again', () => {
    for (const t of SMITH_TOPICS) {
      if (t.needs) expect(SMITH_TOPICS.find((o) => o.id === t.needs)?.step ?? 0, t.id).toBeLessThanOrEqual(t.step ?? 0);
      if (t.needs) expect(SMITH_TOPICS.some((o) => o.id === t.needs), t.id).toBe(true);
      if (t.vary && t.vary[0] !== 'family') expect(SMITH_TOPICS.find((o) => o.id === t.needs)!.then!.map((c) => c.id).sort()).toEqual(Object.keys(t.vary[1]).map((v) => `${t.vary![0]}=${v}`).sort());
    }
    const families: WeaponFamily[] = ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow'];
    for (const f of families) {
      expect(SMITH_TOPICS.some((t) => t.id === f), f).toBe(true);
      expect(SMITH_TOPICS.find((t) => t.id === 'mine')!.vary![1][f]?.length, f).toBeGreaterThan(0);
    }
  });
  it('every topic can be reached by somebody who keeps coming', () => {
    const friend = newFriend();
    const seen = new Set<string>();
    for (let day = 0; day < 140; day++) for (const id of visit(friend, day, { topics: 6, bag: [some(KINDS[day % KINDS.length])] }).ids) seen.add(id);
    expect(SMITH_TOPICS.map((t) => t.id).filter((id) => !seen.has(id))).toEqual([]);
  });
  it('never offers more than four things, and leaves no gap in a sentence', () => {
    const friend = newFriend();
    for (let i = 0; i < 80; i++) {
      const { lines, most, ids } = visit(friend, i, { topics: 5, pick: (c, n) => (i + n) % c.length, bag: KINDS.slice(i % 6).map(some), hour: i % 2 ? 21 : 10 });
      expect(most).toBeLessThanOrEqual(4);
      expect(new Set(ids).size).toBe(ids.length);
      for (const l of lines) expect(l).not.toMatch(/[{}]|undefined/);
    }
    expect(friend.step).toBe(4);
  });
});

describe('how one becomes his friend', () => {
  it('stranger, customer, companion, friend, close friend: over days, each step with a scene, nothing skipped', () => {
    const friend = newFriend();
    const steps = Array.from({ length: 30 }, (_, day) => (visit(friend, day), friend.step));
    expect(steps[0]).toBe(0);
    for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeLessThanOrEqual(1);
    expect(steps.indexOf(4)).toBeGreaterThan(9);
    expect(steps.indexOf(4)).toBeLessThan(18);
    expect(friend.told.nick).toBe('Anvil');
    expect(friend.told.cust && friend.told.toast && friend.told.key).toBeTruthy();
  });
  it('gifts shorten the way but do not replace it', () => {
    const friend = newFriend();
    let day = 0;
    for (; friend.step < 4 && day < 40; day++) visit(friend, day, { topics: 6, pick: () => 0, bag: [some(KINDS[day % 6])] });
    expect(day).toBeGreaterThan(5);
    expect(day).toBeLessThan(12);
  });
  it('ten talks in one day are worth one', () => {
    const friend = newFriend();
    for (let i = 0; i < 10; i++) visit(friend, 3);
    expect(friend.bond).toBeLessThanOrEqual(MOST_A_VISIT);
    expect(friend.talks).toBe(10);
  });
  it('a scene somebody walks out of comes again', () => {
    const friend = { ...newFriend(), bond: BONDS[1], talks: 2 };
    smithParts(friend, { bond: friend.bond, step: 0, talks: 2 }, 0, 5);
    expect(friend.step).toBe(0);
    visit(friend, 6);
    expect(friend.step).toBe(1);
  });
});

describe('the sword with their name on it', () => {
  const close = (): Friend => ({ ...newFriend(), step: 4, bond: BONDS[4], talks: 20, told: { nick: 'Anvil', why: 'guard' }, gifts: { ale: 5, ore: 1 } });
  it('is offered to a close friend only, made overnight, handed over once', () => {
    const friend = close();
    expect(bladeNews({ ...friend, step: 3 }, 9)).toBeNull();
    expect(visit(friend, 9, { topics: 1 }).lines.join(' ')).toContain('Come back tomorrow');
    expect(bladeNews(friend, 9)).toBe('busy');
    expect(visit(friend, 9, { topics: 1 }).ids.some((id) => /^(blade|promise)/.test(id))).toBe(false);
    expect(bladeNews(friend, 10)).toBe('ready');
    const day = visit(friend, 10, { topics: 1 });
    expect(day.ids[0]).toMatch(/^blade=/);
    expect(day.lines.join(' ')).toContain('"Elian."');
    for (const d of [10, 11, 40]) expect(bladeNews(friend, d)).toBeNull();
  });
  it('remembers what was brought and what was said', () => {
    expect(handover(close()).join(' ')).toMatch(/star iron.*those who carry none/);
    expect(handover({ ...close(), gifts: { ale: 3, wine: 1 }, told: {} }).join(' ')).toMatch(/Your ale.*never told me/);
    expect(new Set([...KINDS.map((k) => handover({ ...close(), gifts: { [k]: 1 } })[2]), handover({ ...close(), gifts: {} })[2]]).size).toBe(KINDS.length + 1);
    for (const l of handover(close())) expect(l.length).toBeLessThan(195);
  });
  it('waits for whoever leaves before taking it', () => {
    const friend = close();
    visit(friend, 3, { topics: 1 });
    smithParts(friend, { bond: friend.bond, step: 4, talks: friend.talks }, 0, 4);
    expect(bladeNews(friend, 4)).toBe('ready');
  });
  it('changes no number, and the save keeps it, worn or put away', () => {
    const p = new Pilgrim();
    p.recompute(true);
    const before = JSON.stringify([p.stats, p.hp, p.mana, p.equipped]);
    expect('namedBlade' in p.toSave()).toBe(false);
    for (const on of [true, false]) {
      p.namedBlade = on;
      p.recompute(true);
      expect(JSON.stringify([p.stats, p.hp, p.mana, p.equipped])).toBe(before);
      expect(new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData).namedBlade).toBe(on);
    }
    expect(new Pilgrim(new Pilgrim().toSave()).namedBlade).toBeNull();
  });
  it('a long name is set smaller, a short one no larger than the fuller', () => {
    expect(letterSize(1700, 88, 250)).toBeCloseTo(86.24);
    expect(letterSize(1700, 88, 6000)).toBeLessThan(29);
    expect(letterSize(1700, 88, 0)).toBeLessThan(88);
  });
});

describe('gifts', () => {
  it('count once a day, a repeated one less and less', () => {
    const friend = newFriend();
    const got = Array.from({ length: 5 }, (_, day) => smithTakes(friend, 'wine', day));
    expect(got[0]).toBe(GIFTS.wine.worth);
    for (let i = 1; i < got.length; i++) expect(got[i]).toBeLessThan(got[i - 1] + (got[i - 1] <= 1 ? 1 : 0));
    expect(giftCounts(friend, 'ale', GIFTS.ale.worth, 4)).toBe(0);
    expect(giftCounts(friend, 'ale', GIFTS.ale.worth, 5)).toBe(GIFTS.ale.worth);
  });
  it('a second one on the same day is not taken, and says so', () => {
    const friend = newFriend();
    expect(visit(friend, 2, { bag: [some('wine')] }).ids).toContain('gift=wine');
    const again = visit(friend, 2, { bag: [some('ale')], pick: (c) => Math.max(0, c.findIndex((x) => x.id === 'gift')) });
    expect(again.ids).toContain('gift');
    expect(again.ids.some((id) => id.startsWith('gift='))).toBe(false);
    expect(friend.gifts).toEqual({ wine: 1 });
  });
  it('each is answered in its own way, and not the same way twice', () => {
    for (const k of KINDS) expect(new Set([0, 1, 2, 3].map((n) => thanksFor(k, n)[0])).size).toBe(4);
    expect(thanksFor('ale', 4)).toEqual(thanksFor('ale', 2));
  });
  it('are found in the bag, but never what a build counts on, and of gear only the least of the good pieces', () => {
    const p = new Pilgrim();
    p.bag.length = 0;
    for (const [i, rarity] of (['common', 'legendary', 'rare', 'epic'] as const).entries()) p.bag.push(gearEntry({ ...createItem({ level: 5, minRarity: rarity, slot: 'charm' }), id: `g${i}`, rarity, name: rarity, power: i === 2 ? 1 : 40 }));
    p.addConsumable('wine', 2);
    p.addConsumable('stew', 1);
    expect(forTheSmith(p.bag, () => false).map((o) => [o.kind, o.name])).toEqual([['wine', 'wine'], ['gear', 'rare']]);
    expect(forTheSmith(p.bag, (id) => id === 'g2').find((o) => o.kind === 'gear')!.name).toBe('epic');
    expect(forTheSmith(p.bag, (id) => id === 'g2' || id === 'g3').some((o) => o.kind === 'gear')).toBe(false);
    expect(KINDS.filter((k) => k !== 'gear').every((k) => thingOf(k))).toBe(true);
    expect(thingOf('gear')).toBeNull();
  });
  it('can be bought in the city', () => {
    for (const id of ['wine', 'ale', 'roast'] as const) {
      expect(STORES.tavern.carry).toContain(id);
      expect(PRICE[id].buy).toBeGreaterThan(0);
    }
    expect(STORES.jeweller.goods).toContain('starore');
    expect(CONSUMABLES.starore.rarity).toBe('rare');
  });
});

describe('the save (v24)', () => {
  it('v23 knew nobody but the king; what he remembers stays as it was', () => {
    const now = new Pilgrim().toSave();
    const { friends: _none, ...rest } = { ...now, version: 23, king: { ...now.king!, talks: 7, bond: 12 } };
    const next = migrateSave(rest as SaveData)!;
    expect(next.version).toBe(25);
    expect(next.friends).toEqual({});
    expect(next.king!.talks).toBe(7);
  });
  it('comes back as it was written, and nonsense is made whole', () => {
    const p = new Pilgrim();
    const smith = p.friend('smith');
    smithTakes(smith, 'ore', 4);
    visit(smith, 4);
    const q = new Pilgrim(JSON.parse(JSON.stringify(p.toSave())) as SaveData);
    expect(q.friend('smith')).toEqual(smith);
    expect(readFriends({ smith: { bond: 'much', step: 99, heard: [1, 'katana', 'katana'], gifts: { wine: -2, ale: 1 } }, nobody: {} })).toEqual({ smith: { ...newFriend(), step: 4, heard: ['katana'], gifts: { ale: 1 } } });
    expect(readFriends(undefined)).toEqual({});
  });
  it('a day of the journey is twenty-four minutes, from midnight on', () => {
    expect(dayOf(0)).toBe(0);
    expect(dayOf(14 * 60 + 59)).toBe(0);
    expect(dayOf(15 * 60 + 1)).toBe(1);
    expect(friendStep(BONDS[4])).toBe(4);
  });
});
