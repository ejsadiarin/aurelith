import * as THREE from 'three';
import { LAMPS, LAMP_MAX, MOOD, MOOD_SIZE } from './moods';

/**
 * The anime light, patched into three's shader chunks so that every lit world
 * material has it (terrain, houses, cut pieces, rubble) without knowing:
 *
 * - `MeshStandardMaterial`: colour × (coloured shade ↔ sun) with one soft
 *   step, light off the ground from below, lamps, a broad glint and a rim of
 *   sky. A material opts out with `defines.PLAIN_LIGHT`.
 * - fog (all materials): haze that thickens with distance and turns to the
 *   sun's colour toward it, plus low mist.
 *
 * Mirrors `lit` and `air` in assets-src/blender/world/kit.py. Characters keep
 * their own toon shader and only take the haze.
 */
export const MOOD_GLSL = /* glsl */ `
#ifndef MOOD_BLOCK
#define MOOD_BLOCK
uniform vec4 uMood[${MOOD_SIZE}];
uniform vec4 uLamp[${LAMP_MAX * 2}];
#define M_SUN uMood[0].rgb
#define M_GLOW uMood[0].a
#define M_SHADE uMood[1].rgb
#define M_BOUNCE (uMood[2].rgb * uMood[1].a)
#define M_HAZE uMood[3].rgb
#define M_HAZE_SUN uMood[4].rgb
#define M_SUN_DIR uMood[5].xyz
#define M_TIME uMood[6].z
#define M_RAIN uMood[6].x
#define M_WET uMood[11].a
#define M_ZENITH uMood[7].rgb
#define M_STARS uMood[7].a
#define M_SKY uMood[8].rgb
#define M_CIRRUS uMood[8].a
#define M_HORIZON uMood[9].rgb
#define M_AURORA uMood[9].a
#define M_CLOUD_LO uMood[10].rgb
#define M_CLOUDS uMood[10].a
#define M_CLOUD_MID uMood[11].rgb
#define M_CLOUD_HI uMood[12].rgb
#define M_WATER uMood[13].rgb
#define M_WATER_K uMood[13].a
#define M_CAUSTIC uMood[14].x
// Rain by night (0–1): lamps light less far.
#define M_CLOSE uMood[14].w
#define M_ELDER uMood[15]
/** 1 inside the nearest hall one can walk into (shelter.ts), 0 under the open sky. */
float moodRoofed(vec3 p) {
  if (uMood[17].x <= 0.0 || p.y > uMood[17].w) return 0.0;
  vec2 d = p.xz - uMood[16].xy;
  float f = dot(d, uMood[16].zw);
  float side = abs(d.x * uMood[16].w - d.y * uMood[16].z);
  return smoothstep(0.0, 0.6, uMood[17].x - side) * smoothstep(0.0, 1.2, min(uMood[17].z - f, f - uMood[17].y));
}
/** Haze between the eye and a point \`ray\` away (world space): rgb and amount. */
vec4 moodHaze(vec3 ray, float eyeY) {
  float d = length(ray);
  vec3 dir = ray / max(d, 1e-4);
  float toward = pow(max(dot(dir, M_SUN_DIR), 0.0), 5.0);
  float k = 1.0 - exp(-max(d - uMood[4].a, 0.0) * uMood[3].a);
  if (uMood[5].a > 0.0) {
    float y = eyeY + ray.y;
    float low = exp(-max(y, -4.0) * uMood[6].y) * (1.0 - exp(-max(d - 4.0, 0.0) * uMood[5].a));
    k = 1.0 - (1.0 - k) * (1.0 - clamp(low, 0.0, 1.0));
  }
  return vec4(mix(M_HAZE, M_HAZE_SUN, toward * 0.8), min(k, uMood[2].a));
}
/**
 * What a wet face mirrors (#139): the closed sky, and every lamp near drawn out into a long warm streak.
 * \`r\`: the mirrored ray; \`calm\`: 0 wet stone, 1 standing water.
 */
vec3 wetMirror(vec3 p, vec3 r, float calm) {
  vec3 sum = mix(M_HORIZON, M_SKY, smoothstep(0.0, 0.6, r.y)) * 0.8;
  int count = int(uMood[6].w);
  float tight = mix(1.6, 7.0, calm);
  for (int i = 0; i < ${LAMP_MAX}; i++) {
    if (i >= count) break;
    vec3 to = uLamp[i * 2].xyz - p;
    float along = max(dot(to, r), 0.0);
    vec3 off = to - r * along;
    off.y *= 0.32;
    float far_ = length(to) / (uLamp[i * 2].w * 3.0);
    if (far_ > 1.0) continue;
    sum += uLamp[i * 2 + 1].rgb * exp(-dot(off, off) * tight) * (1.0 - far_) * mix(1.1, 1.7, calm);
  }
  return sum;
}
/** Lamps reaching a point. */
vec3 moodLamps(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  int count = int(uMood[6].w);
  float close_ = 1.0 - 0.36 * M_CLOSE;
  for (int i = 0; i < ${LAMP_MAX}; i++) {
    if (i >= count) break;
    vec3 to = uLamp[i * 2].xyz - p;
    float d = length(to);
    float reach = uLamp[i * 2].w * close_;
    if (d > reach) continue;
    float fall = 1.0 - d / reach;
    sum += uLamp[i * 2 + 1].rgb * fall * fall * smoothstep(-0.35, 0.55, dot(n, to / d));
  }
  // Many lamps together stay candlelight.
  return sum / (1.0 + 0.55 * max(sum.r, max(sum.g, sum.b)));
}
#endif
`;

