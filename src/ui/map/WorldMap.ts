/**
 * The world map (#137): opened from the minimap or its key, over a paused game.
 * The painted ground is made once in idle slices and kept; near in, finer
 * squares of it are painted as they come into view. Drag to pan, wheel or the
 * buttons to zoom, click a place for its line. No travel.
 */
import './worldMap.css';
import type { ShrineId } from '../../game/types';
import { regionAt } from '../../world/regions';
import { STRINGS } from '../strings';
import { drawCartouche, drawCompass, drawGroundLines, drawMark, drawName, drawScale, MARK, setNameStyle, shapes, type NameStyle, type Shapes } from './draw';
import { layout, type Box, type Wanted } from './layout';
import { EXTENT, makeFields, paintGround, paintStamps, sampleWorld, type Fields } from './paint';
import { AREAS, PLACES, type AreaName, type Place } from './places';

export interface MapSnapshot {
  x: number;
  z: number;
  facing: number;
  lit: Readonly<Record<ShrineId, boolean>>;
}

export interface MapHooks {
  opened(): void;
  closed(): void;
}

/** The whole painting, pixels a side. */
const BASE = 1536;
const BASE_PPM = BASE / (EXTENT * 2);
/** Finer squares near in: screen pixels a metre of each level. */
const LEVELS = [1.25, 2.5, 5] as const;
const TILE = 256;
const TILES_KEPT = 56;
const MOST = 3.5;
/** What the first view takes in, metres along the shorter side. */
const FIRST_VIEW = 820;
const PAPER = '#e9dfc4';

interface Job {
  key: string;
  steps: Generator<void, void>;
  done(): void;
}

const canvasOf = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
};

export class WorldMap {
  private readonly fields: Fields = makeFields();
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly jobs: Job[] = [];
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  private running = false;
  private started = false;
  private ready = false;
  /** The longest the painter has held the thread at once (ms). */
  private longestSlice = 0;
  private painting = 0;

  private root: HTMLElement | null = null;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private marker!: HTMLElement;
  private card!: HTMLElement;
  private where!: HTMLElement;
  private keyChip!: HTMLElement;
  private vectors: Shapes | null = null;
  private visible = false;
  private queued = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private cx = 0;
  private cz = 0;
  private scale = 0.9;
  private snapshot: MapSnapshot = { x: 0, z: 0, facing: 0, lit: { verdant: false, tide: false, sun: false } };
  private chosen: Place | AreaName | null = null;
  private keyName = 'O';
  /** Where the marks and names lie on screen, for clicks and checks. */
  private hits = new Map<string, Box>();
  private openedAt = 0;
  private openMs = 0;

  constructor(private readonly hooks: MapHooks) {
    [this.base, this.baseCtx] = canvasOf(BASE, BASE);
  }

  get isOpen(): boolean {
    return this.visible;
  }

  setKeyLabel(label: string): void {
    this.keyName = label;
    if (this.root) this.keyChip.textContent = label;
  }

  /* Painting --------------------------------------------------------------- */

  /** Start the painting, in idle time; safe to call again. */
  prepare(): void {
    if (this.started) return;
    this.started = true;
    this.enqueue({ key: 'fields', steps: sampleWorld(this.fields), done: () => undefined });
    this.enqueue({ key: 'base', steps: this.paintBase(), done: () => (this.ready = true) });
  }

  private *paintBase(): Generator<void, void> {
    const strip = 96;
    const mpp = (EXTENT * 2) / BASE;
    const image = this.baseCtx.createImageData(BASE, strip);
    for (let top = 0; top < BASE; top += strip) {
      const rows = Math.min(strip, BASE - top);
      yield* paintGround(this.fields, image.data, BASE, rows, -EXTENT, -EXTENT + top * mpp, mpp);
      this.baseCtx.putImageData(image, 0, top, 0, 0, BASE, rows);
      this.requestDraw();
      yield;
    }
    yield* paintStamps(this.fields, this.baseCtx, BASE, BASE, -EXTENT, -EXTENT, mpp);
  }

