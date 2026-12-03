import * as THREE from 'three';
import { PAL, SUN_DIR } from './palette';
import { MeshBuilder, rockGeometry, trs } from './geometry';
import { hash1, hash2, hash3, mulberry32, noise2, TAU } from './noise';
import { cloudTexture, glowTexture, mistTexture, moonTexture } from './textures';

const SKY_RADIUS = 380;

const skyVert = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const skyFrag = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uWarm;
  uniform vec3 uHaze;
  uniform vec3 uLavender;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += vnoise(p) * a;
      p = p * 2.03 + vec2(17.1, 9.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldPos - cameraPosition);
    float h = dir.y;
    float upness = pow(clamp(h, 0.0, 1.0), 0.54);
    vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.92, upness));

    vec2 flatDir = normalize(vec2(dir.x, dir.z) + vec2(1e-5));
    vec2 flatSun = normalize(vec2(uSunDir.x, uSunDir.z) + vec2(1e-5));
    float az = dot(flatDir, flatSun) * 0.5 + 0.5;

    vec3 horizonTint = mix(uLavender, uWarm, smoothstep(0.15, 0.9, az));
    float band = exp(-pow((h - 0.035) / 0.15, 2.0));
    col = mix(col, horizonTint, band * (0.62 + 0.28 * az));

    // High, cool violet air on the anti-solar side.
    float antiphase = 1.0 - az;
    col = mix(col, vec3(0.48, 0.42, 0.6), smoothstep(0.12, 0.72, h) * antiphase * 0.11);

    // Broad atmospheric glow.
    float sd = max(dot(dir, uSunDir), 0.0);
    float halo = pow(sd, 3.0) * 0.11 + pow(sd, 14.0) * 0.24 + pow(sd, 70.0) * 0.5;
    col += uSunColor * halo;

    // Painted sun disc with a soft rim.
    float disc = smoothstep(0.9993, 0.99966, sd);
    float rim = smoothstep(0.9987, 0.9993, sd) * (1.0 - disc);
    col += uSunColor * disc * 4.2;
    col += uSunColor * rim * 0.5;

    // Wispy high-altitude strokes, drifting almost imperceptibly.
    vec2 pp = dir.xz / (max(h, 0.015) + 0.24);
    float wisps = fbm(pp * 0.72 + vec2(uTime * 0.0018, uTime * 0.0007));
    float wispMask = smoothstep(0.48, 0.82, wisps) * smoothstep(0.025, 0.24, h) * (1.0 - smoothstep(0.62, 0.95, h));
    col = mix(col, uSunColor * 0.92 + uLavender * 0.18, wispMask * (0.12 + az * 0.1));

    // The world below the horizon dissolves into warm haze, never black.
    col = mix(uHaze, col, smoothstep(-0.07, 0.012, h));

    // Tiny static dithering kills gradient banding under ACES.
    float d = hash21(gl_FragCoord.xy + vec2(0.37, 0.11)) - 0.5;
    col += vec3(d / 255.0);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface CloudLayer {
  group: THREE.Group;
  speed: number;
}

interface FloatingIsland {
  group: THREE.Group;
  baseY: number;
  phase: number;
  spin: number;
}

interface BirdData {
  flock: number;
  angle: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
  scale: number;
}