/** Lighting in place of the physical model; writes `reflectedLight.directDiffuse`. */
const ANIME_LIGHTS = /* glsl */ `
#if defined( STANDARD ) && ! defined( PLAIN_LIGHT )
{
  vec3 aN = normal;
  vec3 aV = normalize(vViewPosition);
  vec3 aNw = normalize(aN * mat3(viewMatrix));
  vec3 aVw = aV * mat3(viewMatrix);
  float aSun = 1.0;
  vec3 aL = (viewMatrix * vec4(M_SUN_DIR, 0.0)).xyz;
  float aNdl = dot(aN, aL);
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow aShadow = directionalLightShadows[0];
    if (receiveShadow && aNdl > 0.0) aSun = getShadow(directionalShadowMap[0], aShadow.shadowMapSize, aShadow.shadowIntensity, aShadow.shadowBias, aShadow.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  #ifdef ANIME_SUN
    aSun *= ANIME_SUN;
  #endif
  #ifndef ANIME_EDGE
    #define ANIME_EDGE vec2(0.06, 0.42)
  #endif
  aSun = smoothstep(ANIME_EDGE.x, ANIME_EDGE.y, max(aNdl, 0.0) * aSun);
  vec3 aBase = diffuseColor.rgb;
  float aUp = aNw.y;
  float aWet = M_WET;
  #ifdef ANIME_REACH
    aWet *= ANIME_REACH;
  #endif
  if (aWet > 0.004) aWet *= 1.0 - moodRoofed(cameraPosition - aVw * length(vViewPosition));
  vec3 aSmooth = normalize(nonPerturbedNormal * mat3(viewMatrix));
  if (aWet > 0.004) {
    #ifdef ANIME_THROUGH
      // Leaves and blades go deeper and quieter, the yellow first.
      aBase = mix(aBase, vec3(dot(aBase, vec3(0.3, 0.55, 0.15))), (0.24 + 0.24 * M_CLOSE) * aWet) * mix(vec3(1.0), vec3(0.68, 0.8, 0.86), aWet);
      // Under the lilac light of a wet evening green would turn khaki: it leans to blue instead.
      aBase *= mix(vec3(1.0), vec3(0.72, 1.04, 1.6), aWet * M_RAIN * smoothstep(1.1, 1.35, M_SHADE.r / max(M_SHADE.g, 1e-3)));
    #else
      // By the shape, not the grain: a rough face that is wet has one sheen, no crackle.
      aWet *= smoothstep(-0.2, 0.45, aSmooth.y);
      aBase = mix(aBase, vec3(dot(aBase, vec3(0.3, 0.55, 0.15))), 0.3 * aWet) * mix(vec3(1.0), vec3(0.64, 0.69, 0.77), aWet * step(max(aBase.r, max(aBase.g, aBase.b)), 1.02));
    #endif
  }
  float aOpen = 1.0;
  #ifdef ANIME_OPEN
    aOpen = ANIME_OPEN;
  #endif
  vec3 aShade = M_SHADE;
  #ifdef ANIME_WARM
    // Light runs through petals: a blossom's shade stays rose under a blue sky.
    aShade = mix(aShade, vec3(dot(aShade, vec3(0.3, 0.4, 0.3))) * vec3(1.62, 1.08, 1.42), 0.72 * (ANIME_WARM));
  #endif
  vec3 aLight = mix(aShade * (aUp * 0.16 + 0.84) * aOpen + M_BOUNCE * (0.5 - aUp * 0.5), M_SUN, aSun);
  // Where light turns to shade colour runs warm, as painters do it.
  aLight += vec3(0.16, 0.03, 0.0) * aSun * (1.0 - aSun) * 2.2 * M_SUN;
  #ifdef ANIME_TIPS
    // Blades in the shade: their tips stand in the glow of the sunlit land round them. Not by night.
    aLight += vec3(0.68, 0.54, 0.04) * (ANIME_TIPS) * (1.0 - aSun) * smoothstep(0.35, 0.9, M_SUN.g) * (1.0 - 0.7 * M_RAIN);
  #endif
  vec3 aAt = cameraPosition - aVw * length(vViewPosition);
  aLight += moodLamps(aAt, aNw);
  if (M_ELDER.w > 0.01) {
    // The great tree is lit from within: gold in its crown, spilling on trunk, roots and grass.
    vec3 e = aAt - M_ELDER.xyz;
    e.y *= e.y > 0.0 ? 0.9 : 0.62;
    float d = dot(e, e) / 340.0;
    aLight += vec3(1.5, 0.92, 0.34) * M_ELDER.w * exp(-d * 1.7) * (0.85 + 0.15 * sin(M_TIME * 0.6 + e.x * 0.35));
  }
  #if NUM_POINT_LIGHTS > 0
    IncidentLight aIn;
    #pragma unroll_loop_start
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      getPointLightInfo(pointLights[i], -vViewPosition, aIn);
      aLight += aIn.color * smoothstep(-0.1, 0.6, dot(aN, aIn.direction)) * RECIPROCAL_PI;
    }
    #pragma unroll_loop_end
  #endif
  vec3 aCol = aBase * aLight;
  vec3 aH = normalize(aV + aL);
  float aGloss = 1.0 - roughnessFactor;
  if (metalnessFactor > 0.3) {
    vec3 r = reflect(-aVw, aNw);
    vec3 seen = mix(M_BOUNCE + M_SHADE * 0.35, mix(M_HORIZON, M_SKY, smoothstep(0.0, 0.7, r.y)), smoothstep(-0.25, 0.25, r.y));
    aCol = mix(aCol, aBase * (seen * 1.25 + aLight * 0.35), metalnessFactor * 0.85);
  }
  float aGlint = pow(max(dot(aN, aH), 0.0), mix(18.0, 90.0, aGloss));
  aCol += M_SUN * smoothstep(0.35, 0.6, aGlint) * aSun * max(0.0, aGloss - 0.12) * (0.55 + metalnessFactor);
  float aRim = 1.0 - abs(dot(aN, aV));
  aCol += aBase * M_SKY * smoothstep(0.62, 0.95, aRim) * 0.16;
  if (aWet > 0.004) {
    float aFacing = max(dot(aSmooth, aVw), 0.0);
    #ifdef ANIME_THROUGH
      // Leaves glisten: the sky lies on whichever of them faces it.
      aCol += (M_HORIZON * 0.3 + M_SUN * 0.12) * aWet * smoothstep(0.55, 0.98, dot(normalize(aVw + vec3(0.0, 1.0, 0.0)), aNw)) * 0.55;
    #else
      #ifdef ANIME_POOL
        float aPool = ANIME_POOL;
      #else
        float aPool = 0.0;
      #endif
      float aFar = length(vViewPosition);
      float aFilm = aWet * mix(0.1 + 0.6 * pow(1.0 - aFacing, 3.0), 0.16 + 0.8 * pow(1.0 - aFacing, 3.0), aPool) * smoothstep(0.35, 0.85, aSmooth.y) * smoothstep(90.0, 45.0, aFar);
      if (aFilm > 0.01) aCol = mix(aCol, wetMirror(aAt, reflect(-aVw, normalize(mix(aSmooth, aNw, 0.45 + 0.35 * aPool) + vec3(0.0, 0.5, 0.0))), aPool), aFilm);
    #endif
  }
  #ifdef ANIME_THROUGH
    // Sun behind a leaf or a blade shines through it.
    float aBack = pow(max(dot(-aVw, M_SUN_DIR), 0.0), 2.5);
    aCol += aBase * M_SUN * (aSun * 0.6 + 0.4) * aBack * (ANIME_THROUGH);
  #endif
  // Paint brighter than white is a light itself: window panes, embers.
  float aHot = smoothstep(1.02, 1.3, max(max(aBase.r, aBase.g), aBase.b));
  #ifdef ANIME_GROWN
    // What grows is no lamp: gold grass gleams with the sun and goes dark with it (#252).
    aHot *= smoothstep(0.3, 0.85, max(M_SUN.r, M_SUN.g));
  #endif
  aCol = mix(aCol, aBase * 0.72, aHot);
  reflectedLight.directDiffuse = aCol;
}
#else
`;

