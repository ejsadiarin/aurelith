import * as THREE from 'three';
import { MOOD_GLSL } from '../anime/light';
import { MOOD, mood } from '../anime/moods';

/**
 * The court's opening in the castle's space (caldrath_hall.py, caldrath_castle.py): from the end of the hall's roof to the wall behind the dragon, as wide as the walls
 * stand apart; the height of its rim. In front it has the roof's own line, behind it comes down onto the wall's gable, between them it swells.
 */
const COURT = { half: 17.2, front: -3.45, back: -31.2, rim: 30.4 } as const;
/** Seconds it takes to open, and to close. */
const TIME = { open: 1.9, close: 3.2 } as const;
const NU = 36;
const NV = 30;

/** The vault's height over a point of the court (castle's space), -Infinity beside it. */
export function vaultAt(x: number, z: number): number {
  const { half, front, back, rim } = COURT;
  const v = (front - z) / (front - back);
  if (Math.abs(x) > half || v < 0 || v > 1) return -Infinity;
  const swell = Math.sin(Math.PI * v);
  // Sharp as a gable at both ends, round between them.
  const k = 9 * swell + 1e-3;
  const a = ((Math.hypot(x, k) - k) * half) / (Math.hypot(half, k) - k);
  const w = v * v * (3 - 2 * v);
  return Math.max(rim, (48.2 - 1.04 * a) * (1 - w) + (40.4 - 0.8 * a) * w + 2.6 * swell * (1 - (x / half) ** 2));
}

/**
 * The roof of the dragon's court (#282): a vault of light in scales, the country's sign, almost clear, so that the sky shows. Rain runs off it in rings. When the dragon
 * leaves or comes home its scales let go from the middle outward, and close again behind it. One draw.
 */
export class CourtShield {
  readonly mesh: THREE.Mesh;
  /** 0 closed, 1 open. */
  open = 0;
  private readonly uniforms = { uMood: { value: MOOD }, uOpen: { value: 0 }, uWay: { value: 0 }, uDay: { value: 1 } };

