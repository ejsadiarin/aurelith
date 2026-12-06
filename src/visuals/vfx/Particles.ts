import * as THREE from 'three';

/**
 * A fixed-capacity, allocation-free particle field rendered as a single
 * THREE.Points draw call. Particles are lit purely by additive colour, which
 * lets us push highlights above 1.0 for bloom-friendly "HDR" magic.
 */
export interface Particle {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  delay: number;
  size0: number;
  size1: number;
  r: number;
  g: number;
  b: number;
  alpha: number;
  gravity: number;
  drag: number;
  orbit: number;
  cx: number;
  cz: number;
  angle: number;
  spin: number;
  fadeIn: number;
  fadeOut: number;
  pulse: number;
  pulseFreq: number;
  seed: number;
  uvx: number;
  uvy: number;
}

function makeParticle(): Particle {
  return {
    alive: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    delay: 0,
    size0: 0.1,
    size1: 0,
    r: 1,
    g: 1,
    b: 1,
    alpha: 1,
    gravity: 0,
    drag: 0,
    orbit: 0,
    cx: 0,
    cz: 0,
    angle: 0,
    spin: 0,
    fadeIn: 0.06,
    fadeOut: 0.5,
    pulse: 0,
    pulseFreq: 0,
    seed: 0,
    uvx: 0,
    uvy: 0,
  };
}

const POINT_VERTEX = /* glsl */ `
  uniform float uScale;
  uniform float uUvScale;
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  attribute float aAngle;
  attribute vec2 aUvOffset;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vAngle;
  varying vec2 vUvOffset;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uScale / max(0.15, -mv.z), 0.0, 300.0);
    vColor = aColor;
    vAlpha = aAlpha;
    vAngle = aAngle;
    vUvOffset = aUvOffset;
  }
`;

const POINT_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uUvScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vAngle;
  varying vec2 vUvOffset;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vAngle);
    float s = sin(vAngle);
    vec2 rp = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    vec2 uv = rp * uUvScale + vUvOffset;
    vec4 tex = texture2D(uMap, uv);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function smooth01(x: number): number {
  const v = x < 0 ? 0 : x > 1 ? 1 : x;
  return v * v * (3 - 2 * v);
}

/**
 * Global particle budget (#9 Graphics → Particle budget, consumed fully by
 * #16). Below 1, a deterministic share of emissions is skipped.
 */
export const particleBudget = { scale: 1 };

export class ParticleField {
  readonly points: THREE.Points;

