import * as THREE from 'three';

/**
 * The water that moves with whoever is in it (#153): a square of surface round
 * the hero, stepped on the GPU sixty times a second. Bodies push it up before
 * them and let it fall behind, feet and falls strike rings into it, and all of
 * it stirs up foam that lies on the water and thins out. The water's own shader
 * reads it (`FIELD_GLSL`). Nothing is read back, nothing is allocated.
 *
 * R height (m), G how fast it moves, B thick foam, A the lace it leaves.
 */
export const FIELD_CELLS = 320;
/** Metres across. */
export const FIELD_SIZE = 32;
const CELL = FIELD_SIZE / FIELD_CELLS;
const STEP = 1 / 60;
/** Bodies that move, then blows that strike once. */
const BODIES = 10;
const BLOWS = 10;
const STIRS = BODIES + BLOWS;
/** Seconds the field goes on after the last stir. */
const LINGER = 14;

const field = { texture: { value: null as THREE.Texture | null }, at: { value: new THREE.Vector4(0, 0, 1 / FIELD_SIZE, -1e4) } };
export const fieldUniforms = { uField: field.texture, uFieldAt: field.at };

export const FIELD_GLSL = /* glsl */ `
  uniform sampler2D uField;
  /** Middle x, z, 1 / size, level of the water it lies on. */
  uniform vec4 uFieldAt;
  vec4 fieldAt(vec3 p) {
    vec2 q = (p.xz - uFieldAt.xy) * uFieldAt.z;
    vec2 e = smoothstep(vec2(0.5), vec2(0.42), abs(q));
    return texture2D(uField, q + 0.5) * e.x * e.y * step(abs(p.y - uFieldAt.w), 1.6);
  }
`;

const SIM = /* glsl */ `
  uniform sampler2D uLast;
  uniform vec2 uMoved;
  uniform vec2 uMiddle;
  uniform vec4 uFrom[${STIRS}]; // x, z, radius, push
  uniform vec4 uTo[${STIRS}];   // x, z, foam, blow
  uniform int uCount;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec4 last(vec2 uv) { return any(greaterThan(abs(uv - 0.5), vec2(0.5))) ? vec4(0.0) : texture2D(uLast, uv); }
  void main() {
    float e = ${(1 / FIELD_CELLS).toFixed(8)};
    vec2 uv = vUv + uMoved;
    vec4 s = last(uv);
    vec4 l = last(uv - vec2(e, 0.0)), r = last(uv + vec2(e, 0.0)), d = last(uv - vec2(0.0, e)), u = last(uv + vec2(0.0, e));
    vec4 lu = last(uv + vec2(-e, e)), ru = last(uv + vec2(e, e)), ld = last(uv - vec2(e, e)), rd = last(uv + vec2(e, -e));
    // Nine points: rings stay round.
    vec4 round_ = (l + r + d + u) * 0.2 + (lu + ru + ld + rd) * 0.05;
    float h = s.r, v = s.g;
    v += (round_.r - h) * 0.42;
    v *= 0.984;
    // Short choppy ripples die sooner than long ones.
    v = mix(v, round_.g, 0.05);
    vec2 p = uMiddle + (vUv - 0.5) * ${FIELD_SIZE.toFixed(1)};
    // Foam drifts apart on small eddies: a trail frays and widens as it ages.
    float a0 = noise(p * 0.9 + 7.0), ax = noise(p * 0.9 + vec2(7.09, 7.0)), ay = noise(p * 0.9 + vec2(7.0, 7.09));
    float b0 = noise(p * 2.7), bx = noise(p * 2.7 + vec2(0.09, 0.0)), by = noise(p * 2.7 + vec2(0.0, 0.09));
    vec2 eddy = vec2(ay - a0, a0 - ax) * 0.11 + vec2(by - b0, b0 - bx) * 0.05;
    vec4 torn = last(uv - eddy * e * 11.0);
    float thick = mix(torn.b, round_.b, 0.1) * 0.972;
    float lace = mix(torn.a, round_.a, 0.045);
    lace = max(lace * 0.9965 - 0.00035, 0.0);
    for (int i = 0; i < ${STIRS}; i++) {
      if (i >= uCount) break;
      vec4 a = uFrom[i], b = uTo[i];
      vec2 way = b.xy - a.xy, to = p - b.xy;
      float run = length(way);
      if (dot(to, to) > 9.0 * (a.z + run + 0.4) * (a.z + run + 0.4)) continue;
      if (run > 1e-4) {
        vec2 dir = way / run;
        float speed = min(run * 60.0, 9.0);
        vec2 q = to / a.z;
        // Up before the body, down in its wake.
        h += a.w * speed * dot(q - dir * 0.35, dir) * exp(-dot(q - dir * 0.35, q - dir * 0.35));
      }
      float along = clamp(dot(p - a.xy, way) / max(run * run, 1e-6), 0.0, 1.0);
      float off = length(p - a.xy - way * along) / a.z;
      // The rags stand still on the water: what passes over them cannot fill them in.
      float rag = noise(p * 4.3 + 3.0) * 0.7 + noise(p * 11.0) * 0.5;
      if (b.w > 0.0) thick += b.z * smoothstep(1.6, 0.2, off + (rag - 0.6) * 1.1);
      else {
        // Two frayed arms thrown to the sides, little and patchy between them; it comes in gusts.
        float gust = smoothstep(0.25, 0.7, noise(p * 1.7 + floor(uSeed)));
        float arms = smoothstep(0.55, 0.0, abs(off - 1.15 - (rag - 0.6) * 0.9)) * (0.35 + 0.65 * gust);
        float mid = smoothstep(1.1, 0.1, off) * smoothstep(0.42, 0.8, rag);
        thick += b.z * 0.6 * smoothstep(0.004, 0.035, run) * (arms * 1.5 + mid * 1.7);
      }
      // A blow: a dent with a rim thrown up round it.
      float o2 = off * off;
      h += b.w * (o2 * 0.9 - 1.0) * exp(-o2 * 1.1);
    }
    // Steep water breaks by itself.
    thick += smoothstep(0.012, 0.05, abs(round_.r - h)) * 0.06;
    thick = min(thick, 1.6);
    lace = min(max(lace, thick * 0.56), 0.8);
    vec2 rim = smoothstep(vec2(0.5), vec2(0.44), abs(vUv - 0.5));
    h = clamp(h + v, -0.7, 0.7) * mix(0.9, 1.0, rim.x * rim.y);
    gl_FragColor = vec4(h, v, thick, lace);
  }
`;

