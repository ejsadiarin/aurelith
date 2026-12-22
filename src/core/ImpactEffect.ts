/**
 * Screen-space anime impact frames (#6) as a pmndrs `Effect` (#19).
 *
 * One shader handles flash, inversion, two-tone ink with speed lines, crack
 * overlays, chromatic aberration and radial blur. It samples the input at
 * other UVs (a convolution), so it gets its own `EffectPass`, which `PostFx`
 * enables only while an impact is playing: idle frames pay nothing. Timing
 * is counted in rendered frames, not wall-clock milliseconds.
 */
import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

export type ImpactMode = 'none' | 'flash' | 'invert' | 'ink' | 'crack';

const FRAGMENT = /* glsl */ `
uniform vec2 uCenter;
uniform vec3 uAccent;
uniform float uFlash;
uniform float uInvert;
uniform float uInk;
uniform float uCrack;
uniform float uChroma;
uniform float uBlur;

float impactHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float impactNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(impactHash(i), impactHash(i + vec2(1.0, 0.0)), f.x),
             mix(impactHash(i + vec2(0.0, 1.0)), impactHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// The look was tuned on display (sRGB) values; the buffers are linear.
vec3 toDisplay(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 delta = uv - uCenter;
  float dist = length(delta);
  vec2 dir = dist > 0.0001 ? delta / dist : vec2(0.0);

  // Radial blur: six taps marching toward the impact point.
  vec3 base = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = float(i) / 5.0;
    float weight = 1.0 - t * 0.5;
    base += texture2D(inputBuffer, uv - dir * uBlur * t * 0.028).rgb * weight;
    total += weight;
  }
  base /= max(total, 0.0001);

  // Chromatic aberration grows with distance from the contact point.
  float split = uChroma * (0.0025 + dist * 0.012);
  vec3 color;
  color.r = texture2D(inputBuffer, uv + dir * split).r;
  color.g = inputColor.g;
  color.b = texture2D(inputBuffer, uv - dir * split).b;
  color = toDisplay(mix(base, color, step(0.001, uChroma)));

  color = mix(color, vec3(1.0) - color, uInvert);

  // Two-tone ink: posterised silhouette, accent edges and radial speed lines.
  if (uInk > 0.001) {
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 ink = mix(vec3(0.015, 0.02, 0.025), vec3(0.98, 0.94, 0.84), smoothstep(0.30, 0.62, lum));
    ink = mix(ink, uAccent, smoothstep(0.62, 0.92, lum) * 0.55);
    float angle = atan(delta.y, delta.x);
    float lines = smoothstep(0.86, 1.0, sin(angle * 29.0 + impactNoise(vec2(angle * 3.0, dist * 9.0)) * 4.0) * 0.5 + 0.5);
    lines *= smoothstep(0.08, 0.45, dist) * (1.0 - smoothstep(0.7, 0.98, dist));
    ink = mix(ink, vec3(1.0), lines * 0.5);
    color = mix(color, ink, uInk);
  }

  // Cataclysm glass-crack overlay: thin radial fractures and two rings.
  if (uCrack > 0.001) {
    float angle = atan(delta.y, delta.x);
    float wobble = impactNoise(vec2(angle * 2.5, dist * 4.0)) * 0.05;
    float spokes = abs(fract(angle / 6.28318 * 19.0 + wobble) - 0.5);
    float rays = smoothstep(0.465, 0.5, spokes) * (1.0 - smoothstep(0.08, 1.0, dist));
    float ring = abs(fract(dist * 7.0) - 0.5);
    rays += smoothstep(0.47, 0.5, ring) * smoothstep(0.08, 0.35, dist) * 0.45;
    color = mix(color, mix(vec3(1.0), uAccent, 0.25), clamp(rays, 0.0, 1.0) * uCrack * 0.42);
  }

  // Radial white flash centred on the hit.
  float radial = 1.0 - smoothstep(0.0, 0.72, dist);
  color += mix(uAccent, vec3(1.0), 0.35) * uFlash * radial * 0.3;
  color += uAccent * uFlash * 0.12;

  outputColor = vec4(toLinear(color), inputColor.a);
}
`;

export interface ImpactOptions {
  center?: { x: number; y: number };
  frames?: number;
  intensity?: number;
  accent?: string;
  chroma?: number;
  blur?: number;
}

export class ImpactEffect extends Effect {
  private framesLeft = 0;
  private mode: ImpactMode = 'none';
  /** Settings → Impact frames (#9). */
  allowed = true;

  constructor() {
    super('ImpactEffect', FRAGMENT, {
      blendFunction: BlendFunction.SET,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([
        ['uCenter', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['uAccent', new THREE.Uniform(new THREE.Color('#fff3c9'))],
        ['uFlash', new THREE.Uniform(0)],
        ['uInvert', new THREE.Uniform(0)],
        ['uInk', new THREE.Uniform(0)],
        ['uCrack', new THREE.Uniform(0)],
        ['uChroma', new THREE.Uniform(0)],
        ['uBlur', new THREE.Uniform(0)],
      ]),
    });
  }

  get active(): boolean {
    return this.allowed && this.framesLeft > 0;
  }

  get currentMode(): ImpactMode {
    return this.mode;
  }

  private u(name: string): THREE.Uniform {
    return this.uniforms.get(name)!;
  }

  /** Queue an impact for a fixed number of rendered frames. */
  play(mode: ImpactMode, options: ImpactOptions = {}): void {
    this.mode = mode;
    this.framesLeft = Math.max(1, Math.round(options.frames ?? 2));
    const center = options.center ?? { x: 0.5, y: 0.5 };
    (this.u('uCenter').value as THREE.Vector2).set(center.x, center.y);
    const intensity = Math.max(0, Math.min(1.5, options.intensity ?? 1));
    this.u('uFlash').value = mode === 'flash' ? intensity : 0;
    this.u('uInvert').value = mode === 'invert' ? intensity : 0;
    this.u('uInk').value = mode === 'ink' ? intensity : 0;
    this.u('uCrack').value = mode === 'crack' ? intensity : 0;
    this.u('uChroma').value = Math.max(0, options.chroma ?? (mode === 'none' ? 0 : 0.35)) * intensity;
    this.u('uBlur').value = Math.max(0, options.blur ?? (mode === 'crack' ? 1 : 0.35)) * intensity;
    (this.u('uAccent').value as THREE.Color).set(options.accent ?? '#fff3c9');
  }

  /** Called after each composer render. */
  tick(): void {
    if (this.framesLeft <= 0) return;
    this.framesLeft -= 1;
    if (this.framesLeft > 0) return;
    this.mode = 'none';
    for (const name of ['uFlash', 'uInvert', 'uInk', 'uCrack', 'uChroma', 'uBlur']) this.u(name).value = 0;
  }
}
