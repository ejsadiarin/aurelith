/**
 * ProceduralKit — small, allocation-free (at runtime) geometry helpers shared by
 * Seraphine and the enemies. Everything is authored from primitives and custom
 * BufferGeometry; no external assets, no textures except a data gradient map.
 */
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;

/** Exponential smoothing that is stable for any positive dt. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  let x = a % TAU;
  if (x <= -Math.PI) x += TAU;
  else if (x > Math.PI) x -= TAU;
  return x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Deterministic 0..1 hash, useful for small organic variation without allocations. */
export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * A painterly gradient map. NearestFilter gives the crisp bands that
 * MeshToonMaterial wants; RGBA avoids row-alignment surprises.
 */
export function createToonGradient(steps: [number, number, number] | number[] = [104, 178, 255]): THREE.DataTexture {
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    data[i * 4] = steps[i];
    data[i * 4 + 1] = steps[i];
    data[i * 4 + 2] = steps[i];
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export interface ToonOptions {
  vertexColors?: boolean;
  side?: THREE.Side;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  fog?: boolean;
}

export function toon(
  gradient: THREE.Texture,
  color: THREE.ColorRepresentation,
  opts: ToonOptions = {},
): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: gradient,
    vertexColors: opts.vertexColors ?? false,
    side: opts.side ?? THREE.FrontSide,
    fog: opts.fog ?? true,
  });
  if (opts.emissive !== undefined) m.emissive.set(opts.emissive);
  if (opts.emissiveIntensity !== undefined) m.emissiveIntensity = opts.emissiveIntensity;
  if (opts.transparent !== undefined) m.transparent = opts.transparent;
  if (opts.opacity !== undefined) m.opacity = opts.opacity;
  if (opts.depthWrite !== undefined) m.depthWrite = opts.depthWrite;
  return m;
}

export function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** A lathe-style ring ordered from low Y to high Y (outward winding). */
export interface Ring {
  y: number;
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
}

/**
 * Closed elliptical shell from horizontal rings. Winding points outward when
 * rings run low → high. Caps are optional.
 */
