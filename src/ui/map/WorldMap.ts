/**
 * The world map (#137): opened from the minimap or its key, over a paused game.
 * The painted ground is made once in idle slices and kept (`Painting.ts`); near
 * in, finer squares of it are painted as they come into view. Drag to pan,
 * wheel, pinch or the buttons to zoom, click a place for its line, the towns to go there. A right click, or the card, sets the
 * player's pin (#253). The kingdom has a page of its own (#265): the names over the chart, or the sign at its edge, turn to it.
 */
import './worldMap.css';
import { mayTravel } from '../../game/travel';
import type { ShrineId } from '../../game/types';
import { regionAt } from '../../world/regions';
import { STRINGS } from '../strings';
import { drawCartouche, drawCompass, drawMark, drawName, drawScale, drawSign, MARK, setNameStyle, SIGN_STYLE, type NameStyle } from './draw';
import { CREST_PATH, drawCrest, SHIELD_PATH } from './drawKingdom';
import { layout, type Box, type Wanted } from './layout';
import type { MapBook } from './MapBook';
import { drawMarginArt } from './margin';
import type { MapPainting } from './Painting';
import { distanceText, type Pin, type PinBoard } from './pin';
import { MARKS, type AreaName, type PageSign, type Place } from './places';
import { pageAt, past, type SheetId } from './sheets';

export interface MapSnapshot {
  x: number;
  z: number;
  facing: number;
  lit: Readonly<Record<ShrineId, boolean>>;
  /** #265: far towns the hero has walked into. */
  been: { capital: boolean };
}

export interface MapHooks {
  /** #253: the hero is to be taken to a town. */
  travel(place: Place | AreaName): void;
  opened(): void;
  closed(): void;
}

const MOST = 3.5;
/** What the first view takes in, metres along the shorter side. */
const FIRST_VIEW = 820;
const PAPER = '#e9dfc4';

export class WorldMap {
  private root: HTMLElement | null = null;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private marker!: HTMLElement;
  private card!: HTMLElement;
  private where!: HTMLElement;
  private keyChip!: HTMLElement;
  private visible = false;
  private queued = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private cx = 0;
  private cz = 0;
  private scale = 0.9;
  private snapshot: MapSnapshot = { x: 0, z: 0, facing: 0, lit: { verdant: false, tide: false, sun: false }, been: { capital: false } };
  private chosen: Place | AreaName | null = null;
  /** Open ground that was clicked. */
  private spot: { x: number; z: number } | null = null;
  private page: SheetId = 'world';
  private flag!: HTMLElement;
  private keyName = 'O';
  /** Where the marks and names lie on screen, for clicks and checks. */
  private hits = new Map<string, Box>();
  private openedAt = 0;
  private openMs = 0;

  /** Fingers (or the mouse) held on the chart, at their last place. */
  private readonly held = new Map<number, { x: number; y: number }>();

  constructor(
    private readonly book: MapBook,
    private readonly hooks: MapHooks,
    private readonly pins: PinBoard,
  ) {
    book.onPaint = () => this.requestDraw();
  }

  private get painting(): MapPainting {
    return this.book.page(this.page);
  }

  get isOpen(): boolean {
    return this.visible;
  }

  setKeyLabel(label: string): void {
    this.keyName = label;
    if (this.root) this.keyChip.textContent = label;
  }

  /* Opening ----------------------------------------------------------------- */

  open(snapshot: MapSnapshot): void {
    if (this.visible) return;
    this.openedAt = performance.now();
    this.build();
    this.snapshot = { ...snapshot, lit: { ...snapshot.lit }, been: { ...snapshot.been } };
    this.visible = true;
    this.page = pageAt(snapshot.x, snapshot.z);
    this.begin();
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
    this.hooks.opened();
  }

