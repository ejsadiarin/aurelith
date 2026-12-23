/**
 * Hollow deaths (#14, #133): the body falls, chars and crumbles; a soul mote.
 *
 * - Ash: one pooled `Points` cloud of tumbling flakes, dark against the sky and
 *   lit at the edge where they tore off. `shed` lets them go from the body
 *   itself while it burns away; nothing bursts.
 * - Soul mote: hovers above the body, then homes on the hero. On arrival it
 *   calls back, and the game grants its XP then (no instant XP pop).
 *   `flush()` lands every mote at once (reset, respawn, leaving the zone).
 */
import * as THREE from 'three';

const ASH = 900;
const MOTES = 32;

/** Seconds a fallen body lies before it burns, and how long that takes. */
export const DEATH = { rest: 0.85, burn: 1.75, end: 2.75 } as const;

interface Mote<T> {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  payload: T | null;
}

const _to = new THREE.Vector3();
const _from = new THREE.Vector3();
const _size = new THREE.Vector2();
const EMBER = new THREE.Color(0xff7a2c).multiplyScalar(2.6);
const VOID = new THREE.Color(0x7fd8d0).multiplyScalar(1.8);

const ASH_VERTEX = /* glsl */ `
attribute vec4 aLook; // seed, age 0..1 (< 0: not yet), size (m), glow
uniform float uHeight;
varying vec4 vLook;
void main() {
  vLook = aLook;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float grown = smoothstep(0.0, 0.08, aLook.y) * (1.0 - 0.55 * aLook.y);
  gl_PointSize = aLook.y < 0.0 || aLook.y >= 1.0 ? 0.0 : max(1.5, aLook.z * grown * uHeight * projectionMatrix[1][1] / max(0.1, -mv.z));
}`;

