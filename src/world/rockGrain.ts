import * as THREE from 'three';

/**
 * Brushwork (#128, before: #78's rock grain). Everything made or hewn keeps
 * its painted vertex colour and gains the strokes of a brush, laid on from
 * three sides in object space (so they travel with a falling piece): broad
 * washes, dry streaks and, on rock, flat hewn planes with crisp borders and
 * dark beds. Mirrors `painted` in assets-src/blender/world/kit.py; the
 * strokes are public/assets/world/strokes.webp (R shards, G streaks, B beds,
 * A wash). Until they load, or without them, `uStrokesOn` is 0 and nothing
 * changes.
 */
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
blank.needsUpdate = true;
const flat = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
flat.needsUpdate = true;
const shared = { uStrokes: { value: blank as THREE.Texture }, uStrokesOn: { value: 0 }, uSlopes: { value: flat as THREE.Texture } };
let asked = false;

export interface GrainOptions {
  /** Metres per repeat. */
  scale: number;
  /** How far the washes darken and lighten the paint (0–1). */
  strength: number;
  /** Hewn planes, beds and nicks: rock 0.6–0.8, carpentry 0. */
  hew?: number;
  /** #233: built things: boards, plaster, tiles and stone, told apart by their paint; each gets its own grain and relief. */
  built?: boolean;
}

/** Texels along the slope picture, and what a full byte stands for (rise per repeat of the strokes). */
const SLOPES = { size: 256, most: 12 } as const;

/**
 * #251: how the hewn planes of the strokes (R) lean, worked out once from a softened copy: x and y in R and G. Asked for from pixel to
 * pixel in the shader, a slope comes in blocks of two, and close by in steps of the picture's 256 greys: dashes and stairs on every
 * cliff.
 */
