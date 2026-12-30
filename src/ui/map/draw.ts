/**
 * What is drawn over the painted ground (#137), live, so it stays crisp at any
 * zoom: rivers and lakes, roads, the pier, the Court's floor (all in world
 * metres), and the marks, names, compass and scale (in screen pixels).
 */
import { inland, RIVERS } from '../../world/atlas';
import { emberwickPlacements } from '../../world/village/Emberwick';
import { lastlightPlacements } from '../../world/village/Lastlight';
import { HOME } from '../../world/village/home';
import { PIER } from '../../world/anime/sites';
import { COURT } from '../../world/court';
import { EMBER_BROOK, LAKE, PATH_SPECS, pondRadiusAt, STREAM_NODES, STREAM_WIDTH, WATER_BODIES, type WaterBody } from '../../world/Terrain';
import type { PlaceIcon } from './places';

const WATER = '#86c6c5';
const WATER_DEEP = '#6fb2ba';
const ICE = '#d3e8ee';
const BANK = 'rgba(52, 74, 70, 0.62)';

/** Paths inside the valley and Emberwick's own come before the roads between the lands. */
const OPEN_ROAD = PATH_SPECS.findIndex((p) => p.name === 'Shore Road');

export interface Line {
  path: Path2D;
  /** Metres wide. */
  width: number;
}

const poly = (points: ReadonlyArray<readonly [number, number]>): Path2D => {
  const path = new Path2D();
  points.forEach(([x, z], i) => (i === 0 ? path.moveTo(x, z) : path.lineTo(x, z)));
  return path;
};

const pond = (body: WaterBody, scale = 1): Path2D => {
  const path = new Path2D();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = pondRadiusAt(a, body) * scale;
    const x = body.x + Math.cos(a) * r * body.squash;
    const z = body.z + (Math.sin(a) * r) / body.squash;
    if (i === 0) path.moveTo(x, z);
    else path.lineTo(x, z);
  }
  path.closePath();
  return path;
};

/** The vector shapes, built once. */
export function shapes(): { rivers: Line[]; lakes: Array<{ shore: Path2D; inner: Path2D; body: WaterBody }>; paths: Line[]; roads: Line[]; houses: ReturnType<typeof emberwickPlacements> } {
  // Rivers end where they meet the sea.
  const nodes = (list: ReadonlyArray<{ x: number; z: number }>): Path2D => poly(list.filter((n) => inland(n.x, n.z) > -3).map((n) => [n.x, n.z] as const));
  return {
    rivers: [...RIVERS.map((r) => ({ path: nodes(r.nodes), width: r.half * 2 })), { path: nodes(EMBER_BROOK), width: 2.6 }, { path: nodes(STREAM_NODES), width: STREAM_WIDTH * 2 }],
    lakes: WATER_BODIES.map((body) => ({ shore: pond(body), inner: pond(body, 0.82), body })),
    paths: PATH_SPECS.slice(0, OPEN_ROAD).map((p) => ({ path: poly(p.points), width: p.width * 2 })),
    roads: PATH_SPECS.slice(OPEN_ROAD).map((p) => ({ path: poly(p.points), width: p.width * 2 })),
    houses: [...emberwickPlacements(), ...lastlightPlacements(), { kind: 'cottage', variant: 0, x: HOME.x, z: HOME.z, scale: 1.42, yaw: HOME.yaw, seed: 0 }],
  };
}

export type Shapes = ReturnType<typeof shapes>;

/** Running water in its banks (world metres; `s` screen px a metre). */
export function drawRivers(ctx: CanvasRenderingContext2D, rivers: readonly Line[], s: number): void {
  const px = (v: number): number => v / s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Banks first, then all the water over them, so meeting waters join.
  ctx.strokeStyle = BANK;
  for (const river of rivers) {
    ctx.lineWidth = Math.max(river.width, px(1.4)) + px(1.8);
    ctx.stroke(river.path);
  }
  ctx.strokeStyle = WATER;
  for (const river of rivers) {
    ctx.lineWidth = Math.max(river.width, px(1.4));
    ctx.stroke(river.path);
  }
  if (s > 0.6) {
    // Threads of light running with the water.
    ctx.strokeStyle = 'rgba(242, 251, 244, 0.7)';
    ctx.lineWidth = px(1.1);
    ctx.setLineDash([px(13), px(21)]);
    for (const river of rivers) if (river.width * s > 5) ctx.stroke(river.path);
    ctx.setLineDash([]);
  }
}

