import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { MOOD_GLSL } from './light';
import { SWASH_GLSL } from './swash';
import { LAMPS, MOOD } from './moods';
import { FIELD_GLSL, fieldUniforms, waterField } from './WaterField';
import { inkUniforms, paintWaterInk } from './waterInk';
import { SKY_GLSL } from '../Sky';
import { RAIN_RINGS_GLSL } from './rainRings';

/**
 * Clear water (#128). The surfaces in `waterScene` are drawn over the finished
 * frame, so they can see through themselves: the bed bends under the ripples,
 * light webs dance on it, the water's own colour gathers with depth, foam laps
 * wherever anything breaks the surface, and the scene mirrors in it (traced in
 * the frame; what isn't there is answered by the sky's own colours).
 *
 * Mirrors `water` and `drowned` in assets-src/blender/world.
 */
export const waterScene = new THREE.Scene();
waterScene.name = 'water-surfaces';
waterScene.matrixAutoUpdate = false;

/**
 * The moored boats (#175): into each boat's own space, and half length, half beam
 * and gunwale. No sea is drawn inside them, though their floors lie below it.
 */
export const hullUniforms = {
  uHull: { value: [new THREE.Matrix4(), new THREE.Matrix4()] },
  uHullSize: { value: [new THREE.Vector4(1, 1, -1e4, 0), new THREE.Vector4(1, 1, -1e4, 0)] },
};

const uniforms = {
  uMood: { value: MOOD },
  uLamp: { value: LAMPS },
  uFrame: { value: null as THREE.Texture | null },
  uDepth: { value: null as THREE.Texture | null },
  /** 1 / width, 1 / height, near, far */
  uView: { value: new THREE.Vector4(1, 1, 0.1, 900) },
  uProj: { value: new THREE.Matrix4() },
  uSteps: { value: 22 },
  ...fieldUniforms,
  ...inkUniforms,
  ...hullUniforms,
  /** The finer sheet of sea round the hero (`Sea.ts`): middle x, z, half its width, half of what its coast map covers. */
  uPatch: { value: new THREE.Vector4(0, 0, 0, 1) },
  uCoast: { value: null as THREE.Texture | null },
  uCoastAt: { value: new THREE.Vector2() },
};
export const patchUniforms = { uPatch: uniforms.uPatch, uCoast: uniforms.uCoast };

/**
 * For whatever else belongs over the finished frame (falling water, petals,
 * smoke: things without depth that water behind them would swallow). Give the
 * material `overlayUniforms` and start its fragment with `if (overlayHidden())
 * discard;`.
 */
export const overlayUniforms = { uDepth: uniforms.uDepth, uView: uniforms.uView };
export const OVERLAY_GLSL = /* glsl */ `
  uniform highp sampler2D uDepth;
  uniform vec4 uView;
  /** How far (m) the world lies behind this fragment. */
  float overlayGap() {
    float d = texture2D(uDepth, gl_FragCoord.xy * uView.xy).x;
    float world = (uView.z * uView.w) / (uView.w - d * (uView.w - uView.z));
    float n = gl_FragCoord.z;
    return world - (uView.z * uView.w) / (uView.w - n * (uView.w - uView.z));
  }
  bool overlayHidden() { return overlayGap() < 0.0; }
`;

/** Where the folded strip stands in for the flat sheet: asked by both. */
const CURL_GLSL = /* glsl */ `
  /** The strip that curls lies only where the finer sheet does. */
  float curlNear(vec2 at) { vec2 far_ = abs(at - uPatch.xy); return smoothstep(33.0, 27.0, far_.x) * smoothstep(32.0, 26.0, far_.y); }
  /** Only in the surf: at both ends of it the strip passes from one wave to the next and must be gone. */
  float curlBand(float crest) { return smoothstep(6.4, 8.2, crest) * smoothstep(26.4, 25.0, crest); }
  /** How far the crest has left the flat sheet, 0…1. */
  float curlOpen(vec2 curl) { return curl.x * smoothstep(-0.35, 0.25, curl.y) * (1.0 - smoothstep(1.15, 1.9, curl.y)); }
`;

