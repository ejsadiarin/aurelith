/**
 * Post-processing stack (#3): RenderPass → bloom → FXAA → Output, plus size
 * and quality-scale handling. The combat impact pass (#6) will join this stack.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ImpactPass, type ImpactMode } from './ImpactPass';

export class PostFx {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly fxaa: ShaderPass;
  readonly impact: ImpactPass;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.56, 0.88);
    this.composer.addPass(this.bloom);
    this.fxaa = new ShaderPass(FXAAShader);
    this.setResolution(width, height, Math.min(window.devicePixelRatio || 1, 1.65));
    this.composer.addPass(this.fxaa);
    this.composer.addPass(new OutputPass());
    this.impact = new ImpactPass();
    this.composer.addPass(this.impact);
  }

  playImpact(
    mode: ImpactMode,
    options?: Parameters<ImpactPass['play']>[1],
  ): void {
    this.impact.play(mode, options);
  }

  setSize(width: number, height: number, ratio: number): void {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.setResolution(width, height, ratio);
  }

  setResolution(width: number, height: number, ratio: number): void {
    this.fxaa.material.uniforms['resolution'].value.set(1 / (width * ratio), 1 / (height * ratio));
  }

  render(): void {
    this.composer.render();
    this.impact.tick();
  }

  /** Settings → Bloom (#9). */
  setBloom(enabled: boolean): void {
    this.bloom.enabled = enabled;
  }

  /** Settings → Anti-aliasing (#9): FXAA pass, MSAA×4 render targets, or none. */
  setAntialias(mode: 'off' | 'fxaa' | 'msaa'): void {
    this.fxaa.enabled = mode === 'fxaa';
    const samples = mode === 'msaa' ? 4 : 0;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
    }
  }

  /** Settings → Impact frames (#9). */
  setImpactEnabled(enabled: boolean): void {
    this.impact.enabled = enabled;
  }

  dispose(): void {
    this.composer.dispose();
  }
}
