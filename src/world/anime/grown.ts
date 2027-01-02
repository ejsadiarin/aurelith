import * as THREE from 'three';

/**
 * Real surfaces for what stands in a forest (#299): bark, dead wood, rock and moss from pictures (CC0, `scripts/assets/deepwood-surfaces.py`), and
 * the flesh of mushrooms. A model says with its vertex alpha what a face is made of (`assets-src/blender/world/deepwood.py`) and with its colour how much light
 * reaches it, how mossy and how pale it is. With texture coordinates (metres) the grain follows the piece; without, the picture is laid on from three sides.
 * Moss grows by itself: on what looks up, in the hollows of the relief, and where the model asks for it. Until the pictures are there, plain tones stand in.
 */
export const SURFACES = ['bark', 'fir', 'dead', 'rock', 'moss'] as const;
/** Metres one repeat covers. */
const TILE = [1.9, 1.5, 1.7, 2.6, 1.15] as const;

const grownUniforms = { uGrown: { value: plain(false) as THREE.DataArrayTexture }, uRelief: { value: plain(true) as THREE.DataArrayTexture } };

function plain(relief: boolean): THREE.DataArrayTexture {
  const tones = [[62, 38, 24], [54, 32, 24], [72, 50, 32], [60, 56, 54], [42, 52, 12]];
  return strip(new Uint8Array(tones.flatMap((t) => (relief ? [128, 128, 128, 255] : [...t, 255]))), 1, !relief);
}

