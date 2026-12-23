import * as THREE from 'three';
import type { Matter } from '../matter/Matter';
import { sparks } from './bladeArts';

/**
 * The guard skills as matter (#97): steel sparks, dust and grit, and for Rune
 * Mirror a pane of carved stone plates whose grooves hold a little gold.
 */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const DUST = 0x9c8560;
const PALE_DUST = 0xad9a76;
const STONE = 0x9c8a70;

function puff(m: Matter, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, smoke = DUST, opacity = 0.42): void {
  m.volumes.spawn({ sheet: 'puff', x, y, z, vx, vy, vz, drag: 3.2, size, grow: size * rnd(2.2, 3), life: life * rnd(0.8, 1.2), snap: 1.4, from: 0.26, fadeOut: 0.75, opacity, smoke, heat: 0 });
}

function grit(m: Matter, x: number, y: number, z: number, n: number, yaw: number, spread: number, speed: number, size: number, color = STONE): void {
  for (let i = 0; i < n; i++) {
    const a = yaw + rnd(-spread, spread);
    const v = speed * rnd(0.35, 1);
    m.flakes.spawn({ kind: 'stone', x, y, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(1, 4.5), size: size * rnd(0.5, 1.5), life: rnd(0.8, 1.6), color });
  }
}

/** The blade snaps up: a short upright glint and the dust the back foot throws. */
export function parryRaise(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.edges.blade({ x: x + ux * 0.25, y: y + 1.25, z: z + uz * 0.25, yaw, roll: 1.25, size: 0.55, grow: 0.95, life: 0.18, sweep: 0.3, color: 0xe4eaf0, edge: 0.7 });
  for (let i = 0; i < 4; i++) puff(m, x - ux * 0.4, y + 0.12, z - uz * 0.4, -ux * rnd(1, 3) + rnd(-1.5, 1.5), 0.3, -uz * rnd(1, 3) + rnd(-1.5, 1.5), 0.3, 0.5, PALE_DUST);
}

/** Steel meets the blow: a hard spray of sparks and the ground jumping under the braced feet. */
export function parryStrike(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const px = x + Math.sin(yaw) * 0.8;
  const pz = z + Math.cos(yaw) * 0.8;
  sparks(m, px, y + 1.25, pz, 1.6);
  grit(m, px, y + 1.25, pz, 12, yaw, 1.5, 7, 0.06, 0xffd9a0);
  m.dustRing(x, y, z, 0.75, DUST, 9, 1);
}

/** Runes knocked into a shot or a blow: chips of carved stone and a breath of dust. */
export function mirrorStrike(m: Matter, x: number, y: number, z: number, yaw: number): void {
  grit(m, x, y, z, 14, yaw, 1.7, 5.5, 0.1);
  for (let i = 0; i < 5; i++) puff(m, x, y - 0.2, z, Math.sin(yaw) * rnd(0, 3) + rnd(-2, 2), rnd(0, 1), Math.cos(yaw) * rnd(0, 3) + rnd(-2, 2), 0.35, 0.6, PALE_DUST, 0.34);
  m.light(x, y, z, 0xffd58a, 3, 5, 0.22);
}

/** The pane comes up out of the ground's grit. */
export function mirrorRaise(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let i = 0; i < 6; i++) puff(m, x + ux * 0.9 + uz * rnd(-0.7, 0.7), y + 0.1, z + uz * 0.9 - ux * rnd(-0.7, 0.7), rnd(-0.5, 0.5), rnd(0.8, 1.8), rnd(-0.5, 0.5), 0.32, 0.55);
  grit(m, x + ux * 0.9, y + 0.1, z + uz * 0.9, 8, yaw, 2.6, 2.4, 0.06);
  m.light(x + ux, y + 1.2, z + uz, 0xffd58a, 1.6, 4, 0.5);
}

/** The returned stone's wake. */
export function mirrorWake(m: Matter, x: number, y: number, z: number): void {
  puff(m, x, y, z, rnd(-0.3, 0.3), rnd(-0.1, 0.4), rnd(-0.3, 0.3), 0.2, 0.4, PALE_DUST, 0.3);
}

/** Feet set and the shield planted forward: dust pressed out, grit along its foot. */
export function towerRaise(m: Matter, x: number, y: number, z: number, yaw: number): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  m.dustRing(x, y, z, 0.6, DUST, 8, 0.9);
  for (let i = -3; i <= 3; i++) {
    const a = yaw + i * 0.26;
    m.flakes.spawn({ kind: 'stone', x: x + Math.sin(a) * 0.95, y: y + 0.05, z: z + Math.cos(a) * 0.95, vx: ux * 0.6, vz: uz * 0.6, vy: rnd(1.2, 2.6), size: rnd(0.07, 0.13), life: rnd(0.7, 1.1), color: STONE });
  }
}

