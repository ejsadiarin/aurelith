/**
 * Drawn beats over the HUD (#152): an ink star under a skill as it fires, a
 * glint when one is ready, a great cross of light when the Ultimate fills, focus
 * lines round a boss's name. Flat shapes that shrink instead of fading, some
 * redrawn "on twos" as an animator would. Techniques after Sakuga VFX (MIT,
 * github.com/finktheartist/sakuga-vfx); drawing and colours are ours.
 * The canvas is touched only while something is alive, and is no larger than what is alive (#245): a full-screen one, redrawn and
 * sent to the card at every cast, cost Firefox half its frames in a fight.
 */
interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const around = (x: number, y: number, r: number): Area => ({ left: x - r, top: y - r, right: x + r, bottom: y + r });

interface Beat {
  born: number;
  life: number;
  draw: (g: CanvasRenderingContext2D, k: number, t: number) => void;
  /** The part of the page it is drawn in (px); none: all of it. */
  area: Area | null;
}

const INK = 'rgba(20, 17, 12, 0.92)';
const IVORY = '#fffaf0';
const GOLD = '#f3d588';
const EMBER = '#ff8a55';
const outCubic = (k: number): number => 1 - (1 - k) ** 3;
/** Decoration has its own noise: never the game's seeded numbers. */
const noise = (n: number): number => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

export class HudFx {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private readonly beats: Beat[] = [];
  private raf = 0;
  /** Settings → Reduce flashing, or the system asks for less motion. */
  private calm = false;

  setCalm(calm: boolean): void {
    this.calm = calm;
  }

