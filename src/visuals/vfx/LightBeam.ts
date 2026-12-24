import * as THREE from 'three';

/**
 * Zoltraak's beam, the tap's and the Grand Circle's alike: a solid tube of white light with a deep
 * blue skin, laid once along the shot's flight. It leaves the heart of the circle,
 * swells, pours, and closes to a thread. Two tubes over one set of rings, built
 * once; a cast only moves their vertices.
 */
const RINGS = 40;
const SIDES = 24;

const VERTEX = /* glsl */ `
attribute vec3 axis;   // the middle of the ring this vertex belongs to
attribute vec3 way;    // the way the beam runs there
attribute vec2 along;  // metres from the circle, share of the whole
uniform float uRadius;
uniform float uHead;
uniform float uOpen; // metres until it is full
varying vec3 vN; varying vec3 vV; varying vec2 vAlong; varying float vDown;
void main() {
  // As wide as the circle's heart where it leaves it, full a few metres on; rounded off where it has got to.
  float open = 0.26 + 0.74 * smoothstep(0.0, uOpen, along.x);
  open *= sqrt(clamp((uHead - along.x) / (uOpen * 0.55), 0.0, 1.0));
  vec3 p = axis + normal * uRadius * open;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelMatrix) * normal); // Seen square on, however far down its length one looks.
  vV = cameraPosition - w.xyz; vDown = smoothstep(0.93, 0.995, abs(dot(normalize(vV), way))); vV -= way * dot(vV, way); vAlong = along;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vAlong; varying float vDown;
uniform float uTime; uniform float uFade; uniform float uHalo;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  // Down its length there is no side to see: all of it shines.
  f = max(f, 0.52 * vDown);
  float a = atan(vN.y, vN.x) * 1.9;
  // Long streaks running down it.
  float run = noise(vec2(a * 3.0, vAlong.x * 0.22 - uTime * 9.0)) * 0.6 + noise(vec2(a * 7.0, vAlong.x * 0.6 - uTime * 16.0)) * 0.4;
  vec3 deep = vec3(0.07, 0.04, 0.95), blue = vec3(0.30, 0.28, 2.0);
  if (uHalo > 0.5) {
    float g = pow(f, 2.2) * (0.35 + 0.5 * run);
    gl_FragColor = vec4(mix(deep, blue, g) * g * uFade, g * 0.35 * uFade);
    return;
  }
  float body = smoothstep(0.0, 0.34, f - (run - 0.5) * 0.16);
  float core = smoothstep(0.34, 0.6, f + (run - 0.5) * 0.2);
  vec3 c = mix(mix(deep, blue, body), vec3(2.3, 2.35, 2.9), core);
  gl_FragColor = vec4(c * body * uFade, body * uFade);
}`;

const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class LightBeam {
  readonly root = new THREE.Group();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly tubes: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; size: number }[] = [];
  private t = 0;
  private seconds = 0;
  private radius = 1;
  private length = 1;
  private readonly from = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const n = RINGS * (SIDES + 1);
    for (const [name, size] of [['position', 3], ['normal', 3], ['axis', 3], ['way', 3], ['along', 2]] as const) this.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i + 1 < RINGS; i++)
      for (let k = 0; k < SIDES; k++) {
        const a = i * (SIDES + 1) + k;
        const b = a + SIDES + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    this.geometry.setIndex(index);
    this.root.name = 'grand-beam';
    this.root.visible = false;
    for (const halo of [1, 0]) {
      const material = new THREE.ShaderMaterial({
        uniforms: { uRadius: { value: 1 }, uHead: { value: 0 }, uOpen: { value: 1 }, uTime: { value: 0 }, uFade: { value: 1 }, uHalo: { value: halo } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = halo ? 25 : 26;
      this.tubes.push({ mesh, size: halo ? 2.1 : 1 });
      this.root.add(mesh);
    }
    scene.add(this.root);
  }

  get live(): boolean {
    return this.root.visible;
  }

  /** Pour it along `points` for `seconds`. */
  fire(points: readonly THREE.Vector3[], radius: number, seconds: number): void {
    if (points.length < 2) return;
    const g = this.geometry.attributes as Record<string, THREE.BufferAttribute>;
    let total = 0;
    for (let i = 1; i < points.length; i++) total += points[i].distanceTo(points[i - 1]);
    let seg = 1;
    let gone = 0;
    let len = points[1].distanceTo(points[0]);
    for (let i = 0; i < RINGS; i++) {
      // Closer rings where it opens.
      const d = total * (i / (RINGS - 1)) ** 1.6;
      while (seg < points.length - 1 && gone + len < d) {
        gone += len;
        seg++;
        len = points[seg].distanceTo(points[seg - 1]);
      }
      _p.lerpVectors(points[seg - 1], points[seg], Math.min(1, (d - gone) / (len || 1)));
      _t.subVectors(points[seg], points[seg - 1]).normalize();
      _u.crossVectors(_up, _t);
      if (_u.lengthSq() < 1e-4) _u.set(1, 0, 0);
      _u.normalize();
      _v.crossVectors(_t, _u);
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const at = i * (SIDES + 1) + k;
        const c = Math.cos(a);
        const s = Math.sin(a);
        g.normal.setXYZ(at, _u.x * c + _v.x * s, _u.y * c + _v.y * s, _u.z * c + _v.z * s);
        g.axis.setXYZ(at, _p.x, _p.y, _p.z);
        g.position.setXYZ(at, _p.x, _p.y, _p.z);
        g.way.setXYZ(at, _t.x, _t.y, _t.z);
        g.along.setXY(at, d, d / total);
      }
    }
    for (const name of ['position', 'normal', 'axis', 'way', 'along']) g[name].needsUpdate = true;
    this.from.copy(points[0]);
    this.dir.subVectors(points[1], points[0]).normalize();
    this.t = 0;
    this.seconds = seconds;
    this.radius = radius;
    this.length = total;
    this.root.visible = true;
    this.update(0, 0, this.from);
  }

  stop(): void {
    this.root.visible = false;
  }

  /** `eye`: the camera. From behind the circle the beam is on its far side: the circle is drawn over it. */
  update(dt: number, elapsed: number, eye: THREE.Vector3): void {
    if (!this.root.visible) return;
    this.t += dt;
    const left = this.seconds - this.t;
    if (left <= 0) return this.stop();
    // A tap is over before it can settle.
    const shut = Math.min(0.32, this.seconds * 0.45);
    // It bursts wide, settles, breathes, and closes to a thread.
    const swell = 1 + 0.45 * Math.exp(-this.t * 9) + 0.035 * Math.sin(elapsed * 47);
    const close = Math.min(1, left / shut);
    const behind = _p.subVectors(eye, this.from).dot(this.dir) <= 0;
    for (const { mesh, size } of this.tubes) {
      mesh.renderOrder = (behind ? 21 : 25) + (size > 1 ? 0 : 1);
      const u = mesh.material.uniforms;
      u.uRadius.value = this.radius * size * swell * close * close;
      u.uOpen.value = 1.2 + this.radius * 1.6;
      u.uHead.value = Math.min(1, this.t / 0.09) * (this.length + 3);
      u.uTime.value = elapsed;
      u.uFade.value = Math.min(1, close * 1.6);
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const { mesh } of this.tubes) mesh.material.dispose();
    this.root.removeFromParent();
  }
}
