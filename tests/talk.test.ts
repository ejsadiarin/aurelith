import { describe, expect, it } from 'vitest';
import { ask, line, MOST, rota, shuffled, TalkRun, type Choice, type Talk } from '../src/game/talk';
import { citizenTalk, villagerTalk } from '../src/world/kingdom/chatter';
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
    expect(citizenTalk('town', 'Mason', ['x'], 3, 0).topics(new Set()).slice(0, 3).every((c) => /^m\d/.test(c.id))).toBe(true);
    expect(citizenTalk('guard', 'City guard', ['x'], 3, 0).topics(new Set()).some((c) => c.id === 'helmet')).toBe(true);
  });
  it('the folk of Lastlight have answers of their own, and Sebastian wherever his king is', () => {
    const firsts = FOLK.map(({ trade, lines }, id) => villagerTalk(id, trade, lines, 0).topics(new Set()).slice(0, 3));
    for (const f of firsts) {
      expect(f.length).toBe(3);
      f.forEach(fits);
    }
    expect(new Set(firsts.flat().map((c) => c.say)).size).toBe(FOLK.length * 3);
    for (const place of ['throne', 'dragon', 'city'] as const) for (const visit of [0, 1, 4]) {
      const t = sebastianTalk(place, ['x'], visit, 3);
      t.topics(new Set()).forEach(fits);
      expect(t.topics(new Set()).length).toBeGreaterThan(8);
    }
  });
});
