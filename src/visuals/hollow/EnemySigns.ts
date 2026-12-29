/**
 * What tells an enemy from the grass (#250): a red health bar with its name over the head and a thin red ring at its feet.
 * One instanced draw for all bars, one for all rings. An idle one's bar goes behind hills and houses like the body does; that of
 * one that fights close by, or is marked, is always seen. From afar the bar grows, so that the name stays readable, and then fades.
 */
import * as THREE from 'three';

const MAX = 96;
const NAMES = 16;
/** The atlas: one name per row, px. */
const ROW = { width: 512, height: 64 } as const;
/** The whole sign and its parts at scale 1, m. `name`: height of a row of the atlas. */
export const SIGN = { width: 2.2, height: 0.36, bar: 0.075, name: 0.26 } as const;
/** Metres from the camera: up to `near` as drawn, then growing with the distance up to `most` times. */
const GROW = { near: 9, most: 2.6 } as const;
/** From where to where a sign fades out, m: nobody has noticed the hero, or a fight is on. `through`: this near the camera, one that fights is seen through things. */
export const SEEN = { idle: [30, 38], fight: [60, 75], through: 22 } as const;

export type SignLook = 'plain' | 'strong' | 'dummy';
/** Fill of the bar, colour of the name. */
const LOOKS: Record<SignLook, { bar: number; name: number }> = {
  plain: { bar: 0xc8322b, name: 0xf6ecd8 },
  strong: { bar: 0xb4231f, name: 0xf0cf86 },
  dummy: { bar: 0xe0b050, name: 0xf6ecd8 },
};
const RING = 0xd8362c;

/** How much larger a sign is drawn `distance` metres away. Pure. */
export function signScale(distance: number): number {
  return Math.min(GROW.most, Math.max(1, distance / GROW.near));
}

/** 0…1 how much of a sign is seen `distance` metres away. Pure. */
export function signShare(distance: number, fight: boolean): number {
  const [from, to] = fight ? SEEN.fight : SEEN.idle;
  return Math.min(1, Math.max(0, (to - distance) / (to - from)));
}

const BAR_VERTEX = /* glsl */ `
attribute vec4 aAt;    // world xyz of the sign's foot, scale
attribute vec4 aSign;  // share of health, half the bar's length (m), row of the name (-1: none), opacity
attribute vec4 aFill;  // rgb, 1 = seen through things
attribute vec3 aInk;
varying vec2 vP;
varying vec4 vSign;
varying vec3 vFill;
varying vec3 vInk;
void main() {
  vP = vec2(position.x * ${SIGN.width.toFixed(3)}, (position.y + 0.5) * ${SIGN.height.toFixed(3)});
  vSign = aSign;
  vFill = aFill.rgb;
  vInk = aInk;
  vec4 view = viewMatrix * vec4(aAt.xyz, 1.0);
  view.xy += vP * aAt.w;
  gl_Position = projectionMatrix * view;
  if (aFill.a > 0.5) gl_Position.z = -0.999 * gl_Position.w;
}`;

const BAR_FRAGMENT = /* glsl */ `
uniform sampler2D uNames;
varying vec2 vP;
varying vec4 vSign;
varying vec3 vFill;
varying vec3 vInk;
void main() {
  float most = vSign.y;
  // A slim bar with pointed ends.
  float mid = ${(SIGN.bar / 2 + 0.02).toFixed(4)};
  float up = abs(vP.y - mid);
  float end = most - up * 0.9;
  float soft = fwidth(vP.x) + 0.0015;
  float rim = (1.0 - smoothstep(${(SIGN.bar / 2 + 0.012).toFixed(4)}, ${(SIGN.bar / 2 + 0.018).toFixed(4)} + soft, up)) * (1.0 - smoothstep(end + 0.014, end + 0.02 + soft, abs(vP.x)));
  float inside = (1.0 - smoothstep(${(SIGN.bar / 2 - 0.004).toFixed(4)}, ${(SIGN.bar / 2).toFixed(4)} + soft, up)) * (1.0 - smoothstep(end - 0.004, end + soft, abs(vP.x)));
  float full = inside * (1.0 - smoothstep(0.0, soft, vP.x - (vSign.x * 2.0 - 1.0) * most));
  vec3 track = vec3(0.012, 0.012, 0.014);
  // Lit a little from above.
  vec3 color = mix(track, vFill * (1.0 + 0.45 * (vP.y - mid) / ${(SIGN.bar / 2).toFixed(4)}), full);
  float alpha = max(rim * 0.72, full);
  float over = vP.y - ${(SIGN.height - SIGN.name).toFixed(3)};
  if (vSign.z >= 0.0 && over > 0.0) {
    vec2 at = vec2(vP.x / ${((SIGN.name * ROW.width) / ROW.height).toFixed(4)} + 0.5, over / ${SIGN.name.toFixed(3)});
    if (at.x > 0.0 && at.x < 1.0 && at.y < 1.0) {
      // r: the letters, g: the dark round them.
      vec2 ink = texture2D(uNames, vec2(at.x, 1.0 - (vSign.z + 1.0 - at.y) / ${NAMES}.0)).rg;
      color = mix(color, mix(track, vInk, ink.r), max(ink.r, ink.g));
      alpha = max(alpha, max(ink.r, ink.g * 0.8));
    }
  }
  alpha *= vSign.w;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
}`;

