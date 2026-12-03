import * as THREE from 'three';
import { PAL, SUN_DIR } from './palette';

export interface WindUniforms {
  uTime: { value: number };
}

export function makeWindUniforms(): WindUniforms {
  return { uTime: { value: 0 } };
}

/**
 * Inject a light vertex sway. `kind: 'grass'` uses local blade height;
 * `kind: 'canopy'` sways whole world-space leaf clusters.
 */
export function withWind(
  material: THREE.Material,
  wind: WindUniforms,
  kind: 'grass' | 'canopy' | 'reed',
  amount: number,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
    const inject =
      kind === 'grass' || kind === 'reed'
        ? `
        #ifdef USE_INSTANCING
          vec3 windOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 windOrigin = position;
        #endif
        float bladeH = clamp(position.y, 0.0, 1.4);
        float phase = uTime * ${kind === 'reed' ? '1.05' : '1.8'} + windOrigin.x * 0.34 + windOrigin.z * 0.27;
        float gust = sin(phase) * 0.7 + sin(phase * 1.73 + 1.7) * 0.3;
        float bend = pow(bladeH, 1.35) * ${amount.toFixed(3)};
        transformed.x += gust * bend;
        transformed.z += cos(phase * 0.83 + 0.6) * bend * 0.55;
        `
        : `
        float phase = uTime * 0.62 + position.x * 0.11 + position.z * 0.09;
        float gust = sin(phase) * 0.7 + sin(phase * 1.61 + 2.1) * 0.3;
        transformed.x += gust * ${amount.toFixed(3)};
        transformed.z += cos(phase * 0.77 + 1.2) * ${(amount * 0.55).toFixed(3)};
        transformed.y += sin(phase * 1.4) * ${(amount * 0.18).toFixed(3)};
        `;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${inject}`);
  };
  material.customProgramCacheKey = () => `aurelith-wind-${kind}-${amount}`;
  material.needsUpdate = true;
}

export function createStoneMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
    dithering: true,
  });
}

export function createGoldMaterial(emissiveIntensity = 0.28): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.3,
    metalness: 0.72,
    emissive: new THREE.Color(0xd68a2a),
    emissiveIntensity,
    dithering: true,
  });
}

export function createWoodMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.94,
    metalness: 0,
    dithering: true,
  });
}

export function createFoliageMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.82,
    metalness: 0,
    dithering: true,
  });
  withWind(m, wind, 'canopy', 0.12);
  return m;
}

export function createGrassMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x203416),
    emissiveIntensity: 0.24,
    dithering: true,
  });
  withWind(m, wind, 'grass', 0.12);
  return m;
}

export function createReedMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x172b22),
    emissiveIntensity: 0.2,
    dithering: true,
  });
  withWind(m, wind, 'reed', 0.2);
  return m;
}

/* ------------------------------------------------------------------ */
/* Cloth                                                               */
/* ------------------------------------------------------------------ */

const clothVert = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  varying vec3 vColor;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPhase;
  #include <fog_pars_vertex>
  void main() {
    vColor = color;
    vUv = uv;
    vPhase = aPhase;
    vec3 p = position;
    float weight = pow(clamp(uv.y, 0.0, 1.0), 1.35);
    float s = sin(uTime * 1.65 + aPhase + position.x * 0.21 + position.z * 0.16);
    float c = cos(uTime * 1.12 + aPhase * 1.7 + position.x * 0.09);
    p.x += s * 0.36 * weight;
    p.z += c * 0.26 * weight;
    p.y += abs(s) * 0.045 * weight;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorldPos = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const clothFrag = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  varying vec3 vColor;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vPhase;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec3 normal = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    if (!gl_FrontFacing) normal = -normal;
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndl = max(dot(normal, uSunDir), 0.0);
    float halo = pow(max(dot(viewDir, -uSunDir), 0.0), 2.4);
    float weave = sin(vUv.y * 86.0 + sin(vUv.x * 17.0) * 2.2) * 0.5 + 0.5;
    vec3 base = vColor * (1.0 - weave * 0.035);
    vec3 col = base * (uSkyColor * 0.62 + uSunColor * (0.28 + 0.84 * ndl));
    col += base * uSunColor * halo * 0.42;
    // torn lower hem eats into the silk
    float tear = step(0.045, vUv.y);
    gl_FragColor = vec4(col, 0.94 * tear);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    #include <dithering_fragment>
  }
`;

export function createClothMaterial(): THREE.ShaderMaterial {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
      uSunColor: { value: new THREE.Color(0xffd7a1) },
      uSkyColor: { value: new THREE.Color(0x8aa7b7) },
    },
  ]);
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: clothVert,
    fragmentShader: clothFrag,
    vertexColors: true,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    fog: true,
  });
}

/* ------------------------------------------------------------------ */
/* Sprite / glow helpers                                               */
/* ------------------------------------------------------------------ */

export function createGlowSprite(
  texture: THREE.Texture,
  color: number,
  opacity: number,
): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map: texture,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
}

export function makeLightShaftMaterial(color: number, height: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uHeight: { value: height },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uHeight;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float edge = pow(sin(vUv.x * 3.14159), 1.8);
        float rise = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float bands = 0.8 + 0.2 * sin(vUv.y * 40.0 - uTime * 2.2 + vUv.x * 9.0);
        float shimmer = 0.88 + 0.12 * sin(uTime * 1.3 + vUv.y * 18.0);
        float a = edge * rise * bands * shimmer * uOpacity;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
  });
}

export const GOLD_COLOR = new THREE.Color(PAL.gold);
export const AETHER_COLOR = new THREE.Color(PAL.aether);
export const EMBER_COLOR = new THREE.Color(PAL.ember);
