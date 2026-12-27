import * as THREE from 'three';
import { PAL } from './palette';
import { SHRINE_POS, type Terrain } from './Terrain';
import {
  MeshBuilder,
  archBlockGeometry,
  drumGeometry,
  wornRock,
  spiralPoints,
  taperedLimbGeometry,
  trs,
  tubeFromPoints,
} from './geometry';
import { createGoldMaterial, createStoneMaterial } from './materials';
import { seatFoot } from './softShade';
import { ClothBatch } from './cloth';
import { clamp, damp, hash1, hash3, mulberry32, smoothstep, TAU } from './noise';
import { beamTexture, glowTexture } from './textures';

export type ShrineId = 'verdant' | 'tide' | 'sun';

interface ShrineSpec {
  id: ShrineId;
  x: number;
  z: number;
  yaw: number;
  color: number;
  colorLight: number;
  colorDeep: number;
  crystalY: number;
}

const SPECS: ShrineSpec[] = [
  {
    id: 'verdant',
    x: SHRINE_POS.verdant.x,
    z: SHRINE_POS.verdant.z,
    yaw: 0,
    color: 0x5fd0ac,
    colorLight: PAL.aether,
    colorDeep: 0x2b8e80,
    crystalY: 3.15,
  },
  {
    id: 'tide',
    x: SHRINE_POS.tide.x,
    z: SHRINE_POS.tide.z,
    yaw: -1.25,
    color: 0x55cbd0,
    colorLight: PAL.waterShallow,
    colorDeep: PAL.waterDeep,
    crystalY: 4.35,
  },
  {
    id: 'sun',
    x: SHRINE_POS.sun.x,
    z: SHRINE_POS.sun.z,
    yaw: 0.15,
    color: 0xe8aa4b,
    colorLight: PAL.goldBright,
    colorDeep: 0xb16229,
    crystalY: 3.75,
  },
];

interface ShrineState {
  spec: ShrineSpec;
  base: THREE.Matrix4;
  groundY: number;
  crystalGroup: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMaterial: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  runeMesh: THREE.Mesh;
  runeMaterial: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  light: THREE.PointLight;
  beamSprite: THREE.Sprite;
  beamMaterial: THREE.SpriteMaterial;
  glow: number;
  target: number;
  phase: number;
  tinyRunes: THREE.Sprite[]; // unused visual decals? kept for future; empty
}

interface CandleAnchor {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
}

const SHRINE_ORDER: ShrineId[] = ['verdant', 'tide', 'sun'];

const CANDLE_VERDANT = 0xffd889;
const CANDLE_TIDE = 0x9ff1e0;
const CANDLE_SUN = 0xffb45f;

export class Shrines {
  readonly group = new THREE.Group();
  private readonly terrain: Terrain;
  private readonly states: Record<ShrineId, ShrineState> = {} as Record<ShrineId, ShrineState>;

  get lights(): THREE.PointLight[] {
    return SHRINE_ORDER.map((id) => this.states[id].light);
  }
  /** Solid parts become static collision hulls (#5). */
  private readonly stone = new MeshBuilder({ solids: 0.3 });
  private readonly gold = new MeshBuilder();
  private readonly cloth = new ClothBatch();
  private readonly moteUniforms: Record<string, THREE.IUniform>;
  private readonly beamTexture: THREE.Texture;
  private readonly candleUniforms: Record<string, THREE.IUniform>;
  private readonly waterUniforms: Record<string, THREE.IUniform>;
  private readonly moteMaterial: THREE.ShaderMaterial;
  private readonly candleMaterial: THREE.ShaderMaterial;
  private readonly orbitMaterial: THREE.MeshStandardMaterial;
  private readonly candles: CandleAnchor[] = [];
  private readonly litVec = new THREE.Vector3(0, 0, 0);

