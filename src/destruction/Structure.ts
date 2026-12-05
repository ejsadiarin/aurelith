/**
 * Structural integrity (#22): a building is an assembly of members (its
 * `MeshBuilder` parts: footing, wall bays, posts, beams, rafters, roof).
 *
 * Each member lists what it rests on; members touching the ground are
 * anchored. After damage the graph is re-solved:
 * - BFS from the live anchors: anything no longer reachable falls;
 * - loads flow down (a member's weight plus a share of what rests on it,
 *   split between its live supports); a member carrying more than its
 *   capacity (1.6× its intact load) gives way;
 * - a member that lost most of its supports but still hangs on sags first.
 *
 * Pure data: no scene or physics; unit-tested on a synthetic house.
 */

export interface MemberBox {
  min: [number, number, number];
  max: [number, number, number];
  mass: number;
}

export interface SupportGraph {
  /** supports[i]: members i rests on. */
  supports: number[][];
  anchored: boolean[];
  mass: number[];
  /** Load each member can carry before it gives way. */
  capacity: number[];
  /** Supports at build time (sag test). */
  initialSupports: number[];
  /** Bottom height of each member (load order). */
  bottom: number[];
}

export interface GraphOptions {
  /** Members whose bottom is within this of the ground are anchored (m). */
  groundTolerance?: number;
  /** Gap allowed between a member's bottom and the top of what holds it (m). */
  contactTolerance?: number;
  /** Capacity as a multiple of the intact load. */
  safety?: number;
}

export interface Verdict {
  /** Cut off from every anchor: falls. */
  unsupported: number[];
  /** Carrying more than its capacity: gives way. */
  overloaded: number[];
  /** Lost more than half its supports but still held: tilts first. */
  sagging: number[];
  load: number[];
}

function overlapXZ(a: MemberBox, b: MemberBox, pad: number): boolean {
  return a.min[0] - pad <= b.max[0] && b.min[0] - pad <= a.max[0] && a.min[2] - pad <= b.max[2] && b.min[2] - pad <= a.max[2];
}

/** Volume of the overlap of two boxes, each grown by `pad`. */
function overlapVolume(a: MemberBox, b: MemberBox, pad: number): number {
  let v = 1;
  for (let k = 0; k < 3; k++) {
    const d = Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) + pad * 2;
    if (d <= 0) return 0;
    v *= d;
  }
  return v;
}

/** Does `a` rest on `b`? b starts lower and its top reaches a's lower part. */
export function restsOn(a: MemberBox, b: MemberBox, tolerance: number): boolean {
  if (!overlapXZ(a, b, tolerance)) return false;
  if (b.min[1] >= a.min[1] - 0.02) return false;
  const h = a.max[1] - a.min[1];
  return b.max[1] >= a.min[1] - tolerance && b.max[1] <= a.min[1] + Math.max(tolerance, h * 0.75);
}

export function buildSupportGraph(boxes: MemberBox[], groundY: number, options: GraphOptions = {}): SupportGraph {
  const groundTol = options.groundTolerance ?? 0.25;
  const contact = options.contactTolerance ?? 0.3;
  const safety = options.safety ?? 1.6;
  const n = boxes.length;
  const supports: number[][] = [];
  const anchored: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const a = boxes[i];
    anchored.push(a.min[1] <= groundY + groundTol);
    const list: number[] = [];
    if (!anchored[i]) {
      let top = -Infinity;
      for (let j = 0; j < n; j++) {
        if (j === i || !restsOn(a, boxes[j], contact)) continue;
        list.push(j);
        top = Math.max(top, boxes[j].max[1]);
      }
      // It rests on the highest of them: a roof on its beams, not the posts under them.
      for (let k = list.length - 1; k >= 0; k--) if (boxes[list[k]].max[1] < top - 0.12) list.splice(k, 1);
    }
    supports.push(list);
  }
  // Anything left floating at build time is set into whatever encloses it (a
  // window in a wall, a sign on its bracket, #24), else rests on the lowest
  // member under it, so an intact building always stands.
  for (let i = 0; i < n; i++) {
    if (anchored[i] || supports[i].length > 0) continue;
    let host = -1;
    let most = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const v = overlapVolume(boxes[i], boxes[j], 0.05);
      if (v > most) {
        most = v;
        host = j;
      }
    }
    if (host >= 0) {
      supports[i].push(host);
      continue;
    }
    let best = -1;
    for (let j = 0; j < n; j++) {
      if (j === i || boxes[j].min[1] >= boxes[i].min[1] || !overlapXZ(boxes[i], boxes[j], contact)) continue;
      if (best < 0 || boxes[j].min[1] < boxes[best].min[1]) best = j;
    }
    if (best >= 0) supports[i].push(best);
    else anchored[i] = true;
  }
  const graph: SupportGraph = {
    supports,
    anchored,
    mass: boxes.map((b) => b.mass),
    capacity: new Array<number>(n).fill(Infinity),
    initialSupports: supports.map((s) => s.length),
    bottom: boxes.map((b) => b.min[1]),
  };
  const intact = solve(graph, new Array<boolean>(n).fill(true)).load;
  graph.capacity = intact.map((l, i) => Math.max(l * safety, graph.mass[i] * 2));
  return graph;
}

/** Add a member (e.g. the top half of a cut post) with explicit supports. */
export function addMember(graph: SupportGraph, mass: number, bottom: number, supports: number[], anchored: boolean, capacity: number): number {
  graph.supports.push(supports);
  graph.anchored.push(anchored);
  graph.mass.push(mass);
  graph.capacity.push(capacity);
  graph.initialSupports.push(supports.length);
  graph.bottom.push(bottom);
  return graph.supports.length - 1;
}

/** Re-solve the graph for the members still standing (`alive`). */
export function solve(graph: SupportGraph, alive: boolean[]): Verdict {
  const n = graph.supports.length;
  // Who rests on whom, reversed: supporter → dependents.
  const dependents: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) for (const j of graph.supports[i]) dependents[j].push(i);
  const held = new Array<boolean>(n).fill(false);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (alive[i] && graph.anchored[i]) {
      held[i] = true;
      queue.push(i);
    }
  }
  while (queue.length > 0) {
    const j = queue.shift()!;
    for (const i of dependents[j]) {
      if (held[i] || !alive[i]) continue;
      held[i] = true;
      queue.push(i);
    }
  }
  const unsupported: number[] = [];
  for (let i = 0; i < n; i++) if (alive[i] && !held[i]) unsupported.push(i);

  // Loads flow downward: highest members first.
  const order: number[] = [];
  for (let i = 0; i < n; i++) if (held[i]) order.push(i);
  order.sort((a, b) => graph.bottom[b] - graph.bottom[a]);
  const load = new Array<number>(n).fill(0);
  for (const i of order) load[i] += graph.mass[i];
  for (const i of order) {
    if (graph.anchored[i]) continue;
    let live = 0;
    for (const j of graph.supports[i]) if (held[j]) live++;
    if (live === 0) continue;
    const share = load[i] / live;
    for (const j of graph.supports[i]) if (held[j]) load[j] += share;
  }
  const overloaded: number[] = [];
  const sagging: number[] = [];
  for (const i of order) {
    if (load[i] > graph.capacity[i] + 1e-9) overloaded.push(i);
    if (graph.anchored[i] || graph.initialSupports[i] < 2) continue;
    let live = 0;
    for (const j of graph.supports[i]) if (held[j]) live++;
    if (live * 2 < graph.initialSupports[i]) sagging.push(i);
  }
  return { unsupported, overloaded, sagging, load };
}
