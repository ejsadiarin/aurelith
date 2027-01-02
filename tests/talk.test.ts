import { describe, expect, it } from 'vitest';
import { ask, during, later, line, MOST, NIGHT, offered, rota, shuffled, TalkRun, within, type Choice, type Talk } from '../src/game/talk';
import { BY_NIGHT, CIRCLES, citizenTalk, villagerTalk } from '../src/world/kingdom/chatter';
import { ROOM_CHOICES, ROOM_WORDS } from '../src/world/kingdom/roomVoices';
import { HOUSES } from '../src/world/kingdom/topics/noble';
import { RELIEF } from '../src/world/kingdom/topics/ranks';
import { TRADES } from '../src/world/kingdom/topics/town';
import { sebastianTalk } from '../src/world/kingdom/sebastianTalk';
import type { Person, Who } from '../src/world/kingdom/people';
import { voiceOf } from '../src/world/kingdom/voices';
import { FOLK } from '../src/world/town';

const bye = { ...ask('bye', 'kind', 'Bye.', 'Safe steps.'), bye: true as const };
const deep: Choice = { ...ask('q', 'kind', 'Ask me.', 'Tea or coffee?'), then: [ask('q=tea', 'kind', 'Tea.', 'Good.'), ask('q=coffee', 'blunt', 'Coffee.', 'Hm.', 'Fine.')] };
const talk = (...topics: Choice[]): Talk => ({ open: [line('Hello.'), line('Well?')], topics: rota(topics, 0), bye });

describe('a talk (#281)', () => {
  it('without choices goes line by line and ends', () => {
    const run = new TalkRun([line('One.'), line('Two.')]);
    expect([run.line.text, run.last, run.choices.length]).toEqual(['One.', false, 0]);
    run.next();
    expect([run.line.text, run.last]).toEqual(['Two.', true]);
    run.next();
    expect(run.over).toBe(true);
  });
  it('waits at the choices, answers, comes back to the topics without the one that was asked, and parts', () => {
    const t = talk(ask('a', 'curious', 'A?', 'a1', 'a2'), ask('b', 'curious', 'B?', 'b1'));
    const run = new TalkRun(t.open, t);
    expect(run.choices).toEqual([]);
    run.next();
    expect(run.choices.map((c) => c.id)).toEqual(['a', 'b', 'bye']);
    run.next();
    expect(run.line.text).toBe('Well?');
    expect(run.choose(7)).toBeNull();
    run.choose(0);
    expect([run.line.text, run.choices.length]).toEqual(['a1', 0]);
    run.next();
    expect(run.choices.map((c) => c.id)).toEqual(['b', 'bye']);
    run.choose(1);
    expect([run.line.text, run.last, run.over]).toEqual(['Safe steps.', true, false]);
    run.next();
    expect(run.over).toBe(true);
  });
  it('an answer can ask back, and only what it asks can be said then', () => {
    const t = talk(deep);
    const run = new TalkRun(t.open, t);
    run.next();
    run.choose(0);
    expect(run.choices.map((c) => c.id)).toEqual(['q=tea', 'q=coffee']);
    run.choose(1);
    run.next();
    expect(run.choices.map((c) => c.id)).toEqual(['bye']);
  });
  it('shuffles the same way for the same person', () => {
    const list = [1, 2, 3, 4, 5, 6, 7];
    expect(shuffled(list, 5)).toEqual(shuffled(list, 5));
    expect([...shuffled(list, 5)].sort()).toEqual(list);
    expect(new Set([1, 2, 3, 4, 5].map((s) => shuffled(list, s).join())).size).toBeGreaterThan(2);
  });
});

/** Everybody who can be met: what they say must fit the box, and there is always a choice of three. */
const KINDS: readonly Who[] = ['man', 'man2', 'woman', 'woman2', 'guard', 'knight', 'pupil', 'pupilf', 'noble', 'noblef', 'rover', 'roverf'];
const person = (who: Who, seed: number, more: Partial<Person> = {}): Person => ({ who, x: 0, z: 0, yaw: 0, seed, ...more });
const everybody = [
  ...KINDS.flatMap((who) => Array.from({ length: 24 }, (_, seed) => person(who, seed))),
  ...Array.from({ length: 12 }, (_, seed) => person('man', seed, { sells: true })),
  ...(['grey', 'blue', 'purple', 'red', 'black'] as const).flatMap((rank) => [0, 1, 2, 3].map((seed) => person('ranked', seed, { rank }))),
];
const fits = (c: Choice): void => {
  expect(c.say.length, c.say).toBeLessThan(62);
  expect(c.answer.length, c.id).toBeGreaterThan(0);
  for (const l of c.answer) expect(l.text.length, l.text).toBeLessThan(170);
};