  private *paintTile(canvas: HTMLCanvasElement, x0: number, z0: number, mpp: number): Generator<void, void> {
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(TILE, TILE);
    yield* paintGround(this.fields, image.data, TILE, TILE, x0, z0, mpp);
    ctx.putImageData(image, 0, 0);
    yield;
    yield* paintStamps(this.fields, ctx, TILE, TILE, x0, z0, mpp);
  }

  private enqueue(job: Job): void {
    this.jobs.push(job);
    this.run();
  }

  private run(): void {
    if (this.running || this.jobs.length === 0) return;
    this.running = true;
    const slice = (deadline?: IdleDeadline): void => {
      this.running = false;
      const start = performance.now();
      // Open and waiting, it may take more of the frame: the world stands still behind it.
      const budget = this.visible ? 9 : Math.max(1.5, Math.min(4, deadline?.timeRemaining() ?? 4));
      while (this.jobs.length > 0 && performance.now() - start < budget) {
        const job = this.jobs[0];
        if (job.steps.next().done) {
          this.jobs.shift();
          job.done();
          this.requestDraw();
        }
      }
      const took = performance.now() - start;
      this.painting += took;
      this.longestSlice = Math.max(this.longestSlice, took);
      this.run();
    };
    if (this.visible || typeof requestIdleCallback !== 'function') window.setTimeout(slice, this.visible ? 4 : 30);
    else requestIdleCallback(slice, { timeout: 300 });
  }

  /* Opening ----------------------------------------------------------------- */

  open(snapshot: MapSnapshot): void {
    if (this.visible) return;
    this.openedAt = performance.now();
    this.build();
    this.snapshot = { ...snapshot, lit: { ...snapshot.lit } };
    this.visible = true;
    this.chosen = null;
    this.prepare();
    this.root!.classList.add('is-visible');
    document.body.classList.add('map-open');
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.resize();
    this.scale = this.clampScale(Math.min(this.width, this.height) / FIRST_VIEW);
    this.cx = snapshot.x;
    this.cz = snapshot.z;
    this.clampCentre();
    this.showCard();
    this.describe();
    this.draw();
    this.openMs = performance.now() - this.openedAt;
    this.run();
    this.hooks.opened();
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root!.classList.remove('is-visible');
    document.body.classList.remove('map-open');
    // Squares not yet painted are not wanted any more.
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      if (!this.jobs[i].key.startsWith('tile:')) continue;
      this.tiles.delete(this.jobs[i].key);
      this.jobs.splice(i, 1);
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.hooks.closed();
  }

  private build(): void {
    if (this.root) return;
    const t = STRINGS.map;
    const root = document.createElement('div');
    root.id = 'world-map';
    root.className = 'world-map';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', t.title);
    root.innerHTML = `
      <header class="wm-head">
        <h2>${t.title}</h2>
        <p class="wm-where"></p>
        <button type="button" class="wm-round wm-close" aria-label="${t.close}" title="${t.close}" data-ui><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <div class="wm-frame">
        <canvas class="wm-canvas" aria-label="${t.canvas}"></canvas>
        <div class="wm-me" aria-hidden="true"><i></i><svg viewBox="-24 -24 48 48"><defs><radialGradient id="wm-sight"><stop offset="0" stop-color="#bffff0" stop-opacity="0.85"/><stop offset="1" stop-color="#bffff0" stop-opacity="0"/></radialGradient></defs><path class="wm-sight" d="M0 0L-12.500 -20A23.500 23.500 0 0 1 12.500 -20Z" fill="url(#wm-sight)"/><path class="wm-arrow" d="M0 -11L8 8L0 4L-8 8Z"/></svg></div>
        <aside class="wm-card" hidden></aside>
        <div class="wm-tools">
          <button type="button" class="wm-round" data-map="in" aria-label="${t.zoomIn}" title="${t.zoomIn}" data-ui><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
          <button type="button" class="wm-round" data-map="out" aria-label="${t.zoomOut}" title="${t.zoomOut}" data-ui><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
          <button type="button" class="wm-round" data-map="me" aria-label="${t.backToMe}" title="${t.backToMe}" data-ui><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
        </div>
      </div>
      <footer class="wm-foot">${t.hints} · <kbd class="wm-key">${this.keyName}</kbd> / <kbd>Esc</kbd> ${t.closeHint}</footer>`;
    document.body.appendChild(root);
    this.root = root;
    this.canvas = root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.marker = root.querySelector('.wm-me')!;
    this.card = root.querySelector('.wm-card')!;
    this.where = root.querySelector('.wm-where')!;
    this.keyChip = root.querySelector('.wm-key')!;
    this.vectors = shapes();
    this.bind(root);
  }

