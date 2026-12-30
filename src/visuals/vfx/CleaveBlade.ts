import * as THREE from 'three';

/**
 * #257: Cleave's blade in the world: a straight bright edge that is seen from
 * every side, and behind it a sheet of torn air in the plane of the cut. It
 * hangs as a line first (`trail` 0), then flies. One a hero; its two programs
 * are linked with the scene, not in the blow.
 */
export interface BladePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Tilt: positive when its right end, seen from behind, is up. */
  roll: number;
  half: number;
}

/** The ends lag behind the middle by this share of the half length. */
const BOW = 0.1;
const FADE = 0.22;

const EDGE_VERTEX = /* glsl */ `
  uniform float uHalf;
  uniform float uWidth;
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    vec3 axis = normalize(modelMatrix[0].xyz);
    vec3 ahead = normalize(modelMatrix[2].xyz);
    vec3 p = modelMatrix[3].xyz + axis * position.x * uHalf - ahead * position.x * position.x * uHalf * ${BOW.toFixed(3)};
    vec3 side = cross(axis, cameraPosition - p);
    p += normalize(side + vec3(1e-5)) * position.y * uWidth;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
const EDGE_FRAGMENT = /* glsl */ `
  uniform float uGrow;
  uniform float uAlpha;
  varying vec2 vAt;
  void main() {
    float u = abs(vAt.x);
    if (u > uGrow) discard;
    float taper = pow(max(0.0, 1.0 - u * u), 0.55);
    float s = abs(vAt.y) / max(0.02, taper);
    float core = 1.0 - smoothstep(0.12, 0.3, s);
    float rim = (1.0 - smoothstep(0.25, 1.0, s)) * 0.6;
    vec3 colour = mix(vec3(1.0, 0.72, 0.34), vec3(1.6, 1.55, 1.42), core);
    gl_FragColor = vec4(colour, clamp(core + rim, 0.0, 1.0) * uAlpha);
  }
`;

const SHEET_VERTEX = /* glsl */ `
  uniform float uHalf;
  uniform float uTrail;
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    vec3 p = vec3(position.x * uHalf, 0.0, -position.x * position.x * uHalf * ${BOW.toFixed(3)} - position.y * uTrail);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const SHEET_FRAGMENT = /* glsl */ `
  uniform float uHalf;
  uniform float uTime;
  uniform float uAlpha;
  varying vec2 vAt;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    float u = vAt.x;
    float taper = pow(max(0.0, 1.0 - u * u), 0.7);
    // Streaks along the flight, each of its own length: torn air, no even glow.
    float lane = (u * 0.5 + 0.5) * uHalf * 9.0;
    float i = floor(lane);
    float f = fract(lane);
    float a = mix(hash(i), hash(i + 1.0), smoothstep(0.0, 1.0, f));
    float reach = 0.35 + 0.65 * a;
    float tail = 1.0 - smoothstep(0.0, reach, vAt.y);
    float torn = 0.6 + 0.4 * sin(vAt.y * 14.0 - uTime * 60.0 + a * 40.0);
    float alpha = tail * tail * taper * mix(1.0, torn, vAt.y) * 0.62;
    vec3 colour = mix(vec3(1.0, 0.95, 0.84), vec3(0.86, 0.72, 0.5), vAt.y);
    gl_FragColor = vec4(colour, alpha * uAlpha);
  }
`;

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

export class CleaveBlade {
  private readonly root = new THREE.Group();
  private readonly edge: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private fading = -1;

  constructor(scene: THREE.Scene) {
    const common = { transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false } as const;
    this.edge = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2, 32, 1),
      new THREE.ShaderMaterial({ ...common, vertexShader: EDGE_VERTEX, fragmentShader: EDGE_FRAGMENT, uniforms: { uHalf: { value: 1 }, uWidth: { value: 0.3 }, uGrow: { value: 1 }, uAlpha: { value: 0 } } }),
    );
    const sheet = new THREE.PlaneGeometry(2, 1, 32, 6);
    sheet.translate(0, 0.5, 0);
    this.sheet = new THREE.Mesh(
      sheet,
      new THREE.ShaderMaterial({ ...common, vertexShader: SHEET_VERTEX, fragmentShader: SHEET_FRAGMENT, uniforms: { uHalf: { value: 1 }, uTrail: { value: 1 }, uTime: { value: 0 }, uAlpha: { value: 0 } } }),
    );
    this.root.name = 'CleaveBlade';
    for (const mesh of [this.edge, this.sheet]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.root.add(mesh);
    }
    this.edge.renderOrder = 31;
    this.sheet.renderOrder = 30;
    scene.add(this.root);
  }

  /** Put it there. `grow` 0–1: how much of the line stands yet; `trail`: metres of torn air behind it. */
  pose(at: BladePose, grow: number, trail: number, dt: number): void {
    const cos = Math.cos(at.roll);
    _x.set(-Math.cos(at.yaw) * cos, Math.sin(at.roll), Math.sin(at.yaw) * cos);
    _z.set(Math.sin(at.yaw), 0, Math.cos(at.yaw));
    _y.crossVectors(_z, _x);
    const flying = trail > 0;
    this.fading = -1;
    for (const mesh of [this.edge, this.sheet]) {
      mesh.matrix.makeBasis(_x, _y, _z).setPosition(at.x, at.y, at.z);
      mesh.matrixWorldNeedsUpdate = true;
      mesh.material.uniforms.uHalf.value = at.half;
      mesh.material.uniforms.uAlpha.value = 1;
    }
    this.edge.visible = true;
    this.edge.material.uniforms.uGrow.value = grow;
    this.edge.material.uniforms.uWidth.value = flying ? 0.3 + at.half * 0.045 : 0.16 + at.half * 0.02;
    this.sheet.visible = flying;
    this.sheet.material.uniforms.uTrail.value = trail;
    this.sheet.material.uniforms.uTime.value += dt;
  }

  /** It goes out where it is. */
  end(): void {
    if (this.edge.visible && this.fading < 0) this.fading = FADE;
  }

  update(dt: number): void {
    if (this.fading < 0) return;
    this.fading = Math.max(0, this.fading - dt);
    const alpha = this.fading / FADE;
    this.edge.material.uniforms.uAlpha.value = alpha;
    this.sheet.material.uniforms.uAlpha.value = alpha;
    if (this.fading > 0) return;
    this.fading = -1;
    this.edge.visible = this.sheet.visible = false;
  }

  dispose(): void {
    for (const mesh of [this.edge, this.sheet]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.root.removeFromParent();
  }
}