  private readonly capacity: number;
  private readonly pool: Particle[] = [];
  private readonly free: number[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly alphas: Float32Array;
  private readonly sizes: Float32Array;
  private readonly angles: Float32Array;
  private readonly uvOffsets: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly angleAttr: THREE.BufferAttribute;
  private readonly uvAttr: THREE.BufferAttribute;
  private disposed = false;
  /** One past the highest live slot: draws and uploads cover only [0, high). */
  private high = 0;
  private readonly attrs: THREE.BufferAttribute[];

  constructor(
    texture: THREE.Texture,
    capacity: number,
    blending: THREE.Blending,
    uvScale = 1,
    depthTest = true,
    renderOrder = 20,
  ) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.alphas = new Float32Array(capacity);
    this.sizes = new Float32Array(capacity);
    this.angles = new Float32Array(capacity);
    this.uvOffsets = new Float32Array(capacity * 2);

    for (let i = 0; i < capacity; i++) {
      this.pool.push(makeParticle());
      this.free.push(capacity - 1 - i);
    }

    this.geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage);
    this.angleAttr = new THREE.BufferAttribute(this.angles, 1).setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uvOffsets, 2).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positionAttr);
    this.geometry.setAttribute('aColor', this.colorAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAngle', this.angleAttr);
    this.geometry.setAttribute('aUvOffset', this.uvAttr);
    this.geometry.setDrawRange(0, 0);
    this.attrs = [this.positionAttr, this.colorAttr, this.alphaAttr, this.sizeAttr, this.angleAttr, this.uvAttr];

    let pointScale = 900;
    if (typeof window !== 'undefined') {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      pointScale = Math.max(420, window.innerHeight * dpr * 0.92);
    }

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uScale: { value: pointScale },
        uUvScale: { value: uvScale },
      },
      vertexShader: POINT_VERTEX,
      fragmentShader: POINT_FRAGMENT,
      transparent: true,
      blending,
      depthWrite: false,
      depthTest,
      toneMapped: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
  }

  private budgetCarry = 0;

  acquire(): Particle | null {
    if (particleBudget.scale < 0.999) {
      this.budgetCarry += particleBudget.scale;
      if (this.budgetCarry < 1) return null;
      this.budgetCarry -= 1;
    }
    if (this.disposed) return null;
    const index = this.free.pop();
    if (index === undefined) return null;
    const p = this.pool[index];
    if (index + 1 > this.high) this.high = index + 1;
    p.alive = true;
    p.x = 0;
    p.y = 0;
    p.z = 0;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.life = 1;
    p.maxLife = 1;
    p.delay = 0;
    p.size0 = 0.1;
    p.size1 = 0;
    p.r = 1;
    p.g = 1;
    p.b = 1;
    p.alpha = 1;
    p.gravity = 0;
    p.drag = 0;
    p.orbit = 0;
    p.cx = 0;
    p.cz = 0;
    p.angle = 0;
    p.spin = 0;
    p.fadeIn = 0.06;
    p.fadeOut = 0.5;
    p.pulse = 0;
    p.pulseFreq = 0;
    p.seed = Math.random() * Math.PI * 2;
    p.uvx = 0;
    p.uvy = 0;
    return p;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = dt > 0.06 ? 0.06 : dt < 0 ? 0 : dt;
    if (step <= 0) return;

    let last = -1;
    for (let i = 0; i < this.high; i++) {
      const p = this.pool[i];
      if (!p.alive) continue;
      last = i;

      if (p.delay > 0) {
        p.delay -= step;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }

      p.life -= step;
      if (p.life <= 0) {
        p.alive = false;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        this.free.push(i);
        continue;
      }

      const damp = p.drag > 0 ? Math.max(0, 1 - p.drag * step) : 1;
      p.vx *= damp;
      p.vy *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * step;

      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;

      if (p.orbit !== 0) {
        const a = p.orbit * step;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const dx = p.x - p.cx;
        const dz = p.z - p.cz;
        p.x = p.cx + dx * ca - dz * sa;
        p.z = p.cz + dx * sa + dz * ca;
      }

      if (p.spin !== 0) p.angle += p.spin * step;

      const t = 1 - p.life / p.maxLife;
      let size = p.size0 + (p.size1 - p.size0) * t;
      if (p.pulse !== 0) size *= 1 + p.pulse * Math.sin(t * p.pulseFreq + p.seed);
      let alpha = p.alpha * smooth01(t / p.fadeIn) * (1 - smooth01((t - (1 - p.fadeOut)) / p.fadeOut));

      const i3 = i * 3;
      this.positions[i3] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;
      this.colors[i3] = p.r;
      this.colors[i3 + 1] = p.g;
      this.colors[i3 + 2] = p.b;
      this.alphas[i] = alpha;
      this.sizes[i] = size;
      this.angles[i] = p.angle;
      this.uvOffsets[i * 2] = p.uvx;
      this.uvOffsets[i * 2 + 1] = p.uvy;
    }

    // #16: upload only the live prefix (was the whole capacity every frame).
    const prev = this.high;
    this.high = last + 1;
    this.geometry.setDrawRange(0, this.high);
    if (prev === 0) return;
    for (const attr of this.attrs) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, prev * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  /** Live slots (high-water mark) and capacity, for the perf HUD / checks. */
  get usage(): { high: number; capacity: number } {
    return { high: this.high, capacity: this.capacity };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.geometry.dispose();
    this.material.dispose();
    this.pool.length = 0;
    this.free.length = 0;
  }
}

/** A single crystal shard in the instanced shard pool. */
export interface Shard {
  alive: boolean;
  drawn: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  delay: number;
  size: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  gravity: number;
  drag: number;
  cr: number;
  cg: number;
  cb: number;
}

function makeShard(): Shard {
  return {
    alive: false,
    drawn: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    delay: 0,
    size: 1,
    rx: 0,
    ry: 0,
    rz: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    gravity: 0,
    drag: 0,
    cr: 1,
    cg: 1,
    cb: 1,
  };
}

const _shardMatrix = new THREE.Matrix4();
const _shardPos = new THREE.Vector3();
const _shardQuat = new THREE.Quaternion();
const _shardEuler = new THREE.Euler();
const _shardScale = new THREE.Vector3();
const _shardColor = new THREE.Color();

/**
 * Instanced crystal shards. One draw call for all debris in the scene.
 * Fading is encoded into the instance colour, so no per-shard material is needed.
 */
export class ShardField {
  readonly mesh: THREE.InstancedMesh;

  private readonly capacity: number;
  private readonly pool: Shard[] = [];
  private readonly free: number[] = [];
  private disposed = false;

