import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { WeaponFamily } from '../game/builds';

/** The light each weapon carries: its glow, the ring at its foot, the motes round it. */
export const WEAPON_LIGHT: Readonly<Record<WeaponFamily, number>> = {
  katana: 0x5ff0c8,
  longsword: 0xffd777,
  twinblades: 0x9ff2d6,
  greataxe: 0xff7a35,
  spear: 0x62c8ff,
  staff: 0xffb84f,
  wand: 0xffa9cf,
  runehands: 0xc27bff,
  bow: 0xe9e2c8,
};
/** How each stands on the stage: its lean toward the eye. */
const LEAN: Partial<Record<WeaponFamily, number>> = { runehands: 0, wand: 0.4, twinblades: 0.42, bow: 0.22 };
const MOTES = 70;
/** Adds light and leaves the canvas as see-through as it was. */
const LIGHT_ONLY = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

/**
 * The weapon turning on its stage in the weapon choice (#152). Its own small
 * renderer, alive only while that screen is open. A model that is missing
 * leaves the stage empty and `onMissing` lets the page show the picture.
 */
export class WeaponStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  private readonly pivot = new THREE.Group();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly models = new Map<WeaponFamily, Promise<THREE.Object3D | null>>();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly key: THREE.DirectionalLight;
  private readonly glow: THREE.PointLight;
  private readonly tint = new THREE.Color(0xffffff);
  private readonly wanted = new THREE.Color(0xffffff);
  private readonly observer: ResizeObserver;
  /** Crystals that hover beside their weapon. */
  private readonly floats: THREE.Object3D[] = [];
  private shown: WeaponFamily | null = null;
  private raf = 0;
  private last = 0;
  /** Seconds since the weapon came in. */
  private age = 0;
  private spin = 0;
  private drag = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly base: string,
    private readonly onMissing: (missing: boolean) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 0.42;
    room.dispose();
    pmrem.dispose();
    this.camera.position.set(0, 0.15, 5.2);
    this.camera.lookAt(0, 0, 0);
    this.key = new THREE.DirectionalLight(0xfff0d2, 1.5);
    this.key.position.set(-2, 3, 3);
    const rim = new THREE.DirectionalLight(0xffffff, 1.7);
    rim.position.set(2.4, 1.2, -3);
    this.glow = new THREE.PointLight(0xffffff, 3.2, 6);
    this.glow.position.set(0, -0.9, 0.9);
    this.scene.add(this.key, rim, this.glow, this.pivot);

    const shared = { uTint: { value: this.tint }, uTime: { value: 0 } };
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.02, 1.25, 96, 1),
      new THREE.ShaderMaterial({
        uniforms: shared,
        transparent: true,
        depthWrite: false,
        ...LIGHT_ONLY,
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          uniform vec3 uTint; uniform float uTime; varying vec2 vP;
          float line(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
          void main() {
            float r = length(vP); float a = atan(vP.y, vP.x) / 6.2831853;
            float v = line(r, 1.18, 0.006) + 0.8 * line(r, 0.86, 0.005) + 0.6 * line(r, 0.52, 0.004);
            v += line(r, 1.1, 0.035) * step(0.72, fract((a + uTime * 0.012) * 90.0)) * 0.8;
            v += line(r, 0.86, 0.02) * step(0.5, fract((a - uTime * 0.03) * 3.0)) * 0.9;
            v += line(r, 0.62, 0.05) * step(0.86, fract((a - uTime * 0.02) * 36.0)) * 0.7;
            v += 0.30 * exp(-r * 3.2);
            gl_FragColor = vec4(uTint * v * smoothstep(1.25, 1.1, r), 1.0);
          }`,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = -1.12;
    const seeds = new Float32Array(MOTES * 3);
    for (let i = 0; i < MOTES; i++) seeds.set([(i * 0.618) % 1, (i * 0.377) % 1, (i * 0.751) % 1], i * 3);
    const dust = new THREE.BufferGeometry();
    dust.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.motes = new THREE.Points(
      dust,
      new THREE.ShaderMaterial({
        uniforms: shared,
        transparent: true,
        depthWrite: false,
        ...LIGHT_ONLY,
        vertexShader: `
          uniform float uTime; varying float vA;
          void main() {
            float t = fract(position.y + uTime * (0.03 + 0.05 * position.z));
            float a = position.x * 6.2831853 + uTime * 0.16; float r = 0.35 + 0.95 * position.z;
            vA = sin(t * 3.14159) * (0.5 + 0.5 * sin(uTime * 2.0 + position.x * 40.0));
            vec4 mv = modelViewMatrix * vec4(cos(a) * r, -1.15 + t * 2.5, sin(a) * r, 1.0);
            gl_Position = projectionMatrix * mv; gl_PointSize = (3.0 + 7.0 * position.z) * 5.0 / -mv.z;
          }`,
        fragmentShader: 'uniform vec3 uTint; varying float vA; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uTint * vA * smoothstep(0.5, 0.0, d), 1.0); }',
      }),
    );
    this.motes.frustumCulled = false;
    this.scene.add(this.ring, this.motes);
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    this.fit();
  }

  private readonly onDown = (event: PointerEvent): void => {
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly onMove = (event: PointerEvent): void => {
    if (event.buttons & 1) this.drag += event.movementX * 0.012;
  };

  private fit(): void {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = box.width / box.height;
    // Hold the same height of stage, and its width on a narrow page.
    this.camera.fov = this.camera.aspect < 0.95 ? 26 / Math.max(0.55, this.camera.aspect) : 26;
    this.camera.updateProjectionMatrix();
  }

  private load(family: WeaponFamily): Promise<THREE.Object3D | null> {
    let model = this.models.get(family);
    if (!model) {
      model = this.loader.loadAsync(`${this.base}assets/models/weapons/${family}.glb`).then(
        (gltf) => this.dress(gltf.scene, family),
        () => null,
      );
      this.models.set(family, model);
    }
    return model;
  }

  /** Materials for the stage, then the weapon centred and brought to one height. */
  private dress(source: THREE.Object3D, family: WeaponFamily): THREE.Object3D {
    const light = WEAPON_LIGHT[family];
    source.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        m.side = THREE.DoubleSide;
        const metal = m.name === 'steel' || m.name === 'gold' || m.name === 'dark';
        m.metalness = metal ? (m.name === 'dark' ? 0.55 : 0.88) : 0.05;
        m.roughness = m.name === 'steel' ? 0.2 : m.name === 'gold' ? 0.28 : m.name === 'dark' ? 0.42 : m.name === 'grip' ? 0.78 : 0.36;
        if (m.name === 'glow') {
          m.color.set(light);
          m.emissive.set(light);
          m.emissiveIntensity = 1.9;
        }
      }
    });
    const holder = new THREE.Group();
    if (family === 'twinblades') {
      // Two of them, crossed.
      for (const side of [-1, 1]) {
        const blade = side < 0 ? source : source.clone();
        blade.rotation.z = side * LEAN.twinblades!;
        blade.position.z = side * 0.05;
        holder.add(blade);
      }
    } else {
      // The gauntlet stands on its cuff, the back of the hand to the eye.
      if (family === 'runehands') source.rotation.set(0, Math.PI, Math.PI / 2);
      else source.rotation.z = -(LEAN[family] ?? 0.3);
      holder.add(source);
    }
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    const middle = box.getCenter(new THREE.Vector3());
    for (const child of holder.children) child.position.sub(middle);
    const scale = Math.min(2.1 / size.y, 1.9 / Math.max(size.x, size.z));
    holder.scale.setScalar(family === 'wand' || family === 'runehands' ? scale * 0.86 : scale);
    if (family === 'spear' || family === 'staff') {
      // Long ones stand planted in the ring, their heads near the eye.
      holder.scale.setScalar(scale * 1.55);
      holder.position.set(-0.24, 1.08 - 1.05 * 1.55, 0);
    }
    holder.traverse((child) => {
      if (child.name.endsWith('-float')) {
        child.userData.y = child.position.y;
        this.floats.push(child);
      }
    });
    return holder;
  }

  async show(family: WeaponFamily): Promise<void> {
    if (this.shown === family) return;
    this.shown = family;
    this.wanted.set(WEAPON_LIGHT[family]);
    const model = await this.load(family);
    if (this.shown !== family) return;
    this.pivot.clear();
    if (model) this.pivot.add(model);
    this.onMissing(!model);
    this.age = 0;
    this.spin = -0.9;
    this.drag = 0;
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      this.frame(Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
    };
    this.raf = requestAnimationFrame(loop);
  }

  private frame(dt: number): void {
    this.age += dt;
    const time = (this.ring.material.uniforms.uTime.value += dt);
    this.tint.lerp(this.wanted, 1 - Math.exp(-5 * dt));
    this.glow.color.copy(this.tint);
    // It comes in turning, then swings slowly before the eye, never edge-on for long.
    const land = 1 - Math.exp(-3.4 * this.age);
    this.spin = THREE.MathUtils.damp(this.spin, 0, 3.4, dt);
    this.pivot.rotation.y = Math.sin(time * 0.55) * 0.62 + this.spin * 3.2 + this.drag;
    this.pivot.position.y = 0.04 + Math.sin(time * 1.1) * 0.035 + (1 - land) * 0.35;
    this.pivot.scale.setScalar(0.72 + 0.28 * land);
    this.key.position.x = -2 + Math.sin(time * 0.7) * 1.6;
    for (const part of this.floats) part.position.y = part.userData.y + Math.sin(time * 1.7) * 0.012;
    this.renderer.render(this.scene, this.camera);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose(): void {
    this.stop();
    this.observer.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    for (const model of this.models.values()) {
      void model.then((root) =>
        root?.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          child.geometry.dispose();
          for (const m of Array.isArray(child.material) ? child.material : [child.material]) (m as THREE.Material).dispose();
        }),
      );
    }
    this.models.clear();
    for (const part of [this.ring, this.motes]) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.scene.environment?.dispose();
    this.renderer.dispose();
    // The browser keeps few contexts: give this one back now.
    this.renderer.forceContextLoss();
  }
}