const ASH_FRAGMENT = /* glsl */ `
uniform vec3 uEmber;
uniform vec3 uVoid;
varying vec4 vLook;
void main() {
  if (vLook.w > 5.0) {
    // A soul: a soft light with no edge.
    float d = dot(gl_PointCoord * 2.0 - 1.0, gl_PointCoord * 2.0 - 1.0);
    float g = (exp(-d * 26.0) * 2.4 + exp(-d * 5.0) * 0.42) * (1.0 - smoothstep(0.55, 1.0, d));
    gl_FragColor = vec4(mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.88, 0.66), exp(-d * 14.0)) * g, 0.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  float seed = vLook.x;
  float age = vLook.y;
  // A flake turning over as it drifts: a torn, thin shape, now broad, now edge on.
  float a = seed * 6.283 + age * (4.0 + 7.0 * fract(seed * 7.3)) * (fract(seed * 3.1) > 0.5 ? 1.0 : -1.0);
  vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * (gl_PointCoord * 2.0 - 1.0);
  p.y /= 0.22 + 0.6 * abs(sin(seed * 40.0 + age * 9.0));
  float t = atan(p.y, p.x);
  float r = length(p) + 0.16 * sin(t * 3.0 + seed * 50.0) + 0.1 * sin(t * 7.0 + seed * 90.0);
  float shape = 1.0 - smoothstep(0.62, 0.86, r);
  if (shape < 0.02) discard;
  float heat = abs(vLook.w) * (1.0 - smoothstep(0.05, 0.6, age));
  float rim = mix(1.0, smoothstep(0.1, 0.7, r), 0.6);
  float fade = shape * (1.0 - smoothstep(0.6, 1.0, age));
  vec3 ash = mix(vec3(0.035, 0.03, 0.03), vec3(0.16, 0.145, 0.135), fract(seed * 11.7));
  // Premultiplied: ash covers what is behind it, embers add to it.
  gl_FragColor = vec4((ash + (vLook.w < 0.0 ? uVoid : uEmber) * heat * rim) * fade, fade * 0.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class DeathFx<T> {
  readonly group = new THREE.Group();
  private readonly ashGeo = new THREE.BufferGeometry();
  private readonly ashPos = new Float32Array((ASH + MOTES) * 3);
  private readonly ashLook = new Float32Array((ASH + MOTES) * 4).fill(-1);
  private readonly ashVel = new Float32Array(ASH * 3);
  private readonly ashAge = new Float32Array(ASH).fill(99);
  private readonly ashLife = new Float32Array(ASH).fill(1);
  private readonly ashMat: THREE.ShaderMaterial;
  private readonly ash: THREE.Points;
  private nextAsh = 0;
  private readonly motes: Array<Mote<T>> = [];
  private activeAsh = 0;

  constructor(private readonly arrive: (payload: T) => void) {
    this.group.name = 'HollowDeathFx';
    this.ashGeo.setAttribute('position', new THREE.BufferAttribute(this.ashPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.ashGeo.setAttribute('aLook', new THREE.BufferAttribute(this.ashLook, 4).setUsage(THREE.DynamicDrawUsage));
    this.ashMat = new THREE.ShaderMaterial({
      name: 'hollow-ash',
      vertexShader: ASH_VERTEX,
      fragmentShader: ASH_FRAGMENT,
      uniforms: { uHeight: { value: 450 }, uEmber: { value: EMBER }, uVoid: { value: VOID } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.ash = new THREE.Points(this.ashGeo, this.ashMat);
    this.ash.onBeforeRender = (renderer): void => {
      this.ashMat.uniforms.uHeight.value = renderer.getDrawingBufferSize(_size).y / 2;
    };
    this.ash.frustumCulled = false;
    this.ash.visible = false;
    this.group.add(this.ash);
    for (let i = 0; i < MOTES; i++) this.motes.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, payload: null });
  }

  /** One flake torn off at (x, y, z). `height` of the body sets its size. */
  private flake(x: number, y: number, z: number, height: number, tint: boolean, hot: boolean): void {
    const i = this.nextAsh;
    this.nextAsh = (this.nextAsh + 1) % ASH;
    const big = Math.min(1.9, Math.max(0.8, height / 1.8));
    this.ashPos[i * 3] = x;
    this.ashPos[i * 3 + 1] = y;
    this.ashPos[i * 3 + 2] = z;
    this.ashVel[i * 3] = (Math.random() - 0.5) * 0.4;
    this.ashVel[i * 3 + 1] = (hot ? 0.75 : 0.35) + Math.random() * 0.65;
    this.ashVel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    this.ashAge[i] = -Math.random() * 0.06;
    this.ashLife[i] = (hot ? 1.0 : 1.7) + Math.random() * 1.5;
    this.ashLook[i * 4] = Math.random();
    this.ashLook[i * 4 + 1] = -1;
    this.ashLook[i * 4 + 2] = (hot ? 0.018 + Math.random() * 0.018 : 0.03 + Math.random() ** 2 * 0.075) * big;
    const glow = hot ? 1 : Math.random() < 0.45 ? 0.3 + Math.random() * 0.4 : 0.02;
    this.ashLook[i * 4 + 3] = tint ? -glow : glow;
    this.ash.visible = true;
  }

  /** The blow that kills knocks a little ash loose. */
  struck(at: THREE.Vector3, height: number, voidTint = false): void {
    const n = Math.round(5 + height * 3);
    for (let k = 0; k < n; k++) {
      const r = 0.1 + Math.random() * 0.22 * (height / 1.8);
      const a = Math.random() * Math.PI * 2;
      this.flake(at.x + Math.cos(a) * r, at.y + height * (0.35 + Math.random() * 0.4), at.z + Math.sin(a) * r, height, voidTint, k % 3 === 0);
    }
  }

  /**
   * A burning body lets its ash go, `time` s after death; `point` picks a place
   * on it. True on the frames where a wisp of smoke may rise from `out`.
   */
  shed(dt: number, time: number, height: number, voidTint: boolean, point: (out: THREE.Vector3) => void, out: THREE.Vector3): boolean {
    const k = (time - DEATH.rest) / DEATH.burn;
    if (k <= -0.05 || k >= 1) return false;
    // Most of it in the middle of the burn.
    const rate = 170 * Math.min(2.6, height / 1.8) * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, Math.max(0, k))));
    let n = rate * dt;
    n = Math.floor(n) + (Math.random() < n - Math.floor(n) ? 1 : 0);
    const spread = 0.07 * (height / 1.8);
    for (let j = 0; j < n; j++) {
      point(_from);
      this.flake(_from.x + (Math.random() - 0.5) * 2 * spread, _from.y + (Math.random() - 0.3) * spread, _from.z + (Math.random() - 0.5) * 2 * spread, height, voidTint, Math.random() < 0.28);
    }
    if (Math.random() > dt * 6) return false;
    point(out);
    return true;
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
    this.ash.visible = true;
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
    this.ashLook[(ASH + this.motes.indexOf(mote)) * 4 + 1] = -1;
    if (payload) this.arrive(payload);
  }

  /** Land every pending mote now (their XP is granted). */
  flush(): void {
    for (const m of this.motes) if (m.payload) this.land(m);
  }

  update(dt: number, elapsed: number, hero: THREE.Vector3): void {
    for (const m of this.motes) {
      if (!m.payload) continue;
      m.age += dt;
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
      const i = ASH + this.motes.indexOf(m);
      m.pos.toArray(this.ashPos, i * 3);
      this.ashLook[i * 4] = 0;
      this.ashLook[i * 4 + 1] = 0.1;
      this.ashLook[i * 4 + 2] = 0.62 + 0.06 * Math.sin(elapsed * 7 + i);
      this.ashLook[i * 4 + 3] = 9;
    }
    if (this.ash.visible) {
      let live = 0;
      let waiting = 0;
      const slow = Math.exp(-0.7 * dt);
      for (let i = 0; i < ASH; i++) {
        const life = this.ashLife[i];
        if (this.ashAge[i] >= life) continue;
        const age = (this.ashAge[i] += dt);
        if (age < 0) {
          waiting++;
          continue;
        }
        live++;
        // Carried by one slow, uneven wind.
        const x = this.ashPos[i * 3];
        const y = this.ashPos[i * 3 + 1];
        const z = this.ashPos[i * 3 + 2];
        const pull = Math.min(1, age * 0.9);
        this.ashVel[i * 3] *= slow;
        this.ashVel[i * 3 + 1] *= slow;
        this.ashVel[i * 3 + 2] *= slow;
        this.ashPos[i * 3] = x + (this.ashVel[i * 3] + pull * (0.42 + 0.4 * Math.sin(y * 2.3 + elapsed * 1.3 + z))) * dt;
        this.ashPos[i * 3 + 1] = y + (this.ashVel[i * 3 + 1] + 0.16 + 0.22 * Math.sin(x * 2.1 + elapsed * 1.7)) * dt;
        this.ashPos[i * 3 + 2] = z + (this.ashVel[i * 3 + 2] + pull * (0.14 + 0.4 * Math.sin(y * 1.9 - elapsed * 1.1 + x))) * dt;
        this.ashLook[i * 4 + 1] = Math.min(1, age / life);
      }
      this.activeAsh = live;
      (this.ashGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.ashGeo.getAttribute('aLook') as THREE.BufferAttribute).needsUpdate = true;
      if (live + waiting + this.pendingMotes === 0) this.ash.visible = false;
    }
  }

  dispose(): void {
    this.ashGeo.dispose();
    this.ashMat.dispose();
    this.group.removeFromParent();
  }
}