  /** Take up the page: whatever was chosen on the other is forgotten, its painting comes first. */
  private begin(): void {
    this.chosen = this.spot = null;
    this.painting.urgent = true;
    this.painting.prepare();
    for (const tab of this.root!.querySelectorAll<HTMLElement>('[data-page]')) {
      const on = tab.dataset.page === this.page;
      tab.classList.toggle('is-on', on);
      tab.setAttribute('aria-pressed', String(on));
    }
  }

  /** Turn to a page: round the hero if they are on it, else the whole of it. */
  private turn(page: SheetId): void {
    if (page === this.page) return;
    this.painting.urgent = false;
    this.page = page;
    this.book.rest(page);
    this.begin();
    if (page === pageAt(this.snapshot.x, this.snapshot.z)) {
      this.scale = this.clampScale(Math.min(this.width, this.height) / FIRST_VIEW);
      this.cx = this.snapshot.x;
      this.cz = this.snapshot.z;
    } else {
      const { x0, z0, x1, z1 } = this.painting.sheet;
      this.scale = this.clampScale(0);
      this.cx = (x0 + x1) / 2;
      this.cz = (z0 + z1) / 2;
      // Whoever leafs through to the kingdom sees at once whether, and how, they get there.
      if (page === 'kingdom') this.chosen = MARKS.kingdom.areas[0];
    }
    this.clampCentre();
    this.showCard();
    this.requestDraw();
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root!.classList.remove('is-visible');
    document.body.classList.remove('map-open');
    this.held.clear();
    this.painting.urgent = false;
    // Squares not yet painted are not wanted any more; a page the hero is not on rests.
    this.painting.drop();
    this.book.rest(pageAt(this.snapshot.x, this.snapshot.z));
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
        <nav class="wm-pages" aria-label="${t.pages}">
          <button type="button" data-page="world" data-ui>${t.pageWorld}</button>
          <button type="button" data-page="kingdom" data-ui><svg viewBox="-14 -19 28 38" aria-hidden="true"><path class="wm-shield" d="${SHIELD_PATH}"/><path class="wm-crest" fill-rule="evenodd" d="${CREST_PATH}"/></svg>${t.pageKingdom}</button>
        </nav>
        <p class="wm-where"></p>
        <button type="button" class="wm-round wm-close" aria-label="${t.close}" title="${t.close}" data-ui><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <div class="wm-frame">
        <canvas class="wm-canvas" aria-label="${t.canvas}"></canvas>
        <div class="wm-me" aria-hidden="true"><i></i><svg viewBox="-24 -24 48 48"><defs><radialGradient id="wm-sight"><stop offset="0" stop-color="#bffff0" stop-opacity="0.85"/><stop offset="1" stop-color="#bffff0" stop-opacity="0"/></radialGradient></defs><path class="wm-sight" d="M0 0L-12.500 -20A23.500 23.500 0 0 1 12.500 -20Z" fill="url(#wm-sight)"/><path class="wm-arrow" d="M0 -11L8 8L0 4L-8 8Z"/></svg></div>
        <div class="wm-pin" aria-hidden="true" hidden><svg viewBox="-12 -24 24 26"><path d="M0 0C-3 -5 -8 -8.500 -8 -14A8 8 0 0 1 8 -14C8 -8.500 3 -5 0 0Z"/><circle cx="0" cy="-14" r="3"/></svg></div>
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
    this.flag = root.querySelector('.wm-pin')!;
    this.card = root.querySelector('.wm-card')!;
    this.where = root.querySelector('.wm-where')!;
    this.keyChip = root.querySelector('.wm-key')!;
    this.bind(root);
  }