describe('everybody can be talked to (#281)', () => {
  it('each citizen offers three things to say and a goodbye, at the first visit and later', () => {
    for (const p of everybody) for (const visit of [0, 1, 2, 5]) {
      const t = voiceOf(p, visit).talk!;
      const topics = t.topics(new Set());
      expect(topics.length, `${p.who} ${p.seed}`).toBeGreaterThanOrEqual(MOST - 1);
      expect(new Set(topics.map((c) => c.id)).size).toBe(topics.length);
      [...topics, t.bye].forEach(fits);
    }
  });
  it('does not open the same way or offer the same three when one comes back', () => {
    for (const p of everybody) {
      const [a, b] = [0, 1].map((v) => voiceOf(p, v).talk!);
      expect(a.open).not.toEqual(b.open);
      const ids = [a, b].map((t) => t.topics(new Set()).slice(0, 3).map((c) => c.id).join());
      expect(ids[0]).not.toBe(ids[1]);
    }
  });
  it('two of the same trade do not say the same in the same order', () => {
    const first = Array.from({ length: 24 }, (_, seed) => voiceOf(person('guard', seed)).talk!.topics(new Set()).slice(0, 3).map((c) => c.id).join());
    expect(new Set(first).size).toBeGreaterThan(8);
  });
  it('a mason talks of stone first, a guard of the gate', () => {
    expect(citizenTalk({ circle: 'town', trade: 'Mason', lines: ['x'], seed: 3 }, { hour: 11, visit: 0 }).topics(new Set()).slice(0, 3).every((c) => /^m\d/.test(c.id))).toBe(true);
    expect(citizenTalk({ circle: 'guard', trade: 'City guard', lines: ['x'], seed: 3 }, { hour: 11, visit: 0 }).topics(new Set()).some((c) => c.id === 'helmet')).toBe(true);
  });
  it('the folk of Lastlight have answers of their own, and Sebastian wherever his king is', () => {
    const firsts = FOLK.map(({ trade, lines }, id) => villagerTalk(id, trade, lines, 0).topics(new Set()).slice(0, 3));
    for (const f of firsts) {
      expect(f.length).toBe(3);
      f.forEach(fits);
    }
    expect(new Set(firsts.flat().map((c) => c.say)).size).toBe(FOLK.length * 3);
    for (const place of ['throne', 'dragon', 'city'] as const) for (const visit of [0, 1, 4]) {
      const t = sebastianTalk(place, ['x'], visit, 3, 11);
      t.topics(new Set()).forEach(fits);
      expect(t.topics(new Set()).length).toBeGreaterThan(8);
    }
  });
});

describe('the hour and the acquaintance (#281)', () => {
  const pool = [ask('a', 'kind', 'A', 'a'), ask('b', 'kind', 'B', 'b'), ask('c', 'kind', 'C', 'c'), during(NIGHT, ask('n', 'kind', 'N', 'n')), later(1, ask('l', 'kind', 'L', 'l'))];
  const ids = (hour: number, visit: number): string[] => offered(pool, hour, visit)(new Set()).map((c) => c.id);
  it('hours reach past midnight', () => {
    expect([18.9, 19, 23, 0, 5.9, 6].map((h) => within(NIGHT, h))).toEqual([false, true, true, true, true, false]);
  });
  it('by night a topic of the night comes first, by day it is not there', () => {
    expect(ids(11, 0)).toEqual(['a', 'b', 'c']);
    expect(ids(2, 0)).toEqual(['n', 'a', 'b', 'c']);
  });
  it('whoever comes back is asked as an old acquaintance', () => {
    expect(ids(11, 1)[1]).toBe('l');
  });
});

describe('what the people of Caldrath have to say (#281)', () => {
  const pools: Record<string, readonly Choice[]> = { ...CIRCLES, ...TRADES, ...HOUSES, ...ROOM_CHOICES, relief: RELIEF };
  const deepOf = (c: Choice): Choice[] => [c, ...(c.then ?? []).flatMap(deepOf)];
  const all = [...new Set(Object.values(pools).flat())].flatMap(deepOf);
  it('every circle has enough, by night as well, and every id once', () => {
    for (const [name, pool] of Object.entries(CIRCLES)) {
      expect(pool.length, name).toBeGreaterThanOrEqual(14);
      expect(pool.filter((c) => c.hours && within(c.hours, 23)).length, name).toBeGreaterThanOrEqual(3);
    }
    for (const [name, pool] of Object.entries(pools)) {
      const ids = pool.flatMap(deepOf).map((c) => c.id);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), name).toEqual([]);
    }
  });
  it('fits the box', () => all.forEach(fits));
  it('nobody says what somebody else has said', () => {
    const said = [...all.flatMap((c) => c.answer.map((l) => l.text)), ...Object.values(BY_NIGHT).flat(2), ...Object.values(ROOM_WORDS).flat().flatMap(([, ...l]) => l)].filter((t) => t.length > 12);
    expect(said.filter((t, i) => said.indexOf(t) !== i)).toEqual([]);
  });
  it('keeps to what may be told: no royal family, no culprit, no numbers of the game, no dates of the Festival', () => {
    const never = /king's (wife|son|daughter|child|brother|sister|mother|father|family)|\bqueen\b(?!\.)|prince|broke the sun|\bdamage\b|hit points|cooldown|%|Festival (is|begins|starts) (in|on)|traveller|\u2014|\u2013/i;
    const rumour = 'some say a queen';
    for (const c of all) for (const l of c.answer) if (!l.text.includes(rumour)) expect(l.text).not.toMatch(never);
  });
});