  private bind(root: HTMLElement): void {
    root.querySelector('.wm-close')!.addEventListener('click', () => this.close());
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-map]')) {
      button.addEventListener('click', () => {
        const act = button.dataset.map;
        if (act === 'me') this.backToMe();
        else this.zoom(act === 'in' ? 1.6 : 1 / 1.6, this.width / 2, this.height / 2);
        button.blur();
      });
    }
    const canvas = this.canvas;
    let drag: { id: number; x: number; y: number; moved: number } | null = null;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!drag || drag.id !== event.pointerId) {
        canvas.classList.toggle('on-place', this.hit(event.offsetX, event.offsetY) !== null);
        return;
      }
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = event.clientX;
      drag.y = event.clientY;
      if (drag.moved < 5) return;
      canvas.classList.add('is-dragging');
      this.cx -= dx / this.scale;
      this.cz -= dy / this.scale;
      this.clampCentre();
      this.requestDraw();
    });
    const release = (event: PointerEvent): void => {
      if (!drag || drag.id !== event.pointerId) return;
      if (drag.moved < 5 && event.type === 'pointerup') {
        this.chosen = this.hit(event.offsetX, event.offsetY);
        this.showCard();
        this.requestDraw();
      }
      drag = null;
      canvas.classList.remove('is-dragging');
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('dblclick', (event) => this.zoom(1.8, event.offsetX, event.offsetY));
    root.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const box = canvas.getBoundingClientRect();
        const delta = event.deltaY * (event.deltaMode === 1 ? 33 : 1);
        this.zoom(Math.exp(-delta * 0.0018), event.clientX - box.left, event.clientY - box.top);
      },
      { passive: false },
    );
    window.addEventListener('resize', () => {
      if (!this.visible) return;
      this.resize();
      this.scale = this.clampScale(this.scale);
      this.clampCentre();
      this.requestDraw();
    });
  }

  private resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = Math.max(1, this.canvas.clientWidth);
    this.height = Math.max(1, this.canvas.clientHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  /* The view ---------------------------------------------------------------- */

  private clampScale(s: number): number {
    const least = Math.min(this.width, this.height) / (EXTENT * 2);
    return Math.min(MOST, Math.max(least, s));
  }

  private clampCentre(): void {
    const limit = (value: number, span: number): number => {
      const room = Math.max(0, EXTENT - span / 2 / this.scale);
      return Math.min(room, Math.max(-room, value));
    };
    this.cx = limit(this.cx, this.width);
    this.cz = limit(this.cz, this.height);
  }

  private zoom(factor: number, x: number, y: number): void {
    const wx = this.cx + (x - this.width / 2) / this.scale;
    const wz = this.cz + (y - this.height / 2) / this.scale;
    this.scale = this.clampScale(this.scale * factor);
    this.cx = wx - (x - this.width / 2) / this.scale;
    this.cz = wz - (y - this.height / 2) / this.scale;
    this.clampCentre();
    this.requestDraw();
  }

  private backToMe(): void {
    this.scale = this.clampScale(Math.max(this.scale, Math.min(this.width, this.height) / FIRST_VIEW));
    this.cx = this.snapshot.x;
    this.cz = this.snapshot.z;
    this.clampCentre();
    this.requestDraw();
  }

  /** World to canvas (CSS px). */
  project(x: number, z: number): { x: number; y: number } {
    return { x: (x - this.cx) * this.scale + this.width / 2, y: (z - this.cz) * this.scale + this.height / 2 };
  }

  private hit(x: number, y: number): Place | AreaName | null {
    let area: AreaName | null = null;
    for (const [id, box] of this.hits) {
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) continue;
      const place = PLACES.find((p) => p.id === id.replace(/^name:/, ''));
      if (place) return place;
      area ??= AREAS.find((a) => `area:${a.id}` === id) ?? null;
    }
    return area;
  }

  private describe(): void {
    const t = STRINGS.map;
    const lit = Object.values(this.snapshot.lit).filter(Boolean).length;
    this.where.textContent = `${regionAt(this.snapshot.x, this.snapshot.z).title} · ${t.stones(lit)}`;
  }

  private showCard(): void {
    const chosen = this.chosen;
    this.card.hidden = !chosen;
    if (!chosen) return;
    const t = STRINGS.map;
    const dx = chosen.x - this.snapshot.x;
    const dz = chosen.z - this.snapshot.z;
    const far = Math.hypot(dx, dz);
    const bearing = t.bearings[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
    const shrine = 'shrine' in chosen ? chosen.shrine : undefined;
    const state = shrine ? (this.snapshot.lit[shrine] ? t.lit : t.unlit) : '';
    const distance = 'icon' in chosen ? (far < 12 ? t.here : t.away(far >= 1000 ? `${(far / 1000).toFixed(1)} km` : `${Math.round(far / 5) * 5} m`, bearing)) : '';
    this.card.innerHTML = `<h3>${chosen.name}</h3><p>${chosen.line}</p>${state || distance ? `<small>${state ? `<b class="${state === t.lit ? 'is-lit' : ''}">${state}</b>` : ''}${distance}</small>` : ''}`;
  }

  /* Drawing ------------------------------------------------------------------ */

  private requestDraw(): void {
    if (!this.visible || this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = 0;
      if (this.visible) this.draw();
    });
  }

  private draw(): void {
    const ctx = this.ctx;
    const s = this.scale;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, this.width, this.height);

    // The painting, then the finer squares, in world metres.
    ctx.save();
    ctx.translate(this.width / 2 - this.cx * s, this.height / 2 - this.cz * s);
    ctx.scale(s, s);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.base, -EXTENT, -EXTENT, EXTENT * 2, EXTENT * 2);
    this.drawTiles(ctx);
    drawGroundLines(ctx, this.vectors!, s);
    ctx.restore();

    const margin = this.width / 2 - (this.cx + EXTENT) * s;
    if (margin > 200) drawCartouche(ctx, margin / 2, this.height * 0.34, margin, STRINGS.map.cartouche);
    this.drawNames(ctx);
    drawCompass(ctx, this.width - 56, 66, 28);
    drawScale(ctx, 26, this.height - 26, s);

    const me = this.project(this.snapshot.x, this.snapshot.z);
    this.marker.style.transform = `translate(${me.x.toFixed(1)}px, ${me.y.toFixed(1)}px)`;
    const angle = Math.atan2(Math.sin(this.snapshot.facing), -Math.cos(this.snapshot.facing));
    this.marker.style.setProperty('--facing', `${angle.toFixed(4)}rad`);
  }

  private drawTiles(ctx: CanvasRenderingContext2D): void {
    const needed = this.scale * this.dpr;
    if (needed <= BASE_PPM * 1.3 || !this.ready) return;
    const level = LEVELS.find((ppm) => ppm >= needed * 0.75) ?? LEVELS[LEVELS.length - 1];
    const span = TILE / level;
    const from = (c: number, half: number): number => Math.floor((c - half / this.scale + EXTENT) / span);
    const to = (c: number, half: number): number => Math.floor((c + half / this.scale + EXTENT) / span);
    const wanted = new Set<string>();
    for (let j = from(this.cz, this.height / 2); j <= to(this.cz, this.height / 2); j++) {
      for (let i = from(this.cx, this.width / 2); i <= to(this.cx, this.width / 2); i++) {
        const x0 = -EXTENT + i * span;
        const z0 = -EXTENT + j * span;
        if (x0 >= EXTENT || z0 >= EXTENT || x0 + span <= -EXTENT || z0 + span <= -EXTENT) continue;
        const key = `tile:${level}:${i}:${j}`;
        wanted.add(key);
        const tile = this.tiles.get(key);
        if (tile) {
          if (!tile.dataset.painted) continue;
          // A hair over, so no seam shows between neighbours.
          ctx.drawImage(tile, x0, z0, span + 0.6 / this.scale, span + 0.6 / this.scale);
          this.tiles.delete(key);
          this.tiles.set(key, tile);
          continue;
        }
        const [canvas] = canvasOf(TILE, TILE);
        this.tiles.set(key, canvas);
        this.enqueue({ key, steps: this.paintTile(canvas, x0, z0, 1 / level), done: () => (canvas.dataset.painted = '1') });
      }
    }
    // Squares still waiting that have left the view make way (the one being painted finishes).
    for (let i = this.jobs.length - 1; i > 0; i--) {
      const { key } = this.jobs[i];
      if (!key.startsWith('tile:') || wanted.has(key)) continue;
      this.tiles.delete(key);
      this.jobs.splice(i, 1);
    }
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= TILES_KEPT) break;
      if (tile.dataset.painted) this.tiles.delete(key);
    }
  }

  private drawNames(ctx: CanvasRenderingContext2D): void {
    const s = this.scale;
    const screen: Box = { x: 4, y: 4, w: this.width - 8, h: this.height - 8 };
    // Ground the compass, the buttons, the scale and the card hold.
    const chrome: Box[] = [
      { x: this.width - 100, y: 8, w: 92, h: 100 },
      { x: this.width - 70, y: this.height - 160, w: 66, h: 156 },
      { x: 10, y: this.height - 54, w: 190, h: 48 },
    ];
    if (this.chosen) chrome.push({ x: 14, y: 14, w: 330, h: 130 });

    const marks: Wanted[] = [];
    for (const place of PLACES) {
      if (s < place.from && place !== this.chosen) continue;
      const at = this.project(place.x, place.z);
      if (at.x < -20 || at.y < -20 || at.x > this.width + 20 || at.y > this.height + 20) continue;
      const half = place.icon === 'shrine' ? MARK - 3 : MARK;
      marks.push({ id: place.id, rank: place === this.chosen ? 1000 : place.rank, spots: [{ x: at.x - half, y: at.y - half, w: half * 2, h: half * 2 }] });
    }
    const taken: Box[] = [];
    const shown = layout(marks, taken);

    const me = this.project(this.snapshot.x, this.snapshot.z);
    taken.push({ x: me.x - 13, y: me.y - 13, w: 26, h: 26 }, ...chrome);

    const size = Math.round(Math.max(18, Math.min(27, 16 + s * 9)));
    const styles = new Map<string, { text: string; style: NameStyle }>();
    const names: Wanted[] = [];
    const wordBox = (text: string, style: NameStyle): { w: number; h: number } => {
      setNameStyle(ctx, style);
      return { w: ctx.measureText(text).width + 8, h: style.size + 6 };
    };
    for (const area of AREAS) {
      if (s < area.from || s > area.to) continue;
      const sea = area.id === 'sea';
      const style: NameStyle = {
        font: `${sea ? 'italic ' : ''}600 ${size}px "El Messiri", serif`,
        size,
        spacing: '1.5px',
        ink: sea ? '#f4fbf4' : '#34301f',
        halo: sea ? 'rgba(36, 88, 104, 0.75)' : 'rgba(251, 245, 228, 0.88)',
      };
      const { w, h } = wordBox(area.name, style);
      const at = this.project(area.x, area.z);
      const spots = [[0, 0], [0, -30], [0, 30], [-w * 0.55, 0], [w * 0.55, 0], [0, -60], [0, 60]].map(([dx, dy]) => ({ x: at.x + dx - w / 2, y: at.y + dy - h / 2, w, h }));
      styles.set(`area:${area.id}`, { text: area.name, style });
      names.push({ id: `area:${area.id}`, rank: 200 + area.rank, spots });
    }
    for (const place of PLACES) {
      if (!shown.has(place.id) || (s < place.named && place !== this.chosen) || (place.named === Infinity && place !== this.chosen)) continue;
      const style: NameStyle = { font: '600 13.5px "Saira Semi Condensed", sans-serif', size: 13.5, spacing: '0.4px', ink: '#2f2b1d', halo: 'rgba(251, 245, 228, 0.92)' };
      const { w, h } = wordBox(place.name, style);
      const at = this.project(place.x, place.z);
      const spots = [
        { x: at.x + MARK + 3, y: at.y - h / 2, w, h },
        { x: at.x - MARK - 3 - w, y: at.y - h / 2, w, h },
        { x: at.x - w / 2, y: at.y + MARK + 2, w, h },
        { x: at.x - w / 2, y: at.y - MARK - 2 - h, w, h },
      ];
      styles.set(`name:${place.id}`, { text: place.name, style });
      names.push({ id: `name:${place.id}`, rank: place === this.chosen ? 1000 : place.rank, spots });
    }
    const written = layout(names, taken, screen);

    for (const [id, box] of written) {
      const entry = styles.get(id)!;
      drawName(ctx, entry.text, box.x + box.w / 2, box.y + box.h / 2 + 1, entry.style);
    }
    // Lower ranks first, so the chosen and the shrines lie on top.
    for (const place of [...PLACES].sort((a, b) => a.rank - b.rank)) {
      const box = shown.get(place.id);
      if (!box) continue;
      drawMark(ctx, place.icon, box.x + box.w / 2, box.y + box.h / 2, place.shrine ? this.snapshot.lit[place.shrine] : false, place === this.chosen);
    }
    ctx.letterSpacing = '0px';
    this.hits = new Map([...shown, ...written]);
  }

  /* Checks ------------------------------------------------------------------- */

  state(): {
    open: boolean;
    ready: boolean;
    openMs: number;
    longestSlice: number;
    paintMs: number;
    scale: number;
    centre: { x: number; z: number };
    size: { w: number; h: number };
    player: { x: number; z: number };
    boxes: Array<{ id: string } & Box>;
    chosen: string | null;
    tiles: number;
  } {
    return {
      open: this.visible,
      ready: this.ready,
      openMs: this.openMs,
      longestSlice: this.longestSlice,
      paintMs: this.painting,
      scale: this.scale,
      centre: { x: this.cx, z: this.cz },
      size: { w: this.width, h: this.height },
      player: { x: this.snapshot.x, z: this.snapshot.z },
      boxes: [...this.hits].map(([id, box]) => ({ id, ...box })),
      chosen: this.chosen?.id ?? null,
      tiles: [...this.tiles.values()].filter((t) => t.dataset.painted).length,
    };
  }

  /** Put the view on a point (checks and pictures). */
  look(x: number, z: number, scale: number): void {
    this.scale = this.clampScale(scale);
    this.cx = x;
    this.cz = z;
    this.clampCentre();
    this.draw();
  }
}
