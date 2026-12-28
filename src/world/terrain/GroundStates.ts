import * as THREE from 'three';

/**
 * What skills leave on the ground (#78): charred and glowing, wet, frozen.
 * A 102 m window of the world, wrapped around the viewer (texel = world cell
 * modulo the window), fades on the CPU a few times a second and is read by
 * the terrain shader. Look only; the rules live in combat/elements (#77).
 *
 * Channels: R char · G wet · B ice · A heat.
 */
const SIZE = 256;
const CELL = 0.4;
const STEP = 1 / 15;
export const GROUND_WINDOW = SIZE * CELL;

export type GroundState = 'char' | 'wet' | 'ice' | 'heat';
const CHANNEL: Record<GroundState, number> = { char: 0, wet: 1, ice: 2, heat: 3 };
/** Loss per second at full strength. */
const FADE = [1 / 26, 1 / 16, 1 / 11, 0];

const texture = new THREE.DataTexture(new Uint8Array(SIZE * SIZE * 4), SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
texture.magFilter = texture.minFilter = THREE.LinearFilter;
texture.needsUpdate = true;

export const groundUniforms = {
  uGround: { value: texture },
  /** x, z of the window's centre · 1 / window size · 1 when anything is on the ground. */
  uGroundT: { value: new THREE.Vector4(0, 0, 1 / GROUND_WINDOW, 0) },
};

interface Sample {
  burning: number;
  wet: number;
  ice: number;
  steam: number;
}
const _sample: Sample = { burning: 0, wet: 0, ice: 0, steam: 0 };

export class GroundStates {
  /** #231: the world does not break: char is a faint shade only. */
  firm = false;
  private readonly value = new Float32Array(SIZE * SIZE * 4);
  private clock = 0;
  private live = false;
  private cx = 0;
  private cz = 0;

  /** Paint a rough disc. Heat dries and thaws; water and ice put embers out. */
  stamp(state: GroundState, x: number, z: number, radius: number, strength = 1): void {
    this.line(state, x, z, x, z, radius, strength);
  }

  /** Paint along a segment. */
  line(state: GroundState, x0: number, z0: number, x1: number, z1: number, radius: number, strength = 1): void {
    if (this.firm && state === 'char') strength *= 0.22;
    const c = CHANNEL[state];
    const half = GROUND_WINDOW / 2 - CELL * 2;
    const minI = Math.floor((Math.max(Math.min(x0, x1) - radius, this.cx - half)) / CELL);
    const maxI = Math.ceil((Math.min(Math.max(x0, x1) + radius, this.cx + half)) / CELL);
    const minJ = Math.floor((Math.max(Math.min(z0, z1) - radius, this.cz - half)) / CELL);
    const maxJ = Math.ceil((Math.min(Math.max(z0, z1) + radius, this.cz + half)) / CELL);
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l2 = dx * dx + dz * dz || 1;
    for (let j = minJ; j <= maxJ; j++) {
      const pz = (j + 0.5) * CELL;
      for (let i = minI; i <= maxI; i++) {
        const px = (i + 0.5) * CELL;
        const u = Math.min(1, Math.max(0, ((px - x0) * dx + (pz - z0) * dz) / l2));
        const d = Math.hypot(px - x0 - dx * u, pz - z0 - dz * u) / radius;
        if (d >= 1) continue;
        const o = ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4;
        const amount = strength * Math.min(1, (1 - d) * 2.2);
        this.value[o + c] = Math.max(this.value[o + c], amount);
        if (c === 3 || c === 0) {
          this.value[o + 1] *= 1 - amount;
          this.value[o + 2] *= 1 - amount;
        } else {
          this.value[o + 3] *= 1 - amount;
          if (c === 2) this.value[o + 1] *= 1 - amount;
        }
      }
    }
    this.live = true;
    this.clock = STEP;
  }

  /** Water runs over it: soot and embers go (#105: a melt leaves a clear pool). */
  wash(x: number, z: number, radius: number, keep = 0.1): void {
    const r = Math.ceil(radius / CELL);
    const ci = Math.round(x / CELL);
    const cj = Math.round(z / CELL);
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) / radius;
        if (d >= 1) continue;
        const o = ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4;
        const k = keep + (1 - keep) * d * d;
        this.value[o] *= k;
        this.value[o + 3] *= k;
      }
    }
    this.live = true;
  }

  /** Take what the element rules say lies in a rect (#77): wet and ice as they are, fire as embers and char. */
  follow(minX: number, minZ: number, maxX: number, maxZ: number, field: { sample(x: number, z: number, out?: Sample): Sample }): void {
    const half = GROUND_WINDOW / 2 - CELL * 2;
    const i1 = Math.ceil(Math.min(maxX, this.cx + half) / CELL);
    const j1 = Math.ceil(Math.min(maxZ, this.cz + half) / CELL);
    for (let j = Math.floor(Math.max(minZ, this.cz - half) / CELL); j <= j1; j++) {
      for (let i = Math.floor(Math.max(minX, this.cx - half) / CELL); i <= i1; i++) {
        const s = field.sample((i + 0.5) * CELL, (j + 0.5) * CELL, _sample);
        const o = ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4;
        this.value[o] = Math.max(this.value[o], s.burning);
        this.value[o + 1] = s.wet;
        this.value[o + 2] = s.ice;
        this.value[o + 3] = Math.max(this.value[o + 3], s.burning * 0.6);
      }
    }
    this.live = true;
  }

  update(dt: number, x: number, z: number): void {
    this.recentre(x, z);
    if (!this.live) return;
    this.clock += dt;
    if (this.clock < STEP) return;
    const step = this.clock;
    this.clock = 0;
    const v = this.value;
    const data = texture.image.data as Uint8Array;
    const cool = Math.exp(-step / 2.6);
    let any = 0;
    for (let i = 0; i < v.length; i += 4) {
      for (let c = 0; c < 3; c++) if (v[i + c] > 0) v[i + c] = Math.max(0, v[i + c] - FADE[c] * step);
      if (v[i + 3] > 0) v[i + 3] = v[i + 3] < 0.01 ? 0 : v[i + 3] * cool;
      data[i] = v[i] * 255;
      data[i + 1] = v[i + 1] * 255;
      data[i + 2] = v[i + 2] * 255;
      data[i + 3] = v[i + 3] * 255;
      any += data[i] | data[i + 1] | data[i + 2] | data[i + 3];
    }
    this.live = any > 0;
    groundUniforms.uGroundT.value.w = this.live ? 1 : 0;
    texture.needsUpdate = true;
  }

  /** Clear the cells that come into the window as it follows the viewer. */
  private recentre(x: number, z: number): void {
    const ox = Math.round(this.cx / CELL);
    const oz = Math.round(this.cz / CELL);
    const nx = Math.round(x / CELL);
    const nz = Math.round(z / CELL);
    if (Math.abs(nx - ox) + Math.abs(nz - oz) < 12) return;
    this.cx = nx * CELL;
    this.cz = nz * CELL;
    groundUniforms.uGroundT.value.x = this.cx;
    groundUniforms.uGroundT.value.y = this.cz;
    if (!this.live) return;
    const h = SIZE / 2;
    for (let j = nz - h; j < nz + h; j++) {
      const rowNew = j < oz - h || j >= oz + h;
      for (let i = nx - h; i < nx + h; i++) {
        if (!rowNew && i >= ox - h && i < ox + h) continue;
        this.value.fill(0, ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4, ((j & (SIZE - 1)) * SIZE + (i & (SIZE - 1))) * 4 + 4);
      }
    }
  }

  clear(): void {
    this.value.fill(0);
    this.live = true;
    this.clock = STEP;
  }
}

