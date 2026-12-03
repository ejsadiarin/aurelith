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

/** Soft volumetric shaft for awakened shrines and the crown. */
export function beamTexture(width = 128, height = 512): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(width, height);
  const cx = width * 0.5;
  const rnd = mulberry32(781);

  const drawBand = (halfWidth: number, alpha: number): void => {
    const grad = ctx.createLinearGradient(cx - halfWidth, 0, cx + halfWidth, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.22, `rgba(255,255,255,${alpha * 0.32})`);
    grad.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.78, `rgba(255,255,255,${alpha * 0.32})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - halfWidth, 0, halfWidth * 2, height);
  };

  ctx.globalCompositeOperation = 'lighter';
  drawBand(width * 0.44, 0.2);
  drawBand(width * 0.2, 0.42);
  drawBand(width * 0.055, 0.72);

  // faint rising streaks
  for (let i = 0; i < 26; i++) {
    const x = cx + (rnd() - 0.5) * width * 0.36;
    const sx = width * (0.002 + rnd() * 0.006);
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45 + rnd() * 0.3, `rgba(255,255,255,${0.12 + rnd() * 0.2})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - sx, 0, sx * 2, height);
  }

  ctx.globalCompositeOperation = 'destination-in';
  const vertical = ctx.createLinearGradient(0, 0, 0, height);
  vertical.addColorStop(0, 'rgba(0,0,0,0)');
  vertical.addColorStop(0.12, 'rgba(0,0,0,0.85)');
  vertical.addColorStop(0.32, 'rgba(0,0,0,1)');
  vertical.addColorStop(0.8, 'rgba(0,0,0,0.28)');
  vertical.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  return finish(canvas);
}

/**
 * A seamless painted horizon of blue-violet ridges, used on a cylinder so the
 * distance reads as atmosphere rather than a row of flat wall panels.
 */
export function mountainPanoramaTexture(width = 2048, height = 512): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);

  const layers = [
    {
      baseline: 0.4,
      amp: 0.13,
      phase: 1.3,
      top: [208, 194, 197] as const,
      bottom: [147, 147, 163] as const,
      spires: 0.08,
    },
    {
      baseline: 0.54,
      amp: 0.14,
      phase: 3.8,
      top: [167, 163, 177] as const,
      bottom: [106, 113, 132] as const,
      spires: 0.1,
    },
    {
      baseline: 0.69,
      amp: 0.16,
      phase: 0.6,
      top: [131, 140, 156] as const,
      bottom: [64, 79, 102] as const,
      spires: 0.13,
    },
  ];

  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li];
    const grad = ctx.createLinearGradient(0, height * 0.2, 0, height);
    grad.addColorStop(0, `rgb(${layer.top[0]},${layer.top[1]},${layer.top[2]})`);
    grad.addColorStop(0.55, `rgb(${layer.bottom[0]},${layer.bottom[1]},${layer.bottom[2]})`);
    grad.addColorStop(1, `rgb(${Math.max(0, layer.bottom[0] - 20)},${Math.max(0, layer.bottom[1] - 20)},${Math.max(0, layer.bottom[2] - 20)})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const steps = 220;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * TAU;
      const broad =
        Math.sin(t * 2 + layer.phase) * 0.24 +
        Math.sin(t * 3 - layer.phase * 0.7) * 0.17 +
        Math.sin(t * 5 + layer.phase * 1.9) * 0.1 +
        Math.sin(t * 9 - 1.4) * 0.045;
      const spike =
        Math.pow(Math.max(0, Math.sin(t * 7 + layer.phase * 2.1)), 7) * layer.spires +
        Math.pow(Math.max(0, Math.sin(t * 13 - 0.8)), 9) * layer.spires * 0.6;
      const top = layer.baseline - layer.amp * (0.5 + broad) - spike;
      const x = (i / steps) * width;
      const y = height * Math.max(0.05, top);
      if (i === 0) ctx.lineTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // A breath of warm sunlight along one flank of each ridge.
    ctx.save();
    ctx.clip();
    const warm = ctx.createLinearGradient(0, height * 0.2, width, height * 0.3);
    warm.addColorStop(0, 'rgba(233,201,174,0.3)');
    warm.addColorStop(0.32, 'rgba(233,201,174,0.04)');
    warm.addColorStop(0.7, 'rgba(140,142,174,0.08)');
    warm.addColorStop(1, 'rgba(188,167,184,0.22)');
    ctx.fillStyle = warm;
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Soften the bottom into the valley's warm haze.
  ctx.globalCompositeOperation = 'destination-out';
  const fade = ctx.createLinearGradient(0, height * 0.82, 0, height);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,0.7)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';

  const tex = finish(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
