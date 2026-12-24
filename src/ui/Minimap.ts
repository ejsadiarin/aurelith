import * as THREE from 'three';
import type { ShrineId } from '../game/types';
import { regionAt } from '../world/regions';
import { inland } from '../world/atlas';
import { WALK_BOUNDS } from '../world/bounds';
import { BROOKS, LAKE, PATH_SPECS, pondRadiusAt } from '../world/Terrain';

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
}

const SIZE = 320;
const MAP_RADIUS = 151;
/** Metres from the centre to the rim at the valley zoom. */
const WORLD_EXTENT = 102;
/** Out in the open world (#136): the land this far round the player. */
const ROAM_EXTENT = 260;
/** Beyond this the map goes with the player instead of staying on the valley. */
const ROAM_FROM = 128;

/** The roads that leave the valley and join the lands. */
const ROADS_OUT = PATH_SPECS.slice(PATH_SPECS.findIndex((p) => p.name === 'Shore Road'));

export class Minimap {
  private context: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private baseContext: CanvasRenderingContext2D;
  private lastDraw = -10;
  /** Current zoom (m to the rim): the valley, growing as the player roams out (#18). */
  private extent = WORLD_EXTENT;
  private elapsed = 0;
  /** What lies at the middle of the map now, and when the ground was painted. */
  private midX = 0;
  private midZ = 0;
  private paintedX = 0;
  private paintedZ = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private locations: MapLocations,
  ) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Minimap needs a 2D context.');
    this.context = context;

    this.base = document.createElement('canvas');
    this.base.width = SIZE;
    this.base.height = SIZE;
    const baseContext = this.base.getContext('2d');
    if (!baseContext) throw new Error('Minimap needs a 2D context.');
    this.baseContext = baseContext;
    this.paintBase();
  }

  private m(x: number): number {
    return SIZE / 2 + ((x - this.midX) / this.extent) * (MAP_RADIUS - 8);
  }

  private n(z: number): number {
    return SIZE / 2 + ((z - this.midZ) / this.extent) * (MAP_RADIUS - 8);
  }

  private paintBase(): void {
    const ctx = this.baseContext;
    this.paintedX = this.midX;
    this.paintedZ = this.midZ;
    const cx = SIZE / 2;
    const cy = SIZE / 2;

    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, MAP_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    const background = ctx.createRadialGradient(cx - 48, cy + 26, 20, cx, cy, MAP_RADIUS);
    background.addColorStop(0, '#24433d');
    background.addColorStop(0.58, '#183630');
    background.addColorStop(1, '#0c2223');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Soft terrain masses.
    const masses = [
      { x: -55, z: 28, rx: 38, rz: 31, color: '#315b3f' },
      { x: 20, z: 18, rx: 42, rz: 35, color: '#2d5640' },
      { x: 45, z: -34, rx: 27, rz: 30, color: '#355a44' },
      { x: -25, z: -44, rx: 35, rz: 31, color: '#2a4d3c' },
      { x: 5, z: -71, rx: 31, rz: 24, color: '#244338' },
    ];

    for (const mass of masses) {
      const gradient = ctx.createRadialGradient(
        this.m(mass.x) - mass.rx * 0.4,
        this.n(mass.z) - mass.rz * 0.5,
        8,
        this.m(mass.x),
        this.n(mass.z),
        Math.max(mass.rx, mass.rz) * 2.2,
      );
      gradient.addColorStop(0, mass.color);
      gradient.addColorStop(1, 'rgba(20,48,42,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(this.m(mass.x), this.n(mass.z), mass.rx * 1.75, mass.rz * 1.55, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Contour strokes.
    ctx.strokeStyle = 'rgba(182, 208, 160, .075)';
    ctx.lineWidth = 1;
    for (let ring = 0; ring < 4; ring += 1) {
      ctx.beginPath();
      const radius = 43 + ring * 25;
      ctx.ellipse(cx, cy + 5, radius, radius * 0.74, -0.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Waterfall pool and river.
    const waterGradient = ctx.createLinearGradient(this.m(28), this.n(-18), this.m(70), this.n(5));
    waterGradient.addColorStop(0, 'rgba(59, 158, 153, .48)');
    waterGradient.addColorStop(1, 'rgba(20, 87, 104, .8)');
    ctx.fillStyle = waterGradient;
    ctx.beginPath();
    ctx.moveTo(this.m(22), this.n(-17));
    ctx.bezierCurveTo(this.m(34), this.n(-25), this.m(48), this.n(-21), this.m(58), this.n(-11));
    ctx.bezierCurveTo(this.m(72), this.n(2), this.m(68), this.n(13), this.m(46), this.n(9));
    ctx.bezierCurveTo(this.m(34), this.n(5), this.m(28), this.n(-5), this.m(22), this.n(-17));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(180, 244, 222, .2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Pale path winding through the shrines.
    ctx.strokeStyle = 'rgba(225, 198, 135, .22)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.m(0), this.n(14));
    ctx.bezierCurveTo(this.m(-12), this.n(4), this.m(-29), this.n(9), this.m(-26), this.n(12));
    ctx.moveTo(this.m(1), this.n(12));
    ctx.bezierCurveTo(this.m(12), this.n(1), this.m(22), this.n(-3), this.m(34), this.n(-6));
    ctx.moveTo(this.m(0), this.n(9));
    ctx.bezierCurveTo(this.m(-7), this.n(-8), this.m(-5), this.n(-26), this.m(-16), this.n(-42));
    ctx.moveTo(this.m(0), this.n(4));
    ctx.bezierCurveTo(this.m(5), this.n(-20), this.m(-3), this.n(-47), this.m(1), this.n(-66));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(238, 215, 163, .12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Forest clusters.
    const trees: [number, number, number][] = [
      [-63, 42, 10], [-52, 28, 14], [-38, 42, 7], [-72, 18, 7], [-40, 15, 6],
      [28, 34, 8], [42, 27, 7], [58, 16, 6], [-62, -14, 8], [-48, -30, 6],
      [57, -35, 7], [41, -52, 6], [-34, -63, 7], [20, -29, 5], [8, 38, 5],
    ];
    for (const [x, z, radius] of trees) {
      ctx.fillStyle = 'rgba(91, 133, 83, .55)';
      ctx.beginPath();
      ctx.arc(this.m(x), this.n(z), radius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(147, 169, 106, .32)';
      ctx.beginPath();
      ctx.arc(this.m(x) - radius * 0.4, this.n(z) - radius * 0.5, radius * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Great tree canopy.
    const canopy = ctx.createRadialGradient(this.m(-52) - 4, this.n(28) - 5, 2, this.m(-52), this.n(28), 25);
    canopy.addColorStop(0, 'rgba(227, 200, 124, .65)');
    canopy.addColorStop(1, 'rgba(111, 143, 82, 0)');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.arc(this.m(-52), this.n(28), 25, 0, Math.PI * 2);
    ctx.fill();

    // The ridge, crown arena and arch marks.
    ctx.strokeStyle = 'rgba(215, 213, 190, .2)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(this.m(-16), this.n(-42), 14, 0.2, Math.PI * 1.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(this.m(1), this.n(-67), 17, 0.1, Math.PI * 0.9);
    ctx.stroke();

    // Tiny grass tick marks.
    for (let i = 0; i < 140; i += 1) {
      const angle = (i / 140) * Math.PI * 2 + Math.sin(i * 2.1) * 0.3;
      const radius = 40 + ((i * 37) % 100);
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(196, 208, 145, .14)' : 'rgba(156, 190, 138, .08)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(angle) * 3, y - 2);
      ctx.stroke();
    }

    // Zoomed out (#18): the rampart ring, the outer lands and the veil's edge.
    if (this.extent > WORLD_EXTENT * 1.1) {
      this.paintRegions(ctx);
      const ring = 110;
      ctx.strokeStyle = 'rgba(190, 174, 140, .32)';
      ctx.lineWidth = 3;
      ctx.strokeRect(this.m(-ring), this.n(-ring), this.m(ring) - this.m(-ring), this.n(ring) - this.n(-ring));
      const edge = WALK_BOUNDS;
      ctx.strokeStyle = 'rgba(255, 217, 160, .38)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.strokeRect(this.m(-edge.x), this.n(edge.zMin), this.m(edge.x) - this.m(-edge.x), this.n(edge.zMax) - this.n(edge.zMin));
      ctx.setLineDash([]);
    }

    // Inner vignette.
    const vignette = ctx.createRadialGradient(cx, cy + 10, 45, cx, cy, MAP_RADIUS);
    vignette.addColorStop(0, 'rgba(4, 14, 16, 0)');
    vignette.addColorStop(0.75, 'rgba(4, 14, 16, .16)');
    vignette.addColorStop(1, 'rgba(4, 14, 16, .72)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, SIZE, SIZE);

    ctx.restore();
  }

  private drawShrineRune(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    lit: boolean,
    active: boolean,
    phase: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    if (lit || active) {
      const pulse = 0.7 + Math.sin(phase * 3 + x) * 0.3;
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
      glow.addColorStop(0, active ? `rgba(255, 147, 101, ${0.42 * pulse})` : `rgba(142, 243, 226, ${0.38 * pulse})`);
      glow.addColorStop(1, 'rgba(142, 243, 226, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-18, -18, 36, 36);
    }
    ctx.strokeStyle = active ? '#ffab7f' : lit ? '#d7f6d8' : '#d9bd83';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.fillStyle = active ? '#ff9c70' : lit ? '#bdf0df' : 'rgba(228, 198, 135, .24)';
    ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
    ctx.restore();
  }

  /** The outer regions (#20): colour washes, Glasswater Lake and the roads out. */
  private paintRegions(ctx: CanvasRenderingContext2D): void {
    const step = 6;
    const scale = this.extent / (MAP_RADIUS - 8);
    ctx.globalAlpha = 0.42;
    for (let py = 0; py < SIZE; py += step) {
      for (let px = 0; px < SIZE; px += step) {
        const x = this.midX + (px + step / 2 - SIZE / 2) * scale;
        const z = this.midZ + (py + step / 2 - SIZE / 2) * scale;
        if (z > 300 && inland(x, z) < 0) {
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = '#2f7f9c';
          ctx.fillRect(px, py, step, step);
          ctx.globalAlpha = 0.42;
          continue;
        }
        const region = regionAt(x, z);
        if (region.id === 'halo-fields') continue;
        ctx.fillStyle = region.minimap;
        ctx.fillRect(px, py, step, step);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(52, 140, 150, .75)';
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r = pondRadiusAt(a, LAKE);
      const x = LAKE.x + Math.cos(a) * r * LAKE.squash;
      const z = LAKE.z + Math.sin(a) * (r / LAKE.squash);
      if (i === 0) ctx.moveTo(this.m(x), this.n(z));
      else ctx.lineTo(this.m(x), this.n(z));
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 140, 150, .75)';
    ctx.lineCap = 'round';
    for (const { nodes, half } of BROOKS) {
      ctx.lineWidth = Math.max(1.2, (half * 2) / scale);
      ctx.beginPath();
      nodes.forEach((n, i) => (i === 0 ? ctx.moveTo(this.m(n.x), this.n(n.z)) : ctx.lineTo(this.m(n.x), this.n(n.z))));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(225, 198, 135, .3)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const spec of ROADS_OUT) {
      spec.points.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(this.m(x), this.n(z)) : ctx.lineTo(this.m(x), this.n(z))));
    }
    ctx.stroke();
  }

  update(state: MapState, elapsed: number): void {
    this.elapsed = elapsed;
    if (elapsed - this.lastDraw < 0.055) return;
    this.lastDraw = elapsed;

    // Zoom out as the player nears the ring; beyond it the map goes along.
    const reach = Math.max(Math.abs(state.player.x), Math.abs(state.player.z));
    const roams = reach > ROAM_FROM;
    const desired = roams ? ROAM_EXTENT : Math.max(WORLD_EXTENT, reach * 1.15 + 12);
    this.midX = roams ? state.player.x : 0;
    this.midZ = roams ? state.player.z : 0;
    const moved = Math.hypot(this.midX - this.paintedX, this.midZ - this.paintedZ);
    if (Math.abs(desired - this.extent) > this.extent * 0.04 || moved > (roams ? 20 : 0)) {
      this.extent = desired;
      this.paintBase();
    }

    const ctx = this.context;
    const cx = SIZE / 2;
    const cy = SIZE / 2;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(this.base, this.m(this.paintedX) - SIZE / 2, this.n(this.paintedZ) - SIZE / 2);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, MAP_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Crown mark.
    const crownX = this.m(this.locations.crown.x);
    const crownY = this.n(this.locations.crown.z);
    if (state.bossDefeated) {
      ctx.strokeStyle = 'rgba(246, 227, 178, .8)';
      ctx.fillStyle = 'rgba(246, 227, 178, .18)';
    } else if (state.bossAvailable) {
      const pulse = 0.4 + Math.sin(elapsed * 3.1) * 0.2;
      ctx.strokeStyle = '#f1c675';
      ctx.fillStyle = `rgba(241, 198, 117, ${pulse})`;
    } else {
      ctx.strokeStyle = 'rgba(197, 184, 155, .35)';
      ctx.fillStyle = 'rgba(197, 184, 155, .04)';
    }
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(crownX, crownY, 9, Math.PI, Math.PI * 2);
    ctx.lineTo(crownX + 9, crownY + 3);
    ctx.moveTo(crownX - 9, crownY);
    ctx.lineTo(crownX - 9, crownY + 3);
    ctx.stroke();
    ctx.fillRect(crownX - 7, crownY + 5, 14, 3);

    // A faint guiding thread toward the next unresolved light.
    let waypoint: { x: number; z: number } | null = null;
    if (state.bossActive || state.bossAvailable) {
      waypoint = this.locations.crown;
    } else if (state.activeShrine) {
      waypoint = this.locations.shrines[state.activeShrine];
    } else {
      let best = Infinity;
      for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
        if (state.lit[id]) continue;
        const c = this.locations.shrines[id];
        const d = (c.x - state.player.x) ** 2 + (c.z - state.player.z) ** 2;
        if (d < best) {
          best = d;
          waypoint = c;
        }
      }
    }
    if (waypoint) {
      const px = this.m(state.player.x);
      const py = this.n(state.player.z);
      const wx = this.m(waypoint.x);
      const wy = this.n(waypoint.z);
      ctx.save();
      ctx.strokeStyle = state.activeShrine ? 'rgba(255, 154, 118, .35)' : 'rgba(244, 209, 139, .3)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Shrines.
    for (const id of ['verdant', 'tide', 'sun'] as ShrineId[]) {
      const location = this.locations.shrines[id];
      const x = this.m(location.x);
      const y = this.n(location.z);
      this.drawShrineRune(ctx, x, y, state.lit[id], state.activeShrine === id, elapsed);
      ctx.save();
      ctx.font = '600 14px "Saira Semi Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = state.lit[id]
        ? 'rgba(184, 242, 219, .6)'
        : state.activeShrine === id
          ? 'rgba(255, 172, 126, .75)'
          : 'rgba(224, 199, 143, .43)';
      ctx.fillText(id === 'verdant' ? 'MOSS' : id === 'tide' ? 'TIDE' : 'EMBER', x, y + 20);
      ctx.restore();
    }

    // Current target tick.
    if (state.target) {
      ctx.strokeStyle = 'rgba(255, 140, 105, .75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(this.m(state.target.x), this.n(state.target.z), 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player marker + facing wedge.
    const px = this.m(state.player.x);
    const py = this.n(state.player.z);
    ctx.save();
    ctx.translate(px, py);
    const angle = Math.atan2(Math.sin(state.facing), -Math.cos(state.facing));
    ctx.rotate(angle);
    const viewCone = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    viewCone.addColorStop(0, 'rgba(255, 240, 192, .16)');
    viewCone.addColorStop(1, 'rgba(255, 240, 192, 0)');
    ctx.fillStyle = viewCone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -Math.PI / 2 - 0.34, -Math.PI / 2 + 0.34);
    ctx.closePath();
    ctx.fill();
    const playerGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, 16);
    playerGlow.addColorStop(0, 'rgba(255, 241, 199, .6)');
    playerGlow.addColorStop(1, 'rgba(255, 241, 199, 0)');
    ctx.fillStyle = playerGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff2c9';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2.6);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }
}
