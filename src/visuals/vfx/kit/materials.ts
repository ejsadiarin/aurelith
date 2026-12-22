import * as THREE from 'three';
import { vfxNoise } from './noise';

/**
 * VFX shader library (#16). Every material takes a three-stop colour ramp,
 * an intensity (HDR, > 1 blooms) and a time uniform; the life uniform drives
 * alpha erosion against scrolling noise, so shapes eat away with hard,
 * stylised edges instead of fading uniformly (anticipation → release →
 * impact → dissipation all read from one `uLife` sweep).
 *
 *   ScrollingNoise  two-layer scrolling noise × a procedural shape mask
 *                   (arc · beam · ring · disc · ribbon · sigil) with erosion
 *   Fresnel shell   rim-lit sphere/dome with crawling noise (orbs, domes)
 *   Toon fire       posterised (3-band) noise flame with a hard edge
 *   Water           stylised flowing ribbon: foam edges and streaks
 *   Lightning       flickering ribbon core with a hot white centre
 *   Crack           cellular ground cracks with a cooling emissive glow
 *   Dissolve        `applyDissolve(material)` patch: noise threshold + edge band
 */

export type VfxShape = 'arc' | 'beam' | 'ring' | 'disc' | 'ribbon' | 'sigil';

const SHAPE_IDS: Record<VfxShape, number> = { arc: 0, beam: 1, ring: 2, disc: 3, ribbon: 4, sigil: 5 };

export interface RampOptions {
  /** Hot core colour. */
  core?: THREE.ColorRepresentation;
  /** Body colour. */
  mid?: THREE.ColorRepresentation;
  /** Edge colour (fringe). */
  edge?: THREE.ColorRepresentation;
  intensity?: number;
}

export interface ScrollOptions extends RampOptions {
  shape: VfxShape;
  /** Noise scroll (uv/s) for the two layers. */
  scrollA?: [number, number];
  scrollB?: [number, number];
  /** Noise tiling for the two layers. */
  tileA?: [number, number];
  tileB?: [number, number];
  /** Edge hardness: 0 soft, 1 razor (anime cel edge). */
  hardness?: number;
  blending?: THREE.Blending;
  side?: THREE.Side;
  depthTest?: boolean;
}

const COMMON = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uLife;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uEdge;
  uniform float uReveal;
  vec3 ramp(float t) {
    return t < 0.5 ? mix(uEdge, uMid, t * 2.0) : mix(uMid, uCore, t * 2.0 - 1.0);
  }
