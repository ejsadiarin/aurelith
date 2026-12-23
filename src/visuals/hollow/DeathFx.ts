/**
 * Hollow deaths (#14): rising ash and a soul mote.
 *
 * - Ash: one pooled `Points` cloud. Each death lifts a column of embers that
 *   cool to dark ash as they drift up.
 * - Soul mote: hovers above the body, then homes on the hero. On arrival it
 *   calls back, and the game grants its XP then (no instant XP pop).
 *   `flush()` lands every mote at once (reset, respawn, leaving the zone).
 */
import * as THREE from 'three';

const ASH = 384;
const MOTES = 32;

interface Mote<T> {
  mesh: THREE.Mesh;
  halo: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  payload: T | null;
}

const _to = new THREE.Vector3();
const _ember = new THREE.Color(0xffa45c);
const _void = new THREE.Color(0xb48cff);

export class DeathFx<T> {
  readonly group = new THREE.Group();
  private readonly ashGeo = new THREE.BufferGeometry();
  private readonly ashPos = new Float32Array(ASH * 3);
  private readonly ashCol = new Float32Array(ASH * 3);
  private readonly ashVel = new Float32Array(ASH * 3);
  private readonly ashAge = new Float32Array(ASH).fill(99);
  private readonly ashLife = new Float32Array(ASH);
  private readonly ashBase = new Float32Array(ASH * 3);
  private readonly ashMat: THREE.PointsMaterial;
  private readonly ash: THREE.Points;
  private nextAsh = 0;
  private readonly motes: Array<Mote<T>> = [];
  private readonly moteGeo = new THREE.IcosahedronGeometry(0.11, 1);
  private readonly haloGeo = new THREE.IcosahedronGeometry(0.26, 1);
  private readonly moteMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
  private readonly haloMat = new THREE.MeshBasicMaterial({ color: 0xffb46a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private activeAsh = 0;

  constructor(private readonly arrive: (payload: T) => void) {
    this.group.name = 'HollowDeathFx';
    this.ashGeo.setAttribute('position', new THREE.BufferAttribute(this.ashPos, 3));
    this.ashGeo.setAttribute('color', new THREE.BufferAttribute(this.ashCol, 3));
    this.ashMat = new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
    this.ash = new THREE.Points(this.ashGeo, this.ashMat);
    this.ash.frustumCulled = false;
    this.ash.visible = false;
    this.group.add(this.ash);
    for (let i = 0; i < MOTES; i++) {
      const mesh = new THREE.Mesh(this.moteGeo, this.moteMat);
      const halo = new THREE.Mesh(this.haloGeo, this.haloMat);
      mesh.add(halo);
      mesh.visible = false;
      this.group.add(mesh);
      this.motes.push({ mesh, halo, pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, payload: null });
    }
  }

  /** Ash rising from a body `height` tall at `at` (feet); `voidTint` for wisps and flyers. */
  ashBurst(at: THREE.Vector3, height: number, count = 26, voidTint = false): void {
    const color = voidTint ? _void : _ember;
    for (let n = 0; n < count; n++) {
      const i = this.nextAsh;
      this.nextAsh = (this.nextAsh + 1) % ASH;
      const r = Math.random() * 0.45;
      const a = Math.random() * Math.PI * 2;
      this.ashPos[i * 3] = at.x + Math.cos(a) * r;
      this.ashPos[i * 3 + 1] = at.y + Math.random() * height;
      this.ashPos[i * 3 + 2] = at.z + Math.sin(a) * r;
      this.ashVel[i * 3] = (Math.random() - 0.5) * 0.5;
      this.ashVel[i * 3 + 1] = 0.7 + Math.random() * 1.1;
      this.ashVel[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
      this.ashAge[i] = -Math.random() * 0.5;
      this.ashLife[i] = 1.2 + Math.random() * 1.1;
      this.ashBase[i * 3] = color.r;
      this.ashBase[i * 3 + 1] = color.g;
      this.ashBase[i * 3 + 2] = color.b;
      this.ashCol[i * 3] = 0;
      this.ashCol[i * 3 + 1] = 0;
      this.ashCol[i * 3 + 2] = 0;
    }
    this.ash.visible = true;
  }

  /** A soul mote rises from `at` and, after `delay` s, flies to the hero. */
  mote(at: THREE.Vector3, payload: T, delay = 0.45): void {
    let mote = this.motes.find((m) => !m.payload);
    if (!mote) {
      // Pool full: land the oldest now.
      mote = this.motes.reduce((a, b) => (a.age > b.age ? a : b));
      this.land(mote);
    }
    mote.payload = payload;
    mote.age = -delay;
    mote.pos.copy(at);
    mote.vel.set((Math.random() - 0.5) * 0.6, 1.4, (Math.random() - 0.5) * 0.6);
    mote.mesh.position.copy(at);
    mote.mesh.visible = true;
  }

  get pendingMotes(): number {
    let n = 0;
    for (const m of this.motes) if (m.payload) n++;
    return n;
  }

  get liveAsh(): number {
    return this.activeAsh;
  }

  private land(mote: Mote<T>): void {
    const payload = mote.payload;
    mote.payload = null;
    mote.mesh.visible = false;
    if (payload) this.arrive(payload);
  }

  /** Land every pending mote now (their XP is granted). */
  flush(): void {
    for (const m of this.motes) if (m.payload) this.land(m);
  }

  update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    if (this.ash.visible) {
      let live = 0;
      // Embers still to come count too: a burst with none due on its first frame is not over.
      let waiting = 0;
      for (let i = 0; i < ASH; i++) {
        const age = this.ashAge[i];
        if (age >= this.ashLife[i]) continue;
        this.ashAge[i] = age + dt;
        if (age + dt < 0) {
          waiting++;
          continue;
        }
        live++;
        this.ashPos[i * 3] += (this.ashVel[i * 3] + Math.sin(elapsed * 2 + i) * 0.3) * dt;
        this.ashPos[i * 3 + 1] += this.ashVel[i * 3 + 1] * dt;
        this.ashPos[i * 3 + 2] += this.ashVel[i * 3 + 2] * dt;
        // Hot ember → cooling ash → gone.
        const k = (age + dt) / this.ashLife[i];
        const heat = k < 0.15 ? k / 0.15 : Math.max(0, 1 - (k - 0.15) / 0.85);
        this.ashCol[i * 3] = this.ashBase[i * 3] * heat;
        this.ashCol[i * 3 + 1] = this.ashBase[i * 3 + 1] * heat * heat;
        this.ashCol[i * 3 + 2] = this.ashBase[i * 3 + 2] * heat * heat;
        if (age + dt >= this.ashLife[i]) {
          this.ashCol[i * 3] = 0;
          this.ashCol[i * 3 + 1] = 0;
          this.ashCol[i * 3 + 2] = 0;
        }
      }
      this.activeAsh = live;
      (this.ashGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.ashGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
      if (live + waiting === 0) this.ash.visible = false;
    }
    for (const m of this.motes) {
      if (!m.payload) continue;
      m.age += dt;
      const pulse = 1 + Math.sin(elapsed * 9 + m.pos.x) * 0.15;
      m.halo.scale.setScalar(pulse);
      if (m.age < 0) {
        // Rise and hover over the body.
        m.vel.multiplyScalar(Math.exp(-3 * dt));
        m.pos.addScaledVector(m.vel, dt);
      } else {
        // Home on the hero's chest, faster each moment.
        _to.set(hero.x, hero.y + 1.2, hero.z).sub(m.pos);
        const d = _to.length();
        if (d < 0.45 || m.age > 2.5) {
          this.land(m);
          continue;
        }
        const speed = 4 + m.age * 18;
        m.vel.lerp(_to.multiplyScalar(speed / d), 1 - Math.exp(-8 * dt));
        m.pos.addScaledVector(m.vel, dt);
      }
      m.mesh.position.copy(m.pos);
    }
  }

  dispose(): void {
    this.ashGeo.dispose();
    this.ashMat.dispose();
    this.moteGeo.dispose();
    this.haloGeo.dispose();
    this.moteMat.dispose();
    this.haloMat.dispose();
    this.group.removeFromParent();
  }
}
