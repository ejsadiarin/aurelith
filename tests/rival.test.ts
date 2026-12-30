import { describe, expect, it } from 'vitest';
import { RIVAL_SKILL, RivalMind, type RivalArt, type RivalView } from '../src/game/ai/rival';
import { artName, artOf, Duel, ROUNDS } from '../src/game/duel';
import { PAIRS, PLAYSTYLES } from '../src/training/presets';
import { SPELLS } from '../src/game/content';

const seeded = (seed: number): (() => number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ARTS: RivalArt[] = [
  { art: 'sunder', use: 'strike', reach: 12, near: 0, flight: 0.2, hold: 0.05 },
  { art: 'parry', use: 'guard', reach: 2, near: 0, flight: 0, hold: 0.05 },
];
const DT = 1 / 60;

function stage(over: Partial<RivalView> = {}) {
  const doing = { phase: 'idle' as RivalView['foe']['doing']['phase'], id: null as string | null, serial: 1, left: 0 };
  const foe = { x: 0, z: 6, alive: true, facing: Math.PI, doing };
  const view: RivalView = { x: 0, z: 0, hp: 1, focus: 1, busy: false, basicReady: true, basicReach: 4.4, evadeReady: true, aloft: false, landed: false, ready: () => true, running: () => false, foe, ...over };
  return { view, foe, doing };
}

describe('the rival’s mind (#82)', () => {
  it('#226: takes a breath between the dashes of a run, the longer the weaker it is', () => {
    const breath = (level: 'easy' | 'middle' | 'hard'): number => {
      let sum = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const { view } = stage({ running: () => true, basicReady: false });
        const mind = new RivalMind(RIVAL_SKILL[level], [{ art: 'swallow', use: 'close', reach: 8, near: 0, flight: 0.2, hold: 0.05, dash: true }], 3, seeded(seed));
        const at: number[] = [];
        for (let i = 0; i < 600 && at.length < 2; i++) if (mind.think(view, DT).press === 'swallow') at.push(i * DT);
        sum += at[1] - at[0];
      }
      return sum / 30;
    };
    const [easy, middle, hard] = [breath('easy'), breath('middle'), breath('hard')];
    expect(hard).toBeGreaterThan(0.25);
    expect(middle).toBeGreaterThan(hard);
    expect(easy).toBeGreaterThan(middle);
  });

  it('#214: a blade leaps back from a near blow only; past a shot from afar it slips forward', () => {
    const answers = (z: number): { back: number; on: number; evades: number } => {
      const sum = { back: 0, on: 0, evades: 0 };
      for (let seed = 1; seed <= 60; seed++) {
        const { view, foe, doing } = stage({ basicReady: false });
        foe.z = z;
        const mind = new RivalMind(RIVAL_SKILL.hard, [{ art: 'ebb', use: 'guard', reach: 2, near: 0, flight: 0, hold: 0.05, back: true }], 3, seeded(seed));
        for (let i = 0; i < 30; i++) mind.think(view, DT);
        Object.assign(doing, { phase: 'windup', id: 'zoltraak', serial: 2, left: 0.6 });
        for (let i = 0; i < 60; i++) {
          const w = mind.think(view, DT);
          if (w.press === 'ebb') sum.back++;
          if (!w.evade) continue;
          sum.evades++;
          if (w.evadeZ > 0) sum.on++;
        }
      }
      return sum;
    };
    const [near, afar] = [answers(4), answers(14)];
    expect(near.back).toBeGreaterThan(0);
    expect(near.on).toBe(0);
    expect(afar.back).toBe(0);
    expect(afar.evades).toBeGreaterThan(0);
    expect(afar.on).toBe(afar.evades);
  });

  it('#214: a caster with a blade in its face raises its wall and gets away; at its own distance it does neither', () => {
    const pressed = (z: number, liked: number): { walls: number; away: number; on: number } => {
      const sum = { walls: 0, away: 0, on: 0 };
      for (let seed = 1; seed <= 20; seed++) {
        const { view, foe } = stage({ basicReady: false });
        foe.z = z;
        let walls = 1;
        view.ready = () => walls > 0;
        const mind = new RivalMind(RIVAL_SKILL.middle, [{ art: 'cloister', use: 'ward', reach: 0, near: 0, flight: 0, hold: 0.05 }], liked, seeded(seed));
        for (let i = 0; i < 180; i++) {
          const w = mind.think(view, DT);
          if (w.press === 'cloister') {
            sum.walls++;
            walls--;
          }
          if (!w.evade) continue;
          if (w.evadeZ < 0) sum.away++;
          else sum.on++;
        }
      }
      return sum;
    };
    const near = pressed(2.5, 9);
    expect(near.walls).toBeGreaterThan(15);
    expect(near.away).toBeGreaterThan(20);
    expect(near.on).toBe(0);
    // Nobody is swinging at it: at its own distance there is nothing to get away from, and a blade wants to be this near.
    expect(pressed(9, 9)).toEqual({ walls: 0, away: 0, on: 0 });
    expect(pressed(2.5, 3)).toEqual({ walls: 0, away: 0, on: 0 });
  });

  it('#214: a caster has its pane up before a blade within a dash of it strikes, not against one far off', () => {
    const panes = (z: number, liked: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const { view, foe } = stage({ basicReady: false, evadeReady: false });
        foe.z = z;
        const mind = new RivalMind(RIVAL_SKILL.middle, [{ art: 'mirror', use: 'guard', reach: 2, near: 0, flight: 0, hold: 0.8 }], liked, seeded(seed));
        for (let i = 0; i < 180; i++) if (mind.think(view, DT).press === 'mirror') n++;
      }
      return n;
    };
    expect(panes(7, 9)).toBeGreaterThan(20);
    expect(panes(12, 9)).toBe(0);
    expect(panes(3, 3)).toBe(0);
  });

  it('#257: holds nothing up against a Cleave, it gets out of its way', () => {
    let gone = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { view, foe, doing } = stage({ basicReady: false });
      foe.z = 10;
      const mind = new RivalMind(RIVAL_SKILL.hard, [ARTS[1], { art: 'cloister', use: 'ward', reach: 0, near: 0, flight: 0, hold: 0.05 }], 3, seeded(seed));
      for (let i = 0; i < 30; i++) mind.think(view, DT);
      Object.assign(doing, { phase: 'windup', id: 'cleave', serial: 2 });
      for (let left = 0.7; left > 0; left -= DT) {
        doing.left = left;
        const w = mind.think(view, DT);
        expect(w.press).toBeNull();
        if (w.evade) gone++;
      }
    }
    expect(gone).toBeGreaterThan(25);
  });

  it('sees the other one only after its reaction time', () => {
    const { reaction } = RIVAL_SKILL.middle;
    const { view, foe } = stage();
    const mind = new RivalMind(RIVAL_SKILL.middle, ARTS, 3, seeded(1));
    let seenAt = -1;
    for (let i = 0; i < 40; i++) mind.think(view, DT);
    foe.x = 9;
    for (let i = 1; i < 40 && seenAt < 0; i++) {
      mind.think(view, DT);
      if (mind.state().sees.x === 9) seenAt = i * DT;
    }
    expect(seenAt).toBeGreaterThanOrEqual(reaction - 1e-6);
    expect(seenAt).toBeLessThan(reaction + 3 * DT);
  });

  it('does the same thing for the same seed', () => {
    const run = (): string => {
      const { view, foe } = stage();
      const mind = new RivalMind(RIVAL_SKILL.hard, ARTS, 3, seeded(7));
      const log: string[] = [];
      for (let i = 0; i < 400; i++) {
        foe.x = Math.sin(i / 30) * 4;
        const w = mind.think(view, DT);
        log.push(`${w.press}${w.basic}${w.evade}${w.aimX.toFixed(3)}${w.moveX.toFixed(3)}`);
      }
      return log.join('|');
    };
    expect(run()).toBe(run());
  });

  /** Share of slow wind-ups answered in time, and of quick ones. */
  const answered = (level: keyof typeof RIVAL_SKILL, windup: number): number => {
    let n = 0;
    for (let seed = 0; seed < 200; seed++) {
      const { view, foe, doing } = stage();
      foe.z = 3;
      const mind = new RivalMind(RIVAL_SKILL[level], ARTS, 3, seeded(seed));
      for (let i = 0; i < 30; i++) mind.think(view, DT);
      doing.serial++;
      doing.id = 'sunder';
      for (let t = 0; t < windup; t += DT) {
        doing.phase = 'windup';
        doing.left = windup - t;
        const w = mind.think(view, DT);
        if (w.press === 'parry' || w.evade) {
          n++;
          break;
        }
      }
    }
    return n / 200;
  };
  it('answers slow wind-ups more often the better it is, and never a blow quicker than its eyes', () => {
    expect(answered('easy', 0.7)).toBeLessThan(answered('middle', 0.7));
    expect(answered('middle', 0.7)).toBeLessThan(answered('hard', 0.7));
    expect(answered('middle', 0.7)).toBeGreaterThan(0.4);
    expect(answered('middle', 0.2)).toBe(0);
  });

  it('keeps its distance, spends no skill out of reach and lets basics come between', () => {
    const { view, foe } = stage();
    foe.z = 20;
    const mind = new RivalMind(RIVAL_SKILL.middle, ARTS, 3, seeded(3));
    let presses = 0;
    for (let i = 0; i < 300; i++) if (mind.think(view, DT).press === 'sunder') presses++;
    expect(presses).toBe(0);
    expect(mind.intent.moveZ).toBeGreaterThan(0.5);
    foe.z = 3;
    let basics = 0;
    for (let i = 0; i < 600; i++) {
      const w = mind.think(view, DT);
      if (w.press === 'sunder') presses++;
      if (w.basic) basics++;
    }
    expect(presses).toBeGreaterThan(3);
    expect(presses).toBeLessThan(20);
    expect(basics).toBeGreaterThan(presses);
  });
});

