import { describe, expect, it } from 'vitest';
import { isSoftware, whereToTurnItOn } from '../src/core/gpu';

/** #217: who draws without a graphics card is told so, and nobody else. */
describe('drawing without the graphics card', () => {
  it('knows it by the driver', () => {
    for (const name of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Mesa llvmpipe (LLVM 17.0.6, 256 bits)',
      // Firefox 159 without a card; it rounds every name off.
      'llvmpipe, or similar',
    ]) expect(isSoftware(name), name).toBe(true);
    for (const name of [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'NVIDIA GeForce GTX 980, or similar',
      // Firefox that hides what it runs on (resistFingerprinting): it cannot be known, so nothing is said.
      'Mozilla',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
    ]) expect(isSoftware(name), name).toBe(false);
  });

  it('names the switch of the browser in use', () => {
    expect(whereToTurnItOn('Mozilla/5.0 Chrome/143.0 Safari/537.36').settings).toBe('chrome://settings/system');
    expect(whereToTurnItOn('Mozilla/5.0 Chrome/143.0 Safari/537.36 Edg/143.0').settings).toBe('edge://settings/system');
    expect(whereToTurnItOn('Mozilla/5.0 Gecko/20100101 Firefox/145.0').settings).toBe('about:preferences#general');
  });
});
