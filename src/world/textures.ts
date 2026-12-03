import * as THREE from 'three';
import { mulberry32, TAU } from './noise';

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function puff(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const grad = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 1);
  grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
  grad.addColorStop(0.56, `rgba(${r},${g},${b},${alpha * 0.72})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Painted cumulus bank, lit from upper-left with a lavender underbelly. */
export function cloudTexture(seed: number, width = 1024, height = 512): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(width, height);
  const rnd = mulberry32(seed);
  const cx = width * (0.42 + rnd() * 0.16);
  const baseY = height * (0.52 + rnd() * 0.08);

  // cool shadow clouds behind and below
  for (let i = 0; i < 26; i++) {
    const x = cx + (rnd() - 0.5) * width * 0.72;
    const y = baseY + (rnd() - 0.35) * height * 0.18;
    const rx = width * (0.075 + rnd() * 0.13);
    puff(ctx, x, y, rx, rx * (0.3 + rnd() * 0.18), 163, 154, 179, 0.1 + rnd() * 0.055);
  }

  // broad warm body
  for (let i = 0; i < 34; i++) {
    const x = cx + (rnd() - 0.5) * width * 0.6;
    const y = baseY - rnd() * height * 0.11;
    const rx = width * (0.07 + rnd() * 0.115);
    const ry = rx * (0.32 + rnd() * 0.2);
    puff(ctx, x, y, rx, ry, 255, 240, 216, 0.12 + rnd() * 0.06);
  }

  // cumulus crowns, smaller and brighter
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const x = cx + (t - 0.5) * width * 0.48 + (rnd() - 0.5) * width * 0.1;
    const dome = Math.sin(t * Math.PI);
    const y = baseY - height * (0.05 + dome * (0.1 + rnd() * 0.1));
    const rx = width * (0.04 + rnd() * 0.07);
    puff(ctx, x, y, rx, rx * (0.5 + rnd() * 0.3), 255, 247, 228, 0.14 + rnd() * 0.09);
  }

  // sunlit rim
  for (let i = 0; i < 15; i++) {
    const x = cx - width * 0.12 + (rnd() - 0.5) * width * 0.4;
    const y = baseY - height * (0.13 + rnd() * 0.12);
    const rx = width * (0.025 + rnd() * 0.055);
    puff(ctx, x, y, rx, rx * (0.42 + rnd() * 0.2), 255, 250, 230, 0.14 + rnd() * 0.1);
  }

  // Feather the card edges away.
  ctx.globalCompositeOperation = 'destination-in';
  const horizontal = ctx.createLinearGradient(0, 0, width, 0);
  horizontal.addColorStop(0, 'rgba(255,255,255,0)');
  horizontal.addColorStop(0.09, 'rgba(255,255,255,0.9)');
  horizontal.addColorStop(0.88, 'rgba(255,255,255,0.9)');
  horizontal.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = horizontal;
  ctx.fillRect(0, 0, width, height);

  const vertical = ctx.createLinearGradient(0, 0, 0, height);
  vertical.addColorStop(0, 'rgba(255,255,255,0)');
  vertical.addColorStop(0.2, 'rgba(255,255,255,0.95)');
  vertical.addColorStop(0.78, 'rgba(255,255,255,0.95)');
  vertical.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  return finish(canvas);
}

/** Soft luminous disc / halo. */
export function glowTexture(size = 128, hardCore = 0.12): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(hardCore, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas);
}

/** Delicate four-point glint for water and motes. */
export function sparkleTexture(size = 128): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  for (const angle of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const lg = ctx.createLinearGradient(-c, 0, c, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-c, -0.8, size, 1.6);
    ctx.restore();
  }
  return finish(canvas);
}

/** A petal / leaf sprite. White so point vertex colours tint it. */
export function petalTexture(size = 64): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.translate(size / 2, size / 2);
  ctx.rotate(-0.6);
  const g = ctx.createRadialGradient(-size * 0.12, -size * 0.1, 0, 0, 0, size * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,248,232,0.98)');
  g.addColorStop(1, 'rgba(255,235,205,0.18)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.21, size * 0.44, 0.35, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,245,220,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-size * 0.02, -size * 0.34);
  ctx.quadraticCurveTo(size * 0.08, 0, 0, size * 0.36);
  ctx.stroke();
  return finish(canvas);
}

/** Butterfly wings, white for tinting. */
export function butterflyTexture(size = 64): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;
  ctx.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) {
    const g = ctx.createRadialGradient(c + side * c * 0.35, c * 0.58, 1, c + side * c * 0.4, c * 0.5, c * 0.46);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(255,245,220,0.58)');
    g.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(c + side * c * 0.29, c * 0.48, c * 0.3, c * 0.38, side * 0.5, 0, TAU);
    ctx.ellipse(c + side * c * 0.23, c * 0.76, c * 0.2, c * 0.22, side * 0.8, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(90,70,58,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c, c * 0.32);
  ctx.lineTo(c, c * 0.8);
  ctx.stroke();
  ctx.fillStyle = 'rgba(90,70,58,0.7)';
  ctx.beginPath();
  ctx.arc(c, c * 0.3, 2.2, 0, TAU);
  ctx.fill();
  return finish(canvas);
}

/** Low, drifting mist card. */
export function mistTexture(size = 256): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const rnd = mulberry32(8123);
  for (let i = 0; i < 22; i++) {
    const x = size * (0.15 + rnd() * 0.7);
    const y = size * (0.3 + rnd() * 0.45);
    const rx = size * (0.08 + rnd() * 0.16);
    const ry = rx * (0.45 + rnd() * 0.3);
    puff(ctx, x, y, rx, ry, 255, 246, 228, 0.06 + rnd() * 0.045);
  }
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas);
}

/** Pale ghost moon with a faint halo. */
export function moonTexture(size = 256): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;
  const halo = ctx.createRadialGradient(c, c, size * 0.11, c, c, size * 0.48);
  halo.addColorStop(0, 'rgba(255,248,232,0.22)');
  halo.addColorStop(0.6, 'rgba(255,244,224,0.06)');
  halo.addColorStop(1, 'rgba(255,244,224,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  const disc = ctx.createRadialGradient(c - size * 0.04, c - size * 0.04, 1, c, c, size * 0.115);
  disc.addColorStop(0, 'rgba(255,251,237,0.95)');
  disc.addColorStop(0.72, 'rgba(244,235,216,0.8)');
  disc.addColorStop(1, 'rgba(244,235,216,0.42)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(c, c, size * 0.11, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-atop';
  const mare = ctx.createRadialGradient(c - 4, c + 3, 1, c - 4, c + 3, size * 0.05);
  mare.addColorStop(0, 'rgba(196,188,188,0.35)');
  mare.addColorStop(1, 'rgba(196,188,188,0)');
  ctx.fillStyle = mare;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas);
}

/** A small dust clump for ash / spores. */
export function dustTexture(size = 64): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finish(canvas);
}
