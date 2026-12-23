/**
 * Reshape a VRoid body in its bind pose (#126, #124): longer legs, a smaller
 * head, broader shoulders, an adult face, a brute, a wraith.
 *
 * VRoid's skeleton is unrotated (every bone is a bare translation) and stands in
 * a T-pose along the axes, so a body part is reshaped by scaling the space
 * around its bone: `scale` per axis about the joint. A child joint moves with
 * its parent's space, so limbs lengthen and stay connected, and the skin
 * weights that blend the pose blend the shape too:
 *
 *   v' = Σ wⱼ · (P'ⱼ + Sⱼ ∘ (v − Pⱼ))
 *
 * Bones that only carry hair, cloth, fingers or eyes take their parent's space
 * unless they have one of their own.
 *
 * Source space: the character faces −Z, its left is −X.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;
export type V3 = [number, number, number];

export interface Part {
  scale?: V3;
  /** Metres the joint itself moves, on top of its parent's space. */
  move?: V3;
}

export interface FaceShape {
  /** Eye height in the source (m), and the eyes' distance from the middle. */
  eyeY: number;
  eyeX: number;
  /** Size of the eyes, across and up. */
  eyes: [number, number];
  /** Length of the face from the eyes down (1 = as it is). */
  jaw: number;
  /** Width at the jaw and chin, and at the cheekbones. */
  chin: number;
  cheeks: number;
}

export interface Shape {
  /** By bone name without side: `Hips`, `Shoulder`, `UpperArm`, `J_Sec_*_Skirt*` … */
  parts: Record<string, Part>;
  face?: FaceShape;
  /** #129: moulds the body (not hair or face) in the source's space before the bones scale it. */
  sculpt?: (p: V3) => V3;
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One face vertex in the source's own space. */
export function warpFace(p: V3, f: FaceShape): V3 {
  let [x, y] = p;
  const side = x < 0 ? -1 : 1;
  const cx = side * f.eyeX;
  const r = Math.hypot((x - cx) / 0.05, (y - f.eyeY) / 0.034);
  const w = 1 - smooth(0.75, 1.75, r);
  x = cx + (x - cx) * (1 - w * (1 - f.eyes[0]));
  y = f.eyeY + (y - f.eyeY) * (1 - w * (1 - f.eyes[1]));
  const down = f.eyeY - 0.012 - y;
  if (down > 0) {
    y -= down * (f.jaw - 1);
    x *= 1 + (f.chin - 1) * smooth(0.02, 0.07, down);
  }
  x *= 1 + (f.cheeks - 1) * (1 - smooth(0.0, 0.05, Math.abs(y - (f.eyeY - 0.02))));
  return [x, y, p[2]];
}

export interface Rebuilt {
  /** World positions of every node before and after. */
  before: V3[];
  after: V3[];
  scale: V3[];
}

const plain = (name: string): string => name.replace(/^J_Bip_[CLR]_/, '');
/** Bones with a body part of their own; the others belong to their parent's. */
const BODY = /^J_Bip_[CLR]_(Hips|Spine|Chest|UpperChest|Neck|Head|Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|ToeBase)$/;

/** Where the joints go and what each one's space is scaled by; `json.nodes` is updated. */
export function reshapeSkeleton(json: Json, shape: Shape): Rebuilt {
  const nodes: Json[] = json.nodes;
  const parent = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => (n.children ?? []).forEach((c: number) => { parent[c] = i; }));
  const before: V3[] = [];
  const after: V3[] = [];
  const scale: V3[] = [];
  const partOf = (name: string): Part | null => {
    if (BODY.test(name)) return shape.parts[plain(name)] ?? {};
    for (const [key, part] of Object.entries(shape.parts)) if (key.includes('*') && new RegExp(`^${key.replaceAll('*', '.*')}$`).test(name)) return part;
    return null;
  };
  const visit = (i: number): void => {
    const n = nodes[i];
    const t: V3 = n.translation ?? [0, 0, 0];
    if (n.rotation && Math.abs(Math.abs(n.rotation[3]) - 1) > 1e-4) throw new Error(`${n.name}: the bind pose is rotated`);
    const up = parent[i];
    const p0: V3 = up < 0 ? [0, 0, 0] : before[up];
    const q0: V3 = up < 0 ? [0, 0, 0] : after[up];
    const s0: V3 = up < 0 ? [1, 1, 1] : scale[up];
    const part = partOf(n.name);
    const side = /^J_\w+?_L_/.test(n.name) ? 1 : /^J_\w+?_R_/.test(n.name) ? -1 : 0;
    const move = part?.move ?? [0, 0, 0];
    before[i] = [p0[0] + t[0], p0[1] + t[1], p0[2] + t[2]];
    // `move` is written for the left side (−X); the right one mirrors it.
    after[i] = [q0[0] + t[0] * s0[0] + (side < 0 ? -move[0] : move[0]), q0[1] + t[1] * s0[1] + move[1], q0[2] + t[2] * s0[2] + move[2]];
    scale[i] = part ? (part.scale ?? [1, 1, 1]) : s0;
    if (n.translation) n.translation = [after[i][0] - q0[0], after[i][1] - q0[1], after[i][2] - q0[2]];
    for (const c of n.children ?? []) visit(c);
  };
  for (const root of json.scenes[json.scene ?? 0].nodes) visit(root);
  const out = { before, after, scale };
  // The soles stay on the ground.
  const foot = nodes.findIndex((n) => n.name === 'J_Bip_L_Foot');
  const sole = after[foot][1] - before[foot][1] * scale[foot][1];
  for (const p of after) p[1] -= sole;
  const hips = nodes.findIndex((n) => n.name === 'J_Bip_C_Hips');
  const above = parent[hips] < 0 ? [0, 0, 0] : after[parent[hips]];
  // Everything hangs from the hips; the nodes above them stay at the origin.
  for (let i = parent[hips]; i >= 0; i = parent[i]) after[i] = [0, 0, 0];
  void above;
  nodes[hips].translation = [...after[hips]];
  const physics = json.extensions.VRM.secondaryAnimation;
  const mean = (s: V3): number => (s[0] + s[1] + s[2]) / 3;
  // A skirt that now reaches the knee needs the whole thigh to rest on, not its upper half.
  for (const group of physics.colliderGroups) {
    if (!/UpperLeg$/.test(nodes[group.node].name)) continue;
    const knee: V3 = nodes[nodes[group.node].children.find((c: number) => /LowerLeg$/.test(nodes[c].name))].translation;
    const s = scale[group.node];
    for (const t of [0.72, 0.88, 1.02]) group.colliders.push({ offset: { x: (knee[0] / s[0]) * t, y: (knee[1] / s[1]) * t, z: (knee[2] / s[2]) * t - 0.012 }, radius: 0.088 });
  }
  for (const group of physics.colliderGroups) {
    const s = scale[group.node];
    for (const c of group.colliders) {
      c.offset = { x: c.offset.x * s[0], y: c.offset.y * s[1], z: c.offset.z * s[2] };
      c.radius *= mean(s);
    }
  }
  return out;
}