const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  vec4 fogAir = moodHaze(vFogView * mat3(viewMatrix), cameraPosition.y);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogAir.rgb, fogAir.a);
#endif
`;

/**
 * #238: shadows without grain. three turns its five samples by noise, pixel by pixel; the hard step of the drawn
 * light makes speckles of that on every blade and wall. Nine fixed, weighted samples over 5 × 5 texels are smooth by
 * themselves, and toward the end of the shadow map shadows fade in instead of popping up.
 */
const CALM_SHADOW = /* glsl */ `
        vec2 at = shadowCoord.xy * shadowMapSize;
        vec2 base = floor( at + 0.5 );
        vec2 st = at + 0.5 - base;
        base = ( base - 0.5 ) * texelSize;
        vec3 wu = vec3( 4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x );
        vec3 wv = vec3( 4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y );
        vec3 ou = vec3( ( 3.0 - 2.0 * st.x ) / wu.x - 2.0, ( 3.0 + st.x ) / wu.y, st.x / wu.z + 2.0 ) * texelSize.x;
        vec3 ov = vec3( ( 3.0 - 2.0 * st.y ) / wv.x - 2.0, ( 3.0 + st.y ) / wv.y, st.y / wv.z + 2.0 ) * texelSize.y;
        shadow = (
          wv.x * ( wu.x * texture( shadowMap, vec3( base + vec2( ou.x, ov.x ), shadowCoord.z ) ) + wu.y * texture( shadowMap, vec3( base + vec2( ou.y, ov.x ), shadowCoord.z ) ) + wu.z * texture( shadowMap, vec3( base + vec2( ou.z, ov.x ), shadowCoord.z ) ) ) +
          wv.y * ( wu.x * texture( shadowMap, vec3( base + vec2( ou.x, ov.y ), shadowCoord.z ) ) + wu.y * texture( shadowMap, vec3( base + vec2( ou.y, ov.y ), shadowCoord.z ) ) + wu.z * texture( shadowMap, vec3( base + vec2( ou.z, ov.y ), shadowCoord.z ) ) ) +
          wv.z * ( wu.x * texture( shadowMap, vec3( base + vec2( ou.x, ov.z ), shadowCoord.z ) ) + wu.y * texture( shadowMap, vec3( base + vec2( ou.y, ov.z ), shadowCoord.z ) ) + wu.z * texture( shadowMap, vec3( base + vec2( ou.z, ov.z ), shadowCoord.z ) ) )
        ) / 144.0;
        vec2 rim = abs( shadowCoord.xy - 0.5 ) * 2.0;
        shadow = mix( shadow, 1.0, smoothstep( 0.82, 0.98, max( rim.x, rim.y ) ) );