function strip(data: Uint8Array, size: number, srgb: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, SURFACES.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

async function decode(url: string, size: number, srgb: boolean): Promise<THREE.DataArrayTexture | null> {
  const answer = await fetch(url);
  if (!answer.ok) return null;
  const tall = size * SURFACES.length;
  const bitmap = await createImageBitmap(await answer.blob(), { resizeWidth: size, resizeHeight: tall, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = new OffscreenCanvas(size, tall);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = c?.getImageData(0, 0, size, tall).data;
  return pixels ? strip(new Uint8Array(pixels.buffer), size, srgb) : null;
}

let pending: Promise<void> | null = null;
/** The pictures, once. */
export function loadSurfaces(base: string, size = 1024): Promise<void> {
  return (pending ??= (async () => {
    const [color, relief] = await Promise.all([decode(`${base}assets/world/deepwood-surfaces.webp`, size, true), decode(`${base}assets/world/deepwood-relief.webp`, size, false)]);
    if (!color || !relief) return;
    grownUniforms.uGrown.value.dispose();
    grownUniforms.uRelief.value.dispose();
    grownUniforms.uGrown.value = color;
    grownUniforms.uRelief.value = relief;
  })().catch(() => undefined));
}

const PARS = /* glsl */ `
varying vec3 vGrAt;
varying vec3 vGrN;
varying vec2 vGrUv;
uniform mediump sampler2DArray uGrown;
uniform mediump sampler2DArray uRelief;
float grOpen, grThrough, grGloss, grLit;
vec3 grWet;
vec3 grNormal;
float grHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(grHash(i), grHash(i + vec3(1, 0, 0)), f.x), mix(grHash(i + vec3(0, 1, 0)), grHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(grHash(i + vec3(0, 0, 1)), grHash(i + vec3(1, 0, 1)), f.x), mix(grHash(i + vec3(0, 1, 1)), grHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** A picture laid on from three sides: colour in \`c\`, its relief added to the world normal. */
void grSides(float layer, float tile, vec3 n, out vec3 c, out float h, out vec3 bent, float deep) {
  vec3 w = pow(abs(n), vec3(5.0));
  w /= w.x + w.y + w.z;
  vec3 p = vGrAt / tile;
  vec3 x = texture(uGrown, vec3(p.zy, layer)).rgb, y = texture(uGrown, vec3(p.xz, layer)).rgb, z = texture(uGrown, vec3(p.xy, layer)).rgb;
  vec3 rx = texture(uRelief, vec3(p.zy, layer)).rgb, ry = texture(uRelief, vec3(p.xz, layer)).rgb, rz = texture(uRelief, vec3(p.xy, layer)).rgb;
  c = x * w.x + y * w.y + z * w.z;
  h = rx.b * w.x + ry.b * w.y + rz.b * w.z;
  rx = rx * 2.0 - 1.0; ry = ry * 2.0 - 1.0; rz = rz * 2.0 - 1.0;
  bent = normalize(n + deep * (vec3(0.0, rx.y, rx.x) * w.x + vec3(ry.x, 0.0, -ry.y) * w.y + vec3(rz.x, rz.y, 0.0) * w.z));
}
`;

const SKIN = /* glsl */ `
#include <color_fragment>
{
  float what = vColor.a;
  vec3 n = normalize(vGrN);
  if (!gl_FrontFacing) n = -n;
  float away = length(vViewPosition);
  grNormal = n;
  grOpen = 1.0; grThrough = 0.0; grGloss = 0.05; grLit = 0.0; grWet = vec3(0.0);
  if (what > 0.475) {
    float layer = what > 0.925 ? 0.0 : what > 0.775 ? 1.0 : what > 0.625 ? 2.0 : 3.0;
    float tile = what > 0.925 ? ${TILE[0].toFixed(2)} : what > 0.775 ? ${TILE[1].toFixed(2)} : what > 0.625 ? ${TILE[2].toFixed(2)} : ${TILE[3].toFixed(2)};
    vec3 c, bent;
    float h;
    if (abs(vGrUv.x) + abs(vGrUv.y) > 1e-4) {
      vec2 at = vGrUv / tile;
      c = texture(uGrown, vec3(at, layer)).rgb;
      vec3 r = texture(uRelief, vec3(at, layer)).rgb;
      h = r.b;
      // Where u and v run on the surface, in the world.
      vec3 dx = dFdx(vGrAt), dy = dFdy(vGrAt);
      vec2 ux = dFdx(at), uy = dFdy(at);
      vec3 px = cross(dy, n), py = cross(n, dx);
      vec3 T = px * ux.x + py * uy.x, B = px * ux.y + py * uy.y;
      float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
      bent = normalize(n + 1.5 * (T * k * (r.x * 2.0 - 1.0) + B * k * (r.y * 2.0 - 1.0)));
    } else grSides(layer, tile, n, c, h, bent, 1.35);
    float rock = step(layer, 3.5) * step(2.5, layer);
    // Broad tones, so that no repeat shows; the model's own light and paleness.
    float broad = grNoise(vGrAt * 0.45) * 0.6 + grNoise(vGrAt * 1.3 + 7.0) * 0.4;
    c *= (0.84 + 0.5 * vColor.b + 0.34 * (broad - 0.5));
    c = mix(c, c * mix(vec3(1.16, 0.96, 0.8), vec3(0.84, 0.98, 1.1), grNoise(vGrAt * 0.21 + 30.0)), 0.5);
    // Deep in the relief it is dark, close by.
    float cleft = mix(1.0, smoothstep(0.18, 0.56, h) * 0.5 + 0.5, exp(-away * 0.035));
    // Moss: on what looks up, where the model wants it, first in the hollows.
    float want = (vColor.g - 0.5) * 1.5 + n.y * 0.72 + (grNoise(vGrAt * 0.8 + 3.0) - 0.5) * 0.75 + (grNoise(vGrAt * 3.1) - 0.5) * 0.4 - (h - 0.5) * 0.45;
    float moss = smoothstep(0.3, 0.62, want);
    if (moss > 0.004) {
      vec3 mc, mb;
      float mh;
      grSides(4.0, ${TILE[4].toFixed(2)}, n, mc, mh, mb, 1.1);
      mc *= mix(vec3(0.62, 0.74, 0.62), vec3(1.34, 1.16, 0.72), grNoise(vGrAt * 1.1 + 11.0)) * (0.7 + 0.6 * mh);
      c = mix(c, mc, moss);
      bent = normalize(mix(bent, mb, moss));
      cleft = mix(cleft, 1.0, moss * 0.6);
    }
    diffuseColor.rgb = c;
    grOpen = mix(0.5, 1.22, vColor.r) * cleft;
    diffuseColor.rgb *= mix(0.62, 1.0, vColor.r);
    grNormal = normalize(mix(n, bent, exp(-away * 0.012)));
    grGloss = rock * (1.0 - moss) * 0.34;
    if (rock > 0.5) {
      // Wet: dark in the clefts, the sky on every edge that looks up to it.
      diffuseColor.rgb *= mix(1.3, 1.0, moss);
      vec3 look = normalize(vGrAt - cameraPosition);
      float sky = pow(1.0 - abs(dot(look, grNormal)), 3.0) * smoothstep(-0.1, 0.7, reflect(look, grNormal).y);
      grWet = M_HORIZON * sky * 0.35 * (1.0 - moss) * vColor.r;
    }
  } else {
    vec3 c = vColor.rgb;
    float speck = grNoise(vGrAt * 34.0) * 0.5 + grNoise(vGrAt * 9.0) * 0.5;
    c *= 1.0 + (speck - 0.5) * 0.34 * exp(-away * 0.06);
    c *= 0.9 + 0.2 * grNoise(vGrAt * 1.7);
    bool cap = what > 0.325;
    bool glow = what < 0.175;
    // Light runs through the flesh: most where it is thin.
    float thin = smoothstep(0.35, 0.8, vColor.g);
    grThrough = (cap ? 0.7 : 0.9) + 1.5 * thin * thin;
    grOpen = 1.0;
    // In the shade too the light inside it stays warm: coral, never olive.
    c *= vec3(1.16, 0.98, 0.9);
    // Fine fibres from the foot to the rim.
    c *= 0.9 + 0.2 * smoothstep(0.3, 0.7, grNoise(vec3(vGrUv.x * 26.0, vGrUv.y * 2.0, 3.0)));
    grGloss = cap ? 0.5 : 0.1;
    // The sun on its upper side is seen from below as an apricot glow.
    grLit = (0.12 + 0.42 * thin) * smoothstep(0.25, -0.6, dot(n, M_SUN_DIR));
    if (!cap) c = mix(c, c * vec3(1.3, 0.92, 0.72), 0.6);
    // No paint brighter than white: that would be a lamp. By night they glow softly from within.
    c = min(c, vec3(0.99));
    grWet = c * mix(vec3(0.46, 0.34, 0.3) * (0.3 + 0.8 * thin) * min(M_SUN.r, 1.3), vec3(0.1 + 0.34 * thin), 1.0 - smoothstep(0.35, 0.85, M_SUN.g));
    if (glow) { c *= 1.9; grThrough = 0.0; grLit = 0.0; grWet = vec3(0.0); }
    diffuseColor.rgb = c;
  }
}
`;

/** One material for all solid pieces; instanced or not. */
export function grown(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, dithering: true, side: THREE.DoubleSide });
  m.name = 'grown';
  m.defines = { ...m.defines, ANIME_OPEN: 'grOpen', ANIME_THROUGH: 'grThrough', ANIME_EDGE: 'vec2(0.02, 0.5)' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, grownUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrAt;\nvarying vec3 vGrN;\nvarying vec2 vGrUv;\nattribute vec2 aMetres;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  mat4 grM = modelMatrix;
  #ifdef USE_INSTANCING
    grM = grM * instanceMatrix;
  #endif
  vGrAt = (grM * vec4(position, 1.0)).xyz;
  vGrN = mat3(grM) * objectNormal;
  vGrUv = aMetres;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', SKIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 1.0 - grGloss;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * M_SUN * grLit + grWet;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(grNormal, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'aurelith-grown-5';
  return m;
}
