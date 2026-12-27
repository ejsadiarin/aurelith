import * as THREE from 'three';
import type { BoltFlight } from '../Vfx';
import { BOW } from '../../combat/bow';
import type { Matter } from './matter/Matter';
import { arrowBroken, arrowHit, arrowWake, type ArrowGround } from './arts/arrowArts';

/**
 * The hero's arrows (#109): real ones. Loosed along a slightly bowed path that
 * takes exactly as long as the rules say, they stick in what they hit, quiver,
 * go with a body that walks off, drop when it falls or the wall behind them is
 * gone, and fade after a few seconds. One instanced draw, one pool.
 */
const POOL = 72;
/** Metres, point to nock. */
export const ARROW_LENGTH = 0.86;
/** Drawn a little over life size in flight, to be seen from the game's camera. */
const DRAWN = 1.35;
/** How deep the point goes in. */
const BITE = 0.2;
/** As long as they can be called home (#218). */
const STAND = BOW.stands;
const FADE = 0.45;
const GRAVITY = 22;

/** Whatever an arrow can stand in and be carried by. */
export interface ArrowBody {
  readonly alive: boolean;
  readonly model: { readonly root: THREE.Object3D };
}

type Phase = 'idle' | 'fly' | 'stuck' | 'fall' | 'lie';

interface Arrow {
  phase: Phase;
  id: number;
  t: number;
  seconds: number;
  arch: number;
  /** How plain its wake is: 1 for a shot, more for a skill. */
  wake: number;
  spin: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** The point, and the way it points (world). */
  p: THREE.Vector3;
  dir: THREE.Vector3;
  /** Where the nock was. */
  last: THREE.Vector3;
  velocity: THREE.Vector3;
  shot: BoltFlight | null;
  body: ArrowBody | null;
  /** Place and way in the body's own space. */
  inP: THREE.Vector3;
  inDir: THREE.Vector3;
  shake: number;
  axis: THREE.Vector3;
  check: number;
}

/** Point at the origin, nock at −Z: an ash shaft, a steel head, two grey vanes and one green. */
export function arrowGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const add = (g: THREE.BufferGeometry, hex: number): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    c.setHex(hex);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    if (flat !== g) flat.dispose();
    g.dispose();
  };
  const L = ARROW_LENGTH;
  add(new THREE.CylinderGeometry(0.0085, 0.0085, L - 0.07, 6).rotateX(Math.PI / 2).translate(0, 0, -0.07 - (L - 0.07) / 2), 0xc59a63);
  // The head: a flat four-sided leaf and its socket.
  add(new THREE.ConeGeometry(0.026, 0.1, 4).rotateY(Math.PI / 4).scale(1, 1, 0.45).rotateX(Math.PI / 2).translate(0, 0, -0.05), 0xb9c4cc);
  add(new THREE.CylinderGeometry(0.0115, 0.0115, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0, -0.12), 0x59636d);
  add(new THREE.CylinderGeometry(0.0115, 0.0115, 0.03, 6).rotateX(Math.PI / 2).translate(0, 0, -L + 0.015), 0x6b3a2a);
  add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.02, 6).rotateX(Math.PI / 2).translate(0, 0, -L + 0.27), 0x6b3a2a);
  for (let i = 0; i < 3; i++) {
    const vane = new THREE.BufferGeometry();
    const h = 0.05;
    // Swept back, cut square behind.
    vane.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.007, -L + 0.25, 0, h, -L + 0.12, 0, 0.007, -L + 0.045, 0, h, -L + 0.12, 0, h * 0.94, -L + 0.045, 0, 0.007, -L + 0.045], 3));
    vane.rotateZ((i / 3) * Math.PI * 2);
    add(vane, i ? 0xe8e2d2 : 0x3f8a72);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export const arrowMaterial = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ name: 'arrow', vertexColors: true, roughness: 0.72, metalness: 0.05, side: THREE.DoubleSide });

const AHEAD = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _spin = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _inv = new THREE.Matrix4();

export class Arrows {
  readonly mesh: THREE.InstancedMesh;
  /** Is there still something solid just past the point? The game answers with a ray. */
  stands: ((point: THREE.Vector3, dir: THREE.Vector3) => boolean) | null = null;
  groundAt: (x: number, z: number) => number = () => 0;
  /** Loosed and struck, ever (harness). */
  loosed = 0;
  struck = 0;
  private readonly pool: Arrow[] = [];
  private nextId = 1;

  constructor(private readonly matter: Matter) {
    this.mesh = new THREE.InstancedMesh(arrowGeometry(), arrowMaterial(), POOL);
    this.mesh.name = 'arrows';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.visible = false;
    const v = (): THREE.Vector3 => new THREE.Vector3();
    for (let i = 0; i < POOL; i++) {
      this.pool.push({ phase: 'idle', id: 0, t: 0, seconds: 1, arch: 0, wake: 1, spin: 0, from: v(), to: v(), p: v(), dir: v().set(0, 0, 1), last: v(), velocity: v(), shot: null, body: null, inP: v(), inDir: v(), shake: 0, axis: v(), check: 0 });
    }
  }

