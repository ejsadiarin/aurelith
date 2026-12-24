import { touch } from '../touch';
import * as THREE from 'three';
import { PAL, SUN_DIR } from '../../../world/palette';
import { MATTER_DEPTH_GLSL, matterUniforms } from './MatterPass';

/**
 * Fire, smoke, dust and steam as lit volumes (#78). Each particle plays a
 * baked fluid simulation (assets-src/blender/fx → scripts/assets/build-fx.ts):
 * opacity, heat, and how light arriving from four sides falls through the
 * cloud. The shader relights that with the real sun and sky and colours the
 * heat with one of a few ramps. All sheets live in one texture array, so
 * every volume on screen is a single draw call, sorted back to front.
 */
export type SheetId = 'burst' | 'flame' | 'puff' | 'jet';
export const SHEETS: readonly SheetId[] = ['burst', 'flame', 'puff', 'jet'];
export const SHEET_COLS = 8;
export const SHEET_FRAMES = 64;
/** Sheets that loop; the others play once over the particle's life. */
const LOOPS: Record<SheetId, boolean> = { burst: false, flame: true, puff: false, jet: true };

export type RampId = 'fire' | 'aether' | 'void' | 'sun' | 'arcane';
const RAMP_IDS: Record<RampId, number> = { fire: 0, aether: 1, void: 2, sun: 3, arcane: 4 };

/** Heat → linear HDR, five stops (heat 0.2, 0.45, 0.7, 0.88, 1). */
const RAMPS: Record<RampId, readonly (readonly [number, number, number])[]> = {
  fire: [[0.2, 0.012, 0.003], [1.15, 0.14, 0.012], [2.6, 0.72, 0.06], [4.2, 2.1, 0.36], [6.2, 4.6, 1.7]],
  sun: [[0.3, 0.05, 0.004], [1.3, 0.36, 0.03], [2.9, 1.25, 0.16], [4.6, 2.9, 0.8], [6.4, 5.4, 2.9]],
  aether: [[0.0, 0.03, 0.12], [0.02, 0.22, 0.62], [0.12, 0.9, 1.9], [0.8, 2.6, 4.0], [3.2, 5.2, 6.2]],
  void: [[0.05, 0.0, 0.1], [0.26, 0.02, 0.6], [0.8, 0.12, 2.0], [2.2, 0.8, 4.2], [4.6, 3.2, 6.4]],
  arcane: [[0.01, 0.005, 0.12], [0.05, 0.04, 0.75], [0.2, 0.2, 2.2], [1.1, 1.2, 4.4], [4.2, 4.4, 6.6]],
};

export interface VolumeSpawn {
  sheet: SheetId;
  x: number;
  y: number;
  z: number;
  /** Width of the frame (m) at birth and at the end of life. */
  size: number;
  grow?: number;
  life: number;
  delay?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Fraction of velocity lost per second (exponential rate). */
  drag?: number;
  /** m/s² (negative rises). */
  gravity?: number;
  opacity?: number;
  /** Fade in / out as fractions of life. */
  fadeIn?: number;
  fadeOut?: number;
  /** Colour of the smoke or dust (hex, sRGB). */
  smoke?: number;
  ramp?: RampId;
  /** Heat multiplier: 0 makes any sheet a cold cloud. */
  heat?: number;
  /** Brightness of the glow. */
  glow?: number;
  /** One-shot sheets: > 1 spends fewer frames early (a fast start). */
  snap?: number;
  /** First and last frame (0..1) of a one-shot sheet. */
  from?: number;
  to?: number;
  /** Loop speed in frames/s. */
  fps?: number;
  /** `up`: stands on its base, turning only about the vertical. `along`: its left→right follows (ax, ay, az). */
  align?: 'free' | 'up' | 'along';
  ax?: number;
  ay?: number;
  az?: number;
  spin?: number;
  /** Height / width of the quad. */
  aspect?: number;
  /** #105: hangs in the air (1) or stands and burns (2): wind and void take it along (`Currents`). */
  airy?: 1 | 2;
  /** Curls over (rad/s): its velocity turns about the way (rx, rz), so edges of a torn cloud roll up. */
  roll?: number;
  rx?: number;
  rz?: number;
  /** Carried by the air (m/s), on top of its own velocity and not slowed by drag. */
  kx?: number;
  kz?: number;
  /** Called every step while alive, to follow something. */
  follow?: (p: VolumeParticle, dt: number) => boolean;
}