const VERT = /* glsl */ `
  ${MOOD_GLSL}
  ${SWASH_GLSL}
  ${FIELD_GLSL}
  attribute vec4 aFlow;  // direction xz, speed (sea: metres out from the waterline), ripple scale
  varying vec3 vWorld;
  varying vec4 vFlow;
  varying float vZ;
  #ifdef SEA
  varying vec3 vSea;     // x and distance out of the water that stands here, how far it breaks
  varying vec3 vUp;
  varying vec2 vShore;   // the way to the shore
  #ifdef CURL
  varying vec4 vCurl;    // place on the profile (see curlAt), how far along the curl is, how much of it there is, height over the trough
  #endif
  #ifdef PATCH
  uniform sampler2D uCoast;
  uniform vec2 uCoastAt;
  uniform vec4 uPatch;   // middle x, z, half its width, half of what the coast map covers
  #else
  attribute vec2 aShore;
  #endif
  vec3 stand(vec2 at, float off, vec2 shore) {
    vec3 crest = seaCrest(at.x, off);
    float tall = crest.z, lean = seaBreak(off, tall) * exp(-crest.y * crest.y * (crest.y > 0.0 ? 0.5 : 1.1));
    float y = seaHeight(at.x, off);
    // The top runs ahead of its foot until the face stands upright; never past it, or the sheet folds
    // and shows a line. The foam does the falling.
    vec2 to = shore * lean * tall * (0.75 + 0.4 * shNoise(vec2(at.x * 0.7, crest.x * 5.0)));
    return vec3(at.x + to.x, y - lean * lean * 0.06, at.y + to.y);
  }
  #ifdef CURL
  ${CURL_GLSL}
  /** How far out a place is. */
  vec3 coastAt(vec2 at) { return texture2D(uCoast, (at - uCoastAt) / uPatch.w * 0.5 + 0.5).xyz; }
  /**
   * The profile of a breaking wave: v 0 on its back, 0.25 the crest, 0.5 the tip of the lip, 0.72 under
   * its root, 0.88 the trough, 1 before the wave. x: metres toward the shore from the crest; y: height.
   * One sheet folded over itself, so there is a true hollow and no seam.
   */
  vec2 curlAt(float v, float x, float crest, vec2 curl) {
    float top = seaHeight(x, crest), low = seaHeight(x, crest - 3.6);
    float h = max(top - low, 0.05);
    float reach = 1.5 * h;
    float s = v < 0.25 ? mix(-3.4, -0.12, v * 4.0) : v < 0.88 ? mix(-0.12, reach, (v - 0.25) / 0.63) : mix(reach, 3.6, (v - 0.88) / 0.12);
    vec2 lies = vec2(s, seaHeight(x, crest - s));
    float open_ = curlOpen(curl);
    if (open_ < 0.001 || v < 0.0 || v > 1.0) return lies;
    // Ragged along its edge: some of it is ahead.
    float ahead = (shNoise(vec2(x * 1.1, crest * 0.25)) - 0.5) * 0.18;
    float thrown = clamp(0.25 + curl.y * 0.8 + ahead, 0.12, 1.02);
    vec2 p = lies;
    if (v >= 0.25 && v < 0.72) {
      bool under = v > 0.5;
      float t = under ? (0.72 - v) / 0.22 : (v - 0.25) / 0.25;
      float u = t * thrown;
      // Water thrown forward: up a little, then falling.
      p = vec2(-0.12 + 1.42 * h * u, top + h * (0.16 * u - 1.08 * u * u));
      if (under) {
        float thick = h * 0.3 * (1.0 - t * t) * (0.55 + 0.45 * (1.0 - t));
        p += vec2(-0.35, -1.0) * thick;
      }
    } else if (v >= 0.72 && v < 0.88) {
      float q = (v - 0.72) / 0.16;
      vec2 root = vec2(-0.12 - 0.35 * h * 0.3, top - h * 0.3);
      p = vec2(mix(root.x, reach, pow(q, 1.5)) - 0.34 * h * sin(3.14159 * pow(q, 0.8)), low + (root.y - low) * pow(1.0 - q, 1.9));
    } else if (v >= 0.88) p.y = low;
    p = mix(lies, p, open_);
    // Where it has fallen it boils.
    float boil = curl.x * smoothstep(0.75, 1.15, curl.y) * smoothstep(1.9, 1.5, curl.y) * smoothstep(0.1, 0.3, v) * smoothstep(1.0, 0.9, v);
    if (boil > 0.0) p.y += boil * h * (0.3 * shNoise(vec2(x * 1.5, v * 9.0 - M_TIME * 1.4)) + 0.3 * shNoise(vec2(x * 3.4 + 9.0, v * 19.0 - M_TIME * 2.3)) - 0.22);
    return p;
  }
  #endif
  #endif
  void main() {
    vFlow = aFlow;
    #ifdef CURL
    // Along the crest that stands in the surf here.
    float x = uPatch.x + position.x;
    float c = seaCount(x), k = ceil(c + 6.0 / SEA_LENGTH);
    float crest_ = (k - c) * SEA_LENGTH;
    vec2 at = vec2(x, uPatch.y);
    vec3 coast = coastAt(at);
    for (int i = 0; i < 5; i++) {
      at.y += clamp((crest_ - coast.x) / max(-coast.z, 0.45), -14.0, 14.0);
      coast = coastAt(at);
    }
    vShore = normalize(coast.yz + vec2(0.0, -1e-4));
    vec2 curl = seaCurl(k, x, crest_);
    curl.x *= curlNear(vec2(x, at.y)) * curlBand(crest_);
    // Off the map, or a shore that turns away: nothing here.
    float there = step(abs(coast.x - crest_), 0.6);
    float e = 0.012;
    vec2 q = curlAt(position.z, x, crest_, curl), qa = curlAt(max(position.z - e, 0.0), x, crest_, curl), qb = curlAt(min(position.z + e, 1.0), x, crest_, curl);
    // The next column, for the slope along the crest.
    float x2 = x + 0.4, c2 = seaCount(x2), crest2 = (k - c2) * SEA_LENGTH;
    vec2 curl2 = seaCurl(k, x2, crest2);
    curl2.x *= curlNear(vec2(x2, at.y)) * curlBand(crest2);
    vec2 qx = curlAt(position.z, x2, crest2, curl2);
    vec3 p = vec3(at.x + vShore.x * q.x, q.y, at.y + vShore.y * q.x);
    vec3 along = vec3(0.4 * -vShore.y, qx.y - q.y, 0.4 * vShore.x) + vec3(vShore.x, 0.0, vShore.y) * (qx.x - q.x);
    vec2 d = qb - qa;
    vUp = normalize(cross(vec3(vShore.x * d.x, d.y, vShore.y * d.x) + vec3(0.0, 1e-5, 0.0), along));
    if (position.z < 0.25 && vUp.y < 0.0) vUp = -vUp;
    float low = seaHeight(x, crest_ - 3.6);
    vSea = vec3(x, crest_ - q.x, seaBreak(crest_, seaCrest(x, crest_).z));
    vCurl = vec4(position.z, curl.y, curlOpen(curl) * there, (q.y - low) / max(seaHeight(x, crest_) - low, 0.05));
    p.y += 0.03 * sin(M_TIME * 0.05) + fieldAt(p).r * smoothstep(9.0, 17.0, crest_ - q.x);
    vFlow.z = 0.12;
    vec4 w = vec4(p, 1.0);
    #elif defined( SEA )
    #ifdef PATCH
    vec2 at = uPatch.xy + position.xz * uPatch.z;
    vec3 coast = texture2D(uCoast, (at - uCoastAt) / uPatch.w * 0.5 + 0.5).xyz;
    float off = coast.x;
    vShore = normalize(coast.yz + vec2(0.0, -1e-4));
    #else
    vec2 at = position.xz;
    float off = aFlow.z;
    vShore = aShore;
    #endif
    // The sea breathes: a slow tide, swells that rise and break, and each running up the sand.
    vec3 p = stand(at, off, vShore);
    float e = 0.22;
    // Along the shore and toward it: the slope of what stands there.
    vec2 side = vec2(-vShore.y, vShore.x);
    vec3 px = stand(at + side * e, off, vShore), pz = stand(at + vShore * e, off - e, vShore);
    vUp = cross(pz - p, px - p);
    vUp = normalize(vUp.y < 0.0 ? -vUp : vUp);
    vec3 crest = seaCrest(at.x, off);
    vSea = vec3(at.x, off, seaBreak(off, crest.z));
    p.y += 0.03 * sin(M_TIME * 0.05);
    vFlow.z = 0.12;
    #ifdef PATCH
    p.y += fieldAt(p).r * smoothstep(9.0, 17.0, off);
    #endif
    vec4 w = vec4(p, 1.0);
    #else
    vec4 w = modelMatrix * vec4(position, 1.0);
    #endif
    vWorld = w.xyz;
    vec4 v = viewMatrix * w;
    vZ = -v.z;
    gl_Position = projectionMatrix * v;
  }
`;