`;

const SCROLL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SCROLL_FRAG = /* glsl */ `
  ${COMMON}
  uniform int uShape;
  uniform vec2 uScrollA;
  uniform vec2 uScrollB;
  uniform vec2 uTileA;
  uniform vec2 uTileB;
  uniform float uHard;
  varying vec2 vUv;
  float shapeMask(vec2 uv) {
    if (uShape == 0) {
      // Crescent: u along the arc, v across. Thick in the middle, tapered tips,
      // the leading edge (v → 1) sharp, the trailing edge feathered.
      float w = pow(sin(3.14159 * clamp(uv.x, 0.0, 1.0)), 0.7);
      float lead = smoothstep(1.0, 0.82, uv.y);
      float trail = smoothstep(1.0 - w, 1.0 - w * 0.4, uv.y);
      return lead * trail;
    }
    if (uShape == 1) {
      float across = 1.0 - abs(uv.y - 0.5) * 2.0;
      return pow(clamp(across, 0.0, 1.0), 1.4) * smoothstep(0.0, 0.04, uv.x) * smoothstep(1.0, 0.92, uv.x);
    }
    if (uShape == 2) {
      // v radial across the band.
      float band = 1.0 - abs(uv.y - 0.5) * 2.0;
      return pow(clamp(band, 0.0, 1.0), 1.2);
    }
    if (uShape == 3) {
      float r = length(uv - 0.5) * 2.0;
      return clamp(1.0 - r, 0.0, 1.0);
    }
    if (uShape == 4) {
      float across = 1.0 - abs(uv.y - 0.5) * 2.0;
      float taper = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.7, uv.x);
      return clamp(across, 0.0, 1.0) * taper;
    }
    // Sigil: concentric rings and spokes, crisp.
    vec2 p = uv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    float rings = smoothstep(0.04, 0.0, abs(r - 0.92)) + smoothstep(0.03, 0.0, abs(r - 0.7)) + smoothstep(0.025, 0.0, abs(r - 0.38));
    float spokes = smoothstep(0.06, 0.0, abs(sin(a * 6.0 + uTime * 0.8))) * step(0.38, r) * step(r, 0.7);
    float runes = step(0.74, r) * step(r, 0.88) * step(0.55, texture2D(uNoise, vec2(a * 0.9 + uTime * 0.05, r * 0.3)).g);
    return clamp(rings + spokes * 0.8 + runes, 0.0, 1.0) * step(r, 1.0);
  }
  void main() {
    if (vUv.x > uReveal) discard;
    float mask = shapeMask(vUv);
    // The sweeping head burns hot while it is still revealing.
    float head = uReveal < 0.999 ? smoothstep(uReveal - 0.12, uReveal, vUv.x) : 0.0;
    float n1 = texture2D(uNoise, vUv * uTileA + uScrollA * uTime).r;
    float n2 = texture2D(uNoise, vUv * uTileB + uScrollB * uTime).b;
    float n = n1 * 0.6 + n2 * 0.6;
    float body = mask * (0.55 + n * 0.75);
    // Erosion: the threshold climbs with life; hard edges for the cel look.
    float threshold = uLife * 1.05;
    float width = mix(0.22, 0.03, uHard);
    float alpha = smoothstep(threshold, threshold + width, body);
    if (alpha < 0.01) discard;
    float heat = clamp(body * 0.9 - uLife * 0.35 + head * 0.6, 0.0, 1.0);
    vec3 color = ramp(heat) * uIntensity;
    // A thin bright rim right at the eroding edge.
    float rim = smoothstep(threshold + width * 2.5, threshold + width, body) * step(0.02, uLife);
    color += uCore * rim * uIntensity * 0.6;
    gl_FragColor = vec4(color, alpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function rampUniforms(opts: RampOptions): Record<string, THREE.IUniform> {
  return {
    uNoise: { value: vfxNoise() },
    uTime: { value: 0 },
    uLife: { value: 0 },
    uOpacity: { value: 1 },
    uReveal: { value: 1 },
    uIntensity: { value: opts.intensity ?? 1.6 },
    uCore: { value: new THREE.Color(opts.core ?? 0xffffff) },
    uMid: { value: new THREE.Color(opts.mid ?? 0xffd59a) },
    uEdge: { value: new THREE.Color(opts.edge ?? 0xff8a4a) },
  };
}

export function scrollingNoise(opts: ScrollOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: `vfx-scroll-${opts.shape}`,
    uniforms: {
      ...rampUniforms(opts),
      uShape: { value: SHAPE_IDS[opts.shape] },
      uScrollA: { value: new THREE.Vector2(...(opts.scrollA ?? [-1.2, 0])) },
      uScrollB: { value: new THREE.Vector2(...(opts.scrollB ?? [-0.6, 0.15])) },
      uTileA: { value: new THREE.Vector2(...(opts.tileA ?? [2, 1])) },
      uTileB: { value: new THREE.Vector2(...(opts.tileB ?? [1, 2])) },
      uHard: { value: opts.hardness ?? 0.7 },
    },
    vertexShader: SCROLL_VERT,
    fragmentShader: SCROLL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: opts.depthTest ?? true,
    blending: opts.blending ?? THREE.AdditiveBlending,
    side: opts.side ?? THREE.DoubleSide,
  });
}

/* ---- Fresnel shell ---------------------------------------------------- */

const FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec3 vPos;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewV = normalize(-mv.xyz);
    vPos = position;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRESNEL_FRAG = /* glsl */ `
  ${COMMON}
  uniform float uPower;
  uniform float uFill;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec3 vPos;
  void main() {
    float f = 1.0 - abs(dot(normalize(vNormalV), normalize(vViewV)));
    float rim = pow(f, uPower);
    vec3 dir = normalize(vPos);
    vec2 suv = vec2(atan(dir.z, dir.x) * 0.159 + 0.5, dir.y * 0.5 + 0.5);
    float n = texture2D(uNoise, suv * vec2(3.0, 2.0) + vec2(uTime * 0.21, -uTime * 0.37)).r;
    float crawl = texture2D(uNoise, suv * vec2(5.0, 3.0) - vec2(uTime * 0.13, uTime * 0.29)).g;
    float body = rim + uFill * (0.35 + n * 0.65) + smoothstep(0.75, 0.95, crawl) * 0.5 * uFill;
    float threshold = uLife;
    float alpha = smoothstep(threshold, threshold + 0.08, body * (0.6 + n * 0.6));
    if (alpha < 0.01) discard;
    vec3 color = ramp(clamp(rim * 1.2 + n * 0.25, 0.0, 1.0)) * uIntensity;
    gl_FragColor = vec4(color, alpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function fresnelShell(opts: RampOptions & { power?: number; fill?: number; blending?: THREE.Blending; side?: THREE.Side }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'vfx-fresnel',
    uniforms: { ...rampUniforms(opts), uPower: { value: opts.power ?? 2.2 }, uFill: { value: opts.fill ?? 0.25 } },
    vertexShader: FRESNEL_VERT,
    fragmentShader: FRESNEL_FRAG,
    transparent: true,
    depthWrite: false,
    blending: opts.blending ?? THREE.AdditiveBlending,
    side: opts.side ?? THREE.FrontSide,
  });
}

/* ---- Sun surface -------------------------------------------------------- */

const SUN_FRAG = /* glsl */ `
  ${COMMON}
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec3 vPos;
  float layer(vec3 p, float t) {
    vec3 b = pow(abs(normalize(vPos)), vec3(4.0));
    b /= b.x + b.y + b.z;
    return texture2D(uNoise, p.yz + t).r * b.x + texture2D(uNoise, p.xz - t).r * b.y + texture2D(uNoise, p.xy + vec2(-t, t)).r * b.z;
  }
  void main() {
    float facing = clamp(dot(normalize(vNormalV), normalize(vViewV)), 0.0, 1.0);
    vec3 p = normalize(vPos);
    // Boiling cells pushed about by a slower flow, darker filaments between them.
    float flow = layer(p * 0.42, uTime * 0.035);
    float cells = layer(p * 1.5 + flow * 0.5, -uTime * 0.06);
    float fine = layer(p * 3.6 + cells * 0.35, uTime * 0.09);
    float heat = clamp(flow * 0.55 + cells * 0.55 + fine * 0.3 - 0.2, 0.0, 1.0);
    heat *= mix(0.55, 1.05, pow(facing, 0.6));
    vec3 color = mix(vec3(0.55, 0.045, 0.005), vec3(2.1, 0.42, 0.03), smoothstep(0.18, 0.42, heat));
    color = mix(color, vec3(3.4, 1.55, 0.25), smoothstep(0.4, 0.62, heat));
    color = mix(color, vec3(4.6, 3.4, 1.5), smoothstep(0.62, 0.85, heat));
    // The limb burns redder and flares.
    color += vec3(2.6, 0.7, 0.08) * pow(1.0 - facing, 3.0);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** A boiling star (Dawnbringer): opaque, with its own depth. */
export function sunSurface(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ name: 'vfx-sun', uniforms: rampUniforms({}), vertexShader: FRESNEL_VERT, fragmentShader: SUN_FRAG });
}

/* ---- Toon fire / energy ---------------------------------------------- */

