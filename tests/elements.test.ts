import { describe, expect, it } from 'vitest';
import { ART_ELEMENTS, attackOf, BASIC_ELEMENTS, ENEMY_ELEMENTS } from '../src/combat/elements/table';
import { BOSS, createElementState, hasStatus, isHeld, NORMAL, REACTION, reduceElements, STATUS, statusSlow, type ElementEvent, type ElementState, type ElementTraits } from '../src/combat/elements/status';
import { REACTION_IDS, type BlowWeight, type ReactionId } from '../src/combat/elements/types';
import { SLOT_CATEGORY } from '../src/game/loadout';

const strike = (source: string, amount = 100, weight: BlowWeight = 'medium', classId = 'mage'): ElementEvent => ({ type: 'hit', attack: attackOf(source, classId)!, weight, amount, owner: 0, team: 'dawn' });

/** Play events in order; returns the last effects and the reactions seen. */
function play(events: ElementEvent[], traits: ElementTraits = NORMAL, from: ElementState = createElementState()) {
  let state = from;
  const reactions: ReactionId[] = [];
  let last = reduceElements(state, { type: 'tick', dt: 0 }, traits).effects;
  for (const e of events) {
    const step = reduceElements(state, e, traits);
    state = step.state;
    last = step.effects;
    if (last.reaction) reactions.push(last.reaction);
    if (last.discharge) reactions.push('discharge');
  }
  return { state, last, reactions };
}

describe('element table', () => {
  it('covers every skill, all eleven Tidal forms, each class and each enemy attack', () => {
    for (const [id, category] of Object.entries(SLOT_CATEGORY)) {
      if (category === 'skill' && !id.startsWith('tide')) expect(ART_ELEMENTS[id], id).toBeTruthy();
    }
    for (let i = 0; i < 11; i++) expect(ART_ELEMENTS[`tidal${i}`]?.element).toBe('tide');
    for (const c of ['mage', 'warrior', 'ranger'] as const) expect(attackOf('basic', c)).toBe(BASIC_ELEMENTS[c]);
    expect(attackOf('basic', 'ranger')).toBe(BASIC_ELEMENTS.ranger);
    for (const id of ['wisp', 'golem', 'warden', 'eclipse', 'husk', 'vanguard', 'archer', 'flyer'] as const) expect(ENEMY_ELEMENTS[id]).toBeTruthy();
    // Reaction arcs and wall splats carry nothing, so they can't chain on.
    expect(attackOf('reaction:conduct')).toBeNull();
    expect(attackOf('wallsplat')).toBeNull();
  });
});

describe('statuses', () => {
  it('Burning deals its share of the hit over its duration, then ends', () => {
    let { state } = play([strike('starfall', 100, 'heavy')]);
    expect(state.burning.stacks).toBe(1);
    let total = 0;
    for (let i = 0; i < 60 * 5; i++) {
      const step = reduceElements(state, { type: 'tick', dt: 1 / 60 });
      state = step.state;
      total += step.effects.dot;
    }
    expect(total).toBeCloseTo(100 * STATUS.burning.share, 1);
    expect(hasStatus(state)).toBe(false);
  });

  it('light basics build a status up instead of applying it at once', () => {
    const one = play([strike('basic', 10, 'light')]);
    expect(one.state.burning.t).toBe(0);
    const four = play([1, 2, 3, 4].map(() => strike('basic', 10, 'light')));
    expect(four.state.burning.t).toBeGreaterThan(0);
  });

  it('Soaked and Chilled slow, Chilled more with each stack', () => {
    expect(statusSlow(play([strike('tidal0')]).state)).toBe(STATUS.soaked.slow);
    const one = statusSlow(play([strike('nova')]).state);
    const three = statusSlow(play([strike('nova'), strike('nova'), strike('nova')]).state);
    expect(three).toBeLessThan(one);
  });

  it('leaves the input state alone and is deterministic', () => {
    const start = createElementState();
    const a = reduceElements(start, strike('tidal0'));
    const b = reduceElements(start, strike('tidal0'));
    expect(start).toEqual(createElementState());
    expect(a).toEqual(b);
  });
});

