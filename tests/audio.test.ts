import { describe, expect, it } from 'vitest';
import { CUES, CUE_IDS, SAMPLE_FAMILIES, footSurface, pickIndex, resolveCue, vary } from '../src/audio/cues';
import { airCutoff, distanceGain, stereoSide } from '../src/audio/spatial';
import { TIDAL_FORMS } from '../src/game/content';
import type { SpellId } from '../src/game/types';

const SPELLS: SpellId[] = ['bolt', 'starfall', 'nova', 'beam', 'mend', 'step', 'zoltraak', 'purple', 'rasengan', 'breath', 'cleave', 'thunder', 'ward'];

describe('audio cues (#17)', () => {
  it('every ability has a unique cue with release and impact layers', () => {
    const ids = [...SPELLS, ...TIDAL_FORMS.map((_, i) => `tidal:${i}`), 'basic:mage', 'basic:warrior', 'basic:ranger', 'zoltraak_charged', 'honoikazuchi'];
    for (const id of ids) {
      const cue = CUES[id];
      expect(cue, id).toBeDefined();
      expect(cue.release.samples?.length || cue.release.synth?.length, `${id} release`).toBeTruthy();
      expect(cue.impact?.samples?.length || cue.impact?.synth?.length, `${id} impact`).toBeTruthy();
    }
    // Unique: no two abilities share the same cue object.
    expect(new Set(ids.map((id) => CUES[id])).size).toBe(ids.length);
  });

  it('charge arts have rising charge loops', () => {
    for (const id of ['rasengan', 'zoltraak', 'thunder']) {
      const c = CUES[id].charge;
      expect(c, id).toBeDefined();
      expect(c!.f1).toBeGreaterThan(c!.f0);
    }
  });

  it('every sample a cue names is shipped', () => {
    for (const id of CUE_IDS) {
      const cue = CUES[id];
      for (const layer of [cue.release, cue.impact, cue.tail]) {
        for (const s of layer?.samples ?? []) expect(SAMPLE_FAMILIES[s.family], `${id} → ${s.family}`).toBeGreaterThan(0);
      }
    }
  });

  it('resolves sources to cues', () => {
    expect(resolveCue('basic', 'warrior')).toBe('basic:warrior');
    expect(resolveCue('tidal3', 'mage')).toBe('tidal:3');
    expect(resolveCue('tidal:10', 'mage')).toBe('tidal:10');
    expect(resolveCue('zoltraak', 'mage', 0.2)).toBe('zoltraak');
    expect(resolveCue('zoltraak', 'mage', 0.8)).toBe('zoltraak_charged');
    expect(resolveCue('thunder', 'mage', 1)).toBe('honoikazuchi');
    expect(resolveCue('purple', 'mage')).toBe('purple');
    expect(resolveCue('nonsense', 'mage')).toBeNull();
  });

  it('varies pitch within ±4 % and never repeats a sample twice in a row', () => {
    for (let i = 0; i < 200; i++) {
      const v = vary(Math.random);
      expect(v.rate).toBeGreaterThanOrEqual(0.96);
      expect(v.rate).toBeLessThanOrEqual(1.04);
    }
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const n = pickIndex('punch', Math.random, last);
      expect(n).not.toBe(last);
      last = n;
    }
  });

  it('cataclysm cues are the signature arts', () => {
    expect(CUES.purple.weight).toBe('cataclysm');
    expect(CUES.honoikazuchi.weight).toBe('cataclysm');
  });
});

describe('spatial audio (#17)', () => {
  const at = { x: 0, y: 2, z: 10 };
  const fwd = { x: 0, y: 0, z: -1 };
  const up = { x: 0, y: 1, z: 0 };

  it('an enemy to the listener’s left is heard on the left', () => {
    expect(stereoSide(at, fwd, up, { x: -6, y: 2, z: 6 })).toBeLessThan(-0.5);
    expect(stereoSide(at, fwd, up, { x: 6, y: 2, z: 6 })).toBeGreaterThan(0.5);
    expect(Math.abs(stereoSide(at, fwd, up, { x: 0, y: 2, z: 0 }))).toBeLessThan(1e-6);
  });

  it('turning the camera turns the stage', () => {
    // Looking along +x: the right-hand side is +z.
    expect(stereoSide(at, { x: 1, y: 0, z: 0 }, up, { x: 5, y: 2, z: 16 })).toBeGreaterThan(0.5);
  });

  it('distance attenuates and darkens', () => {
    expect(distanceGain(3)).toBe(1);
    expect(distanceGain(60)).toBeLessThan(distanceGain(20));
    expect(airCutoff(0)).toBeGreaterThan(airCutoff(50));
    expect(airCutoff(1000)).toBeGreaterThanOrEqual(1400);
  });
});

describe('footsteps (#17)', () => {
  it('picks the surface from where the hero stands', () => {
    expect(footSurface('halo-fields', false, false)).toBe('grass');
    expect(footSurface('mountains', false, false)).toBe('stone');
    expect(footSurface('emberwick', false, false)).toBe('dirt');
    expect(footSurface('emberwick', true, false)).toBe('wood');
    expect(footSurface('halo-fields', false, true)).toBe('dirt');
  });
});