describe('a duel (#82)', () => {
  const left = { player: 1, rival: 1 };
  const fight = (duel: Duel): void => {
    while (duel.phase !== 'fight') duel.step(0.1, left);
  };
  it('is best of three', () => {
    const duel = new Duel();
    fight(duel);
    duel.fell('rival');
    // The fallen cannot fall again.
    duel.fell('rival');
    expect(duel.wins).toEqual({ player: 1, rival: 0 });
    fight(duel);
    expect(duel.round).toBe(2);
    duel.fell('player');
    fight(duel);
    duel.fell('player');
    let last = duel.step(0, left);
    for (let i = 0; i < 100 && last !== 'over'; i++) last = duel.step(0.1, left);
    expect(last).toBe('over');
    expect(duel.winner).toBe('rival');
    expect(duel.rounds).toEqual(['player', 'rival', 'rival']);
  });
  it('gives a round without an end to whoever has more health', () => {
    const duel = new Duel();
    fight(duel);
    duel.step(ROUNDS.longest + 1, { player: 0.4, rival: 0.6 });
    expect(duel.wins.rival).toBe(1);
  });
  it('writes every blow under the skill it belongs to, and the shares add up', () => {
    const { player } = new Duel().ledgers;
    player.cast('tide4');
    player.hit('tidal3', 30);
    player.hit('basic', 10);
    player.hit('skyspear', 60);
    player.hit('burning', 20, false);
    const rows = player.rows();
    expect(rows.map((r) => r.art)).toEqual(['skybolt', 'tide4', 'burning', 'bolt']);
    expect(rows[1]).toMatchObject({ casts: 1, hits: 1, damage: 30 });
    expect(rows.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(1);
    expect(player.damage).toBe(120);
  });
  it('has a name for every skill of the playstyles', () => {
    for (const style of [...PLAYSTYLES, ...PAIRS]) for (const art of style.skills) expect(artName(artOf(art))).toBe(SPELLS[art].name);
  });
});
