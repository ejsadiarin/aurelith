/**
 * The kingdom's page over its painted ground (#265), live, so it stays crisp at any zoom: the brook, the King's Road and
 * the ways to the villages, and the capital house by house. Every position comes from the plan (`kingdomChart.ts`); only
 * the castle is a drawing of its own, seen from the front as the page's mountains are. World metres; `s` px a metre.
 */
import crestRings from '../../../assets-src/blender/world/crest.json';
import { RIVERS } from '../../world/atlas';
import { AXIS, KINGDOM, SQUARES } from '../../world/kingdom/plan';
import { drawRivers, drawWays, type Line } from './draw';
import { ROOF, type KingdomChart, type Ways } from './kingdomChart';
import { past, SHEETS } from './sheets';

const { capital: CAP, view: VIEW, lookout: LOOKOUT } = KINGDOM;

const INK = 'rgba(70, 52, 34, 0.85)';
const EDGE = 'rgba(112, 88, 56, 0.75)';
const STREET = '#efe2c2';
const IVORY = '#f8f1df';
const IVORY_SHADE = '#cfc2a6';
const WATER = '#7fc7cb';
const SHADOW = 'rgba(38, 44, 40, 0.26)';
const GOLD = '#dfae45';
const GOLD_SHADE = '#b17f2c';
const CRIMSON = '#a3283a';
/** Roofs by `ROOF`: the lit slope and the shaded one. */
const ROOFS: ReadonlyArray<readonly [string, string]> = [
  ['#7d96c6', '#5a73a8'],
  ['#8a93b4', '#666f94'],
  ['#5f7dc4', '#3e589e'],
  ['#8397ba', '#61769c'],
];
const TREES = [['#6f9f5a', '#a7c983'], ['#568a58', '#8bb57a'], ['#de9fb0', '#fae0e6']] as const;

const CELL = 150;

interface HouseCell {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  lit: Path2D[];
  shade: Path2D[];
  edge: Path2D;
}

export interface KingdomArt {
  rivers: Line[];
  streets: Line[];
  country: Line[];
  kingsRoad: Path2D;
  houses: HouseCell[];
  chart: KingdomChart;
}

const line = (pts: Float32Array): Path2D => {
  const path = new Path2D();
  for (let i = 0; i < pts.length; i += 2) if (i === 0) path.moveTo(pts[0], pts[1]);
    else path.lineTo(pts[i], pts[i + 1]);
  return path;
};
const lines = (ways: readonly Ways[]): Line[] =>
  ways.map(({ half, lines: all }) => {
    const path = new Path2D();
    for (const pts of all) path.addPath(line(pts));
    return { path, width: half * 2 };
  });

/** The sun of the map stands north-west (`paint.ts`). */
const SUN = [-0.62, -0.44] as const;