describe('reactions', () => {
  it('Burning + Tide = steam: both go and the blow hits harder', () => {
    const { state, last } = play([strike('starfall', 100, 'heavy'), strike('tidal0')]);
    expect(last.reaction).toBe('steam');
    expect(last.mult).toBe(REACTION.steam.mult);
    expect(hasStatus(state)).toBe(false);
  });

  it('Soaked + Solar = steam too: nothing catches fire', () => {
    const { state, last } = play([strike('tidal0'), strike('beam')]);
    expect(last.reaction).toBe('steam');
    expect(state.burning.t).toBe(0);
  });

  it('Soaked + Frost = Frozen, held in place; so does Chilled + Tide', () => {
    for (const order of [['tidal0', 'nova'], ['nova', 'tidal0']]) {
      const { state, last } = play(order.map((s) => strike(s)));
      expect(last.reaction).toBe('freeze');
      expect(isHeld(state)).toBe(true);
      expect(statusSlow(state)).toBe(0);
    }
  });

  it('a heavy blow shatters the ice for a bonus, and it cannot freeze again at once', () => {
    const frozen = play([strike('tidal0'), strike('nova')]).state;
    const blow = reduceElements(frozen, strike('cleave', 100, 'heavy'));
    expect(blow.effects.reaction).toBe('shatter');
    expect(blow.effects.mult).toBe(REACTION.shatter.mult);
    expect(blow.state.frozen.t).toBe(0);
    const again = play([strike('tidal0'), strike('nova')], NORMAL, blow.state);
    expect(isHeld(again.state)).toBe(false);
    expect(again.state.chilled.t).toBeGreaterThan(0);
  });

  it('lighter blows only chip at the ice', () => {
    const frozen = play([strike('tidal0'), strike('nova')]).state;
    const light = reduceElements(frozen, strike('basic', 10, 'light'));
    expect(light.state.frozen.t).toBe(frozen.frozen.t);
    const medium = reduceElements(frozen, strike('thunder', 10, 'medium'));
    expect(medium.effects.reaction).toBeNull();
    expect(medium.state.frozen.t).toBeLessThan(frozen.frozen.t);
  });

  it('Soaked + Storm = conduct: arcs to soaked targets, and rests before the next', () => {
    const { state, last } = play([strike('tidal0'), strike('thunder')]);
    expect(last.reaction).toBe('conduct');
    expect(last.arcs).toBe(REACTION.conduct.arcs);
    expect(state.charged.t).toBeGreaterThan(0);
    expect(state.soaked.t).toBeGreaterThan(0);
    expect(reduceElements(state, strike('thunder')).effects.reaction).toBeNull();
  });

  it('Charged lets an arc go on the next solid blow, not on a light one', () => {
    const charged = play([strike('thunder')]).state;
    expect(reduceElements(charged, strike('basic', 10, 'light')).effects.discharge).toBe(false);
    const blow = reduceElements(charged, strike('cleave', 100, 'heavy'));
    expect(blow.effects.discharge).toBe(true);
    expect(blow.effects.arcs).toBe(REACTION.discharge.arcs);
    expect(blow.state.charged.t).toBe(0);
  });

  it('Gale + Burning = spread: the fire is handed on', () => {
    const { state, last } = play([strike('starfall', 100, 'heavy'), strike('windshear')]);
    expect(last.reaction).toBe('spread');
    expect(last.spreadPool).toBeGreaterThan(0);
    expect(state.burning.t).toBeGreaterThan(0);
    const other = reduceElements(createElementState(), { type: 'ignite', pool: last.spreadPool, owner: 0, team: 'dawn' });
    expect(other.state.burning.t).toBeGreaterThan(0);
  });

  it('Chilled or Frozen + Solar = melt, leaving water', () => {
    const chilled = play([strike('nova'), strike('starfall', 100, 'medium')]);
    expect(chilled.last.reaction).toBe('melt');
    expect(chilled.state.soaked.t).toBeGreaterThan(0);
    const frozen = play([strike('tidal0'), strike('nova'), strike('beam', 100, 'medium')]);
    expect(frozen.last.reaction).toBe('melt');
  });

  it('every reaction id is reachable by a target or the ground', () => {
    const seen = new Set<ReactionId>();
    for (const list of [['starfall', 'tidal0'], ['tidal0', 'nova', 'cleave!'], ['tidal0', 'thunder'], ['thunder', 'cleave!'], ['starfall', 'windshear'], ['nova', 'starfall']]) {
      for (const r of play(list.map((s) => strike(s.replace('!', ''), 100, s.endsWith('!') ? 'heavy' : 'medium'))).reactions) seen.add(r);
    }
    // These three belong to surfaces (tests/surfaces.test.ts).
    expect([...seen].sort()).toEqual(REACTION_IDS.filter((r) => !['erase', 'disperse', 'smother', 'electrify', 'splinter', 'gather', 'firestorm', 'waterspout', 'shock'].includes(r)).sort());
  });
});

