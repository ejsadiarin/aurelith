/**
 * Stand-in looks for the element rules (#77) until the real ones land (#78):
 * flat ground tiles per surface, a growing shell per reaction or clash, a clear
 * block around frozen targets. Plain on purpose, but everything the rules do
 * can be seen. Pooled; no GPU allocation after construction.
 */
import * as THREE from 'three';
import { ELEMENT_COLOR } from './table';
import type { SurfaceField } from './SurfaceField';
import { SURFACE } from './SurfaceField';
import type { ClashOutcome, CoverInfo, ElementId, ReactionId, SurfaceSampler, SurfaceView } from './surfaceView';

const REACTION_COLOR: Readonly<Record<ReactionId, number>> = {
  steam: 0xdfe8ea,
  freeze: 0xbdeeff,
  shatter: 0xeafaff,
  conduct: 0xffe24a,
  discharge: 0xffe24a,
  spread: 0xff8a2e,
  melt: 0x2f9fd8,
  disperse: 0x9fe3b4,
  smother: 0xb59a78,
  erase: 0x9a5bff,
  firestorm: 0xff8a2e,
  waterspout: 0x2f9fd8,
  shock: 0xffe24a,
  electrify: 0xffe24a,
  splinter: 0xdcebff,
  gather: 0x9fe3b4,
};

const BURSTS = 40;
const BLOCKS = 24;
const KIND = { burning: 0, wet: 1, ice: 2 } as const;

const TILE_VERTEX = /* glsl */ `
attribute vec4 aCell;    // x, z, kind (3 = steam), strength
attribute vec4 aHeight;  // ground at the four corners
varying vec2 vWorld;
varying float vKind;
varying float vAmount;
void main() {
  vec2 k = position.xz + 0.5;
  float h = mix(mix(aHeight.x, aHeight.y, k.x), mix(aHeight.z, aHeight.w, k.x), k.y);
  vec3 p = vec3(aCell.x + position.x, h + (aCell.z > 2.5 ? 1.1 : 0.05), aCell.y + position.z);
  vWorld = p.xz;
  vKind = aCell.z;
  vAmount = aCell.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const TILE_FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vWorld;
varying float vKind;
varying float vAmount;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float n = noise(vWorld * 1.7) * 0.6 + noise(vWorld * 4.1 + uTime * 0.3) * 0.4;
  vec3 c;
  float a;
  if (vKind < 0.5) {
    float hot = smoothstep(0.35, 0.8, n * vAmount * 1.3);
    c = mix(vec3(0.09, 0.05, 0.035), vec3(1.0, 0.42, 0.1), hot);
    a = 0.82 * smoothstep(0.1, 0.5, vAmount);
  } else if (vKind < 1.5) {
    c = mix(vec3(0.05, 0.12, 0.16), vec3(0.25, 0.5, 0.62), smoothstep(0.6, 0.9, n));
    a = 0.6 * vAmount;
  } else if (vKind < 2.5) {
    c = mix(vec3(0.55, 0.78, 0.88), vec3(0.93, 0.98, 1.0), n);
    a = 0.8 * vAmount;
  } else {
    c = vec3(0.86, 0.89, 0.9);
    a = 0.5 * vAmount * smoothstep(0.15, 0.7, n);
  }
  gl_FragColor = vec4(c, a);
}`;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _none = new THREE.Matrix4().makeScale(0, 0, 0);

export class DebugSurfaceView implements SurfaceView {
  readonly group = new THREE.Group();
  private readonly tiles: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly cell: THREE.InstancedBufferAttribute;
  private readonly heights: THREE.InstancedBufferAttribute;
  private readonly bursts: THREE.InstancedMesh;
  private readonly live: Array<{ x: number; y: number; z: number; r: number; t: number }> = [];
  private nextBurst = 0;
  private readonly blocks: THREE.InstancedMesh;
  private blockCount = 0;
  private stale = false;
  /** Everything the rules reported (harness). */
  readonly seen = { changed: 0, reactions: {} as Record<string, number>, clashes: {} as Record<string, number>, cover: {} as Record<string, number> };
  /** Settings → reduce flashing: shells stay dim. */
  calm = false;

