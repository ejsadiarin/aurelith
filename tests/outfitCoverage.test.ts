import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

/**
 * #68: the camera goes low, so every hero wears something opaque over the hips
 * and thighs under the skirt or coat: tights or trousers, never bare skin.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

async function load(path: string): Promise<{ json: Json; view: (i: number) => Uint8Array; read: (i: number) => number[][] }> {
  await MeshoptDecoder.ready;
  const file = readFileSync(path);
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.toString('utf8', 20, 20 + length));
  const bin = file.subarray(28 + length);
  const view = (i: number): Uint8Array => {
    const v = json.bufferViews[i];
    const packed = v.extensions?.EXT_meshopt_compression;
    if (!packed) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const out = new Uint8Array(packed.count * packed.byteStride);
    const source = bin.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength);
    MeshoptDecoder.decodeGltfBuffer(out, packed.count, packed.byteStride, source, packed.mode, packed.filter);
    return out;
  };
  const read = (i: number): number[][] => {
    const a = json.accessors[i];
    const data = view(a.bufferView);
    const size = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type];
    const T: any = ({ 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as Json)[a.componentType];
    const stride = json.bufferViews[a.bufferView].byteStride ?? size * T.BYTES_PER_ELEMENT;
    const scale = a.normalized ? 1 / ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 } as Json)[a.componentType] : 1;
    return Array.from({ length: a.count }, (_, k) => {
      const at = data.byteOffset + (a.byteOffset ?? 0) + k * stride;
      return Array.from(new T(data.buffer.slice(at, at + size * T.BYTES_PER_ELEMENT)) as ArrayLike<number>, (v) => v * scale);
    });
  };
  return { json, view, read };
}

/** A node's height in the rest pose (the humanoid's bones are unrotated). */
function height(json: Json, node: number): number {
  const parent = json.nodes.findIndex((n: Json) => n.children?.includes(node));
  return (json.nodes[node].translation?.[1] ?? 0) + (parent < 0 ? 0 : height(json, parent));
}

describe('anime heroes', () => {
  for (const hero of ['seraphine', 'seraphine-field', 'seraphine-town', 'seraphine-ritual', 'elian']) {
    it(`${hero}: from the hips to the knees, skin is painted tights or under opaque cloth`, async () => {
      const { json, view, read } = await load(`public/assets/models/vrm/${hero}.vrm`);
      const bone = (name: string): number => height(json, json.extensions.VRM.humanoid.humanBones.find((b: Json) => b.bone === name).node);
      const top = bone('hips');
      const knee = bone('leftLowerLeg');
      expect(top - knee).toBeGreaterThan(0.25);
      const texels = new Map<number, Promise<{ data: Buffer; info: sharp.OutputInfo }>>();
      const pixelsOf = (material: Json): Promise<{ data: Buffer; info: sharp.OutputInfo }> => {
        const texture = json.textures[material.pbrMetallicRoughness.baseColorTexture.index];
        const source: number = texture.extensions?.EXT_texture_webp?.source ?? texture.source;
        let found = texels.get(source);
        if (!found) texels.set(source, (found = sharp(view(json.images[source].bufferView)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
        return found;
      };
      const cloth: THREE.Triangle[] = [];
      const skin: THREE.Triangle[] = [];
      for (const mesh of json.meshes) {
        for (const primitive of mesh.primitives) {
          const material = json.materials[primitive.material];
          const isCloth = /_CLOTH/.test(material.name);
          if (!isCloth && !(/_SKIN/.test(material.name) && /Body/.test(mesh.name))) continue;
          const position = read(primitive.attributes.POSITION);
          const uv = read(primitive.attributes.TEXCOORD_0);
          const index = read(primitive.indices).map((v) => v[0]);
          const { data, info } = await pixelsOf(material);
          for (let t = 0; t < index.length; t += 3) {
            const corners = [index[t], index[t + 1], index[t + 2]];
            const [a, b, c] = corners.map((v) => new THREE.Vector3().fromArray(position[v]));
            if (Math.max(a.y, b.y, c.y) < knee - 0.05 || Math.min(a.y, b.y, c.y) > top + 0.05) continue;
            const u = corners.reduce((s, v) => s + uv[v][0], 0) / 3;
            const w = corners.reduce((s, v) => s + uv[v][1], 0) / 3;
            const at = (Math.min(info.height - 1, Math.floor(w * info.height)) * info.width + Math.min(info.width - 1, Math.floor(u * info.width))) * 4;
            const [r, g, blue, alpha] = data.subarray(at, at + 4);
            const solid = alpha >= 250;
            if (isCloth) {
              if (solid) cloth.push(new THREE.Triangle(a, b, c));
            } else if (Math.min(a.y, b.y, c.y) > knee && Math.max(a.y, b.y, c.y) < top) {
              // Painted tights are dark and solid; skin is bright.
              if (!solid || (r * 0.299 + g * 0.587 + blue * 0.114) / 255 > 0.45) skin.push(new THREE.Triangle(a, b, c));
            }
          }
        }
      }
      // Bright skin left over must have opaque cloth outward of it, level with it.
      const ray = new THREE.Ray();
      const hit = new THREE.Vector3();
      const bare = skin.filter((triangle) => {
        triangle.getMidpoint(ray.origin);
        triangle.getNormal(ray.direction);
        return !cloth.some((c) => ray.intersectTriangle(c.a, c.b, c.c, false, hit) !== null && hit.distanceTo(ray.origin) < 0.2);
      });
      expect(bare.length).toBe(0);
    });
  }
});

describe('classic heroes', () => {
  for (const hero of ['seraphine', 'elian']) {
    it(`${hero}: both outfits have their own legs (the body under them is trimmed to head and neck)`, async () => {
      const { json } = await load(`public/assets/models/hero/${hero}.glb`);
      const names: string[] = json.meshes.map((m: Json) => m.name);
      for (const outfit of ['Peasant', 'Ranger']) expect(names.some((n) => n.endsWith(`_${outfit}_Legs`))).toBe(true);
    });
  }
});
