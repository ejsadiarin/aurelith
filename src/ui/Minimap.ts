/**
 * The minimap: the world map's own painting (#137) round the hero, in a disc of
 * black glass and pale gold, with the chart's marks and the chart's arrow. The
 * ground is composed into a still layer a little larger than the view and only
 * remade when the hero has crossed it, the zoom moves or there is news.
 */
import * as THREE from 'three';
import type { ShrineId } from '../game/types';
import { KINGDOM } from '../world/kingdom/plan';
import { drawMark } from './map/draw';
import { drawMarginArt } from './map/margin';
import type { MapBook } from './map/MapBook';
import { MARKS } from './map/places';
import { pageAt, type SheetId } from './map/sheets';

export interface MapLocations {
  start: THREE.Vector3;
  shrines: Record<ShrineId, THREE.Vector3>;
  crown: THREE.Vector3;
  tree: THREE.Vector3;
  waterfall: THREE.Vector3;
}

interface MapState {
  player: { x: number; z: number };
  facing: number;
  lit: Record<ShrineId, boolean>;
  activeShrine: ShrineId | null;
  bossAvailable: boolean;
  bossActive: boolean;
  bossDefeated: boolean;
  target: { x: number; z: number } | null;
  /** #253: the player's own pin. */
  pin: { x: number; z: number } | null;
}

/** The disc as the HUD lays it out (CSS px), and canvas pixels for each. */
const VIEW = 116;
const RES = 2;
const HALF = VIEW / 2;
/** Ground kept composed past the rim, so a step needs no repaint. */
const PAD = 20;
/** Metres from the centre to the rim at the valley zoom. */
const WORLD_EXTENT = 102;
/** Out in the open world (#136): the land this far round the player. */
const ROAM_EXTENT = 210;
/** In the streets of the capital: near enough to tell one from the next. */
const CITY_EXTENT = 132;
/** Beyond this the map goes with the player instead of staying on the valley. */
const ROAM_FROM = 128;
/** Half a mark on the disc (the chart's marks, smaller). */
const SHRINE_SCALE = 0.56;
const PLACE_SCALE = 0.5;

const SHRINES: readonly ShrineId[] = ['verdant', 'tide', 'sun'];
const PAPER = '#a9c972';
const AETHER = '#86e8d8';
const INK = '#0d2a26';

