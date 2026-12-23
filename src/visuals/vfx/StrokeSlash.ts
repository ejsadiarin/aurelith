import * as THREE from 'three';

/**
 * The screen-drawn Cleave's slash (#55 follow-up): a white-hot blade line
 * with a golden glow laid exactly along the stroke the player drew. It sweeps
 * from the stroke's first point to its last, overshoots both ends, flares a
 * four-point star at the tip, holds, then thins and fades.
 *
 * The ribbon lies at one depth from the eye the stroke was drawn from, so
 * from there it covers the drawn line; it is a sheet in the world, so two
 * strokes cross as an X and the camera can move around it while it fades.
 * Drawn over the scene (no depth test), like the stroke itself.
 */

/** Ribbon points per slash (the stroke is resampled to this many). */
const POINTS = 96;
const POOL = 4;
/** Sweep, hold and total life (s). */
const SWEEP = 0.11;
const HOLD = 0.2;
const LIFE = 0.72;
/** Ribbon half-width per metre from the eye: ~1.5 % of the view height. */
const WIDTH_PER_METRE = 0.011;
/** The slash runs past both ends of the stroke by this share of its length. */
const OVERSHOOT = 0.12;

const RIBBON_VERTEX = /* glsl */ `
  attribute float aSide;
  attribute float aAlong;
  varying float vSide;
  varying float vAlong;
  void main() {
    vSide = aSide;
    vAlong = aAlong;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform float uAge;
  uniform vec3 uGlow;
  uniform vec3 uCore;
  varying float vSide;
  varying float vAlong;
  void main() {
    float sweep = clamp(uAge / ${SWEEP.toFixed(3)}, 0.0, 1.0);
    if (vAlong > sweep) discard;
    float decay = smoothstep(${HOLD.toFixed(3)}, ${LIFE.toFixed(3)}, uAge);
    // Sharp blade ends; the tail end burns out first as it fades.
    float taper = pow(max(0.0, sin(3.14159 * vAlong)), 0.45) * (1.0 - decay * (1.0 - vAlong) * 0.6);
    float thin = mix(1.0, 0.18, decay) * taper;
    float s = abs(vSide);
    float core = 1.0 - smoothstep(0.05 * thin, 0.16 * thin, s);
    float glow = exp(-s * s / max(0.0006, 0.09 * thin * thin)) * thin;
    // The leading edge burns brightest while it travels.
    float head = sweep < 1.0 ? exp(-pow((sweep - vAlong) * 18.0, 2.0)) : 0.0;
    vec3 colour = uGlow * glow * (1.7 + head * 2.4) + uCore * core * (2.6 + head * 3.0);
    float alpha = (1.0 - decay) * clamp(glow + core, 0.0, 1.0);
    gl_FragColor = vec4(colour * (1.0 - decay), alpha);
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform float uAge;
  uniform vec3 uGlow;
  varying vec2 vUv;
  void main() {
    float t = clamp((uAge - ${SWEEP.toFixed(3)}) / 0.32, 0.0, 1.0);
    if (uAge < ${SWEEP.toFixed(3)} * 0.85 || t >= 1.0) discard;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float burst = 1.0 - t;
    // A four-point lens star with a soft core and a thin diagonal pair.
    float cross = exp(-abs(p.x) * 30.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 30.0) * exp(-abs(p.x) * 2.2);
    vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.7071;
    float diag = (exp(-abs(q.x) * 40.0) * exp(-abs(q.y) * 5.0) + exp(-abs(q.y) * 40.0) * exp(-abs(q.x) * 5.0)) * 0.45;
    float core = exp(-r * r * 40.0);
    float v = (cross + diag) * burst + core * (0.6 + burst);
    gl_FragColor = vec4((uGlow * 1.4 + vec3(1.0) * core * 2.0) * v, v);
  }
`;

const STAR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

interface Slash {
  mesh: THREE.Mesh;
  star: THREE.Mesh;
  ribbon: THREE.ShaderMaterial;
  starMat: THREE.ShaderMaterial;
  age: number;
  live: boolean;
}

const _dir = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _side = new THREE.Vector3();
const _p = new THREE.Vector3();
const _pts: THREE.Vector3[] = Array.from({ length: POINTS }, () => new THREE.Vector3());

export class StrokeSlash {
  private readonly root = new THREE.Group();
  private readonly slashes: Slash[] = [];
  private readonly starGeo = new THREE.PlaneGeometry(1, 1);
  private next = 0;

  constructor(scene: THREE.Scene) {
    this.root.name = 'StrokeSlash';
    scene.add(this.root);
    for (let i = 0; i < POOL; i++) this.slashes.push(this.makeSlash());
  }