  private add(life: number, draw: Beat['draw'], delay = 0, area: Area | null = null): void {
    if (this.calm || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'hud-fx';
      this.canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d');
    }
    if (this.beats.length > 24) this.beats.shift();
    this.beats.push({ born: performance.now() / 1000 + delay, life, draw, area });
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (): void => {
    const { canvas, g } = this;
    if (!canvas || !g) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    const { left, top, right, bottom } = this.extent();
    const w = Math.round((right - left) * ratio);
    const h = Math.round((bottom - top) * ratio);
    if (canvas.width !== w || canvas.height !== h || this.left !== left || this.top !== top) {
      canvas.width = w;
      canvas.height = h;
      this.left = left;
      this.top = top;
      canvas.style.cssText = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px`;
    }
    canvas.hidden = false;
    g.setTransform(ratio, 0, 0, ratio, -left * ratio, -top * ratio);
    g.clearRect(left, top, right - left, bottom - top);
    const now = performance.now() / 1000;
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const beat = this.beats[i];
      const t = now - beat.born;
      if (t >= beat.life) this.beats.splice(i, 1);
      else if (t >= 0) beat.draw(g, t / beat.life, t);
    }
    this.raf = this.beats.length > 0 ? requestAnimationFrame(this.frame) : 0;
    if (!this.raf) canvas.hidden = true;
  };

  private left = -1;
  private top = -1;

  /** What the living beats need, in steps of 64 px, so that the canvas is seldom made anew. */
  private extent(): Area {
    const all: Area = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    for (const { area } of this.beats) {
      if (!area) return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      all.left = Math.min(all.left, area.left);
      all.top = Math.min(all.top, area.top);
      all.right = Math.max(all.right, area.right);
      all.bottom = Math.max(all.bottom, area.bottom);
    }
    return {
      left: Math.max(0, Math.floor(all.left / 64) * 64),
      top: Math.max(0, Math.floor(all.top / 64) * 64),
      right: Math.min(window.innerWidth, Math.max(64, Math.ceil(all.right / 64) * 64)),
      bottom: Math.min(window.innerHeight, Math.max(64, Math.ceil(all.bottom / 64) * 64)),
    };
  }

  private star(g: CanvasRenderingContext2D, x: number, y: number, points: number, outer: number, inner: number, turn: number, seed: number): void {
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner * (0.8 + 0.4 * noise(seed + i)) : outer * (0.75 + 0.4 * noise(seed + i * 3));
      const a = turn + (i / (points * 2)) * Math.PI * 2;
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.closePath();
  }

  /** A skill fires: an ink star bursts from behind its lens and hollows out. */
  burst(element: Element, color = GOLD): void {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const seed = (performance.now() / 7) % 1000;
    this.add(0.34, (g, k) => {
      const grow = outCubic(Math.min(1, k / 0.3));
      const outer = box.width * (0.6 + 0.44 * grow);
      const hole = k < 0.3 ? box.width * 0.5 : box.width * (0.5 + 0.72 * outCubic((k - 0.3) / 0.7));
      g.save();
      // Never over the picture: only what shows outside the lens, then ever less of it.
      g.beginPath();
      g.rect(0, 0, window.innerWidth, window.innerHeight);
      g.arc(x, y, hole, 0, Math.PI * 2, true);
      g.clip();
      this.star(g, x, y, 14, outer + 1.5, outer * 0.56 + 1.5, seed, seed);
      g.fillStyle = INK;
      g.fill();
      this.star(g, x, y, 14, outer, outer * 0.55, seed, seed);
      g.fillStyle = color;
      g.fill();
      this.star(g, x, y, 14, outer * 0.8, outer * 0.5, seed, seed);
      g.fillStyle = IVORY;
      g.fill();
      g.restore();
    }, 0, around(x, y, box.width * 1.3));
  }

  private glint(x: number, y: number, r: number, life: number, delay: number, color = IVORY): void {
    this.add(
      life,
      (g, k) => {
        const s = r * Math.sin(k * Math.PI) ** 0.6;
        g.fillStyle = color;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
          const d = i % 2 ? s * 0.14 : i % 4 ? s * 0.72 : s;
          g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
        g.closePath();
        g.shadowColor = GOLD;
        g.shadowBlur = 8;
        g.fill();
        g.shadowBlur = 0;
      },
      delay,
      around(x, y, r + 12),
    );
  }

  /** A skill is ready again. */
  ready(element: Element): void {
    const box = element.getBoundingClientRect();
    this.glint(box.left + box.width * 0.82, box.top + box.height * 0.16, 13, 0.5, 0);
    this.glint(box.left + box.width * 0.62, box.top + box.height * 0.02, 6, 0.4, 0.09);
  }

  /** The Ultimate is full: one great cross of light, then small ones round it. */
  full(element: Element): void {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    this.burst(element);
    this.glint(x, y, box.width * 1.9, 0.6, 0);
    for (let i = 0; i < 4; i++) this.glint(x + Math.cos(i * 2.3) * box.width * 0.72, y + Math.sin(i * 2.3) * box.width * 0.6, 14 - i * 2, 0.7, 0.18 + i * 0.07, GOLD);
  }

  /** A treasure shows itself. */
  gleam(element: Element): void {
    const box = element.getBoundingClientRect();
    this.glint(box.left + box.width * 0.72, box.top + box.height * 0.24, 34, 0.7, 0.28);
    this.glint(box.left + box.width * 0.2, box.top + box.height * 0.7, 15, 0.6, 0.46, GOLD);
  }

  /** Lines drawn in from the edges of the screen to a clear middle, redrawn twelve times a second. */
  focus(centreY: number, life = 0.62): void {
    this.add(life, (g, k, t) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const x = w / 2;
      const y = h * centreY;
      const tick = Math.floor(t * 12);
      const reach = Math.hypot(w, h);
      const enter = outCubic(Math.min(1, k / 0.22));
      const leave = Math.max(0, (k - 0.42) / 0.58) ** 2;
      for (let i = 0; i < 48; i++) {
        const n = tick * 97 + i * 13;
        const a = ((i + noise(n)) / 48) * Math.PI * 2;
        const clear = 0.82 + 0.5 * noise(n + 1) + (1 - enter) * 0.7 + leave * 1.6;
        const from = Math.hypot(Math.cos(a) * w * 0.36, Math.sin(a) * h * 0.3) * clear;
        const half = (0.004 + 0.013 * noise(n + 2)) * (1 - leave);
        g.beginPath();
        g.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
        g.lineTo(x + Math.cos(a - half) * reach, y + Math.sin(a - half) * reach);
        g.lineTo(x + Math.cos(a + half) * reach, y + Math.sin(a + half) * reach);
        g.closePath();
        g.fillStyle = noise(n + 3) < 0.16 ? EMBER : noise(n + 4) < 0.5 ? INK : 'rgba(255, 243, 226, 0.9)';
        g.fill();
      }
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.beats.length = 0;
    this.canvas?.remove();
    this.canvas = null;
  }
}

/** One canvas for the whole page. */
export const hudFx = new HudFx();
