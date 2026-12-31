import * as THREE from 'three';
import { Effect } from 'postprocessing';
import { mood } from '../world/anime/moods';

const FRAGMENT = /* glsl */ `
uniform float uNight;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  if (uNight > 0.01) {
    float grey = dot(c, vec3(0.3, 0.59, 0.11));
    float most = max(c.b, 1e-3);
    // Dark and plainly blue: roofs, sky, walls in the shade. Turquoise water, northern lights and bright spells are not.
    float blue = smoothstep(0.35, 0.75, (c.b - c.r) / most) * smoothstep(0.64, 0.5, c.g / most) * smoothstep(0.42, 0.26, grey);
    c = mix(c, grey * vec3(0.84, 0.98, 1.54), 0.45 * blue * uNight);
  }
  outputColor = vec4(c, inputColor.a);
}`;

/**
 * The night in grey-blue instead of ultramarine, as bright as before, so that lamps stand out (#274, measured on the night reference).
 * After tone mapping and grade: tone mapping takes the last red out of a deep blue, so nothing before it can do this.
 */
export class NightGrade extends Effect {
  constructor() {
    super('NightGrade', FRAGMENT, { uniforms: new Map([['uNight', new THREE.Uniform(0)]]) });
    this.inputColorSpace = THREE.SRGBColorSpace;
    this.outputColorSpace = THREE.SRGBColorSpace;
  }

  override update(): void {
    this.uniforms.get('uNight')!.value = mood.shares[3];
  }
}
