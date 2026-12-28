/**
 * The stats window (#238): Settings → Graphics → Stats window, or F3 while playing; always there with `?debug=1`.
 * Fed once per rendered frame from Game's rolling stats. The graph shows every frame of the last few seconds: even
 * bars are a smooth game, whatever the average says.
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
}

const STYLE = `
#aurelith-perf {
  position: fixed; z-index: 9999; top: 92px; left: 8px;
  width: 264px; padding: 8px 10px;
  font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #f3efe4; background: rgba(12, 14, 15, .78);
  border-radius: 6px; pointer-events: none; white-space: pre-wrap;
}
#aurelith-perf b { color: #f4cd7d; font-weight: 600; font-size: 15px; }
#aurelith-perf canvas { display: block; width: 244px; height: 40px; margin: 5px 0 4px; }
#aurelith-perf small { font-size: 10px; opacity: .75; }
`;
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

  constructor(host: HTMLElement = document.body) {
    this.style = document.createElement('style');
    this.style.textContent = STYLE;
    document.head.appendChild(this.style);
    this.el = document.createElement('div');
    this.el.id = 'aurelith-perf';
    this.el.setAttribute('aria-hidden', 'true');
    this.graph.width = W;
    this.graph.height = H;
    this.pen = this.graph.getContext('2d');
    this.el.append(this.text, this.graph, this.more);
    host.appendChild(this.el);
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
    this.el.remove();
    this.style.remove();
  }
}

function format(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}