export function revolve(rings: Ring[], segments = 16, capBottom = false, capTop = false): THREE.BufferGeometry {
  const n = rings.length;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = rings[i];
    const cx = r.cx ?? 0;
    const cz = r.cz ?? 0;
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * TAU;
      positions.push(cx + Math.sin(a) * r.rx, r.y, cz + Math.cos(a) * r.rz);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const j2 = (j + 1) % segments;
      const a = i * segments + j;
      const b = i * segments + j2;
      const c = (i + 1) * segments + j2;
      const d = (i + 1) * segments + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  if (capBottom) {
    const c0 = rings[0];
    const center = positions.length / 3;
    positions.push(c0.cx ?? 0, c0.y, c0.cz ?? 0);
    for (let j = 0; j < segments; j++) {
      const j2 = (j + 1) % segments;
      indices.push(center, j2, j);
    }
  }
  if (capTop) {
    const c1 = rings[n - 1];
    const center = positions.length / 3;
    positions.push(c1.cx ?? 0, c1.y, c1.cz ?? 0);
    const base = (n - 1) * segments;
    for (let j = 0; j < segments; j++) {
      const j2 = (j + 1) % segments;
      indices.push(center, base + j, base + j2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Tapered limb extending down −Y from its joint at the origin, with softened
 * rings and a subtle organic bulge.
 */
export function limbGeometry(
  length: number,
  rTop: number,
  rBottom: number,
  radialSegments = 10,
  rows = 3,
  bulge = 0,
  capTop = false,
  capBottom = false,
): THREE.BufferGeometry {
  const rings: Ring[] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const r = lerp(rBottom, rTop, t) + Math.sin(Math.PI * t) * bulge;
    rings.push({ y: -length * (1 - t), rx: r, rz: r * 0.94 });
  }
  return revolve(rings, radialSegments, capBottom, capTop);
}

export interface RibbonOptions {
  length: number;
  widthTop: number;
  widthBottom: number;
  rows?: number;
  columns?: number;
  /** Bumps the centre spine outward along +Z. */
  ridge?: number;
  curveX?: number;
  curveZ?: number;
  /** Extra mid-width swell, 0..1-ish. */
  bulge?: number;
  taperPower?: number;
  colorTop?: THREE.ColorRepresentation;
  colorBottom?: THREE.ColorRepresentation;
  /** Extra darkening at the outer edges of the ribbon. */
  edgeShade?: number;
}

/**
 * A tapered cloth/hair strip hanging down −Y. Columns span the width, rows
 * run down the length. Vertex colours are optional (ivory → gold hair etc.).
 */
export function ribbonGeometry(opts: RibbonOptions): THREE.BufferGeometry {
  const rows = opts.rows ?? 4;
  const columns = opts.columns ?? 2;
  const ridge = opts.ridge ?? 0;
  const curveX = opts.curveX ?? 0;
  const curveZ = opts.curveZ ?? 0;
  const bulge = opts.bulge ?? 0;
  const taperPower = opts.taperPower ?? 1;
  const edgeShade = opts.edgeShade ?? 0.08;
  const cols = columns + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  const hasColor = opts.colorTop !== undefined && opts.colorBottom !== undefined;
  const colors: number[] = [];
  const cTop = hasColor ? new THREE.Color(opts.colorTop) : null;
  const cBottom = hasColor ? new THREE.Color(opts.colorBottom) : null;
  const tmp = new THREE.Color();

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const width =
      lerp(opts.widthTop, opts.widthBottom, Math.pow(t, taperPower)) *
      (1 + bulge * Math.sin(Math.PI * t));
    const y = -opts.length * t;
    const cx = curveX * t * t;
    const cz = curveZ * t * t;
    for (let c = 0; c < cols; c++) {
      const u = c / columns - 0.5;
      const ridgeFactor = 1 - 4 * u * u;
      const x = cx + u * width;
      const z = cz + ridge * ridgeFactor * (1 - t * 0.35);
      positions.push(x, y, z);
      if (hasColor) {
        tmp.copy(cTop!).lerp(cBottom!, t);
        const shade = 1 - Math.abs(u) * 2 * edgeShade;
        colors.push(tmp.r * shade, tmp.g * shade, tmp.b * shade);
      }
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const cIdx = (r + 1) * cols + c + 1;
      const d = r * cols + c + 1;
      indices.push(a, b, cIdx, a, cIdx, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (hasColor) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export interface FootSection {
  z: number;
  halfWidth: number;
  yCenter: number;
  halfHeight: number;
}

/**
 * Lofted boot/foot tube along +Z (heel → toe). Bottom of the sole is at
 * yCenter − halfHeight.
 */
export function loftZ(sections: FootSection[], radial = 8): THREE.BufferGeometry {
  const n = sections.length;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = sections[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      positions.push(Math.sin(a) * s.halfWidth, s.yCenter - Math.cos(a) * s.halfHeight, s.z);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const a = i * radial + j;
      const b = i * radial + j2;
      const c = (i + 1) * radial + j2;
      const d = (i + 1) * radial + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  const s0 = sections[0];
  const heelCenter = positions.length / 3;
  positions.push(0, s0.yCenter, s0.z);
  for (let j = 0; j < radial; j++) {
    const j2 = (j + 1) % radial;
    indices.push(heelCenter, j2, j);
  }
  const sl = sections[n - 1];
  const toeCenter = positions.length / 3;
  positions.push(0, sl.yCenter, sl.z);
  const base = (n - 1) * radial;
  for (let j = 0; j < radial; j++) {
    const j2 = (j + 1) % radial;
    indices.push(toeCenter, base + j, base + j2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Catmull-Rom tube through points; ideal for antlers, cage ribs, laces, vines. */
export function tubeGeometry(
  points: THREE.Vector3[],
  radius: number,
  tubularSegments = 24,
  radialSegments = 5,
  closed = false,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.5);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
}

/**
 * Catmull-Rom tube with a tapered radius and optionally flattened section.
 * Used for lashes, brows, lip seams and fine costume piping where a constant
 * radius would read as wire rather than paint.
 */
export function taperedTubeGeometry(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments = 24,
  radialSegments = 5,
  closed = false,
  flatten = 1,
  taperPower = 1,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.5);
  const frames = curve.computeFrenetFrames(tubularSegments, closed);
  const positions: number[] = [];
  const indices: number[] = [];
  const normal = new THREE.Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPoint(t);
    const r = lerp(radiusStart, radiusEnd, Math.pow(t, taperPower));
    for (let j = 0; j < radialSegments; j++) {
      const a = (j / radialSegments) * TAU;
      normal
        .copy(frames.normals[i])
        .multiplyScalar(Math.cos(a) * r * flatten)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
      positions.push(p.x + normal.x, p.y + normal.y, p.z + normal.z);
    }
  }
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const j2 = (j + 1) % radialSegments;
      const a = i * radialSegments + j;
      const b = i * radialSegments + j2;
      const c = (i + 1) * radialSegments + j2;
      const d = (i + 1) * radialSegments + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface LockOptions {
  length: number;
  widthTop: number;
  widthBottom: number;
  thicknessTop: number;
  thicknessBottom: number;
  rows?: number;
  radial?: number;
  curveX?: number;
  curveZ?: number;
  colorTop?: THREE.ColorRepresentation;
  colorBottom?: THREE.ColorRepresentation;
  edgeShade?: number;
}

/**
 * A soft, flattened tapered lock of hair (closed volume, rounded highlights).
 * Hangs down −Y; width across X, thickness across Z. Vertex colours shade the
 * rounded cross-section so it reads as a sculpted ribbon, not paper.
 */
export function lockGeometry(opts: LockOptions): THREE.BufferGeometry {
  const rows = opts.rows ?? 3;
  const radial = opts.radial ?? 6;
  const hasColor = opts.colorTop !== undefined && opts.colorBottom !== undefined;
  const cTop = hasColor ? new THREE.Color(opts.colorTop) : null;
  const cBottom = hasColor ? new THREE.Color(opts.colorBottom) : null;
  const tmp = new THREE.Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const w = lerp(opts.widthTop, opts.widthBottom, Math.pow(t, 0.9)) * (1 + 0.04 * Math.sin(Math.PI * t));
    const th = lerp(opts.thicknessTop, opts.thicknessBottom, t) * (1 + 0.06 * Math.sin(Math.PI * t));
    const cx = (opts.curveX ?? 0) * t * t;
    const cz = (opts.curveZ ?? 0) * t * t;
    const y = -opts.length * t;
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(cx + sa * w * 0.5, y, cz + ca * th * 0.5);
      if (hasColor) {
        tmp.copy(cTop!).lerp(cBottom!, t);
        const edge = 1 - (opts.edgeShade ?? 0.08) * Math.abs(ca);
        const front = 0.94 + 0.09 * ca;
        colors.push(tmp.r * front * edge, tmp.g * front * edge, tmp.b * front * edge);
      }
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const a = r * radial + j;
      const b = r * radial + j2;
      const c = (r + 1) * radial + j2;
      const d = (r + 1) * radial + j;
      indices.push(a, d, c, a, c, b);
    }
  }
  // Close the tip with a tiny fan.
  const tipCenter = positions.length / 3;
  positions.push(opts.curveX ?? 0, -opts.length, opts.curveZ ?? 0);
  const base = rows * radial;
  for (let j = 0; j < radial; j++) {
    const j2 = (j + 1) % radial;
    indices.push(tipCenter, base + j, base + j2);
    if (hasColor) {
      tmp.copy(cBottom!);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (hasColor) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Analytic two-bone leg solve in the sagittal plane. Positive footZ is forward.
 * thigh/shin are Object3D joints; rotations about X are overwritten.
 */
export function solveTwoBone(
  thigh: THREE.Object3D,
  shin: THREE.Object3D,
  foot: THREE.Object3D | null,
  hipY: number,
  footZ: number,
  footY: number,
  thighLen: number,
  shinLen: number,
  footPitch = 0,
  kneeSign = 1,
): void {
  const dy = footY - hipY;
  const dz = footZ;
  let d = Math.sqrt(dz * dz + dy * dy);
  const maxD = (thighLen + shinLen) * 0.9995;
  const minD = Math.abs(thighLen - shinLen) + 0.002;
  d = clamp(d, minD, maxD);
  const base = Math.atan2(dz, -dy);
  const cosHip = clamp((thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d), -1, 1);
  const hipAngle = Math.acos(cosHip);
  const phiT = base + hipAngle * kneeSign;
  const cosKnee = clamp((thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen), -1, 1);
  const kneeFlex = Math.PI - Math.acos(cosKnee);
  const phiS = phiT - kneeFlex * kneeSign;
  thigh.rotation.x = -phiT;
  shin.rotation.x = kneeFlex * kneeSign;
  if (foot) foot.rotation.x = -thigh.rotation.x - shin.rotation.x + footPitch;
  // Supress unused phiS warning under noUnusedLocals=false, and keep semantics clear.
  void phiS;
}

export interface StaticMergeStats {
  mergedGroups: number;
  removedMeshes: number;
  mergedTriangles: number;
  disposedGeometries: number;
}

/**
 * Merge static direct-child meshes that share both parent and material.
 * Baking happens in parent space, so anything that moves as a group (hands,
 * rocks on a shoulder, gold trim on a boot) keeps animating correctly. Meshes
 * that are themselves animated must be passed in `protectedMeshes`.
 *
 * UVs are intentionally dropped: character work uses procedural vertex colour
 * and no texture maps. Source geometries no longer referenced after merging
 * are disposed.
 */
export function mergeStaticMeshes(
  root: THREE.Object3D,
  protectedMeshes?: Set<THREE.Mesh>,
): StaticMergeStats {
  const parents: THREE.Object3D[] = [];
  root.traverse((o) => parents.push(o));
  const sources = new Set<THREE.BufferGeometry>();
  let mergedGroups = 0;
  let removedMeshes = 0;
  let mergedTriangles = 0;

  for (const parent of parents) {
    const direct = parent.children.slice();
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of direct) {
      if (!(child instanceof THREE.Mesh)) continue;
      if (child instanceof THREE.SkinnedMesh || child instanceof THREE.InstancedMesh) continue;
      if (child.children.length > 0) continue;
      if (!child.visible || child.userData.noMerge === true) continue;
      if (protectedMeshes?.has(child)) continue;
      const material = child.material;
      if (Array.isArray(material)) continue;
      if (Object.keys(child.geometry.morphAttributes).length > 0) continue;
      let bucket = groups.get(material);
      if (!bucket) {
        bucket = [];
        groups.set(material, bucket);
      }
      bucket.push(child);
    }

    for (const [material, meshes] of groups) {
      if (meshes.length < 2) continue;
      const useColor = (material as THREE.MeshToonMaterial).vertexColors === true;
      const positions: number[] = [];
      const normals: number[] = [];
      const colors: number[] = [];
      let cast = false;
      let receive = false;

      for (const mesh of meshes) {
        mesh.updateMatrix();
        const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        if (!source.getAttribute('normal')) source.computeVertexNormals();
        source.applyMatrix4(mesh.matrix);
        const pos = source.getAttribute('position') as THREE.BufferAttribute;
        const nor = source.getAttribute('normal') as THREE.BufferAttribute;
        const col = useColor ? (source.getAttribute('color') as THREE.BufferAttribute | undefined) : undefined;
        for (let i = 0; i < pos.count; i++) {
          positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
          if (useColor) {
            if (col) colors.push(col.getX(i), col.getY(i), col.getZ(i));
            else colors.push(1, 1, 1);
          }
        }
        mergedTriangles += pos.count / 3;
        cast = cast || mesh.castShadow;
        receive = receive || mesh.receiveShadow;
        sources.add(mesh.geometry);
        source.dispose();
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      if (useColor) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const merged = new THREE.Mesh(geo, material);
      merged.name = 'merged-static';
      merged.castShadow = cast;
      merged.receiveShadow = receive;
      merged.userData.mergedStatic = true;
      parent.add(merged);
      for (const mesh of meshes) parent.remove(mesh);
      removedMeshes += meshes.length;
      mergedGroups += 1;
    }
  }

  const used = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) used.add(mesh.geometry);
  });
  let disposedGeometries = 0;
  for (const geometry of sources) {
    if (!used.has(geometry)) {
      geometry.dispose();
      disposedGeometries += 1;
    }
  }
  return { mergedGroups, removedMeshes, mergedTriangles: Math.floor(mergedTriangles), disposedGeometries };
}

export interface FadeEntry {
  mat: THREE.Material;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  /** Cut-out threshold: it must sink with the fade, or everything is cut out. */
  alphaTest: number;
}

export function collectFadeEntries(root: THREE.Object3D): FadeEntry[] {
  const seen = new Set<THREE.Material>();
  const out: FadeEntry[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) {
      if (!seen.has(m)) {
        seen.add(m);
        out.push({ mat: m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite, alphaTest: m.alphaTest });
      }
    }
  });
  return out;
}

export function applyFade(entries: FadeEntry[], alpha: number, lastAlpha: number): number {
  const a = clamp(alpha, 0, 1);
  if (Math.abs(a - lastAlpha) < 0.0008) return lastAlpha;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const wantTransparent = e.transparent || a < 0.999;
    if (e.mat.transparent !== wantTransparent) {
      e.mat.transparent = wantTransparent;
      e.mat.needsUpdate = true;
    }
    e.mat.opacity = e.opacity * a;
    // Never quite 0: crossing it would relink the program.
    if (e.alphaTest > 0) e.mat.alphaTest = Math.max(0.001, e.alphaTest * a);
    e.mat.depthWrite = e.depthWrite && (a > 0.55 || e.transparent);
  }
  return a;
}
