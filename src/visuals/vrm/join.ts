/**
 * A created hero is put together when it loads (#155): one file with the face and its ears, one with the hair, one with the body
 * and its clothes (`--part` in kit.py), all on the same bones. Here they become one VRM file in memory, so everything after
 * (three-vrm, springs, retargeting, faces) sees an ordinary hero. Bones are joined by name; each part keeps its own meshes, sheet, materials and springs.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = Record<string, any>;

const GLTF = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

export function readGlb(data: ArrayBuffer): { json: Json; bin: Uint8Array } {
  const view = new DataView(data);
  if (data.byteLength < 20 || view.getUint32(0, true) !== GLTF) throw new Error('not a GLB');
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length))) as Json;
  return { json, bin: new Uint8Array(data, 28 + length, view.getUint32(20 + length, true)) };
}

function writeGlb(json: Json, bins: Uint8Array[]): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const size = bins.reduce((sum, b) => sum + b.length, 0);
  const out = new ArrayBuffer(28 + padded + size);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  [GLTF, 2, out.byteLength, padded, JSON_CHUNK].forEach((x, i) => view.setUint32(i * 4, x, true));
  bytes.fill(0x20, 20, 20 + padded).set(text, 20);
  view.setUint32(20 + padded, size, true);
  view.setUint32(24 + padded, BIN_CHUNK, true);
  let at = 28 + padded;
  for (const bin of bins) {
    bytes.set(bin, at);
    at += bin.length;
  }
  return out;
}

/** The first part is the one with the face: its bones, humanoid and expressions are the hero's. */
export function joinVrm(parts: readonly ArrayBuffer[]): ArrayBuffer {
  const [first, ...rest] = parts.map(readGlb);
  const { json } = first;
  const bins = [first.bin];
  const vrm = json.extensions.VRM as Json;
  const byName = new Map<string, number>((json.nodes as Json[]).map((n, i) => [n.name as string, i]));
  let data = first.bin.length;
  for (const { json: part, bin } of rest) {
    const own = part.extensions.VRM as Json;
    const base = (list: string): number => ((json[list] ??= []) as unknown[]).length;
    const [views, accessors, materials, meshes, skins, images, textures] = ['bufferViews', 'accessors', 'materials', 'meshes', 'skins', 'images', 'textures'].map(base);
    // Compressed views point into the file (buffer 0) and, once unpacked, into a buffer that is only a length (buffer 1).
    const unpacked = (json.buffers[1]?.byteLength ?? 0) as number;
    for (const view of part.bufferViews as Json[]) {
      const packed = view.extensions?.EXT_meshopt_compression as Json | undefined;
      if (packed) packed.byteOffset = (packed.byteOffset ?? 0) + data;
      view.byteOffset = (view.byteOffset ?? 0) + (view.buffer === 0 ? data : unpacked);
      json.bufferViews.push(view);
    }
    if (part.buffers[1]) json.buffers[1].byteLength += part.buffers[1].byteLength;
    for (const a of part.accessors as Json[]) json.accessors.push({ ...a, bufferView: a.bufferView + views });
    for (const i of part.images as Json[]) json.images.push({ ...i, bufferView: i.bufferView + views });
    for (const t of part.textures as Json[]) {
      const webp = t.extensions?.EXT_texture_webp as Json | undefined;
      json.textures.push(webp ? { ...t, extensions: { EXT_texture_webp: { source: webp.source + images } } } : { ...t, source: t.source + images });
    }
    for (const m of part.materials as Json[]) {
      const map = m.pbrMetallicRoughness?.baseColorTexture as Json | undefined;
      if (map) map.index += textures;
      json.materials.push(m);
    }
    for (const p of own.materialProperties as Json[]) {
      for (const key of Object.keys(p.textureProperties)) p.textureProperties[key] += textures;
      vrm.materialProperties.push(p);
    }
    // Bones: those the hero has already, and the chains this part brings.
    const nodes = part.nodes as Json[];
    const to = nodes.map((node) => byName.get(node.name as string) ?? -1);
    nodes.forEach((node, i) => {
      if (to[i] >= 0 || node.mesh !== undefined || !/^J_/.test(node.name)) return;
      to[i] = json.nodes.length;
      byName.set(node.name, to[i]);
      json.nodes.push({ ...node, children: undefined });
    });
    nodes.forEach((node, i) => {
      if (to[i] < 0) return;
      const mine = json.nodes[to[i]] as Json;
      for (const child of (node.children ?? []) as number[]) {
        if (to[child] >= 0 && !(mine.children ??= []).includes(to[child])) mine.children.push(to[child]);
      }
    });
    for (const s of part.skins as Json[]) {
      json.skins.push({ ...s, inverseBindMatrices: s.inverseBindMatrices + accessors, joints: (s.joints as number[]).map((j) => to[j]), skeleton: s.skeleton === undefined ? undefined : to[s.skeleton] });
    }
    for (const mesh of part.meshes as Json[]) {
      for (const p of mesh.primitives as Json[]) {
        for (const key of Object.keys(p.attributes)) p.attributes[key] += accessors;
        p.indices += accessors;
        p.material += materials;
      }
      json.meshes.push(mesh);
    }
    nodes.forEach((node, i) => {
      if (node.mesh === undefined) return;
      json.scenes[0].nodes.push(json.nodes.length);
      json.nodes.push({ name: `${node.name}${bins.length}-${i}`, mesh: node.mesh + meshes, skin: node.skin + skins });
    });
    const springs = vrm.secondaryAnimation as Json;
    const groups = springs.colliderGroups.length as number;
    for (const g of own.secondaryAnimation.colliderGroups as Json[]) springs.colliderGroups.push({ ...g, node: to[g.node] });
    for (const g of own.secondaryAnimation.boneGroups as Json[]) {
      springs.boneGroups.push({ ...g, bones: (g.bones as number[]).map((b) => to[b]), colliderGroups: (g.colliderGroups as number[]).map((c) => c + groups) });
    }
    bins.push(bin);
    data += bin.length;
  }
  json.buffers[0].byteLength = data;
  return writeGlb(json, bins);
}
