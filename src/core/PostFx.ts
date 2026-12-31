/**
 * Post-processing stack (#3, rebuilt on pmndrs `postprocessing` in #19).
 *
 *   RenderPass (HalfFloat, MSAA ×4 when chosen)
 *   → N8AO (soft, warm screen-space AO; Settings → Ambient occlusion)
 *   → water (#128): clear surfaces that bend, tint and mirror the frame, only while in view
 *   → matter (#78): lit volumes, ice and water over the frame, only while some is alive
 *   → one merged EffectPass: mipmap bloom · god rays · tone mapping (neutral)
 *     · anime LUT grade · grey-blue night (`NightGrade`) · vignette · dither
 *   → shock-wave distortion (#16), enabled only while a ripple plays
 *   → SMAA (Settings → Anti-aliasing; off with MSAA, never both)
 *   → impact frames (#6), enabled only while one is playing
 *
 * The last enabled pass renders to the screen and encodes sRGB.
 */
import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  KernelSize,
  LookupTexture,
  LUT3DEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ShockWaveEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  type Pass,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { ImpactEffect, type ImpactMode, type ImpactOptions } from './ImpactEffect';
import { NightGrade } from './NightGrade';
import { PAL } from '../world/palette';
import { mood } from '../world/anime/moods';
import { MatterPass } from '../visuals/vfx/matter/MatterPass';
import { AirPass } from '../world/anime/AirPass';
import { WaterPass } from '../world/anime/WaterPass';

export type AntiAliasMode = 'off' | 'smaa' | 'msaa';
export type ToneMapping = 'agx' | 'aces' | 'neutral';

/** How far out the god-ray sun source sits (inside the 900 m far plane). */
const SUN_DISTANCE = 620;

/**
 * #232: greens as painters mix them. Leaves and grass lit by a blue sky never lose their blue: pure green reads as
 * plastic, and in the shade as black. Only what is plainly green changes; skin, gold, water and spells keep theirs.
 */
export function softGreens(c: number[]): void {
  const [r, g, b] = c;
  const t = Math.min(1, Math.max(0, (Math.min(g - b, (g - r) * 4 + 0.12) - 0.02) / 0.2));
  // Not the glowing greens of magic: those are green at full strength.
  const w = t * t * (3 - 2 * t) * (1 - Math.min(1, Math.max(0, (g - r - 0.42) / 0.25)));
  if (w <= 0) return;
  c[2] = b + Math.max(0, 0.46 * g - b) * w * 0.85;
  // Deep shade is a cool dark green, not a hole; what is darker still is the night, and stays.
  const deep = Math.max(0, 1 - g / 0.45) * Math.min(1, Math.max(0, (g - 0.08) / 0.12));
  // … and the sun on it is yellow.
  const lit = Math.min(1, Math.max(0, (g - 0.5) / 0.28));
  c[0] = r + (0.62 * g - r) * w * Math.min(1, deep) + Math.max(0, 0.95 * g - r) * w * lit * 0.62;
  c[1] = g + (0.12 * deep + 0.03 * lit) * w;
  c[2] += 0.06 * deep * w;
  c[0] += 0.05 * deep * w;
}

/**
 * The anime grade (assets-src/blender/world/post.py): a gentle S-curve and a
 * little more colour. The moods bring the warmth and the cold themselves.
 * Applied in sRGB after tone mapping.
 */
export function animeLut(size = 32): LookupTexture {
  const lut = LookupTexture.createNeutral(size);
  const data = lut.image.data as unknown as ArrayLike<number> & { [i: number]: number };
  const scale = data instanceof Uint8Array ? 255 : 1;
  for (let i = 0; i < size * size * size; i++) {
    const o = i * 4;
    const c = [0, 1, 2].map((k) => {
      const v = data[o + k] / scale;
      return v + (v * v * (3 - 2 * v) - v) * 0.22;
    });
    const g = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
    for (let k = 0; k < 3; k++) c[k] = Math.min(1, Math.max(0, g + (c[k] - g) * 1.09));
    softGreens(c);
    for (let k = 0; k < 3; k++) data[o + k] = c[k] * scale;
  }
  lut.needsUpdate = true;
  return lut;
}

