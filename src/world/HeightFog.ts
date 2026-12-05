import * as THREE from 'three';
import { SUN_DIR } from './palette';

/**
 * Height + distance fog (#19), patched into three's fog chunks so every
 * material (built-in and the custom water/cloth shaders) gets it.
 *
 * - Distance: the scene's `FogExp2` density, as before.
 * - Height: exponential ground fog integrated along the view ray (thick in
 *   the hollows, thin on the ridges and in the sky above the crags).
 * - Colour: the fog colour leans warm gold toward the sun and blue-lavender
 *   in the shadowed distance away from it (ART_BIBLE palette).
 *
 * World position comes from the view-space position (`mvPosition`) and the
 * camera: world = cameraPosition + transpose(mat3(viewMatrix)) · view.
 */

/** Height fog: base height (m), falloff per metre, density at the base. */
export const HEIGHT_FOG = { base: 1.5, falloff: 0.075, density: 0.0011 };

const sun = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
const f = (v: number): string => v.toFixed(5);

let installed = false;

export function installHeightFog(): void {
  if (installed) return;
  installed = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogView;
#endif
`;
  chunks.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogView = mvPosition.xyz;
#endif
`;
  chunks.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogView;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;
  chunks.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    vec3 fogRay = vFogView * mat3(viewMatrix);
    float fogDist = length(vFogView);
    float distanceFog = 1.0 - exp(- fogDensity * fogDensity * fogDist * fogDist);
    float fogH0 = cameraPosition.y - ${f(HEIGHT_FOG.base)};
    float fogDy = fogRay.y;
    float fogK = ${f(HEIGHT_FOG.falloff)};
    float fogMean = abs(fogDy) > 0.05
      ? (exp(- fogK * fogH0) - exp(- fogK * (fogH0 + fogDy))) / (fogK * fogDy)
      : exp(- fogK * fogH0);
    float heightFog = 1.0 - exp(- ${f(HEIGHT_FOG.density)} * fogDist * clamp(fogMean, 0.0, 4.0));
    float fogFactor = 1.0 - (1.0 - distanceFog) * (1.0 - heightFog);
    vec2 fogFlat = fogRay.xz / max(length(fogRay.xz), 1e-4);
    float sunward = dot(fogFlat, vec2(${f(sun.x)}, ${f(sun.y)})) * 0.5 + 0.5;
    vec3 fogTint = mix(vec3(0.84, 0.86, 1.06), vec3(1.1, 0.98, 0.84), smoothstep(0.15, 0.95, sunward));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * fogTint, fogFactor);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif
#endif
`;
}
