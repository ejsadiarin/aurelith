/**
 * Connected pieces of a kit model (canopy lobes, trunk, branches), so the
 * slicer can cap each one alone. `parts` holds `[start, count]` vertex ranges
 * over the triangles in `order`.
 */
export function connectedParts(pos: ArrayLike<number>): { order: number[]; parts: Int32Array } {
  const tris = Math.floor(pos.length / 9);
  // Union triangles that share a vertex position.
  const parent = new Int32Array(tris);
  for (let t = 0; t < tris; t++) parent[t] = t;
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const owner = new Map<string, number>();
  for (let t = 0; t < tris; t++) {
    for (let k = 0; k < 3; k++) {
      const o = (t * 3 + k) * 3;
      const key = `${Math.round(pos[o] * 500)},${Math.round(pos[o + 1] * 500)},${Math.round(pos[o + 2] * 500)}`;
      const other = owner.get(key);
      if (other === undefined) owner.set(key, t);
      else parent[find(t)] = find(other);
    }
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) {
    const root = find(t);
    let list = groups.get(root);
    if (!list) groups.set(root, (list = []));
    list.push(t);
  }
  const order: number[] = [];
  const parts: number[] = [];
  for (const list of groups.values()) {
    parts.push(order.length * 3, list.length * 3);
    for (const t of list) order.push(t);
  }
  return { order, parts: Int32Array.from(parts) };
}
