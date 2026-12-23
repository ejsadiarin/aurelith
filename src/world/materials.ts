import * as THREE from 'three';
import { withRockGrain } from './rockGrain';
import { PAL, SUN_DIR } from './palette';
import { withSoftEdges } from './softShade';

export interface WindUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
}

export function makeWindUniforms(): WindUniforms {
  return { uTime: { value: 0 }, uWindStrength: { value: 1 } };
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
    shader.uniforms.uWindStrength = wind.uWindStrength;
    shader.vertexShader = `uniform float uTime;\nuniform float uWindStrength;\nvarying float vCloudShade;\n${shader.vertexShader}`;
    shader.fragmentShader = `varying float vCloudShade;\n${shader.fragmentShader}`;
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
        float gust = (sin(phase) * 0.7 + sin(phase * 1.73 + 1.7) * 0.3) * uWindStrength;
        float bend = pow(bladeH, 1.35) * ${amount.toFixed(3)};
        transformed.x += gust * bend;
        transformed.z += cos(phase * 0.83 + 0.6) * bend * 0.55 * uWindStrength;
        `
        : `
        float phase = uTime * 0.62 + position.x * 0.11 + position.z * 0.09;
        float gust = (sin(phase) * 0.7 + sin(phase * 1.61 + 2.1) * 0.3) * uWindStrength;
        transformed.x += gust * ${amount.toFixed(3)};
        transformed.z += cos(phase * 0.77 + 1.2) * ${(amount * 0.55).toFixed(3)} * uWindStrength;
        transformed.y += sin(phase * 1.4) * ${(amount * 0.18).toFixed(3)};
        `;
    const cloud = `
        #ifdef USE_INSTANCING
          vec4 cloudWorld = instanceMatrix * vec4(transformed, 1.0);
        #else
          vec4 cloudWorld = vec4(transformed, 1.0);
        #endif
        cloudWorld = modelMatrix * cloudWorld;
        float cloudBig = sin(cloudWorld.x * 0.045 + uTime * 0.055) * cos(cloudWorld.z * 0.039 - uTime * 0.043);
        float cloudFine = sin((cloudWorld.x + cloudWorld.z) * 0.087 + uTime * 0.072);
        float cloudField = smoothstep(0.2, 0.82, 0.5 + cloudBig * 0.28 + cloudFine * 0.16);
        vCloudShade = (1.0 - cloudField * 0.13) * (0.985 + 0.035 * gust);
    `;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>${inject}${cloud}`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n  diffuseColor.rgb *= vCloudShade;',
    );
    // #19: thin blades and leaves glow when backlit by the sun (translucency).
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      #if NUM_DIR_LIGHTS > 0
        float backlit = clamp(dot(normalize(-vViewPosition), directionalLights[0].direction), 0.0, 1.0);
        totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * pow(backlit, 3.0) * ${kind === 'canopy' ? '0.09' : '0.14'};
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `aurelith-wind-${kind}-${amount}`;
  material.needsUpdate = true;
}

export function createStoneMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
    dithering: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vStoneWorld;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 stoneWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        stoneWorld = instanceMatrix * stoneWorld;
      #endif
      vStoneWorld = (modelMatrix * stoneWorld).xyz;
      `,
    );
    shader.fragmentShader = `varying vec3 vStoneWorld;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        float grain = sin(vStoneWorld.x * 2.7 + vStoneWorld.y * 4.1 + vStoneWorld.z * 3.3)
                    + sin(vStoneWorld.y * 9.2 - vStoneWorld.x * 4.4) * 0.5;
        grain = grain * 0.5 + 0.5;
        float fleck = fract(sin(dot(vStoneWorld.xz, vec2(41.3, 289.1))) * 43758.5453);
        diffuseColor.rgb *= 0.945 + grain * 0.055 + fleck * 0.025;
        float lichen = smoothstep(0.68, 0.96, sin(vStoneWorld.y * 1.7 + vStoneWorld.x * 0.3) * 0.5 + 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.98, 0.84), lichen * 0.07);
      }`,
    );
  };
  material.customProgramCacheKey = () => 'aurelith-stone-grain';
  return withSoftEdges(withRockGrain(material, { scale: 4.2, strength: 0.34, bump: 0.42 }), { radius: 0.07, wear: 0.16, foot: 0.75, climb: 0.7 });
}

export function createGoldMaterial(emissiveIntensity = 0.28): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.72,
    emissive: new THREE.Color(0xd68a2a),
    emissiveIntensity,
    dithering: true,
  });
}

export function createWoodMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    dithering: true,
  });
  return withSoftEdges(m, { radius: 0.05, wear: 0.1, foot: 0.7, climb: 0.6 });
}

export function createFoliageMaterial(wind: WindUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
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
        float edge = pow(max(0.0, sin(vUv.x * 3.14159)), 1.8);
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
