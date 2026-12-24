import * as THREE from 'three';
import { PAL, SUN_DIR } from './palette';
import {
  CROWN_POS,
  SHRINE_POS,
  TREE_POS,
  WATERFALL_POS,
  STREAM_NODES,
  type Terrain,
} from './Terrain';
import { beamTexture, mistTexture } from './textures';
import { lerp, mulberry32, TAU } from './noise';

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();

interface ShaftSpec {
  x: number;
  z: number;
  width: number;
  length: number;
  intensity: number;
}

/**
 * Lightweight atmosphere for the valley: one merged set of sun shafts, one
 * point mist field, and the waterfall's faint spectral arc. Everything here
 * is deliberately a single draw call per effect so the map gets depth without
 * paying for volumetric raymarching.
 */
export class Atmosphere {
  readonly group = new THREE.Group();
  private readonly shaftMaterial: THREE.MeshBasicMaterial;
  private readonly rainbowMaterial: THREE.MeshBasicMaterial;
  private readonly mistUniforms: Record<string, THREE.IUniform>;
  private readonly shafts: THREE.Mesh;
  private mistPoints!: THREE.Points;

  constructor(terrain: Terrain, renderer: THREE.WebGLRenderer) {
    this.group.name = 'Atmosphere';

    this.shaftMaterial = new THREE.MeshBasicMaterial({
      map: beamTexture(128, 512),
      color: 0xffdfad,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: true,
      vertexColors: true,
    });
    this.shafts = this.buildShafts(terrain);
    this.group.add(this.shafts);

    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    const pixelScale = Math.max(600, db.y);
    this.mistUniforms = {
      uTime: { value: 0 },
      uPixelScale: { value: pixelScale },
      uMap: { value: mistTexture(256) },
      uOpacity: { value: 0.1 },
    };
    const mistMaterial = this.buildMist();
    this.mistPoints = this.buildMistMesh(terrain, pixelScale, mistMaterial);
    this.group.add(this.mistPoints);

    this.rainbowMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
      fog: true,
    });
    this.group.add(this.buildRainbow(terrain));
  }

  private buildShafts(terrain: Terrain): THREE.Mesh {
    const specs: ShaftSpec[] = [
      { x: CROWN_POS.x - 7, z: CROWN_POS.z + 3, width: 16, length: 168, intensity: 0.68 },
      { x: TREE_POS.x + 2, z: TREE_POS.z - 2, width: 17, length: 112, intensity: 0.56 },
      { x: -9, z: 4, width: 10, length: 105, intensity: 0.3 },
    ];
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const v = new THREE.Vector3();

    for (const spec of specs) {
      const base = new THREE.Vector3(
        spec.x,
        terrain.heightAt(spec.x, spec.z) + 1.2,
        spec.z,
      );
      right.crossVectors(_dir, _up).normalize();
      up.crossVectors(_dir, right).normalize();
      const top = base.clone().addScaledVector(_dir, spec.length);
      const width = spec.width;
      const topWidth = width * 0.48;
      const shade = spec.intensity;
      // Two crossed quads. A pair of axes makes the shaft read from every
      // camera angle without any per-frame billboarding.
      for (const axis of [right, up]) {
        const a = v.copy(axis).multiplyScalar(width * 0.5);
        const b = v.copy(axis).multiplyScalar(topWidth * 0.5);
        const bl = base.clone().sub(a);
        const br = base.clone().add(a);
        const tl = top.clone().sub(b);
        const tr = top.clone().add(b);
        positions.push(
          bl.x, bl.y, bl.z, br.x, br.y, br.z, tr.x, tr.y, tr.z,
          bl.x, bl.y, bl.z, tr.x, tr.y, tr.z, tl.x, tl.y, tl.z,
        );
        uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        colors.push(
          shade, shade, shade, shade, shade, shade, shade * 0.45, shade * 0.45, shade * 0.45,
          shade, shade, shade, shade * 0.45, shade * 0.45, shade * 0.45, shade * 0.45, shade * 0.45, shade * 0.45,
        );
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, this.shaftMaterial);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildMist(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: this.mistUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        attribute float aDrift;
        varying float vAlpha;
        varying float vRot;
        void main() {
          float rise = fract(aPhase + uTime * aSpeed);
          vec3 p = position;
          p.x += sin(aPhase * 5.7 + uTime * 0.23) * aDrift * rise;
          p.z += cos(aPhase * 4.3 + uTime * 0.19) * aDrift * rise;
          p.y += rise * 1.4;
          vAlpha = smoothstep(0.0, 0.16, rise) * (1.0 - smoothstep(0.55, 1.0, rise));
          vRot = aPhase * 6.283 + uTime * 0.035;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 20.0, 260.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uOpacity;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float s = sin(vRot);
          float c = cos(vRot);
          vec2 q = mat2(c, -s, s, c) * p + 0.5;
          vec4 tex = texture2D(uMap, q);
          gl_FragColor = vec4(0.93, 0.94, 0.84, tex.a * vAlpha * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: true,
    });
  }

  private buildMistMesh(terrain: Terrain, pixelScale: number, material: THREE.ShaderMaterial): THREE.Points {
    const anchors: Array<{ x: number; z: number; r: number; count: number }> = [
      { x: WATERFALL_POS.x - 2, z: WATERFALL_POS.z + 4, r: 8, count: 16 },
      { x: TREE_POS.x, z: TREE_POS.z, r: 9, count: 10 },
      { x: CROWN_POS.x, z: CROWN_POS.z + 4, r: 7, count: 9 },
      { x: SHRINE_POS.verdant.x, z: SHRINE_POS.verdant.z, r: 5, count: 5 },
      { x: SHRINE_POS.tide.x, z: SHRINE_POS.tide.z, r: 5, count: 5 },
      { x: SHRINE_POS.sun.x, z: SHRINE_POS.sun.z, r: 5, count: 5 },
    ];
    for (let i = 0; i < 6; i++) {
      const n = STREAM_NODES[2 + i * 2];
      anchors.push({ x: n.x, z: n.z, r: 3.4, count: 2 });
    }
    const rnd = mulberry32(99031);
    const total = anchors.reduce((sum, a) => sum + a.count, 0);
    const positions = new Float32Array(total * 3);
    const phases = new Float32Array(total);
    const sizes = new Float32Array(total);
    const speeds = new Float32Array(total);
    const drifts = new Float32Array(total);
    let i = 0;
    for (const a of anchors) {
      for (let k = 0; k < a.count; k++) {
        const angle = rnd() * TAU;
        const radius = Math.sqrt(rnd()) * a.r;
        const x = a.x + Math.cos(angle) * radius;
        const z = a.z + Math.sin(angle) * radius;
        positions[i * 3] = x;
        positions[i * 3 + 1] = terrain.heightAt(x, z) + 0.2 + rnd() * 0.8;
        positions[i * 3 + 2] = z;
        phases[i] = rnd();
        sizes[i] = 3.5 + rnd() * 5.5;
        speeds[i] = 0.018 + rnd() * 0.028;
        drifts[i] = 0.35 + rnd() * 1.1;
        i++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aDrift', new THREE.BufferAttribute(drifts, 1));
    geo.computeBoundingSphere();
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.mistUniforms.uPixelScale.value = pixelScale;
    return points;
  }

  private buildRainbow(terrain: Terrain): THREE.Mesh {
    const cx = WATERFALL_POS.x - 1.6;
    const cz = WATERFALL_POS.z + 1.8;
    const cy = terrain.heightAt(cx, cz) + 1.0;
    const radius = 6.8;
    const bands = 7;
    const segments = 36;
    const positions: number[] = [];
    const colors: number[] = [];
    const color = new THREE.Color();
    const start = 0.26;
    const end = Math.PI - 0.26;
    const arcFade = (f: number): number =>
      Math.min(1, f / 0.12) * Math.min(1, (1 - f) / 0.12);
    for (let band = 0; band < bands; band++) {
      color.setHSL(0.01 + band * 0.105, 0.78, 0.58);
      const r0 = radius + band * 0.038;
      const r1 = r0 + 0.045;
      for (let s = 0; s < segments; s++) {
        const f0 = s / segments;
        const f1 = (s + 1) / segments;
        const a0 = lerp(start, end, f0);
        const a1 = lerp(start, end, f1);
        const fade0 = arcFade(f0);
        const fade1 = arcFade(f1);
        const c0 = color.clone().multiplyScalar(fade0);
        const c1 = color.clone().multiplyScalar(fade1);
        const p0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, cz] as const;
        const p1 = [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1, cz] as const;
        const p2 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, cz] as const;
        const p3 = [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0, cz] as const;
        positions.push(
          p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
          p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
        );
        colors.push(
          c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c1.r, c1.g, c1.b,
          c0.r, c0.g, c0.b, c1.r, c1.g, c1.b, c0.r, c0.g, c0.b,
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.rainbowMaterial);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    return mesh;
  }

  setQuality(scale: number): void {
    this.shafts.visible = scale >= 0.85;
    this.mistPoints.visible = scale >= 0.65;
  }

  /** `day`: how much of the plain daylight they were painted for is there (#138). */
  update(elapsed: number, day = 1): void {
    this.shaftMaterial.opacity = (0.04 + Math.sin(elapsed * 0.16) * 0.01) * day;
    this.mistUniforms.uTime.value = elapsed;
    this.rainbowMaterial.opacity = (0.065 + Math.sin(elapsed * 0.31 + 1.3) * 0.014) * day;
  }
}
