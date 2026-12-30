/**
 * #257: the line of a Cleave while the hand still draws it: a cut in the picture
 * with a white-hot heart, embers coming off its tip, and its near end burning
 * away as the time runs out. Canvas strokes only: no shadows or filters, those
 * cost Firefox a frame each.
 */
interface Point {
  x: number;
  y: number;
}
interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
  size: number;
}

const EMBERS = 90;
const LAYERS: readonly [width: number, colour: string][] = [
  [34, 'rgba(255, 158, 52, 0.07)'],
  [22, 'rgba(255, 170, 66, 0.12)'],
  [12, 'rgba(22, 10, 4, 0.55)'],
  [8, 'rgba(255, 176, 72, 0.7)'],
  [3.4, 'rgba(255, 250, 236, 1)'],
];

export class CleaveInk {
  private readonly embers: Ember[] = Array.from({ length: EMBERS }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, age: 1, size: 1 }));
  private next = 0;
  private t = 0;
  private lastX = 0;
  private lastY = 0;

  reset(): void {
    this.t = 0;
    for (const e of this.embers) e.life = 0;
  }

  private ember(x: number, y: number, vx: number, vy: number, life: number): void {
    const e = this.embers[this.next];
    this.next = (this.next + 1) % EMBERS;
    e.x = x;
    e.y = y;
    e.vx = vx;
    e.vy = vy;
    e.life = life;
    e.age = 0;
    e.size = 1 + Math.random() * 2.2;
  }

  /** One frame. `left` 1–0: the time still there to draw. */
  draw(ctx: CanvasRenderingContext2D, points: readonly Point[], left: number, dt: number): void {
    this.t += dt;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const n = points.length;
    if (n >= 2) {
      const tip = points[n - 1];
      const beat = 1 + 0.12 * Math.sin(this.t * 34) + (1 - left) * 0.35;
      for (const [width, colour] of LAYERS) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width * beat;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        if (n === 2) {
          // One straight cut: a blade, thin at both ends.
          const l = Math.hypot(tip.x - points[0].x, tip.y - points[0].y) || 1;
          const nx = (-(tip.y - points[0].y) / l) * width * beat;
          const ny = ((tip.x - points[0].x) / l) * width * beat;
          const mx = points[0].x + (tip.x - points[0].x) * 0.62;
          const my = points[0].y + (tip.y - points[0].y) * 0.62;
          ctx.quadraticCurveTo(mx + nx, my + ny, tip.x, tip.y);
          ctx.quadraticCurveTo(mx - nx, my - ny, points[0].x, points[0].y);
          ctx.fillStyle = colour;
          ctx.fill();
          continue;
        }
        for (let i = 1; i < n; i++) ctx.lineTo(points[i].x, points[i].y);
        ctx.stroke();
      }
      // The tip: a four-pointed glint, larger as time runs out.
      const r = (16 + 12 * (1 - left)) * beat;
      ctx.fillStyle = 'rgba(255, 246, 222, 0.95)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + this.t * 1.5;
        const d = i % 2 ? r * 0.22 : r;
        ctx.lineTo(tip.x + Math.cos(a) * d, tip.y + Math.sin(a) * d);
      }
      ctx.fill();
      const gone = Math.hypot(tip.x - this.lastX, tip.y - this.lastY);
      const count = Math.min(5, 1 + Math.floor(gone / 24));
      for (let i = 0; i < count; i++) {
        const u = Math.random();
        // Most fly off the tip, some all along the line.
        const k = Math.random() < 0.6 ? n - 1 : 1 + Math.floor(Math.random() * (n - 1));
        const a = points[k - 1];
        const b = points[k];
        const x = k === n - 1 && u > 0.5 ? tip.x : a.x + (b.x - a.x) * u;
        const y = k === n - 1 && u > 0.5 ? tip.y : a.y + (b.y - a.y) * u;
        this.ember(x, y, (Math.random() - 0.5) * 170, -40 - Math.random() * 150, 0.35 + Math.random() * 0.45);
      }
      this.lastX = tip.x;
      this.lastY = tip.y;
    }
    for (const e of this.embers) {
      if (e.age >= e.life) continue;
      e.age += dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vy += 260 * dt;
      const u = Math.max(0, 1 - e.age / e.life);
      ctx.globalAlpha = u;
      ctx.fillStyle = u > 0.6 ? '#fff1cf' : '#ffa53a';
      ctx.fillRect(e.x - e.size / 2, e.y - e.size / 2, e.size, e.size);
    }
    ctx.restore();
  }
}
