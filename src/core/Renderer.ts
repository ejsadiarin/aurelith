/**
 * Renderer factory (#3): WebGL2 context, colour pipeline, shadows and canvas
 * attributes. The composer/post stack lives in `PostFx.ts`.
 */
import * as THREE from 'three';

export function createRenderer(container: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  // Asking for the error logs waits for the driver, program by program (0.6 s of the boot): only where somebody reads them.
  renderer.debug.checkShaderErrors = import.meta.env.DEV || new URLSearchParams(window.location.search).get('debug') === '1';
  renderer.domElement.id = 'game-canvas';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute(
    'aria-label',
    'AURELITH. A third-person fantasy role-playing game.',
  );
  container.appendChild(renderer.domElement);
  return renderer;
}

export function renderPixelRatio(qualityScale: number): number {
  const base = Math.min(window.devicePixelRatio || 1, 1.65);
  return Math.max(0.72, base * qualityScale);
}
