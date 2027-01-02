import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { GATES, selectGates } from '../scripts/lib/gateMap';

const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;
const ids = (files: string[], all = false): string[] => selectGates(files, scripts, all).gates.map((g) => g.id);

describe('gate selection (npm run gates)', () => {
  it('every gate names a real npm script', () => {
    for (const g of GATES) expect(scripts[g.script], g.id).toBeTruthy();
  });

  it('every trigger is a file that exists', () => {
    for (const g of GATES) for (const t of g.triggers) expect(existsSync(t), `${g.id}: ${t}`).toBe(true);
  });

  it('docs-only changes need no browser', () => {
    expect(ids(['docs/PROGRESS.md', 'README.md', 'docs/shots/25/a.jpg'])).toEqual(['lint', 'build', 'test']);
  });

  it('a leaf change runs build, test, smoke and its own checks only', () => {
    expect(ids(['src/audio/cues.ts'])).toEqual(['lint', 'build', 'test', 'smoke', 'audio']);
    expect(ids(['src/world/voxel/shapes.ts'])).toEqual(['lint', 'build', 'test', 'smoke', 'climb', 'voxel', 'perf']);
  });

  it("a hero's new model runs what looks at how they move and hold things", () => {
    expect(ids(['public/assets/models/vrm/seraphine.vrm'])).toEqual(expect.arrayContaining(['vrm', 'motion', 'run', 'loco', 'hand', 'emotes', 'outfits']));
  });

  it("a check's own script triggers it", () => {
    expect(ids(['scripts/combat-check.ts'])).toEqual(['lint', 'build', 'test', 'smoke', 'combat']);
  });

  it('the game core runs the gameplay set, not the world tours', () => {
    const got = ids(['src/core/GameBase.ts']);
    expect(got).toEqual(expect.arrayContaining(['smoke', 'combat', 'aim', 'arts', 'input', 'loco']));
    expect(got).not.toContain('perf');
    expect(got).not.toContain('village');
  });

  it('build infrastructure and --all run everything', () => {
    expect(ids(['package.json'])).toHaveLength(GATES.length);
    expect(ids(['scripts/lib/harness.ts'])).toHaveLength(GATES.length);
    expect(ids([], true)).toHaveLength(GATES.length);
  });

  it('the #25 change set picks the arts, combat and audio checks', () => {
    const got = ids(['src/core/AnimeArts.ts', 'src/audio/cues.ts', 'src/combat/FeedbackDirector.ts', 'src/core/Game.ts']);
    expect(got).toEqual(expect.arrayContaining(['arts', 'combat', 'audio', 'vfx']));
  });
});