/**
 * #26: the Sanctum's gold-and-ink grade. Hard contrast, colour drained to
 * near-monochrome ink, with highlights pushed to gold.
 */
export function inkLut(size = 32): LookupTexture {
  const lut = LookupTexture.createNeutral(size);
  const data = lut.image.data as unknown as ArrayLike<number> & { [i: number]: number };
  const scale = data instanceof Uint8Array ? 255 : 1;
  for (let i = 0; i < size * size * size; i++) {
    const o = i * 4;
    const r = data[o] / scale;
    const g = data[o + 1] / scale;
    const b = data[o + 2] / scale;
    const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
    const c = Math.min(1, Math.max(0, (lum - 0.42) * 2.3 + 0.5));
    const k = c * c * (3 - 2 * c);
    const gold = Math.max(0, (k - 0.55) / 0.45);
    // Ink (deep violet-black) → parchment → gold.
    const ink = [0.05, 0.035, 0.06];
    const paper = [0.8, 0.68, 0.46];
    const sun = [1.0, 0.8, 0.32];
    for (let ch = 0; ch < 3; ch++) {
      const base = ink[ch] + (paper[ch] - ink[ch]) * k;
      const mixed = base + (sun[ch] - base) * gold * 0.7;
      // Keep 25 % of the original hue so blood and fire still read.
      const orig = [r, g, b][ch];
      data[o + ch] = Math.min(1, mixed * 0.75 + orig * 0.25) * scale;
    }
  }
  lut.needsUpdate = true;
  return lut;
}