/** Each roof as two slopes, gathered by where they are, so only what is in view is drawn. */
function roofs(houses: Float32Array): HouseCell[] {
  const cells = new Map<string, HouseCell>();
  for (let i = 0; i < houses.length; i += 6) {
    const [x, z, yaw, w, d, kind] = houses.subarray(i, i + 6);
    const [i_, j_] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const key = `${i_},${j_}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = { x0: i_ * CELL - 12, z0: j_ * CELL - 12, x1: (i_ + 1) * CELL + 12, z1: (j_ + 1) * CELL + 12, lit: ROOFS.map(() => new Path2D()), shade: ROOFS.map(() => new Path2D()), edge: new Path2D() }));
    const [cx, cz, sx, sz] = [Math.cos(yaw) * (w / 2), -Math.sin(yaw) * (w / 2), Math.sin(yaw) * (d / 2), Math.cos(yaw) * (d / 2)];
    const slope = (path: Path2D, k: number): void => {
      path.moveTo(x - cx, z - cz);
      path.lineTo(x + cx, z + cz);
      path.lineTo(x + cx + sx * k, z + cz + sz * k);
      path.lineTo(x - cx + sx * k, z - cz + sz * k);
      path.closePath();
    };
    const front = sx * SUN[0] + sz * SUN[1] > 0 ? 1 : -1;
    slope(cell.lit[kind], front);
    slope(cell.shade[kind], -front);
    slope(cell.edge, 1);
    slope(cell.edge, -1);
  }
  return [...cells.values()];
}

export function kingdomArt(chart: KingdomChart): KingdomArt {
  const river = RIVERS.map((r) => {
    const path = new Path2D();
    let open = false;
    for (const n of r.nodes) {
      const on = past(SHEETS.kingdom, n.x, n.z) < -66;
      if (on) open ? path.lineTo(n.x, n.z) : path.moveTo(n.x, n.z);
      open = on;
    }
    return { path, width: r.half * 2 };
  });
  return { rivers: river, streets: lines(chart.streets), country: lines(chart.country), kingsRoad: line(chart.kingsRoad), houses: roofs(chart.houses), chart };
}

/** Everything of the page that is not painted: ways, water, fields, villages, the capital. */
export function drawKingdom(ctx: CanvasRenderingContext2D, art: KingdomArt, s: number, x0: number, z0: number, x1: number, z1: number): void {
  const px = (v: number): number => v / s;
  const { chart } = art;
  const seen = (x: number, z: number, r: number): boolean => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1;
  const circle = (x: number, z: number, r: number): void => {
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
  };
  /** In the frame of something that looks along `yaw`: x to its side, y out of its front. */
  const at = (x: number, z: number, yaw: number, draw: () => void): void => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-yaw);
    draw();
    ctx.restore();
  };

  drawFields(ctx, chart.fields, s, seen);
  drawRivers(ctx, art.rivers, s);
  drawWays(ctx, art.country, s, 1.4, 8);

  // The King's Road: broad, paved, a line of stone along each side.
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  for (const [style, width] of [[INK, KINGDOM.roadHalf * 2 + px(2)], [IVORY, KINGDOM.roadHalf * 2], [STREET, KINGDOM.roadHalf * 2 - Math.max(3.4, px(1.6))]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = Math.max(width, px(3));
    ctx.stroke(art.kingsRoad);
  }
  // Out through the rock, to Highbell's bridge.
  ctx.strokeStyle = 'rgba(112, 88, 56, 0.7)';
  ctx.lineWidth = Math.max(5, px(2));
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(VIEW.x + VIEW.r, VIEW.z);
  ctx.lineTo(KINGDOM.hall.from + 4, KINGDOM.hall.z);
  ctx.stroke();
  ctx.setLineDash([]);
  const [lx, lz] = [CAP.x + AXIS.x * LOOKOUT.at, CAP.z + AXIS.z * LOOKOUT.at];
  for (const [x, z, r] of [[VIEW.x, VIEW.z, VIEW.r], [lx, lz, LOOKOUT.r]] as const) {
    circle(x, z, r);
    ctx.fillStyle = STREET;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3 + px(1.8);
    ctx.stroke();
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (s > 0.9) {
    // The stone knights, in pairs.
    for (let i = 0; i < chart.statues.length; i += 2) {
      const [x, z] = [chart.statues[i], chart.statues[i + 1]];
      if (!seen(x, z, 4)) continue;
      ctx.beginPath();
      ctx.moveTo(x, z - 4.6);
      ctx.lineTo(x + 2.6, z);
      ctx.lineTo(x, z + 2.4);
      ctx.lineTo(x - 2.6, z);
      ctx.closePath();
      ctx.fillStyle = IVORY;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = px(1);
      ctx.stroke();
    }
  }

  drawOutworks(ctx, chart, s, seen);
  const capital = seen(CAP.x, CAP.z, CAP.r + 30);
  if (capital) drawCapital(ctx, art, s, seen, at);
  drawHouses(ctx, art.houses, s, x0, z0, x1, z1);
  if (capital) {
    drawTrees(ctx, chart.trees, s, seen);
    if (seen(...SQUARES[3].at, 130)) drawAcademy(ctx, s);
    if (seen(...SQUARES[2].at, 90)) drawStadium(ctx, s);
    drawWalls(ctx, chart, s, seen, at);
    drawCastle(ctx, s);
  }
}

type Seen = (x: number, z: number, r: number) => boolean;
type At = (x: number, z: number, yaw: number, draw: () => void) => void;

/** Corn and green in strips. */
function drawFields(ctx: CanvasRenderingContext2D, fields: Float32Array, s: number, seen: Seen): void {
  for (const corn of [0, 1]) {
    const ground = new Path2D();
    const rows = new Path2D();
    let any = false;
    for (let i = 0; i < fields.length; i += 3) {
      const [x, z, kind] = [fields[i], fields[i + 1], fields[i + 2]];
      if (kind !== corn || !seen(x, z, 14)) continue;
      any = true;
      ground.rect(x - 11, z - 9.5, 22, 19);
      for (let k = -2; k <= 2; k++) {
        rows.moveTo(x - 10, z + k * 3.6);
        rows.lineTo(x + 10, z + k * 3.6);
      }
    }
    if (!any) continue;
    ctx.fillStyle = corn ? '#ecd17a' : '#a8c86c';
    ctx.fill(ground);
    ctx.strokeStyle = corn ? 'rgba(168, 124, 44, 0.6)' : 'rgba(84, 122, 56, 0.6)';
    ctx.lineWidth = 1 / s;
    ctx.stroke(ground);
    if (s > 0.7) {
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(0.8, 0.8 / s);
      ctx.stroke(rows);
    }
  }
}

/** Piers, chimneys, watchtowers, the front's palisade and tents. */
function drawOutworks(ctx: CanvasRenderingContext2D, chart: KingdomChart, s: number, seen: Seen): void {
  const px = 1 / s;
  const { piers, fences, tents, rounded } = chart;
  ctx.strokeStyle = 'rgba(70, 50, 32, 0.85)';
  ctx.fillStyle = '#d9c8a2';
  ctx.lineWidth = px;
  for (let i = 0; i < piers.length; i += 4) {
    const [x, z, w, d] = piers.subarray(i, i + 4);
    if (!seen(x, z, d)) continue;
    ctx.fillRect(x - w / 2, z - d / 2, w, d);
    ctx.strokeRect(x - w / 2, z - d / 2, w, d);
    // A bar at its end, where the ships lie.
    ctx.fillRect(x - w * 1.3, z + d / 2 - 5, w * 2.6, 5);
    ctx.strokeRect(x - w * 1.3, z + d / 2 - 5, w * 2.6, 5);
  }
  ctx.lineCap = 'round';
  const wall = new Path2D();
  for (let i = 0; i < fences.length; i += 4) {
    const [x, z, yaw, w] = fences.subarray(i, i + 4);
    const [cx, cz] = [Math.cos(yaw) * (w / 2), -Math.sin(yaw) * (w / 2)];
    wall.moveTo(x - cx, z - cz);
    wall.lineTo(x + cx, z + cz);
  }
  ctx.strokeStyle = 'rgba(66, 44, 28, 0.9)';
  ctx.lineWidth = Math.max(3, 2.4 * px);
  ctx.stroke(wall);
  ctx.strokeStyle = '#a5794f';
  ctx.lineWidth = Math.max(1.6, 1.2 * px);
  ctx.stroke(wall);
  for (let i = 0; i < tents.length; i += 4) {
    const [x, z, r, cloth] = tents.subarray(i, i + 4);
    if (!seen(x, z, r)) continue;
    const k = r * 1.25;
    ctx.beginPath();
    ctx.moveTo(x, z - k * 1.2);
    ctx.lineTo(x + k, z + k * 0.6);
    ctx.lineTo(x - k, z + k * 0.6);
    ctx.closePath();
    ctx.fillStyle = cloth ? '#dd9a4a' : IVORY;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = px;
    ctx.stroke();
  }
  for (let i = 0; i < rounded.length; i += 3) {
    const [x, z, r] = rounded.subarray(i, i + 3);
    if (seen(x, z, r)) tower(ctx, x, z, Math.max(r, 2.4), s, ROOFS[ROOF.village]);
  }
}

/** A round tower from above: ivory wall, a cone of slates lit from the north-west. */
function tower(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, s: number, roof: readonly [string, string]): void {
  ctx.fillStyle = IVORY;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.min(r * 0.4, 1 / s);
  ctx.beginPath();
  ctx.arc(x, z, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = roof[1];
  ctx.beginPath();
  ctx.arc(x, z, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = roof[0];
  ctx.beginPath();
  ctx.moveTo(x, z);
  ctx.arc(x, z, r * 0.78, Math.PI * 0.72, Math.PI * 1.68);
  ctx.closePath();
  ctx.fill();
}

function drawHouses(ctx: CanvasRenderingContext2D, cells: readonly HouseCell[], s: number, x0: number, z0: number, x1: number, z1: number): void {
  const near = s > 0.75;
  for (const cell of cells) {
    if (cell.x1 < x0 || cell.x0 > x1 || cell.z1 < z0 || cell.z0 > z1) continue;
    if (near) {
      ctx.save();
      ctx.translate(1.5, 1.7);
      ctx.fillStyle = SHADOW;
      ctx.fill(cell.edge);
      ctx.restore();
    }
    for (let k = 0; k < ROOFS.length; k++) {
      ctx.fillStyle = ROOFS[k][0];
      ctx.fill(cell.lit[k]);
      ctx.fillStyle = ROOFS[k][1];
      ctx.fill(cell.shade[k]);
    }
    // From afar the ink would drown the roofs.
    ctx.strokeStyle = near ? 'rgba(38, 44, 70, 0.8)' : 'rgba(38, 44, 70, 0.34)';
    ctx.lineWidth = (near ? Math.min(1, s * 0.75) : 0.6) / s;
    ctx.stroke(cell.edge);
  }
}

function drawTrees(ctx: CanvasRenderingContext2D, trees: Float32Array, s: number, seen: Seen): void {
  if (s < 0.6) return;
  const bodies = TREES.map(() => new Path2D());
  const lights = TREES.map(() => new Path2D());
  for (let i = 0; i < trees.length; i += 4) {
    const [x, z, r, kind] = trees.subarray(i, i + 4);
    if (!seen(x, z, r)) continue;
    bodies[kind].moveTo(x + r, z);
    bodies[kind].arc(x, z, r, 0, Math.PI * 2);
    lights[kind].moveTo(x + r * 0.2, z - r * 0.35);
    lights[kind].arc(x - r * 0.28, z - r * 0.35, r * 0.48, 0, Math.PI * 2);
  }
  ctx.strokeStyle = 'rgba(38, 48, 36, 0.6)';
  ctx.lineWidth = Math.min(0.9 / s, 0.8);
  TREES.forEach(([body, light], k) => {
    ctx.fillStyle = body;
    ctx.fill(bodies[k]);
    ctx.stroke(bodies[k]);
    ctx.fillStyle = light;
    ctx.fill(lights[k]);
  });
}

/** The capital's ground: moat, streets, squares, pools, stalls. */
function drawCapital(ctx: CanvasRenderingContext2D, art: KingdomArt, s: number, seen: Seen, at: At): void {
  const px = 1 / s;
  const { chart } = art;
  const ring = (r: number, width: number, style: string): void => {
    ctx.beginPath();
    ctx.arc(CAP.x, CAP.z, r, 0, Math.PI * 2);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  // Streets: all edges first, so that crossings lie open.
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const rounds = (grow: number): void => {
    for (let i = 0; i < chart.rounds.length; i += 4) {
      const [x, z, r, hole] = chart.rounds.subarray(i, i + 4);
      if (Math.hypot(x - CAP.x, z - CAP.z) > CAP.r || !seen(x, z, r)) continue;
      ctx.beginPath();
      ctx.arc(x, z, r + grow, 0, Math.PI * 2);
      if (hole) ctx.arc(x, z, Math.max(0, hole - grow), 0, Math.PI * 2, true);
      ctx.fill();
    }
  };
  ctx.strokeStyle = EDGE;
  for (const { path, width } of art.streets) {
    ctx.lineWidth = width + 1.3 * px;
    ctx.stroke(path);
  }
  ctx.fillStyle = EDGE;
  rounds(0.65 * px);
  ctx.strokeStyle = STREET;
  for (const { path, width } of art.streets) {
    ctx.lineWidth = width - 0.3 * px;
    ctx.stroke(path);
  }
  ctx.fillStyle = STREET;
  rounds(0);
  // The moat over the lanes that run down to it; its bridges over the moat.
  const { from, to } = CAP.moat;
  const middle = (from + to) / 2;
  ring(middle, to - from + 2.4 + px, 'rgba(52, 74, 70, 0.75)');
  ring(middle, to - from + 2, IVORY_SHADE);
  ring(middle, to - from - 1, WATER);
  ring(from + 2.6, 2.6, 'rgba(58, 118, 134, 0.35)');
  if (s > 0.7) {
    ctx.setLineDash([16, 24]);
    ring(middle + 2, Math.max(0.7, px), 'rgba(242, 251, 244, 0.8)');
    ctx.setLineDash([]);
  }
  if (s > 0.75) {
    // A ring of darker slabs in each open square.
    ctx.strokeStyle = 'rgba(164, 134, 88, 0.5)';
    ctx.lineWidth = Math.max(0.6, px * 0.9);
    for (const q of SQUARES) {
      if (q.id === 'lists' || q.id === 'school' || !seen(...q.at, q.r)) continue;
      for (const k of [0.9, 0.42]) {
        ctx.beginPath();
        ctx.arc(q.at[0], q.at[1], q.r * k, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  for (let i = 0; i < chart.bridges.length; i += 4) {
    const [x, z, yaw, size] = chart.bridges.subarray(i, i + 4);
    if (!seen(x, z, 30)) continue;
    const [w, d] = [19 * size, (Math.hypot(x - CAP.x, z - CAP.z) < CAP.r ? 25 : 22) * size];
    at(x, z, yaw, () => {
      ctx.fillStyle = IVORY;
      ctx.strokeStyle = INK;
      ctx.lineWidth = px;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.fillStyle = STREET;
      ctx.fillRect(-w / 2 + 2.4, -d / 2, w - 4.8, d);
    });
  }
  // Fountains and the park's pond.
  for (let i = 0; i < chart.pools.length; i += 4) {
    const [x, z, r, inner] = chart.pools.subarray(i, i + 4);
    // The two beside the castle's front would peep out from under its drawing.
    if (inner || r < 4 || Math.hypot(x - CAP.x, z - CAP.z) < CAP.hill || !seen(x, z, r)) continue;
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
    ctx.fillStyle = WATER;
    ctx.fill();
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.7 * px;
    ctx.beginPath();
    ctx.arc(x, z, r + 0.9, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (s < 0.6) return;
  for (let i = 0; i < chart.stalls.length; i += 3) {
    const [x, z, yaw] = chart.stalls.subarray(i, i + 3);
    if (!seen(x, z, 4)) continue;
    at(x, z, yaw, () => {
      ctx.fillStyle = i % 2 ? CRIMSON : '#e3a24a';
      ctx.fillRect(-2.4, -1.9, 4.8, 3.8);
      ctx.fillStyle = IVORY;
      ctx.fillRect(-0.8, -1.9, 1.6, 3.8);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.min(px, 0.6);
      ctx.strokeRect(-2.4, -1.9, 4.8, 3.8);
    });
  }
}

/** Both walls with their battlements, towers and gatehouses. */
function drawWalls(ctx: CanvasRenderingContext2D, chart: KingdomChart, s: number, seen: Seen, at: At): void {
  const px = 1 / s;
  const base = Math.atan2(AXIS.z, AXIS.x);
  for (const [r, thick] of [[CAP.inner + 2, 4.6], [CAP.r, 7]] as const) {
    const gap = 9 / r;
    const arcs = (add: number): void => {
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = base + (k * Math.PI) / 2;
        ctx.moveTo(CAP.x + Math.cos(a + gap) * (r + add), CAP.z + Math.sin(a + gap) * (r + add));
        ctx.arc(CAP.x, CAP.z, r + add, a + gap, a + Math.PI / 2 - gap);
      }
    };
    ctx.lineCap = 'butt';
    // Its shadow falls south-east.
    ctx.save();
    ctx.translate(2.6, 3);
    arcs(0);
    ctx.strokeStyle = SHADOW;
    ctx.lineWidth = thick + 1;
    ctx.stroke();
    ctx.restore();
    arcs(0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = thick + 1.7 * px;
    ctx.stroke();
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = thick;
    ctx.stroke();
    if (s > 0.8) {
      // The walk behind the battlements.
      arcs(-thick * 0.12);
      ctx.strokeStyle = IVORY_SHADE;
      ctx.lineWidth = thick * 0.34;
      ctx.stroke();
      arcs(thick * 0.38);
      ctx.strokeStyle = 'rgba(90, 70, 46, 0.65)';
      ctx.lineWidth = thick * 0.2;
      ctx.setLineDash([1.5, 1.9]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (let i = 0; i < chart.towers.length; i += 3) {
    const [x, z, r] = chart.towers.subarray(i, i + 3);
    if (seen(x, z, r)) tower(ctx, x, z, r, s, ROOFS[ROOF.noble]);
  }
  for (let i = 0; i < chart.gates.length; i += 4) {
    const [x, z, yaw, great] = chart.gates.subarray(i, i + 4);
    if (!seen(x, z, 26)) continue;
    const k = great ? 1 : 0.74;
    at(x, z, yaw, () => {
      ctx.fillStyle = IVORY;
      ctx.strokeStyle = INK;
      ctx.lineWidth = px;
      ctx.fillRect(-11 * k, -6 * k, 22 * k, 12 * k);
      ctx.strokeRect(-11 * k, -6 * k, 22 * k, 12 * k);
      ctx.fillStyle = CRIMSON;
      ctx.fillRect(-11 * k, -1 * k, 22 * k, 2 * k);
    });
    for (const side of [-1, 1]) tower(ctx, x + Math.cos(yaw) * side * 14 * k, z - Math.sin(yaw) * side * 14 * k, 8 * k, s, ROOFS[ROOF.noble]);
  }
}

/** The frame of a place that looks to the castle: x to its left, y away from the castle. */
function facing(ctx: CanvasRenderingContext2D, [x, z]: readonly [number, number], draw: (sun: (nx: number, ny: number) => boolean) => void): void {
  const long = Math.hypot(CAP.x - x, CAP.z - z);
  const [c, d] = [(CAP.x - x) / long, (CAP.z - z) / long];
  ctx.save();
  ctx.translate(x, z);
  // (q, f): f toward the castle, q beside it, as the plan counts them.
  ctx.transform(-d, c, c, d, 0, 0);
  draw((nq, nf) => (-d * nq + c * nf) * SUN[0] + (c * nq + d * nf) * SUN[1] > 0);
  ctx.restore();
}

/** Halls of the academy: middle (q, f), half as wide along q and f; the ridge runs along the longer side. From caldrath_academy.py and caldrath_campus.py. */
const HALLS: ReadonlyArray<readonly [q: number, f: number, w: number, d: number]> = [
  [0, -55, 47, 8.5],
  [54, -30, 7.5, 23], [-54, -30, 7.5, 23], [54, 19, 7.5, 15.5], [-54, 19, 7.5, 15.5],
  [28.5, 38, 24, 5.4], [-28.5, 38, 24, 5.4],
  [93, -37, 17, 24], [-94, -52, 19, 10.5], [-82, 25, 7.5, 15.5], [-108, 25, 6.5, 15.5],
];

function drawAcademy(ctx: CanvasRenderingContext2D, s: number): void {
  const px = 1 / s;
  facing(ctx, SQUARES[3].at, (sun) => {
    // The drill ground's sand, with its butts.
    ctx.fillStyle = '#ecd29a';
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = px;
    ctx.fillRect(74, -3, 38, 46);
    ctx.strokeRect(74, -3, 38, 46);
    if (s > 0.9) {
      ctx.strokeStyle = 'rgba(120, 78, 42, 0.8)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (const f of [16, 25]) {
        ctx.moveTo(80, f);
        ctx.lineTo(106, f);
      }
      ctx.stroke();
    }
    const [lit, shade] = ROOFS[ROOF.noble];
    for (const [q, f, w, d] of HALLS) {
      ctx.fillStyle = SHADOW;
      ctx.fillRect(q - w - 1.6, f - d + 1.6, w * 2, d * 2);
      const along = w > d;
      const first = along ? sun(0, -1) : sun(-1, 0);
      ctx.fillStyle = first ? lit : shade;
      ctx.fillRect(q - w, f - d, along ? w * 2 : w, along ? d : d * 2);
      ctx.fillStyle = first ? shade : lit;
      if (along) ctx.fillRect(q - w, f, w * 2, d);
      else ctx.fillRect(q, f - d, w, d * 2);
      ctx.strokeStyle = 'rgba(30, 38, 70, 0.9)';
      ctx.lineWidth = px;
      ctx.strokeRect(q - w, f - d, w * 2, d * 2);
      ctx.strokeStyle = IVORY;
      ctx.lineWidth = Math.max(0.7, 0.8 * px);
      ctx.beginPath();
      if (along) {
        ctx.moveTo(q - w, f);
        ctx.lineTo(q + w, f);
      } else {
        ctx.moveTo(q, f - d);
        ctx.lineTo(q, f + d);
      }
      ctx.stroke();
    }
    // Four stone ribs over the great hall, and its clock tower.
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (const q of [-34, -19, 19, 34]) {
      ctx.moveTo(q, -64.5);
      ctx.lineTo(q, -44.5);
    }
    ctx.stroke();
    ctx.fillStyle = IVORY;
    ctx.strokeStyle = INK;
    ctx.lineWidth = px;
    ctx.fillRect(-8.5, -58, 17, 17);
    ctx.strokeRect(-8.5, -58, 17, 17);
    for (const [corners, colour] of [[[-7, -56.5, 7, -56.5], sun(0, -1)], [[7, -56.5, 7, -42.5], sun(1, 0)], [[7, -42.5, -7, -42.5], sun(0, 1)], [[-7, -42.5, -7, -56.5], sun(-1, 0)]] as const) {
      ctx.beginPath();
      ctx.moveTo(corners[0], corners[1]);
      ctx.lineTo(corners[2], corners[3]);
      ctx.lineTo(0, -49.5);
      ctx.closePath();
      ctx.fillStyle = colour ? lit : shade;
      ctx.fill();
    }
  });
  // Round towers and the library's dome turn with the page's own sun.
  const [cx, cz] = SQUARES[3].at;
  const long = Math.hypot(CAP.x - cx, CAP.z - cz);
  const [c, d] = [(CAP.x - cx) / long, (CAP.z - cz) / long];
  for (const [q, f, r] of [[54, 38, 7], [-54, 38, 7], [7, 41, 4.6], [-7, 41, 4.6], [53, -56, 7], [-91, -16, 17]] as const) {
    tower(ctx, cx + c * f - d * q, cz + d * f + c * q, r, s, ROOFS[ROOF.noble]);
  }
}

function drawStadium(ctx: CanvasRenderingContext2D, s: number): void {
  const px = 1 / s;
  facing(ctx, SQUARES[2].at, () => {
    const oval = (k: number): void => {
      ctx.beginPath();
      ctx.ellipse(0, 0, 46 + 36 * k, 26 + 36 * k, 0, 0, Math.PI * 2);
    };
    oval(1);
    ctx.fillStyle = IVORY;
    ctx.fill();
    // Red sails over the tiers, between white ones.
    for (let i = 0; i < 12; i += 2) {
      const [a, b] = [((i + 0.25) / 12) * Math.PI * 2, ((i + 1.45) / 12) * Math.PI * 2];
      ctx.beginPath();
      ctx.ellipse(0, 0, 80, 60, 0, a, b);
      const t = b + 0.42;
      ctx.lineTo(Math.cos(t) * 57, Math.sin(t) * 37);
      ctx.closePath();
      ctx.fillStyle = '#c04350';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(150, 112, 66, 0.6)';
    ctx.lineWidth = Math.max(0.6, 0.8 * px);
    for (const k of s > 0.8 ? [0.18, 0.36, 0.54, 0.76] : [0.4]) {
      oval(k);
      ctx.stroke();
    }
    oval(0);
    ctx.fillStyle = '#efcf8c';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = px;
    ctx.stroke();
    // The tilt down its middle.
    ctx.strokeStyle = '#b8863c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.lineTo(30, 0);
    ctx.stroke();
    oval(1);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4 * px;
    ctx.stroke();
  });
  const [cx, cz] = SQUARES[2].at;
  const long = Math.hypot(CAP.x - cx, CAP.z - cz);
  const [c, d] = [(CAP.x - cx) / long, (CAP.z - cz) / long];
  for (const q of [-78, 78]) for (const f of [-11, 11]) tower(ctx, cx + c * f - d * q, cz + d * f + c * q, 6, s, ROOFS[ROOF.noble]);
}

/* The castle ---------------------------------------------------------------- */

/** A drawn tower from its front: foot at (x, y), battlements, a cone or an open crown. Heights upward. */
function keep(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cone: number, ink: number, gold = false): void {
  const half = w / 2;
  ctx.fillStyle = IVORY;
  ctx.fillRect(x - half, y - h, w, h);
  ctx.fillStyle = IVORY_SHADE;
  ctx.fillRect(x + w * 0.12, y - h, w * 0.38, h);
  // The crown stands out a little.
  const top = y - h;
  const out = half * 1.2;
  const lift = w * 0.3;
  ctx.fillStyle = IVORY;
  ctx.fillRect(x - out, top - lift, out * 2, lift);
  ctx.fillStyle = IVORY_SHADE;
  ctx.fillRect(x + w * 0.14, top - lift, out - w * 0.14, lift);
  ctx.strokeStyle = INK;
  ctx.lineWidth = ink;
  ctx.strokeRect(x - half, top, w, h);
  ctx.strokeRect(x - out, top - lift, out * 2, lift);
  if (cone > 0) {
    const eave = half * 1.32;
    const [lit, shade] = gold ? [GOLD, GOLD_SHADE] : ['#5474c6', '#34509c'];
    const roof = top - lift;
    ctx.fillStyle = lit;
    ctx.beginPath();
    ctx.moveTo(x, roof - cone);
    ctx.lineTo(x + eave, roof);
    ctx.lineTo(x - eave, roof);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(x, roof - cone);
    ctx.lineTo(x + eave, roof);
    ctx.lineTo(x + w * 0.1, roof);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - eave, roof);
    ctx.lineTo(x, roof - cone);
    ctx.lineTo(x + eave, roof);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = ink * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, roof - cone);
    ctx.lineTo(x, roof - cone - w * 0.4);
    ctx.stroke();
  } else {
    ctx.fillStyle = IVORY;
    for (let k = -2; k <= 2; k += 2) {
      ctx.fillRect(x + (k * out) / 2.5 - out * 0.18, top - lift - w * 0.16, out * 0.36, w * 0.16);
      ctx.strokeRect(x + (k * out) / 2.5 - out * 0.18, top - lift - w * 0.16, out * 0.36, w * 0.16);
    }
  }
  // A window.
  ctx.fillStyle = '#3f4a7a';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.12, top + w * 0.62, w * 0.09, w * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The royal castle on its hill: the white keep with its golden roof, three great arches over a blue hall, the gate, the ring of towers. */
function drawCastle(ctx: CanvasRenderingContext2D, s: number): void {
  const ink = Math.max(0.35, Math.min(1.5, 0.95 / s));
  ctx.save();
  ctx.translate(CAP.x, CAP.z + 26);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  // The court's wall, half hidden behind the hall.
  ctx.beginPath();
  ctx.ellipse(0, -14, 58, 40, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e9dcbc';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4 + ink * 2;
  ctx.stroke();
  ctx.strokeStyle = IVORY;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  for (const [x, y, h] of [[-46, -36, 15], [-24, -49, 17], [24, -49, 17], [46, -36, 15]] as const) keep(ctx, x, y, 8, h, 14, ink);

  // The great keep behind, its watchtower with the golden roof.
  keep(ctx, -30, -12, 25, 44, 0, ink);
  keep(ctx, -33, -58, 10, 24, 22, ink, true);

  // The hall under three arches.
  ctx.fillStyle = IVORY_SHADE;
  ctx.fillRect(-20, -22, 54, 22);
  ctx.strokeStyle = INK;
  ctx.lineWidth = ink;
  ctx.strokeRect(-20, -22, 54, 22);
  ctx.beginPath();
  ctx.moveTo(-22, -22);
  ctx.lineTo(-17, -42);
  ctx.lineTo(31, -42);
  ctx.lineTo(36, -22);
  ctx.closePath();
  ctx.fillStyle = '#4766b8';
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(28, 40, 88, 0.45)';
  ctx.lineWidth = ink * 0.8;
  ctx.beginPath();
  for (const k of [0.3, 0.55, 0.8]) {
    ctx.moveTo(-17 - 5 * k, -42 + 20 * k);
    ctx.lineTo(31 + 5 * k, -42 + 20 * k);
  }
  ctx.stroke();
  for (const [x, h] of [[-12, 58], [7, 66], [26, 58]] as const) {
    const arch = new Path2D(`M${x - 9} 0C${x - 9} ${-h * 0.62} ${x - 5} ${-h * 0.86} ${x} ${-h}C${x + 5} ${-h * 0.86} ${x + 9} ${-h * 0.62} ${x + 9} 0`);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.6 + ink * 2;
    ctx.stroke(arch);
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 3.6;
    ctx.stroke(arch);
  }

  // The front: two gate towers, the wall between them, the pointed gate.
  ctx.fillStyle = IVORY;
  ctx.strokeStyle = INK;
  ctx.lineWidth = ink;
  ctx.fillRect(-19, -20, 44, 28);
  ctx.strokeRect(-19, -20, 44, 28);
  ctx.fillStyle = GOLD;
  ctx.fillRect(-19, -17, 44, 1.6);
  for (let x = -17; x < 23; x += 5) {
    ctx.fillStyle = IVORY;
    ctx.fillRect(x, -23, 3, 3);
    ctx.strokeRect(x, -23, 3, 3);
  }
  ctx.beginPath();
  ctx.moveTo(-5, 8);
  ctx.lineTo(-5, -4);
  ctx.quadraticCurveTo(-4, -11, 3, -14);
  ctx.quadraticCurveTo(10, -11, 11, -4);
  ctx.lineTo(11, 8);
  ctx.closePath();
  ctx.fillStyle = '#3a3242';
  ctx.fill();
  ctx.stroke();
  keep(ctx, -22, 10, 14, 36, 0, ink);
  keep(ctx, 28, 10, 14, 40, 26, ink);
  for (const x of [-24, 26]) {
    ctx.fillStyle = CRIMSON;
    ctx.beginPath();
    ctx.moveTo(x - 2.4, -16);
    ctx.lineTo(x + 2.4, -16);
    ctx.lineTo(x + 2.4, -3);
    ctx.lineTo(x, 0);
    ctx.lineTo(x - 2.4, -3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = ink;
    ctx.stroke();
  }
  // The curtain wall's front, low before it all.
  for (const [x, y, h] of [[-52, 2, 13], [55, 2, 13], [-40, 17, 13], [44, 17, 13]] as const) keep(ctx, x, y, 8.5, h, 14, ink);
  ctx.restore();
}

/* The crest ------------------------------------------------------------------ */

/** The country's sign, the white dragon (Astra's sheet, traced in crest.json; its y runs up), one unit tall about 0. */
export const CREST_PATH = (crestRings as unknown as number[][][][]).flatMap((shape) => shape.map((ring) => `M${ring.map(([x, y]) => `${(x * 24).toFixed(2)} ${(-y * 24).toFixed(2)}`).join('L')}Z`)).join('');
/** A shield round it, in the same 24-unit square. */
export const SHIELD_PATH = 'M-13.500 -16C-8 -15 -3.500 -16 0 -18.500C3.500 -16 8 -15 13.500 -16V1.500C13.500 9.500 7.500 14.500 0 18.500C-7.500 14.500 -13.500 9.500 -13.500 1.500Z';
let crest: Path2D | null = null;
let shield: Path2D | null = null;

/** The crest on its crimson shield, `size` px tall. */
export function drawCrest(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  crest ??= new Path2D(CREST_PATH);
  shield ??= new Path2D(SHIELD_PATH);
  const k = size / 37;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#8f2436';
  ctx.fill(shield);
  ctx.strokeStyle = '#5b3a1a';
  ctx.lineWidth = 2.6;
  ctx.stroke(shield);
  ctx.strokeStyle = '#e2c177';
  ctx.lineWidth = 1.5;
  ctx.stroke(shield);
  ctx.fillStyle = '#fdf8ea';
  ctx.scale(0.92, 0.92);
  ctx.fill(crest, 'evenodd');
  ctx.restore();
}
