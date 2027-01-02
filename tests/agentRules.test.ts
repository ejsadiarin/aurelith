import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the rules for agents', () => {
  it('are the same for every agent: AGENTS.md is CLAUDE.md', () => {
    expect(readFileSync('AGENTS.md', 'utf8')).toBe(readFileSync('CLAUDE.md', 'utf8'));
  });
});