/** A blow on the shield: sparks at its face, dust driven out behind the heels. */
export function towerBlock(m: Matter, x: number, y: number, z: number, yaw: number, heavy: boolean, perfect: boolean): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  const px = x + ux * 0.75;
  const pz = z + uz * 0.75;
  sparks(m, px, y + 1.1, pz, perfect ? 1.7 : heavy ? 1.3 : 0.85);
  grit(m, px, y + 1.1, pz, perfect || heavy ? 11 : 6, yaw, 1.4, heavy ? 6.5 : 4.5, 0.06, 0xffd9a0);
  const n = heavy ? 9 : 4;
  for (let i = 0; i < n; i++) {
    const a = yaw + Math.PI + rnd(-0.8, 0.8);
    puff(m, x + Math.sin(a) * 0.35, y + 0.14, z + Math.cos(a) * 0.35, Math.sin(a) * rnd(2.5, 5.5), rnd(0.3, 1.2), Math.cos(a) * rnd(2.5, 5.5), heavy ? 0.55 : 0.35, 0.8);
  }
  if (perfect) m.dustRing(x, y, z, 0.9, PALE_DUST, 11, 1.1);
}

/** The guard gives way: the shield is knocked aside and chips fly. */
export function towerBreak(m: Matter, x: number, y: number, z: number, yaw: number): void {
  towerBlock(m, x, y, z, yaw, true, false);
  grit(m, x, y + 1.1, z, 10, yaw, 3.1, 5, 0.09);
}

/* ---- the plates ---------------------------------------------------------------- */

const PANE = 7;
const SHOTS = 6;
const CAPACITY = PANE + SHOTS;
const RADIUS = 0.27;
const RISE = 0.07;
const BREAK = 0.42;

/** Where each plate sits in the pane: one in the middle, six round it (x across, y up). */
const SEATS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i / 6) * Math.PI * 2) * 0.49, Math.sin((i / 6) * Math.PI * 2) * 0.49]),
];

function hexPlate(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * RADIUS;
    const y = Math.sin(a) * RADIUS;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  g.translate(0, 0, -0.025);
  return g;
}

/** Cut stone with carved runes: the colour map, and the grooves alone for what glows in them. */
function runeTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const size = 128;
  const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return [canvas, canvas.getContext('2d')!];
  };
  const [stoneCanvas, stone] = make();
  const [glowCanvas, glow] = make();
  stone.fillStyle = '#8f846f';
  stone.fillRect(0, 0, size, size);
  // Grain, from a fixed sequence: the same stone every boot.
  for (let i = 0; i < 900; i++) {
    const u = (i * 0.618034) % 1;
    const v = (i * 0.754877) % 1;
    const tone = 96 + Math.floor(((i * 0.569841) % 1) * 90);
    stone.fillStyle = `rgba(${tone},${tone - 10},${tone - 30},0.35)`;
    stone.fillRect(u * size, v * size, 2 + (i % 3), 2 + (i % 2));
  }
  glow.fillStyle = '#000';
  glow.fillRect(0, 0, size, size);
  const c = size / 2;
  const runes = (ctx: CanvasRenderingContext2D, style: string, width: number): void => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, 44, 0, Math.PI * 2);
    ctx.moveTo(c, 30);
    ctx.lineTo(c, 98);
    ctx.moveTo(c, 46);
    ctx.lineTo(c + 18, 32);
    ctx.moveTo(c, 66);
    ctx.lineTo(c - 22, 50);
    ctx.lineTo(c - 22, 76);
    ctx.moveTo(c, 82);
    ctx.lineTo(c + 22, 66);
    ctx.stroke();
  };
  runes(stone, '#3c342a', 9);
  runes(stone, '#f1d99a', 3);
  runes(glow, '#fff', 4);
  const map = new THREE.CanvasTexture(stoneCanvas);
  const emissive = new THREE.CanvasTexture(glowCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [map, emissive]) {
    // Extruded faces carry their own x/y as UVs.
    texture.repeat.setScalar(1 / (RADIUS * 2));
    texture.offset.setScalar(0.5);
  }
  return { map, glow: emissive };
}

interface Shard {
  live: boolean;
  t: number;
  pos: THREE.Vector3;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

/** The pane of Rune Mirror and the stones it sends back: one instanced draw of lit, carved plates. */
export class RunePlates {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly textures = runeTextures();
  private readonly shots: Shard[] = Array.from({ length: SHOTS }, () => ({ live: false, t: 0, pos: new THREE.Vector3() }));
  private t = -1;
  private hold = 0;
  private struckAt = -1;
  private warming = false;
  private readonly at = new THREE.Vector3();
  private yaw = 0;

