import { releaseAfter } from '../src/game/builds';
import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ABILITIES } from '../src/combat/AbilityRegistry';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { COVER, CoverField, bastionArc } from '../src/combat/elements/CoverField';
import { buildBoulder, buildPillar, buildRidge } from '../src/combat/elements/coverMesh';
import { attackOf, powerOf } from '../src/combat/elements/table';
import { STONE, boulderOf, boulderSeconds, pillarSpec, ridgeSpecs, shardDamage } from '../src/combat/stone';
import { isTravelSpell } from '../src/game/aimPath';
import { AIM_SHAPES, SKILL_RANGE, type AimSpell } from '../src/game/aimShapes';
import { WEAPON_FAMILIES, canUse, weaponAllows } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { SLOT_CATEGORY, defaultLoadout, loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import { Pilgrim } from '../src/game/Pilgrim';
import { SKILL_NODES, canUnlockSkill } from '../src/game/skills';

const SET = ['upheaval', 'boulder', 'faultline', 'stonebreaker'] as const;
const flat = (): number => 0;
const rise = (c: CoverField, seconds = 1): void => {
  for (let i = 0; i < seconds * 60; i++) c.update(1 / 60);
};

describe('the Stone set (#101): what it needs', () => {
  it('each has a slot, an aim, a sound, an element and a pose', () => {
    for (const id of SET) {
      expect(SLOT_CATEGORY[id], id).toBe('skill');
      expect(AIM_SHAPES[id as AimSpell], id).toBeTruthy();
      expect(CUES[id], id).toBeTruthy();
      // #110: the greataxe's stone comes up burning.
      expect(attackOf(id)?.element, id).toBe(id === 'faultline' ? 'solar' : 'stone');
      expect(ACTION_ANIMS[id], id).toBeTruthy();
      expect(SPELLS[id].cooldown).toBeGreaterThanOrEqual(6);
      expect(SPELLS[id].cooldown).toBeLessThanOrEqual(14);
    }
    expect(isTravelSpell('boulder')).toBe(true);
    expect(ABILITIES.upheaval && ABILITIES.boulder).toBeTruthy();
  });

  it('magic asks for the element, the blades only for the weapon', () => {
    for (const id of ['upheaval', 'boulder'] as const) {
      expect(canUse(id, { family: 'staff', attunement: ['stone'] }).ok).toBe(true);
      expect(canUse(id, { family: 'staff', attunement: ['solar'] }).ok).toBe(false);
      expect(SKILL_NODES.some((n) => n.id === id)).toBe(true);
      expect(canUnlockSkill(id, new Set(['well', 'bastion']), 1).ok).toBe(true);
      expect(canUnlockSkill(id, new Set(['well']), 1).ok).toBe(false);
    }
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('faultline', f))).toEqual(['greataxe']);
    expect(WEAPON_FAMILIES.filter((f) => weaponAllows('stonebreaker', f))).toEqual(['longsword']);
    expect(new Pilgrim(null, 'greataxe', 'seraphine', false).abilityUnlocked('faultline')).toBe(true);
  });

  it('opens the greataxe’s bar; an untouched older bar takes it, a changed one stays', () => {
    expect(defaultLoadout('greataxe')).toContain('faultline');
    const old: (string | null)[] = ['cleave', 'moonfang', 'parry', null, null, null, null, 'corona', null, null];
    expect(loadoutFor('greataxe', old)).toEqual(defaultLoadout('greataxe'));
    const mine: LoadoutSlot[] = ['moonfang', 'faultline', null, null, null, null, 'parry', 'corona', null, null];
    // #221: the parry went with the shield.
    expect(loadoutFor('greataxe', mine)).toEqual(mine.map((art) => (art === 'parry' ? 'unbowed' : art)));
  });

  it('the blow comes when the pose says so', () => {
    expect(ACTION_ANIMS.faultline.windup).toBe(STONE.faultline.windup);
    expect(ACTION_ANIMS.stonebreaker.windup).toBe(STONE.stonebreaker.windup);
    expect(ACTION_ANIMS.boulder.windup).toBe(STONE.boulder.windup);
  });
});

