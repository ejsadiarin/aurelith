import * as THREE from 'three';

const SAMPLES = 128;
const ACROSS = 5;

/** What it is made of: the Warden's fire, or the Blade's ink with moonlight on its edge. */
export type WakeLook = 'fire' | 'ink';

/**
 * What the Warden's sword leaves in the air (#152): a sheet of fire torn off
 * its edge, and round it the air it dragged along, in pale streaks. One mesh,
 * a ring of samples, nothing allocated while it swings.
 */
export class BladeWake {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly near: Float32Array = new Float32Array(SAMPLES * 3);
  private readonly far: Float32Array = new Float32Array(SAMPLES * 3);
  private readonly born: Float32Array = new Float32Array(SAMPLES);
  private count = 0;
  private time = 0;
  private quiet = 1;

  constructor(private readonly look: WakeLook = 'fire') {
    const g = new THREE.BufferGeometry();
    const n = SAMPLES * ACROSS;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAge', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    const place = new Float32Array(n * 2);
    for (let i = 0; i < SAMPLES; i++) for (let k = 0; k < ACROSS; k++) {
      place[(i * ACROSS + k) * 2] = i;
      place[(i * ACROSS + k) * 2 + 1] = k / (ACROSS - 1);
    }
    g.setAttribute('aPlace', new THREE.BufferAttribute(place, 2));
    const index: number[] = [];
    for (let i = 0; i < SAMPLES - 1; i++) for (let k = 0; k < ACROSS - 1; k++) {
      const a = i * ACROSS + k;
      index.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS);
    }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        name: `${look}-wake`,
        defines: look === 'ink' ? { INK: 1 } : {},
        uniforms: { uTime: { value: 0 }, uHeat: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute float aAge;
          attribute vec2 aPlace;
          varying float vAge;
          varying float vOut;
          varying vec3 vP;
          void main() {
            vAge = aAge;
            vOut = aPlace.y;
            vP = position;
            gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uHeat;
          varying float vAge;
          varying float vOut;
          varying vec3 vP;
          float h(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          float n(vec3 p) {
            vec3 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y),
                       mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z);
          }
          void main() {
            float age = clamp(vAge, 0.0, 1.0);
            if (age >= 1.0) discard;
            float life = 1.0 - age;
            #ifdef INK
            // One stroke of a wide brush: wet and black behind a line of moonlight, dry and streaked where it ends.
            float hair = n(vec3(vOut * 46.0, age * 1.3, 7.0)) * 0.6 + n(vec3(vOut * 120.0, age * 2.6, 2.0)) * 0.4;
            float wet = smoothstep(0.1, 0.75, vOut) * smoothstep(age * 1.15 - 0.1, age * 1.15 + 0.12, hair * (0.35 + 0.75 * vOut) + 0.1);
            float line = smoothstep(0.93, 0.985, vOut) * smoothstep(0.6, 0.0, age);
            float sheen = smoothstep(0.62, 0.9, hair) * smoothstep(0.35, 1.0, vOut) * life * life * 0.35;
            vec3 col = vec3(0.012, 0.016, 0.026) * wet + vec3(0.72, 0.9, 1.0) * (line * 1.5 * uHeat + sheen);
            float a = clamp(wet * 0.92 * smoothstep(1.0, 0.55, age) + line, 0.0, 1.0);
            #else
            // Fire, thickest at the point, eaten away from the hilt outwards and from behind.
            float t = n(vP * 1.1 + vec3(0.0, -uTime * 2.0, 0.0)) * 0.6 + n(vP * 3.1 + vec3(0.0, -uTime * 4.0, 0.0)) * 0.4;
            float body = smoothstep(age * 1.25 - 0.12, age * 1.25 + 0.22, t * (0.45 + 0.75 * vOut) + 0.12);
            float fire = body * smoothstep(0.08, 0.5, vOut) * life * uHeat;
            vec3 hot = mix(mix(vec3(0.42, 0.015, 0.0), vec3(1.0, 0.2, 0.02), smoothstep(0.1, 0.5, fire)), vec3(1.0, 0.8, 0.42), smoothstep(0.72, 1.15, fire));
            float edge = smoothstep(0.9, 1.0, vOut) * smoothstep(0.34, 0.0, age);
            // Air: long scratches that run with the sweep.
            float scratch = smoothstep(0.62, 0.86, n(vec3(vOut * 34.0, age * 2.2, 3.0))) * smoothstep(0.0, 0.1, age) * life * life;
            float dark = body * (1.0 - fire) * life * smoothstep(0.3, 0.9, age) * 0.5;
            vec3 col = hot * fire * 1.15 + vec3(1.0, 0.72, 0.42) * edge * 0.9 + vec3(0.9, 0.82, 0.76) * scratch * 0.42;
            float a = clamp(fire * 0.75 + edge + scratch * 0.3 + dark, 0.0, 1.0);
            #endif
            gl_FragColor = vec4(col, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        premultipliedAlpha: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        fog: false,
      }),
    );
    this.mesh.name = `${look}-wake`;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }

  /** Every frame; `near` and `far` are two places on the blade, null while it isn't cutting. */
  update(dt: number, near: THREE.Vector3 | null, far: THREE.Vector3 | null, heat = 1, life = 0.42, draw = true): void {
    this.time += dt;
    const { uniforms } = this.mesh.material;
    uniforms.uTime.value = this.time;
    if (near && far) {
      if (this.quiet > 0.12) this.count = 0;
      this.quiet = 0;
      uniforms.uHeat.value = heat;
      const last = Math.min(this.count, SAMPLES - 1);
      this.near.copyWithin(3, 0, last * 3);
      this.far.copyWithin(3, 0, last * 3);
      this.born.copyWithin(1, 0, last);
      near.toArray(this.near, 0);
      far.toArray(this.far, 0);
      this.born[0] = this.time;
      this.count = last + 1;
    } else this.quiet += dt;
    if (!draw) return;
    const live = this.count > 1 && this.time - this.born[0] < life;
    this.mesh.visible = live;
    if (!live) return;
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const age = this.mesh.geometry.getAttribute('aAge') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const a = age.array as Float32Array;
    for (let i = 0; i < SAMPLES; i++) {
      const s = Math.min(i, this.count - 1);
      const old = i < this.count ? Math.min(1, (this.time - this.born[s]) / life) : 1;
      // The sheet opens outward and lifts as it burns.
      for (let k = 0; k < ACROSS; k++) {
        const u = k / (ACROSS - 1);
        const at = (i * ACROSS + k) * 3;
        const v = u * (1 + (this.look === 'ink' ? 0.03 : 0.1) * old);
        p[at] = this.near[s * 3] + (this.far[s * 3] - this.near[s * 3]) * v;
        p[at + 1] = this.near[s * 3 + 1] + (this.far[s * 3 + 1] - this.near[s * 3 + 1]) * v + old * old * (this.look === 'ink' ? 0.05 : 0.9);
        p[at + 2] = this.near[s * 3 + 2] + (this.far[s * 3 + 2] - this.near[s * 3 + 2]) * v;
        a[i * ACROSS + k] = old;
      }
    }
    pos.needsUpdate = true;
    age.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
