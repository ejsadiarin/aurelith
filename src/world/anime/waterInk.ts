import * as THREE from 'three';

/**
 * What the water is painted with (#153), drawn once on the GPU, tileable:
 *
 * `uInk`     R foam in torn rags, G foam as bubbles of every size pressed together,
 *            B light bent onto the bed: broad soft bands, A slow patches (wind, drift)
 * `uRipple`  RG the slope of many short waves running mostly along +x, B their height
 */
const INK = 1024;
const RIPPLE = 512;

const NOISE = /* glsl */ `
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p, float n) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(mod(i, n)), hash(mod(i + vec2(1.0, 0.0), n)), f.x), mix(hash(mod(i + vec2(0.0, 1.0), n)), hash(mod(i + vec2(1.0, 1.0), n)), f.x), f.y);
  }
  float fbm(vec2 uv, float n, int oct) {
    float s = 0.0, a = 0.5, w = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= oct) break;
      s += a * noise(uv * n + float(i) * 7.0, n);
      w += a;
      a *= 0.55;
      n *= 2.0;
    }
    return s / w;
  }
  /** Two nearest points: distances, and a number for the nearest. */
  vec3 cells(vec2 p, float n) {
    vec2 i = floor(p), f = fract(p);
    vec3 best = vec3(9.0, 9.0, 0.0);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec2 g = vec2(x, y), c = mod(i + g, n);
      vec2 r = g + 0.5 + 0.46 * sin(6.2831 * vec2(hash(c + 1.3), hash(c + 17.7))) - f;
      float d = length(r);
      if (d < best.x) best = vec3(d, best.x, hash(c + 5.1));
      else if (d < best.y) best.y = d;
    }
    return best;
  }
`;

const PAINT_INK = /* glsl */ `
  ${NOISE}
  void main() {
    vec2 uv = vUv;
    vec2 bend = vec2(fbm(uv, 5.0, 4), fbm(uv + 0.37, 5.0, 4)) - 0.5;
    // Rags: folds of ridged noise, pulled into strands.
    vec2 q = uv + bend * 0.16;
    float ridge = 1.0 - abs(2.0 * fbm(q, 6.0, 5) - 1.0) * 2.1;
    float ridge2 = 1.0 - abs(2.0 * fbm(q + 0.21 + bend * 0.05, 13.0, 4) - 1.0) * 2.0;
    float lump = fbm(uv + bend * 0.07, 9.0, 6);
    float rag = clamp(ridge * 0.46 + ridge2 * 0.26 + (lump - 0.5) * 1.35 + 0.2, 0.0, 1.0);
    // Bubbles: round holes of every size in a white sheet.
    vec2 b = uv + bend * 0.035;
    float sheet = 1.0;
    float n = 11.0;
    for (int i = 0; i < 4; i++) {
      vec3 c = cells(b * n + float(i) * 3.7, n);
      float r = mix(0.12, 0.62, c.z * c.z) * (i == 0 ? 1.0 : 0.86);
      float hole = smoothstep(r, r - 0.17, c.x);
      // A thin wall to its neighbour, always.
      hole *= smoothstep(0.02, 0.14, c.y - c.x);
      sheet = min(sheet, 1.0 - hole * (i == 0 ? 1.0 : i == 1 ? 0.95 : i == 2 ? 0.75 : 0.55));
      n *= 2.05;
      n = floor(n);
    }
    // Light on the bed.
    vec2 w = uv + (vec2(fbm(uv + 0.11, 4.0, 3), fbm(uv + 0.63, 4.0, 3)) - 0.5) * 0.24;
    vec3 c1 = cells(w * 7.0, 7.0);
    vec3 c2 = cells((w + bend * 0.05) * 13.0 + 5.0, 13.0);
    float band = pow(1.0 - smoothstep(0.0, 0.42, c1.y - c1.x), 1.7);
    float thin = pow(1.0 - smoothstep(0.0, 0.3, c2.y - c2.x), 2.0);
    float light = clamp(band * (0.55 + 0.75 * lump) + thin * 0.32 * (0.3 + band), 0.0, 1.0);
    gl_FragColor = vec4(rag, sheet, light, clamp((fbm(uv, 3.0, 5) - 0.5) * 1.9 + 0.5, 0.0, 1.0));
  }
`;

const PAINT_RIPPLE = /* glsl */ `
  ${NOISE}
  void main() {
    vec2 slope = vec2(0.0);
    float h = 0.0;
    vec2 uv = vUv;
    uv += (vec2(fbm(uv, 3.0, 2), fbm(uv + 0.4, 3.0, 2)) - 0.5) * 0.09;
    for (int i = 0; i < 56; i++) {
      float s = float(i);
      float a = hash(vec2(s, 2.0)), b = hash(vec2(s, 7.0)), c = hash(vec2(s, 11.0));
      float len = 2.0 + 24.0 * pow(a, 1.7);
      float turn = (b - 0.5) * 2.3;
      vec2 k = floor(vec2(cos(turn), sin(turn)) * len + 0.5);
      if (dot(k, k) < 1.0) continue;
      float p = 6.28318 * (dot(k, uv) + c);
      float amp = 1.0 / pow(length(k), 1.25);
      // Sharper on top than in the troughs.
      float e = exp(sin(p) - 1.0);
      h += amp * e;
      slope += amp * e * cos(p) * k;
    }
    gl_FragColor = vec4(clamp(slope * 0.16 + 0.5, 0.0, 1.0), clamp(h * 0.24, 0.0, 1.0), 1.0);
  }
`;

const ink = { value: null as THREE.Texture | null };
const ripple = { value: null as THREE.Texture | null };
export const inkUniforms = { uInk: ink, uRipple: ripple };

const kept: THREE.WebGLRenderTarget[] = [];

/** Once, before the first water is drawn. */
export function paintWaterInk(renderer: THREE.WebGLRenderer): void {
  if (kept.length) return;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const before = renderer.getRenderTarget();
  const paint = (size: number, fragmentShader: string): THREE.Texture => {
    const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
    const material = new THREE.ShaderMaterial({ name: 'water-ink', vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    material.dispose();
    kept.push(target);
    return target.texture;
  };
  ink.value = paint(INK, PAINT_INK);
  ripple.value = paint(RIPPLE, PAINT_RIPPLE);
  quad.geometry.dispose();
  renderer.setRenderTarget(before);
}