const FRAG = /* glsl */ `
  ${MOOD_GLSL}
  ${SWASH_GLSL}
  ${SKY_GLSL}
  ${FIELD_GLSL}
  uniform sampler2D uFrame;
  uniform highp sampler2D uDepth;
  uniform sampler2D uInk;
  uniform sampler2D uRipple;
  uniform vec4 uView;
  uniform mat4 uProj;
  uniform float uSteps;
  varying vec3 vWorld;
  varying vec4 vFlow;
  varying float vZ;
  #ifdef SEA
  varying vec3 vSea;
  varying vec3 vUp;
  varying vec2 vShore;
  uniform vec4 uPatch;
  ${CURL_GLSL}
  #ifdef CURL
  varying vec4 vCurl;
  #endif
  #endif
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float linZ(vec2 uv) {
    float d = texture2D(uDepth, uv).x;
    return (uView.z * uView.w) / (uView.w - d * (uView.w - uView.z));
  }
  ${RAIN_RINGS_GLSL}
  vec4 ink(vec2 p, float size) { return texture2D(uInk, p / size); }
  /** Slope of one train of short waves running along \`dir\`. */
  vec2 train(vec2 p, vec2 dir, float size, float speed) {
    vec2 across = vec2(-dir.y, dir.x);
    vec2 s = texture2D(uRipple, (vec2(dot(p, dir) - M_TIME * speed, dot(p, across))) / size).xy * 2.0 - 1.0;
    return dir * s.x + across * s.y;
  }
  /** Foam lying as thick as \`much\` (0 none, 1 a closed sheet): rags that tear, then lace, then a few bubbles. */
  float foamOf(vec2 p, float much, float near_) {
    if (much < 0.015) return 0.0;
    float rag = ink(p, 8.3).r * 0.62 + ink(p + 3.7, 2.9).r * 0.38;
    float body = smoothstep(1.02 - much * 0.92, 1.3 - much * 0.92, rag + 0.12 * much);
    float holes = min(ink(p + rag * 0.12, 2.3).g, mix(1.0, ink(p, 0.83).g, near_));
    // Where it lies thin the bubbles have opened; even a closed sheet has some.
    float open_ = 0.1 + 0.9 * smoothstep(1.15, 0.3, body * (0.2 + much * 0.72));
    return body * mix(1.0, holes, open_);
  }
  #ifdef SEA
  uniform mat4 uHull[2];
  uniform vec4 uHullSize[2];
  /**
   * Metres from a moored boat's planks (the outline of \`hull\` in shore.py) at this point's height,
   * negative inside them; 9 away from every boat, over it or under it.
   */
  float hullGap(vec3 at) {
    float gap = 9.0;
    for (int i = 0; i < 2; i++) {
      vec4 size = uHullSize[i];
      if (size.z < 0.0) continue;
      vec3 p = (uHull[i] * vec4(at, 1.0)).xyz;
      float reach = size.x + 1.2;
      if (dot(p.xz, p.xz) > reach * reach) continue;
      float a = min(abs(p.x) / size.x, 1.0);
      // The planks curve in from the gunwale to the keel.
      float keel = -0.818 * size.z, up = (p.y - keel) / (size.z * (1.0 + 0.5 * pow(a, 2.4)) - keel);
      if (up <= 0.0 || up >= 1.0) continue;
      float round_ = pow(up, 1.25);
      // A little inside the curve: the planks are flat between their corners.
      float wide = 0.955 * size.y * pow(1.0 - pow(a, p.x > 0.0 ? 2.6 : 4.0), 0.8) * sqrt(round_ * (2.0 - round_));
      float past = max(abs(p.x) - size.x, 0.0), side = abs(p.z) - wide;
      gap = min(gap, past > 0.0 ? length(vec2(past, max(side, 0.0))) : side);
    }
    return gap;
  }
  #endif
  void main() {
    #ifdef SEA
    float gap = hullGap(vWorld);
    if (gap < 0.0) discard;
    #endif
    #if defined( SEA ) && ! defined( PATCH )
    // Near the hero the finer sheet lies here instead.
    vec2 xz_ = vWorld.xz;
    vec2 inPatch = abs(xz_ - uPatch.xy);
    if (max(inPatch.x, inPatch.y) < uPatch.z - 2.4) discard;
    #endif
    #ifdef CURL
    if (vCurl.z < 0.01) discard;
    #elif defined( PATCH )
    // Nor where a crest curls: that is a sheet of its own.
    if (vSea.y < 30.0) {
      vec3 w_ = seaCrest(vSea.x, vSea.y);
      if (w_.y < 2.8 && w_.y > -3.0 && curlOpen(seaCurl(w_.x, vSea.x, vSea.y - w_.y)) * curlNear(vWorld.xz + vShore * w_.y) * curlBand(vSea.y - w_.y) > 0.02) discard;
    }
    #endif
    vec2 uv = gl_FragCoord.xy * uView.xy;
    float sceneZ = linZ(uv);
    if (sceneZ < vZ) discard;
    vec3 eye = cameraPosition;
    vec3 ray = vWorld - eye;
    float dist = length(ray);
    vec3 dir = ray / dist;
    float t = M_TIME;
    vec2 xz = vWorld.xz;
    float near_ = smoothstep(34.0, 7.0, dist);

    // Its shape: the swell under several trains of waves, the wind's patches, whoever moves in it.
    vec2 inField = abs(xz - uFieldAt.xy) * uFieldAt.z;
    bool stirred = max(inField.x, inField.y) < 0.5 && abs(vWorld.y - uFieldAt.w) < 1.6;
    vec4 stir = stirred ? fieldAt(vWorld) : vec4(0.0);
    vec2 slope;
    #ifdef SEA
    float gust = ink(xz + vec2(t * 1.3, t * 0.5), 150.0).a * 0.6 + ink(xz + vec2(t * 0.6, -t * 0.9), 47.0).a * 0.4;
    float wind = mix(0.35, 1.35, smoothstep(0.3, 0.7, gust));
    slope = train(xz, normalize(vec2(0.3, -0.95)), 23.0, 1.5) * 0.17 + train(xz, normalize(vec2(-0.5, -0.86)), 9.1, 1.0) * 0.15 * mix(0.7, 1.0, wind);
    slope += train(xz, normalize(vec2(0.75, -0.66)), 3.7, 0.62) * 0.13 * wind;
    slope += train(xz, normalize(vec2(-0.86, -0.5)), 1.35, 0.4) * 0.09 * wind * near_;
    vec3 up = normalize(vUp);
    #ifdef CURL
    if (dot(up, dir) > 0.0) up = -up;
    #endif
    #else
    vec2 flow = vFlow.xy;
    float speed = vFlow.z, size = vFlow.w;
    // Running water: two copies carried along in turns, so that no bend winds them up.
    float turn = fract(t * 0.23), turn2 = fract(turn + 0.5), swap = abs(turn * 2.0 - 1.0);
    vec2 wd = normalize(mix(vec2(0.8, 0.6), flow, clamp(speed * 2.0, 0.0, 1.0)) + 1e-4);
    vec2 a1 = xz - flow * speed * turn * 4.3, a2 = xz - flow * speed * turn2 * 4.3 + 3.1;
    float gust = ink(xz + t * 0.4, 38.0).a;
    float wind = mix(0.3, 1.0, smoothstep(0.35, 0.7, gust)) + speed * 0.8;
    slope = mix(train(a1, wd, 2.6 * size, 0.24), train(a2, wd, 2.6 * size, 0.24), swap) * (0.05 + 0.07 * min(speed, 1.5));
    slope += train(xz, vec2(wd.y, -wd.x), 5.7 * size, 0.35) * 0.05 * wind;
    slope += mix(train(a1, wd, 1.0 * size, 0.2), train(a2, wd, 1.0 * size, 0.2), swap) * 0.05 * wind * near_;
    vec3 up = vec3(0.0, 1.0, 0.0);
    // #233: water with no flow at all is a mirror; only a breath of wind crosses it.
    float still = 1.0 - smoothstep(0.0, 0.03, speed);
    slope *= mix(1.0, 0.07 + 0.3 * smoothstep(0.52, 0.8, gust), still);
    #endif
    if (stirred) {
      float e = 0.11;
      vec2 g = vec2(fieldAt(vWorld + vec3(e, 0.0, 0.0)).r - fieldAt(vWorld - vec3(e, 0.0, 0.0)).r, fieldAt(vWorld + vec3(0.0, 0.0, e)).r - fieldAt(vWorld - vec3(0.0, 0.0, e)).r) / (2.0 * e);
      slope += clamp(g, -1.3, 1.3) * 0.72;
    }
    // #139: drops ring wherever rain meets water; further out they only roughen it.
    if (M_RAIN > 0.01 && dist < 40.0) slope += rainRings(xz) * M_RAIN * smoothstep(40.0, 14.0, dist) * 0.62;
    float calm = 1.0 / (1.0 + dist * 0.012);
    vec3 n = normalize(up - vec3(slope.x, 0.0, slope.y) * mix(0.55, 1.0, calm));
    if (dot(n, dir) > 0.0) n = normalize(n - dir * (dot(n, dir) + 0.02));

    // The bed, bent under the ripples; never something that stands in front.
    vec3 bed0 = eye + ray * (sceneZ / vZ);
    float deep0 = vWorld.y - bed0.y;
    vec2 tilt = (viewMatrix * vec4(n.x, 0.0, n.z, 0.0)).xy;
    vec2 bend = tilt * vec2(uProj[0][0], uProj[1][1]) * 0.24 * clamp(deep0, 0.0, 1.4) / max(vZ, 1.0);
    vec2 uv1 = clamp(uv - bend, 0.001, 0.999);
    float z1 = linZ(uv1);
    if (z1 < vZ) { uv1 = uv; z1 = sceneZ; }
    vec3 bed = eye + ray * (z1 / vZ);
    // Nor what stands out of the water beside it.
    if (bed.y > vWorld.y + 0.03) { uv1 = uv; z1 = sceneZ; bed = bed0; }
    float deep = max(vWorld.y - bed.y, 0.0);
    vec3 col = texture2D(uFrame, uv1).rgb;
    // Hair, hands, white cloth: they keep their own colour, only cooler.
    float fair = smoothstep(0.45, 0.72, dot(col, vec3(0.45, 0.45, 0.1)));
    bool open_ = z1 > uView.w * 0.98;
    if (open_) deep = 30.0;
    #ifdef SEA
    // A boat's own planks under the surface: white paint is not hair, and it is as wet as the sand.
    float wood = gap < 1.2 && hullGap(bed) < 0.08 ? smoothstep(0.0, 0.05, deep) : 0.0;
    fair *= 1.0 - wood;
    col *= mix(vec3(1.0), vec3(0.28, 0.6, 0.68), wood);
    #endif
    vec4 air = moodHaze(ray, eye.y);
    #ifdef SEA
    // #240: haze takes the land first; by day the sea keeps its own colour to the horizon.
    air.a *= 1.0 - 0.72 * smoothstep(0.55, 0.7, M_CAUSTIC) * smoothstep(0.2, 0.55, M_SUN_DIR.y);
    #endif

    // How much foam lies here, and how it moves with the water.
    vec2 fp = xz;
    // A trail is lace with holes, not a stripe.
    float tears = stir.a + stir.b < 0.01 ? 0.0 : smoothstep(0.3, 0.72, ink(xz, 3.4).r * 0.6 + ink(xz + 1.9, 1.3).r * 0.4);
    float much = min(stir.b * 0.62, 0.66) * mix(0.55, 1.15, tears) + stir.a * mix(0.45, 1.25, tears);
    #ifdef SEA
    float off = vSea.y;
    vec3 crest = seaCrest(vSea.x, off);
    vec3 shore = swashAt(vSea.x);
    float count = seaCount(vSea.x), s_ = fract(count);
    // It rides in with the run-up and slides back with it.
    fp -= vShore * shore.x * 16.0 * smoothstep(16.0, 2.0, off);
    fp += vec2(crest.x * 7.3, crest.x * 3.1) * step(off, 60.0);
    float ragged = ink(vec2(vSea.x, crest.x * 9.0), 13.0).r - 0.5;
    float behind = crest.y + ragged * 1.5;
    // The lip and what tumbles down before it.
    float lip = vSea.z * smoothstep(-2.3, -0.5, behind) * smoothstep(1.5, 0.1, behind);
    // A wave about to curl is clear glass, until its lip has fallen.
    vec2 curl = off < 46.0 ? seaCurl(crest.x, vSea.x, off - crest.y) : vec2(0.0);
    #ifdef PATCH
    curl.x *= curlNear(xz + vShore * crest.y) * curlBand(off - crest.y);
    #else
    curl.x = 0.0;
    #endif
    float clear_ = 1.0 - curl.x * smoothstep(-1.4, -0.6, curl.y) * smoothstep(1.3, 0.9, curl.y);
    much += lip * 1.25 * clear_;
    // Tongues of it spill down the face, further the longer it breaks.
    float tongue = ink(vec2(vSea.x * 1.6, crest.y * 0.35 + crest.x * 5.0), 7.0).r;
    much += vSea.z * smoothstep(-1.0 - 4.2 * tongue, -0.6 - 2.0 * tongue, crest.y) * smoothstep(0.6, -0.4, crest.y) * (0.35 + 0.75 * tongue) * clear_;
    // What it leaves behind on the water, thinning.
    much += seaBreak(off, crest.z * 1.12) * smoothstep(-0.4, 0.8, behind) * exp(-max(behind, 0.0) * 0.19) * 0.82 * clear_;
    #ifdef CURL
    float v_ = vCurl.x, on_ = smoothstep(0.1, 0.5, vCurl.z);
    // Drawn along the sheet, not from above: it hangs over.
    float folded = smoothstep(0.22, 0.3, v_) * smoothstep(0.88, 0.79, v_);
    fp = mix(fp, vec2(vSea.x, v_ * 4.6 - t * 0.35 + crest.x * 5.0), step(0.5, folded));
    float torn_ = ink(vec2(vSea.x, crest.x * 3.0 + t * 0.12), 4.7).r;
    // A white edge on the lip, threads drawn up the face, and the white it falls into.
    much += on_ * smoothstep(-0.1, 0.35, curl.y) * smoothstep(0.03 + 0.09 * torn_, 0.0, abs(v_ - 0.495)) * 1.2;
    much += on_ * smoothstep(0.72, 0.84, v_) * smoothstep(0.98, 0.89, v_) * smoothstep(0.55, 1.0, curl.y + (torn_ - 0.5) * 0.4 + (ink(xz, 3.1).r - 0.5) * 0.9) * 1.1;
    // Nothing of it at the ends, where the flat sheet takes over.
    float inside_ = smoothstep(0.02, 0.24, v_) * smoothstep(0.995, 0.9, v_);
    much += on_ * inside_ * smoothstep(0.95, 1.5, curl.y + (torn_ - 0.5) * 0.5 + (ink(xz, 5.3).r - 0.5) * 0.6) * 0.8;
    much += on_ * folded * smoothstep(0.55, 0.85, ink(vec2(vSea.x * 5.0, v_ * 1.1 - t * 0.1), 5.3).r) * 0.3;
    #endif
    much += smoothstep(58.0, 24.0, off) * smoothstep(0.52, 0.8, ink(xz + vec2(0.0, t * 0.2), 31.0).a) * 0.24;
    // On the sand: a thick white edge in front, lace behind it, gone as it drains.
    float beach = smoothstep(12.0, 6.0, off);
    float runs = beach * smoothstep(0.0, 0.05, s_) * smoothstep(1.0, 0.5, s_);
    much += smoothstep(0.1, 0.005, deep) * max(runs, 0.25 * beach) * 1.25;
    much += smoothstep(0.44, 0.03, deep) * (runs * 0.6 + 0.08) * smoothstep(17.0, 7.0, off);
    #ifdef CURL
    // Broken water is torn, not a blanket.
    much *= mix(1.0, 0.45 + 0.75 * ink(xz + vec2(0.0, t * 0.15), 3.3).r, on_ * inside_ * smoothstep(0.8, 1.2, curl.y));
    #endif
    // A thin bright line where it ends on the sand.
    much += beach * smoothstep(0.03, 0.006, deep) * 0.75;
    // Whatever stands in it wears a ring.
    much += smoothstep(0.05, 0.0, deep) * smoothstep(9.0, 14.0, off) * 0.62;
    #else
    fp -= flow * speed * t * step(speed, 0.2);
    float lap = sin(t * 0.9 + vnoise(xz * 0.35) * 6.0) * 0.5 + 0.5;
    much += smoothstep(0.11 + lap * 0.05, 0.0, deep) * 0.95 + smoothstep(0.45, 0.05, deep) * 0.3 * smoothstep(0.4, 0.6, vnoise(xz * 0.7));
    if (speed > 0.3) {
      vec2 q1 = vec2(dot(a1, wd) * 0.35, dot(a1, vec2(-wd.y, wd.x))), q2 = vec2(dot(a2, wd) * 0.35, dot(a2, vec2(-wd.y, wd.x)));
      float run_ = mix(ink(q1, 2.7).r, ink(q2, 2.7).r, swap);
      much += smoothstep(0.62, 0.95, run_) * 0.75 * smoothstep(0.3, 1.0, speed);
    }
    #endif
    #ifdef SEA
    // Where it laps a boat: a thin broken line, and a wash while a wave goes by.
    float lapped = 0.0;
    if (gap < 1.0) {
      float wash = crest.z * smoothstep(-2.0, -0.3, crest.y) * smoothstep(4.5, 0.5, crest.y);
      float torn_by = ink(xz + vec2(t * 0.11, -t * 0.07), 2.3).r * 0.6 + ink(xz - t * 0.05, 0.9).r * 0.4;
      float width = 0.05 + 0.1 * torn_by + 0.14 * wash;
      lapped = smoothstep(width, width * 0.25, gap) * smoothstep(0.36, 0.58, torn_by + 0.2 * wash);
      much += wash * smoothstep(0.75, 0.05, gap) * 0.75;
    }
    #endif
    much = clamp(much, 0.0, 1.35);
    float foam = foamOf(fp, much, near_);
    #ifdef SEA
    foam = max(foam, lapped * 0.8);
    #endif

    // Wet and webbed with light where it lies shallow; foam throws a shadow down there.
    col *= mix(vec3(1.0), vec3(0.74, 0.82, 0.86), smoothstep(0.0, 0.25, deep));
    vec2 sunway = M_SUN_DIR.xz / max(M_SUN_DIR.y, 0.25);
    if (much > 0.05 && deep > 0.05 && deep < 3.0 && dist < 45.0) col *= 1.0 - 0.42 * foamOf(fp + sunway * min(deep, 1.0) * 0.5, much, 0.0) * smoothstep(0.03, 0.25, deep);
    if (M_CAUSTIC > 0.01 && deep < 6.0 && dist < 150.0) {
      // Broad bright bands, bent by the waves above them, slowly folding over each other.
      vec2 q = bed.xz + sunway * deep * 0.6 + slope * 1.1 * min(deep, 1.4);
      float b1 = ink(q + vec2(t * 0.36, t * 0.23), 11.5).b, b2 = ink(vec2(q.y, -q.x) + vec2(-t * 0.31, t * 0.27), 9.3).b, b3 = ink(q * 1.0 + vec2(t * 0.2, -t * 0.34), 26.0).b;
      float web = sqrt(b1 * b2) * 1.25 + b3 * 0.55 * (0.4 + b1) + min(b1, b2) * 0.6;
      web = web * web;
      float lit = dot(col, vec3(0.3333));
      lit = smoothstep(0.02, 0.3, lit) * (1.0 - 0.75 * smoothstep(0.42, 0.7, lit));
      // Nearly white, whatever the bed: light, not paint.
      col += (vec3(min(dot(col, vec3(0.3, 0.5, 0.2)), 0.42)) * vec3(0.92, 1.06, 1.0) + vec3(0.035, 0.06, 0.055)) * M_SUN * web * min(M_CAUSTIC, 1.2) * lit * smoothstep(0.03, 0.5, deep) * smoothstep(6.0, 1.2, deep) * exp(-dist * 0.013) * (1.0 - foam * 0.7);
    }
    float thick = deep * mix(1.0, 1.7, 1.0 - abs(dir.y));
    vec3 own = M_WATER;
    float absorb = M_WATER_K;
    #ifdef SEA
    // Ankle deep the sand turns pale under clear turquoise, not brown; what is pale already (hair, hands) stays.
    float pale = dot(col, vec3(0.45, 0.45, 0.1));
    col = mix(col, pale * vec3(1.08, 1.66, 1.58) + vec3(0.0, 0.02, 0.022) * M_SUN, 0.8 * smoothstep(0.0, 0.2, deep) * smoothstep(0.62, 0.34, pale) * (1.0 - 0.45 * smoothstep(1.0, 2.6, deep)));
    float thinnest = beach * smoothstep(0.3, 0.02, deep);
    col = mix(col, dot(col, vec3(0.35, 0.45, 0.2)) * vec3(0.93, 1.04, 1.07), 0.6 * max(thinnest, beach * smoothstep(0.7, 0.3, deep) * 0.7));
    // Glass green where the sand shines through, emerald over the shelf, then the blue drops away.
    float open2 = dot(own, vec3(0.3333));
    vec3 glassy = open2 * vec3(0.4, 2.0, 1.62), jade = open2 * vec3(0.02, 0.98, 0.78), abyss = open2 * vec3(0.012, 0.21, 0.5);
    // #240: deep blue lies between two bands of turquoise, one along the shelf and one under the horizon;
    // over the blue turquoise drifts, broad as fields.
    float drifts = smoothstep(0.32, 0.72, ink(xz * vec2(0.55, 1.0) + vec2(t * 0.8, 0.0), 410.0).a);
    float bands = max(smoothstep(4.0, 2.2, deep) * smoothstep(220.0, 90.0, dist), smoothstep(380.0, 700.0, dist + (drifts - 0.5) * 240.0));
    abyss = mix(abyss * vec3(1.0, 1.6, 1.3), open2 * vec3(0.04, 1.3, 1.24), clamp(0.02 + 0.34 * drifts + bands, 0.0, 1.0));
    float drop_ = smoothstep(1.7, 3.6, deep);
    own = mix(mix(glassy, jade, smoothstep(0.4, 1.7, deep)), abyss, drop_);
    // The bed itself is seen through green glass, greener with every hand of depth.
    col *= mix(vec3(1.0), mix(vec3(0.22, 1.0, 0.9), vec3(0.62, 0.8, 0.92), fair), 1.0 - exp(-deep * 1.1));
    own *= 0.78 + 0.44 * ink(xz + vec2(0.0, t * 0.5), 74.0).a;
    // Light comes through a wave as it stands up: green glass under the lip.
    float face = smoothstep(-3.4, -0.4, crest.y) * smoothstep(0.9, -0.3, crest.y) * crest.z;
    own += glassy * face * (0.45 + 0.6 * vSea.z);
    absorb *= mix(1.25, 1.9, drop_) + face * 0.9;
    #ifdef CURL
    own += glassy * 0.25 * on_ * smoothstep(0.3, 1.0, vCurl.w);
    #endif
    #endif
    vec3 body = mix(own, air.rgb, air.a);
    col = mix(col, body, (1.0 - exp(-thick * absorb)) * (1.0 - 0.4 * fair));
    #ifdef CURL
    {
      // The hollow is dark glass; where the lip is thin the sun comes through it.
      float thin = smoothstep(0.27, 0.47, v_) * smoothstep(0.7, 0.52, v_);
      float hollow = smoothstep(0.52, 0.66, v_) * smoothstep(0.86, 0.74, v_);
      float streak = 0.75 + 0.5 * ink(vec2(vSea.x * 1.7, v_ * 2.2 - t * 0.1), 6.1).a;
      vec3 glass = mix(jade * 0.75 + abyss * 0.5, jade * 0.28 + abyss * 0.75, hollow) * streak;
      glass += glassy * thin * (0.55 + 0.45 * max(dot(-dir, M_SUN_DIR) * -0.5 + 0.5, 0.0));
      col = mix(col, glass, on_ * folded * 0.86);
    }
    #endif

    // Mirror.
    // Smoother than it is, or what stands on the shore comes back as crumbs.
    float cosv = max(dot(-dir, n), 0.0);
    #ifdef SEA
    float fres = (0.03 + 0.34 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.6, deep);
    // The last hand of water on the sand is a sheen: sky on dark wet ground.
    float film = beach * smoothstep(0.26, 0.05, deep) * (1.0 - foam);
    fres = max(fres, film * (0.12 + 0.62 * pow(1.0 - cosv, 2.5)));
    #else
    // By night nothing shines up from the bed: even from above it is a mirror.
    float fres = (0.03 + 0.13 * smoothstep(0.75, 1.0, M_STARS) + 0.82 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.3, deep);
    #endif
    // Looking down there is next to nothing to see in it, under thick foam nothing.
    if (fres * (1.0 - foam) > 0.035) {
      vec3 r = reflect(dir, normalize(mix(n, up, 0.62 + 0.26 * smoothstep(8.0, 50.0, dist))));
      #ifdef SEA
      const float still = 0.0;
      #endif
      r.y = abs(r.y) + 0.01;
      vec3 seen = vec3(0.0);
      float hit = 0.0;
      vec3 vp = (viewMatrix * vec4(vWorld, 1.0)).xyz;
      vec3 vr = normalize((viewMatrix * vec4(r, 0.0)).xyz);
      float jitter = hash21(gl_FragCoord.xy) * 0.4;
      float stride = 0.25 + dist * 0.03;
      float far_ = 0.0;
      for (int i = 0; i < 32; i++) {
        if (float(i) >= uSteps) break;
        far_ += stride * (i == 0 ? 0.3 + jitter : 1.0);
        stride *= 1.24;
        vec3 p = vp + vr * far_;
        if (p.z > -uView.z) break;
        vec4 c = uProj * vec4(p, 1.0);
        vec2 s = c.xy / c.w * 0.5 + 0.5;
        if (s.x < 0.0 || s.x > 1.0 || s.y > 1.0 || s.y < 0.0) break;
        float z = linZ(s);
        float over = -p.z - z;
        bool sky = z > uView.w * 0.98;
        if ((over > 0.0 && over < stride * 1.6 + 0.5) || (sky && far_ > 260.0)) {
          if (!sky) for (int k = 0; k < 5; k++) {
            stride *= 0.5;
            far_ += (-(vp + vr * far_).z > linZ(s)) ? -stride : stride;
            c = uProj * vec4(vp + vr * far_, 1.0);
            s = c.xy / c.w * 0.5 + 0.5;
          }
          vec2 rim = smoothstep(vec2(0.0), vec2(0.09), s) * smoothstep(vec2(0.0), vec2(0.09), 1.0 - s);
          // What the ray only slipped behind is no mirror image; the rest is drawn out softly, as ripples do.
          float sure = sky ? 1.0 : smoothstep(0.4 + far_ * 0.05, 0.1 + far_ * 0.015, abs(-(vp + vr * far_).z - linZ(s)));
          vec2 soft = vec2(uView.x, uView.y * 2.5) * (2.0 + min(far_, 60.0) * 0.12) * (1.0 - 0.75 * still);
          vec3 found = texture2D(uFrame, s).rgb * 0.4 + (texture2D(uFrame, s + soft).rgb + texture2D(uFrame, s - soft).rgb) * 0.3;
          hit = rim.x * rim.y * sure * mix(1.0, mix(0.32, 1.0, still), smoothstep(8.0, 45.0, far_));
          seen = min(found, vec3(6.0));
          break;
        }
      }
      if (hit < 0.99) seen = mix(mix(moodSky(normalize(r)), air.rgb, air.a * 0.5), seen, hit);
      col = mix(col, seen, fres);
    } else col = mix(col, M_SKY, fres);

    #ifdef SEA
    {
      // #240: white crests far out, short strokes across the wind that come and go. Drawn, not looked up: at a
      // slant a texture blurs them away; each is as deep as a pixel or two from where one looks.
      vec2 w = vec2(xz.x * 0.94 + xz.y * 0.34, xz.y * 0.94 - xz.x * 0.34) + vec2(t * 0.7, t * 0.25);
      vec2 cell = vec2(13.0, 7.0);
      float slab = clamp(dist * dist * 0.0009 / max(cameraPosition.y, 4.0), 0.22, 2.6);
      float where = smoothstep(0.36, 0.62, vnoise(w * 0.013 + 7.0));
      float crests = 0.0;
      for (int i = 0; i < 2; i++) {
        vec2 g = w / cell + float(i) * vec2(0.5, 0.37);
        vec2 id = floor(g) + float(i) * 37.0;
        float h1 = hash21(id), h2 = hash21(id + 19.7);
        vec2 at = (fract(g) - 0.5 - (vec2(h2, h1) - 0.5) * vec2(0.4, 0.4)) * cell;
        at.y += at.x * at.x * 0.02 + at.x * (h2 - 0.5) * 0.3;
        float life = smoothstep(0.35, 0.95, sin(t * (0.5 + 0.4 * h2) + h1 * 6.28));
        crests = max(crests, smoothstep(2.2 + 2.6 * h1, 0.6, abs(at.x)) * smoothstep(slab, slab * 0.35, abs(at.y)) * life * step(0.12, h2));
      }
      crests *= where * smoothstep(1.6, 2.6, deep) * smoothstep(26.0, 70.0, dist) * smoothstep(900.0, 420.0, dist);
      col = mix(col, M_SUN * 0.9, crests * 0.75 * (1.0 - air.a));
    }
    #endif
    vec3 half_ = normalize(M_SUN_DIR - dir);
    // Sparks, not plates: only the finest ripples catch the sun.
    float glint = 0.0;
    if (dot(n, half_) > 0.965) {
      vec2 fine = (train(xz, vec2(0.6, -0.8), 0.71, 0.3) + train(xz, vec2(-0.8, -0.6), 0.47, 0.22)) * 0.11;
      glint = smoothstep(0.3, 0.75, pow(max(dot(normalize(n - vec3(fine.x, 0.0, fine.y) * mix(0.5, 1.0, near_)), half_), 0.0), 1500.0)) * (1.0 - foam);
      glint *= mix(1.0, smoothstep(0.45, 0.8, ink(xz + t * 0.21, 0.53).g * ink(xz - t * 0.17, 1.9).r * 1.7), near_);
    }
    col += M_SUN * glint * 0.6 * (1.0 - air.a);
    if (foam > 0.004) {
      // It has a thickness: the side to the sun is white, the other falls into blue shade.
      float lee = near_ > 0.02 ? foamOf(fp - normalize(sunway + 1e-4) * 0.07, much, near_) : foam;
      float folds = ink(fp + 1.3, 5.1).r * 0.6 + ink(fp, 1.7).r * 0.4;
      float lit = clamp(0.42 + (foam - lee) * 0.7 + 0.35 * dot(n, M_SUN_DIR) + 0.8 * (folds - 0.4), 0.0, 1.0);
      vec3 sunny = M_SUN / max(1.0, max(M_SUN.r, max(M_SUN.g, M_SUN.b)));
      sunny = mix(sunny, vec3(dot(sunny, vec3(0.3, 0.6, 0.1))) * vec3(0.98, 1.0, 1.02), 0.7);
      vec3 white = mix(M_SHADE * 0.95 + vec3(0.0, 0.07, 0.08), sunny * 0.93, lit) + moodLamps(vWorld, n) * 0.6;
      col = mix(col, mix(white, air.rgb, air.a), clamp(foam * (0.5 + 0.45 * much), 0.0, 0.95) * exp(-dist * 0.0012));
    }
    // Lamps lay a soft path on the surface.
    col += moodLamps(vWorld, n) * 0.1;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** `sea`: swell, surf along the shallows, and deep blue beyond them; `patch`: its finer sheet round the hero; `curl`: the crests that hang over, in place of the sheet there. */
export function waterMaterial(kind: 'still' | 'sea' | 'patch' | 'curl' = 'still'): THREE.ShaderMaterial {
  const defines: Record<string, number> = kind === 'still' ? {} : kind === 'sea' ? { SEA: 1 } : kind === 'patch' ? { SEA: 1, PATCH: 1 } : { SEA: 1, PATCH: 1, CURL: 1 };
  // They hide each other, not the world: what stands before them is read from its own depth.
  return new THREE.ShaderMaterial({ name: `${kind}-water`, defines, uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, depthTest: true, depthWrite: true, fog: false, toneMapped: false });
}

const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();

export class WaterPass extends Pass {
  private readonly copy: THREE.ShaderMaterial;

  constructor(private readonly view: THREE.PerspectiveCamera) {
    super('WaterPass');
    this.needsDepthTexture = true;
    this.copy = new THREE.ShaderMaterial({
      name: 'water-copy',
      uniforms: { uBase: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: 'uniform sampler2D uBase; varying vec2 vUv; void main() { gl_FragColor = texture2D(uBase, vUv); }',
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fullscreenMaterial = this.copy;
  }

  /** Is any water in the picture? */
  get inView(): boolean {
    _m.multiplyMatrices(this.view.projectionMatrix, this.view.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m);
    return waterScene.children.some((o) => o.visible && (!o.frustumCulled || _frustum.intersectsObject(o)));
  }

  /** Mirror quality: steps traced per pixel. */
  setQuality(steps: number): void {
    uniforms.uSteps.value = steps;
  }

  override setDepthTexture(depth: THREE.Texture): void {
    uniforms.uDepth.value = depth;
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null): void {
    paintWaterInk(renderer);
    waterField.render(renderer);
    uniforms.uFrame.value = input.texture;
    uniforms.uView.value.set(1 / input.width, 1 / input.height, this.view.near, this.view.far);
    uniforms.uProj.value.copy(this.view.projectionMatrix);
    this.copy.uniforms.uBase.value = input.texture;
    const auto = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.scene, this.camera);
    renderer.clearDepth();
    renderer.render(waterScene, this.view);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows;
  }

  override dispose(): void {
    this.copy.dispose();
    super.dispose();
  }
}
