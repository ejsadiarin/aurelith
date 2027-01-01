import { setOff, WORLD_EVENTS, type EventHost } from '../core/worldEvents';

/**
 * The stats window (#238): Settings → Graphics → Stats window, or F3 while playing; always there with `?debug=1`.
 * Fed once per rendered frame from Game's rolling stats. The graph shows every frame of the last few seconds: even
 * bars are a smooth game, whatever the average says.
 * #289: taken by its head it goes wherever it is pulled, and stays there; "Events" sets off what the world else does by itself.
 */

export interface PerfSample {
  fps: number;
  frameMs: number;
  p50: number;
  p95: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number | null;
  /** Physics (#5): last frame's step time, substeps and live bodies. */
  physicsMs?: number;
  bodies?: number;
  /** Milliseconds of the frame spent in the game's own code. */
  scriptMs?: number;
  /** What is drawn: pixels, and the share of the full resolution. */
  width?: number;
  height?: number;
  sharp?: number;
  preset?: string;
  gpu?: string;
  place?: string;
  /** On the title screen it is only read: clicks go through it to what lies beneath. */
  title?: boolean;
}

const STYLE = `
#aurelith-perf {
  position: fixed; z-index: 9999; top: 92px; left: 8px;
  width: 264px; padding: 8px 10px;
  font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #f3efe4; background: rgba(12, 14, 15, .78);
  border-radius: 6px; pointer-events: none; white-space: pre-wrap;
}
#aurelith-perf .perf-head { display: flex; gap: 8px; align-items: flex-start; pointer-events: auto; cursor: grab; touch-action: none; }
#aurelith-perf .perf-head > div { flex: 1; }
#aurelith-perf.on-title * { pointer-events: none !important; }
#aurelith-perf.on-title button { visibility: hidden; }
#aurelith-perf.is-pulled .perf-head { cursor: grabbing; }
#aurelith-perf button {
  font: inherit; color: #f3efe4; background: rgba(255, 255, 255, .1); border: 0; border-radius: 4px;
  padding: 2px 7px; cursor: pointer; pointer-events: auto; white-space: nowrap;
}
#aurelith-perf button:hover, #aurelith-perf button:focus-visible, #aurelith-perf button[aria-expanded="true"] { background: rgba(244, 205, 125, .32); }
#aurelith-perf .perf-events { max-height: 42vh; overflow-y: auto; margin-top: 7px; pointer-events: auto; white-space: normal; }
#aurelith-perf .perf-events[hidden] { display: none; }
#aurelith-perf .perf-events h4 { margin: 7px 0 3px; font: inherit; color: #f4cd7d; }
#aurelith-perf .perf-events div { display: flex; flex-wrap: wrap; gap: 4px; }
#aurelith-perf .perf-events p { margin: 0; min-height: 1.5em; }
#aurelith-perf b { color: #f4cd7d; font-weight: 600; font-size: 15px; }
#aurelith-perf canvas { display: block; width: 244px; height: 40px; margin: 5px 0 4px; }
#aurelith-perf small { font-size: 10px; opacity: .75; }
`;
const PLACE = 'aurelith.stats-window';
const [W, H] = [244, 40];
/** The graph's height in ms. */
const TOP = 50;

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x28E0) Direct3D11 vs_5_0 …)" → the card alone. */
export function cardName(renderer: string): string {
  const inside = /^ANGLE \([^,]*, (.*)\)$/.exec(renderer)?.[1] ?? renderer;
  return inside.replace(/ \(0x[0-9a-f]+\).*$/i, '').replace(/(\/PCIe.*|,? (OpenGL|Direct3D|Vulkan|D3D).*)$/i, '').trim();
}

export class PerfHud {
  private readonly el: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private readonly text = document.createElement('div');
  private readonly more = document.createElement('div');
  private readonly graph = document.createElement('canvas');
  private readonly pen: CanvasRenderingContext2D | null;
  private lastPaint = 0;
  private late = 0;
  private lateAt = 0;

  private stop: (() => void) | null = null;
  private readonly onResize = (): void => this.keepInside();

  constructor(host: HTMLElement = document.body, private readonly events: EventHost | null = null) {
    this.style = document.createElement('style');
    this.style.textContent = STYLE;
    document.head.appendChild(this.style);
    this.el = document.createElement('div');
    this.el.id = 'aurelith-perf';
    this.el.className = 'on-title';
    this.graph.width = W;
    this.graph.height = H;
    this.pen = this.graph.getContext('2d');
    const head = document.createElement('div');
    head.className = 'perf-head';
    head.title = 'Drag to move';
    head.append(this.text);
    this.el.append(head, this.graph, this.more);
    if (events) this.addEvents(head, events);
    host.appendChild(this.el);
    this.draggable(head);
    this.recall();
    window.addEventListener('resize', this.onResize);
  }

