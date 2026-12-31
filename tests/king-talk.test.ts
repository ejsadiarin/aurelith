import { describe, expect, it } from 'vitest';
import { BLADES, PERFECT_ANSWER, oathDamage } from '../src/combat/blades';
import { BOW, longshotDamage } from '../src/combat/bow';
import { ART_ELEMENTS } from '../src/combat/elements/table';
import { stepElements, createEffects, createElementState, NORMAL, REACTION, STATUS } from '../src/combat/elements/status';
import { FAMILIES } from '../src/combat/families';
import { GUARDS, heldBlow } from '../src/combat/guards';
import { StunGuard } from '../src/combat/pace';
import { RESONANCE } from '../src/combat/resonance';
import { VERBS } from '../src/core/ActionVerbs';
import { INTERRUPTED } from '../src/core/CombatAbilities';
import { castingStyle, type WeaponFamily } from '../src/game/builds';
import { BROKEN_DAMAGE } from '../src/game/Enemies';
import { TalkRun, type Choice, type Line } from '../src/game/talk';
import { kingVoice } from '../src/world/kingdom/king';
import { newMemory, PER_VISIT, STEPS, stepOf, type KingMemory } from '../src/world/kingdom/kingMemory';
import { kingHears, kingParts, kingTalk, kingTopics } from '../src/world/kingdom/kingTalk';
import { TOPICS, type KingKnows } from '../src/world/kingdom/kingTopics';
import { TURN, Turning, type KingBeat } from '../src/world/kingdom/kingTurn';

const knows: KingKnows = { name: 'Elian', stones: 1, warden: false, family: 'katana' };
type Pick = (choices: readonly Choice[], turn: number) => number;
/** One whole talk; what was said and heard in it. */
function visit(memory: KingMemory, place: 'throne' | 'dragon' | 'city', topics = 4, pick: Pick = () => 0, who = knows): { lines: Line[]; ids: string[] } {
  const talk = kingTalk(place, memory, who);
  const before = { bond: memory.bond, step: memory.step, talks: memory.talks };
  const run = new TalkRun(talk.open, talk);
  const lines = [run.line];
  const ids: string[] = [];
  let gained = 0;
  for (let i = 0; i < 200 && !run.over; i++) {
    if (run.choices.length === 0) run.next();
    else {
      const at = ids.length < topics || !run.choices.some((c) => c.bye) ? Math.min(pick(run.choices, ids.length), run.choices.length - 1) : run.choices.length - 1;
      const choice = run.choose(at)!;
      ids.push(choice.id);
      gained += kingHears(memory, choice, who, gained);
    }
    if (!run.over) lines.push(run.line);
  }
  expect(run.over).toBe(true);
  kingParts(memory, place, before);
  return { lines, ids };
}