describe('the rules', () => {
  it('a boulder out of a wall is bigger, hits harder and has more force', () => {
    const plain = boulderOf(false);
    const block = boulderOf(true);
    expect(block.size).toBeGreaterThan(plain.size);
    expect(block.damage).toBeGreaterThan(plain.damage);
    const a = attackOf('boulder')!;
    expect(powerOf(a, block.charge)).toBeGreaterThan(powerOf(a, plain.charge));
    // Plain, it already breaks a block of Bastion.
    expect(powerOf(a, 0)).toBeGreaterThan(COVER.stone.hp);
    expect(boulderSeconds(1)).toBe(STONE.boulder.least);
    expect(boulderSeconds(SKILL_RANGE.boulder.short)).toBeLessThan(1.2);
  });

  it('shards grow with the blocks broken, up to a cap; none without stone', () => {
    expect(shardDamage(0)).toBe(0);
    expect(shardDamage(2)).toBeGreaterThan(shardDamage(1));
    expect(shardDamage(50)).toBe(STONE.stonebreaker.most);
  });

  it('the ridge runs straight ahead, clear of the feet, as far as the split got, and rises in order', () => {
    const f = STONE.faultline;
    const all = ridgeSpecs(3, 4, 0, f.length, COVER.ripple);
    expect(all.length).toBeLessThanOrEqual(COVER.maxSegments);
    expect(all).toHaveLength(f.blocks);
    for (const [i, s] of all.entries()) {
      expect(Math.abs(s.x - 3)).toBeLessThan(0.3);
      expect(s.z - s.halfWidth).toBeGreaterThan(4 + 1.5);
      expect(s.z + s.halfWidth).toBeLessThan(4 + f.length + 0.4);
      if (i > 0) expect(s.order).toBeGreaterThan(all[i - 1].order);
    }
    const short = ridgeSpecs(0, 0, 0, 5, COVER.ripple);
    expect(short.length).toBeLessThan(f.blocks);
    expect(Math.max(...short.map((s) => s.z + s.halfWidth))).toBeLessThan(5.4);
    expect(ridgeSpecs(0, 0, 0, 2.4, COVER.ripple)).toHaveLength(0);
  });

  it('a pillar stands on its own strength and falls apart when its time is up', () => {
    const c = new CoverField();
    const loud: boolean[] = [];
    c.onBreak = (_c, _s, _x, _z, _p, quiet) => loud.push(!quiet);
    const pillar = c.raise('stone', [pillarSpec(0, 5, 0)], 0, 'dawn', flat, { look: 'pillar', hp: STONE.upheaval.hp, life: 2, crumbles: true })!;
    rise(c);
    expect(pillar.segments[0]).toMatchObject({ look: 'pillar', hp: STONE.upheaval.hp, rise: 1 });
    // A plain Boulder does not take it down; a second one does.
    c.strike(pillar, pillar.segments[0], 7, 'stone', 0, 0);
    expect(pillar.standing).toBe(1);
    rise(c, 1.2);
    expect(c.activeCount).toBe(0);
    expect(loud).toEqual([true]);
  });

  it('Upheaval lifts the near blocks of a wall, whole again, without letting them drop first', () => {
    const c = new CoverField();
    let lifted = 0;
    c.onLift = () => lifted++;
    const wall = c.raise('stone', bastionArc(0, 5, 0, 1), 0, 'dawn', flat)!;
    rise(c, 10);
    const mid = wall.segments[3];
    c.strike(wall, mid, 4, 'aether', 0, 0);
    const before = wall.segments.slice(0, wall.used).map((s) => s.height * s.rise);
    expect(c.near(0, 5, 0.7)).toBe(wall);
    expect(c.near(0, 9, 0.7)).toBeNull();
    const n = c.lift(wall, 0, 5, STONE.upheaval.wall, STONE.upheaval.lift, STONE.upheaval.tallest);
    expect(n).toBeGreaterThan(2);
    expect(lifted).toBe(1);
    expect(mid.hp).toBe(COVER.stone.hp);
    expect(wall.life).toBe(COVER.stone.life);
    for (let i = 0; i < wall.used; i++) expect(wall.segments[i].height * wall.segments[i].rise).toBeCloseTo(before[i], 5);
    rise(c);
    expect(mid.height).toBeCloseTo(before[3] + STONE.upheaval.lift, 5);
    for (let i = 0; i < 6; i++) c.lift(wall, 0, 5, 20, STONE.upheaval.lift, STONE.upheaval.tallest);
    expect(Math.max(...wall.segments.slice(0, wall.used).map((s) => s.height))).toBeLessThanOrEqual(STONE.upheaval.tallest);
  });

  it('the pillar’s top is level and carries feet; every shape is modest', () => {
    const pillar = buildPillar();
    const p = pillar.getAttribute('position');
    let high = 0;
    for (let i = 0; i < p.count; i++) high = Math.max(high, p.getY(i));
    expect(high).toBeCloseTo(1, 1);
    for (const g of [pillar, buildRidge(), buildBoulder()]) {
      expect(g.getAttribute('position').count / 3).toBeLessThan(700);
      g.dispose();
    }
  });
});

describe('a rock in slow hands', () => {
  it('stays up until the staff, slower than the rest, lets go', () => {
    expect(releaseAfter('staff', 'boulder', STONE.boulder.windup)).toBeGreaterThan(STONE.boulder.windup + 0.1);
    expect(releaseAfter('wand', 'boulder', STONE.boulder.windup)).toBeLessThan(STONE.boulder.windup);
    expect(releaseAfter('spear', 'boulder', STONE.boulder.windup)).toBe(STONE.boulder.windup);
  });
});