  private addEvents(head: HTMLElement, events: EventHost): void {
    const list = document.createElement('div');
    list.className = 'perf-events';
    list.hidden = true;
    const said = document.createElement('p');
    said.setAttribute('role', 'status');
    list.append(said);
    const button = (label: string, run: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      // The keys stay with the game.
      b.addEventListener('click', () => (b.blur(), run()));
      return b;
    };
    for (const group of WORLD_EVENTS) {
      const title = document.createElement('h4');
      title.textContent = group.title;
      const row = document.createElement('div');
      row.append(...group.events.map((event) => button(event.label, () => {
        this.stop?.();
        this.stop = setOff(event, events, (text) => void (said.textContent = text));
      })));
      list.append(title, row);
    }
    const open = button('Events', () => {
      list.hidden = !list.hidden;
      open.setAttribute('aria-expanded', String(!list.hidden));
      this.keepInside();
    });
    open.setAttribute('aria-expanded', 'false');
    head.append(open);
    this.el.append(list);
  }

  private draggable(head: HTMLElement): void {
    let from: { x: number; y: number; left: number; top: number } | null = null;
    head.addEventListener('pointerdown', (event) => {
      if (event.target instanceof HTMLButtonElement || event.button !== 0) return;
      const { left, top } = this.el.getBoundingClientRect();
      from = { x: event.clientX, y: event.clientY, left, top };
      head.setPointerCapture(event.pointerId);
      this.el.classList.add('is-pulled');
      event.preventDefault();
    });
    head.addEventListener('pointermove', (event) => {
      if (from) this.place(from.left + event.clientX - from.x, from.top + event.clientY - from.y);
    });
    const drop = (): void => {
      if (!from) return;
      from = null;
      this.el.classList.remove('is-pulled');
      const { left, top } = this.el.getBoundingClientRect();
      try {
        localStorage.setItem(PLACE, JSON.stringify([left, top]));
      } catch {
        // Private windows keep nothing: it is at its old place next time.
      }
    };
    head.addEventListener('pointerup', drop);
    head.addEventListener('pointercancel', drop);
  }

  /** Never out of reach: its head stays in the window. */
  private place(left: number, top: number): void {
    const { width, height } = this.el.getBoundingClientRect();
    this.el.style.left = `${Math.max(0, Math.min(innerWidth - width, left))}px`;
    this.el.style.top = `${Math.max(0, Math.min(Math.max(0, innerHeight - height), top))}px`;
  }

  private keepInside(): void {
    const { left, top } = this.el.getBoundingClientRect();
    this.place(left, top);
  }

  private recall(): void {
    try {
      const at: unknown = JSON.parse(localStorage.getItem(PLACE) ?? 'null');
      if (Array.isArray(at) && at.length === 2 && at.every(Number.isFinite)) this.place(at[0] as number, at[1] as number);
    } catch {
      // Nothing kept, or nothing readable: the usual place.
    }
  }

  /** One frame, for the graph. */
  frame(ms: number, now: number): void {
    if (ms > 33.4) {
      this.late++;
      this.lateAt = now;
    } else if (now - this.lateAt > 10_000) this.late = 0;
    const c = this.pen;
    if (!c) return;
    c.globalCompositeOperation = 'copy';
    c.drawImage(this.graph, -1, 0);
    c.globalCompositeOperation = 'source-over';
    const h = Math.max(1, Math.min(H, (ms / TOP) * H));
    c.fillStyle = ms > 33.4 ? '#ff7a5c' : ms > 17.5 ? '#f4cd7d' : '#8fd6a4';
    c.fillRect(W - 1, H - h, 1, h);
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fillRect(W - 1, H - (16.7 / TOP) * H, 1, 1);
  }

  update(s: PerfSample, now: number): void {
    if (now - this.lastPaint < 220) return;
    this.lastPaint = now;
    this.el.classList.toggle('on-title', s.title === true);
    this.text.innerHTML = `<b>${s.fps.toFixed(0)} fps</b>  ${s.frameMs.toFixed(1)} ms\ntypical ${s.p50.toFixed(1)} · slow ${s.p95.toFixed(1)} · late ${this.late}`;
    const lines = [
      ...(s.scriptMs !== undefined ? [`game code ${s.scriptMs.toFixed(1)} ms${s.physicsMs !== undefined ? ` · physics ${s.physicsMs.toFixed(1)}` : ''}`] : []),
      `draws ${s.drawCalls} · triangles ${format(s.triangles)}`,
      ...(s.width ? [`${s.width}×${s.height} · ${Math.round((s.sharp ?? 1) * 100)} % sharp${s.preset ? ` · ${s.preset}` : ''}`] : []),
      `memory ${s.heapMb === null ? '—' : `${s.heapMb.toFixed(0)} MB`} · tex ${s.textures} · geo ${s.geometries}`,
      ...(s.place ? [s.place] : []),
      ...(s.gpu ? [cardName(s.gpu)] : []),
    ];
    this.more.textContent = lines.join('\n');
  }

  dispose(): void {
    this.stop?.();
    window.removeEventListener('resize', this.onResize);
    this.el.remove();
    this.style.remove();
  }
}

function format(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}