  /** The point leaves `from` and is at `to` after `seconds`. Returns its handle. */
  loose(from: THREE.Vector3, to: THREE.Vector3, seconds: number, shot: BoltFlight | null, wake = 1): number {
    let a = this.pool[0];
    for (const other of this.pool) {
      if (other.phase === 'idle') {
        a = other;
        break;
      }
      // Full: the one that has stood longest goes.
      if (other.phase !== 'fly' && (a.phase === 'fly' || other.t > a.t)) a = other;
    }
    a.phase = 'fly';
    a.id = this.nextId++;
    a.t = 0;
    a.seconds = Math.max(1e-3, seconds);
    a.from.copy(from);
    a.to.copy(to);
    a.arch = Math.min(0.42, from.distanceTo(to) * 0.021);
    a.wake = wake;
    a.spin = Math.random() * 6;
    a.shot = shot;
    a.body = null;
    a.shake = 0;
    a.p.copy(from);
    a.dir.subVectors(to, from).normalize();
    // The wake begins at the bow, not behind the archer's head.
    a.last.copy(from);
    this.loosed++;
    return a.id;
  }

  private find(id: number): Arrow | null {
    for (const a of this.pool) if (a.id === id && a.phase !== 'idle') return a;
    return null;
  }

  /** Hero time, before the blows of this frame land. */
  fly(dt: number): void {
    for (const a of this.pool) {
      if (a.phase !== 'fly') continue;
      a.t += dt;
      if (a.shot?.stopped) {
        // Met on the way: it stands in a wall, or is broken in the air.
        a.p.set(a.shot.x, a.shot.y, a.shot.z);
        if (a.shot.stopped === 'wall') this.strike(a, 'stone');
        else {
          arrowBroken(this.matter, a.p, a.dir);
          this.drop(a, 2.5);
        }
        continue;
      }
      const u = Math.min(1, a.t / a.seconds);
      a.p.lerpVectors(a.from, a.to, u);
      a.p.y += a.arch * 4 * u * (1 - u);
      a.dir.subVectors(a.to, a.from);
      a.dir.y += a.arch * 4 * (1 - 2 * u);
      a.dir.normalize();
      a.spin += dt * 26;
      // Not before the nock has left the string.
      if (a.p.distanceTo(a.from) > ARROW_LENGTH * DRAWN) arrowWake(this.matter, a.last, a.p, a.dir, ARROW_LENGTH * DRAWN, a.wake);
    }
  }

  /** The blow lands: in a body, in something that stands, or in nothing. */
  land(id: number, what: ArrowGround | 'air', body: ArrowBody | null = null): void {
    const a = this.find(id);
    if (!a || a.phase !== 'fly') return;
    a.p.copy(a.to);
    if (what === 'air') {
      a.phase = 'fall';
      a.t = 0;
      a.velocity.subVectors(a.to, a.from).divideScalar(a.seconds);
      if (a.velocity.length() > 46) a.velocity.setLength(46);
      a.velocity.y -= 2;
      return;
    }
    this.strike(a, what, body);
  }

  /** #218: a flying one goes into something before the end of its way. */
  stick(id: number, at: THREE.Vector3, what: ArrowGround, body: ArrowBody | null = null): void {
    const a = this.find(id);
    if (!a || a.phase !== 'fly') return;
    a.to.copy(at);
    this.land(id, what, body);
  }

  /** #218: does it stand (or lie) somewhere? `out` is where. */
  whereIs(id: number, out: THREE.Vector3): 'stands' | 'moves' | 'gone' {
    const a = this.find(id);
    if (!a) return 'gone';
    if (a.phase !== 'stuck' && a.phase !== 'lie') return 'moves';
    out.copy(a.p);
    return 'stands';
  }

  /** #218: out of whatever it stood in, and straight to `to`, point first. */
  recall(id: number, to: THREE.Vector3, seconds: number, shot: BoltFlight | null): boolean {
    const a = this.find(id);
    if (!a || (a.phase !== 'stuck' && a.phase !== 'lie')) return false;
    a.phase = 'fly';
    a.t = 0;
    a.seconds = Math.max(1e-3, seconds);
    a.from.copy(a.p);
    a.to.copy(to);
    a.arch = 0;
    a.wake = 2.2;
    a.shot = shot;
    a.body = null;
    a.shake = 0;
    a.dir.subVectors(to, a.p).normalize();
    a.last.copy(a.p);
    return true;
  }

  /** #218: in the hand again, or out of sight. */
  take(id: number): void {
    const a = this.find(id);
    if (!a) return;
    a.phase = 'idle';
    a.body = null;
    a.shot = null;
  }