export function reshapeMesh(
  mesh: { position: Float32Array; normal: Float32Array; joints: ArrayLike<number>; weights: ArrayLike<number>; targets: Float32Array[] },
  skinJoints: number[],
  r: Rebuilt,
  face: FaceShape | null,
  sculpt: ((p: V3) => V3) | null = null,
): void {
  const { position, normal, joints, weights, targets } = mesh;
  const count = position.length / 3;
  for (let v = 0; v < count; v++) {
    const from: V3 = [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]];
    const at = sculpt ? sculpt(from) : face ? warpFace(from, face) : from;
    if (sculpt) {
      // The surface turns with the mould: n' = J⁻ᵀ n, up to scale the cofactors of J.
      const e = 1e-3;
      const col = [0, 1, 2].map((c) => {
        const q: V3 = [...from];
        q[c] += e;
        return sculpt(q).map((x, k) => (x - at[k]) / e);
      });
      const n = [normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const [k1, k2] = [(k + 1) % 3, (k + 2) % 3];
        normal[v * 3 + k] = [0, 1, 2].reduce((sum, c) => {
          const [a, b] = [col[(c + 1) % 3], col[(c + 2) % 3]];
          return sum + n[c] * (a[k1] * b[k2] - a[k2] * b[k1]);
        }, 0);
      }
    }
    const out: V3 = [0, 0, 0];
    const grow: V3 = [0, 0, 0];
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = weights[v * 4 + k];
      if (w <= 0) continue;
      const j = skinJoints[joints[v * 4 + k]];
      sum += w;
      for (let c = 0; c < 3; c++) {
        out[c] += w * (r.after[j][c] + r.scale[j][c] * (at[c] - r.before[j][c]));
        grow[c] += w * r.scale[j][c];
      }
    }
    for (let c = 0; c < 3; c++) {
      position[v * 3 + c] = out[c] / sum;
      grow[c] /= sum;
      normal[v * 3 + c] /= grow[c];
    }
    for (const target of targets) {
      if (target[v * 3] === 0 && target[v * 3 + 1] === 0 && target[v * 3 + 2] === 0) continue;
      const to: V3 = [from[0] + target[v * 3], from[1] + target[v * 3 + 1], from[2] + target[v * 3 + 2]];
      const moved = face ? warpFace(to, face) : to;
      for (let c = 0; c < 3; c++) target[v * 3 + c] = (moved[c] - at[c]) * grow[c];
    }
  }
}