describe('bosses', () => {
  it('are slowed and brittle, never held', () => {
    const { state, last } = play([strike('tidal0'), strike('nova')], BOSS);
    expect(last.reaction).toBe('freeze');
    expect(isHeld(state)).toBe(false);
    expect(statusSlow(state)).toBeGreaterThan(0);
    const blow = reduceElements(state, strike('purple', 100, 'cataclysm'), BOSS);
    expect(blow.effects.mult).toBe(REACTION.shatter.partialMult);
  });
});

describe('surfaces acting on a target', () => {
  const stand = (surface: 'burning' | 'wet' | 'ice', burn = 0): ElementEvent => ({ type: 'touch', surface, burn, owner: 0, team: 'hollow' });
  it('fire burns at its own rate and does not pile up', () => {
    let state = createElementState();
    let total = 0;
    for (let i = 0; i < 50; i++) {
      state = reduceElements(state, stand('burning', 10)).state;
      for (let k = 0; k < 2; k++) {
        const s = reduceElements(state, { type: 'tick', dt: 0.1 });
        state = s.state;
        total += s.effects.dot;
      }
    }
    expect(total).toBeGreaterThan(10 * 10 * 0.8);
    expect(total).toBeLessThan(10 * 10 * 1.1);
  });
  it('water puts a burning target out, and wet clothes keep the ground fire off', () => {
    const burning = play([strike('starfall', 100, 'heavy')]).state;
    const wet = reduceElements(burning, stand('wet'));
    expect(wet.effects.reaction).toBe('steam');
    expect(wet.state.burning.t).toBe(0);
    const soaked = reduceElements(wet.state, stand('wet')).state;
    expect(reduceElements(soaked, stand('burning', 10)).state.burning.t).toBe(0);
  });
  it('ice chills one stack only', () => {
    let state = createElementState();
    for (let i = 0; i < 10; i++) state = reduceElements(state, stand('ice')).state;
    expect(state.chilled.stacks).toBe(1);
  });
});

describe('balance: what playing the elements well is worth', () => {
  /** Spellpower multiples from the casts themselves. */
  const SP: Record<string, number> = { tidal0: 2.25, tidal6: 4.5, nova: 1.35, starfall: 2.05, beam: 3.15, purple: 6.6, rasengan: 4, cleave: 4.6, moonfang: 4 };
  const HEAVY = new Set(['starfall', 'beam', 'purple', 'rasengan', 'cleave', 'moonfang', 'tidal6']);
  const bonus = (rotation: string[]): number => {
    let state = createElementState();
    let plain = 0;
    let real = 0;
    for (const s of rotation) {
      const step = reduceElements(state, strike(s, SP[s], HEAVY.has(s) ? 'heavy' : 'medium'));
      state = step.state;
      plain += SP[s];
      real += SP[s] * step.effects.mult;
    }
    return real / plain - 1;
  };
  it('a planned rotation gains 15–35 %', () => {
    for (const rotation of [['tidal0', 'nova', 'purple'], ['tidal0', 'nova', 'cleave'], ['tidal0', 'beam'], ['starfall', 'tidal6'], ['nova', 'tidal0', 'tidal6'], ['tidal0', 'nova', 'moonfang']]) {
      const gain = bonus(rotation);
      expect(gain, rotation.join(' → ')).toBeGreaterThanOrEqual(0.15);
      expect(gain, rotation.join(' → ')).toBeLessThanOrEqual(0.35);
    }
  });
  it('the same arts without a plan gain nothing', () => {
    expect(bonus(['starfall', 'beam', 'starfall'])).toBeCloseTo(0, 5);
    expect(bonus(['cleave', 'purple'])).toBeCloseTo(0, 5);
  });
});