  private strike(a: Arrow, what: ArrowGround, body: ArrowBody | null = null): void {
    this.struck++;
    arrowHit(this.matter, a.p, a.dir, what);
    a.p.addScaledVector(a.dir, BITE);
    a.phase = 'stuck';
    a.t = 0;
    a.shake = 1;
    a.axis.set(-a.dir.z, 0, a.dir.x);
    if (a.axis.lengthSq() < 1e-4) a.axis.set(1, 0, 0);
    a.axis.normalize();
    a.check = 0.2;
    a.body = body?.alive ? body : null;
    if (body && !body.alive) {
      this.drop(a, 1);
      return;
    }
    if (!a.body) return;
    const { root } = a.body.model;
    root.updateWorldMatrix(true, false);
    _inv.copy(root.matrixWorld).invert();
    a.inP.copy(a.p).applyMatrix4(_inv);
    a.inDir.copy(a.dir).transformDirection(_inv);
  }

  /** Nothing holds it any more. */
  private drop(a: Arrow, back: number): void {
    a.phase = 'fall';
    a.t = 0;
    a.body = null;
    a.velocity.copy(a.dir).multiplyScalar(-back);
    a.velocity.y = 1.4;
  }

  /** World time, after the bodies have moved. */
  update(dt: number): void {
    let n = 0;
    for (const a of this.pool) {
      if (a.phase === 'idle') continue;
      let left = 1;
      if (a.phase === 'stuck') {
        a.t += dt;
        if (a.body) {
          if (!a.body.alive) this.drop(a, 0.8);
          else {
            const { root } = a.body.model;
            root.updateWorldMatrix(true, false);
            a.p.copy(a.inP).applyMatrix4(root.matrixWorld);
            a.dir.copy(a.inDir).transformDirection(root.matrixWorld);
          }
        } else {
          a.check -= dt;
          if (a.check <= 0) {
            a.check = 0.25;
            if (this.stands && !this.stands(a.p, a.dir)) this.drop(a, 0.6);
          }
        }
        left = Math.min(1, (STAND - a.t) / FADE);
      } else if (a.phase === 'fall') this.fall(a, dt);
      else if (a.phase === 'lie') {
        a.t += dt;
        left = Math.min(1, (STAND - a.t) / FADE);
      }
      if (left <= 0) {
        a.phase = 'idle';
        a.body = null;
        continue;
      }
      _q.setFromUnitVectors(AHEAD, a.dir).multiply(_spin.setFromAxisAngle(AHEAD, a.spin));
      if (a.phase === 'stuck' && a.shake > 0.01) {
        // It rings in what it struck, about its own point.
        a.shake *= Math.exp(-7.5 * dt);
        _q.premultiply(_spin.setFromAxisAngle(a.axis, Math.sin(a.t * 95) * 0.17 * a.shake));
      }
      this.mesh.setMatrixAt(n++, _m.compose(a.p, _q, _s.set(DRAWN * left, DRAWN * left, DRAWN)));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private fall(a: Arrow, dt: number): void {
    a.t += dt;
    a.velocity.y -= GRAVITY * dt;
    a.p.addScaledVector(a.velocity, dt);
    const fast = a.velocity.length();
    if (fast > 12) {
      a.dir.copy(a.velocity).divideScalar(fast);
      arrowWake(this.matter, a.last, a.p, a.dir, ARROW_LENGTH * DRAWN, a.wake);
    } else {
      // Tumbling: the heavy head goes first.
      _d.copy(a.dir);
      _d.y -= 3.2 * dt;
      a.dir.copy(_d.normalize());
    }
    const floor = this.groundAt(a.p.x, a.p.z);
    if (a.p.y > floor && a.t < 3) return;
    a.p.y = Math.max(a.p.y, floor);
    if (fast > 12) this.strike(a, 'earth');
    else {
      a.phase = 'lie';
      a.t = 0;
      a.p.y = floor + 0.03;
      a.dir.y = 0;
      if (a.dir.lengthSq() < 1e-4) a.dir.set(1, 0, 0);
      a.dir.normalize();
      const x = a.p.x - a.dir.x * ARROW_LENGTH;
      const z = a.p.z - a.dir.z * ARROW_LENGTH;
      a.dir.y = (a.p.y - this.groundAt(x, z) - 0.05) / ARROW_LENGTH;
      a.dir.normalize();
    }
  }

  /** Harness: every arrow there is. */
  list(): Array<{ phase: string; x: number; y: number; z: number; onBody: boolean }> {
    return this.pool.filter((a) => a.phase !== 'idle').map((a) => ({ phase: a.phase, x: a.p.x, y: a.p.y, z: a.p.z, onBody: a.body !== null }));
  }

  /** One of them far away, so its program links at boot. */
  warm(at: THREE.Vector3): void {
    this.loose(at, _p.copy(at).setY(at.y + 1), 30, null);
    this.update(0);
  }

  clear(): void {
    for (const a of this.pool) {
      a.phase = 'idle';
      a.body = null;
      a.shot = null;
    }
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
