import * as THREE from 'three';
import { Pass } from 'postprocessing';

/**
 * Art direction 2 (#78): skills made of matter. Everything in `scene` (lit
 * flipbook volumes, crystals, water) draws after the world, into its own
 * target, and can read the world's colour and depth:
 *
 *   uSceneColor  what stands behind (refraction)
 *   uSceneDepth  soft fades into the ground, occlusion by the world
 *
 * Fragments behind the world discard themselves (`matterDepth` GLSL); inside
 * the target a depth buffer sorts solid matter against itself and against the
 * volumes. The result (premultiplied) is laid over the frame before bloom.
 */
export const matterUniforms = {
  uSceneColor: { value: null as THREE.Texture | null },
  uSceneDepth: { value: null as THREE.Texture | null },
  /** xy = 1 / target size (px), zw = camera near, far. */
  uView: { value: new THREE.Vector4(1, 1, 0.1, 900) },
  uTime: { value: 0 },
};

/** Shared fragment helpers: scene distance along the view axis, and the occlusion test. */
export const MATTER_DEPTH_GLSL = /* glsl */ `
  uniform sampler2D uSceneColor;
  uniform highp sampler2D uSceneDepth;
  uniform vec4 uView;
  float sceneViewZ(vec2 screen) {
    float d = texture2D(uSceneDepth, screen).x;
    return (uView.z * uView.w) / (uView.w - d * (uView.w - uView.z));
  }
  /** How far (m) the world lies behind this fragment; negative = hidden. */
  float sceneGap(float viewZ) {
    return sceneViewZ(gl_FragCoord.xy * uView.xy) - viewZ;
  }
`;

const LAY_FRAG = /* glsl */ `
  uniform sampler2D uBase;
  uniform sampler2D uMatter;
  varying vec2 vUv;
  void main() {
    vec4 base = texture2D(uBase, vUv);
    vec4 matter = texture2D(uMatter, vUv);
    gl_FragColor = vec4(base.rgb * (1.0 - matter.a) + matter.rgb, base.a);
  }
`;

const _size = new THREE.Vector2();
const _clear = new THREE.Color();

export class MatterPass extends Pass {
  readonly matter = new THREE.Scene();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly lay: THREE.ShaderMaterial;
  private readonly view: THREE.PerspectiveCamera;
  private scale = 1;

  constructor(world: THREE.Scene, camera: THREE.PerspectiveCamera) {
    super('MatterPass');
    this.view = camera;
    this.needsDepthTexture = true;
    this.matter.name = 'vfx-matter';
    this.matter.matrixAutoUpdate = false;
    // Same haze as the world: ShaderMaterials with `fog: true` read it.
    this.matter.fog = world.fog;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    this.target.texture.name = 'matter';
    this.lay = new THREE.ShaderMaterial({
      name: 'matter-lay',
      uniforms: { uBase: { value: null }, uMatter: { value: this.target.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: LAY_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fullscreenMaterial = this.lay;
  }

  /** Resolution of the matter target against the frame (Settings: 1 on High, 0.5 on Low). */
  setScale(scale: number): void {
    if (scale === this.scale) return;
    const w = this.target.width / this.scale;
    const h = this.target.height / this.scale;
    this.scale = scale;
    this.setSize(w, h);
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, Math.round(width * this.scale)), Math.max(1, Math.round(height * this.scale)));
  }

  override setDepthTexture(depth: THREE.Texture): void {
    matterUniforms.uSceneDepth.value = depth;
  }

  override render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null): void {
    matterUniforms.uSceneColor.value = input.texture;
    _size.set(this.target.width, this.target.height);
    matterUniforms.uView.value.set(1 / _size.x, 1 / _size.y, this.view.near, this.view.far);
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    const auto = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(this.matter, this.view);
    renderer.setClearColor(_clear, alpha);
    renderer.shadowMap.autoUpdate = shadows;
    this.lay.uniforms.uBase.value = input.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  override dispose(): void {
    this.target.dispose();
    this.lay.dispose();
    super.dispose();
  }
}