  constructor(terrain: Terrain, renderer: THREE.WebGLRenderer) {
    this.terrain = terrain;
    this.group.name = 'HaloShrines';
    const db = renderer.getDrawingBufferSize(new THREE.Vector2());
    const pixelScale = Math.max(600, db.y);
    this.beamTexture = beamTexture(128, 512);

    this.orbitMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.74,
      emissive: new THREE.Color(PAL.gold),
      emissiveIntensity: 0.22,
      dithering: true,
    });

    for (const spec of SPECS) {
      this.buildShrine(spec);
    }

    const stoneMesh = new THREE.Mesh(this.stone.build(), createStoneMaterial());
    seatFoot(stoneMesh.geometry, null, (x, z) => this.terrain.heightAt(x, z));
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    this.group.add(stoneMesh);

    const goldMesh = new THREE.Mesh(this.gold.build(), createGoldMaterial(0.3));
    goldMesh.castShadow = false;
    goldMesh.receiveShadow = true;
    this.group.add(goldMesh);

    this.group.add(this.cloth.build());

    const motes = this.buildMotes(pixelScale);
    this.moteMaterial = motes.material;
    this.moteUniforms = motes.material.uniforms;
    this.group.add(motes.mesh);

    const candleCloud = this.buildCandles(pixelScale);
    this.candleMaterial = candleCloud.material;
    this.candleUniforms = candleCloud.material.uniforms;
    this.group.add(candleCloud.mesh);

    // A single animated pool beneath the Tide shrine.
    const tide = this.states.tide;
    this.waterUniforms = {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(PAL.waterDeep) },
      uColorB: { value: new THREE.Color(PAL.waterShallow) },
    };
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float rings = sin(r * 18.0 - uTime * 1.8) * 0.5 + 0.5;
          float glint = pow(smoothstep(0.55, 1.0, sin(p.x * 22.0 + uTime) * cos(p.y * 19.0 - uTime * 0.7) * 0.5 + 0.5), 6.0);
          vec3 col = mix(uColorA, uColorB, 0.45 + rings * 0.18);
          col += uColorB * glint * 0.5;
          float alpha = 0.72 * (1.0 - smoothstep(0.84, 1.0, r));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    const waterGeo = new THREE.CircleGeometry(1.72, 40);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(tide.spec.x, tide.groundY + 0.7, tide.spec.z);
    water.renderOrder = 2;
    this.group.add(water);
  }

  /* ---------------------------------------------------------------- */

  private addStone(
    base: THREE.Matrix4,
    geo: THREE.BufferGeometry,
    color: number,
    local: THREE.Matrix4,
    variation = 0.09,
  ): void {
    this.stone.add(geo, color, {
      matrix: base.clone().multiply(local),
      variation,
      bakeLight: 0.05,
      painter: (c, n, center, rnd) => {
        const up = Math.max(0, n.y);
        const moss = smoothstep(0.24, 0.9, up * 0.75 + hash3(center.x, center.y, center.z, 4) * 0.42);
        c.lerp(new THREE.Color(PAL.moss), moss * 0.3);
        c.lerp(new THREE.Color(PAL.stoneWarm), (rnd - 0.5) * 0.06);
      },
    });
  }

  private addGold(
    base: THREE.Matrix4,
    geo: THREE.BufferGeometry,
    color: number,
    local: THREE.Matrix4,
    variation = 0.08,
  ): void {
    this.gold.add(geo, color, {
      matrix: base.clone().multiply(local),
      variation,
      bakeLight: 0.06,
    });
  }

  private buildShrine(spec: ShrineSpec): void {
    const y = this.terrain.heightAt(spec.x, spec.z);
    const base = trs(spec.x, y, spec.z, spec.yaw);
    const phase = hash1(spec.x * 3 + spec.z * 7) * TAU;
    const state = {
      spec,
      base,
      groundY: y,
      glow: 0,
      target: 0,
      phase,
      tinyRunes: [],
    } as unknown as ShrineState;

    if (spec.id === 'verdant') this.buildVerdant(state);
    else if (spec.id === 'tide') this.buildTide(state);
    else this.buildSun(state);

    const crystalGeo = this.makeCrystal(spec);
    const crystalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.16,
      metalness: 0.12,
      emissive: new THREE.Color(spec.color),
      emissiveIntensity: 0.035,
      transparent: true,
      opacity: 0.96,
      dithering: true,
    });
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.castShadow = false;
    crystal.receiveShadow = false;
    const crystalScale = spec.id === 'sun' ? 1.75 : spec.id === 'tide' ? 1.62 : 1.5;
    crystal.scale.setScalar(crystalScale);
    const crystalGroup = new THREE.Group();
    crystalGroup.position.set(spec.x, y + spec.crystalY, spec.z);
    crystalGroup.add(crystal);

    const ringGeo = this.makeOrbitRings(spec.id);
    const ringMesh = new THREE.Mesh(ringGeo, this.orbitMaterial);
    ringMesh.castShadow = false;
    ringMesh.receiveShadow = false;
    ringMesh.scale.setScalar(1.62);
    crystalGroup.add(ringMesh);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(128, 0.2),
        color: spec.colorLight,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    );
    halo.scale.set(4.0, 4.0, 1);
    crystalGroup.add(halo);

    const light = new THREE.PointLight(spec.colorLight, 0, 18, 2);
    light.position.set(0, 0, 0);
    crystalGroup.add(light);

    const runeGeo = this.makeRunes(spec, base, y);
    const runeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.56,
      roughness: 0.3,
      emissive: new THREE.Color(spec.colorLight),
      emissiveIntensity: 0.04,
      dithering: true,
    });
    const runeMesh = new THREE.Mesh(runeGeo, runeMat);
    runeMesh.position.set(spec.x, y, spec.z);
    runeMesh.rotation.y = spec.yaw;
    runeMesh.receiveShadow = false;
    this.group.add(runeMesh);
    this.group.add(crystalGroup);

    state.crystalGroup = crystalGroup;
    state.crystalMesh = crystal;
    state.crystalMaterial = crystalMat;
    state.ringMesh = ringMesh;
    state.runeMesh = runeMesh;
    state.runeMaterial = runeMat;
    state.halo = halo;
    state.light = light;
    const beamMat = new THREE.SpriteMaterial({
      map: this.beamTexture,
      color: spec.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: false,
    });
    const beamSprite = new THREE.Sprite(beamMat);
    beamSprite.position.set(0, 17.0, 0);
    beamSprite.scale.set(3.4, 34, 1);
    beamSprite.renderOrder = 6;
    crystalGroup.add(beamSprite);
    state.beamSprite = beamSprite;
    state.beamMaterial = beamMat;
    this.states[spec.id] = state;

    this.addShrineRibbons(state);
  }

  /* ---------------------------------------------------------------- */
  /* Verdant                                                           */
  /* ---------------------------------------------------------------- */

  private buildVerdant(s: ShrineState): void {
    const b = s.base;
    this.addStone(b, new THREE.CylinderGeometry(3.7, 3.95, 0.3, 24, 1), PAL.stone, trs(0, 0.1, 0), 0.1);
    this.addStone(b, new THREE.CylinderGeometry(3.2, 3.5, 0.24, 24, 1), PAL.stoneWarm, trs(0, 0.25, 0), 0.08);
    this.addStone(b, new THREE.CylinderGeometry(2.9, 3.05, 0.16, 24, 1), PAL.mossDeep, trs(0, 0.4, 0), 0.12);
    this.addStone(b, new THREE.CylinderGeometry(1.3, 1.55, 0.45, 12, 1), PAL.stoneLight, trs(0, 0.58, 0), 0.08);

    // Three asymmetric standing stones on the western arc.
    const stones = [
      { a: 2.0, r: 3.15, h: 3.75, seed: 1201 },
      { a: 2.85, r: 3.25, h: 4.55, seed: 1207 },
      { a: 3.85, r: 3.05, h: 3.35, seed: 1213 },
    ];
    for (const st of stones) {
      const x = Math.cos(st.a) * st.r;
      const z = Math.sin(st.a) * st.r;
      const geo = wornRock(st.seed, 1, 0.26);
      this.addStone(
        b,
        geo,
        PAL.stoneWarm,
        trs(x, st.h * 0.49 + 0.32, z, -st.a + 0.4, Math.sin(st.a) * 0.06, Math.cos(st.a) * 0.05, 0.56, st.h * 0.53, 0.47),
        0.13,
      );
      this.addGold(b, new THREE.TorusGeometry(0.32, 0.035, 4, 18), PAL.gold, trs(x * 0.94, st.h * 0.68, z * 0.94, -st.a + Math.PI / 2, 0.3, 0), 0.06);
    }
    // A stone cradle under the crystal.
    this.addStone(b, new THREE.TorusGeometry(1.25, 0.17, 4, 16, Math.PI * 1.2), PAL.stoneLight, trs(0, 1.0, 0, 0.7, Math.PI / 2, 0), 0.08);
    this.addGold(b, new THREE.TorusGeometry(1.02, 0.03, 3, 22, Math.PI * 1.25), PAL.goldDeep, trs(0, 1.13, 0, 0.7, Math.PI / 2, 0), 0.06);

    // Mossy offering table with fruit and a bronze bowl.
    this.addStone(b, new THREE.BoxGeometry(1.7, 0.65, 0.9), PAL.stone, trs(1.35, 0.57, 0.9, 0.55), 0.1);
    const bowlProfile = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.3, 0.02),
      new THREE.Vector2(0.4, 0.14),
      new THREE.Vector2(0.34, 0.19),
      new THREE.Vector2(0.02, 0.12),
    ];
    this.addGold(b, new THREE.LatheGeometry(bowlProfile, 10), PAL.goldDeep, trs(1.35, 0.93, 0.9), 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.addGold(b, new THREE.SphereGeometry(0.075, 5, 4), i % 2 ? PAL.leafGold : PAL.goldBright, trs(1.35 + Math.cos(a) * 0.17, 1.0, 0.9 + Math.sin(a) * 0.12), 0.12);
    }
    // Fallen petals and two candles.
    this.addStone(b, new THREE.CylinderGeometry(0.09, 0.1, 0.42, 5), PAL.ivory, trs(-1.25, 0.67, 1.0), 0.05);
    this.addStone(b, new THREE.CylinderGeometry(0.08, 0.09, 0.36, 5), PAL.ivory, trs(-1.65, 0.63, 0.5), 0.05);
    this.candles.push(
      { x: this.localPoint(s, -1.25, 0.98, 1.0).x, y: this.localPoint(s, -1.25, 0.98, 1.0).y, z: this.localPoint(s, -1.25, 0.98, 1.0).z, color: new THREE.Color(CANDLE_VERDANT) },
      { x: this.localPoint(s, -1.65, 0.9, 0.5).x, y: this.localPoint(s, -1.65, 0.9, 0.5).y, z: this.localPoint(s, -1.65, 0.9, 0.5).z, color: new THREE.Color(CANDLE_VERDANT) },
    );

    // Small blossom shrine stones scattered outside the plinth.
    const rnd = mulberry32(1881);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const r = 4.2 + rnd() * 2.6;
      const x = s.spec.x + Math.cos(a) * r;
      const z = s.spec.z + Math.sin(a) * r;
      this.addStone(
        trs(s.spec.x, s.groundY, s.spec.z, 0),
        wornRock(1300 + i, 0, 0.4),
        PAL.stone,
        trs(Math.cos(a) * r, this.terrain.heightAt(x, z) - s.groundY + 0.15, Math.sin(a) * r, rnd() * TAU, 0, 0, 0.3 + rnd() * 0.35, 0.15 + rnd() * 0.2, 0.25 + rnd() * 0.3),
        0.12,
      );
    }
  }

  private localPoint(s: ShrineState, x: number, y: number, z: number): THREE.Vector3 {
    const v = new THREE.Vector3(x, y, z);
    v.applyMatrix4(s.base);
    return v;
  }

  /* ---------------------------------------------------------------- */
  /* Tide                                                              */
  /* ---------------------------------------------------------------- */

  private buildTide(s: ShrineState): void {
    const b = s.base;
    this.addStone(b, new THREE.CylinderGeometry(3.75, 3.95, 0.28, 26, 1), PAL.stone, trs(0, 0.1, 0), 0.1);
    this.addStone(b, new THREE.CylinderGeometry(3.25, 3.5, 0.28, 26, 1), PAL.stoneWarm, trs(0, 0.3, 0), 0.09);
    this.addStone(b, new THREE.CylinderGeometry(2.55, 2.72, 0.22, 22, 1), PAL.stoneLight, trs(0, 0.5, 0), 0.08);
    this.addStone(b, new THREE.CylinderGeometry(2.05, 2.22, 0.16, 20, 1), PAL.stoneShadow, trs(0, 0.34, 0), 0.08);

    // Tall wave-fins rising behind the tidal mirror.
    const fins = [
      { x: -1.8, z: -2.25, h: 2.25, yaw: 0.16, sx: 0.9, rz: -0.08, seed: 1401, color: PAL.stone },
      { x: -0.1, z: -2.78, h: 2.95, yaw: 0.05, sx: 1.02, rz: 0.03, seed: 1407, color: PAL.stoneShadow },
      { x: 1.6, z: -2.15, h: 2.45, yaw: -0.15, sx: 0.82, rz: 0.1, seed: 1413, color: PAL.stoneWarm },
    ];
    for (const f of fins) {
      this.addStone(
        b,
        wornRock(f.seed, 1, 0.22),
        f.color,
        trs(f.x, 0.45 + f.h * 0.54, f.z, f.yaw, 0.02, f.rz, f.sx, f.h * 0.55, 0.32),
        0.12,
      );
      this.addGold(b, new THREE.TorusGeometry(0.24, 0.03, 3, 16, Math.PI * 1.35), PAL.goldDeep, trs(f.x, 0.9 + f.h * 0.48, f.z + 0.32, f.yaw, 0.2, 0), 0.05);
    }
    this.addGold(b, new THREE.TorusGeometry(1.05, 0.04, 3, 28, Math.PI * 1.2), PAL.gold, trs(0, 1.9, -2.74, 0.2, 0.05, 0.1), 0.05);
    this.addGold(b, new THREE.TorusGeometry(1.35, 0.035, 3, 30, Math.PI * 1.05), PAL.goldBright, trs(0.15, 3.3, -1.9, 0.1, 0.15, 0.2), 0.05);

    // A ring of irregular wet rim stones, so the mirror is held by the wild
    // shore rather than a clean bathtub lip.
    const rimStone = new THREE.Color(PAL.stone);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU + 0.2;
      const r = 2.32;
      this.addStone(
        b,
        wornRock(1450 + i, 0, 0.42),
        i % 3 === 0 ? PAL.stoneLight : i % 3 === 1 ? PAL.stoneWarm : PAL.stone,
        trs(Math.cos(a) * r, 0.58, Math.sin(a) * r, a + hash1(i) * 0.5, 0.04, 0.02, 0.45 + hash1(i + 4) * 0.22, 0.24 + hash1(i + 8) * 0.18, 0.34 + hash1(i + 2) * 0.2),
        0.12,
      );
    }
    void rimStone;

    // Low wave-carved stones around the front.
    for (const a of [0.35, 0.95, 5.3, 5.9]) {
      this.addStone(
        b,
        new THREE.BoxGeometry(0.75, 0.7, 1.35),
        PAL.stone,
        trs(Math.cos(a) * 2.8, 0.65, Math.sin(a) * 2.8, -a, 0.1, 0.04),
        0.1,
      );
    }

    // Offerings: shells and pearls.
    this.addStone(b, new THREE.SphereGeometry(0.4, 7, 5), PAL.stoneLight, trs(1.85, 0.64, 0.8, 0.3, 0, 0, 1.35, 0.3, 1), 0.08);
    this.addStone(b, new THREE.SphereGeometry(0.3, 7, 5), PAL.stoneWarm, trs(2.05, 0.64, -0.2, 2.1, 0, 0, 1.2, 0.28, 0.9), 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.addGold(b, new THREE.SphereGeometry(0.055, 5, 4), i % 2 ? PAL.aether : PAL.ivory, trs(1.95 + Math.cos(a) * 0.3, 0.78, 0.3 + Math.sin(a) * 0.3), 0.09);
    }
    // A little stone basin edge, candle.
    this.addStone(b, new THREE.CylinderGeometry(0.18, 0.3, 0.42, 7), PAL.stoneWarm, trs(-1.95, 0.52, 1.0), 0.08);
    this.addStone(b, new THREE.CylinderGeometry(0.07, 0.085, 0.3, 5), PAL.ivory, trs(-1.95, 0.98, 1.0), 0.04);
    const p = this.localPoint(s, -1.95, 1.17, 1.0);
    this.candles.push({ x: p.x, y: p.y, z: p.z, color: new THREE.Color(CANDLE_TIDE) });

    // Scattered wet pebbles around the pool, in world space.
    const rnd = mulberry32(2101);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * TAU;
      const r = 4.4 + rnd() * 2.4;
      const x = s.spec.x + Math.cos(a) * r;
      const z = s.spec.z + Math.sin(a) * r;
      this.addStone(
        b,
        wornRock(1500 + i, 0, 0.45),
        PAL.stoneShadow,
        trs(Math.cos(a) * r, this.terrain.heightAt(x, z) - s.groundY + 0.2, Math.sin(a) * r, rnd() * TAU, 0, 0, 0.22 + rnd() * 0.4, 0.14 + rnd() * 0.2, 0.25 + rnd() * 0.3),
        0.12,
      );
    }
  }

  /* ---------------------------------------------------------------- */
  /* Sun                                                               */
  /* ---------------------------------------------------------------- */

  private buildSun(s: ShrineState): void {
    const b = s.base;
    this.addStone(b, new THREE.CylinderGeometry(4.0, 4.25, 0.24, 26, 1), PAL.stone, trs(0, 0.1, 0), 0.1);
    this.addStone(b, new THREE.CylinderGeometry(3.45, 3.7, 0.26, 26, 1), PAL.stoneWarm, trs(0, 0.3, 0), 0.09);
    this.addStone(b, new THREE.CylinderGeometry(2.85, 3.05, 0.26, 26, 1), PAL.stoneLight, trs(0, 0.52, 0), 0.08);
    this.addStone(b, new THREE.CylinderGeometry(2.1, 2.25, 0.2, 20, 1), PAL.stone, trs(0, 0.7, 0), 0.07);

    // Four stylised sun columns, two broken.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.28;
      const x = Math.cos(a) * 3.15;
      const z = Math.sin(a) * 3.15;
      const h = i === 1 ? 2.2 : 3.15 + (i === 3 ? 0.75 : 0);
      let acc = 0.78;
      const drums = i === 1 ? 2 : 4;
      for (let k = 0; k < drums; k++) {
        this.addStone(b, drumGeometry(0.35, 0.62, 1600 + i * 10 + k, 10, i === 1 && k === drums - 1), PAL.stoneWarm, trs(x, acc, z, a + k * 0.22, 0.015, 0.01), 0.1);
        acc += 0.62;
      }
      if (i !== 1) {
        this.addStone(b, new THREE.BoxGeometry(0.9, 0.16, 0.9), PAL.stoneLight, trs(x, acc + 0.06, z, a), 0.07);
      }
      this.addGold(b, new THREE.TorusGeometry(0.22, 0.025, 3, 14), PAL.goldDeep, trs(x, 1.55, z, a), 0.06);
    }

    // A cracked sun-disc glyph set into the top step, and a central altar.
    this.addStone(b, new THREE.CylinderGeometry(1.15, 1.3, 0.35, 16, 1), PAL.stoneWarm, trs(0, 0.92, 0), 0.08);
    this.addGold(b, new THREE.TorusGeometry(1.45, 0.045, 4, 40), PAL.goldDeep, trs(0, 0.82, 0, 0, Math.PI / 2, 0), 0.06);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      this.addGold(
        b,
        new THREE.BoxGeometry(0.055, 0.018, 0.55 + (i % 3) * 0.14),
        PAL.gold,
        trs(Math.cos(a) * 2.25, 0.83, Math.sin(a) * 2.25, a),
        0.08,
      );
    }

    // Braziers at the cardinal points.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.9;
      const x = Math.cos(a) * 3.35;
      const z = Math.sin(a) * 3.35;
      this.addStone(b, new THREE.CylinderGeometry(0.3, 0.5, 0.72, 7), PAL.stoneShadow, trs(x, 0.92, z), 0.09);
      const profile = [
        new THREE.Vector2(0.02, 0),
        new THREE.Vector2(0.22, 0.02),
        new THREE.Vector2(0.4, 0.16),
        new THREE.Vector2(0.36, 0.24),
        new THREE.Vector2(0.02, 0.16),
      ];
      this.addGold(b, new THREE.LatheGeometry(profile, 8), PAL.goldDeep, trs(x, 1.26, z), 0.08);
      this.addGold(b, new THREE.SphereGeometry(0.17, 6, 4), PAL.ember, trs(x, 1.44, z), 0.08);
      const p = this.localPoint(s, x, 1.55, z);
      this.candles.push({ x: p.x, y: p.y, z: p.z, color: new THREE.Color(CANDLE_SUN) });
    }

    // Offerings: a broken crown and coins.
    this.addGold(b, new THREE.TorusGeometry(0.38, 0.055, 4, 16, Math.PI * 1.25), PAL.gold, trs(-1.55, 0.98, 1.55, 0.5, 0.3, 0.2), 0.08);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      this.addGold(b, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 6), PAL.goldBright, trs(-1.55 + Math.cos(a) * 0.55, 0.91, 1.55 + Math.sin(a) * 0.55, 0, 0, 0.15), 0.1);
    }
    this.addStone(b, new THREE.CylinderGeometry(0.3, 0.35, 0.28, 8), PAL.stoneLight, trs(-1.55, 0.86, 1.55), 0.08);

    // Fallen fragments.
    const rnd = mulberry32(2401);
    for (let i = 0; i < 11; i++) {
      const a = rnd() * TAU;
      const r = 4.4 + rnd() * 3.2;
      const x = s.spec.x + Math.cos(a) * r;
      const z = s.spec.z + Math.sin(a) * r;
      this.addStone(
        b,
        wornRock(1700 + i, 0, 0.42),
        PAL.stone,
        trs(Math.cos(a) * r, this.terrain.heightAt(x, z) - s.groundY + 0.14, Math.sin(a) * r, rnd() * TAU, 0, 0.4, 0.3 + rnd() * 0.4, 0.16 + rnd() * 0.2, 0.25 + rnd() * 0.35),
        0.12,
      );
    }
  }

  /* ---------------------------------------------------------------- */
  /* Crystal / runes / ribbons                                          */
  /* ---------------------------------------------------------------- */

  private makeCrystal(spec: ShrineSpec): THREE.BufferGeometry {
    const b = new MeshBuilder();
    const shards: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rx: number; ry: number; rz: number; color: number }> = [];
    if (spec.id === 'verdant') {
      shards.push({ x: 0, y: 0.15, z: 0, sx: 0.32, sy: 0.95, sz: 0.3, rx: 0.1, ry: 0.4, rz: 0.08, color: spec.colorLight });
      shards.push({ x: -0.45, y: -0.05, z: 0.2, sx: 0.2, sy: 0.6, sz: 0.18, rx: -0.35, ry: 0.8, rz: -0.25, color: spec.color });
      shards.push({ x: 0.42, y: -0.18, z: -0.14, sx: 0.15, sy: 0.52, sz: 0.14, rx: 0.4, ry: 1.4, rz: 0.3, color: spec.colorDeep });
      shards.push({ x: 0.12, y: -0.45, z: 0.28, sx: 0.1, sy: 0.36, sz: 0.09, rx: 0.2, ry: 2.2, rz: 0.4, color: spec.colorLight });
    } else if (spec.id === 'tide') {
      shards.push({ x: 0, y: 0.2, z: 0, sx: 0.25, sy: 1.25, sz: 0.22, rx: 0, ry: 0.2, rz: 0.04, color: spec.colorLight });
      shards.push({ x: -0.36, y: -0.12, z: 0.14, sx: 0.17, sy: 0.76, sz: 0.15, rx: 0.2, ry: 1.0, rz: -0.25, color: spec.color });
      shards.push({ x: 0.38, y: -0.2, z: -0.1, sx: 0.13, sy: 0.55, sz: 0.12, rx: -0.2, ry: 2.0, rz: 0.3, color: spec.colorDeep });
    } else {
      shards.push({ x: 0, y: 0.26, z: 0, sx: 0.28, sy: 1.22, sz: 0.25, rx: 0.02, ry: 0.1, rz: 0.02, color: spec.colorLight });
      shards.push({ x: -0.4, y: -0.3, z: 0.12, sx: 0.11, sy: 0.42, sz: 0.1, rx: 0.2, ry: 0.8, rz: -0.5, color: spec.color });
      shards.push({ x: 0.37, y: -0.36, z: -0.08, sx: 0.1, sy: 0.38, sz: 0.1, rx: -0.25, ry: 1.4, rz: 0.5, color: spec.colorDeep });
      shards.push({ x: 0.04, y: 0.9, z: 0.04, sx: 0.09, sy: 0.36, sz: 0.08, rx: 0.1, ry: 0.6, rz: 0.1, color: PAL.goldBright });
    }
    for (let i = 0; i < shards.length; i++) {
      const shard = shards[i];
      b.add(new THREE.OctahedronGeometry(1, 0), shard.color, {
        matrix: trs(shard.x, shard.y, shard.z, shard.ry, shard.rx, shard.rz, shard.sx, shard.sy, shard.sz),
        variation: 0.1,
        painter: (c, n, _center, rnd) => {
          c.lerp(new THREE.Color(spec.colorLight), clamp(n.y * 0.5 + 0.2, 0, 1) * 0.35);
          c.lerp(new THREE.Color(spec.colorDeep), clamp(-n.y * 0.5, 0, 0.5));
          c.multiplyScalar(0.92 + rnd * 0.12);
        },
      });
    }
    return b.build();
  }

  private makeOrbitRings(id: ShrineId): THREE.BufferGeometry {
    const b = new MeshBuilder();
    const tilt = id === 'verdant' ? 0.35 : id === 'tide' ? 0.1 : 0.55;
    b.add(new THREE.TorusGeometry(0.95, 0.025, 3, 32), PAL.gold, {
      matrix: trs(0, 0, 0, 0.4, Math.PI / 2 + tilt, 0),
      variation: 0.06,
    });
    b.add(new THREE.TorusGeometry(0.72, 0.018, 3, 26, Math.PI * 1.35), PAL.goldBright, {
      matrix: trs(0, 0.1, 0, 1.3, Math.PI / 2 - 0.2, 0.3),
      variation: 0.06,
    });
    if (id === 'sun') {
      b.add(new THREE.TorusGeometry(1.2, 0.02, 3, 36, Math.PI * 0.7), PAL.goldDeep, {
        matrix: trs(0, -0.1, 0, 2.1, Math.PI / 2, 0.15),
        variation: 0.06,
      });
    }
    return b.build();
  }

  private makeRunes(spec: ShrineSpec, base: THREE.Matrix4, y: number): THREE.BufferGeometry {
    const b = new MeshBuilder();
    if (spec.id === 'verdant') {
      const points: THREE.Vector3[] = [];
      spiralPoints(points, 2.35, 2.6, 0, 72);
      b.add(tubeFromPoints(points, 0.035, 64, 3), PAL.gold, {
        matrix: trs(0, 0.56, 0),
        variation: 0.07,
      });
      // radial breaks and stone-face sigils
      for (let i = 0; i < 3; i++) {
        const a = 2.0 + i * 0.9;
        b.add(new THREE.TorusGeometry(0.3, 0.025, 3, 14), PAL.goldDeep, {
          matrix: trs(Math.cos(a) * 2.95, 2.3 + i * 0.35, Math.sin(a) * 2.95, -a, 0.35, 0),
          variation: 0.06,
        });
      }
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU + 0.2;
        b.add(new THREE.BoxGeometry(0.03, 0.2, 0.03), PAL.goldDeep, {
          matrix: trs(Math.cos(a) * 2.75, 0.58, Math.sin(a) * 2.75, -a, 0, a * 0.2),
          variation: 0.06,
        });
      }
    } else if (spec.id === 'tide') {
      for (let r = 0; r < 3; r++) {
        b.add(new THREE.TorusGeometry(0.85 + r * 0.55, 0.02, 3, 30, Math.PI * (0.7 + r * 0.2)), PAL.gold, {
          matrix: trs(0, 0.5, 0, r * 0.7, Math.PI / 2, 0),
          variation: 0.06,
        });
      }
      for (let i = 0; i < 7; i++) {
        b.add(new THREE.BoxGeometry(0.025, 0.22, 0.03), PAL.goldDeep, {
          matrix: trs(Math.cos(i * 0.9) * 2.6, 0.5, Math.sin(i * 0.9) * 2.6, -i * 0.9, 0, 0.4),
          variation: 0.06,
        });
      }
      // wave glyphs climbing the horn.
      for (let i = 0; i < 5; i++) {
        b.add(new THREE.TorusGeometry(0.2 + i * 0.02, 0.018, 3, 10, Math.PI * 0.75), PAL.gold, {
          matrix: trs(-0.65 + i * 0.1, 0.95 + i * 0.52, -2.3, 0.2, 0.3, 0.1),
          variation: 0.06,
        });
      }
    } else {
      b.add(new THREE.TorusGeometry(1.48, 0.04, 3, 42), PAL.gold, {
        matrix: trs(0, 0.82, 0, 0, Math.PI / 2, 0),
        variation: 0.06,
      });
      b.add(new THREE.TorusGeometry(1.95, 0.022, 3, 48, Math.PI * 1.6), PAL.goldDeep, {
        matrix: trs(0, 0.82, 0, 0.6, Math.PI / 2, 0),
        variation: 0.06,
      });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        b.add(
          new THREE.BoxGeometry(0.035, 0.022, 0.34 + (i % 4) * 0.1),
          i % 3 === 0 ? PAL.gold : PAL.goldDeep,
          {
            matrix: trs(Math.cos(a) * 1.72, 0.845, Math.sin(a) * 1.72, a),
            variation: 0.06,
          },
        );
      }
    }
    void base;
    void y;
    return b.build();
  }

  private addShrineRibbons(s: ShrineState): void {
    const ribbonSets: Array<{ lx: number; ly: number; lz: number; yaw: number; w: number; l: number; top: number; bottom: number; phase: number }> = [];
    if (s.spec.id === 'verdant') {
      ribbonSets.push(
        { lx: -2.4, ly: 3.1, lz: 2.1, yaw: 0.6, w: 0.4, l: 1.8, top: PAL.blossomDeep, bottom: PAL.aetherDeep, phase: 0.3 },
        { lx: 2.5, ly: 2.7, lz: -1.3, yaw: 2.3, w: 0.36, l: 1.5, top: PAL.ivory, bottom: PAL.gold, phase: 1.8 },
        { lx: -2.9, ly: 2.2, lz: -1.0, yaw: 4.2, w: 0.34, l: 1.35, top: PAL.aetherDeep, bottom: PAL.wine, phase: 3.4 },
      );
    } else if (s.spec.id === 'tide') {
      ribbonSets.push(
        { lx: -1.4, ly: 3.2, lz: 1.7, yaw: 1.3, w: 0.36, l: 1.6, top: PAL.waterMid, bottom: PAL.waterDeep, phase: 2.2 },
        { lx: 1.5, ly: 2.5, lz: -1.5, yaw: 3.2, w: 0.32, l: 1.3, top: PAL.ivory, bottom: PAL.aether, phase: 0.9 },
      );
    } else {
      ribbonSets.push(
        { lx: 2.2, ly: 3.0, lz: 1.6, yaw: 0.9, w: 0.4, l: 1.9, top: PAL.wine, bottom: PAL.goldDeep, phase: 1.2 },
        { lx: -2.1, ly: 2.8, lz: -1.8, yaw: 3.8, w: 0.36, l: 1.7, top: PAL.wine, bottom: PAL.goldDeep, phase: 2.8 },
        { lx: 0.2, ly: 2.2, lz: -2.4, yaw: 5.0, w: 0.3, l: 1.4, top: PAL.goldBright, bottom: PAL.goldDeep, phase: 4.0 },
      );
    }
    for (const r of ribbonSets) {
      const p = this.localPoint(s, r.lx, r.ly, r.lz);
      this.cloth.add({
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: s.spec.yaw + r.yaw,
        width: r.w,
        length: r.l,
        top: r.top,
        bottom: r.bottom,
        phase: r.phase,
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Beams, motes, candles                                             */
  /* ---------------------------------------------------------------- */

  private buildMotes(pixelScale: number): { mesh: THREE.Points; material: THREE.ShaderMaterial } {
    const perShrine = 72;
    const count = perShrine * 3;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const shrineIds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const rnd = mulberry32(5551);
    let i = 0;
    for (let s = 0; s < 3; s++) {
      const state = this.states[SPECS[s].id];
      const color = new THREE.Color(SPECS[s].colorLight);
      for (let k = 0; k < perShrine; k++) {
        const a = rnd() * TAU;
        const r = Math.sqrt(rnd()) * 2.25;
        positions[i * 3] = state.spec.x + Math.cos(a) * r;
        positions[i * 3 + 1] = state.groundY + 0.3 + rnd() * 0.8;
        positions[i * 3 + 2] = state.spec.z + Math.sin(a) * r;
        phases[i] = rnd();
        sizes[i] = 0.1 + rnd() * 0.16;
        speeds[i] = 0.08 + rnd() * 0.12;
        shrineIds[i] = s;
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
        i++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aShrine', new THREE.BufferAttribute(shrineIds, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const uniforms = {
      uTime: { value: 0 },
      uPixelScale: { value: pixelScale },
      uMap: { value: glowTexture(128, 0.3) },
      uLit: { value: new THREE.Vector3(0, 0, 0) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        uniform vec3 uLit;
        attribute float aPhase;
        attribute float aSize;
        attribute float aSpeed;
        attribute float aShrine;
        varying vec3 vColor;
        varying float vAlpha;
        float litFor(float s) {
          if (s < 0.5) return uLit.x;
          if (s < 1.5) return uLit.y;
          return uLit.z;
        }
        void main() {
          float rise = fract(aPhase + uTime * aSpeed);
          vec3 p = position;
          p.y += rise * (3.5 + aSize * 8.0);
          float ang = aPhase * 6.2831 + uTime * 0.5 + rise * 5.0;
          p.x += cos(ang) * (0.18 + rise * 0.55);
          p.z += sin(ang) * (0.18 + rise * 0.55);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = (1.0 - smoothstep(0.55, 1.0, rise)) * smoothstep(0.0, 0.12, rise) * litFor(aShrine);
          vColor = color;
          gl_PointSize = clamp(aSize * (1.0 + rise * 0.6) * uPixelScale / max(1.0, -mv.z), 1.0, 22.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha * 0.52);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return { mesh: points, material: mat };
  }

  private buildCandles(pixelScale: number): { mesh: THREE.Points; material: THREE.ShaderMaterial } {
    const count = Math.max(1, this.candles.length);
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < this.candles.length; i++) {
      const c = this.candles[i];
      positions[i * 3] = c.x;
      positions[i * 3 + 1] = c.y;
      positions[i * 3 + 2] = c.z;
      phases[i] = hash1(i * 17 + 3);
      sizes[i] = 0.1 + hash1(i * 7 + 1) * 0.08;
      colors[i * 3] = c.color.r;
      colors[i * 3 + 1] = c.color.g;
      colors[i * 3 + 2] = c.color.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    const uniforms = {
      uTime: { value: 0 },
      uPixelScale: { value: pixelScale },
      uMap: { value: glowTexture(128, 0.3) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelScale;
        attribute float aPhase;
        attribute float aSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 3.4 + aPhase * 6.28) * 0.025;
          p.x += sin(uTime * 2.1 + aPhase * 5.0) * 0.012;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = 0.72 + 0.28 * sin(uTime * 7.0 + aPhase * 12.0);
          vColor = color;
          gl_PointSize = clamp(aSize * uPixelScale / max(1.0, -mv.z), 1.0, 14.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    return { mesh: points, material: mat };
  }

  /* ---------------------------------------------------------------- */

  awaken(id: ShrineId, lit: boolean): void {
    const state = this.states[id];
    if (!state) return;
    state.target = lit ? 1 : 0;
  }

  update(dt: number, elapsed: number): void {
    let ix = 0;
    let iy = 0;
    let iz = 0;
    for (let i = 0; i < SHRINE_ORDER.length; i++) {
      const state = this.states[SHRINE_ORDER[i]];
      if (!state) continue;
      state.glow = damp(state.glow, state.target, 2.6, dt);
      const glow = state.glow;
      const bob = Math.sin(elapsed * 0.72 + state.phase) * 0.22;
      state.crystalGroup.position.y = state.groundY + state.spec.crystalY + bob;
      state.crystalGroup.rotation.y = elapsed * 0.2 + state.phase;
      state.crystalMesh.rotation.y = Math.sin(elapsed * 0.32 + state.phase) * 0.35;
      state.crystalMesh.rotation.z = Math.sin(elapsed * 0.27 + state.phase * 1.4) * 0.12;
      state.ringMesh.rotation.y = elapsed * 0.28 + state.phase;
      state.ringMesh.rotation.x = Math.sin(elapsed * 0.21 + state.phase) * 0.35;
      state.ringMesh.rotation.z = Math.cos(elapsed * 0.17 + state.phase) * 0.2;
      state.crystalMaterial.emissiveIntensity = 0.04 + glow * 0.92;
      state.runeMaterial.emissiveIntensity = 0.04 + glow * 0.68;
      // `World` holds the lights (their number must never change), so they are told where their crystal is.
      state.light.position.y = state.crystalGroup.position.y;
      state.light.intensity = glow * 10;
      state.light.distance = 14 + glow * 7;
      const haloMat = state.halo.material as THREE.SpriteMaterial;
      haloMat.opacity = 0.18 + glow * 0.4;
      const hs = 3.5 + glow * 1.0 + Math.sin(elapsed * 0.8 + state.phase) * 0.06;
      state.halo.scale.set(hs, hs, 1);
      if (i === 0) ix = glow;
      else if (i === 1) iy = glow;
      else iz = glow;
    }
    this.litVec.set(ix, iy, iz);
    this.moteUniforms.uLit.value.copy(this.litVec);
    this.moteUniforms.uTime.value = elapsed;
    for (const id of SHRINE_ORDER) {
      const st = this.states[id];
      if (!st) continue;
      st.beamMaterial.opacity = st.glow * 0.3;
      st.beamSprite.scale.set(3.1 + st.glow * 0.9, 34, 1);
    }
    this.candleUniforms.uTime.value = elapsed;
    this.waterUniforms.uTime.value = elapsed;
    this.orbitMaterial.emissiveIntensity = 0.2 + (ix + iy + iz) * 0.15;
    this.cloth.update(elapsed);
    void this.moteMaterial;
    void this.candleMaterial;
  }
}
