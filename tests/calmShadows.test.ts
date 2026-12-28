import { ShaderChunk } from 'three';
import { describe, expect, it } from 'vitest';
import { calmShadows } from '../src/world/anime/light';

describe('shadows without grain (#238)', () => {
  it("finds three's filter and takes its noise out", () => {
    const made = calmShadows(ShaderChunk.shadowmap_pars_fragment);
    const body = made.slice(made.indexOf('float getShadow( sampler2DShadow'), made.indexOf('SHADOWMAP_TYPE_VSM'));
    expect(body).toContain('/ 144.0');
    expect(body).not.toContain('interleavedGradientNoise');
    expect(body.split('{').length).toBe(body.split('}').length);
  });
});