describe('what Darius has to say (#281)', () => {
  const answers = TOPICS.flatMap((t) => [t.answer, ...(t.then ?? []).map((c) => c.answer), ...Object.values(t.vary?.[1] ?? {})]).filter((a) => a.length > 0);
  it('is a great deal: more than a hundred and twenty exchanges, each once', () => {
    expect(answers.length).toBeGreaterThan(120);
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length);
    expect(new Set(answers.map((a) => a[0].text)).size).toBe(answers.length);
  });
  it('fits the box, and never ends in earnest: he is back at the joke', () => {
    for (const a of answers) {
      expect(a[a.length - 1].grave, a[a.length - 1].text).toBeUndefined();
      for (const l of a) expect(l.text.length, l.text).toBeLessThan(175);
    }
    for (const t of TOPICS) expect(t.say.length, t.say).toBeLessThan(62);
  });
  it('keeps his manner: no contractions', () => {
    for (const a of answers) for (const l of a) expect(l.text, l.text).not.toMatch(/\b(?:don't|can't|won't|I'm|it's|you're|that's|isn't|didn't|I've|I'll)\b/i);
  });
  it('every tale hangs on a part that exists and comes at or before its friendship', () => {
    for (const t of TOPICS) if (t.needs) {
      const first = TOPICS.find((o) => o.id === t.needs)!;
      expect(first, t.id).toBeDefined();
      expect(first.step ?? 0).toBeLessThanOrEqual(t.step ?? 0);
    }
  });
  it('remembers every answer he asks for: each later question knows all of them', () => {
    for (const t of TOPICS) if (t.vary) {
      const asked = TOPICS.find((o) => o.id === t.needs)!.then!;
      expect(asked.map((c) => c.id).sort()).toEqual(Object.keys(t.vary[1]).map((v) => `${t.vary![0]}=${v}`).sort());
    }
  });
});

describe('how they become friends', () => {
  it('the first talk keeps its words and has choices', () => {
    const talk = kingTalk('throne', newMemory(), knows);
    expect(talk.open[0].text).toContain('A visitor');
    expect(talk.topics(new Set()).length).toBe(3);
  });
  it('guest, friend, best friend: two visits, then a handful, each step with a scene of its own', () => {
    const memory = newMemory();
    const steps: number[] = [];
    for (let i = 0; i < 9; i++) {
      visit(memory, 'throne');
      steps.push(memory.step);
    }
    expect(steps[0]).toBe(0);
    expect(steps.indexOf(1)).toBeGreaterThanOrEqual(1);
    expect(steps.indexOf(1)).toBeLessThanOrEqual(3);
    expect(steps.indexOf(2)).toBeGreaterThan(steps.indexOf(1) + 1);
    expect(steps.indexOf(2)).toBeLessThanOrEqual(7);
    expect(memory.told.nick).toBe('Sparrow');
    expect(memory.told.chair).toBeDefined();
  });
  it('one visit alone makes no friend, however long', () => {
    const memory = newMemory();
    visit(memory, 'throne', 40);
    expect(memory.bond).toBeLessThanOrEqual(PER_VISIT);
    expect(stepOf(memory.bond)).toBe(0);
  });
  it('calls them by the name that was chosen, and leaves no gap in any sentence', () => {
    const memory = newMemory();
    for (let i = 0; i < 40; i++) for (const place of ['throne', 'dragon', 'city'] as const) {
      const { lines } = visit(memory, place, 5, (c, n) => (i + n) % c.length);
      for (const l of lines) expect(l.text).not.toMatch(/[{}]|undefined/);
    }
    expect(memory.told.nick).toBeTruthy();
    expect(memory.heard.length).toBeLessThan(400);
  });
  it('tells a tale in parts over several visits, in order, and never the same thing twice in one', () => {
    const memory = newMemory();
    const heard: string[] = [];
    for (let i = 0; i < 40; i++) {
      const { ids } = visit(memory, i % 2 ? 'dragon' : 'throne', 5);
      expect(new Set(ids).size).toBe(ids.length);
      const ford = ids.filter((id) => /^ford/.test(id) && !heard.includes(id));
      expect(ford.length).toBeLessThanOrEqual(1);
      heard.push(...ids);
    }
    expect([...new Set(heard.filter((id) => /^ford/.test(id)))]).toEqual(['ford1', 'ford2', 'ford3', 'ford4']);
    // By then nearly everything has come up that can on his throne and with this weapon.
    const all = TOPICS.filter((t) => t.kind !== 'darren' && !(t.when && !t.when(knows, memory)));
    expect(all.filter((t) => !memory.heard.includes(t.id)).length).toBeLessThan(6);
  });
  it('offers three kinds of thing at once, also when all has been heard', () => {
    const memory = newMemory();
    for (let i = 0; i < 60; i++) visit(memory, 'throne', 5);
    const kinds = kingTopics('throne', memory, knows, new Set()).map((c) => TOPICS.find((t) => t.id === c.id)!.kind);
    expect(new Set(kinds).size).toBe(3);
  });
  it('is only ever Sir Darren in the city', () => {
    const memory = newMemory(12);
    for (let i = 0; i < 6; i++) for (const c of kingTopics('city', memory, knows, new Set())) expect(c.id).toMatch(/^d-/);
    expect(kingVoice('city', memory, knows).name).toBe('Sir Darren');
  });
  it('speaks of the weapon one carries, and of the Warden only as it is', () => {
    const memory = newMemory(30);
    for (const family of ['katana', 'bow', 'staff'] as WeaponFamily[]) {
      const said = new Set<string>();
      const own = { ...newMemory(), told: {}, heard: [] as string[] };
      for (let i = 0; i < 40; i++) visit(own, 'throne', 5, () => 0, { ...knows, family }).ids.forEach((id) => said.add(id));
      expect(said.has(`t-${family}`), family).toBe(true);
      expect(['katana', 'bow', 'staff'].filter((f) => f !== family && said.has(`t-${f}`))).toEqual([]);
    }
    const about = (warden: boolean): string[] => TOPICS.filter((t) => t.when?.({ ...knows, warden }, memory)).map((t) => t.id);
    expect(about(true)).toContain('warden');
    expect(about(true)).not.toContain('arch');
    expect(about(false)).not.toContain('warden');
  });
});

/** He is a great knight: what he teaches must be so in the game. Every lesson has its line here. */
const TRUE: Readonly<Record<string, () => boolean>> = {
  't-dodge': () => VERBS.perfect <= 0.15 && VERBS.witchScale < 0.5,
  't-guard': () => heldBlow('parry', 0.29, true, false, 0) === 'timed' && heldBlow('mirror', 0.33, true, false, 0) === 'timed' && GUARDS.parry.stun > 0 && typeof heldBlow('parry', 0.6, true, false, 50) === 'object',
  't-interrupt': () => INTERRUPTED.share === 1 / 3,
  't-freeze': () => REACTION.shatter.mult === 1.5,
  't-greed': () => BLADES.flashcut.missOpen > 0,
  't-storm': () => REACTION.conduct.arcs > 1,
  't-fire': () => {
    const [dry, wet] = [createElementState(), createElementState()];
    const out = createEffects();
    const on = { owner: 1, team: 'dawn' } as const;
    stepElements(wet, { type: 'touch', surface: 'wet', burn: 0, ...on }, NORMAL, out);
    for (const s of [dry, wet]) stepElements(s, { type: 'touch', surface: 'burning', burn: 5, ...on }, NORMAL, out);
    return dry.burning.t > 0 && wet.burning.t === 0;
  },
  't-wall': () => ART_ELEMENTS.bastion.power > ART_ELEMENTS.thunderstep.power && FAMILIES.thunderstep.tell > 0,
  't-mage': () => castingStyle('staff').speed < 1,
  't-blade': () => BLADES.flashcut.tell === 0.25 && BLADES.flashcut.missOpen >= 0.4,
  't-poise': () => BROKEN_DAMAGE >= 1.25 && BROKEN_DAMAGE < 1.34,
  't-steam': () => Math.abs(REACTION.steam.mult - 1.33) < 0.04,
  't-stunned': () => {
    const g = new StunGuard();
    return g.take(1, 0) === 1 && g.take(1, 2) === 0.5 && g.take(1, 4) === 0;
  },
  't-charged': () => REACTION.discharge.arcs >= 1 && REACTION.discharge.radius > 2,
  't-resonance': () => RESONANCE.perfectDodge >= 4 * RESONANCE.maxPerHit && RESONANCE.parry > RESONANCE.maxPerHit && RESONANCE.decayPerSecond > 0,
  't-thaw': () => STATUS.frozen.immune > 0,
  't-katana': () => BLADES.ebb.harder === 1.2 && BLADES.ebb.flow > 0.5,
  't-longsword': () => oathDamage(50, 100, false) > oathDamage(5, 100, false) && PERFECT_ANSWER > 1,
  't-twinblades': () => FAMILIES.tempo.rest === 4 && FAMILIES.tempo.pace > 0,
  't-greataxe': () => FAMILIES.noon.weak < 1 && FAMILIES.noon.slow < 1 && FAMILIES.noon.hit > 0 && FAMILIES.noon.taken > 0,
  't-spear': () => FAMILIES.tip.damage === 1.25 && Math.abs(FAMILIES.tip.from - 2 / 3) < 0.02,
  't-staff': () => castingStyle('staff').area > 1 && castingStyle('staff').reach > 1 && castingStyle('staff').speed < 1,
  't-wand': () => castingStyle('wand').control > castingStyle('staff').control,
  't-runehands': () => 'lodestone' in ART_ELEMENTS || 'recoil' in ART_ELEMENTS,
  't-bow': () => longshotDamage(BOW.longshot.from) > longshotDamage(5),
};
describe('his lessons are true', () => {
  const lessons = TOPICS.filter((t) => t.kind === 'tactic');
  it.each(lessons.map((t) => t.id))('%s', (id) => {
    expect(TRUE[id], 'a lesson without its proof').toBeDefined();
    expect(TRUE[id]()).toBe(true);
  });
  it('there is one for every weapon', () => {
    for (const f of ['katana', 'longsword', 'twinblades', 'greataxe', 'spear', 'staff', 'wand', 'runehands', 'bow']) expect(lessons.some((t) => t.id === `t-${f}`)).toBe(true);
  });
});

describe('turning grave takes its time', () => {
  const play = (seconds: number, turn = new Turning(), grave = true): { turn: Turning; beats: Array<[KingBeat, number]>; readyAt: number } => {
    const beats: Array<[KingBeat, number]> = [];
    let readyAt = Infinity;
    for (let i = 1; i <= seconds * 60; i++) {
      const beat = turn.update(1 / 60, grave);
      if (beat) beats.push([beat, i / 60]);
      if (turn.ready) readyAt = Math.min(readyAt, i / 60);
    }
    return { turn, beats, readyAt };
  };
  it('stillness, breath, shadow, eyes, flame, and only then his words, within three seconds', () => {
    const { turn, beats, readyAt } = play(4);
    expect(beats.map(([b]) => b)).toEqual(['hush', 'inhale', 'burst']);
    expect(beats[2][1]).toBeCloseTo(TURN.burst, 1);
    expect(readyAt).toBeGreaterThan(2);
    expect(readyAt).toBeLessThan(3);
    expect([turn.pose, turn.shade, turn.eyes, turn.flame]).toEqual([1, 1, 1, 1]);
    const early = play(1.9).turn;
    expect(early.flame).toBe(0);
    expect(early.eyes).toBe(0);
    expect(early.shade).toBeGreaterThan(0.5);
  });
  it('goes back gently, and a second grave word soon after does not begin it all again', () => {
    const { turn } = play(4);
    play(0.5, turn, false);
    expect(turn.flame).toBeGreaterThan(0.3);
    expect(play(1.2, turn).readyAt).toBeLessThan(0.8);
    play(3, turn, false);
    expect([turn.pose, turn.shade, turn.eyes, turn.flame, turn.burst]).toEqual([0, 0, 0, 0, 0]);
  });
});