function slopesOf(image: CanvasImageSource): THREE.DataTexture {
  const n = SLOPES.size;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, n, n);
  const pixels = c.getImageData(0, 0, n, n).data;
  let h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = pixels[i * 4] / 255;
  // Three passes of a box, wrapped at the edges: near enough to a bell.
  const wrap = (i: number): number => (i + n) % n;
  for (let pass = 0; pass < 3; pass++) for (const [ox, oy] of [[1, 0], [0, 1]]) {
    const out = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let k = -2; k <= 2; k++) sum += h[wrap(y + k * oy) * n + wrap(x + k * ox)];
      out[y * n + x] = sum / 5;
    }
    h = out;
  }
  const bytes = new Uint8Array(n * n * 4);
  const byte = (v: number): number => Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, v / SLOPES.most)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // Rows of a canvas run down, those of a texture up.
    const at = ((n - 1 - y) * n + x) * 4;
    bytes[at] = byte(((h[y * n + wrap(x + 1)] - h[y * n + wrap(x - 1)]) * n) / 2);
    bytes[at + 1] = byte(((h[wrap(y - 1) * n + x] - h[wrap(y + 1) * n + x]) * n) / 2);
    bytes[at + 2] = bytes[at + 3] = 255;
  }
  const texture = new THREE.DataTexture(bytes, n, n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function load(): void {
  if (asked || typeof document === 'undefined') return;
  asked = true;
  new THREE.TextureLoader().load(`${import.meta.env.BASE_URL ?? '/'}assets/world/strokes.webp`, (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    shared.uStrokes.value = t;
    shared.uSlopes.value = slopesOf(t.image as CanvasImageSource);
    shared.uStrokesOn.value = 1;
  });
}

export function withRockGrain<T extends THREE.MeshStandardMaterial>(material: T, o: GrainOptions): T {
  load();
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const f = (v: number): string => v.toFixed(3);
  const hew = o.hew ?? 0;
  // Whole cliffs (#232) also get relief: beds, joints, rain runs, moss on their ledges.
  const cliff = o.scale >= 10;
  const built = o.built ?? false;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainP;\nvarying vec3 vGrainN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vGrainP = transformed;
  vGrainN = objectNormal;
  #ifdef USE_INSTANCING
    vGrainP = mat3(instanceMatrix) * transformed + fract(instanceMatrix[3].xyz * 0.37) * 9.0;
    vGrainN = mat3(instanceMatrix) * objectNormal;
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainP;\nvarying vec3 vGrainN;\nuniform sampler2D uStrokes;\nuniform sampler2D uSlopes;\nvec3 grainG;\nuniform float uStrokesOn;\nfloat grainH;\nfloat grainK;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  grainH = 0.0;
  grainK = 0.0;
  if (uStrokesOn > 0.5) {
    vec3 gw = pow(abs(normalize(vGrainN)), vec3(5.0));
    gw /= gw.x + gw.y + gw.z;
    vec3 gp = vGrainP / ${f(o.scale)};
    // Strokes run upright on walls (texture up = world up).
    vec4 s = texture2D(uStrokes, gp.zy) * gw.x + texture2D(uStrokes, gp.xz) * gw.y + texture2D(uStrokes, gp.xy) * gw.z;
    float near = 1.0 - smoothstep(60.0, 220.0, length(vViewPosition)) * 0.6;
    diffuseColor.rgb *= 1.0 + ((s.r - 0.5) * 1.1 + (s.g - 0.5) * 0.8 + (s.a - 0.5) * 0.9) * ${f(o.strength)} * near;
    ${hew > 0 ? `
    float face = smoothstep(0.44, 0.5, s.r) * 0.5 + smoothstep(0.56, 0.61, s.r) * 0.5;
    vec3 hewn = diffuseColor.rgb * mix(vec3(0.66, 0.66, 0.82), vec3(1.2, 1.16, 1.07), face);
    diffuseColor.rgb = mix(diffuseColor.rgb, hewn, ${f(hew)} * near);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.6, 0.76), smoothstep(0.4, 0.33, s.b) * ${f(hew * 0.35)} * near);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.27, 1.18), smoothstep(0.6, 0.66, s.g) * ${f(hew * 0.6)} * near);` : ''}
    ${cliff ? `
    float gFar = length(vViewPosition);
    float gMid = exp(-gFar * 0.006), gNear = exp(-gFar * 0.035);
    vec3 gf = gp * 3.7 + 0.31;
    vec4 t = texture2D(uStrokes, gf.zy) * gw.x + texture2D(uStrokes, gf.xz) * gw.y + texture2D(uStrokes, gf.xy) * gw.z;
    vec3 gc = gp * 0.23;
    float drift = (texture2D(uStrokes, gc.zy) * gw.x + texture2D(uStrokes, gc.xz) * gw.y + texture2D(uStrokes, gc.xy) * gw.z).a;
    float up = normalize(vGrainN).y;
    float wall = 1.0 - smoothstep(0.5, 0.85, up);
    // Beds: harder and softer courses, wavering, broken by upright joints.
    float by = vGrainP.y * 0.25 + (drift - 0.5) * 4.0 + (s.a - 0.5) * 1.3 + (s.r - 0.5) * 0.5;
    float bed = abs(fract(by) - 0.5) * 2.0;
    float course = fract(sin(floor(by) * 91.7) * 4375.5);
    float gap = smoothstep(0.8, 1.0, bed) * wall * smoothstep(0.5, 0.75, s.a * 0.6 + t.a * 0.4 + (course - 0.5) * 0.4);
    float joint = smoothstep(0.38, 0.24, s.r) * wall * smoothstep(0.4, 0.62, t.a);
    vec3 rc = diffuseColor.rgb;
    rc *= mix(1.0, 0.86 + 0.26 * course, wall);
    rc *= 1.0 + ((t.r - 0.5) * 0.7 + (t.g - 0.5) * 0.6) * gMid;
    rc = mix(rc, rc * vec3(1.1, 0.93, 0.8), smoothstep(0.5, 0.68, drift) * 0.7);
    rc = mix(rc, rc * vec3(0.8, 0.88, 1.0), smoothstep(0.48, 0.34, drift) * 0.6);
    rc *= 1.0 - (gap * 0.42 + joint * 0.26) * (0.35 + 0.65 * gMid);
    float run = texture2D(uStrokes, vec2((vGrainP.x + vGrainP.z) * 0.11, vGrainP.y * 0.012)).r;
    rc *= 1.0 - 0.36 * smoothstep(0.52, 0.64, run) * wall;
    // Moss lies where water stays: ledges, and in cushions under them.
    float moss = smoothstep(0.38, 0.72, up + (t.a - 0.5) * 0.9 + (drift - 0.5) * 0.8) * 0.9;
    moss = max(moss, smoothstep(0.6, 0.72, s.a * 0.6 + t.a * 0.4) * smoothstep(-0.2, 0.3, up) * 0.6);
    rc = mix(rc, mix(vec3(0.09, 0.16, 0.05), vec3(0.3, 0.38, 0.1), t.a) * (0.8 + 0.5 * t.r), moss * 0.85);
    diffuseColor.rgb = rc;
    // #251: which way the hewn planes lean, metres of rise per metre, from the picture made for it (slopesOf).
    vec2 gX = texture2D(uSlopes, gp.zy).rg * 2.0 - 1.004, gY = texture2D(uSlopes, gp.xz).rg * 2.0 - 1.004, gZ = texture2D(uSlopes, gp.xy).rg * 2.0 - 1.004;
    grainG = (vec3(0.0, gX.y, gX.x) * gw.x + vec3(gY.x, 0.0, gY.y) * gw.y + vec3(gZ.x, gZ.y, 0.0) * gw.z) * ${f((SLOPES.most * 0.8) / o.scale)};
    grainK = 0.4 + 0.6 * gMid;` : ''}
    ${built ? `
    float bFar = length(vViewPosition);
    float bNear = exp(-bFar * 0.045), bMid = exp(-bFar * 0.012);
    vec3 bc = vColor.rgb;
    float bMax = max(bc.r, max(bc.g, bc.b)), bMin = min(bc.r, min(bc.g, bc.b));
    float bSat = (bMax - bMin) / max(bMax, 0.02);
    // Plaster and dressed stone are pale and grey; timber is dark, warm, never red as a tile.
    float pale = smoothstep(0.38, 0.22, bSat) * smoothstep(0.2, 0.42, bMax);
    float wood = smoothstep(0.3, 0.16, bMax) * smoothstep(0.3, 0.5, bSat) * smoothstep(0.0, 0.02, bc.r - bc.b) * smoothstep(0.24, 0.4, bc.g / max(bc.r, 0.02));
    vec3 b1 = vGrainP / 0.85;
    vec4 u = texture2D(uStrokes, b1.zy) * gw.x + texture2D(uStrokes, b1.xz) * gw.y + texture2D(uStrokes, b1.xy) * gw.z;
    // Fibres: the streaks drawn out along the board.
    vec3 b2 = vGrainP * vec3(3.1, 0.34, 3.1);
    vec4 w = texture2D(uStrokes, b2.zy) * gw.x + texture2D(uStrokes, vGrainP.xz * vec2(3.1, 0.34)) * gw.y + texture2D(uStrokes, b2.xy) * gw.z;
    float fibre = w.g * 0.55 + w.r * 0.45 - 0.5;
    diffuseColor.rgb *= 1.0 + wood * fibre * 1.5 * bMid;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.12, 0.86), wood * smoothstep(0.1, 0.3, fibre) * bMid);
    // Lime plaster: trowelled in clouds, rain-streaked, warmer low down.
    float cloudy = s.a * 0.6 + u.a * 0.4 - 0.5;
    diffuseColor.rgb *= 1.0 + pale * (cloudy * 0.42 + (u.r - 0.5) * 0.16 * bMid);
    float rain = texture2D(uStrokes, vec2((vGrainP.x + vGrainP.z) * 0.42, vGrainP.y * 0.045)).r;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.77, 0.74), pale * smoothstep(0.54, 0.68, rain) * 0.55 * (1.0 - gw.y));
    // Tiles, thatch, paint: no two alike, mossy where the weather lies.
    float rest = (1.0 - pale) * (1.0 - wood);
    diffuseColor.rgb *= 1.0 + rest * ((u.r - 0.5) * 0.5 + (u.g - 0.5) * 0.36) * bMid;
    // Paint brighter than white is a light (anime/light.ts): a stroke on pale plaster is none, or walls get glowing flakes by night.
    if (bMax <= 1.0) diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.0));
    float bUp = normalize(vGrainN).y;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.17, 0.06) * (0.7 + 0.7 * u.a), rest * smoothstep(0.6, 0.72, s.a * 0.65 + u.a * 0.35) * smoothstep(0.35, 0.7, bUp) * 0.5);
    grainH = (wood * fibre * 0.05 + pale * ((u.a - 0.5) * 0.05 + (u.r - 0.5) * 0.02) + rest * ((u.r - 0.5) * 0.06 + (u.g - 0.5) * 0.03)) * bNear;
    grainK = bNear;` : ''}
  }`);
    if (cliff) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying mat3 vGrainM;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vGrainM = normalMatrix;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying mat3 vGrainM;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (grainK > 0.0) {
    vec3 gG = vGrainM * grainG * grainK;
    normal = normalize(normal - gG + normal * dot(gG, normal));
  }`);
    } else if (built) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (grainK > 0.0) {
    vec3 gDx = dFdx(-vViewPosition), gDy = dFdy(-vViewPosition);
    vec3 gR1 = cross(gDy, normal), gR2 = cross(normal, gDx);
    float gDet = dot(gDx, gR1);
    vec3 gG = sign(gDet) * (dFdx(grainH) * gR1 + dFdy(grainH) * gR2) * grainK;
    // A steep step in one pixel is a seam of the picture, not of the stone: the steeper, the less of it is believed.
    float gL = length(gG) / max(abs(gDet), 1e-6);
    vec3 gNew = abs(gDet) * normal - gG / (1.0 + gL * gL * 0.8);
    // A far rail thinner than a pixel has no slope to ask for: 0 / 0 there was a white cloud in the bloom (#235).
    float gLen = length(gNew);
    if (gLen > 1e-9 && gLen < 1e9) normal = gNew / gLen;
  }`);
    }
  };
  material.customProgramCacheKey = () => `${key}|strokes7-${o.scale}-${o.strength}-${hew}-${built}`;
  return material;
}
