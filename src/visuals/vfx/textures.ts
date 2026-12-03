import * as THREE from 'three';

/**
 * Procedural, painterly sprite / decal atlas for AURELITH's magic.
 * Everything is generated from canvas at construction time; no external assets.
 * Textures are white so they can be tinted per-effect.
 */
export interface VfxTextures {
  glow: THREE.CanvasTexture;
  star: THREE.CanvasTexture;
  petal: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  runeRing: THREE.CanvasTexture;
  ring: THREE.CanvasTexture;
  glyphs: THREE.CanvasTexture;
  scorch: THREE.CanvasTexture;
  dispose(): void;
}

const TAU = Math.PI * 2;

function makeTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create 2D canvas context for VFX textures');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Small deterministic PRNG so asset generation is stable. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function radialGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.18, `rgba(255,255,255,${alpha * 0.92})`);
  g.addColorStop(0.42, `rgba(255,255,255,${alpha * 0.32})`);
  g.addColorStop(0.72, `rgba(255,255,255,${alpha * 0.065})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

function drawGlow(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  radialGlow(ctx, c, c, c * 0.98, 1);
  // A few off-centre halos keep it from feeling like a UI dot.
  ctx.globalCompositeOperation = 'lighter';
  radialGlow(ctx, c * 0.92, c * 0.96, c * 0.55, 0.22);
  radialGlow(ctx, c * 1.1, c * 1.06, c * 0.42, 0.16);
  ctx.globalCompositeOperation = 'source-over';
}

function drawStar(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;

  ctx.globalCompositeOperation = 'lighter';
  radialGlow(ctx, c, c, c * 0.92, 0.85);

  const ray = (angle: number, length: number, width: number, alpha: number): void => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(0, 0, length, 0);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.16, `rgba(255,255,255,${alpha * 0.5})`);
    g.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.09})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  for (let i = 0; i < 4; i++) {
    ray((i / 4) * TAU + 0.04, c * 0.97, c * 0.028, 0.9);
    ray((i / 4) * TAU + TAU / 8 + 0.02, c * 0.54, c * 0.018, 0.44);
  }

  // Small, slightly irregular star points around the core.
  const r = rng(19);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU;
    const d = c * (0.16 + r() * 0.38);
    radialGlow(ctx, c + Math.cos(a) * d, c + Math.sin(a) * d, c * (0.025 + r() * 0.035), 0.35 + r() * 0.4);
  }

  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.2);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.5, 'rgba(255,255,255,0.72)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
}

function drawPetal(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  const top = size * 0.08;
  const bottom = size * 0.95;
  const w = size * 0.34;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(c, top);
  ctx.bezierCurveTo(c + w * 1.2, size * 0.24, c + w * 0.94, size * 0.76, c, bottom);
  ctx.bezierCurveTo(c - w * 0.94, size * 0.76, c - w * 1.2, size * 0.24, c, top);
  ctx.closePath();

  const g = ctx.createRadialGradient(c, size * 0.38, size * 0.02, c, size * 0.55, size * 0.54);
  g.addColorStop(0, 'rgba(255,255,255,0.98)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0.03)');
  ctx.fillStyle = g;
  ctx.shadowColor = 'rgba(255,255,255,0.55)';
  ctx.shadowBlur = size * 0.05;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Central vein and a soft scalloped highlight.
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = size * 0.012;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c, size * 0.2);
  ctx.quadraticCurveTo(c + size * 0.015, size * 0.55, c, size * 0.86);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = size * 0.01;
  ctx.beginPath();
  ctx.moveTo(c - size * 0.12, size * 0.56);
  ctx.quadraticCurveTo(c - size * 0.06, size * 0.7, c, size * 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c + size * 0.1, size * 0.5);
  ctx.quadraticCurveTo(c + size * 0.06, size * 0.68, c, size * 0.78);
  ctx.stroke();

  ctx.restore();
}

function drawSmoke(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  const rand = rng(73);
  const c = size * 0.5;

  for (let i = 0; i < 22; i++) {
    const a = rand() * TAU;
    const d = Math.pow(rand(), 0.65) * size * 0.27;
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d * 0.9;
    radialGlow(ctx, x, y, size * (0.1 + rand() * 0.19), 0.055 + rand() * 0.085);
  }

  // A few curled wisps.
  ctx.strokeStyle = 'rgba(255,255,255,0.075)';
  for (let i = 0; i < 7; i++) {
    const y = size * (0.3 + i * 0.06);
    ctx.lineWidth = size * (0.008 + rand() * 0.018);
    ctx.beginPath();
    ctx.arc(c, y, size * (0.14 + rand() * 0.15), Math.PI * (0.15 + rand() * 0.25), Math.PI * (1.05 + rand() * 0.4));
    ctx.stroke();
  }

  radialGlow(ctx, c, c, size * 0.42, 0.09);
  ctx.globalCompositeOperation = 'source-over';
}

function drawRuneGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, variant: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = Math.max(2, radius * 0.055);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255,255,255,0.85)';
  ctx.shadowBlur = radius * 0.16;

  const r = radius * 0.86;
  ctx.beginPath();
  if (variant === 0) {
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.moveTo(-r * 0.55, -r * 0.32);
    ctx.lineTo(0, -r * 0.02);
    ctx.lineTo(r * 0.55, -r * 0.32);
    ctx.moveTo(-r * 0.42, r * 0.3);
    ctx.lineTo(0, r * 0.58);
    ctx.lineTo(r * 0.42, r * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -r * 0.58, r * 0.17, 0, TAU);
    ctx.stroke();
  } else if (variant === 1) {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.62, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.62, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(0, r * 0.72);
    ctx.moveTo(-r * 0.34, -r * 0.18);
    ctx.lineTo(r * 0.34, -r * 0.18);
    ctx.moveTo(-r * 0.2, r * 0.18);
    ctx.lineTo(r * 0.2, r * 0.18);
    ctx.stroke();
  } else if (variant === 2) {
    ctx.arc(0, 0, r * 0.72, Math.PI * 0.22, Math.PI * 1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.05, -r * 0.48);
    ctx.lineTo(r * 0.58, -r * 0.2);
    ctx.lineTo(r * 0.22, r * 0.54);
    ctx.moveTo(-r * 0.48, r * 0.1);
    ctx.lineTo(-r * 0.1, r * 0.56);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.43, -r * 0.5, r * 0.07, 0, TAU);
    ctx.fill();
  } else {
    ctx.moveTo(-r * 0.52, -r);
    ctx.lineTo(-r * 0.52, r);
    ctx.moveTo(r * 0.52, -r);
    ctx.lineTo(r * 0.52, r);
    ctx.moveTo(-r * 0.52, -r * 0.15);
    ctx.lineTo(r * 0.52, -r * 0.15);
    ctx.moveTo(-r * 0.52, r * 0.36);
    ctx.lineTo(0, r * 0.72);
    ctx.lineTo(r * 0.52, r * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, -r * 0.54);
    ctx.lineTo(0, -r * 0.78);
    ctx.lineTo(r * 0.18, -r * 0.54);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRuneRing(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  const s = size / 512;
  ctx.scale(s, s);
  ctx.translate(256, 256);
  ctx.globalCompositeOperation = 'lighter';

  const rand = rng(271);
  const circle = (r: number, width: number, alpha: number): void => {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
  };

  // Broad, soft aura.
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, 218, 0, TAU);
  ctx.stroke();

  circle(224, 1.4, 0.5);
  circle(214, 2.2, 0.78);
  circle(186, 1.1, 0.26);
  circle(168, 2.0, 0.7);
  circle(142, 1.0, 0.3);
  circle(137, 2.4, 0.8);

  // Tick marks between outer rails.
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const long = i % 6 === 0;
    const inner = long ? 194 : 202;
    ctx.strokeStyle = `rgba(255,255,255,${long ? 0.82 : 0.4})`;
    ctx.lineWidth = long ? 3 : 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 210, Math.sin(a) * 210);
    ctx.lineTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.stroke();
  }

  // Hand-drawn rune band.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const radius = 153 + (rand() - 0.5) * 5;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(radius, 0);
    ctx.rotate(Math.PI * 0.5);
    const r = 8.2 + rand() * 2.2;
    ctx.strokeStyle = `rgba(255,255,255,${0.42 + rand() * 0.45})`;
    ctx.lineWidth = 1.45 + rand() * 0.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const segs = 3 + Math.floor(rand() * 3);
    for (let j = 0; j < segs; j++) {
      const x0 = (rand() - 0.5) * r * 1.7;
      const y0 = (rand() - 0.5) * r * 2;
      const x1 = (rand() - 0.5) * r * 1.7;
      const y1 = (rand() - 0.5) * r * 2;
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Cardinal diamonds and inner spokes.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = `rgba(255,255,255,${i % 2 === 0 ? 0.85 : 0.48})`;
    ctx.beginPath();
    ctx.moveTo(132, 0);
    ctx.lineTo(124, 4.5);
    ctx.lineTo(116, 0);
    ctx.lineTo(124, -4.5);
    ctx.closePath();
    ctx.fill();
    if (i % 2 === 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(80, 0);
      ctx.lineTo(112, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  circle(80, 1.1, 0.3);
  circle(76, 2.0, 0.62);

  // Inner sigil: a small fractured sun.
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r0 = 28;
    const r1 = i % 2 === 0 ? 58 : 43;
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, TAU);
  ctx.stroke();

  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}

function drawSoftRing(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.48, 'rgba(255,255,255,0)');
  g.addColorStop(0.66, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.81, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.965, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = size * 0.007;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.74, 0, TAU);
  ctx.stroke();
}

function drawGlyphAtlas(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const cell = size * 0.5;
  // Four separate glyphs, padded inside their atlas cells to avoid mip bleed.
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = cell * 0.5 + col * cell;
    // Canvas top-left maps to UV v=1, so the drawing order is mirrored vertically.
    const cy = cell * 0.5 + row * cell;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.34, 0, TAU);
    ctx.stroke();
    ctx.restore();
    drawRuneGlyph(ctx, cx, cy, cell * 0.27, i);
  }
}

function drawScorch(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.clearRect(0, 0, size, size);
  const c = size * 0.5;
  const rand = rng(404);

  const g = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.48);
  g.addColorStop(0, 'rgba(28,16,12,0.8)');
  g.addColorStop(0.35, 'rgba(24,14,11,0.58)');
  g.addColorStop(0.7, 'rgba(18,11,9,0.25)');
  g.addColorStop(1, 'rgba(12,8,6,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Irregular charred lobes.
  for (let i = 0; i < 18; i++) {
    const a = rand() * TAU;
    const d = size * (0.05 + rand() * 0.28);
    const r = size * (0.05 + rand() * 0.15);
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d;
    const lg = ctx.createRadialGradient(x, y, 0, x, y, r);
    lg.addColorStop(0, `rgba(16,9,7,${0.12 + rand() * 0.2})`);
    lg.addColorStop(1, 'rgba(10,6,4,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Cracks crawling outward.
  for (let i = 0; i < 13; i++) {
    const a = rand() * TAU;
    let x = c + Math.cos(a) * size * 0.06;
    let y = c + Math.sin(a) * size * 0.06;
    ctx.strokeStyle = `rgba(12,7,5,${0.25 + rand() * 0.3})`;
    ctx.lineWidth = size * (0.003 + rand() * 0.006);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 3 + Math.floor(rand() * 4);
    for (let s = 0; s < steps; s++) {
      const da = a + (rand() - 0.5) * 0.7;
      const len = size * (0.04 + rand() * 0.09);
      x += Math.cos(da) * len;
      y += Math.sin(da) * len;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // A few dull ember flecks in the ash.
  for (let i = 0; i < 26; i++) {
    const a = rand() * TAU;
    const d = rand() * size * 0.35;
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d;
    const rr = size * (0.0015 + rand() * 0.004);
    ctx.fillStyle = `rgba(120,54,28,${0.12 + rand() * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, TAU);
    ctx.fill();
  }
}

export function createVfxTextures(): VfxTextures {
  const glow = makeTexture(128, drawGlow);
  const star = makeTexture(128, drawStar);
  const petal = makeTexture(128, drawPetal);
  const smoke = makeTexture(256, drawSmoke);
  const runeRing = makeTexture(512, drawRuneRing);
  const ring = makeTexture(256, drawSoftRing);
  const glyphs = makeTexture(512, drawGlyphAtlas);
  const scorch = makeTexture(512, drawScorch);

  return {
    glow,
    star,
    petal,
    smoke,
    runeRing,
    ring,
    glyphs,
    scorch,
    dispose(): void {
      glow.dispose();
      star.dispose();
      petal.dispose();
      smoke.dispose();
      runeRing.dispose();
      ring.dispose();
      glyphs.dispose();
      scorch.dispose();
    },
  };
}
