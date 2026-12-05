/**
 * Tiny always-on-top performance readout used by `?debug=1`.
 * Populated once per rendered frame from Game's rolling stats.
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
}

const STYLE = `
#aurelith-perf {
  position: fixed; z-index: 9999; top: 72px; left: 8px;
  min-width: 176px; padding: 7px 9px;
  font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #dff7ea; background: rgba(9, 24, 22, .72);
  border: 1px solid rgba(231, 182, 95, .35); border-radius: 4px;
  pointer-events: none; letter-spacing: .01em;
  text-shadow: 0 1px 2px rgba(0,0,0,.7); white-space: pre;
}
#aurelith-perf b { color: #f4cd7d; font-weight: 600; }
`;

export class PerfHud {
  private readonly el: HTMLDivElement;
  private lastPaint = 0;

  constructor(host: HTMLElement = document.body) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.el = document.createElement('div');
    this.el.id = 'aurelith-perf';
    this.el.setAttribute('aria-hidden', 'true');
    host.appendChild(this.el);
  }

  update(sample: PerfSample, now: number): void {
    if (now - this.lastPaint < 220) return;
    this.lastPaint = now;
    const heap = sample.heapMb === null ? '—' : `${sample.heapMb.toFixed(1)} MB`;
    this.el.innerHTML =
      `<b>${sample.fps.toFixed(0)} fps</b>  ${sample.frameMs.toFixed(1)} ms\n` +
      `p50 ${sample.p50.toFixed(1)} · p95 ${sample.p95.toFixed(1)}\n` +
      `draw ${sample.drawCalls} · tri ${format(sample.triangles)}\n` +
      `geo ${sample.geometries} · tex ${sample.textures}\n` +
      (sample.physicsMs !== undefined ? `phys ${sample.physicsMs.toFixed(2)} ms · ${sample.bodies ?? 0} bodies\n` : '') +
      `heap ${heap}`;
  }

  dispose(): void {
    this.el.remove();
  }
}

function format(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}