  constructor(
    private readonly field: SurfaceField,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.group.name = 'element-stand-ins';
    const max = SURFACE.maxCells;
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.heights = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCell', this.cell);
    geometry.setAttribute('aHeight', this.heights);
    geometry.instanceCount = 0;
    this.tiles = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({ vertexShader: TILE_VERTEX, fragmentShader: TILE_FRAGMENT, uniforms: { uTime: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }),
    );
    this.tiles.frustumCulled = false;
    this.tiles.renderOrder = 3;
    this.bursts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.28, depthWrite: false }), BURSTS);
    this.bursts.frustumCulled = false;
    this.bursts.renderOrder = 6;
    for (let i = 0; i < BURSTS; i++) {
      this.live.push({ x: 0, y: 0, z: 0, r: 0, t: 1 });
      this.bursts.setMatrixAt(i, _none);
      this.bursts.setColorAt(i, _c.setHex(0xffffff));
    }
    this.bursts.count = 0;
    this.blocks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.62, 0.8, 1, 6, 1),
      new THREE.MeshStandardMaterial({ color: 0xbfe9f7, transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0, flatShading: true, depthWrite: false }),
      BLOCKS,
    );
    this.blocks.frustumCulled = false;
    this.blocks.renderOrder = 5;
    this.blocks.count = 0;
    this.group.add(this.tiles, this.bursts, this.blocks);
  }

  onChanged(_minX: number, _minZ: number, _maxX: number, _maxZ: number, _field: SurfaceSampler): void {
    this.seen.changed++;
    this.stale = true;
  }

  onReaction(kind: ReactionId, at: { x: number; y: number; z: number }, radius: number): void {
    this.seen.reactions[kind] = (this.seen.reactions[kind] ?? 0) + 1;
    this.burst(at.x, at.y, at.z, Math.min(5, radius), REACTION_COLOR[kind]);
  }

  onClash(kind: ClashOutcome, at: { x: number; y: number; z: number }, a: ElementId, b: ElementId | 'stone' | 'iceWall', power: number): void {
    this.seen.clashes[kind] = (this.seen.clashes[kind] ?? 0) + 1;
    this.burst(at.x, at.y, at.z, 0.35 + Math.min(2.4, power * 0.22), ELEMENT_COLOR[a]);
    if (b !== a) this.burst(at.x, at.y + 0.1, at.z, 0.25 + Math.min(1.8, power * 0.16), ELEMENT_COLOR[b === 'iceWall' ? 'frost' : b]);
  }

  onCover(event: 'raise' | 'hit' | 'break', _cover: CoverInfo): void {
    this.seen.cover[event] = (this.seen.cover[event] ?? 0) + 1;
  }

  private burst(x: number, y: number, z: number, r: number, color: number): void {
    const i = this.nextBurst;
    this.nextBurst = (i + 1) % BURSTS;
    const b = this.live[i];
    b.x = x;
    b.y = y;
    b.z = z;
    b.r = r;
    b.t = 0;
    this.bursts.setColorAt(i, _c.setHex(color));
    if (this.bursts.instanceColor) this.bursts.instanceColor.needsUpdate = true;
  }

  /** Off once a real view draws the surfaces. */
  showTiles(on: boolean): void {
    this.tiles.visible = on;
    this.stale = on;
  }

  beginFrozen(): void {
    this.blockCount = 0;
  }

  /** A frozen target's block of ice. */
  frozen(x: number, y: number, z: number, radius: number, height: number): void {
    if (this.blockCount >= BLOCKS) return;
    _m.compose(_p.set(x, y + height * 0.52, z), _q.identity(), _s.set(radius * 1.5, height * 1.08, radius * 1.5));
    this.blocks.setMatrixAt(this.blockCount++, _m);
  }

  endFrozen(): void {
    if (this.blockCount === 0 && this.blocks.count === 0) return;
    this.blocks.count = this.blockCount;
    this.blocks.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, elapsed: number): void {
    this.tiles.material.uniforms.uTime.value = elapsed;
    if (this.stale) this.rebuild();
    let any = false;
    for (let i = 0; i < BURSTS; i++) {
      const b = this.live[i];
      if (b.t >= 1) continue;
      any = true;
      b.t = Math.min(1, b.t + dt / 0.45);
      if (b.t >= 1) this.bursts.setMatrixAt(i, _none);
      else {
        // Out fast, then gone: a thinning shell read through its shrinking.
        const k = Math.sin(Math.min(1, b.t * 1.25) * Math.PI * 0.8);
        this.bursts.setMatrixAt(i, _m.compose(_p.set(b.x, b.y, b.z), _q.identity(), _s.setScalar(Math.max(0.01, b.r * k))));
      }
    }
    if (any) this.bursts.instanceMatrix.needsUpdate = true;
    this.bursts.count = any ? BURSTS : 0;
    (this.bursts.material as THREE.MeshBasicMaterial).opacity = this.calm ? 0.12 : 0.28;
  }

  private rebuild(): void {
    this.stale = false;
    let n = 0;
    const max = SURFACE.maxCells;
    const put = (x: number, z: number, kind: number, amount: number): void => {
      if (n >= max) return;
      this.cell.setXYZW(n, x, z, kind, amount);
      this.heights.setXYZW(n, this.heightAt(x - 0.5, z - 0.5), this.heightAt(x + 0.5, z - 0.5), this.heightAt(x - 0.5, z + 0.5), this.heightAt(x + 0.5, z + 0.5));
      n++;
    };
    this.field.forEachCell((x, z, kind, amount, steam) => {
      if (kind && kind !== 'steam' && amount > 0.02) put(x, z, KIND[kind], amount);
      if (steam > 0.02) put(x, z, 3, steam);
    });
    this.tiles.geometry.instanceCount = n;
    for (const attribute of [this.cell, this.heights]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * 4);
      attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.tiles.geometry.dispose();
    this.tiles.material.dispose();
    for (const mesh of [this.bursts, this.blocks]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}