  private makeSlash(): Slash {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const side = new Float32Array(POINTS * 2);
    const along = new Float32Array(POINTS * 2);
    for (let i = 0; i < POINTS; i++) {
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      along[i * 2] = along[i * 2 + 1] = i / (POINTS - 1);
    }
    geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geometry.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setIndex(index);
    const common = {
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    };
    const ribbon = new THREE.ShaderMaterial({
      ...common,
      uniforms: {
        uAge: { value: 0 },
        uGlow: { value: new THREE.Color(0xffb54a) },
        uCore: { value: new THREE.Color(0xfff6e2) },
      },
      vertexShader: RIBBON_VERTEX,
      fragmentShader: RIBBON_FRAGMENT,
    });
    const mesh = new THREE.Mesh(geometry, ribbon);
    mesh.frustumCulled = false;
    mesh.renderOrder = 40;
    mesh.visible = false;
    const starMat = new THREE.ShaderMaterial({
      ...common,
      uniforms: { uAge: { value: 0 }, uGlow: { value: new THREE.Color(0xffc870) } },
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
    });
    const star = new THREE.Mesh(this.starGeo, starMat);
    star.frustumCulled = false;
    star.renderOrder = 41;
    star.visible = false;
    this.root.add(mesh, star);
    return { mesh, star, ribbon, starMat, age: 0, live: false };
  }

  /**
   * Lay a slash along `directions` (rays from `eye`, in stroke order) at
   * `depth` metres from the eye; `facing` is the camera's orientation then.
   */
  slash(eye: THREE.Vector3, directions: ReadonlyArray<THREE.Vector3>, depth: number, facing: THREE.Quaternion, glow?: THREE.ColorRepresentation): void {
    if (directions.length < 2) return;
    const slash = this.slashes[this.next];
    this.next = (this.next + 1) % POOL;
    // Resample the stroke evenly by angle, with the overshoot at both ends.
    const n = directions.length;
    const lengths = new Float32Array(n);
    for (let i = 1; i < n; i++) lengths[i] = lengths[i - 1] + directions[i].distanceTo(directions[i - 1]);
    const total = lengths[n - 1];
    if (!(total > 1e-5)) return;
    const extra = total * OVERSHOOT;
    let k = 1;
    for (let i = 0; i < POINTS; i++) {
      const at = -extra + ((total + extra * 2) * i) / (POINTS - 1);
      const out = _pts[i];
      if (at <= 0) {
        _tan.subVectors(directions[1], directions[0]).normalize();
        out.copy(directions[0]).addScaledVector(_tan, at);
      } else if (at >= total) {
        _tan.subVectors(directions[n - 1], directions[n - 2]).normalize();
        out.copy(directions[n - 1]).addScaledVector(_tan, at - total);
      } else {
        while (k < n - 1 && lengths[k] < at) k++;
        const span = lengths[k] - lengths[k - 1];
        const t = span > 1e-6 ? (at - lengths[k - 1]) / span : 0;
        out.lerpVectors(directions[k - 1], directions[k], t);
      }
      out.normalize().multiplyScalar(depth).add(eye);
    }
    const position = slash.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    for (let i = 0; i < POINTS; i++) {
      const p = _pts[i];
      _tan.subVectors(_pts[Math.min(POINTS - 1, i + 1)], _pts[Math.max(0, i - 1)]);
      _dir.subVectors(p, eye);
      const distance = _dir.length();
      _side.crossVectors(_dir, _tan).normalize().multiplyScalar(distance * WIDTH_PER_METRE * 4);
      _p.copy(p).sub(_side);
      array[i * 6] = _p.x;
      array[i * 6 + 1] = _p.y;
      array[i * 6 + 2] = _p.z;
      _p.copy(p).add(_side);
      array[i * 6 + 3] = _p.x;
      array[i * 6 + 4] = _p.y;
      array[i * 6 + 5] = _p.z;
    }
    position.needsUpdate = true;
    slash.mesh.geometry.computeBoundingSphere();
    // The star flares where the stroke ended (not at the overshoot).
    const tip = directions[n - 1];
    slash.star.position.copy(tip).normalize().multiplyScalar(depth).add(eye);
    slash.star.scale.setScalar(depth * WIDTH_PER_METRE * 34);
    slash.star.quaternion.copy(facing);
    if (glow !== undefined) {
      (slash.ribbon.uniforms.uGlow.value as THREE.Color).set(glow);
      (slash.starMat.uniforms.uGlow.value as THREE.Color).set(glow);
    }
    slash.age = 0;
    slash.live = true;
    slash.mesh.visible = true;
    slash.star.visible = true;
    slash.ribbon.uniforms.uAge.value = 0;
    slash.starMat.uniforms.uAge.value = 0;
  }

  update(dt: number): void {
    for (const slash of this.slashes) {
      if (!slash.live) continue;
      slash.age += dt;
      slash.ribbon.uniforms.uAge.value = slash.age;
      slash.starMat.uniforms.uAge.value = slash.age;
      if (slash.age >= LIFE) {
        slash.live = false;
        slash.mesh.visible = false;
        slash.star.visible = false;
      }
    }
  }

  /** How many slashes are showing (harness). */
  get active(): number {
    return this.slashes.reduce((count, slash) => count + (slash.live ? 1 : 0), 0);
  }

  dispose(): void {
    for (const slash of this.slashes) {
      slash.mesh.geometry.dispose();
      slash.ribbon.dispose();
      slash.starMat.dispose();
    }
    this.starGeo.dispose();
    this.root.removeFromParent();
  }
}
