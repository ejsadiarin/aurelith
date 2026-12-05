import * as THREE from 'three';
import { WALK_BOUNDS } from './bounds';

/**
 * The veil (#18): a soft golden haze hanging at the edge of the walkable
 * world. Invisible from the valley; it gathers as you approach the edge, so
 * the gentle push reads as the world's own light thinning out rather than an
 * invisible wall.
 */
export class Veil {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uPlayer: { value: new THREE.Vector3() },
    uColor: { value: new THREE.Color(0xffd9a0) },
  };

  constructor() {
    const b = WALK_BOUNDS;
    const height = 70;
    const geometries: THREE.BufferGeometry[] = [];
    const sides: Array<[number, number, number, number]> = [
      // cx, cz, length, rotationY
      [0, b.zMin, b.x * 2, 0],
      [0, b.zMax, b.x * 2, Math.PI],
      [-b.x, (b.zMin + b.zMax) / 2, b.zMax - b.zMin, Math.PI / 2],
      [b.x, (b.zMin + b.zMax) / 2, b.zMax - b.zMin, -Math.PI / 2],
    ];
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (const [cx, cz, length, rot] of sides) {
      const dx = Math.cos(rot) * length * 0.5;
      const dz = -Math.sin(rot) * length * 0.5;
      const base = positions.length / 3;
      const segs = 24;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = cx - dx + dx * 2 * t;
        const z = cz - dz + dz * 2 * t;
        positions.push(x, -20, z, x, height, z);
        uvs.push(t * length, 0, t * length, 1);
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i * 2;
        index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometries.length = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uPlayer;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vWorld;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float d = length(vWorld.xz - uPlayer.xz);
          float near = 1.0 - smoothstep(14.0, 70.0, d);
          if (near <= 0.001) discard;
          vec2 p = vec2(vUv.x * 0.08, vUv.y * 3.0);
          float drift = n(p + vec2(uTime * 0.05, -uTime * 0.12)) * 0.6 + n(p * 2.7 - vec2(uTime * 0.09, uTime * 0.2)) * 0.4;
          float rise = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float a = near * rise * (0.18 + drift * 0.42);
          vec3 col = mix(uColor, vec3(1.0, 0.96, 0.88), drift * 0.5);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'world-veil';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(elapsed: number, focus: THREE.Vector3): void {
    this.uniforms.uTime.value = elapsed;
    this.uniforms.uPlayer.value.copy(focus);
    // Only draw near the edge.
    const b = WALK_BOUNDS;
    const edge = Math.min(b.x - Math.abs(focus.x), focus.z - b.zMin, b.zMax - focus.z);
    this.mesh.visible = edge < 80;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
