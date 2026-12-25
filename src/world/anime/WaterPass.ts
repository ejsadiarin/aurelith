import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { MOOD_GLSL } from './light';
import { SWASH_GLSL } from './swash';
import { LAMPS, MOOD } from './moods';
import { FIELD_GLSL, fieldUniforms, waterField } from './WaterField';
import { inkUniforms, paintWaterInk } from './waterInk';
import { SKY_GLSL } from '../Sky';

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
  #endif
  void main() {
    vFlow = aFlow;
    #ifdef SEA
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
  void main() {
    #if defined( SEA ) && ! defined( PATCH )
    // Near the hero the finer sheet lies here instead.
    vec2 xz_ = vWorld.xz;
    vec2 inPatch = abs(xz_ - uPatch.xy);
    if (max(inPatch.x, inPatch.y) < uPatch.z - 2.4) discard;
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
    #endif
    if (stirred) {
      float e = 0.11;
      vec2 g = vec2(fieldAt(vWorld + vec3(e, 0.0, 0.0)).r - fieldAt(vWorld - vec3(e, 0.0, 0.0)).r, fieldAt(vWorld + vec3(0.0, 0.0, e)).r - fieldAt(vWorld - vec3(0.0, 0.0, e)).r) / (2.0 * e);
      slope += clamp(g, -1.3, 1.3) * 0.72;
    }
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
    bool open_ = z1 > uView.w * 0.98;
    if (open_) deep = 30.0;
    vec4 air = moodHaze(ray, eye.y);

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
    much += lip * 1.25;
    // Tongues of it spill down the face, further the longer it breaks.
    float tongue = ink(vec2(vSea.x * 1.6, crest.y * 0.35 + crest.x * 5.0), 7.0).r;
    much += vSea.z * smoothstep(-1.0 - 4.2 * tongue, -0.6 - 2.0 * tongue, crest.y) * smoothstep(0.6, -0.4, crest.y) * (0.35 + 0.75 * tongue);
    // What it leaves behind on the water, thinning.
    much += seaBreak(off, crest.z * 1.12) * smoothstep(-0.4, 0.8, behind) * exp(-max(behind, 0.0) * 0.19) * 0.82;
    much += smoothstep(58.0, 24.0, off) * smoothstep(0.52, 0.8, ink(xz + vec2(0.0, t * 0.2), 31.0).a) * 0.24;
    // On the sand: a thick white edge in front, lace behind it, gone as it drains.
    float beach = smoothstep(12.0, 6.0, off);
    float runs = beach * smoothstep(0.0, 0.05, s_) * smoothstep(1.0, 0.5, s_);
    much += smoothstep(0.1, 0.005, deep) * max(runs, 0.25 * beach) * 1.25;
    much += smoothstep(0.44, 0.03, deep) * (runs * 0.6 + 0.08) * smoothstep(17.0, 7.0, off);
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
    much = clamp(much, 0.0, 1.35);
    float foam = foamOf(fp, much, near_);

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
    // Glass green where the sand shines through, emerald over the shelf, then the blue drops away.
    float open2 = dot(own, vec3(0.3333));
    vec3 glassy = open2 * vec3(0.4, 2.0, 1.62), jade = open2 * vec3(0.02, 0.98, 0.78), abyss = open2 * vec3(0.012, 0.21, 0.5);
    float drop_ = smoothstep(1.7, 3.6, deep);
    own = mix(mix(glassy, jade, smoothstep(0.4, 1.7, deep)), abyss, drop_);
    // The bed itself is seen through green glass, greener with every hand of depth.
    col *= mix(vec3(1.0), vec3(0.22, 1.0, 0.9), 1.0 - exp(-deep * 1.1));
    own *= 0.78 + 0.44 * ink(xz + vec2(0.0, t * 0.5), 74.0).a;
    // Light comes through a wave as it stands up: green glass under the lip.
    float face = smoothstep(-3.4, -0.4, crest.y) * smoothstep(0.9, -0.3, crest.y) * crest.z;
    own += glassy * face * (0.45 + 0.6 * vSea.z);
    absorb *= mix(1.25, 1.9, drop_) + face * 0.9;
    #endif
    vec3 body = mix(own, air.rgb, air.a);
    col = mix(col, body, 1.0 - exp(-thick * absorb));

    // Mirror.
    // Smoother than it is, or what stands on the shore comes back as crumbs.
    float cosv = max(dot(-dir, n), 0.0);
    #ifdef SEA
    float fres = (0.03 + 0.5 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.6, deep);
    #else
    float fres = (0.03 + 0.82 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.3, deep);
    #endif
    // Looking down there is next to nothing to see in it, under thick foam nothing.
    if (fres * (1.0 - foam) > 0.035) {
      vec3 r = reflect(dir, normalize(mix(n, up, 0.62 + 0.26 * smoothstep(8.0, 50.0, dist))));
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
          vec2 soft = vec2(uView.x, uView.y * 2.0) * 2.0;
          vec3 found = texture2D(uFrame, s).rgb * 0.4 + (texture2D(uFrame, s + soft).rgb + texture2D(uFrame, s - soft).rgb) * 0.3;
          hit = rim.x * rim.y * sure * mix(1.0, 0.6, smoothstep(10.0, 60.0, far_));
          seen = min(found, vec3(6.0));
          break;
        }
      }
      if (hit < 0.99) seen = mix(mix(moodSky(normalize(r)), air.rgb, air.a * 0.5), seen, hit);
      col = mix(col, seen, fres);
    } else col = mix(col, M_SKY, fres);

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

/** `sea`: swell, surf along the shallows, and deep blue beyond them; `patch`: its finer sheet round the hero. */
export function waterMaterial(kind: 'still' | 'sea' | 'patch' = 'still'): THREE.ShaderMaterial {
  const defines: Record<string, number> = kind === 'still' ? {} : kind === 'sea' ? { SEA: 1 } : { SEA: 1, PATCH: 1 };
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