export interface VolumeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  t: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  s0: number;
  s1: number;
  drag: number;
  gravity: number;
  fadeOut: number;
  opacity: number;
  ax: number;
  ay: number;
  az: number;
  airy: number;
  roll: number;
  rx: number;
  rz: number;
  kx: number;
  kz: number;
  r: number;
  g: number;
  b: number;
  /** The last flight that moved it. */
  mark: number;
}

interface Particle extends VolumeParticle {
  sheet: number;
  loop: boolean;
  delay: number;
  fadeIn: number;
  ramp: number;
  heat: number;
  glow: number;
  snap: number;
  from: number;
  to: number;
  fps: number;
  align: number;
  angle: number;
  spin: number;
  aspect: number;
  flip: number;
  phase: number;
  depth: number;
  follow: ((p: VolumeParticle, dt: number) => boolean) | null;
}

const CAPACITY = 640;

const VERT = /* glsl */ `
  attribute vec4 iPos;   // xyz, size
  attribute vec4 iFrame; // sheet, frame, opacity, rotation
  attribute vec4 iLook;  // smoke rgb, heat
  attribute vec4 iAxis;  // axis xyz, align (0 free, 1 up, 2 along)
  attribute vec4 iMore;  // ramp, glow, aspect, flip
  varying vec2 vUv;
  varying vec3 vSun;     // sun in the quad's frame: right, up, toward the eye
  varying float vViewZ;
  varying float vSize;
  flat varying vec4 vFrame;
  flat varying vec4 vLook;
  flat varying vec4 vMore;
  uniform vec3 uSunDir;
  #include <fog_pars_vertex>
  void main() {
    vec3 eye = normalize(cameraPosition - iPos.xyz);
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 right;
    vec3 up;
    if (iAxis.w < 0.5) {
      float c = cos(iFrame.w);
      float s = sin(iFrame.w);
      right = camRight * c + camUp * s;
      up = camUp * c - camRight * s;
    } else if (iAxis.w < 1.5) {
      up = normalize(iAxis.xyz);
      right = normalize(cross(up, eye));
      // From above, lean the sheet back so it never turns edge-on.
      up = normalize(mix(up, cross(eye, right), smoothstep(0.35, 0.95, abs(dot(up, eye)))));
    } else {
      right = normalize(iAxis.xyz);
      vec3 side = cross(eye, right);
      up = length(side) > 0.05 ? normalize(side) : camUp;
      right = normalize(mix(right, cross(up, eye), smoothstep(0.6, 0.98, abs(dot(right, eye)))));
    }
    vec2 corner = position.xy;
    vec2 span = vec2(iPos.w, iPos.w * iMore.z);
    // Standing fire grows from its base; everything else from its centre.
    vec2 offset = vec2(corner.x * span.x, (iAxis.w > 0.5 && iAxis.w < 1.5 ? corner.y + 0.5 : corner.y) * span.y);
    vec3 world = iPos.xyz + right * offset.x + up * offset.y;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    vUv = vec2(iMore.w < 0.0 ? 0.5 - corner.x : corner.x + 0.5, corner.y + 0.5);
    vSun = vec3(dot(uSunDir, right) * (iMore.w < 0.0 ? -1.0 : 1.0), dot(uSunDir, up), dot(uSunDir, eye));
    vViewZ = -mvPosition.z;
    vSize = iPos.w;
    vFrame = iFrame;
    vLook = iLook;
    vMore = iMore;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uLight; // lit from right, above, left
  uniform sampler2DArray uBody;  // opacity, heat, lit from below
  uniform vec3 uRamps[25];
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  uniform vec3 uGroundColor;
  uniform float uGloom;
  varying vec2 vUv;
  varying vec3 vSun;
  varying float vViewZ;
  varying float vSize;
  flat varying vec4 vFrame;
  flat varying vec4 vLook;
  flat varying vec4 vMore;
  ${MATTER_DEPTH_GLSL}
  #include <fog_pars_fragment>
  vec3 cell(float frame) {
    float col = mod(frame, ${SHEET_COLS}.0);
    float row = floor(frame / ${SHEET_COLS}.0);
    vec2 inner = clamp(vUv, 0.004, 0.996);
    // The jet's simulation box is wide and low: it fills the lower part of its cell.
    if (vFrame.x > 2.5) inner.y *= 0.45;
    return vec3((col + inner.x) / ${SHEET_COLS}.0, 1.0 - (row + 1.0 - inner.y) / ${(SHEET_FRAMES / SHEET_COLS).toFixed(1)}, vFrame.x);
  }
  vec3 ramp(float heat, int id) {
    int o = id * 5;
    vec3 c = uRamps[o] * smoothstep(0.03, 0.2, heat);
    c = mix(c, uRamps[o + 1], smoothstep(0.2, 0.45, heat));
    c = mix(c, uRamps[o + 2], smoothstep(0.45, 0.7, heat));
    c = mix(c, uRamps[o + 3], smoothstep(0.7, 0.88, heat));
    return mix(c, uRamps[o + 4], smoothstep(0.88, 1.0, heat));
  }
  void main() {
    float gap = sceneGap(vViewZ);
    if (gap < 0.0) discard;
    float f0 = floor(vFrame.y);
    float k = vFrame.y - f0;
    vec3 a = cell(f0);
    vec3 b = cell(mod(f0 + 1.0, ${SHEET_FRAMES}.0));
    vec3 body = mix(texture(uBody, a).rgb, texture(uBody, b).rgb, k);
    float alpha = body.r * vFrame.z;
    if (alpha < 0.003) discard;
    vec3 light = mix(texture(uLight, a).rgb, texture(uLight, b).rgb, k);

    // Sun: weight the baked sides by where it stands in the quad's frame.
    vec3 w = vSun * vSun;
    float side = vSun.x > 0.0 ? light.r : light.b;
    float vertical = vSun.y > 0.0 ? light.g : body.b;
    float facing = (light.r + light.b + light.g) * 0.42 + 0.1;
    float through = (1.0 - body.r) * 0.9 + 0.12;
    float sun = w.x * side + w.y * vertical + w.z * (vSun.z > 0.0 ? facing : through);
    vec3 lit = uSunColor * sun * (1.0 - uGloom) + uSkyColor * (0.25 + 0.75 * light.g) + uGroundColor * body.b;

    float heat = clamp(body.g * vLook.w, 0.0, 1.0);
    vec3 glow = ramp(heat, int(vMore.x + 0.5)) * vMore.y;
    vec3 color = vLook.rgb * lit;

    // Soft where it meets the world and right in front of the lens.
    float soft = clamp(gap / (vSize * 0.16 + 0.05), 0.0, 1.0) * smoothstep(0.35, 1.6, vViewZ);
    alpha *= soft;
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
    // Flame is part light: it hides less of what is behind it than smoke does.
    gl_FragColor = vec4(gl_FragColor.rgb * alpha + glow * alpha, alpha * (1.0 - 0.3 * heat));
  }
`;

