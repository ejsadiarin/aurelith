import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/combat/AbilityRegistry';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { attackOf } from '../src/combat/elements/table';
import { CUES } from '../src/audio/cues';
import { SPELLS } from '../src/game/content';
import { AIM_SHAPES, createAimResult, resolveAim, wallPlan, WALL_WIDTH_MAX } from '../src/game/aimShapes';
import { assignArt, DEFAULT_LOADOUT, sanitizeLoadout, SKILL_ARTS } from '../src/game/loadout';
import { migrateSave, Pilgrim, SAVE_VERSION } from '../src/game/Pilgrim';
import { canUnlockSkill, SKILL_NODES } from '../src/game/skills';
import type { SaveData } from '../src/game/types';

const plan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };

describe('Bastion (#77)', () => {
  it('has a spell, a node, an aim shape, an element, a cue and a real pose', () => {
    expect(SPELLS.bastion.requiresSkill).toBe('bastion');
    expect(SKILL_NODES.some((n) => n.id === 'bastion')).toBe(true);
    expect(AIM_SHAPES.bastion.shape.kind).toBe('wall');
    expect(attackOf('bastion')?.element).toBe('stone');
    expect(CUES.bastion).toBeTruthy();
    expect(ACTION_ANIMS[ABILITIES.bastion.anim as keyof typeof ACTION_ANIMS]).toBeTruthy();
  });

  it('joins the skill pool without touching the default slots or old loadouts', () => {
    expect(SKILL_ARTS).toContain('bastion');
    expect(DEFAULT_LOADOUT).not.toContain('bastion');
    const saved = ['moonfang', 'cannon', 'chains', 'gravity', 'nova', 'beam', 'zolring', 'cloister', 'breath', 'corona'];
    expect(sanitizeLoadout(saved)).toEqual(saved);
    expect(assignArt(DEFAULT_LOADOUT, 0, 'bastion')[0]).toBe('bastion');
    expect(assignArt(DEFAULT_LOADOUT, 8, 'bastion')).toEqual([...DEFAULT_LOADOUT]);
  });

  it('a save from before it loads unchanged; one with it round-trips', () => {
    const before = { ...Pilgrim.makeStarterSave(), version: SAVE_VERSION, loadout: [...DEFAULT_LOADOUT] } as SaveData;
    const loaded = new Pilgrim(migrateSave(before), 'mage');
    expect(loaded.loadout).toEqual([...DEFAULT_LOADOUT]);
    expect(loaded.abilityUnlocked('bastion')).toBe(false);
    expect(loaded.cooldowns.bastion).toBe(0);
    const sandbox = new Pilgrim(null, 'mage', 'seraphine', true);
    sandbox.loadout = assignArt(sandbox.loadout, 2, 'bastion');
    const again = new Pilgrim(migrateSave(sandbox.toSave()), 'mage');
    expect(again.loadout[2]).toBe('bastion');
    expect(again.abilityUnlocked('bastion')).toBe(true);
    expect(canUnlockSkill('bastion', new Set(['well']), 1).ok).toBe(true);
  });

  it('a click puts it across the aim, no nearer than arm’s length and no further than its range', () => {
    const shape = AIM_SHAPES.bastion.shape;
    if (shape.kind !== 'wall') throw new Error('shape');
    wallPlan(0, 0, 0, 10, null, plan);
    expect(plan).toMatchObject({ x: 0, z: 10, dirX: 0, dirZ: 1, width: shape.width });
    expect(wallPlan(0, 0, 0, 0.5, null, plan).z).toBeCloseTo(shape.min);
    expect(wallPlan(0, 0, 0, 90, null, plan).z).toBeCloseTo(shape.range);
  });

  it('a drag puts it on the drawn line, facing away from the hero', () => {
    wallPlan(0, 0, 0, 0, { ax: -4, az: 8, bx: 4, bz: 8 }, plan);
    expect(plan.x).toBeCloseTo(0);
    expect(plan.z).toBeCloseTo(8);
    expect(plan.width).toBeCloseTo(8);
    expect(plan.dirZ).toBeCloseTo(1);
    // The same line drawn the other way faces the same way.
    wallPlan(0, 0, 0, 0, { ax: 4, az: 8, bx: -4, bz: 8 }, plan);
    expect(plan.dirZ).toBeCloseTo(1);
    // Too long is cut short; a twitch is a click.
    expect(wallPlan(0, 0, 0, 0, { ax: 0, az: 5, bx: 40, bz: 5 }, plan).width).toBe(WALL_WIDTH_MAX);
    expect(wallPlan(0, 0, 0, 10, { ax: 0, az: 10, bx: 0.5, bz: 10 }, plan).width).toBe(shape0());
  });

  it('the aim resolves to the same middle as the wall', () => {
    const aim = resolveAim('bastion', { heroX: 1, heroZ: 2, facing: 0, cursorX: 9, cursorZ: 40, ratio: 0, novaScale: 1 }, createAimResult());
    wallPlan(1, 2, aim.pointX, aim.pointZ, null, plan);
    expect(plan.x).toBeCloseTo(aim.pointX);
    expect(plan.z).toBeCloseTo(aim.pointZ);
    expect(aim.clamped).toBe(true);
  });
});

function shape0(): number {
  const s = AIM_SHAPES.bastion.shape;
  return s.kind === 'wall' ? s.width : 0;
}
