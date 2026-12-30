import * as THREE from 'three';
import { kingdomAir } from '../kingdom/plan';
import { MOOD_GLSL } from './light';
import { CLOUD_SEA, LAMPS, MOOD, mood } from './moods';

const moodUniforms = (): Record<string, THREE.IUniform> => ({ uMood: { value: MOOD }, uLamp: { value: LAMPS } });

/**
 * Snow ranges on the horizon: modelled one unit wide (vertex colour r = rock
 * tone, g = snow), lit by the mood and sunk in its haze. They stand round the
 * eye, out of reach.
 */
export class FarRanges {
  readonly group = new THREE.Group();

  constructor(pieces: { alps: THREE.BufferGeometry; peak: THREE.BufferGeometry }) {
    this.group.name = 'far-ranges';
    const material = new THREE.ShaderMaterial({
      name: 'far-range',
      uniforms: moodUniforms(),
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec2 vRock;
        varying vec3 vP;
        varying float vUp;
        varying vec3 vO;
        void main() {
          vO = position;
          vRock = color.rg;
          vN = normalize(mat3(modelMatrix) * (normal / vec3(1.0)));
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz - cameraPosition;
          vUp = position.y / 0.26;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        varying vec3 vN;
        varying vec2 vRock;
        varying vec3 vP;
        varying float vUp;
        varying vec3 vO;
        float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float n3(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          vec4 a = mix(vec4(h31(i), h31(i + vec3(0, 1, 0)), h31(i + vec3(0, 0, 1)), h31(i + vec3(0, 1, 1))), vec4(h31(i + vec3(1, 0, 0)), h31(i + vec3(1, 1, 0)), h31(i + vec3(1, 0, 1)), h31(i + vec3(1, 1, 1))), f.x);
          vec2 b = mix(a.xz, a.yw, f.y);
          return mix(b.x, b.y, f.z);
        }
        void main() {
          // Gullies run down the faces, ribs of bare rock stand between them (#233).
          float broad = n3(vO * vec3(17.0, 9.0, 17.0));
          float gully = n3(vO * vec3(58.0, 13.0, 58.0) + broad * 4.0);
          float hewn = n3(vO * vec3(120.0, 60.0, 120.0) + gully * 2.0);
          float ribs = 1.0 - abs(gully * 2.0 - 1.0);
          vec3 n = normalize(normalize(vN) + (vec3(gully, broad, n3(vO * vec3(46.0, 11.0, 46.0) + 9.0)) - 0.5) * vec3(1.25, 0.4, 1.25));
          float sun = smoothstep(0.12, 0.42, dot(n, M_SUN_DIR));
          vec3 rock = mix(vec3(0.2, 0.25, 0.38), vec3(0.62, 0.64, 0.72), vRock.r);
          vec3 base = mix(rock * (0.8 + 0.4 * hewn), vec3(0.97, 0.98, 1.0), smoothstep(0.44, 0.58, vRock.g * mix(0.34, 0.8, smoothstep(0.15, 0.95, vUp)) + (broad - 0.5) * 0.6 + (hewn - 0.5) * 0.4 - smoothstep(0.6, 0.92, ribs) * 0.3));
          vec3 col = base * mix(M_SHADE * 1.05, M_SUN, sun);
          vec3 dir = normalize(vP);
          float toward = pow(max(dot(dir, M_SUN_DIR), 0.0), 5.0);
          vec3 air = mix(mix(M_HAZE, M_SKY, 0.4), M_HAZE_SUN, toward * 0.8);
          float k = mix(0.88, 0.34, smoothstep(0.02, 0.75, vUp));
          gl_FragColor = vec4(mix(col, air, k), 1.0);
        }`,
      vertexColors: true,
      fog: false,
      toneMapped: false,
    });
    // Compass: north (−z) carries the sleeping peak behind the lake; the south is the sea's.
    const k = 2.3;
    const stand: Array<[THREE.BufferGeometry, number, number, number, number]> = [
      [pieces.peak, 27, 700, 980, -44],
      // #232: at the Sunbearer's feet, so its size can be read.
      [pieces.alps, 339, 672, 560, -30],
      [pieces.alps, 15, 664, 470, -30],
      [pieces.alps, 180, 720, 700, -70],
      [pieces.alps, 62, 670, 940, -38],
      [pieces.alps, 262, 670, 900, -36],
      [pieces.alps, 316, 690, 820, -46],
    ];
    for (const [geometry, bearing, distance, width, y] of stand) {
      const a = (bearing * Math.PI) / 180;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(Math.sin(a) * distance * k, y * k, -Math.cos(a) * distance * k);
      mesh.rotation.y = -a + (bearing % 4 === 0 ? 0 : 0);
      mesh.scale.set(width * k * (bearing % 3 === 0 ? 1 : -1), width * 0.92 * k, width * k);
      mesh.frustumCulled = false;
      mesh.renderOrder = -800;
      mesh.castShadow = mesh.receiveShadow = false;
      this.group.add(mesh);
    }
    material.side = THREE.DoubleSide;
  }

  update(eye: THREE.Vector3): void {
    this.group.position.set(eye.x, eye.y * 0.35, eye.z);
  }
}

/**
 * The sea of clouds over the valley. It lies at `CLOUD_SEA.level` and only
 * shows itself from above: fly up through it and the world below is gone,
 * with the spires standing out of it in the last gold light.
 */
export class CloudSea {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor() {
    const rings = 150;
    const spokes = 190;
    const pos = new Float32Array(rings * spokes * 3);
    const index: number[] = [];
    for (let j = 0; j < rings; j++) {
      const r = 1.5 * (2100 / 1.5) ** (j / (rings - 1));
      for (let i = 0; i < spokes; i++) {
        const a = (i / spokes) * Math.PI * 2;
        pos.set([Math.cos(a) * r, 0, Math.sin(a) * r], (j * spokes + i) * 3);
        if (j === 0) continue;
        const [a0, a1, b0, b1] = [(j - 1) * spokes + i, (j - 1) * spokes + ((i + 1) % spokes), j * spokes + i, j * spokes + ((i + 1) % spokes)];
        index.push(a0, a1, b0, a1, b1, b0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(index);
    this.uniforms = { ...moodUniforms(), uShow: { value: 0 }, uDrop: { value: 0 }, uAt: { value: new THREE.Vector2() } };
    const shape = /* glsl */ `
      vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      float heads(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        float d = 1.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y);
          vec2 r = g + h2(i + g) - f;
          // A soft minimum: heads run into each other.
          d = min(d, dot(r, r));
        }
        return sqrt(max(0.0, 1.0 - d));
      }
      float billow(vec2 p) {
        p += vec2(M_TIME * 0.9, M_TIME * 0.25);
        p += 9.0 * vec2(sin(p.y * 0.021 + 1.0), cos(p.x * 0.019));
        // Slow swells carry the rest, higher the farther out.
        return heads(p * 0.021) * 1.0 + (heads(p * 0.0065 + M_TIME * 0.004) - 0.62) * 0.95 + heads(p * 0.05 + 7.0) * 0.46 + heads(p * 0.12 + 3.0) * 0.18;
      }`;
    const material = new THREE.ShaderMaterial({
      name: 'cloud-sea',
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${MOOD_GLSL}
        ${shape}
        uniform vec2 uAt;
        uniform float uDrop;
        varying vec3 vW;
        varying vec3 vN;
        varying float vHigh;
        void main() {
          vec2 p = position.xz + uAt;
          float r = length(position.xz);
          float e = 0.8 + r * 0.02;
          float h = billow(p);
          float hx = billow(p + vec2(e, 0.0));
          float hz = billow(p + vec2(0.0, e));
          float tall = 17.0 + 16.0 * smoothstep(90.0, 520.0, r);
          // Shaded steeper than it is, so every head has a lit and a dark side.
          vN = normalize(vec3((h - hx) * tall * 1.7 / e, 1.0, (h - hz) * tall * 1.7 / e));
          vHigh = h;
          vW = vec3(p.x, ${CLOUD_SEA.level.toFixed(1)} + uDrop + (h - 1.35) * tall, p.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${MOOD_GLSL}
        uniform float uShow;
        varying vec3 vW;
        varying vec3 vN;
        varying float vHigh;
        float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        void main() {
          vec3 ray = vW - cameraPosition;
          vec3 dir = normalize(ray);
          vec3 n = normalize(vN);
          float wrap = dot(n, M_SUN_DIR) * 0.5 + 0.5;
          float s = clamp(wrap * 1.75 - 0.72 + (vHigh - 1.1) * 0.42, 0.0, 1.0);
          s = smoothstep(0.02, 1.0, s);
          vec3 col = mix(mix(M_CLOUD_LO, M_CLOUD_MID, clamp(s * 2.0, 0.0, 1.0)), M_CLOUD_HI, clamp(s * 2.0 - 1.0, 0.0, 1.0));
          float rim = pow(1.0 - abs(dot(n, dir)), 3.0);
          float back = pow(max(dot(dir, M_SUN_DIR), 0.0), 3.0);
          col += M_HAZE_SUN * rim * (0.12 + back * 0.6);
          vec4 air = moodHaze(ray, cameraPosition.y);
          col = mix(col, air.rgb, air.a * 0.9);
          // Dithered in, and thinning where the eye passes through it.
          float a = uShow * smoothstep(0.8, 4.0, length(ray));
          if (a < hash21(gl_FragCoord.xy + fract(M_TIME) * 61.0)) discard;
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'cloud-sea';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(eye: THREE.Vector3, valley: boolean): void {
    const on = valley && kingdomAir(eye.x, eye.z) < 0.5;
    // Walking or flying up through it, the sea rises out of the valleys below the eye.
    const k = on ? Math.min(1, Math.max(0, (eye.y - CLOUD_SEA.level - 1) / 9), mood.weights.cloudsea * 1.6) : 0;
    const show = Math.min(1, k * 7);
    this.mesh.position.y = -20 * (1 - k) ** 1.5;
    this.uniforms.uDrop.value = this.mesh.position.y;
    this.mesh.visible = show > 0.01;
    this.uniforms.uShow.value = show;
    (this.uniforms.uAt.value as THREE.Vector2).set(eye.x, eye.z);
  }
}