`;

/** `shadowmap_pars_fragment` with the filter above in place of three's. */
export function calmShadows(chunk: string): string {
  const from = chunk.indexOf('float phi = interleavedGradientNoise(');
  const end = ') * 0.2;';
  const to = chunk.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error('three changed its shadow filter: see calmShadows');
  return chunk.slice(0, from) + CALM_SHADOW + chunk.slice(to + end.length);
}

let installed = false;

/** Before any material is made. */
export function installAnimeLight(): void {
  if (installed) return;
  installed = true;
  const uniforms = { uMood: { value: MOOD }, uLamp: { value: LAMPS } };
  Object.assign(THREE.UniformsLib.fog, uniforms);
  for (const shader of Object.values(THREE.ShaderLib)) Object.assign(shader.uniforms, uniforms);
  const C = THREE.ShaderChunk as Record<string, string>;
  C.common = `${C.common}\n${MOOD_GLSL}`;
  C.shadowmap_pars_fragment = calmShadows(C.shadowmap_pars_fragment);
  C.fog_pars_vertex = '#ifdef USE_FOG\n  varying float vFogDepth;\n  varying vec3 vFogView;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vFogView = mvPosition.xyz;\n#endif\n';
  C.fog_pars_fragment = `${MOOD_GLSL}\n#ifdef USE_FOG\n  uniform vec3 fogColor;\n  uniform float fogDensity;\n  varying float vFogDepth;\n  varying vec3 vFogView;\n#endif\n`;
  C.fog_fragment = FOG_FRAGMENT;
  C.lights_fragment_begin = `${ANIME_LIGHTS}\n${C.lights_fragment_begin}\n#endif\n`;
  const plainOnly = (s: string): string => `#if ! defined( STANDARD ) || defined( PLAIN_LIGHT )\n${s}\n#endif\n`;
  C.lights_fragment_maps = plainOnly(C.lights_fragment_maps);
  C.lights_fragment_end = plainOnly(C.lights_fragment_end);
}