  constructor() {
    const position: number[] = [];
    const at: number[] = [];
    const index: number[] = [];
    const { half, front, back } = COURT;
    // Laid out by its length along the arch, so that all scales are of one size.
    const xs = Array.from({ length: NU + 1 }, (_, i) => -half + (2 * half * i) / NU);
    for (let j = 0; j <= NV; j++) {
      const z = front + ((back - front) * j) / NV;
      let long = 0;
      const row: number[] = [0];
      for (let i = 1; i <= NU; i++) row.push((long += Math.hypot(xs[i] - xs[i - 1], vaultAt(xs[i], z) - vaultAt(xs[i - 1], z))));
      for (let i = 0; i <= NU; i++) {
        position.push(xs[i], vaultAt(xs[i], z), z);
        at.push(row[i] - long / 2, front - z, Math.min(1, 1 - Math.abs(xs[i]) / half), j / NV);
      }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      index.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 4));
    g.setIndex(index);
    g.computeVertexNormals();
    const material = new THREE.ShaderMaterial({
      name: 'court-shield',
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      // The picture's alpha belongs to the floor's mirror (AirPass): it is left as it is.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `
attribute vec4 aAt;
varying vec4 vAt;
varying vec3 vW;
varying vec3 vN;
void main() {
  vAt = aAt;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
${MOOD_GLSL}
varying vec4 vAt;
varying vec3 vW;
varying vec3 vN;
uniform float uOpen;
uniform float uWay;
uniform float uDay;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nz(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + 1.0), f.x), f.y); }
/** The scale on top here: its number, and how far one is from its tip along it (0–1) and from its middle. Rows lie over each other like tiles, tips toward the rim. */
vec4 scales(vec2 q, out float rimOf) {
  // Mirrored at the ridge: they hang down on both sides.
  float side = q.x < 0.0 ? -1.0 : 1.0;
  vec2 p = vec2(q.y / 2.3, abs(q.x) / 1.35);
  float row = floor(p.y);
  vec4 got = vec4(0.0);
  rimOf = 0.0;
  for (int i = 1; i >= 0; i--) {
    // The one lower down lies under the one above it: ask the upper row last.
    float r = row - float(i);
    float shift = mod(r, 2.0) * 0.5;
    float c = floor(p.x + shift);
    vec2 l = vec2(p.x + shift - c - 0.5, p.y - r);
    // A shield's outline: broad shoulders, a pointed foot.
    float hem = 1.0 + 0.92 * (1.0 - pow(abs(l.x) * 2.0, 1.7));
    float d = hem - l.y;
    if (d > 0.0) { got = vec4(c, r * side + 0.37 * side, l.x, l.y / 1.92); rimOf = d; break; }
  }
  return got;
}
void main() {
  vec2 q = vAt.xy;
  float edge;
  vec4 s = scales(q, edge);
  float own = h1(s.xy + 7.0);
  float px = length(fwidth(q)) / 1.8;
  // Opening: from the middle of the court outward, each scale in its own moment.
  vec2 mid = vec2(q.x / 22.0, (q.y - 14.0) / 15.0);
  float far_ = length(mid) + (own - 0.5) * 0.16;
  float gone = smoothstep(0.0, 0.17, uOpen * 1.75 - far_);
  if (gone >= 0.999) discard;
  float lit = (1.0 - gone) * smoothstep(0.0, 0.1, gone) * uWay;
  // A scale that lets go shrinks to its heart.
  float keep = step(gone * 0.95, min(edge * 1.1, 1.0) + 0.001);
  // Its hem: a fine bright line, a soft light behind it.
  float wide = max(0.035, px * 1.1);
  float line = (1.0 - smoothstep(wide * 0.4, wide * 1.8, edge)) * min(1.0, 0.045 / wide + 0.1);
  float glow = exp(-edge * 2.6);
  float body = 0.5 + 0.5 * cos(s.z * 6.0);
  // Light runs slowly over it, in broad waves from the ridge down.
  float t = M_TIME;
  float wave = nz(q * 0.13 + vec2(-t * 0.1 * sign(q.x), t * 0.05)) * 0.65 + nz(q * 0.31 + vec2(t * 0.07, -t * 0.12)) * 0.35;
  float run = smoothstep(0.42, 0.8, wave);
  run *= run;
  float spark = smoothstep(0.93, 1.0, own) * (0.5 + 0.5 * sin(t * 0.8 + own * 90.0));
  // The rim, where it stands on the walls.
  float rim = exp(-min(min(vAt.z * 17.0, q.y), 27.7 - q.y) * 1.3);
  vec3 v = normalize(cameraPosition - vW);
  float graze = pow(1.0 - abs(dot(normalize(vN), v)), 2.6);
  // Rain: every scale is struck now and then, a ring runs out over its neighbours.
  float ring = 0.0;
  if (M_RAIN > 0.01) {
    for (int k = 0; k < 2; k++) {
      vec2 cell = q / (1.05 + float(k) * 0.5) + float(k) * 17.3;
      vec2 id = floor(cell);
      float a = h1(id + float(k) * 3.1), beat = t * (0.9 + 0.5 * a) + a * 9.0;
      vec2 c = 0.5 + 0.22 * vec2(sin(a * 40.0 + floor(beat) * 2.4), cos(a * 70.0 + floor(beat) * 3.7));
      float age = fract(beat), d = length(fract(cell) - c);
      ring += (1.0 - smoothstep(0.0, 0.05 + px, abs(d - age * 0.42))) * (1.0 - age) * (1.0 - age) * smoothstep(0.5, 0.4, d);
    }
    // And threads of water run down to the rim.
    float lane = nz(vec2(q.y * 2.6, abs(q.x) * 0.16 - t * 0.9)) * nz(vec2(q.y * 5.3 + 4.0, abs(q.x) * 0.5 - t * 1.7));
    ring = (ring * 0.7 + smoothstep(0.42, 0.6, lane) * 0.35) * M_RAIN;
  }
  vec3 pearl = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.93, 0.76), smoothstep(0.2, 0.85, nz(q * 0.09 + 3.0 + t * 0.02)));
  float bright = line * (0.07 + 0.95 * run + graze * 0.2) + glow * (0.035 + 0.6 * run) * (0.45 + 0.55 * body) * (0.6 + 0.8 * own) + spark * 0.12 * glow + rim * (0.6 + 0.5 * wave) * (0.5 + 0.5 * glow) + graze * 0.06 + ring * 0.5;
  // Letting go they flare up.
  bright += lit * (0.55 + 1.3 * line);
  bright *= keep;
  // By day light alone would drown in the sky: there it covers a little; by night it only shines.
  float cover = clamp(bright, 0.0, 1.0) * mix(0.16, 0.62, uDay);
  vec3 col = pearl * bright * mix(0.52, 0.86, uDay);
  gl_FragColor = vec4(col, cover + 0.02 * keep * uDay);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'court-shield';
    this.mesh.renderOrder = 5;
  }

  /** `let_`: the dragon is about to pass. */
  update(dt: number, let_: boolean): void {
    this.open = THREE.MathUtils.clamp(this.open + (let_ ? dt / TIME.open : -dt / TIME.close), 0, 1);
    const { uniforms } = this;
    uniforms.uOpen.value = this.open;
    uniforms.uWay.value = this.open > 0 && this.open < 1 ? 1 : 0;
    uniforms.uDay.value = 1 - Math.min(1, mood.shares[2] * 0.45 + mood.shares[3]);
    this.mesh.visible = this.open < 1;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
