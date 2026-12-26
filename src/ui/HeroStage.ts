import * as THREE from 'three';
import type { AssetLoader } from '../assets/AssetLoader';
import type { Look } from '../game/looks';
import { Mage, type MageMotion } from '../visuals/Mage';
import { MOOD, MoodState } from '../world/anime/moods';

/** Where the camera stands: how far, what height it looks at, and how much of the figure that shows. */
const VIEWS = {
  body: { far: 5.1, at: 0.98, near: 3.4 },
  face: { far: 1.62, at: 1.7, near: 1.15 },
} as const;
/** As strong as the game's own sun (World.ts). */
const SUN = 3;
export type StageView = keyof typeof VIEWS;

/**
 * The hero being made, turning under the mouse (#155). Its own small renderer, alive only while the creator is open. The game's own
 * `Mage` stands on it, so what is seen here is what walks into the world, always in the Training Grounds' clear daylight.
 */
export class HeroStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.05, 40);
  private readonly mage: Mage;
  private readonly ready: Promise<unknown>;
  private readonly observer: ResizeObserver;
  private readonly daylight = new Float32Array(MOOD.length);
  private readonly outside = new Float32Array(MOOD.length);
  private readonly motion: MageMotion = { speed: 0, casting: null, hurt: false };
  private view: StageView = 'body';
  /** 0 the whole figure … 1 the face, and the wheel's part in it. */
  private close = 0;
  private wheel = 0;
  private yaw = 0.32;
  private turning = 0.32;
  private raf = 0;
  private last = 0;
  private time = 0;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, assets: AssetLoader) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    // As the game's own picture is developed (PostFx).
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.outside.set(MOOD);
    const day = new MoodState();
    day.update(0, 0, 0, 0, 0, 'training', true);
    this.daylight.set(MOOD);
    MOOD.set(this.outside);
    // The lamps World.ts hangs for that mood.
    this.scene.add(new THREE.HemisphereLight(day.shade, day.shade.clone().multiplyScalar(0.55), 0.5));
    const sun = new THREE.DirectionalLight(day.sun, SUN);
    sun.position.set(-3.5, 6.5, 5.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 2, bottom: -1.6, near: 0.5, far: 14 });
    this.scene.add(sun);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.4, 48), new THREE.ShadowMaterial({ opacity: 0.28 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.mage = new Mage(this.scene);
    this.mage.root.visible = false;
    this.mage.emptyHands = true;
    this.mage.root.rotation.order = 'YXZ';
    this.mage.setGroundSampler(() => 0);
    this.ready = this.mage.attachAssets(assets, true, []).then(() => {
      this.mage.setWeapon('runehands');
      this.mage.setStance('rest', true);
    });
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.fit();
  }

  private readonly onDown = (event: PointerEvent): void => this.canvas.setPointerCapture(event.pointerId);
  private readonly onMove = (event: PointerEvent): void => {
    if (event.buttons & 1) this.yaw += event.movementX * 0.011;
  };
  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.wheel = THREE.MathUtils.clamp(this.wheel - Math.sign(event.deltaY) * 0.25, 0, 1);
  };

  private fit(): void {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width < 2 || box.height < 2) return;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = box.width / box.height;
    this.camera.updateProjectionMatrix();
  }

  /** False when its files can't be had, or another look was asked for meanwhile. */
  async show(look: Look): Promise<boolean> {
    await this.ready;
    if (this.disposed) return false;
    const done = await this.mage.setLook(look);
    if (this.disposed) return false;
    if (done) this.mage.root.visible = true;
    return done;
  }

  look(view: StageView): void {
    if (view === this.view) return;
    this.view = view;
    this.wheel = 0;
    // A face is chosen from the front.
    this.yaw = view === 'face' ? 0.28 : 0.32;
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      this.step(Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private step(dt: number): void {
    this.time += dt;
    this.close = THREE.MathUtils.damp(this.close, this.view === 'face' ? 1 : 0, 6, dt);
    this.turning = THREE.MathUtils.damp(this.turning, this.yaw, 12, dt);
    this.mage.setFacing(this.turning, true);
    this.mage.update(dt, this.time, this.motion);
    const [a, b] = [VIEWS.body, VIEWS.face];
    const mix = (x: number, y: number): number => x + (y - x) * this.close;
    const far = mix(a.far, b.far) + (mix(a.near, b.near) - mix(a.far, b.far)) * this.wheel;
    const at = mix(a.at, b.at) + (1 - this.close) * this.wheel * 0.34;
    this.place(far, at);
  }

  private place(far: number, at: number): void {
    this.camera.position.set(0, at + 0.06, far);
    this.camera.lookAt(0, at, 0);
  }

  private draw(): void {
    this.outside.set(MOOD);
    MOOD.set(this.daylight);
    this.renderer.render(this.scene, this.camera);
    MOOD.set(this.outside);
  }

  /** The two pictures the menus show: a face on a clear sky, and the figure without a ground. */
  pictures(): { bust: string; full: string } {
    const shot = (w: number, h: number, far: number, at: number, sky: boolean): string => {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w * 2, h * 2, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.place(far, at);
      this.draw();
      const page = document.createElement('canvas');
      page.width = w;
      page.height = h;
      const pen = page.getContext('2d') as CanvasRenderingContext2D;
      if (sky) {
        const air = pen.createLinearGradient(0, 0, 0, h);
        air.addColorStop(0, '#6fb4e8');
        air.addColorStop(1, '#d9eef2');
        pen.fillStyle = air;
        pen.fillRect(0, 0, w, h);
      }
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(this.canvas, 0, 0, w, h);
      return page.toDataURL('image/webp', 0.84);
    };
    this.mage.setFacing(0.35, true);
    this.mage.update(0, this.time, this.motion);
    const out = { bust: shot(256, 256, 1.42, 1.69, true), full: shot(360, 480, 4.9, 0.98, false) };
    this.fit();
    return out;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.observer.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('wheel', this.onWheel);
    // What is still on its way must have arrived before it is thrown out.
    void this.ready.catch(() => undefined).then(() => {
      this.mage.dispose();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    });
  }
}

/** The two pictures of a hero who changed clothes outside the creator, taken on a stage nobody sees. */
export async function picturesOf(look: Look, assets: AssetLoader): Promise<{ bust: string; full: string } | null> {
  const stage = new HeroStage(document.createElement('canvas'), assets);
  try {
    return (await stage.show(look)) ? stage.pictures() : null;
  } finally {
    stage.dispose();
  }
}