  constructor() {
    this.material = new THREE.MeshStandardMaterial({ map: this.textures.map, emissiveMap: this.textures.glow, emissive: 0xffc870, emissiveIntensity: 0.6, roughness: 0.85, metalness: 0 });
    this.mesh = new THREE.InstancedMesh(hexPlate(), this.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'rune-mirror';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = CAPACITY;
    this.hideAll();
  }

  private hideAll(): void {
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < CAPACITY; i++) this.mesh.setMatrixAt(i, _m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Raise the pane before the hero's feet (`at`), facing `yaw`, for `hold` s. */
  raise(at: THREE.Vector3, yaw: number, hold: number): void {
    this.at.copy(at);
    this.yaw = yaw;
    this.t = 0;
    this.hold = hold;
    this.struckAt = -1;
    this.mesh.visible = true;
  }

  /** It meets something: the pane turns to it and rings. */
  strike(yaw: number): void {
    this.yaw = yaw;
    this.struckAt = this.t;
  }

  /** The pane keeps before the hero. */
  follow(at: THREE.Vector3): void {
    this.at.copy(at);
  }

  /** A stone sent back: take a slot (−1: none free), then place it every frame. */
  takeShot(): number {
    const i = this.shots.findIndex((s) => !s.live);
    if (i >= 0) {
      this.shots[i].live = true;
      this.shots[i].t = 0;
      this.mesh.visible = true;
    }
    return i;
  }

  placeShot(i: number, pos: THREE.Vector3): void {
    this.shots[i]?.pos.copy(pos);
  }

  endShot(i: number): void {
    if (this.shots[i]) this.shots[i].live = false;
  }

  private put(i: number, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, scale: number): void {
    _e.set(pitch, yaw, roll);
    this.mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.setScalar(scale)));
  }

  update(dt: number): void {
    if (!this.mesh.visible || this.warming) return;
    let shown = false;
    const ux = Math.sin(this.yaw);
    const uz = Math.cos(this.yaw);
    if (this.t >= 0) {
      this.t += dt;
      const over = this.t - this.hold;
      const ring = this.struckAt >= 0 ? Math.max(0, 1 - (this.t - this.struckAt) / 0.2) : 0;
      this.material.emissiveIntensity = 0.6 + ring * 1.4;
      if (over >= BREAK) this.t = -1;
      else shown = true;
      for (let i = 0; i < PANE; i++) {
        if (this.t < 0) {
          this.put(i, 0, 0, 0, 0, 0, 0, 0);
          continue;
        }
        const [sx, sy] = SEATS[i];
        const up = Math.min(1, Math.max(0, (this.t - i * 0.006) / RISE));
        const rise = 1 - (1 - up) * (1 - up);
        const fall = Math.max(0, over);
        // Out from the middle as it breaks, then down.
        const across = sx * (1 + fall * 2.2);
        const height = 1.15 + sy * (1 + fall * 1.2) - fall * fall * 5.5;
        const reach = 0.85 - Math.abs(sx) * 0.16 + ring * 0.1 - fall * (i % 2 ? 0.5 : -0.4);
        this.put(
          i,
          this.at.x + ux * reach + uz * across,
          this.at.y + height * (0.25 + 0.75 * rise),
          this.at.z + uz * reach - ux * across,
          this.yaw + (i ? sx * 0.35 : 0),
          fall * (i % 2 ? 5 : -4),
          (i % 3) * (Math.PI / 3) + fall * (sx >= 0 ? -4 : 4),
          rise * (1 - fall / BREAK) * (1 + ring * 0.08),
        );
      }
    }
    for (let s = 0; s < SHOTS; s++) {
      const shot = this.shots[s];
      if (!shot.live) {
        this.put(PANE + s, 0, 0, 0, 0, 0, 0, 0);
        continue;
      }
      shown = true;
      shot.t += dt;
      this.put(PANE + s, shot.pos.x, shot.pos.y, shot.pos.z, shot.t * 17, 0.5, shot.t * 23, 0.85);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = shown;
  }

  /** One plate, unseen, so the program links at boot. */
  warm(at: THREE.Vector3): void {
    this.warming = true;
    this.put(0, at.x, at.y, at.z, 0, 0, 0, 0.05);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = true;
  }

  clear(): void {
    this.warming = false;
    this.t = -1;
    for (const shot of this.shots) shot.live = false;
    this.hideAll();
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.textures.map.dispose();
    this.textures.glow.dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}