export class Minimap {
  private readonly context: CanvasRenderingContext2D;
  private readonly layer: HTMLCanvasElement;
  private readonly layerContext: CanvasRenderingContext2D;
  private readonly arrow = new Path2D('M0 -7L5 5L0 2.500L-5 5Z');
  private readonly sight: CanvasGradient;
  private readonly shade: CanvasGradient;
  private lastDraw = -10;
  /** Current zoom (m to the rim): the valley, growing as the player roams out (#18). */
  private extent = WORLD_EXTENT;
  /** What lies at the middle of the disc now, and of the composed layer. */
  private midX = 0;
  private midZ = 0;
  private paintedX = 0;
  private paintedZ = 0;
  private paintedExtent = 0;
  private paintedVersion = -1;
  /** The page the hero is on. */
  private page: SheetId = 'world';
  private paintedPage: SheetId = 'world';
  private paintedFlags = -1;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly locations: MapLocations,
    private readonly book: MapBook,
  ) {
    canvas.width = canvas.height = VIEW * RES;
    this.layer = document.createElement('canvas');
    this.layer.width = this.layer.height = (VIEW + PAD * 2) * RES;
    const context = canvas.getContext('2d');
    const layerContext = this.layer.getContext('2d');
    if (!context || !layerContext) throw new Error('Minimap needs a 2D context.');
    this.context = context;
    this.layerContext = layerContext;
    this.sight = context.createRadialGradient(0, 0, 2, 0, 0, 24);
    this.sight.addColorStop(0, 'rgba(191, 255, 240, 0.8)');
    this.sight.addColorStop(1, 'rgba(191, 255, 240, 0)');
    // The shade at the paper's rim, as the chart's frame has.
    this.shade = context.createRadialGradient(HALF, HALF, HALF * 0.68, HALF, HALF, HALF);
    this.shade.addColorStop(0, 'rgba(48, 36, 16, 0)');
    this.shade.addColorStop(1, 'rgba(48, 36, 16, 0.42)');
  }

  /** CSS px a metre. */
  private get scale(): number {
    return HALF / this.extent;
  }

  private m(x: number): number {
    return HALF + (x - this.midX) * this.scale;
  }

  private n(z: number): number {
    return HALF + (z - this.midZ) * this.scale;
  }

  /** Compose the still ground round the middle: painting, ways, places, shrines. */
  private compose(state: MapState): void {
    const ctx = this.layerContext;
    const painting = this.book.page(this.page);
    this.paintedPage = this.page;
    const s = this.scale;
    const size = VIEW + PAD * 2;
    this.paintedX = this.midX;
    this.paintedZ = this.midZ;
    this.paintedExtent = this.extent;
    this.paintedVersion = painting.version;
    const reach = size / 2 / s;
    const x0 = this.midX - reach;
    const z0 = this.midZ - reach;
    const x1 = this.midX + reach;
    const z1 = this.midZ + reach;

    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2 - this.midX * s, size / 2 - this.midZ * s);
    ctx.scale(s, s);
    ctx.imageSmoothingQuality = 'high';
    // Near in (the valley), or before the whole chart is done: finer squares of just this ground.
    painting.drawGround(ctx, s, s * RES, x0, z0, x1, z1, true);
    drawMarginArt(ctx, painting.sheet, painting.art, s, x0, z0, x1, z1);
    painting.drawLines(ctx, s, x0, z0, x1, z1);
    ctx.restore();

    const lx = (x: number): number => size / 2 + (x - this.midX) * s;
    const lz = (z: number): number => size / 2 + (z - this.midZ) * s;
    for (const place of MARKS[this.page].places) {
      // Shrines are drawn with their state below; the small sights only when zoomed to the valley.
      if (place.shrine || (place.from > s && place.rank < 80)) continue;
      const x = lx(place.x);
      const z = lz(place.z);
      if (x < -10 || z < -10 || x > size + 10 || z > size + 10) continue;
      this.mark(ctx, place.icon, x, z, false, PLACE_SCALE);
    }
    if (this.page !== 'world') return;
    for (const id of SHRINES) {
      const at = this.locations.shrines[id];
      this.mark(ctx, 'shrine', lx(at.x), lz(at.z), state.lit[id], SHRINE_SCALE);
    }
  }

  private mark(ctx: CanvasRenderingContext2D, icon: Parameters<typeof drawMark>[1], x: number, y: number, lit: boolean, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    drawMark(ctx, icon, 0, 0, lit, false);
    ctx.restore();
  }

  update(state: MapState, elapsed: number): void {
    if (elapsed - this.lastDraw < 0.055) return;
    this.lastDraw = elapsed;

    // Zoom out as the player nears the ring; beyond it the map goes along.
    const reach = Math.max(Math.abs(state.player.x), Math.abs(state.player.z));
    const roams = reach > ROAM_FROM;
    this.book.approach(state.player.x, state.player.z);
    this.page = pageAt(state.player.x, state.player.z);
    const inCity = Math.hypot(state.player.x - KINGDOM.capital.x, state.player.z - KINGDOM.capital.z) < KINGDOM.capital.r + 30;
    const desired = inCity ? CITY_EXTENT : roams ? ROAM_EXTENT : Math.max(WORLD_EXTENT, reach * 1.15 + 12);
    if (Math.abs(desired - this.extent) > this.extent * 0.04) this.extent = desired;
    this.midX = roams ? state.player.x : 0;
    this.midZ = roams ? state.player.z : 0;

    const flags = (state.lit.verdant ? 1 : 0) | (state.lit.tide ? 2 : 0) | (state.lit.sun ? 4 : 0);
    const moved = Math.max(Math.abs(this.midX - this.paintedX), Math.abs(this.midZ - this.paintedZ)) * this.scale;
    if (this.extent !== this.paintedExtent || flags !== this.paintedFlags || this.book.page(this.page).version !== this.paintedVersion || this.page !== this.paintedPage || moved > PAD - 2) {
      this.paintedFlags = flags;
      this.compose(state);
    }

    const ctx = this.context;
    const s = this.scale;
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    ctx.clearRect(0, 0, VIEW, VIEW);
    ctx.save();
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(this.layer, (this.paintedX - this.midX) * s - PAD, (this.paintedZ - this.midZ) * s - PAD, VIEW + PAD * 2, VIEW + PAD * 2);
    ctx.fillStyle = this.shade;
    ctx.fillRect(0, 0, VIEW, VIEW);

    // The next light still to be seen to: a thread to it, or a pin on the rim.
    let waypoint: { x: number; z: number } | null = null;
    if (state.bossActive || state.bossAvailable) {
      waypoint = this.locations.crown;
    } else if (state.activeShrine) {
      waypoint = this.locations.shrines[state.activeShrine];
    } else {
      let best = Infinity;
      for (const id of SHRINES) {
        if (state.lit[id]) continue;
        const c = this.locations.shrines[id];
        const d = (c.x - state.player.x) ** 2 + (c.z - state.player.z) ** 2;
        if (d < best) {
          best = d;
          waypoint = c;
        }
      }
    }
    const px = this.m(state.player.x);
    const py = this.n(state.player.z);
    if (waypoint) this.guide(ctx, px, py, this.m(waypoint.x), this.n(waypoint.z), state, elapsed);

    if (state.pin) this.pin(ctx, this.m(state.pin.x), this.n(state.pin.z));

    // Current target.
    if (state.target) {
      ctx.beginPath();
      ctx.arc(this.m(state.target.x), this.n(state.target.z), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#e8604a';
      ctx.fill();
      ctx.strokeStyle = '#2a0d08';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // The hero: the chart's aether arrow and the way it looks.
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(Math.sin(state.facing), -Math.cos(state.facing)));
    ctx.fillStyle = this.sight;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 24, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke(this.arrow);
    ctx.fillStyle = AETHER;
    ctx.fill(this.arrow);
    ctx.restore();
  }

  /** The pin where it stands, or on the rim toward it. */
  private pin(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const away = Math.hypot(x - HALF, y - HALF);
    const k = Math.min(1, (HALF - 9) / Math.max(away, 1e-3));
    ctx.beginPath();
    ctx.arc(HALF + (x - HALF) * k, HALF + (y - HALF) * k, k < 1 ? 4 : 5, 0, Math.PI * 2);
    ctx.fillStyle = '#e8604a';
    ctx.strokeStyle = '#fff3dc';
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();
  }

  /** The way to the objective: a dotted thread when it is on the disc, a diamond on the rim when not. */
  private guide(ctx: CanvasRenderingContext2D, px: number, py: number, wx: number, wy: number, state: MapState, elapsed: number): void {
    const colour = state.activeShrine ? '#ff9c70' : '#ffe3a3';
    const dx = wx - HALF;
    const dy = wy - HALF;
    const away = Math.hypot(dx, dy);
    const rim = HALF - 8;
    const out = away > rim;
    const ex = out ? HALF + (dx / away) * rim : wx;
    const ey = out ? HALF + (dy / away) * rim : wy;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.setLineDash([0.1, 5]);
    ctx.strokeStyle = 'rgba(24, 20, 10, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    const beat = 0.5 + 0.5 * Math.sin(elapsed * 3.1);
    ctx.translate(ex, ey);
    if (out) {
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 5);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fillStyle = colour;
      ctx.strokeStyle = '#171513';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    } else if (state.activeShrine || state.bossAvailable || state.bossActive) {
      // A ring that breathes round what calls.
      ctx.beginPath();
      ctx.arc(0, 0, 10 + beat * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = colour;
      ctx.globalAlpha = 1 - beat * 0.5;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }
}