/** Terrain shader: declarations. */
export const GROUND_PARS = /* glsl */ `
uniform sampler2D uGround;
uniform vec4 uGroundT;
float gWet;
float gIce;
vec3 gGlow;
`;

/** Terrain shader: after the colour is mixed (needs col, xz, ny, fineN, grain, tPerturb). */
export const GROUND_COLOR = /* glsl */ `
  gWet = 0.0;
  gIce = 0.0;
  gGlow = vec3(0.0);
  if (uGroundT.w > 0.5) {
    vec2 gRel = abs(xz - uGroundT.xy) * uGroundT.z;
    if (max(gRel.x, gRel.y) < 0.49) {
      vec4 g = texture(uGround, xz * uGroundT.z);
      float n1 = tFbm3(xz * 1.35 + 3.7);
      float n2 = tFbm2(xz * 4.3 - 1.9);
      float rough = (n1 - 0.5) * 0.75 + (n2 - 0.5) * 0.35;
      // Scorched: soot thick in the middle, broken and brown toward the rim.
      float ch = smoothstep(0.16, 0.62, g.r + rough);
      vec3 soot = mix(vec3(0.052, 0.036, 0.027), vec3(0.012, 0.010, 0.010), smoothstep(0.35, 0.8, g.r + (n2 - 0.5) * 0.5));
      col = mix(col, soot * (0.7 + 0.8 * n2), ch * 0.93);
      // Embers glow in the seams of the crust and cool from the outside in.
      float seam = abs(tFbm2(xz * 2.6 + 9.0) - 0.5) + abs(tNoise(xz * 6.1) - 0.5) * 0.35;
      float hot = g.a * smoothstep(0.17 + 0.16 * g.a, 0.0, seam) + smoothstep(0.62, 1.0, g.a + rough * 0.5) * 0.85;
      gGlow = mix(vec3(1.7, 0.16, 0.012), vec3(5.2, 2.0, 0.34), smoothstep(0.35, 1.0, hot)) * hot * hot * 1.5;
      // Wet: dark, then standing water where the ground dips.
      gWet = smoothstep(0.1, 0.75, g.g + rough * 0.8);
      col *= mix(vec3(1.0), vec3(0.46, 0.47, 0.5), gWet);
      float pool = smoothstep(0.42, 0.72, g.g + (0.5 - n1) * 1.1) * smoothstep(0.86, 0.97, ny);
      gWet = max(gWet * 0.55, pool);
      col = mix(col, col * vec3(0.5, 0.62, 0.68), pool);
      // Standing water mirrors the sky: warm near the horizon, blue above.
      vec3 gEye = normalize(cameraPosition - tW);
      vec3 gRefl = reflect(-gEye, normalize(vec3((n2 - 0.5) * 0.10, 1.0, (n1 - 0.5) * 0.10)));
      vec3 gSky = mix(vec3(1.05, 0.80, 0.56), vec3(0.16, 0.36, 0.72), smoothstep(0.02, 0.5, gRefl.y));
      float gFres = 0.05 + 0.95 * pow(1.0 - clamp(gEye.y, 0.0, 1.0), 4.0);
      gGlow += (gSky * 0.62 + vec3(3.2, 2.6, 1.7) * pow(clamp(dot(gRefl, uSunDir), 0.0, 1.0), 260.0)) * pool * gFres;
      // Ice: a pale sheet with blue depth and white cracks.
      gIce = smoothstep(0.14, 0.46, g.b + rough * 0.6);
      if (gIce > 0.003) {
        float crackA = smoothstep(0.045, 0.0, abs(tFbm2(xz * 0.95 + 21.0) - 0.5));
        float crackB = smoothstep(0.03, 0.0, abs(tFbm2(xz * 2.4 - 13.0) - 0.5)) * 0.6;
        vec3 sheet = mix(vec3(0.20, 0.42, 0.60), vec3(0.58, 0.78, 0.90), n1);
        sheet = mix(sheet, vec3(0.93, 0.98, 1.0), clamp(crackA + crackB + smoothstep(0.58, 0.8, n2) * 0.55, 0.0, 1.0));
        float rim = smoothstep(0.75, 0.2, gIce) * gIce * 2.0;
        col = mix(col, mix(sheet, vec3(0.92, 0.97, 1.0), clamp(rim, 0.0, 1.0)), gIce * 0.92);
        // It mirrors the sky at a low angle, and the sun only where a crack catches it.
        gGlow += (gSky * 0.3 + vec3(2.2, 1.9, 1.4) * pow(clamp(dot(gRefl, uSunDir), 0.0, 1.0), 90.0) * (0.15 + 0.85 * crackA)) * gIce * gFres;
      }
      tPerturb *= 1.0 - max(pool, gIce * 0.8);
    }
  }
`;

export const GROUND_ROUGHNESS = /* glsl */ `
  // GROUND_COLOR already mirrors the sky and the sun in standing water: a glossy
  // surface here would add a second, blinding sun.
  roughnessFactor = mix(roughnessFactor, 0.82, gWet * gWet);
  // #105: the same for ice; its glints are painted in GROUND_COLOR.
  roughnessFactor = mix(roughnessFactor, 0.78, gIce);
`;