  private bind(root: HTMLElement): void {
    root.querySelector('.wm-close')!.addEventListener('click', () => this.close());
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    for (const tab of root.querySelectorAll<HTMLButtonElement>('[data-page]')) {
      tab.addEventListener('click', () => {
        this.turn(tab.dataset.page as SheetId);
        tab.blur();
      });
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-map]')) {
      button.addEventListener('click', () => {
        const act = button.dataset.map;
        if (act === 'me') this.backToMe();
        else this.zoom(act === 'in' ? 1.6 : 1 / 1.6, this.width / 2, this.height / 2);
        button.blur();
      });
    }
    this.card.addEventListener('click', (event) => {
      const act = (event.target as HTMLElement).closest<HTMLElement>('[data-card]')?.dataset.card;
      if (act === 'pin') this.togglePin(this.wanted());
      else if (act === 'travel' && this.chosen?.travel && mayTravel(this.chosen.travel, this.snapshot.been)) {
        const place = this.chosen;
        this.close();
        this.hooks.travel(place);
      }
    });
    const canvas = this.canvas;
    canvas.addEventListener('contextmenu', (event) => {
      const hit = this.hit(event.offsetX, event.offsetY);
      const place = hit && 'icon' in hit ? hit : null;
      this.togglePin(place ? { x: place.x, z: place.z, name: place.name } : { ...this.unproject(event.offsetX, event.offsetY), name: null });
    });
    const held = this.held;
    /** How far the hand has travelled; a press that stays put is a click. */
    let moved = 0;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || held.size >= 2) return;
      // A second finger makes it a pinch, never a click.
      moved = held.size === 0 ? 0 : Infinity;
      held.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      const finger = held.get(event.pointerId);
      if (!finger) {
        canvas.classList.toggle('on-place', this.hit(event.offsetX, event.offsetY) !== null || this.onSign(event.offsetX, event.offsetY));
        return;
      }
      const dx = event.clientX - finger.x;
      const dy = event.clientY - finger.y;
      if (held.size === 2) {
        let other = finger;
        for (const f of held.values()) if (f !== finger) other = f;
        // The ground between the fingers stays between them.
        const before = Math.hypot(finger.x - other.x, finger.y - other.y);
        const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
        const box = canvas.getBoundingClientRect();
        this.pan(dx / 2, dy / 2);
        if (before > 8 && after > 8) this.zoom(after / before, (event.clientX + other.x) / 2 - box.left, (event.clientY + other.y) / 2 - box.top);
      } else {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved >= 5) {
          canvas.classList.add('is-dragging');
          this.pan(dx, dy);
        }
      }
      finger.x = event.clientX;
      finger.y = event.clientY;
    });
    const release = (event: PointerEvent): void => {
      if (!held.delete(event.pointerId) || held.size > 0) return;
      if (moved < 5 && event.type === 'pointerup' && this.onSign(event.offsetX, event.offsetY)) this.turn(MARKS[this.page].sign.to);
      else if (moved < 5 && event.type === 'pointerup') {
        this.chosen = this.hit(event.offsetX, event.offsetY);
        this.spot = this.chosen ? null : this.unproject(event.offsetX, event.offsetY);
        this.showCard();
        this.requestDraw();
      }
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
        // A trackpad's pinch arrives as ctrl+wheel in small steps; a real wheel with Ctrl held is capped.
        const factor = event.ctrlKey ? Math.exp(-Math.max(-40, Math.min(40, delta)) * 0.01) : Math.exp(-delta * 0.0018);
        this.zoom(factor, event.clientX - box.left, event.clientY - box.top);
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
    const { x0, z0, x1, z1 } = this.painting.sheet;
    const least = Math.min(this.width / (x1 - x0), this.height / (z1 - z0));
    return Math.min(MOST, Math.max(least, s));
  }

  private clampCentre(): void {
    const limit = (value: number, from: number, to: number, span: number): number => {
      const middle = (from + to) / 2;
      const room = Math.max(0, (to - from) / 2 - span / 2 / this.scale);
      return Math.min(middle + room, Math.max(middle - room, value));
    };
    const { x0, z0, x1, z1 } = this.painting.sheet;
    this.cx = limit(this.cx, x0, x1, this.width);
    this.cz = limit(this.cz, z0, z1, this.height);
  }

  /** Move the chart by screen pixels. */
  private pan(dx: number, dy: number): void {
    this.cx -= dx / this.scale;
    this.cz -= dy / this.scale;
    this.clampCentre();
    this.requestDraw();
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
    this.turn(pageAt(this.snapshot.x, this.snapshot.z));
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

  /** Canvas to world. */
  private unproject(x: number, y: number): { x: number; z: number } {
    return { x: this.cx + (x - this.width / 2) / this.scale, z: this.cz + (y - this.height / 2) / this.scale };
  }

  /** What the card speaks of, as a pin. */
  private wanted(): Pin | null {
    const { chosen, spot } = this;
    return chosen ? { x: chosen.x, z: chosen.z, name: chosen.name } : spot ? { ...spot, name: null } : null;
  }

  /** A pin set where one stands already (within a few pixels) is taken away. */
  private pinnedAt(pin: { x: number; z: number }): boolean {
    const { at } = this.pins;
    return at !== null && Math.hypot(at.x - pin.x, at.z - pin.z) * this.scale < 12;
  }

  private togglePin(pin: Pin | null): void {
    if (!pin) return;
    this.pins.set(this.pinnedAt(pin) ? null : pin);
    this.showCard();
    this.requestDraw();
  }

  private onSign(x: number, y: number): boolean {
    const box = this.hits.get(MARKS[this.page].sign.id);
    return box !== undefined && x >= box.x && y >= box.y && x <= box.x + box.w && y <= box.y + box.h;
  }

  private hit(x: number, y: number): Place | AreaName | null {
    const { places, areas } = MARKS[this.page];
    let area: AreaName | null = null;
    for (const [id, box] of this.hits) {
      if (x < box.x || y < box.y || x > box.x + box.w || y > box.y + box.h) continue;
      const place = places.find((p) => p.id === id.replace(/^name:/, ''));
      if (place) return place;
      area ??= areas.find((a) => `area:${a.id}` === id) ?? null;
    }
    return area;
  }

  private describe(): void {
    const t = STRINGS.map;
    const lit = Object.values(this.snapshot.lit).filter(Boolean).length;
    this.where.textContent = `${regionAt(this.snapshot.x, this.snapshot.z).title} · ${t.stones(lit)}`;
  }

  private showCard(): void {
    const t = STRINGS.map;
    const { spot } = this;
    const chosen = this.chosen ?? (spot && { ...spot, name: this.pinnedAt(spot) ? t.pinned : t.ground, line: regionAt(spot.x, spot.z).title, icon: 'spot' });
    this.card.hidden = !chosen;
    if (!chosen) return;
    const dx = chosen.x - this.snapshot.x;
    const dz = chosen.z - this.snapshot.z;
    const far = Math.hypot(dx, dz);
    const bearing = t.bearings[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
    const shrine = 'shrine' in chosen ? chosen.shrine : undefined;
    const state = shrine ? (this.snapshot.lit[shrine] ? t.lit : t.unlit) : '';
    const distance = 'icon' in chosen ? (far < 12 ? t.here : t.away(distanceText(far), bearing)) : '';
    const travel = 'travel' in chosen ? chosen.travel : undefined;
    const open = travel !== undefined && mayTravel(travel, this.snapshot.been);
    this.card.innerHTML = `<h3>${chosen.name}</h3><p>${chosen.line}</p>${state || distance ? `<small>${state ? `<b class="${state === t.lit ? 'is-lit' : ''}">${state}</b>` : ''}${distance}</small>` : ''}${travel && !open ? `<p class="wm-locked">${t.walkFirst}</p>` : ''}<div class="wm-acts">${open ? `<button type="button" data-card="travel" data-ui>${t.travel}</button>` : ''}<button type="button" data-card="pin" data-ui>${this.pinnedAt(chosen) ? t.unpin : t.pin}</button></div>`;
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

    // The washes past the edge, the painting, the finer squares: all in world metres.
    ctx.save();
    ctx.translate(this.width / 2 - this.cx * s, this.height / 2 - this.cz * s);
    ctx.scale(s, s);
    ctx.imageSmoothingQuality = 'high';
    const { painting } = this;
    const x0 = this.cx - this.width / 2 / s;
    const z0 = this.cz - this.height / 2 / s;
    const x1 = x0 + this.width / s;
    const z1 = z0 + this.height / s;
    const squares = painting.drawGround(ctx, s, s * this.dpr, x0, z0, x1, z1);
    if (squares) painting.drop(squares);
    drawMarginArt(ctx, painting.sheet, painting.art, s, x0, z0, x1, z1);
    painting.drawLines(ctx, s, x0, z0, x1, z1);
    ctx.restore();

    const margin = this.width / 2 - (this.cx - painting.sheet.x0) * s;
    if (this.page === 'kingdom') {
      if (margin > 130) {
        const size = Math.min(92, margin * 0.5);
        drawCartouche(ctx, margin / 2 + 6, this.height * 0.4, margin * 1.12, STRINGS.map.cartoucheKingdom);
        drawCrest(ctx, margin / 2 + 6, this.height * 0.4 - Math.min(34, margin / 8) * 2.1 - size * 0.62, size);
      }
    } else if (margin > 200) drawCartouche(ctx, margin / 2, this.height * 0.34, margin, STRINGS.map.cartouche);
    this.drawNames(ctx);
    drawCompass(ctx, this.width - 56, 66, 28);
    drawScale(ctx, 26, this.height - 26, s);

    const me = this.project(this.snapshot.x, this.snapshot.z);
    // On the other page the hero is nowhere.
    this.marker.hidden = past(painting.sheet, this.snapshot.x, this.snapshot.z) > 0;
    this.marker.style.transform = `translate(${me.x.toFixed(1)}px, ${me.y.toFixed(1)}px)`;
    const angle = Math.atan2(Math.sin(this.snapshot.facing), -Math.cos(this.snapshot.facing));
    this.marker.style.setProperty('--facing', `${angle.toFixed(4)}rad`);
    const pin = this.pins.at;
    this.flag.hidden = !pin;
    if (pin) {
      const at = this.project(pin.x, pin.z);
      this.flag.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    }
  }

  private drawNames(ctx: CanvasRenderingContext2D): void {
    const s = this.scale;
    const { places, areas, sign } = MARKS[this.page];
    const screen: Box = { x: 4, y: 4, w: this.width - 8, h: this.height - 8 };
    // Ground the compass, the buttons, the scale and the card hold.
    const chrome: Box[] = [
      { x: this.width - 100, y: 8, w: 92, h: 100 },
      { x: this.width - 70, y: this.height - 160, w: 66, h: 156 },
      { x: 10, y: this.height - 54, w: 190, h: 48 },
    ];
    if (this.chosen || this.spot) chrome.push({ x: 14, y: 14, w: 330, h: 180 });

    const marks: Wanted[] = [];
    for (const place of places) {
      if (s < place.from && place !== this.chosen) continue;
      const at = this.project(place.x, place.z);
      if (at.x < -20 || at.y < -20 || at.x > this.width + 20 || at.y > this.height + 20) continue;
      const half = place.icon === 'shrine' ? MARK - 3 : MARK;
      marks.push({ id: place.id, rank: place === this.chosen ? 1000 : place.rank, spots: [{ x: at.x - half, y: at.y - half, w: half * 2, h: half * 2 }] });
    }
    const taken: Box[] = [];
    // The way to the other page lies over everything.
    const board = this.signBox(ctx, sign);
    if (board) taken.push(board);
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
    for (const area of areas) {
      if (s < area.from || s > area.to) continue;
      const sea = area.id === 'sea';
      const style: NameStyle = {
        font: `${sea ? 'italic ' : ''}600 ${size}px "El Messiri", serif`,
        size,
        spacing: '1.5px',
        ink: sea ? '#f4fbf4' : '#34301f',
        halo: sea ? 'rgba(36, 88, 104, 0.75)' : 'rgba(251, 245, 228, 0.88)',
      };
      if (area.id === 'kingdom') {
        style.size += 7;
        style.font = `600 ${style.size}px "El Messiri", serif`;
        style.spacing = '4px';
      }
      const { w, h } = wordBox(area.name, style);
      const at = this.project(area.x, area.z);
      const spots = [[0, 0], [0, -30], [0, 30], [-w * 0.55, 0], [w * 0.55, 0], [0, -60], [0, 60]].map(([dx, dy]) => ({ x: at.x + dx - w / 2, y: at.y + dy - h / 2, w, h }));
      styles.set(`area:${area.id}`, { text: area.name, style });
      names.push({ id: `area:${area.id}`, rank: 200 + area.rank, spots });
    }
    for (const place of places) {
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
    for (const place of [...places].sort((a, b) => a.rank - b.rank)) {
      const box = shown.get(place.id);
      if (!box) continue;
      drawMark(ctx, place.icon, box.x + box.w / 2, box.y + box.h / 2, place.shrine ? this.snapshot.lit[place.shrine] : false, place === this.chosen);
    }
    ctx.letterSpacing = '0px';
    this.hits = new Map([...shown, ...written]);
    if (!board) return;
    drawSign(ctx, sign.name, board, sign.way);
    if (sign.to === 'kingdom') drawCrest(ctx, board.x + 40, board.y + board.h / 2, board.h - 7);
    this.hits.set(sign.id, board);
  }

  /** Where the sign to the other page hangs, if in view. */
  private signBox(ctx: CanvasRenderingContext2D, sign: PageSign): Box | null {
    setNameStyle(ctx, SIGN_STYLE);
    const w = Math.ceil(ctx.measureText(sign.name).width) + (sign.to === 'kingdom' ? 72 : 48);
    const h = 32;
    const at = this.project(sign.x, sign.z);
    const x = sign.way < 0 ? at.x - w : at.x;
    if (x + w < 40 || at.y < 0 || x > this.width - 40 || at.y > this.height) return null;
    return { x: Math.min(this.width - w - 10, Math.max(10, x)), y: at.y - h / 2, w, h };
  }

  /* Checks ------------------------------------------------------------------- */

  state(): {
    open: boolean;
    page: SheetId;
    /** What each page's painting took and holds (ms, MB). */
    pages: Partial<Record<SheetId, { ready: boolean; paintMs: number; megabytes: number }>>;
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
    pin: Pin | null;
    tiles: number;
    trees: number;
  } {
    const of = (id: SheetId): { ready: boolean; paintMs: number; megabytes: number } => {
      const { ready, spent, megabytes } = this.book.page(id);
      return { ready, paintMs: spent, megabytes };
    };
    return {
      open: this.visible,
      page: this.page,
      pages: { world: of('world'), ...(this.book.begun ? { kingdom: of('kingdom') } : {}) },
      ready: this.painting.ready,
      openMs: this.openMs,
      longestSlice: this.book.longestSlice,
      paintMs: this.book.spent,
      scale: this.scale,
      centre: { x: this.cx, z: this.cz },
      size: { w: this.width, h: this.height },
      player: { x: this.snapshot.x, z: this.snapshot.z },
      boxes: [...this.hits].map(([id, box]) => ({ id, ...box })),
      chosen: this.chosen?.id ?? null,
      pin: this.pins.at,
      tiles: this.painting.painted,
      trees: this.painting.trees,
    };
  }

  /** Put the view on a point, on its page if this one doesn't hold it (checks and pictures). */
  look(x: number, z: number, scale: number): void {
    if (past(this.painting.sheet, x, z) > 0) this.turn(pageAt(x, z));
    this.scale = this.clampScale(scale);
    this.cx = x;
    this.cz = z;
    this.clampCentre();
    this.draw();
  }
}
