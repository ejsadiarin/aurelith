import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ABILITIES } from '../src/combat/AbilityRegistry';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { SurfaceField } from '../src/combat/elements/SurfaceField';
import { attackOf } from '../src/combat/elements/table';
import { TEMPEST, Wildfire, cloudPick, cycloneArt, leapsOn, liftSpeed, nextLeap, takeOn, type FireGround, type TempestId } from '../src/combat/tempest';
import { AIM_SHAPES } from '../src/game/aimShapes';
import { WEAPON_FAMILIES, canUse } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { SLOT_CATEGORY, defaultLoadout } from '../src/game/loadout';
import { SKILL_NODES, canUnlockSkill } from '../src/game/skills';
import type { SkillId } from '../src/game/types';

const SET: Record<TempestId, ['storm' | 'gale' | 'solar', SkillId]> = { chainbolt: ['storm', 'thunder'], stormcloud: ['storm', 'thunder'], cyclone: ['gale', 'rasengan'], updraft: ['gale', 'rasengan'], wildfire: ['solar', 'lance'] };
const seeded = (seed: number) => (): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const by = { owner: 0, team: 'dawn' as const, burn: 1 };

describe('Storm, Gale and Solar magic (#101): what it needs', () => {
  it('each has a slot, an aim, a sound, an element, a pose, a node, and is on no default bar', () => {
    for (const [id, [element, after]] of Object.entries(SET) as Array<[TempestId, ['storm' | 'gale' | 'solar', SkillId]]>) {
      expect(SLOT_CATEGORY[id], id).toBe('skill');
      expect(AIM_SHAPES[id], id).toBeTruthy();
      expect(CUES[id], id).toBeTruthy();
      expect(ABILITIES[id], id).toBeTruthy();
      expect(ACTION_ANIMS[id].layer, id).toBe('full');
      expect(attackOf(id)?.element, id).toBe(element);
      expect(canUse(id, { family: 'staff', attunement: [element] }).ok, id).toBe(true);
      expect(canUse(id, { family: 'staff', attunement: ['stone'] }).ok, id).toBe(false);
      expect(SKILL_NODES.find((n) => n.id === id)?.requires, id).toBe(after);
      expect(canUnlockSkill(id, new Set([after]), 1).ok, id).toBe(true);
      expect(SPELLS[id].requiresSkill, id).toBe(id);
      for (const family of WEAPON_FAMILIES) expect(defaultLoadout(family)).not.toContain(id);
    }
  });
});

describe('Chain Lightning', () => {
  it('leaps to the nearest within 6 m, 11 m out of water, and never twice to the same', () => {
    const all = [{ x: 5, z: 0, wet: false }, { x: 0, z: 9, wet: false }];
    expect(nextLeap({ x: 0, z: 0, wet: false }, all, new Set())).toBe(0);
    expect(nextLeap({ x: 0, z: 0, wet: false }, all, new Set([0]))).toBe(-1);
    expect(nextLeap({ x: 0, z: 0, wet: true }, all, new Set([0]))).toBe(1);
  });
  it('prefers a soaked target a little further off; each soaked one buys another leap, up to eight', () => {
    expect(nextLeap({ x: 0, z: 0, wet: false }, [{ x: 3, z: 0, wet: false }, { x: 0, z: 5, wet: true }], new Set())).toBe(1);
    expect(leapsOn(3, 0)).toBe(true);
    expect(leapsOn(4, 0)).toBe(false);
    expect(leapsOn(4, 2)).toBe(true);
    expect(leapsOn(8, 8)).toBe(false);
  });
});

describe('Storm Cloud', () => {
  it('strikes the fastest; who stands still is spared unless soaked', () => {
    expect(cloudPick([{ speed: 0, wet: false }, { speed: 0.3, wet: false }])).toBe(-1);
    expect(cloudPick([{ speed: 2, wet: false }, { speed: 5, wet: false }])).toBe(1);
    expect(cloudPick([{ speed: 0, wet: true }, { speed: 0, wet: false }])).toBe(0);
  });
});