export class PostFx {
  readonly composer: EffectComposer;
  readonly bloom: BloomEffect;
  readonly toneMapping: ToneMappingEffect;
  readonly lut: LUT3DEffect;
  readonly vignette: VignetteEffect;
  readonly godRays: GodRaysEffect;
  readonly impact: ImpactEffect;
  readonly ao: N8AOPostPass;
  /** #78: skills made of matter; reads the frame's colour and depth. */
  readonly matter: MatterPass;
  /** #128: clear water over the finished world, only while some is in view. */
  readonly water: WaterPass;
  /** #135: glow, lit mist, beams, cloud shadows. */
  readonly air: AirPass;
  /** How much matter is alive (0 skips the pass). */
  matterLoad: () => number = () => 0;
  private readonly renderPass: RenderPass;
  private readonly mainPass: EffectPass;
  private readonly smaaPass: EffectPass;
  private readonly smaa: SMAAEffect;
  private readonly impactPass: EffectPass;
  /** #16: screen-space heat/shock ripple for big impacts. */
  private readonly shock: ShockWaveEffect;
  private readonly shockPass: EffectPass;
  private readonly shockAt = new THREE.Vector3();
  private shockLast = 0;
  private readonly sun: THREE.Mesh;
  private readonly sunDir = mood.sunDir;
  private aaMode: AntiAliasMode = 'smaa';
  private bloomOn = true;
  private raysOn = true;
  private lastScreenPass: Pass | null = null;
  private warming = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    // Tone mapping is an effect now; the renderer writes linear HDR.
    renderer.toneMapping = THREE.NoToneMapping;
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0, stencilBuffer: false });
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.ao = new N8AOPostPass(scene, camera, width, height);
    // N8AO would draw the whole scene twice more each frame to keep occlusion off transparent things
    // (4–5 ms of CPU in Emberwick). Skills are drawn after it (MatterPass), so nothing needs that.
    (this.ao as unknown as { autoDetectTransparency: boolean }).autoDetectTransparency = false;
    this.ao.configuration.transparencyAware = false;
    this.ao.configuration.aoRadius = 2.2;
    this.ao.configuration.distanceFalloff = 1.0;
    this.ao.configuration.intensity = 1.5;
    // Occlusion is a colour too: blue-violet, never black.
    this.ao.configuration.color = new THREE.Color(0x4a4a86);
    this.ao.configuration.halfRes = true;
    this.ao.configuration.gammaCorrection = false;
    this.ao.setQualityMode('Low');
    this.composer.addPass(this.ao);

    this.water = new WaterPass(camera);
    this.composer.addPass(this.water);

    this.air = new AirPass(camera);
    this.composer.addPass(this.air);

    this.matter = new MatterPass(scene, camera);
    this.composer.addPass(this.matter);

    // The god-ray source: a small sun disc far out along the sun direction,
    // over the sky dome's painted sun.
    this.sun = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.sunCream), fog: false, toneMapped: false, transparent: true, depthWrite: false }),
    );
    this.sun.name = 'godray-sun';
    this.sun.frustumCulled = false;
    this.sun.renderOrder = -1;

    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.82, luminanceSmoothing: 0.18, intensity: 0.9, radius: 0.72, levels: 6 });
    // One invalid pixel (a shader's NaN at a multisampled edge) would be spread over the screen in black blocks or a white cloud (#235): it ends here.
    const glare = this.bloom.luminanceMaterial;
    glare.fragmentShader = glare.fragmentShader.replace('texture2D(inputBuffer,vUv)', 'glareAt(vUv)').replace('void main()', `vec4 glareAt(vec2 at) {
      vec4 c = texture2D(inputBuffer, at);
      return any(isnan(c)) || any(isinf(c)) ? vec4(0.0) : clamp(c, 0.0, 60.0);
    }
    void main()`);
    this.godRays = new GodRaysEffect(camera, this.sun, {
      blendFunction: BlendFunction.SCREEN,
      samples: 48,
      density: 0.92,
      decay: 0.93,
      weight: 0.32,
      exposure: 0.42,
      clampMax: 0.7,
      kernelSize: KernelSize.SMALL,
      blur: true,
      resolutionScale: 0.4,
    });
    // Neutral: colours stay as painted up to the shoulder; only what is brighter than white rolls off.
    this.toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    this.lut = new LUT3DEffect(animeLut(), { tetrahedralInterpolation: false });
    this.vignette = new VignetteEffect({ offset: 0.32, darkness: 0.16 });
    this.mainPass = new EffectPass(camera, this.bloom, this.godRays, this.toneMapping, this.lut, new NightGrade(), this.vignette);
    this.mainPass.dithering = true;
    this.composer.addPass(this.mainPass);

    this.shock = new ShockWaveEffect(camera, this.shockAt, { speed: 1.6, maxRadius: 0.6, waveSize: 0.16, amplitude: 0.035 });
    this.shockPass = new EffectPass(camera, this.shock);
    this.shockPass.enabled = false;
    this.composer.addPass(this.shockPass);

    this.smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
    this.smaaPass = new EffectPass(camera, this.smaa);
    this.composer.addPass(this.smaaPass);

    this.impact = new ImpactEffect();
    this.impactPass = new EffectPass(camera, this.impact);
    this.impactPass.enabled = false;
    this.composer.addPass(this.impactPass);

    this.setSize(width, height, renderer.getPixelRatio());
    this.refreshPasses();
  }

  /**
   * A shock ripple from a world point (#16). Strength 0..1 scales the extent
   * and amplitude; follows Settings → Impact frames, and a new ripple within
   * 0.12 s of the last only restarts it when it is stronger.
   */
  shockWave(x: number, y: number, z: number, strength: number): void {
    if (!this.impact.allowed) return;
    const now = performance.now();
    const s = Math.max(0.1, Math.min(1, strength));
    if ((this.shock as ShockWaveEffect & { active: boolean }).active && now - this.shockLast < 120 && s * 0.035 <= this.shock.amplitude) return;
    this.shockLast = now;
    this.shockAt.set(x, y, z);
    this.shock.maxRadius = 0.3 + 0.45 * s;
    this.shock.amplitude = 0.012 + 0.03 * s;
    this.shock.explode();
  }

  playImpact(mode: ImpactMode, options?: ImpactOptions): void {
    this.impact.play(mode, options);
  }

  setSize(width: number, height: number, _ratio: number): void {
    this.composer.setSize(width, height, false);
  }

  /** Keep the god-ray sun out along the sun direction from the eye. */
  private placeSun(): void {
    this.sun.position.copy(this.camera.position).addScaledVector(this.sunDir, SUN_DISTANCE);
    this.sun.updateMatrixWorld();
  }

  render(): void {
    if (this.raysOn) {
      this.placeSun();
      this.godRays.blendMode.opacity.value = 1 - mood.rain;
    }
    this.matter.enabled = this.warming || this.matterLoad() > 0;
    this.water.enabled = this.warming || this.water.inView;
    this.air.enabled = this.warming || this.air.wanted;
    const impact = this.impact.active;
    const shock = (this.shock as ShockWaveEffect & { active: boolean }).active;
    if (this.impactPass.enabled !== impact || this.shockPass.enabled !== shock) {
      this.impactPass.enabled = impact;
      this.shockPass.enabled = shock;
      this.refreshPasses();
    }
    this.composer.render();
    this.impact.tick();
  }

  /**
   * Hand every pass's shader to the driver at once (#217). Drawn one after another they were built one after
   * another, each frame waiting for the next: most of a second here, several on Windows. Some also draw to the
   * screen when they come last, which is a program of its own.
   */
  compile(): Promise<unknown> {
    const scene = new THREE.Scene();
    const screen = new THREE.Scene();
    // A program is also known by whether its shape has positions: the passes' triangle does.
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2));
    const seen = new Set<unknown>();
    const last = new Set<unknown>([this.mainPass, this.shockPass, this.smaaPass, this.impactPass]);
    const gather = (thing: unknown, deep: number, ends: boolean): void => {
      if (typeof thing !== 'object' || thing === null || seen.has(thing)) return;
      seen.add(thing);
      if (thing instanceof THREE.ShaderMaterial) {
        scene.add(new THREE.Mesh(shape, thing));
        if (ends) screen.add(new THREE.Mesh(shape, thing));
        return;
      }
      // Passes hold passes, effects and small full-screen scenes; never walk into the world, its textures or the renderer.
      if (deep === 0 || thing === this.scene || thing === this.camera || thing === this.renderer || thing instanceof THREE.Texture || thing instanceof THREE.WebGLRenderTarget || ArrayBuffer.isView(thing)) return;
      for (const part of thing instanceof Map || thing instanceof Set ? thing.values() : Object.values(thing)) gather(part, deep - 1, ends);
    };
    for (const pass of this.composer.passes) gather(pass, 5, last.has(pass));
    const before = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(this.composer.inputBuffer);
      const inside = this.renderer.compileAsync(scene, this.camera);
      this.renderer.setRenderTarget(null);
      return Promise.all([inside, this.renderer.compileAsync(screen, this.camera)]);
    } finally {
      this.renderer.setRenderTarget(before);
    }
  }

  /**
   * Compile the impact pass and the pass variants it switches (SMAA stops
   * being the screen pass) before play: otherwise the first impact frame
   * stalls on four program links (#19).
   */
  warmUp(): void {
    this.warming = true;
    const allowed = this.impact.allowed;
    this.impact.allowed = true;
    this.impact.play('flash', { frames: 1, intensity: 0, chroma: 0, blur: 0 });
    this.shock.amplitude = 0;
    this.shock.explode();
    this.render();
    this.shockPass.enabled = false;
    this.impact.allowed = allowed;
    this.render();
    this.warming = false;
  }

  /** Only the last enabled pass draws to the canvas. */
  private refreshPasses(): void {
    this.smaaPass.enabled = this.aaMode === 'smaa';
    let last: Pass | null = null;
    for (const pass of this.composer.passes) if (pass.enabled) last = pass;
    if (last === this.lastScreenPass) return;
    for (const pass of this.composer.passes) pass.renderToScreen = pass === last;
    this.lastScreenPass = last;
  }

  /** Settings → Bloom (#9) and Bloom quality (#19). */
  setBloom(enabled: boolean, quality: 'low' | 'high' = 'high'): void {
    this.bloomOn = enabled;
    this.bloom.blendMode.blendFunction = enabled ? BlendFunction.ADD : BlendFunction.SKIP;
    const mip = this.bloom.mipmapBlurPass;
    mip.levels = quality === 'high' ? 6 : 3;
    this.bloom.resolution.scale = quality === 'high' ? 1 : 0.5;
    this.bloom.intensity = quality === 'high' ? 0.9 : 0.8;
  }

  /** Settings → Sun shafts (#19). */
  setGodRays(enabled: boolean): void {
    this.raysOn = enabled;
    this.godRays.blendMode.blendFunction = enabled ? BlendFunction.SCREEN : BlendFunction.SKIP;
  }

  /** Settings → Ambient occlusion (#19). Ultra gets the cleaner sampler. */
  setAmbientOcclusion(enabled: boolean, quality: 'low' | 'high' = 'low'): void {
    this.ao.enabled = enabled;
    this.ao.setQualityMode(quality === 'high' ? 'Medium' : 'Low');
    this.refreshPasses();
  }

  /** Settings → Anti-aliasing: SMAA (post), MSAA ×4 (render target) or none; SMAA's preset follows the tier. */
  setAntialias(mode: AntiAliasMode, quality: 'low' | 'high' = 'high'): void {
    this.aaMode = mode;
    this.smaa.applyPreset(quality === 'high' ? SMAAPreset.HIGH : SMAAPreset.LOW);
    const samples = mode === 'msaa' ? 4 : 0;
    if (this.composer.multisampling !== samples) this.composer.multisampling = samples;
    this.refreshPasses();
  }

  /** Tone-mapping operator (ACES by default; AgX for comparison). */
  setToneMapping(mode: ToneMapping): void {
    this.toneMapping.mode = mode === 'aces' ? ToneMappingMode.ACES_FILMIC : mode === 'agx' ? ToneMappingMode.AGX : ToneMappingMode.NEUTRAL;
  }

  /** Settings → Impact frames (#9). */
  setImpactEnabled(enabled: boolean): void {
    this.impact.allowed = enabled;
  }

  /** What is applied, for the settings harness. */
  get state(): { bloom: boolean; godRays: boolean; ao: boolean; smaa: boolean; msaaSamples: number; impactPass: boolean; toneMapping: string } {
    return {
      bloom: this.bloomOn,
      godRays: this.raysOn,
      ao: this.ao.enabled,
      smaa: this.smaaPass.enabled,
      msaaSamples: this.composer.multisampling,
      impactPass: this.impact.allowed,
      toneMapping: this.toneMapping.mode === ToneMappingMode.AGX ? 'agx' : this.toneMapping.mode === ToneMappingMode.NEUTRAL ? 'neutral' : 'aces',
    };
  }

  private goldenLutTex: LookupTexture | null = null;
  private inkLutTex: LookupTexture | null = null;
  /** The current grade (#26: the Sanctum swaps to ink). */
  grade: 'golden' | 'ink' = 'golden';

  setGrade(grade: 'golden' | 'ink'): void {
    if (grade === this.grade) return;
    this.goldenLutTex ??= this.lut.getLUT() as LookupTexture;
    if (grade === 'ink') this.inkLutTex ??= inkLut();
    this.lut.setLUT(grade === 'ink' ? this.inkLutTex! : this.goldenLutTex);
    this.grade = grade;
  }

  dispose(): void {
    this.sun.geometry.dispose();
    (this.sun.material as THREE.Material).dispose();
    this.goldenLutTex?.dispose();
    this.inkLutTex?.dispose();
    if (!this.goldenLutTex) this.lut.getLUT()?.dispose();
    this.composer.dispose();
  }
}
