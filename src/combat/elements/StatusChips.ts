/**
 * Status chips (#77): small round tokens above a health bar, one per status,
 * draining as it runs out. Each has its own silhouette as well as its own
 * colour. One instanced draw for the whole field; nothing pulses or flashes, only a
 * stun's swirl turns slowly. Over the hero's head too.
 */
import * as THREE from 'three';
import { ELEMENT_COLOR } from './table';
import { STATUS, type ElementState } from './status';
import type { StatusId } from './types';

const MAX = 160;
const SIZE = 0.24;
const GAP = 0.27;
const CELL = 64;

/** What is no element's: a stun, a slow, feet held fast. */
export type ChipId = StatusId | 'stunned' | 'slowed' | 'rooted';

/** Atlas order. */
const CHIPS: ReadonlyArray<{ id: ChipId; color: number; full: number; draw: (c: CanvasRenderingContext2D) => void }> = [
  {
    id: 'burning',
    color: ELEMENT_COLOR.solar,
    full: STATUS.burning.duration,
    draw: (c) => {
      // A flame.
      c.moveTo(32, 12);
      c.bezierCurveTo(46, 25, 47, 34, 46, 40);
      c.bezierCurveTo(45, 50, 38, 53, 32, 53);
      c.bezierCurveTo(24, 53, 18, 48, 18, 39);
      c.bezierCurveTo(18, 31, 24, 29, 25, 22);
      c.bezierCurveTo(29, 25, 30, 28, 30, 31);
      c.bezierCurveTo(34, 26, 34, 19, 32, 12);
    },
  },
  {
    id: 'soaked',
    color: ELEMENT_COLOR.tide,
    full: STATUS.soaked.duration,
    draw: (c) => {
      // A drop.
      c.moveTo(32, 12);
      c.bezierCurveTo(40, 25, 46, 32, 46, 39);
      c.bezierCurveTo(46, 48, 40, 53, 32, 53);
      c.bezierCurveTo(24, 53, 18, 48, 18, 39);
      c.bezierCurveTo(18, 32, 24, 25, 32, 12);
    },
  },
  {
    id: 'chilled',
    color: ELEMENT_COLOR.frost,
    full: STATUS.chilled.duration,
    draw: (c) => {
      // Three crossed bars: a flake.
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        const x = Math.cos(a);
        const y = Math.sin(a);
        c.moveTo(32 - x * 20 - y * 3, 32 - y * 20 + x * 3);
        c.lineTo(32 + x * 20 - y * 3, 32 + y * 20 + x * 3);
        c.lineTo(32 + x * 20 + y * 3, 32 + y * 20 - x * 3);
        c.lineTo(32 - x * 20 + y * 3, 32 - y * 20 - x * 3);
        c.closePath();
      }
    },
  },
  {
    id: 'frozen',
    color: 0xffffff,
    full: STATUS.frozen.duration,
    draw: (c) => {
      // A solid hexagon: a block of ice.
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
        if (k === 0) c.moveTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20);
        else c.lineTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 20);
      }
      c.closePath();
    },
  },
  {
    id: 'charged',
    color: ELEMENT_COLOR.storm,
    full: STATUS.charged.duration,
    draw: (c) => {
      // A bolt.
      c.moveTo(37, 11);
      c.lineTo(19, 35);
      c.lineTo(30, 35);
      c.lineTo(26, 53);
      c.lineTo(45, 28);
      c.lineTo(34, 28);
      c.closePath();
    },
  },
  {
    id: 'stunned',
    color: 0xffd15c,
    full: 1,
    draw: (c) => {
      // A swirl, wound twice, thick outside; it turns slowly (`SWIRL`).
      const at = (t: number, off: number): [number, number] => {
        const r = 3 + 16 * t + off * (1 + 2.2 * t);
        const a = t * Math.PI * 4;
        return [32 + Math.cos(a) * r, 32 + Math.sin(a) * r];
      };
      for (let i = 0; i <= 60; i++) c.lineTo(...at(i / 60, 1));
      for (let i = 60; i >= 0; i--) c.lineTo(...at(i / 60, -1));
      c.closePath();
    },
  },
  {
    id: 'slowed',
    color: 0x8fb4e8,
    full: 1,
    draw: (c) => {
      // Two arrowheads pointing down.
      for (const y of [17, 32]) {
        c.moveTo(17, y);
        c.lineTo(32, y + 13);
        c.lineTo(47, y);
        c.lineTo(47, y + 6);
        c.lineTo(32, y + 19);
        c.lineTo(17, y + 6);
        c.closePath();
      }
    },
  },
  {
    id: 'rooted',
    color: 0xb6d36a,
    full: 1,
    draw: (c) => {
      // A stem that goes down into three roots.
      c.moveTo(28, 11);
      c.lineTo(36, 11);
      c.lineTo(36, 28);
      c.lineTo(52, 47);
      c.lineTo(46, 52);
      c.lineTo(36, 40);
      c.lineTo(35, 54);
      c.lineTo(29, 54);
      c.lineTo(28, 40);
      c.lineTo(18, 52);
      c.lineTo(12, 47);
      c.lineTo(28, 28);
      c.closePath();
    },
  },
];
const PICTURES = new Map<ChipId, string>();
/** One chip's glyph in its colour, as a picture for the page (`HeadRow`). */
export function chipPicture(id: ChipId): string {
  let url = PICTURES.get(id);
  if (url === undefined) {
    const chip = CHIPS.find((c) => c.id === id)!;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CELL;
    const c = canvas.getContext('2d');
    if (c) {
      c.fillStyle = `#${chip.color.toString(16).padStart(6, '0')}`;
      c.beginPath();
      chip.draw(c);
      c.fill();
    }
    url = canvas.toDataURL();
    PICTURES.set(id, url);
  }
  return url;
}
/** Share of a status's time still to come. */
export const statusShare = (state: ElementState, id: StatusId): number => elementShare(state, CHIPS.findIndex((chip) => chip.id === id));
const SWIRL = CHIPS.findIndex((chip) => chip.id === 'stunned');

function atlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * CHIPS.length;
  canvas.height = CELL;
  const c = canvas.getContext('2d');
  if (c) {
    CHIPS.forEach((chip, i) => {
      c.save();
      c.translate(i * CELL, 0);
      c.fillStyle = '#ffffff';
      c.beginPath();
      chip.draw(c);
      c.fill();
      c.restore();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

const VERTEX = /* glsl */ `
attribute vec4 aAt;    // world xyz, chip index
attribute vec2 aSlot;  // offset along the bar (m), share of time left
varying vec2 vUv;
varying float vChip;
varying float vLeft;
void main() {
  vUv = uv;
  vChip = aAt.w;
  vLeft = aSlot.y;
  // Screen-facing, like the bar under it.
  vec4 view = viewMatrix * vec4(aAt.xyz, 1.0);
  view.xy += vec2(aSlot.x + position.x * ${SIZE}, position.y * ${SIZE});
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTurn;
uniform vec3 uColor[${CHIPS.length}];
varying vec2 vUv;
varying float vChip;
varying float vLeft;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  int chip = int(vChip + 0.5);
  vec2 g = vUv - 0.5;
  if (chip == ${SWIRL}) g = mat2(cos(uTurn), sin(uTurn), -sin(uTurn), cos(uTurn)) * g;
  float glyph = texture2D(uAtlas, vec2((vChip + clamp(g.x + 0.5, 0.0, 1.0)) / ${CHIPS.length}.0, g.y + 0.5)).r;
  vec3 color = uColor[chip];
  // The ring runs down clockwise from the top.
  float turn = atan(p.x, p.y) / 6.2831853;
  float ring = smoothstep(0.8, 0.84, r) * step(turn < 0.0 ? turn + 1.0 : turn, vLeft);
  vec3 c = mix(vec3(0.035, 0.07, 0.09), color, max(glyph, ring));
  gl_FragColor = vec4(c, 0.94 * (1.0 - smoothstep(0.95, 1.0, r)));
}`;

export class StatusChips {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly slot = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private readonly texture = atlas();
  private count = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('uv', quad.getAttribute('uv'));
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.slot.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aAt', this.at);
    geometry.setAttribute('aSlot', this.slot);
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTurn: { value: 0 }, uAtlas: { value: this.texture }, uColor: { value: CHIPS.map((c) => new THREE.Color(c.color)) } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'status-chips';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 42;
  }

  /** Chips shown this frame. */
  get shown(): number {
    return this.count;
  }

  begin(time = 0): void {
    this.count = 0;
    this.mesh.material.uniforms.uTurn.value = (time * 3.2) % (Math.PI * 2);
  }

  /** Chips for one target, centred on (x, y, z). `stunned`: share of a stun still to come. */
  add(state: ElementState, x: number, y: number, z: number, stunned = 0, slowed = false): void {
    const left = (s: ElementState, i: number): number => (CHIPS[i].id === 'stunned' ? stunned : CHIPS[i].id === 'slowed' ? (slowed ? 1 : 0) : CHIPS[i].id === 'rooted' ? 0 : elementShare(s, i));
    let n = 0;
    for (let i = 0; i < CHIPS.length; i++) if (left(state, i) > 0) n++;
    if (n === 0 || this.count + n > MAX) return;
    let k = 0;
    for (let i = 0; i < CHIPS.length; i++) {
      const share = left(state, i);
      if (share <= 0) continue;
      this.at.setXYZW(this.count, x, y, z, i);
      this.slot.setXY(this.count, (k - (n - 1) / 2) * GAP, Math.min(1, share));
      this.count++;
      k++;
    }
  }

  end(): void {
    const geometry = this.mesh.geometry;
    if (this.count === 0 && geometry.instanceCount === 0) return;
    geometry.instanceCount = this.count;
    this.at.clearUpdateRanges();
    this.at.addUpdateRange(0, this.count * 4);
    this.at.needsUpdate = true;
    this.slot.clearUpdateRanges();
    this.slot.addUpdateRange(0, this.count * 2);
    this.slot.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
    this.mesh.removeFromParent();
  }
}

function elementShare(state: ElementState, chip: number): number {
  const { id, full } = CHIPS[chip] as { id: StatusId; full: number };
  // A boss under ice is only slowed: show the chill.
  if (state.brittle && state.frozen.t > 0) return id === 'chilled' ? state.frozen.t / STATUS.frozen.duration : id === 'frozen' ? 0 : state[id].t / full;
  return state[id].t / full;
}
