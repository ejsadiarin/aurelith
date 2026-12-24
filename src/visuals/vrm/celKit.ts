/**
 * AURELITH's procedural weapons, drawn like the character who holds them
 * (#75): each one is welded into a single vertex-coloured cel mesh plus one
 * outline hull, instead of a dozen toon and metal pieces.
 */
import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FORGE, type WeaponLook } from '../hero/procedural/WeaponModels';
import { getWet, LIFTED_SHADOWS, sinkOutline, type Soak } from './materials';

const _m = new THREE.Matrix4();
const _inverse = new THREE.Matrix4();

/** Folds fall from the shoulders and widen toward the hem, like an animator would ink them. */
function capeTexture(cloth: number, trim: number): THREE.DataTexture {
  const w = 256;
  const h = 512;
  const data = new Uint8Array(w * h * 4);
  const base = new THREE.Color(cloth).convertLinearToSRGB();
  const gold = new THREE.Color(trim).convertLinearToSRGB();
  for (let y = 0; y < h; y++) {
    const down = 1 - y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const side = Math.min(u, 1 - u);
      const edge = side < 0.035 || down > 0.955;
      const line = !edge && ((side < 0.06 && side > 0.05) || (down > 0.93 && down < 0.94));
      const fold = Math.sin((u - 0.5) * (19 - down * 5) + Math.sin(down * 2.4 + u * 3) * 0.7);
      const tone = edge || line ? 1 : 0.86 + 0.14 * THREE.MathUtils.smoothstep(fold, -0.45, -0.2) + 0.1 * THREE.MathUtils.smoothstep(fold, 0.72, 0.9);
      const c = edge || line ? gold : base;
      const at = (y * w + x) * 4;
      data[at] = Math.min(255, c.r * tone * 255);
      data[at + 1] = Math.min(255, c.g * tone * 255);
      data[at + 2] = Math.min(255, c.b * tone * 255);
      data[at + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export class CelKit {
  private readonly surface: MToonMaterial;
  private readonly outline: MToonMaterial;
  private readonly forged: MToonMaterial;
  /** #152: the modelled weapons: the same cel surface with painted reflections and light of its own. */
  readonly look: WeaponLook;
  private readonly cloths = new Map<number, MToonMaterial>();

  constructor(private readonly soak: Soak = { value: new THREE.Vector2(0, 0) }) {
    this.surface = this.steel('vrm-weapon');
    this.forged = this.steel('vrm-weapon-forged');
    const glow = { value: 1 };
    (this.forged.uniforms as Record<string, THREE.IUniform>).uForge = glow;
    this.forged.vertexShader = FORGE.vertexHead + this.forged.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\n${FORGE.vertexMain}`);
    this.forged.fragmentShader = FORGE.fragmentHead + this.forged.fragmentShader.replace('// -- MToon: Emission', `{
      vec3 forgeV = viewDir;
      ${FORGE.fragment}
    }
    // -- MToon: Emission`);
    this.outline = this.make({ side: THREE.BackSide, vertexColors: true });
    this.outline.name = 'vrm-weapon-outline';
    this.outline.isOutline = true;
    this.outline.outlineWidthMode = 'screenCoordinates';
    this.outline.outlineWidthFactor = 0.0018;
    // Inked in a darker tone of each part, so a thin shaft doesn't read as a black cord.
    this.outline.ignoreVertexColor = false;
    this.outline.outlineColorFactor.setRGB(0.2, 0.14, 0.2);
    this.outline.outlineLightingMixFactor = 1;
    sinkOutline(this.outline, 0.006);
    this.look = { surface: this.forged, outline: this.outline, glow };
  }

  private steel(name: string): MToonMaterial {
    const material = this.make({ side: THREE.DoubleSide, vertexColors: true });
    material.name = name;
    material.ignoreVertexColor = false;
    material.shadeColorFactor.setRGB(0.42, 0.36, 0.5);
    material.parametricRimColorFactor.setRGB(0.5, 0.4, 0.26);
    return material;
  }

  /** A cel cape: painted folds in two tones and a trim along its edges. */
  cape(cloth: number, trim: number): MToonMaterial {
    const key = cloth * 0x1000000 + trim;
    let material = this.cloths.get(key);
    if (!material) {
      material = this.make({ side: THREE.DoubleSide });
      material.name = 'vrm-cape';
      const map = capeTexture(cloth, trim);
      material.map = map;
      material.shadeMultiplyTexture = map;
      material.shadeColorFactor.setRGB(0.5, 0.42, 0.62);
      getWet(material, 'cloth', this.soak);
      this.cloths.set(key, material);
    }
    return material;
  }

  /** Merge every mesh under `group` into it, in place. Empties (spell focus, tip) survive. */
  weld(group: THREE.Object3D): void {
    group.updateWorldMatrix(true, true);
    _inverse.copy(group.matrixWorld).invert();
    const parts: THREE.BufferGeometry[] = [];
    const meshes: THREE.Mesh[] = [];
    group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    for (const mesh of meshes) {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
      geometry.applyMatrix4(_m.multiplyMatrices(_inverse, mesh.matrixWorld));
      const { color } = mesh.material as THREE.MeshToonMaterial;
      const count = geometry.getAttribute('position').count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.clearGroups();
      parts.push(geometry);
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const body = new THREE.Mesh(merged, this.surface);
    body.castShadow = true;
    body.receiveShadow = true;
    // The hull swells along smooth normals, or it would crack open at every edge.
    const bare = new THREE.BufferGeometry();
    bare.setAttribute('position', merged.getAttribute('position').clone());
    bare.setAttribute('color', merged.getAttribute('color').clone());
    const smooth = mergeVertices(bare, 1e-4);
    smooth.computeVertexNormals();
    const hull = new THREE.Mesh(smooth, this.outline);
    hull.userData.noGhost = true;
    hull.castShadow = false;
    group.add(body, hull);
  }

  dispose(): void {
    this.surface.dispose();
    this.forged.dispose();
    this.outline.dispose();
    for (const material of this.cloths.values()) {
      material.map?.dispose();
      material.dispose();
    }
  }

  private make(parameters: { side: THREE.Side; vertexColors?: boolean }): MToonMaterial {
    const material = new MToonMaterial(parameters);
    material.shadingToonyFactor = 0.9;
    material.shadingShiftFactor = -0.02;
    material.giEqualizationFactor = 0.9;
    material.parametricRimFresnelPowerFactor = 4;
    material.rimLightingMixFactor = 1;
    // r187 widened vColor to a vec4; MToon 3.6 still multiplies it as a vec3.
    material.fragmentShader = material.fragmentShader.replaceAll('*= vColor;', '*= vColor.rgb;');
    material.vertexShader = material.vertexShader.replace('#include <shadowmap_vertex>', LIFTED_SHADOWS);
    return material;
  }
}