const _c = new THREE.Color();

/** A 1-frame soft blob per sheet, so everything still reads without the files. */
function placeholder(channels: 3): THREE.DataArrayTexture {
  const n = 8;
  const data = new Uint8Array(n * n * 4 * SHEETS.length);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 150;
    data[i + 1] = 160;
    data[i + 2] = 130;
    data[i + 3] = 255;
  }
  void channels;
  const t = new THREE.DataArrayTexture(data, n, n, SHEETS.length);
  t.needsUpdate = true;
  return t;
}

export class Volumes {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly particles: Particle[] = [];
  private readonly order: Particle[] = [];
  private readonly buffers: Record<'iPos' | 'iFrame' | 'iLook' | 'iAxis' | 'iMore', THREE.InstancedBufferAttribute>;
  private cursor = 0;
  spawned = 0;
  loaded = false;

  constructor() {
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    this.geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const buffer = (name: string): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      return a;
    };
    this.buffers = { iPos: buffer('iPos'), iFrame: buffer('iFrame'), iLook: buffer('iLook'), iAxis: buffer('iAxis'), iMore: buffer('iMore') };
    this.geometry.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      name: 'matter-volumes',
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        ...matterUniforms,
        uLight: { value: placeholder(3) },
        uBody: { value: placeholder(3) },
        uRamps: { value: (Object.keys(RAMP_IDS) as RampId[]).flatMap((id) => RAMPS[id].map((c) => new THREE.Vector3(...c))) },
        uSunDir: { value: new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize() },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(2.6) },
        uSkyColor: { value: new THREE.Color(0x9fb4d8).multiplyScalar(0.85) },
        uGroundColor: { value: new THREE.Color(0xb59a6a).multiplyScalar(0.3) },
        uGloom: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      fog: true,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'matter-volumes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    for (let i = 0; i < CAPACITY; i++) this.particles.push(blank());
  }

  /** Fetch and decode the sheets (once); without them the placeholder stays. */
  async load(base: string): Promise<boolean> {
    try {
      const images = await Promise.all(
        SHEETS.flatMap((id) => ['light', 'body'].map(async (kind) => {
          const response = await fetch(`${base}assets/fx/${id}-${kind}.webp`);
          if (!response.ok) throw new Error(`${id}-${kind}: ${response.status}`);
          return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        })),
      );
      const size = images[0].width;
      const canvas = new OffscreenCanvas(size, size);
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const arrays = [0, 1].map((kind) => {
        const data = new Uint8Array(size * size * 4 * SHEETS.length);
        SHEETS.forEach((_, layer) => {
          // Flip to GL's bottom-up rows.
          context.setTransform(1, 0, 0, -1, 0, size);
          context.drawImage(images[layer * 2 + kind], 0, 0);
          data.set(context.getImageData(0, 0, size, size).data, layer * size * size * 4);
        });
        const texture = new THREE.DataArrayTexture(data, size, size, SHEETS.length);
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.colorSpace = THREE.NoColorSpace;
        texture.needsUpdate = true;
        return texture;
      });
      for (const image of images) image.close();
      (this.material.uniforms.uLight.value as THREE.Texture).dispose();
      (this.material.uniforms.uBody.value as THREE.Texture).dispose();
      [this.material.uniforms.uLight.value, this.material.uniforms.uBody.value] = arrays;
      this.loaded = true;
      return true;
    } catch (error) {
      console.warn('AURELITH vfx: effect sheets missing; using soft blobs', error);
      return false;
    }
  }

  /** 0 = golden hour, 1 = no direct sun (eclipses, the Sanctum). */
  set gloom(value: number) {
    this.material.uniforms.uGloom.value = value;
  }

  spawn(o: VolumeSpawn): VolumeParticle {
    let p = this.particles[this.cursor];
    for (let i = 0; i < CAPACITY && p.active; i++) {
      this.cursor = (this.cursor + 1) % CAPACITY;
      p = this.particles[this.cursor];
    }
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.spawned++;
    p.active = true;
    p.sheet = SHEETS.indexOf(o.sheet);
    p.loop = LOOPS[o.sheet];
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.t = 0;
    p.life = Math.max(0.02, o.life);
    p.delay = o.delay ?? 0;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.drag = o.drag ?? 0;
    p.gravity = o.gravity ?? 0;
    p.s0 = o.size;
    p.s1 = o.grow ?? o.size;
    touch(p.x, p.y, p.z, Math.min(4, p.s1 * 0.45));
    p.opacity = o.opacity ?? 1;
    p.fadeIn = o.fadeIn ?? 0.02;
    p.fadeOut = o.fadeOut ?? 0.3;
    _c.setHex(o.smoke ?? 0x5a4c44);
    p.r = _c.r;
    p.g = _c.g;
    p.b = _c.b;
    p.ramp = RAMP_IDS[o.ramp ?? 'fire'];
    p.heat = o.heat ?? 1;
    p.glow = o.glow ?? 1;
    p.snap = o.snap ?? 1.6;
    p.from = o.from ?? 0;
    p.to = o.to ?? 1;
    p.fps = o.fps ?? 34;
    p.align = o.align === 'up' ? 1 : o.align === 'along' ? 2 : 0;
    p.ax = o.ax ?? 0;
    p.ay = o.ay ?? 1;
    p.az = o.az ?? 0;
    p.angle = p.align === 0 && o.sheet !== 'flame' ? (Math.random() - 0.5) * 1.1 : 0;
    p.spin = o.spin ?? 0;
    p.aspect = o.aspect ?? 1;
    p.flip = p.align !== 2 && Math.random() < 0.5 ? -1 : 1;
    p.phase = Math.random() * SHEET_FRAMES;
    p.airy = o.airy ?? 0;
    p.roll = o.roll ?? 0;
    p.rx = o.rx ?? 0;
    p.rz = o.rz ?? 1;
    p.kx = o.kx ?? 0;
    p.kz = o.kz ?? 0;
    p.mark = 0;
    p.follow = o.follow ?? null;
    return p;
  }

  get active(): number {
    return this.order.length;
  }

  /** What is on screen now (read right after a step). */
  get live(): readonly VolumeParticle[] {
    return this.order;
  }

  update(dt: number, eye: THREE.Vector3): void {
    this.order.length = 0;
    for (const p of this.particles) {
      if (!p.active) continue;
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay > 0) continue;
      }
      p.t += dt;
      if (p.t >= p.life || (p.follow && !p.follow(p, dt))) {
        p.active = false;
        p.follow = null;
        continue;
      }
      const keep = Math.exp(-p.drag * dt);
      p.vx *= keep;
      p.vz *= keep;
      p.vy = p.vy * keep - p.gravity * dt;
      if (p.roll !== 0) {
        const side = p.vx * p.rz - p.vz * p.rx;
        const c = Math.cos(p.roll * dt);
        const s = Math.sin(p.roll * dt);
        const turned = side * c - p.vy * s;
        p.vy = side * s + p.vy * c;
        p.vx += (turned - side) * p.rz;
        p.vz -= (turned - side) * p.rx;
      }
      p.x += (p.vx + p.kx) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + p.kz) * dt;
      p.angle += p.spin * dt;
      const dx = p.x - eye.x;
      const dy = p.y - eye.y;
      const dz = p.z - eye.z;
      p.depth = dx * dx + dy * dy + dz * dz;
      this.order.push(p);
    }
    this.order.sort(farFirst);
    const { iPos, iFrame, iLook, iAxis, iMore } = this.buffers;
    let i = 0;
    for (const p of this.order) {
      const u = p.t / p.life;
      const out = 1 - (1 - u) * (1 - u) * (1 - u);
      const fade = Math.min(1, u / Math.max(1e-3, p.fadeIn)) * Math.min(1, (1 - u) / Math.max(1e-3, p.fadeOut));
      const frame = p.loop ? (p.phase + p.t * p.fps) % SHEET_FRAMES : (p.from + (p.to - p.from) * (1 - Math.pow(1 - u, p.snap))) * (SHEET_FRAMES - 1.001);
      iPos.setXYZW(i, p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * out);
      iFrame.setXYZW(i, p.sheet, frame, p.opacity * fade, p.angle);
      iLook.setXYZW(i, p.r, p.g, p.b, p.heat);
      iAxis.setXYZW(i, p.ax, p.ay, p.az, p.align);
      iMore.setXYZW(i, p.ramp, p.glow, p.aspect, p.flip);
      i++;
    }
    this.geometry.instanceCount = i;
    this.mesh.visible = i > 0;
    if (i === 0) return;
    for (const a of Object.values(this.buffers)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, i * 4);
      a.needsUpdate = true;
    }
  }

  clear(): void {
    for (const p of this.particles) {
      p.active = false;
      p.follow = null;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    (this.material.uniforms.uLight.value as THREE.Texture).dispose();
    (this.material.uniforms.uBody.value as THREE.Texture).dispose();
    this.material.dispose();
  }
}

const farFirst = (a: Particle, b: Particle): number => b.depth - a.depth;

function blank(): Particle {
  return {
    active: false, x: 0, y: 0, z: 0, t: 0, sheet: 0, loop: false, life: 1, delay: 0, vx: 0, vy: 0, vz: 0, drag: 0, gravity: 0,
    s0: 1, s1: 1, opacity: 1, fadeIn: 0, fadeOut: 0, r: 1, g: 1, b: 1, ramp: 0, heat: 1, glow: 1, snap: 1, from: 0, to: 1, fps: 30,
    align: 0, ax: 0, ay: 1, az: 0, angle: 0, spin: 0, aspect: 1, flip: 1, phase: 0, depth: 0, airy: 0, roll: 0, rx: 0, rz: 1, kx: 0, kz: 0, mark: 0, follow: null,
  };
}
