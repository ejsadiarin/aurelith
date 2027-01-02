import * as THREE from 'three';
import { GUST_GLSL, gustUniforms } from './gust';

/**
 * The magical forest's leaves (#299): cards out of one atlas (`assets-src/blender/world/deepwood_cards.py`), coloured here. A card's vertex colour: how much light it
 * gets, how far it sways, a number of its own. The atlas: red how light a leaf is, green petal or leaf, blue a number of each leaf's own.
 */
export interface Leafage {
  /** Leaves: deep inside, body, sunlit tip. */
  lo: number;
  mid: number;
  hi: number;
  /** Petals: deep, lit. */
  petal?: [number, number];
  /** How strongly the sun shines through (1 as leaves do). */
  through?: number;
  /** Shines by itself by night. */
  glow?: number;
}

const leafUniforms = { uLeaves: { value: blank() }, uLeafClock: { value: 0 } };
const shade = new THREE.MeshDepthMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, map: leafUniforms.uLeaves.value });

function blank(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([150, 0, 128, 0]), 1, 1);
  t.needsUpdate = true;
  return t;
}

let asked = false;
/** The atlas, once; nothing is drawn before it is there. */
export function loadLeaves(base: string): void {
  if (asked || typeof document === 'undefined') return;
  asked = true;
  new THREE.TextureLoader().load(`${base}assets/world/deepwood-leaves.webp`, (t) => {
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    leafUniforms.uLeaves.value.dispose();
    leafUniforms.uLeaves.value = t;
    shade.map = t;
    shade.needsUpdate = true;
  });
}

export const tellLeaves = (time: number): void => void (leafUniforms.uLeafClock.value = time);
/** What casts a leaf's shadow. */
export const leafShade = (): THREE.Material => shade;

const lin = (hex: number): THREE.Color => new THREE.Color(hex);

export function leafage(look: Leafage): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, dithering: true });
  m.name = 'leafage';
  m.defines = { ...m.defines, ANIME_GROWN: '', ANIME_OPEN: 'lfOpen', ANIME_THROUGH: 'lfThrough', ANIME_EDGE: 'vec2(0.0, 0.5)' };
  const own = {
    uLo: { value: lin(look.lo) }, uMid: { value: lin(look.mid) }, uHi: { value: lin(look.hi) },
    uPetLo: { value: lin(look.petal?.[0] ?? look.mid) }, uPetHi: { value: lin(look.petal?.[1] ?? look.hi) },
    uThrough: { value: new THREE.Vector2(look.through ?? 1, look.glow ?? 0) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, leafUniforms, gustUniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aMetres;\nvarying vec2 vLfUv;\nvarying vec3 vLfAt;\nuniform float uLeafClock;\n${GUST_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vLfUv = aMetres;
  mat4 lfM = modelMatrix;
  #ifdef USE_INSTANCING
    lfM = lfM * instanceMatrix;
  #endif
  vec3 lfAt = (lfM * vec4(position, 1.0)).xyz;
  // Slow waves of air for the whole plant, a tremble at the tips.
  float lfWave = sin(uLeafClock * 0.9 + lfAt.x * 0.13 + lfAt.z * 0.09) * 0.6 + sin(uLeafClock * 1.7 + lfAt.x * 0.31 - lfAt.z * 0.22) * 0.4;
  float lfShake = sin(uLeafClock * 3.3 + color.b * 40.0 + lfAt.y * 2.0);
  float lfSway = color.g * color.g;
  vec3 lfPush = vec3(0.16 * lfWave + 0.05, -0.05 * abs(lfWave), 0.1 * lfWave) * lfSway + vec3(lfShake, 0.0, -lfShake) * 0.018 * lfSway;
  vec2 lfGust = gustAt(lfAt.xz);
  lfPush.xz += lfGust * lfSway * 0.5;
  transformed += transpose(mat3(lfM)) * lfPush / max(dot(lfM[0].xyz, lfM[0].xyz), 1e-4);
  vLfAt = lfAt;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vLfUv;\nvarying vec3 vLfAt;\nuniform sampler2D uLeaves;\nuniform vec3 uLo, uMid, uHi, uPetLo, uPetHi;\nuniform vec2 uThrough;\nfloat lfOpen, lfThrough;`)
      .replace('#include <color_fragment>', /* glsl */ `
  vec4 leaf = texture2D(uLeaves, vLfUv);
  // Far off a card keeps its cover.
  vec2 lfStep = fwidth(vLfUv) * 2048.0;
  float lfFar = max(0.0, log2(max(max(lfStep.x, lfStep.y), 1e-3)));
  if (leaf.a * (1.0 + lfFar * 0.28) < 0.45) discard;
  float lfTone = clamp(leaf.r * 0.72 + vColor.r * 0.5 - 0.12, 0.0, 1.0);
  vec3 lfC = lfTone < 0.5 ? mix(uLo, uMid, lfTone * 2.0) : mix(uMid, uHi, lfTone * 2.0 - 1.0);
  // No two leaves, no two plants have quite one colour.
  lfC *= mix(vec3(0.86, 0.98, 1.08), vec3(1.16, 1.04, 0.8), fract(leaf.b * 3.0 + vColor.b));
  lfC *= 0.86 + 0.28 * vColor.b;
  vec3 lfP = mix(uPetLo, uPetHi, smoothstep(0.25, 0.95, leaf.r)) * (0.82 + 0.36 * vColor.b);
  float lfPetal = smoothstep(0.35, 0.65, leaf.g);
  diffuseColor.rgb = mix(lfC, lfP, lfPetal);
  lfOpen = mix(0.5, 1.12, vColor.r) * mix(1.0, 1.15, lfPetal);
  lfThrough = uThrough.x * (0.35 + 0.9 * leaf.r) * mix(0.35, 1.0, vColor.r);`)
      // Lit as one crown, from both sides alike.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\n  vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lfP * lfPetal * uThrough.y * (1.0 - smoothstep(0.3, 0.8, M_SUN.g));');
  };
  m.customProgramCacheKey = () => 'aurelith-leafage-1';
  return m;
}
