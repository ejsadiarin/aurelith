/**
 * Anime cut-in (#26): a diagonal portrait band with speed lines, a large
 * generated sigil and the art's name, played while world time stops. Driven by
 * the game's clock (`update(dt)`), so frame-stepped captures are exact.
 * Reusable: Ultimates use it now; bosses can use it for phase changes.
 *
 * - `reduced` (Settings → Reduce flashing): no white flash and no strobing
 *   lines, and a gentler fade.
 * - Skippable (any key or click) once the player has seen that cut-in before
 *   (`aurelith.cutins` in localStorage).
 */

const SEEN_KEY = 'aurelith.cutins';
const SVG_NS = 'http://www.w3.org/2000/svg';

export interface CutInOptions {
  /** Stable id (for "seen before"). */
  id: string;
  name: string;
  epithet?: string;
  /** Portrait image URL (the hero's bust). */
  portrait: string;
  /** Band colour and accent (CSS colours). */
  color: string;
  accent: string;
  /** Seeds the sigil glyph. */
  seed: number;
  /** Seconds (≤ 1.2 by design). */
  duration?: number;
  reduced?: boolean;
}

/** mulberry32: a tiny seeded generator for the glyph (pure). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * An original rune (not any real script): strokes between points of a 3×4
 * lattice inside a 100×100 box, plus one arc and a ring. Pure: the same seed
 * always gives the same path.
 */
