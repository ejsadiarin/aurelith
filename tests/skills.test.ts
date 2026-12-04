import { describe, expect, it } from 'vitest';
import { canUnlockSkill, skillById, SKILL_NODES } from '../src/game/skills';
import type { SkillId } from '../src/game/types';

describe('constellation unlock rules', () => {
  it('requires the prerequisite node', () => {
    const result = canUnlockSkill('crit', new Set<SkillId>(), 5);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain(skillById('crit').requires
      ? skillById(skillById('crit').requires as SkillId).name
      : '');
  });

  it('requires enough starlight', () => {
    const result = canUnlockSkill('ember', new Set<SkillId>(), 0);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('Starlight');
  });

  it('allows a satisfied unlock and rejects duplicates', () => {
    const unlocked = new Set<SkillId>();
    expect(canUnlockSkill('ember', unlocked, 1).ok).toBe(true);
    unlocked.add('ember');
    const duplicate = canUnlockSkill('ember', unlocked, 10);
    expect(duplicate.ok).toBe(false);
    expect(duplicate.reason).toContain('Already');
  });

  it('has a valid prerequisite graph and unique ids', () => {
    const ids = new Set(SKILL_NODES.map((node) => node.id));
    expect(ids.size).toBe(SKILL_NODES.length);
    for (const node of SKILL_NODES) {
      if (node.requires) expect(ids.has(node.requires)).toBe(true);
    }
  });
});