describe('a column of wind', () => {
  const g = (burning: number, wet: number, fuel: number) => ({ burning, wet, fuel });
  it('takes on fire, water or dust; fire and water together end in steam', () => {
    expect(takeOn('air', g(0, 0, 1)).load).toBe('air');
    expect(takeOn('air', g(0, 0, 0)).load).toBe('dust');
    expect(takeOn('dust', g(1, 0, 0)).load).toBe('fire');
    expect(takeOn('air', g(0, 1, 1)).load).toBe('water');
    expect(takeOn('fire', g(0, 0, 0)).load).toBe('fire');
    expect(takeOn('fire', g(0, 1, 0))).toEqual({ load: 'air', steam: true });
    expect(takeOn('water', g(1, 0, 0))).toEqual({ load: 'air', steam: true });
    expect([cycloneArt('dust'), cycloneArt('fire'), cycloneArt('water')].map((a) => attackOf(a)?.element)).toEqual(['gale', 'solar', 'tide']);
  });
  it('lifts to its top and holds there', () => {
    let h = 0;
    for (let i = 0; i < 240; i++) h += liftSpeed(h, 8.5, 9.5) / 60;
    expect(h).toBeGreaterThan(8.3);
    expect(h).toBeLessThanOrEqual(8.5);
  });
});

describe('Wildfire', () => {
  const meadow: FireGround = { fuel: () => 1, open: () => true, burning: () => true };
  const run = (ground: FireGround, seconds: number, each?: (f: Wildfire, t: number) => void): { fire: Wildfire; lit: Array<[number, number]> } => {
    const fire = new Wildfire(0, 0, TEMPEST.wildfire.radius, seeded(7));
    const lit: Array<[number, number]> = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      each?.(fire, t);
      fire.step(1 / 60, ground, (x, z) => lit.push([x, z]));
    }
    return { fire, lit };
  };
  it('spreads over grass by itself, and always ends: at its cap or its time', () => {
    expect(run(meadow, 3).lit.length).toBeGreaterThan(12);
    const { fire } = run(meadow, TEMPEST.wildfire.life + 0.1);
    expect(fire.done).toBe(true);
    expect(fire.area).toBeLessThanOrEqual(TEMPEST.wildfire.most);
    const wild = run(meadow, 20, (f) => f.blow(1, 0));
    expect(wild.fire.area).toBeLessThanOrEqual(TEMPEST.wildfire.most);
  });
  it('bare ground, water and stone stop it; so does putting it out', () => {
    expect(run({ ...meadow, fuel: () => 0 }, 6).lit).toHaveLength(0);
    expect(run({ ...meadow, open: (x) => x < 3 }, 12).lit.every(([x]) => x < 3)).toBe(true);
    const out = run({ ...meadow, burning: () => false }, 3);
    expect(out.lit).toHaveLength(0);
    expect(out.fire.done).toBe(true);
  });
  it('runs before the wind, further than it creeps', () => {
    const calm = Math.max(...run(meadow, 2).lit.map(([x]) => x));
    const blown = run(meadow, 2, (f, t) => t < 0.02 && f.blow(1, 0)).lit;
    expect(Math.max(...blown.map(([x]) => x))).toBeGreaterThan(calm + 2);
    expect(Math.min(...blown.map(([x]) => x))).toBeGreaterThan(-3);
  });
});

describe('a pool', () => {
  it('is all the wet ground joined to a point, and no other', () => {
    const f = new SurfaceField({ fuel: () => 1, water: () => 0 });
    f.paint('tide', 0, 0, 3, 1, by);
    f.paint('tide', 5, 0, 3, 1, by);
    f.paint('tide', 20, 0, 3, 1, by);
    const out = new Float32Array(520);
    const n = f.pool(0, 0, out);
    expect(n).toBeGreaterThan(40);
    expect(Math.max(...Array.from({ length: n }, (_, i) => out[i * 2]))).toBeLessThan(9);
    expect(f.pool(0, 12, out)).toBe(0);
    expect(new SurfaceField({ fuel: () => 1, water: () => 1 }).pool(0, 0, out)).toBe(260);
  });
});