const FIRE_FRAG = /* glsl */ `
  ${COMMON}
  varying vec2 vUv;
  void main() {
    // Flames rise along v; three hard bands.
    vec2 uv = vUv;
    float n = texture2D(uNoise, uv * vec2(2.0, 1.4) + vec2(0.0, -uTime * 1.3)).r;
    float n2 = texture2D(uNoise, uv * vec2(3.0, 2.2) + vec2(uTime * 0.2, -uTime * 2.1)).a;
    float shape = (1.0 - uv.y) * (1.0 - abs(uv.x - 0.5) * 1.6);
    float f = shape * (0.7 + n * 0.6) + n2 * 0.25 - uLife * 0.9;
    float band = f > 0.62 ? 1.0 : f > 0.42 ? 0.6 : f > 0.24 ? 0.3 : 0.0;
    if (band <= 0.0) discard;
    gl_FragColor = vec4(ramp(band) * uIntensity, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function toonFire(opts: RampOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'vfx-toon-fire',
    uniforms: rampUniforms({ core: 0xfff6d8, mid: 0xffb347, edge: 0xd2452a, ...opts }),
    vertexShader: SCROLL_VERT,
    fragmentShader: FIRE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/* ---- Stylised water ribbon ------------------------------------------- */

const WATER_FRAG = /* glsl */ `
  ${COMMON}
  varying vec2 vUv;
  void main() {
    if (vUv.x > uReveal) discard;
    vec2 uv = vUv;
    float across = abs(uv.y - 0.5) * 2.0;
    float taper = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.75, uv.x);
    float flow = texture2D(uNoise, uv * vec2(3.0, 1.0) + vec2(-uTime * 1.6, 0.0)).b;
    float cells = texture2D(uNoise, uv * vec2(4.0, 1.5) + vec2(-uTime * 0.9, uTime * 0.1)).g;
    float body = (1.0 - across) * taper;
    float threshold = uLife;
    float alpha = smoothstep(threshold, threshold + 0.06, body * (0.7 + flow * 0.5));
    if (alpha < 0.01) discard;
    // Foam: the outer band and bright cell crests, hard edged.
    float foam = step(0.72, across + flow * 0.18) + step(0.86, cells) * step(across, 0.6);
    vec3 water = mix(uEdge, uMid, clamp(1.0 - across + flow * 0.3, 0.0, 1.0));
    vec3 color = mix(water, uCore, clamp(foam, 0.0, 1.0)) * uIntensity;
    gl_FragColor = vec4(color, alpha * uOpacity * mix(0.78, 1.0, foam));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function waterRibbon(opts: RampOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'vfx-water',
    uniforms: rampUniforms({ core: 0xf4fdff, mid: 0x5fd2ff, edge: 0x1f6fb8, intensity: 1.25, ...opts }),
    vertexShader: SCROLL_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/* ---- Lightning ribbon -------------------------------------------------- */

const LIGHTNING_FRAG = /* glsl */ `
  ${COMMON}
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    if (vUv.x > uReveal) discard;
    float across = abs(vUv.y - 0.5) * 2.0;
    float flicker = 0.65 + 0.35 * step(0.45, fract(sin(floor(uTime * 30.0) + uSeed) * 43758.5453));
    float core = smoothstep(0.35, 0.0, across);
    float glow = smoothstep(1.0, 0.0, across);
    float n = texture2D(uNoise, vec2(vUv.x * 4.0 - uTime * 6.0, vUv.y)).a;
    float alpha = (core + glow * 0.45 * (0.6 + n * 0.8)) * flicker * (1.0 - uLife);
    if (alpha < 0.01) discard;
    vec3 color = mix(uMid, uCore, core) * uIntensity;
    gl_FragColor = vec4(color, alpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function lightningRibbon(opts: RampOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'vfx-lightning',
    uniforms: { ...rampUniforms({ core: 0xffffff, mid: 0x9ad8ff, edge: 0x4a7dff, intensity: 2.4, ...opts }), uSeed: { value: Math.random() * 100 } },
    vertexShader: SCROLL_VERT,
    fragmentShader: LIGHTNING_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/* ---- Ground cracks ---------------------------------------------------- */

const CRACK_FRAG = /* glsl */ `
  ${COMMON}
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float a = atan(p.y, p.x);
    // Radial fissures: cellular seams warped along the angle, thinning outward.
    vec2 cuv = vec2(a * 0.32 + uSeed, r * 0.55);
    float cells = texture2D(uNoise, cuv * vec2(2.0, 1.0)).g;
    float seam = smoothstep(0.5, 0.62, 1.0 - cells);
    float spokes = smoothstep(0.08, 0.0, abs(fract(a * 1.1 + texture2D(uNoise, vec2(r * 0.4, uSeed)).r * 0.6) - 0.5) - 0.42);
    float crack = max(seam * 0.9, spokes) * smoothstep(1.0, 0.55, r) * step(0.08, r);
    // The glow cools from the centre outward as life rises.
    float cool = smoothstep(uLife * 1.3 - 0.2, uLife * 1.3 + 0.1, 1.0 - r);
    float alpha = crack * uOpacity;
    if (alpha < 0.02) discard;
    vec3 hot = ramp(clamp(cool * 1.2, 0.0, 1.0)) * uIntensity * (0.25 + cool);
    // Dark char where the glow has gone.
    vec3 color = mix(vec3(0.05, 0.035, 0.03), hot, clamp(cool + 0.15, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function groundCrack(opts: RampOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'vfx-crack',
    uniforms: { ...rampUniforms({ core: 0xfff1c2, mid: 0xffa24a, edge: 0xb33a1c, intensity: 2, ...opts }), uSeed: { value: Math.random() } },
    vertexShader: SCROLL_VERT,
    fragmentShader: CRACK_FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.NormalBlending,
  });
}

/* ---- Dissolve (patch any built-in material) ---------------------------- */

export interface DissolveUniforms {
  uDissolve: THREE.IUniform<number>;
}

/**
 * Noise-threshold dissolve with an emissive edge band, patched into a
 * built-in material. Returns the uniform to drive (0 intact → 1 gone).
 */
export function applyDissolve(
  material: THREE.Material,
  opts: { edge?: THREE.ColorRepresentation; width?: number; scale?: number; key?: string } = {},
): DissolveUniforms {
  const uniforms: DissolveUniforms = { uDissolve: { value: 0 } };
  const edge = new THREE.Color(opts.edge ?? 0xff8a4a);
  const width = opts.width ?? 0.08;
  const scale = opts.scale ?? 1.6;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = uniforms.uDissolve;
    shader.uniforms.uDissolveNoise = { value: vfxNoise() };
    shader.uniforms.uDissolveEdge = { value: edge };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDissolvePos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDissolvePos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uDissolve;\nuniform sampler2D uDissolveNoise;\nuniform vec3 uDissolveEdge;\nvarying vec3 vDissolvePos;',
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        if (uDissolve > 0.0) {
          vec3 dp = vDissolvePos * ${scale.toFixed(3)};
          float dn = texture2D(uDissolveNoise, dp.xz + dp.y * 0.37).r * 0.6 + texture2D(uDissolveNoise, dp.xy * 0.7).a * 0.4;
          if (dn < uDissolve) discard;
          float band = 1.0 - smoothstep(0.0, ${width.toFixed(3)}, dn - uDissolve);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uDissolveEdge * 2.4, band);
        }`,
      );
  };
  material.customProgramCacheKey = () => `vfx-dissolve-${opts.key ?? 'default'}`;
  material.needsUpdate = true;
  return uniforms;
}

/** Shared time for every library material (set once per frame). */
export function tickMaterial(material: THREE.ShaderMaterial, elapsed: number): void {
  material.uniforms.uTime.value = elapsed;
}
