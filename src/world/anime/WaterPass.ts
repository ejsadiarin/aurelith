import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { MOOD_GLSL } from './light';
import { LAMPS, MOOD } from './moods';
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
};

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
  attribute vec4 aFlow;  // direction xz, speed, ripple scale
  varying vec3 vWorld;
  varying vec4 vFlow;
  varying float vZ;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vFlow = aFlow;
    #ifdef SEA
    // The sea breathes: a slow tide, and each wave running a little up the sand.
    w.y += 0.05 * sin(M_TIME * 0.05) + aFlow.z * 0.055 * sin(M_TIME * 0.95 + position.x * 0.021 + 1.6 * sin(position.x * 0.007));
    vFlow.z = 0.12;
    #endif
    vWorld = w.xyz;
    vec4 v = viewMatrix * w;
    vZ = -v.z;
    gl_Position = projectionMatrix * v;
  }
`;

const FRAG = /* glsl */ `
  ${MOOD_GLSL}
  ${SKY_GLSL}
  uniform sampler2D uFrame;
  uniform highp sampler2D uDepth;
  uniform vec4 uView;
  uniform mat4 uProj;
  uniform float uSteps;
  varying vec3 vWorld;
  varying vec4 vFlow;
  varying float vZ;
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
  /** Distance to the nearest cell wall of a drifting net: caustics and foam lace. */
  float net(vec2 p, float t) {
    vec2 i = floor(p), f = fract(p);
    vec2 mg = vec2(0.0), mr = vec2(0.0);
    float md = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      vec2 o = vec2(hash21(i + g), hash21(i + g + 17.7));
      o = 0.5 + 0.42 * sin(t + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = mg + vec2(x, y);
      vec2 o = vec2(hash21(i + g), hash21(i + g + 17.7));
      o = 0.5 + 0.42 * sin(t + 6.2831 * o);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    return md;
  }
  float wave(vec2 p, vec2 dir, float t) {
    vec2 q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
    q += 0.6 * vec2(vnoise(q * 0.7 + t * 0.2), vnoise(q * 0.7 + 5.0));
    return vnoise(vec2(q.x * 1.25 - t * 0.9, q.y * 0.5)) + 0.45 * vnoise(vec2(q.x * 3.4 - t * 1.5, q.y * 1.7 + t * 0.15)) + 0.2 * vnoise(q * vec2(7.5, 5.0) - vec2(t * 2.2, 0.0));
  }
  void main() {
    vec2 uv = gl_FragCoord.xy * uView.xy;
    float sceneZ = linZ(uv);
    if (sceneZ < vZ) discard;
    vec3 eye = cameraPosition;
    vec3 ray = vWorld - eye;
    float dist = length(ray);
    vec3 dir = ray / dist;
    float flat_ = dist * 0.02 + 1.0;
    float t = M_TIME;
    vec2 flow = vFlow.xy;
    float speed = vFlow.z;
    vec2 at = (vWorld.xz - flow * t * speed) / vFlow.w;
    float e = 0.07 * flat_;
    vec2 wd = normalize(mix(vec2(0.8, 0.6), flow, clamp(speed, 0.0, 1.0)) + 1e-4);
    float wt = t * (0.55 + speed * 0.5);
    float h0 = wave(at, wd, wt);
    vec2 slope = vec2(wave(at + vec2(e, 0.0), wd, wt) - h0, wave(at + vec2(0.0, e), wd, wt) - h0) / e;
    float bump = (0.045 + 0.05 * min(speed, 1.5)) / flat_;
    vec3 n = normalize(vec3(-slope.x * bump, 1.0, -slope.y * bump));

    // The bed, bent under the ripples; never something that stands in front.
    vec3 bed0 = eye + ray * (sceneZ / vZ);
    float deep0 = vWorld.y - bed0.y;
    vec2 bend = slope * 0.022 * clamp(deep0, 0.0, 1.5) / (1.0 + dist * 0.12);
    vec2 uv1 = uv + bend;
    float z1 = linZ(uv1);
    if (z1 < vZ) { uv1 = uv; z1 = sceneZ; }
    vec3 bed = eye + ray * (z1 / vZ);
    float deep = max(vWorld.y - bed.y, 0.0);
    vec3 col = texture2D(uFrame, uv1).rgb;
    bool open_ = z1 > uView.w * 0.98;
    if (open_) deep = 30.0;
    vec4 air = moodHaze(ray, eye.y);
    float shade = 1.0;

    // Wet and webbed with light where it lies shallow.
    col *= mix(vec3(1.0), vec3(0.72, 0.8, 0.86), smoothstep(0.0, 0.25, deep));
    if (M_CAUSTIC > 0.01 && deep < 4.0) {
      vec2 q = bed.xz + 0.35 * vec2(vnoise(bed.xz * 1.3 + t * 0.3), vnoise(bed.xz * 1.3 + 9.0 - t * 0.25));
      float web = smoothstep(0.17, 0.0, net(q * 1.05, t * 0.9)) * 0.75 + smoothstep(0.16, 0.0, net(q * 1.9 + 4.0, t * 1.2)) * 0.45;
      col += (col + 0.1) * M_SUN * web * M_CAUSTIC * smoothstep(0.02, 0.35, deep) * smoothstep(4.0, 0.6, deep) * exp(-dist * 0.02);
    }
    float thick = deep * mix(1.0, 1.7, 1.0 - abs(dir.y));
    vec3 own = M_WATER;
    #ifdef SEA
    own = mix(own * vec3(1.1, 1.45, 1.4), own * vec3(0.16, 0.36, 0.74), smoothstep(2.5, 13.0, deep));
    // Slow swells, light on their backs.
    float swell = vnoise(vWorld.xz * vec2(0.022, 0.06) + vec2(t * 0.02, t * 0.16));
    own *= 0.86 + 0.3 * swell;
    #endif
    vec3 body = mix(own, air.rgb, air.a);
    col = mix(col, body, 1.0 - exp(-thick * M_WATER_K));

    // Mirror.
    vec3 r = reflect(dir, n);
    r.y = abs(r.y) + 0.01;
    vec3 seen = mix(moodSky(normalize(r)), air.rgb, air.a * 0.5);
    vec3 vp = (viewMatrix * vec4(vWorld, 1.0)).xyz;
    vec3 vr = normalize((viewMatrix * vec4(r, 0.0)).xyz);
    float jitter = hash21(gl_FragCoord.xy + fract(t) * 7.0);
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
        if (!sky) for (int k = 0; k < 4; k++) {
          stride *= 0.5;
          far_ += (-(vp + vr * far_).z > linZ(s)) ? -stride : stride;
          c = uProj * vec4(vp + vr * far_, 1.0);
          s = c.xy / c.w * 0.5 + 0.5;
        }
        vec2 rim = smoothstep(vec2(0.0), vec2(0.09), s) * smoothstep(vec2(0.0), vec2(0.09), 1.0 - s);
        seen = mix(seen, min(texture2D(uFrame, s).rgb, vec3(6.0)), rim.x * rim.y);
        break;
      }
    }
    float cosv = max(dot(-dir, n), 0.0);
    #ifdef SEA
    float fres = (0.03 + 0.46 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.6, deep);
    #else
    float fres = (0.03 + 0.82 * pow(1.0 - cosv, 4.0)) * smoothstep(0.0, 0.3, deep);
    #endif
    col = mix(col, seen, fres);

    // Foam: a lapping line, a broken second one, lace, and streaks on running water.
    float lap = sin(t * 0.9 + vnoise(vWorld.xz * 0.35) * 6.0) * 0.5 + 0.5;
    float wob = (vnoise(vWorld.xz * 1.6 + flow * -t * speed) - 0.5) * 0.22;
    float dd = deep + wob;
    float run = clamp(speed * 2.0, 0.0, 1.0);
    float foam = smoothstep(mix(0.1 + lap * 0.05, 0.05, run), 0.02, dd);
    foam = max(foam, smoothstep(0.035, 0.0, abs(dd - 0.2 - lap * 0.1)) * smoothstep(0.42, 0.6, vnoise(vWorld.xz * 1.9 + 3.0)) * 0.75);
    if (dd < 0.6 && dist < 60.0) foam = max(foam, smoothstep(0.07, 0.015, net(at * 1.4 + wob * 2.0, t * 0.6)) * smoothstep(mix(0.6, 0.25, run), 0.05, dd) * mix(0.5, 0.25, run));
    if (speed > 0.3) {
      vec2 q = vec2(dot(at, wd), dot(at, vec2(-wd.y, wd.x)));
      foam = max(foam, smoothstep(0.66, 0.8, vnoise(q * vec2(0.5, 3.4)) * 0.7 + vnoise(q * vec2(1.3, 8.0)) * 0.42) * 0.42 * smoothstep(0.3, 1.0, speed));
    }
    float white_ = 0.0;
    #ifdef SEA
    if (deep < 3.4) {
      // Lines of surf, running in along lines of equal depth.
      float off = deep / 0.045;
      float phase = off / 19.0 + t * 0.15 + 1.3 * vnoise(vWorld.xz * 0.018) + 0.16 * vnoise(vWorld.xz * 0.16 + 5.0);
      float f = fract(phase);
      float one = hash21(vec2(floor(phase), 3.0));
      float rise = smoothstep(70.0, 14.0, off) * (0.55 + 0.45 * one) * smoothstep(0.25, 0.5, vnoise(vWorld.xz * 0.03 + floor(phase) * 7.0) + 0.3 * smoothstep(30.0, 8.0, off));
      float lace = smoothstep(0.02, 0.2, net(vWorld.xz * 0.75 + vec2(0.0, t * 0.1), t * 0.5) * (1.0 + dist * 0.01));
      float crest = smoothstep(0.0, 0.03, f) * smoothstep(0.24, 0.06, f);
      float wake = smoothstep(0.02, 0.06, f) * smoothstep(0.55, 0.08, f) * (1.0 - lace) * 0.75;
      white_ = clamp(max(crest, wake) * rise, 0.0, 1.0);
      // The last thin sheet over the sand.
      white_ = max(white_, smoothstep(0.075, 0.0, deep) * (0.45 + 0.4 * lap));
    }
    #endif
    vec3 half_ = normalize(M_SUN_DIR - dir);
    float glint = smoothstep(0.35, 0.7, pow(max(dot(n, half_), 0.0), 900.0));
    vec3 white = mix(M_SHADE * 1.05, M_SUN, 0.72) + moodLamps(vWorld, n) * 0.6;
    col = mix(col, mix(white, air.rgb, air.a), clamp(max(foam * exp(-dist * 0.006), white_ * exp(-dist * 0.0012)), 0.0, 1.0) * 0.9);
    col += M_SUN * glint * 1.6 * (1.0 - air.a);
    // Lamps lay a soft path on the surface.
    col += moodLamps(vWorld, n) * 0.1;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** `sea`: swell, surf along the shallows, and deep blue beyond them. */
export function waterMaterial(sea = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ name: sea ? 'sea-water' : 'clear-water', defines: sea ? { SEA: 1 } : {}, uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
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
    renderer.render(waterScene, this.view);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows;
  }

  override dispose(): void {
    this.copy.dispose();
    super.dispose();
  }
}