export class Sky {
  readonly group = new THREE.Group();
  private readonly follow = new THREE.Group();
  private readonly domeMaterial: THREE.ShaderMaterial;
  private readonly cloudLayers: CloudLayer[] = [];
  private readonly islands: FloatingIsland[] = [];
  private readonly birdMesh: THREE.InstancedMesh;
  private readonly birds: BirdData[] = [];
  private readonly birdDummy = new THREE.Object3D();
  private readonly sunDirection = new THREE.Vector3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z).normalize();

  constructor() {
    this.group.name = 'AurelithSky';
    this.follow.name = 'SkyFollow';
    this.group.add(this.follow);

    this.domeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color(PAL.skyZenith) },
        uHorizon: { value: new THREE.Color(PAL.skyHorizon) },
        uWarm: { value: new THREE.Color(PAL.skyWarm) },
        uHaze: { value: new THREE.Color(PAL.skyHaze) },
        uLavender: { value: new THREE.Color(0xb7a4bb) },
        uSunColor: { value: new THREE.Color(PAL.sunCream).multiplyScalar(2.1) },
        uSunDir: { value: this.sunDirection.clone() },
        uTime: { value: 0 },
      },
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: true,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 48, 24), this.domeMaterial);
    dome.frustumCulled = false;
    dome.renderOrder = -1000;
    this.follow.add(dome);

    this.buildClouds();
    this.buildMoon();
    this.buildDistantMountains();
    this.buildSpireSilhouettes();
    this.buildFloatingIslands();
    this.birdMesh = this.buildBirds();
    this.group.add(this.birdMesh);
  }

  private buildClouds(): void {
    const textureA = cloudTexture(417, 1024, 512);
    const textureB = cloudTexture(912, 1024, 512);
    const textureC = cloudTexture(2261, 1024, 512);
    const rnd = mulberry32(22831);

    const layerSpecs: Array<{
      count: number;
      minDist: number;
      maxDist: number;
      minY: number;
      maxY: number;
      minW: number;
      maxW: number;
      opacity: number;
      speed: number;
      tint: number;
    }> = [
      {
        count: 8,
        minDist: 265,
        maxDist: 345,
        minY: 52,
        maxY: 110,
        minW: 150,
        maxW: 280,
        opacity: 0.62,
        speed: 0.00034,
        tint: 0xffefd5,
      },
      {
        count: 5,
        minDist: 235,
        maxDist: 300,
        minY: 105,
        maxY: 165,
        minW: 100,
        maxW: 190,
        opacity: 0.46,
        speed: -0.00022,
        tint: 0xf7dfcb,
      },
      {
        count: 5,
        minDist: 320,
        maxDist: 368,
        minY: 30,
        maxY: 68,
        minW: 230,
        maxW: 380,
        opacity: 0.5,
        speed: 0.00014,
        tint: 0xffe4bd,
      },
    ];

    for (let li = 0; li < layerSpecs.length; li++) {
      const spec = layerSpecs[li];
      const layer = new THREE.Group();
      layer.rotation.y = rnd() * TAU;
      for (let i = 0; i < spec.count; i++) {
        const tex = i % 3 === 0 ? textureA : i % 3 === 1 ? textureB : textureC;
        const material = new THREE.SpriteMaterial({
          map: tex,
          color: spec.tint,
          transparent: true,
          opacity: spec.opacity * (0.8 + rnd() * 0.35),
          depthWrite: false,
          depthTest: true,
          toneMapped: false,
          fog: false,
          rotation: (rnd() - 0.5) * 0.08,
        });
        const sprite = new THREE.Sprite(material);
        const angle = (i / spec.count) * TAU + rnd() * 0.5;
        const dist = spec.minDist + rnd() * (spec.maxDist - spec.minDist);
        sprite.position.set(
          Math.cos(angle) * dist,
          spec.minY + rnd() * (spec.maxY - spec.minY),
          Math.sin(angle) * dist,
        );
        const w = spec.minW + rnd() * (spec.maxW - spec.minW);
        sprite.scale.set(w, w * (0.3 + rnd() * 0.16), 1);
        layer.add(sprite);
      }
      this.follow.add(layer);
      this.cloudLayers.push({ group: layer, speed: spec.speed });
    }
  }

  private buildMoon(): void {
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(128, 0.22),
        color: 0xdfe9f1,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    );
    glow.position.set(232, 172, 218);
    glow.scale.set(96, 96, 1);
    this.follow.add(glow);

    const moon = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonTexture(256),
        color: 0xdde6e4,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    moon.position.copy(glow.position);
    moon.scale.set(27, 27, 1);
    this.follow.add(moon);
  }

  private buildDistantMountains(): void {
    const bands = [
      { radius: 148, base: -24, minH: 24, maxH: 56, seed: 31, near: PAL.mountainNear, top: 0x76809a },
      { radius: 193, base: -32, minH: 38, maxH: 78, seed: 87, near: PAL.mountainMid, top: 0x9a9ab0 },
      { radius: 252, base: -40, minH: 46, maxH: 96, seed: 129, near: PAL.mountainFar, top: 0xb7adba },
    ];
    for (const band of bands) {
      this.group.add(this.makeRidgeBand(band.radius, band.base, band.minH, band.maxH, band.seed, band.near, band.top));
    }
  }

  private makeRidgeBand(
    radius: number,
    baseY: number,
    minH: number,
    maxH: number,
    seed: number,
    nearColor: number,
    topColor: number,
  ): THREE.Mesh {
    const segments = 180;
    const positions: number[] = [];
    const colors: number[] = [];
    const near = new THREE.Color(nearColor);
    const top = new THREE.Color(topColor);
    const warm = new THREE.Color(0xb99887);
    const foot = new THREE.Color(0x2c3549);
    const c0 = new THREE.Color();
    const c1 = new THREE.Color();
    const c2 = new THREE.Color();

    const ridgeHeight = (i: number): number => {
      const a = (i / segments) * TAU;
      const n = noise2(Math.cos(a) * 2.1 + seed, Math.sin(a) * 2.1 - seed * 0.37);
      const n2 = noise2(Math.cos(a) * 5.4 - seed, Math.sin(a) * 5.4 + seed);
      const shoulder = Math.sin(a * 3 + seed * 0.11) * 0.18 + Math.sin(a * 7 - 1.3) * 0.1;
      return minH + (n * 0.72 + n2 * 0.28) * (maxH - minH) + shoulder * (maxH - minH) * 0.35;
    };
    const ridgeRadius = (i: number): number => {
      const a = (i / segments) * TAU;
      return radius + (noise2(Math.cos(a) * 3.3 + 4, Math.sin(a) * 3.3 - 2) - 0.5) * 22;
    };

    for (let i = 0; i < segments; i++) {
      const i2 = (i + 1) % segments;
      const a0 = (i / segments) * TAU;
      const a1 = (i2 / segments) * TAU;
      const r0 = ridgeRadius(i);
      const r1 = ridgeRadius(i2);
      const h0 = ridgeHeight(i);
      const h1 = ridgeHeight(i2);
      const midAngle = (a0 + a1) * 0.5;
      const sunSide = Math.max(0, Math.cos(midAngle - Math.atan2(this.sunDirection.z, this.sunDirection.x))) * 0.5 + 0.5;

      const p00x = Math.cos(a0) * (r0 - 28);
      const p00z = Math.sin(a0) * (r0 - 28);
      const p10x = Math.cos(a1) * (r1 - 28);
      const p10z = Math.sin(a1) * (r1 - 28);
      const p01x = Math.cos(a0) * r0;
      const p01z = Math.sin(a0) * r0;
      const p11x = Math.cos(a1) * r1;
      const p11z = Math.sin(a1) * r1;

      c0.copy(foot).lerp(near, 0.35);
      c1.copy(near).lerp(top, 0.35 + sunSide * 0.35);
      c1.lerp(warm, sunSide * 0.16);
      c2.copy(top).lerp(warm, sunSide * 0.22);
      const shade = 0.94 + hash2(i, seed) * 0.12;
      for (const c of [c0, c1, c2]) c.multiplyScalar(shade);

      // front slope: foot -> ridge (two triangles)
      positions.push(p00x, baseY, p00z, p10x, baseY, p10z, p11x, h1, p11z);
      colors.push(c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c2.r, c2.g, c2.b);
      positions.push(p00x, baseY, p00z, p11x, h1, p11z, p01x, h0, p01z);
      colors.push(c0.r, c0.g, c0.b, c2.r, c2.g, c2.b, c1.r, c1.g, c1.b);

      // back slope helps the silhouette from oblique angles
      const p02x = Math.cos(a0) * (r0 + 26);
      const p02z = Math.sin(a0) * (r0 + 26);
      const p12x = Math.cos(a1) * (r1 + 26);
      const p12z = Math.sin(a1) * (r1 + 26);
      c0.copy(foot).multiplyScalar(0.82);
      positions.push(p01x, h0, p01z, p11x, h1, p11z, p12x, baseY - 12, p12z);
      colors.push(c1.r, c1.g, c1.b, c2.r, c2.g, c2.b, c0.r, c0.g, c0.b);
      positions.push(p01x, h0, p01z, p12x, baseY - 12, p12z, p02x, baseY - 12, p02z);
      colors.push(c1.r, c1.g, c1.b, c0.r, c0.g, c0.b, c0.r, c0.g, c0.b);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      fog: true,
      dithering: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  private buildSpireSilhouettes(): void {
    const builder = new MeshBuilder();
    const spires = [
      { x: -38, z: -152, h: 54, r: 10, seed: 91 },
      { x: 47, z: -168, h: 68, r: 13, seed: 33 },
      { x: 136, z: -92, h: 46, r: 9, seed: 12 },
      { x: -146, z: -36, h: 58, r: 12, seed: 54 },
      { x: 151, z: 46, h: 41, r: 11, seed: 66 },
      { x: -108, z: 130, h: 34, r: 8, seed: 72 },
    ];
    for (const s of spires) {
      const lower = rockGeometry(s.seed, 0, 0.4);
      builder.add(lower, PAL.mountainNear, {
        matrix: trs(s.x, s.h * 0.2 - 8, s.z, hash1(s.seed) * TAU, 0, 0, s.r, s.h * 0.38, s.r * 0.8),
        variation: 0.12,
        bakeLight: 0.12,
        painter: (c, n, center) => {
          c.lerp(new THREE.Color(PAL.mountainMid), Math.max(0, n.x) * 0.22);
          c.multiplyScalar(0.84 + (center.y / s.h) * 0.34);
        },
      });
      const upper = rockGeometry(s.seed + 7, 0, 0.46);
      builder.add(upper, PAL.mountainNear, {
        matrix: trs(
          s.x + (hash1(s.seed + 3) - 0.5) * s.r * 0.7,
          s.h * 0.62 - 6,
          s.z + (hash1(s.seed + 9) - 0.5) * s.r * 0.7,
          0,
          0,
          (hash1(s.seed + 21) - 0.5) * 0.4,
          s.r * 0.55,
          s.h * 0.48,
          s.r * 0.46,
        ),
        variation: 0.1,
        painter: (c, n, center) => {
          c.multiplyScalar(0.8 + (center.y / s.h) * 0.45);
          c.lerp(new THREE.Color(0x9b8b92), Math.max(0, n.x) * 0.18);
        },
      });
    }
    const mesh = new THREE.Mesh(
      builder.build(),
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, dithering: true }),
    );
    this.group.add(mesh);
  }

  private buildFloatingIslands(): void {
    const specs = [
      { x: -168, y: 83, z: -142, r: 24, seed: 12, variant: 0 },
      { x: 150, y: 96, z: -58, r: 20, seed: 44, variant: 1 },
      { x: 52, y: 120, z: -236, r: 35, seed: 81, variant: 2 },
    ];
    for (const s of specs) {
      const group = new THREE.Group();
      group.position.set(s.x, s.y, s.z);
      group.rotation.y = hash1(s.seed) * TAU;

      const builder = new MeshBuilder();
      this.buildIslandBody(builder, s.r, s.seed, s.variant);
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.95,
        metalness: 0,
        dithering: true,
      });
      const mesh = new THREE.Mesh(builder.build(), mat);
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      group.add(mesh);

      const fall = this.makeIslandFall(s.r * 0.42, s.r * 1.9, s.variant === 1 ? 18 : 30);
      fall.position.set(s.r * 0.52, -1.2, -s.r * 0.1);
      fall.rotation.y = 0.4;
      group.add(fall);

      const mist = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: mistTexture(256),
          color: 0xfff0dd,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
      );
      mist.position.set(0, -s.r * 1.2, 0);
      mist.scale.set(s.r * 3.4, s.r * 1.25, 1);
      group.add(mist);

      this.group.add(group);
      this.islands.push({
        group,
        baseY: s.y,
        phase: hash1(s.seed + 4) * TAU,
        spin: (hash1(s.seed + 10) - 0.5) * 0.006,
      });
    }
  }

  private buildIslandBody(builder: MeshBuilder, radius: number, seed: number, variant: number): void {
    const rnd = mulberry32(seed * 13 + 7);
    const grass = new THREE.Color(PAL.grassMid);
    const grassLight = new THREE.Color(PAL.grassLight);
    const grassGold = new THREE.Color(PAL.grassGold);
    const leaf = new THREE.Color(PAL.leafDeep);
    const leafLight = new THREE.Color(PAL.leafGreen);

    // Turf cap.
    const cap = new THREE.CylinderGeometry(radius * 0.9, radius, 3.4, 12, 1);
    builder.add(cap, PAL.grassMid, {
      matrix: trs(0, -1.7, 0, 0, 0, 0, 1, 1, 1),
      variation: 0.14,
      painter: (c, n, center) => {
        if (n.y > 0.5) c.lerp(grassLight, 0.4 + hash1(center.x * 3 + center.z) * 0.3);
        else c.lerp(grass, 0.55).lerp(new THREE.Color(PAL.mossDeep), 0.25);
      },
    });
    const crown = new THREE.IcosahedronGeometry(radius * 0.8, 1);
    builder.add(crown, PAL.grassGold, {
      matrix: trs(0, -radius * 0.08, 0, hash1(seed) * TAU, 0, 0, 1, 0.22, 1),
      variation: 0.16,
      painter: (c, n, center) => {
        c.lerp(grassGold, Math.max(0, n.y) * 0.35).lerp(grass, 0.2 + hash1(center.x) * 0.2);
      },
    });

    // Hanging rock keel and shards.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + rnd() * 0.5;
      const rr = radius * (0.18 + rnd() * 0.42);
      const h = radius * (0.7 + rnd() * 0.9);
      builder.add(rockGeometry(seed + i * 4, 1, 0.36), PAL.cliff, {
        matrix: trs(
          Math.cos(a) * rr,
          -2.5 - h * 0.36,
          Math.sin(a) * rr,
          rnd() * TAU,
          (rnd() - 0.5) * 0.18,
          (rnd() - 0.5) * 0.18,
          radius * (0.2 + rnd() * 0.18),
          h * 0.6,
          radius * (0.2 + rnd() * 0.18),
        ),
        variation: 0.14,
        painter: (c, n) => {
          c.lerp(new THREE.Color(PAL.cliffLight), Math.max(0, n.x) * 0.24);
        },
      });
    }

    // Rim boulders.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      builder.add(rockGeometry(seed + 99 + i, 0, 0.42), PAL.stone, {
        matrix: trs(
          Math.cos(a) * radius * 0.88,
          0.3,
          Math.sin(a) * radius * 0.88,
          rnd() * TAU,
          0,
          0,
          radius * (0.08 + rnd() * 0.08),
          radius * (0.08 + rnd() * 0.12),
          radius * (0.08 + rnd() * 0.08),
        ),
        variation: 0.12,
      });
    }

    // A handful of miniature trees.
    const treeCount = variant === 0 ? 4 : 3;
    for (let i = 0; i < treeCount; i++) {
      const a = rnd() * TAU;
      const d = radius * (0.2 + rnd() * 0.5);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const height = radius * (0.35 + rnd() * 0.3);
      builder.add(new THREE.CylinderGeometry(radius * 0.014, radius * 0.026, height, 5, 1), PAL.barkDeep, {
        matrix: trs(x, height * 0.5, z, 0, 0, 0.03),
        variation: 0.1,
      });
      const blob = new THREE.IcosahedronGeometry(height * 0.34, 1);
      builder.add(blob, PAL.leafGreen, {
        matrix: trs(x, height + height * 0.12, z, rnd() * TAU, 0, 0, 1, 0.8, 1),
        variation: 0.2,
        painter: (c, n) => {
          c.lerp(leafLight, Math.max(0, n.y) * 0.35).lerp(leaf, Math.max(0, -n.y) * 0.3);
        },
      });
    }

    if (variant === 1) {
      // A needle of pale stone.
      builder.add(
        new THREE.ConeGeometry(radius * 0.09, radius * 0.9, 5, 3),
        PAL.stoneLight,
        { matrix: trs(-radius * 0.22, radius * 0.35, radius * 0.15, 0.1, 0, 0), variation: 0.09 },
      );
    } else if (variant === 2) {
      // Broken halo ring, just a pale crescent in the sky.
      builder.add(new THREE.TorusGeometry(radius * 0.32, radius * 0.025, 4, 18, Math.PI * 1.2), PAL.stone, {
        matrix: trs(0, radius * 0.15, 0, 0.5, Math.PI / 2, 0),
        variation: 0.08,
      });
    }
  }

  private makeIslandFall(width: number, height: number, segments: number): THREE.Mesh {
    const positions: number[] = [];
    const colors: number[] = [];
    const w = width * 0.5;
    for (let i = 0; i < segments; i++) {
      const f0 = i / segments;
      const f1 = (i + 1) / segments;
      const x0 = Math.sin(f0 * 2.0) * w * 0.4;
      const x1 = Math.sin(f1 * 2.0) * w * 0.4;
      const y0 = -f0 * height;
      const y1 = -f1 * height;
      positions.push(-w + x0, y0, 0, w + x0, y0, 0, -w * 0.8 + x1, y1, 0);
      positions.push(w + x0, y0, 0, w * 0.8 + x1, y1, 0, -w * 0.8 + x1, y1, 0);
      const cTop = new THREE.Color(PAL.waterShallow);
      const cBot = new THREE.Color(0x9bded8);
      for (let k = 0; k < 6; k++) {
        const f = k < 2 || k === 3 ? f0 : f1;
        const c = cTop.clone().lerp(cBot, f);
        colors.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const m = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    return new THREE.Mesh(g, m);
  }

  private buildBirds(): THREE.InstancedMesh {
    const positions: number[] = [];
    const wing = 0.62;
    // Two slender wings with a tiny body notch.
    positions.push(0, 0.03, 0.12, -wing, 0.16, -0.14, -0.16, 0.02, -0.1);
    positions.push(0, 0.03, 0.12, 0.16, 0.02, -0.1, wing, 0.16, -0.14);
    positions.push(0, 0.03, 0.12, -0.1, 0.02, 0.02, 0.1, 0.02, 0.02);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x2d3144,
      side: THREE.DoubleSide,
      fog: true,
    });
    const flocks = [
      { cx: -106, cy: 58, cz: -118, radius: 34, speed: 0.028 },
      { cx: 94, cy: 47, cz: -74, radius: 26, speed: -0.036 },
      { cx: 16, cy: 74, cz: -188, radius: 44, speed: 0.02 },
    ];
    for (let f = 0; f < flocks.length; f++) {
      const flock = flocks[f];
      for (let i = 0; i < 7; i++) {
        this.birds.push({
          flock: f,
          angle: (i / 7) * TAU + hash1(i * 31 + f) * 0.4,
          radius: flock.radius * (0.55 + hash1(i + 90 + f) * 0.75),
          height: (hash1(i + 45 + f) - 0.5) * 8,
          speed: flock.speed,
          phase: hash1(i + 77 + f) * TAU,
          scale: 0.8 + hash1(i + 12 + f) * 0.6,
        });
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, this.birds.length);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Park the flock centers once; update composes around them.
    const centers = flocks;
    this.flockCenters = centers;
    return mesh;
  }

  private flockCenters: Array<{ cx: number; cy: number; cz: number; radius: number; speed: number }> = [];

  update(elapsed: number, focus: THREE.Vector3): void {
    this.follow.position.x = focus.x;
    this.follow.position.z = focus.z;
    this.domeMaterial.uniforms.uTime.value = elapsed;

    for (const layer of this.cloudLayers) {
      layer.group.rotation.y = layer.speed * elapsed;
    }

    for (const island of this.islands) {
      island.group.position.y = island.baseY + Math.sin(elapsed * 0.07 + island.phase) * 1.7;
      island.group.rotation.y += island.spin * 0.016;
    }

    // Birds — deterministic circular glides with a small wingbeat.
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const flock = this.flockCenters[b.flock];
      const angle = b.angle + elapsed * b.speed;
      const wobble = Math.sin(elapsed * 0.13 + b.phase) * 7;
      const x = flock.cx + Math.cos(angle) * (flock.radius + b.radius * 0.4) + wobble;
      const z = flock.cz + Math.sin(angle) * (flock.radius * 0.62 + b.radius * 0.25);
      const y = flock.cy + b.height + Math.sin(elapsed * 0.4 + b.phase) * 1.4;
      const flap = 0.45 + Math.abs(Math.sin(elapsed * 3.1 + b.phase)) * 1.15;
      this.birdDummy.position.set(x, y, z);
      this.birdDummy.rotation.set(0, -angle + Math.PI * 0.5, Math.sin(elapsed * 1.2 + b.phase) * 0.08);
      this.birdDummy.scale.set(b.scale, b.scale * flap, b.scale);
      this.birdDummy.updateMatrix();
      this.birdMesh.setMatrixAt(i, this.birdDummy.matrix);
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;
  }
}