  constructor(capacity: number) {
    this.capacity = capacity;
    const geometry = new THREE.OctahedronGeometry(0.5, 0);
    geometry.scale(0.5, 1.7, 0.5);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;

    _shardPos.set(0, -999, 0);
    _shardQuat.identity();
    _shardScale.set(0, 0, 0);
    _shardMatrix.compose(_shardPos, _shardQuat, _shardScale);
    _shardColor.setRGB(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.pool.push(makeShard());
      this.free.push(capacity - 1 - i);
      this.mesh.setMatrixAt(i, _shardMatrix);
      this.mesh.setColorAt(i, _shardColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  acquire(): Shard | null {
    if (this.disposed) return null;
    const index = this.free.pop();
    if (index === undefined) return null;
    const s = this.pool[index];
    s.alive = true;
    s.drawn = false;
    s.x = 0;
    s.y = 0;
    s.z = 0;
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    s.life = 1;
    s.maxLife = 1;
    s.delay = 0;
    s.size = 1;
    s.rx = Math.random() * Math.PI * 2;
    s.ry = Math.random() * Math.PI * 2;
    s.rz = Math.random() * Math.PI * 2;
    s.sx = 0;
    s.sy = 0;
    s.sz = 0;
    s.gravity = 9;
    s.drag = 0.4;
    s.cr = 1;
    s.cg = 1;
    s.cb = 1;
    return s;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = dt > 0.06 ? 0.06 : dt < 0 ? 0 : dt;
    if (step <= 0) return;

    for (let i = 0; i < this.capacity; i++) {
      const s = this.pool[i];
      if (!s.alive) {
        if (s.drawn) {
          _shardScale.set(0, 0, 0);
          _shardPos.set(s.x, s.y, s.z);
          _shardQuat.identity();
          _shardMatrix.compose(_shardPos, _shardQuat, _shardScale);
          this.mesh.setMatrixAt(i, _shardMatrix);
          _shardColor.setRGB(0, 0, 0);
          this.mesh.setColorAt(i, _shardColor);
          s.drawn = false;
        }
        continue;
      }

      if (s.delay > 0) {
        s.delay -= step;
        if (s.drawn) {
          _shardScale.set(0, 0, 0);
          _shardPos.set(s.x, s.y, s.z);
          _shardQuat.identity();
          _shardMatrix.compose(_shardPos, _shardQuat, _shardScale);
          this.mesh.setMatrixAt(i, _shardMatrix);
        }
        continue;
      }

      s.life -= step;
      if (s.life <= 0) {
        s.alive = false;
        this.free.push(i);
        _shardScale.set(0, 0, 0);
        _shardPos.set(s.x, s.y, s.z);
        _shardQuat.identity();
        _shardMatrix.compose(_shardPos, _shardQuat, _shardScale);
        this.mesh.setMatrixAt(i, _shardMatrix);
        _shardColor.setRGB(0, 0, 0);
        this.mesh.setColorAt(i, _shardColor);
        s.drawn = false;
        continue;
      }

      const damp = s.drag > 0 ? Math.max(0, 1 - s.drag * step) : 1;
      s.vx *= damp;
      s.vz *= damp;
      s.vy -= s.gravity * step;
      s.x += s.vx * step;
      s.y += s.vy * step;
      s.z += s.vz * step;
      s.rx += s.sx * step;
      s.ry += s.sy * step;
      s.rz += s.sz * step;

      const t = 1 - s.life / s.maxLife;
      // Fade by scale rather than by colour: shards use normal transparent
      // blending, so darkening the instance colour would read as black.
      const grow = 0.6 + 0.4 * smooth01(t / 0.06);
      const shrink = 1 - smooth01((t - 0.58) / 0.42);
      const scale = s.size * grow * shrink;
      _shardPos.set(s.x, s.y, s.z);
      _shardQuat.setFromEuler(_shardEuler.set(s.rx, s.ry, s.rz));
      _shardScale.set(scale, scale, scale);
      _shardMatrix.compose(_shardPos, _shardQuat, _shardScale);
      this.mesh.setMatrixAt(i, _shardMatrix);
      _shardColor.setRGB(s.cr, s.cg, s.cb);
      this.mesh.setColorAt(i, _shardColor);
      s.drawn = true;
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.geometry.dispose();
    const material = this.mesh.material;
    if (Array.isArray(material)) {
      for (const m of material) m.dispose();
    } else {
      material.dispose();
    }
    this.mesh.dispose();
    this.pool.length = 0;
    this.free.length = 0;
  }
}