const RING_VERTEX = /* glsl */ `
attribute vec4 aAt;    // world xyz of the feet, radius
attribute vec3 aSlope; // rise per metre along x and z, opacity
varying vec2 vP;
varying float vA;
varying float vR;
void main() {
  vP = position.xy * 2.0;
  vA = aSlope.z;
  vR = aAt.w;
  vec2 out2 = vP * (aAt.w + 0.12);
  vec4 view = viewMatrix * vec4(aAt.x + out2.x, aAt.y + 0.05 + dot(aSlope.xy, out2), aAt.z + out2.y, 1.0);
  gl_Position = projectionMatrix * view;
  // Half a metre nearer for the depth test alone: blades of grass and small bumps do not swallow it, the body still stands before it.
  view.z = min(view.z + 0.5, -0.2);
  vec4 near = projectionMatrix * view;
  gl_Position.z = near.z / near.w * gl_Position.w;
}`;

const RING_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying vec2 vP;
varying float vA;
varying float vR;
void main() {
  // Metres from the ring's line.
  float r = length(vP) * (vR + 0.12);
  float off = r - vR;
  float soft = fwidth(r);
  float line = 1.0 - smoothstep(0.022, 0.034 + soft, abs(off));
  float glow = off < 0.0 ? 0.3 * smoothstep(-0.32, 0.0, off) : 0.3 * (1.0 - smoothstep(0.0, 0.11, off));
  float alpha = max(line * 0.92, glow) * vA;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor, alpha);
}`;

interface Field {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  attributes: THREE.InstancedBufferAttribute[];
  count: number;
}

function field(name: string, sizes: Record<string, number>, material: THREE.ShaderMaterial, order: number): Field {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  const attributes = Object.entries(sizes).map(([key, size]) => {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(key, attribute);
    return attribute;
  });
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  return { mesh, attributes, count: 0 };
}

export class EnemySigns {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private readonly rows = new Map<string, number>();
  private readonly bars: Field;
  private readonly rings: Field;
  private readonly inks = new Map<SignLook, { bar: THREE.Color; name: THREE.Color }>();

  constructor() {
    this.canvas.width = ROW.width;
    this.canvas.height = ROW.height * NAMES;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy = 4;
    const common = { transparent: true, depthWrite: false, toneMapped: false } as const;
    this.bars = field('enemy-bars', { aAt: 4, aSign: 4, aFill: 4, aInk: 3 }, new THREE.ShaderMaterial({ ...common, vertexShader: BAR_VERTEX, fragmentShader: BAR_FRAGMENT, uniforms: { uNames: { value: this.texture } } }), 40);
    this.rings = field('enemy-rings', { aAt: 4, aSlope: 3 }, new THREE.ShaderMaterial({ ...common, side: THREE.DoubleSide, vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, uniforms: { uColor: { value: new THREE.Color(RING) } } }), 6);
    this.group.add(this.bars.mesh, this.rings.mesh);
    for (const [look, { bar, name }] of Object.entries(LOOKS) as Array<[SignLook, { bar: number; name: number }]>) this.inks.set(look, { bar: new THREE.Color(bar), name: new THREE.Color(name) });
  }

  /** Bars and rings shown this frame. */
  get shown(): { bars: number; rings: number } {
    return { bars: this.bars.count, rings: this.rings.count };
  }

  begin(): void {
    this.bars.count = this.rings.count = 0;
  }

  /** The bar's foot is at (x, y, z). `length`: of the bar, m; `through`: seen through whatever stands before it. */
  bar(x: number, y: number, z: number, scale: number, health: number, length: number, name: string | null, look: SignLook, share: number, through: boolean): void {
    const i = this.bars.count;
    if (i >= MAX || share <= 0) return;
    const [at, sign, fill, ink] = this.bars.attributes;
    const color = this.inks.get(look)!;
    at.setXYZW(i, x, y, z, scale);
    sign.setXYZW(i, health, length / 2, name === null ? -1 : this.row(name), share);
    fill.setXYZW(i, color.bar.r, color.bar.g, color.bar.b, through ? 1 : 0);
    ink.setXYZ(i, color.name.r, color.name.g, color.name.b);
    this.bars.count++;
  }

  ring(x: number, y: number, z: number, radius: number, slopeX: number, slopeZ: number, share: number): void {
    const i = this.rings.count;
    if (i >= MAX || share <= 0) return;
    this.rings.attributes[0].setXYZW(i, x, y, z, radius);
    this.rings.attributes[1].setXYZ(i, slopeX, slopeZ, share);
    this.rings.count++;
  }

  end(): void {
    for (const { mesh, attributes, count } of [this.bars, this.rings]) {
      if (count === 0 && mesh.geometry.instanceCount === 0) continue;
      mesh.geometry.instanceCount = count;
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  /** The atlas row of a name, drawn when it is first asked for. */
  private row(name: string): number {
    const known = this.rows.get(name);
    if (known !== undefined) return known;
    if (this.rows.size >= NAMES) return -1;
    const row = this.rows.size;
    this.rows.set(name, row);
    const c = this.canvas.getContext('2d');
    if (c) {
      const y = (row + 0.5) * ROW.height;
      const face = getComputedStyle(document.documentElement).getPropertyValue('--sans').trim() || 'sans-serif';
      c.font = `600 38px ${face}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      // Green: the dark round the letters; red: the letters.
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = '#00ff00';
      c.lineWidth = 9;
      c.strokeText(name, ROW.width / 2, y, ROW.width - 20);
      c.fillStyle = '#ff0000';
      c.fillText(name, ROW.width / 2, y, ROW.width - 20);
      this.texture.needsUpdate = true;
    }
    return row;
  }

  dispose(): void {
    for (const { mesh } of [this.bars, this.rings]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.texture.dispose();
    this.group.removeFromParent();
  }
}