export function sigilPath(seed: number): string {
  const rnd = seeded(seed);
  const lattice: Array<[number, number]> = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) lattice.push([22 + i * 28, 14 + j * 24]);
  const parts: string[] = [];
  // A spine down the middle, then branching strokes.
  const spineTop = Math.floor(rnd() * 2);
  parts.push(`M50 ${14 + spineTop * 24}L50 ${86 - Math.floor(rnd() * 2) * 24}`);
  const strokes = 4 + Math.floor(rnd() * 3);
  for (let s = 0; s < strokes; s++) {
    const a = lattice[Math.floor(rnd() * lattice.length)];
    let b = lattice[Math.floor(rnd() * lattice.length)];
    if (a === b) b = lattice[(lattice.indexOf(a) + 4) % lattice.length];
    parts.push(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`);
  }
  const r = 10 + Math.floor(rnd() * 8);
  const cy = 30 + Math.floor(rnd() * 40);
  parts.push(`M${50 - r} ${cy}A${r} ${r} 0 0 ${rnd() < 0.5 ? 0 : 1} ${50 + r} ${cy}`);
  const ry = 14 + Math.floor(rnd() * 3) * 24;
  parts.push(`M${50 + 5} ${ry}A5 5 0 1 1 ${50 + 4.99} ${ry}`);
  return parts.join('');
}

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

const ease = (x: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

export class CutIn {
  private readonly root: HTMLDivElement;
  private readonly band: HTMLDivElement;
  private readonly lines: HTMLDivElement;
  private readonly portrait: HTMLImageElement;
  private readonly glyph: SVGSVGElement;
  private readonly glyphPath: SVGPathElement;
  private readonly title: HTMLDivElement;
  private readonly epithet: HTMLDivElement;
  private readonly flash: HTMLDivElement;
  private seen = readSeen();
  private t = 0;
  private duration = 1.2;
  private reduced = false;
  private id = '';
  /** True while a cut-in plays. */
  active = false;
  /** The current one may be skipped (seen before). */
  skippable = false;
  /** Harness: how the last cut-in ended. */
  lastEnd: 'done' | 'skipped' | null = null;

  constructor(parent: HTMLElement = document.body) {
    const div = (cls: string, into: HTMLElement): HTMLDivElement => {
      const el = document.createElement('div');
      el.className = cls;
      into.appendChild(el);
      return el;
    };
    this.root = div('cutin', parent);
    this.root.setAttribute('aria-hidden', 'true');
    this.root.hidden = true;
    this.band = div('cutin-band', this.root);
    this.lines = div('cutin-lines', this.band);
    this.portrait = document.createElement('img');
    this.portrait.className = 'cutin-portrait';
    this.portrait.alt = '';
    this.band.appendChild(this.portrait);
    this.glyph = document.createElementNS(SVG_NS, 'svg');
    this.glyph.setAttribute('class', 'cutin-glyph');
    this.glyph.setAttribute('viewBox', '0 0 100 100');
    this.glyphPath = document.createElementNS(SVG_NS, 'path');
    this.glyph.appendChild(this.glyphPath);
    this.band.appendChild(this.glyph);
    const text = div('cutin-text', this.band);
    this.title = div('cutin-name', text);
    this.epithet = div('cutin-epithet', text);
    this.flash = div('cutin-flash', this.root);
  }

  play(opts: CutInOptions): void {
    this.id = opts.id;
    this.t = 0;
    this.duration = Math.min(1.2, opts.duration ?? 1.2);
    this.reduced = Boolean(opts.reduced);
    this.skippable = this.seen.has(opts.id);
    this.active = true;
    this.lastEnd = null;
    this.portrait.src = opts.portrait;
    this.portrait.hidden = !opts.portrait;
    this.glyphPath.setAttribute('d', sigilPath(opts.seed));
    this.title.textContent = opts.name;
    this.epithet.textContent = opts.epithet ?? '';
    this.root.style.setProperty('--cutin-color', opts.color);
    this.root.style.setProperty('--cutin-accent', opts.accent);
    this.root.classList.toggle('is-reduced', this.reduced);
    this.root.hidden = false;
    this.apply();
  }

  /** Advance by game time; false once finished. */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.t += dt;
    if (this.t >= this.duration) {
      this.finish('done');
      return false;
    }
    this.apply();
    return true;
  }

  /** Skip (only when seen before); true if it ended. */
  skip(): boolean {
    if (!this.active || !this.skippable) return false;
    this.finish('skipped');
    return true;
  }

  private finish(how: 'done' | 'skipped'): void {
    this.active = false;
    this.lastEnd = how;
    this.root.hidden = true;
    if (!this.seen.has(this.id)) {
      this.seen.add(this.id);
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify([...this.seen]));
      } catch {
        // Private mode: it simply never becomes skippable.
      }
    }
  }

  /** Forget every "seen" flag (harness / settings reset). */
  resetSeen(): void {
    this.seen = new Set();
    try {
      localStorage.removeItem(SEEN_KEY);
    } catch {
      // ignore
    }
  }

  get progress(): number {
    return this.duration > 0 ? Math.min(1, this.t / this.duration) : 1;
  }

  private apply(): void {
    const p = this.progress;
    // In (0–15 %), hold with a slow push, out (85–100 %).
    const inK = ease(p / 0.15);
    const outK = ease((p - 0.85) / 0.15);
    const x = (1 - inK) * -115 + outK * 115;
    this.band.style.transform = `translate(-50%, -50%) rotate(-12deg) translateX(${x.toFixed(2)}%)`;
    this.band.style.opacity = this.reduced ? String(Math.min(inK, 1 - outK)) : '1';
    this.portrait.style.transform = `translateX(${(-6 + p * 10).toFixed(2)}%) scale(${(1.04 + p * 0.06).toFixed(3)})`;
    this.glyph.style.transform = `translateY(-50%) rotate(${(-20 + p * 34).toFixed(2)}deg) scale(${(0.85 + inK * 0.25).toFixed(3)})`;
    this.lines.style.backgroundPosition = this.reduced ? '0 0' : `${(-p * 2400).toFixed(0)}px 0`;
    // A single white beat at the cut (never with Reduce flashing).
    const beat = p > 0.12 && p < 0.2 ? 1 - Math.abs(p - 0.16) / 0.04 : 0;
    this.flash.style.opacity = this.reduced ? '0' : (Math.max(0, beat) * 0.55).toFixed(3);
  }

  dispose(): void {
    this.root.remove();
  }
}
