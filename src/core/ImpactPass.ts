/**
 * Screen-space anime impact pass (#6).
 *
 * One full-screen shader handles flash, inversion, two-tone ink with speed
 * lines, crack overlays, chromatic aberration and radial blur. Timing is
 * counted in rendered frames by `PostFx`, not wall-clock milliseconds.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export type ImpactMode = 'none' | 'flash' | 'invert' | 'ink' | 'crack';

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uCenter;
uniform vec3 uAccent;
uniform float uFlash;
uniform float uInvert;
uniform float uInk;
uniform float uCrack;
uniform float uChroma;
uniform float uBlur;
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 uv = vUv;
  vec2 delta = uv - uCenter;
  float dist = length(delta);
  vec2 dir = dist > 0.0001 ? delta / dist : vec2(0.0);

  // Radial blur: six taps marching toward the impact point.
  vec3 base = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = float(i) / 5.0;
    float weight = 1.0 - t * 0.5;
    vec2 sampleUv = uv - dir * uBlur * t * 0.028;
    base += texture2D(tDiffuse, sampleUv).rgb * weight;
    total += weight;
  }
  base /= max(total, 0.0001);

  // Chromatic aberration grows with distance from the contact point.
  float split = uChroma * (0.0025 + dist * 0.012);
  vec3 color;
  color.r = texture2D(tDiffuse, uv + dir * split).r;
  color.g = texture2D(tDiffuse, uv).g;
  color.b = texture2D(tDiffuse, uv - dir * split).b;
  color = mix(base, color, step(0.001, uChroma));

  // Per-channel inversion.
  color = mix(color, vec3(1.0) - color, uInvert);

  // Two-tone ink: posterised silhouette, accent edges and radial speed lines.
  if (uInk > 0.001) {
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 ink = mix(vec3(0.015, 0.02, 0.025), vec3(0.98, 0.94, 0.84), smoothstep(0.30, 0.62, lum));
    ink = mix(ink, uAccent, smoothstep(0.62, 0.92, lum) * 0.55);
    float angle = atan(delta.y, delta.x);
    float lines = smoothstep(0.86, 1.0, sin(angle * 29.0 + noise(vec2(angle * 3.0, dist * 9.0)) * 4.0) * 0.5 + 0.5);
    lines *= smoothstep(0.08, 0.45, dist) * (1.0 - smoothstep(0.7, 0.98, dist));
    ink = mix(ink, vec3(1.0), lines * 0.5);
    color = mix(color, ink, uInk);
  }

  // Cataclysm glass-crack overlay: a few thin radial fractures + two rings.
  if (uCrack > 0.001) {
    float angle = atan(delta.y, delta.x);
    float wobble = noise(vec2(angle * 2.5, dist * 4.0)) * 0.05;
    float spokes = abs(fract(angle / 6.28318 * 19.0 + wobble) - 0.5);
    float rays = smoothstep(0.465, 0.5, spokes) * (1.0 - smoothstep(0.08, 1.0, dist));
    float ring = abs(fract(dist * 7.0) - 0.5);
    rays += smoothstep(0.47, 0.5, ring) * smoothstep(0.08, 0.35, dist) * 0.45;
    color = mix(color, mix(vec3(1.0), uAccent, 0.25), clamp(rays, 0.0, 1.0) * uCrack * 0.42);
  }

  // Radial white flash centred on the hit.
  float radial = 1.0 - smoothstep(0.0, 0.72, dist);
  color += vec3(uFlash) * radial * 0.92;
  color += uAccent * uFlash * 0.12;

  gl_FragColor = vec4(color, 1.0);
}
`;

export class ImpactPass extends ShaderPass {
  private framesLeft = 0;
  private mode: ImpactMode = 'none';

  constructor() {
    super(
      new THREE.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: null },
          uCenter: { value: new THREE.Vector2(0.5, 0.5) },
          uAccent: { value: new THREE.Color('#fff3c9') },
          uFlash: { value: 0 },
          uInvert: { value: 0 },
          uInk: { value: 0 },
          uCrack: { value: 0 },
          uChroma: { value: 0 },
          uBlur: { value: 0 },
          uTime: { value: 0 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      }),
    );
  }

  get active(): boolean {
    return this.framesLeft > 0;
  }

  /** Queue an impact for a fixed number of rendered frames. */
  play(
    mode: ImpactMode,
    options: {
      center?: { x: number; y: number };
      frames?: number;
      intensity?: number;
      accent?: string;
      chroma?: number;
      blur?: number;
    } = {},
  ): void {
    const uniforms = this.material.uniforms;
    this.mode = mode;
    this.framesLeft = Math.max(1, Math.round(options.frames ?? 2));
    const center = options.center ?? { x: 0.5, y: 0.5 };
    uniforms['uCenter'].value.set(center.x, center.y);
    const intensity = Math.max(0, Math.min(1.5, options.intensity ?? 1));
    uniforms['uFlash'].value = mode === 'flash' ? intensity : 0;
    uniforms['uInvert'].value = mode === 'invert' ? intensity : 0;
    uniforms['uInk'].value = mode === 'ink' ? intensity : 0;
    uniforms['uCrack'].value = mode === 'crack' ? intensity : 0;
    uniforms['uChroma'].value = Math.max(0, options.chroma ?? (mode === 'none' ? 0 : 0.35)) * intensity;
    uniforms['uBlur'].value = Math.max(0, options.blur ?? (mode === 'crack' ? 1 : 0.35)) * intensity;
    uniforms['uAccent'].value.set(options.accent ?? '#fff3c9');
    uniforms['uTime'].value = performance.now() * 0.001;
  }

  /** Called after each composer render. */
  tick(): void {
    if (this.framesLeft <= 0) return;
    this.framesLeft -= 1;
    if (this.framesLeft > 0) return;
    const uniforms = this.material.uniforms;
    this.mode = 'none';
    uniforms['uFlash'].value = 0;
    uniforms['uInvert'].value = 0;
    uniforms['uInk'].value = 0;
    uniforms['uCrack'].value = 0;
    uniforms['uChroma'].value = 0;
    uniforms['uBlur'].value = 0;
  }

  get currentMode(): ImpactMode {
    return this.mode;
  }
}
