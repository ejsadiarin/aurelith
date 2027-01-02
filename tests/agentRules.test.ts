import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the rules for agents', () => {
  it('have one text: CLAUDE.md loads AGENTS.md and holds only what Claude Code alone needs', () => {
    const claude = readFileSync('CLAUDE.md', 'utf8');
    expect(claude.split('\n')[0]).toBe('@AGENTS.md');
    // A second copy of the rules would grow apart from the first.
    const rules = new Set(readFileSync('AGENTS.md', 'utf8').split('\n').filter((line) => line.length > 60));
    expect(claude.split('\n').filter((line) => rules.has(line))).toEqual([]);
  });
});