class WaterField {
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  private readonly material = new THREE.ShaderMaterial({
    name: 'water-field',
    uniforms: {
      uLast: { value: null }, uMoved: { value: new THREE.Vector2() }, uMiddle: { value: new THREE.Vector2() }, uCount: { value: 0 }, uSeed: { value: 0 },
      uFrom: { value: Array.from({ length: STIRS }, () => new THREE.Vector4()) },
      uTo: { value: Array.from({ length: STIRS }, () => new THREE.Vector4()) },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: SIM,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** x, z now; x, z at the last step; radius, push, foam; alive. */
  private readonly bodies = new Float32Array(BODIES * 8);
  private readonly blows = new Float32Array(BLOWS * 5);
  private struck = 0;
  private time = 0;
  private quiet = LINGER;
  private x = 0;
  private z = 0;
  private wantX = 0;
  private wantZ = 0;
  private level = -1e4;
  private steps = 0;

  constructor() {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** The field lies round here, on water at this level. */
  follow(x: number, z: number, level: number): void {
    this.wantX = x;
    this.wantZ = z;
    if (Math.abs(level - this.level) > 0.6) {
      this.level = level;
      this.quiet = LINGER;
    }
  }

  /** Body `slot` (0 the hero) stands here this frame. It pushes the water as it moves. */
  body(slot: number, x: number, z: number, radius: number, push: number, foam: number): void {
    if (slot < 0 || slot >= BODIES) return;
    const b = this.bodies;
    const i = slot * 8;
    // New here, or carried here: no wake from where it was.
    if (b[i + 7] <= 0 || Math.hypot(x - b[i + 2], z - b[i + 3]) > 2.5) {
      b[i + 2] = x;
      b[i + 3] = z;
    }
    b[i] = x;
    b[i + 1] = z;
    b[i + 4] = radius;
    b[i + 5] = push;
    b[i + 6] = foam;
    b[i + 7] = 3;
    this.quiet = 0;
  }

  /** Something strikes the water once: rings run out from it. */
  strike(x: number, z: number, radius: number, depth: number, foam: number): void {
    const i = (this.struck++ % BLOWS) * 5;
    this.blows[i] = x;
    this.blows[i + 1] = z;
    this.blows[i + 2] = radius;
    this.blows[i + 3] = depth;
    this.blows[i + 4] = foam;
    this.quiet = 0;
  }

  /** Still moving? */
  get alive(): boolean {
    return this.quiet < LINGER;
  }

  get state(): { alive: boolean; x: number; z: number; level: number; steps: number } {
    return { alive: this.alive, x: this.x, z: this.z, level: this.level, steps: this.steps };
  }

  update(dt: number): void {
    this.time = Math.min(this.time + dt, STEP * 3);
    this.quiet += dt;
  }

  /** Step the water; called by the pass that draws it. */
  render(renderer: THREE.WebGLRenderer): void {
    if (this.targets.length === 0) {
      for (let i = 0; i < 2; i++) this.targets.push(new THREE.WebGLRenderTarget(FIELD_CELLS, FIELD_CELLS, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }));
      this.wipe(renderer);
      // Linked at boot, on still water.
      this.time = STEP;
    } else if (!this.alive) {
      field.at.value.w = -1e4;
      this.time = 0;
      return;
    }
    if (field.at.value.w < -5e3 && this.alive) this.wipe(renderer);
    if (this.time < STEP) return;
    const u = this.material.uniforms;
    const from = u.uFrom.value as THREE.Vector4[];
    const to = u.uTo.value as THREE.Vector4[];
    const count = Math.floor(this.time / STEP);
    this.time -= count * STEP;
    const before = renderer.getRenderTarget();
    for (let k = 0; k < count; k++) {
      const nx = Math.round(this.wantX / CELL) * CELL;
      const nz = Math.round(this.wantZ / CELL) * CELL;
      (u.uMoved.value as THREE.Vector2).set((nx - this.x) / FIELD_SIZE, (nz - this.z) / FIELD_SIZE);
      (u.uMiddle.value as THREE.Vector2).set(nx, nz);
      this.x = nx;
      this.z = nz;
      let n = 0;
      const b = this.bodies;
      for (let i = 0; i < b.length; i += 8) {
        if (b[i + 7] <= 0) continue;
        b[i + 7]--;
        // The way of this frame, shared among its steps.
        const share = 1 / (count - k);
        const x = b[i + 2] + (b[i] - b[i + 2]) * share;
        const z = b[i + 3] + (b[i + 1] - b[i + 3]) * share;
        from[n].set(b[i + 2], b[i + 3], b[i + 4], b[i + 5]);
        to[n].set(x, z, b[i + 6], 0);
        b[i + 2] = x;
        b[i + 3] = z;
        n++;
      }
      const s = this.blows;
      for (let i = 0; i < s.length; i += 5) {
        if (s[i + 2] <= 0) continue;
        from[n].set(s[i], s[i + 1], s[i + 2], 0);
        to[n].set(s[i], s[i + 1], s[i + 4], s[i + 3]);
        s[i + 2] = 0;
        n++;
      }
      u.uCount.value = n;
      u.uSeed.value = (this.steps * 0.03) % 40;
      u.uLast.value = this.targets[this.steps % 2].texture;
      this.steps++;
      renderer.setRenderTarget(this.targets[this.steps % 2]);
      renderer.render(this.scene, this.camera);
    }
    renderer.setRenderTarget(before);
    field.texture.value = this.targets[this.steps % 2].texture;
    field.at.value.set(this.x, this.z, 1 / FIELD_SIZE, this.alive ? this.level : -1e4);
  }

  private wipe(renderer: THREE.WebGLRenderer): void {
    const before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(_clear);
    renderer.setClearColor(0x000000, 0);
    for (const target of this.targets) {
      renderer.setRenderTarget(target);
      renderer.clear(true, false, false);
    }
    renderer.setClearColor(_clear, alpha);
    renderer.setRenderTarget(before);
    field.texture.value = this.targets[this.steps % 2].texture;
  }

  dispose(): void {
    for (const target of this.targets) target.dispose();
    this.targets.length = 0;
    this.material.dispose();
  }
}

const _clear = new THREE.Color();

/** One sea, one field. */
export const waterField = new WaterField();