/** A pale road on a brown edge, at least and at most so many px wide. */
export function drawWays(ctx: CanvasRenderingContext2D, lines: readonly Line[], s: number, least: number, most: number): void {
  const wide = (line: Line): number => Math.min(most, Math.max(least, line.width * s));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(104, 78, 48, 0.6)';
  for (const line of lines) {
    ctx.lineWidth = (wide(line) + 1.8) / s;
    ctx.stroke(line.path);
  }
  ctx.strokeStyle = '#f7ebcb';
  for (const line of lines) {
    ctx.lineWidth = wide(line) / s;
    ctx.stroke(line.path);
  }
}

/** Water and ways, with the context set to world metres; `s` is screen px per metre. */
export function drawGroundLines(ctx: CanvasRenderingContext2D, all: Shapes, s: number): void {
  const px = (v: number): number => v / s;
  drawRivers(ctx, all.rivers, s);
  for (const { shore, inner, body } of all.lakes) {
    const ice = body.kind === 'pond' && body.depth === 2.2;
    ctx.fillStyle = ice ? ICE : WATER;
    ctx.fill(shore);
    ctx.lineWidth = px(1.5);
    ctx.strokeStyle = BANK;
    ctx.stroke(shore);
    if (body.radius * s > 9) {
      // A water line just inside the shore, as the sea has.
      ctx.strokeStyle = 'rgba(240, 249, 240, 0.7)';
      ctx.lineWidth = px(1);
      ctx.stroke(inner);
      if (body === LAKE) {
        ctx.fillStyle = WATER_DEEP;
        ctx.globalAlpha = 0.45;
        ctx.fill(pond(body, 0.55));
        ctx.globalAlpha = 1;
      }
    }
    for (const isle of body.islands ?? []) {
      ctx.fillStyle = '#b9d08a';
      ctx.beginPath();
      ctx.arc(isle.x, isle.z, isle.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = BANK;
      ctx.lineWidth = px(1.2);
      ctx.stroke();
    }
    if (body.causeway) {
      ctx.strokeStyle = '#d9cba6';
      ctx.lineWidth = Math.max(body.causeway.width * 2, px(1.6));
      ctx.beginPath();
      ctx.moveTo(body.causeway.ax, body.causeway.az);
      ctx.lineTo(body.causeway.bx, body.causeway.bz);
      ctx.stroke();
    }
  }
  // The Court's floor: ringed flagstones round a black sun.
  if (COURT.floor * s > 3) {
    ctx.fillStyle = '#6a605c';
    ctx.beginPath();
    ctx.arc(COURT.x, COURT.z, COURT.floor, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233, 214, 180, 0.5)';
    ctx.lineWidth = px(1);
    for (const k of [1, 0.72, 0.46]) {
      ctx.beginPath();
      ctx.arc(COURT.x, COURT.z, COURT.floor * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#231d1c';
    ctx.beginPath();
    ctx.arc(COURT.x, COURT.z, COURT.floor * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  // The valley's footpaths only once near.
  if (s > 0.7) drawWays(ctx, all.paths, s, 1.1, 5);
  drawWays(ctx, all.roads, s, 1.4, 6);
  if (s > 0.8) drawVillage(ctx, all.houses, px);
  if (PIER.length * s > 5) {
    ctx.strokeStyle = 'rgba(70, 50, 32, 0.85)';
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(2.7, px(2.6));
    ctx.beginPath();
    ctx.moveTo(PIER.x, PIER.z - 4);
    ctx.lineTo(PIER.x, PIER.z + PIER.length);
    ctx.stroke();
    ctx.fillStyle = 'rgba(70, 50, 32, 0.85)';
    ctx.fillRect(PIER.x - 3.7, PIER.z + PIER.length, 7.4, 6.4);
  }
}

/** Footprint (m) and roof of what stands in Emberwick. */
const ROOFS: Partial<Record<string, readonly [w: number, d: number, roof: string]>> = {
  cottage: [6.4, 5.2, '#b4604a'],
  inn: [10.5, 7.4, '#9c4d3c'],
  chapel: [6.6, 10, '#6d7f93'],
  stall: [3, 2.2, '#d8a85a'],
};

/** The village, each roof where its house stands. */
function drawVillage(ctx: CanvasRenderingContext2D, houses: ReturnType<typeof emberwickPlacements>, px: (v: number) => number): void {
  ctx.lineWidth = px(1);
  ctx.strokeStyle = 'rgba(62, 40, 28, 0.85)';
  for (const house of houses) {
    const roof = ROOFS[house.kind];
    const round = house.kind === 'tower' || house.kind === 'windmill';
    if (!roof && !round) continue;
    ctx.save();
    ctx.translate(house.x, house.z);
    if (roof) {
      const [w, d, colour] = roof;
      ctx.rotate(-(house.yaw ?? 0));
      ctx.fillStyle = 'rgba(52, 40, 26, 0.3)';
      ctx.fillRect(-w / 2 + 1.2, -d / 2 + 1.4, w, d);
      ctx.fillStyle = colour;
      ctx.fillRect(-w / 2, -d / 2, w, d);
      // The lit slope, and the ridge.
      ctx.fillStyle = 'rgba(255, 236, 205, 0.3)';
      ctx.fillRect(-w / 2, -d / 2, w, d / 2);
      ctx.strokeRect(-w / 2, -d / 2, w, d);
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#d9cdb4';
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (house.kind === 'windmill') {
        ctx.rotate(0.6);
        ctx.strokeStyle = '#6b4b32';
        ctx.lineWidth = Math.max(1, px(1.6));
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.lineTo(7, 0);
        ctx.moveTo(0, -7);
        ctx.lineTo(0, 7);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(62, 40, 28, 0.85)';
        ctx.lineWidth = px(1);
      }
    }
    ctx.restore();
  }
}

/* Marks ------------------------------------------------------------------ */

/** Each mark drawn in a 24-unit square. */
const GLYPHS: Readonly<Record<Exclude<PlaceIcon, 'shrine'>, string>> = {
  arch: 'M5.5 20V11a6.500 6.500 0 0 1 13 0v9M9.500 20v-8.500a2.500 2.500 0 0 1 5 0V20M3.500 20h17',
  court: 'M12 9.200a2.800 2.800 0 1 0 .01 0M12 4.500a7.500 7.500 0 0 1 7.500 7.500M19 15.500a7.500 7.500 0 0 1-7 4M7.500 18a7.500 7.500 0 0 1-2.500-10M8 5.600l1.500-.700',
  village: 'M3.500 19v-7l4.500-4.500 4.500 4.500v7zM12.500 19v-5l4-3.500 4 3.500v5zM6.800 19v-4h2.400v4M16.500 6.500V4',
  castle: 'M4 20V9h2.500v2h2V9H11v3h2V9h2.500v2h2V9H20v11zM9.500 20v-3.500a2.500 2.500 0 0 1 5 0V20M12 9V4l3.500 1.200L12 6.400',
  lighthouse: 'M9.300 20l1.200-11h3l1.200 11zM9.500 9h5M10.500 9V6.500L12 5l1.500 1.500V9M4 5.500l3.500 1.200M20 5.500l-3.500 1.200M6.500 20h11',
  pier: 'M4.500 8.500h15M6.500 8.500v7M12 8.500v7M17.500 8.500v7M3.500 18c2-1.800 3-1.800 4.300 0s2.500 1.800 4.200 0 2.700-1.800 4.200 0 2.500 1.800 4.300 0',
  temple: 'M5.500 9C9 8 11 6 12 4c1 2 3 4 6.500 5M8 9.500v3M16 9.500v3M3.500 15c4-.8 7-1.800 8.500-3 1.5 1.200 4.5 2.200 8.500 3M6.500 15v5M17.500 15v5M10.500 20v-3.500h3V20',
  spring: 'M5 14.500c0 7 14 7 14 0M8.500 12c-1.800-2.200 1.200-3.500-.3-6M12 12.500c-1.8-2.500 1.200-4-.3-7M15.500 12c-1.8-2.200 1.2-3.5-.3-6',
  cove: 'M6 14.500a6.500 6.500 0 0 1 10.500-7.500M18.200 9.500a6.500 6.500 0 0 1-.4 5M3.500 17.500c2-1.800 3-1.800 4.300 0s2.500 1.800 4.200 0 2.700-1.800 4.200 0 2.500 1.800 4.3 0',
  tree: 'M12 20.500v-7M9 20.500h6M12 15.500l-3-2.500M7.500 13.500C3.500 13 3.500 8 7 7.500c0-5 10-5 10 0 3.500.5 3.500 5.500-.5 6-2 2-7 2-9 0z',
  waterfall: 'M7 4.500v10M12 4.500v12M17 4.500v8M4 19c2-1.8 3-1.8 4.3 0s2.5 1.8 4.2 0 2.7-1.8 4.2 0 2 1.500 3.300.5M5 4.500h14',
  torii: 'M3.500 6c5 2 12 2 17 0M5.500 10h13M7.500 7.500V20M16.500 7.500V20M12 7.500V10',
  ring: 'M12 4a8 8 0 1 0 .01 0M12 8.500a3.500 3.500 0 1 0 .01 0',
  market: 'M4 10l1.500-4.500h13L20 10M4 10c0 2.600 4 2.600 4 0 0 2.600 4 2.600 4 0 0 2.600 4 2.600 4 0 0 2.600 4 2.600 4 0M5.500 13.500V20M18.500 13.500V20M3.500 20h17M8.500 16.500h7',
  academy: 'M12 5L2.500 9.500 12 14l9.500-4.500zM6.500 11.800v4.700c3 2.300 8 2.300 11 0v-4.700M21 10v5.500',
  stadium: 'M3.500 9.500c0-5 17-5 17 0s-17 5-17 0zM3.500 9.500V15c0 5 17 5 17 0V9.500M8 13v5M12 13.600v5.200M16 13v5M8.500 9.500c0-1.800 7-1.800 7 0s-7 1.800-7 0',
  gate: 'M3.500 20V7h2v1.800h2V7h1.500v13M20.500 20V7h-2v1.800h-2V7h-1.500v13M9 11h6M9 20v-3.500a3 3 0 0 1 6 0V20M3 20h18',
  lookout: 'M2.800 12c4.200-6.800 14.200-6.800 18.400 0-4.200 6.800-14.200 6.800-18.400 0zM12 9.200a2.800 2.800 0 1 0 .01 0',
  mill: 'M9 20.500l1.200-9.500h3.600l1.200 9.500zM12 9L6 3.800M12 9l6-5.200M12 9l-6.500 5M12 9l6.500 5M12 7.800a1.200 1.200 0 1 0 .01 0',
  horse: 'M8 19.500C3.500 15 3.500 4.500 12 4.500S20.500 15 16 19.500M10.800 18.500C7 14.500 7.200 7.800 12 7.800s5 6.700 1.200 10.700M7.500 19.500h3.500M13 19.500h3.500',
  harbour: 'M12 3.800a1.900 1.900 0 1 0 .01 0M12 7.600V20M8.500 10.500h7M4 14c.6 4 4 6 8 6s7.400-2 8-6M4 14l-1 2.500M4 14l2.500 1.200M20 14l1 2.500M20 14l-2.500 1.200',
  smiths: 'M3.500 9h4M7.500 7.500H20c0 3-2.500 4.500-5.500 4.500v2.500l2.500 3H8l2.500-3V12C8.500 11.500 7.500 10 7.500 7.500zM6.500 20h12',
  quarry: 'M5 20L15 9M6 7.500C10 4 16.500 5.500 19.500 12M13.500 7.200l3 3.200M13 20h7l-1.500-3.500-3-.500z',
  vines: 'M12 8.500V4.500M12 6c2-2.500 4.500-2 5.500-1-1 2-3.500 2.500-5.500 1M8.800 9.200a1.800 1.800 0 1 0 .01 0M12 9.200a1.800 1.800 0 1 0 .01 0M15.200 9.200a1.800 1.800 0 1 0 .01 0M10.400 12.800a1.800 1.800 0 1 0 .01 0M13.600 12.800a1.800 1.800 0 1 0 .01 0M12 16.400a1.800 1.800 0 1 0 .01 0',
  camp: 'M12 5.500L3.500 19.500h17zM12 5.500V3M12 3l3.500 1L12 5M12 12l-3 7.500M12 12l3 7.500',
  houses: 'M3.500 19v-7l4.500-4.500 4.500 4.500v7zM12.500 19v-5l4-3.500 4 3.500v5z',
  square: 'M12 4v4M9 8h6l-1 3h-4zM12 11v5M5.500 16h13v3.500h-13zM8.500 6c-1.500 0-2 1-2 2M15.500 6c1.500 0 2 1 2 2',
  ranks: 'M6 20v-7M9 20V11M12 20V8.500M15 20V6M18 20V3.500M4 20h16',
  bridge: 'M3 16c4-8 14-8 18 0M3 19.500h18M7.500 12v7.500M16.500 12v7.500M12 10v9.500',
};

const paths = new Map<string, Path2D>();
const glyph = (icon: Exclude<PlaceIcon, 'shrine'>): Path2D => {
  let path = paths.get(icon);
  if (!path) paths.set(icon, (path = new Path2D(GLYPHS[icon])));
  return path;
};

const GOLD = '#e2cb94';
const IVORY = '#fbf5e6';
const GLASS = 'rgba(19, 21, 22, 0.93)';
const AETHER = '#86e8d8';

/** Half the size of a mark (px). */
export const MARK = 14;

/** A mark: a disc of black glass in a gold hairline; a shrine is a diamond that burns when lit. */
export function drawMark(ctx: CanvasRenderingContext2D, icon: PlaceIcon, x: number, y: number, lit: boolean, chosen: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(20, 18, 12, 0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  const diamond = (r: number): void => {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.82, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.82, 0);
    ctx.closePath();
  };
  if (icon === 'shrine') {
    diamond(MARK + 1);
    ctx.fillStyle = lit ? '#123532' : GLASS;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = lit ? AETHER : GOLD;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    diamond(6.5);
    if (lit) {
      ctx.shadowColor = AETHER;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#cffff2';
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(226, 203, 148, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, MARK - 0.5, 0, Math.PI * 2);
    ctx.fillStyle = icon === 'court' ? 'rgba(33, 20, 20, 0.95)' : GLASS;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.save();
    ctx.scale(0.86, 0.86);
    ctx.translate(-12, -12);
    ctx.strokeStyle = IVORY;
    ctx.lineWidth = 1.55;
    ctx.stroke(glyph(icon));
    ctx.restore();
  }
  if (chosen) {
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(0, 0, MARK + 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(30, 28, 20, 0.55)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#fff3cf';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

/* Names, compass, scale ---------------------------------------------------- */

export interface NameStyle {
  font: string;
  size: number;
  spacing: string;
  ink: string;
  halo: string;
}

export function setNameStyle(ctx: CanvasRenderingContext2D, style: NameStyle): void {
  ctx.font = style.font;
  ctx.letterSpacing = style.spacing;
}

/** Ink lettering with a paper halo, centred in its box. */
export function drawName(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: NameStyle): void {
  setNameStyle(ctx, style);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.halo;
  ctx.lineWidth = Math.max(3.2, style.size * 0.24);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = style.ink;
  ctx.fillText(text, x, y);
}

/** The lettering of a sign (`drawSign`). */
export const SIGN_STYLE: NameStyle = { font: '600 17px "El Messiri", serif', size: 17, spacing: '0.6px', ink: '#fbf3df', halo: 'transparent' };

/** A board of black glass and gold with a pointed end: the way to the map's other page. */
export function drawSign(ctx: CanvasRenderingContext2D, text: string, box: { x: number; y: number; w: number; h: number }, way: -1 | 1): void {
  const { x, y, w, h } = box;
  const [tip, end, m] = way < 0 ? [x, x + w, y + h / 2] : [x + w, x, y + h / 2];
  const shoulder = tip - way * h * 0.42;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tip, m);
  ctx.lineTo(shoulder, y);
  ctx.lineTo(end, y);
  ctx.lineTo(end, y + h);
  ctx.lineTo(shoulder, y + h);
  ctx.closePath();
  ctx.shadowColor = 'rgba(20, 18, 12, 0.45)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = GLASS;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // A small arrowhead at its tip.
  ctx.beginPath();
  ctx.moveTo(tip - way * 15, m - 5);
  ctx.lineTo(tip - way * 9, m);
  ctx.lineTo(tip - way * 15, m + 5);
  ctx.stroke();
  setNameStyle(ctx, SIGN_STYLE);
  ctx.textAlign = way < 0 ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = SIGN_STYLE.ink;
  ctx.fillText(text, end + way * 14, m + 1.5);
  ctx.restore();
}

/** A fine eight-point rose; north is up. */
export function drawCompass(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(247, 240, 220, 0.82)';
  ctx.beginPath();
  ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 62, 40, 0.7)';
  ctx.lineWidth = 1;
  for (const rr of [r + 4, r + 0.5]) {
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const inner = i % 6 === 0 ? r - 4 : r - 2;
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * (r + 0.5), Math.sin(a) * (r + 0.5));
  }
  ctx.stroke();
  const point = (angle: number, long: number, wide: number): void => {
    ctx.save();
    ctx.rotate(angle);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(side * wide, -wide);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = side < 0 ? '#3a3628' : '#e8d9a8';
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  };
  for (let i = 0; i < 4; i++) point((i * Math.PI) / 2 + Math.PI / 4, r * 0.55, r * 0.13);
  for (let i = 0; i < 4; i++) point((i * Math.PI) / 2, r * 0.9, r * 0.17);
  ctx.font = '700 13px "Cinzel", serif';
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(247, 240, 220, 0.95)';
  ctx.strokeText('N', 0, -r - 13);
  ctx.fillStyle = '#33301f';
  ctx.fillText('N', 0, -r - 13);
  ctx.restore();
}

/** The chart's own title, written in the bare paper beside the world. */
export function drawCartouche(ctx: CanvasRenderingContext2D, x: number, y: number, room: number, lines: readonly [string, string, string]): void {
  const size = Math.min(34, room / 9);
  ctx.save();
  ctx.translate(x, y);
  // A clearing of bare paper, so the words stand off the cloud and line work.
  ctx.save();
  ctx.scale(1, 0.72);
  const half0 = Math.min(room * 0.52, size * 7.2);
  const clearing = ctx.createRadialGradient(0, size * 0.5, 0, 0, size * 0.5, half0);
  clearing.addColorStop(0, 'rgba(236, 227, 201, 0.95)');
  clearing.addColorStop(0.66, 'rgba(236, 227, 201, 0.86)');
  clearing.addColorStop(1, 'rgba(236, 227, 201, 0)');
  ctx.fillStyle = clearing;
  ctx.fillRect(-half0, -half0 + size * 0.5, half0 * 2, half0 * 2);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#4a4126';
  ctx.font = `600 ${size}px "El Messiri", serif`;
  ctx.letterSpacing = '1px';
  ctx.fillText(lines[0], 0, -size * 0.66);
  ctx.fillText(lines[1], 0, size * 0.62);
  ctx.strokeStyle = 'rgba(122, 96, 48, 0.75)';
  ctx.lineWidth = 1;
  const half = Math.min(room * 0.36, 110);
  for (const at of [-size * 1.6, size * 1.55]) {
    ctx.beginPath();
    ctx.moveTo(-half, at);
    ctx.lineTo(-9, at);
    ctx.moveTo(9, at);
    ctx.lineTo(half, at);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, at - 5);
    ctx.lineTo(4.5, at);
    ctx.lineTo(0, at + 5);
    ctx.lineTo(-4.5, at);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.font = `italic 500 ${Math.max(13, size * 0.5)}px "El Messiri", serif`;
  ctx.letterSpacing = '0.5px';
  ctx.fillText(lines[2], 0, size * 2.4);
  ctx.restore();
}

/** A ruled scale: the round distance nearest `110` px. */
export function drawScale(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const want = 110 / s;
  const metres = [10, 25, 50, 100, 200, 250, 500, 1000].reduce((best, m) => (Math.abs(m - want) < Math.abs(best - want) ? m : best), 10);
  const w = metres * s;
  ctx.save();
  ctx.fillStyle = 'rgba(247, 240, 220, 0.82)';
  ctx.fillRect(x - 8, y - 20, w + 16, 30);
  ctx.strokeStyle = 'rgba(70, 62, 40, 0.7)';
  ctx.strokeRect(x - 7.5, y - 19.5, w + 15, 29);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#f6eeda' : '#3a3628';
    ctx.fillRect(x + (w * i) / 4, y, w / 4, 4);
  }
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 3);
  ctx.fillStyle = '#33301f';
  ctx.font = '600 12px "Saira Semi Condensed", sans-serif';
  ctx.letterSpacing = '0.5px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, x + w / 2, y - 6);
  ctx.restore();
}
