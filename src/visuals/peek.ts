import * as THREE from 'three';

/**
 * #178: whoever stands between the camera and the hero is seen through. The camera is the player's and never
 * turns away by itself, so a body in the way opens instead: a soft oval round the hero, a fine grid of pixels
 * (no blending, no second program, no sorting). One uniform for every body, so a boss does it as a husk does.
 */
const uniforms = {
  /** Centre in pixels, half width and half height. */
  uPeek: { value: new THREE.Vector4(0, 0, 1, 1) },
  /** Bodies nearer the lens than this are opened, m; 0 = nobody. */
  uPeekDepth: { value: 0 },
};

/** How far in front of the hero a body has to be, m: in a clinch nobody opens. */
const CLEAR = 0.7;

export const PEEK_PARS = /* glsl */ `
uniform vec4 uPeek;
uniform float uPeekDepth;
// Bayer 4x4, 0 to 1.
float peekTwo(vec2 p) { p = floor(p); return fract(p.x * 0.5 + p.y * p.y * 0.75); }
float peekGrid(vec2 p) { return peekTwo(p * 0.5) * 0.25 + peekTwo(p) + 0.03; }
`;

/** Late in a shader: a pixel thrown away early leaves its neighbours without slopes. */
export const PEEK_CUT = /* glsl */ `
  {
    float nearer = uPeekDepth - 1.0 / gl_FragCoord.w;
    if (uPeekDepth > 0.0 && nearer > 0.0) {
      float away = length((gl_FragCoord.xy - uPeek.xy) / uPeek.zw);
      float open = (1.0 - smoothstep(0.62, 1.0, away)) * smoothstep(0.0, 0.4, nearer) * 0.86;
      if (peekGrid(gl_FragCoord.xy) < open) discard;
    }
  }
`;

/** Point a material's uniforms at the shared ones. */
export function sharePeek(own: Record<string, THREE.IUniform>): void {
  Object.assign(own, uniforms);
}

/** For a built-in material. Chains after an existing patch. */
export function withPeek<T extends THREE.Material>(material: T): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    sharePeek(shader.uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PEEK_PARS}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${PEEK_CUT}`);
  };
  material.customProgramCacheKey = () => `${key}|peek`;
  return material;
}

const _mid = new THREE.Vector3();
const _size = new THREE.Vector2();

/** Once a frame, with the camera where it will draw from. `feet` null: nobody is opened (title, arrivals, films). */
export function aimPeek(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, feet: THREE.Vector3 | null): void {
  uniforms.uPeekDepth.value = 0;
  if (!feet) return;
  camera.updateMatrixWorld();
  _mid.copy(feet).y += 0.95;
  _mid.applyMatrix4(camera.matrixWorldInverse);
  const depth = -_mid.z;
  if (depth < 1.5) return;
  _mid.applyMatrix4(camera.projectionMatrix);
  renderer.getDrawingBufferSize(_size);
  const metre = (_size.y * camera.projectionMatrix.elements[5]) / (2 * depth);
  uniforms.uPeek.value.set((_mid.x * 0.5 + 0.5) * _size.x, (_mid.y * 0.5 + 0.5) * _size.y, metre * 1.15, metre * 1.55);
  uniforms.uPeekDepth.value = depth - CLEAR;
}

/** Debug: what the lens opens for now. */
export function peekState(): { depth: number; oval: number[] } {
  return { depth: uniforms.uPeekDepth.value, oval: uniforms.uPeek.value.toArray() };
}
