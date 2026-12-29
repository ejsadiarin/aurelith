import * as THREE from 'three';

/**
 * What the hero's horse wears (#239), modelled on the body at rest (metres, z ahead):
 * a blue cloth with a star and a gold hem, a pale saddle, gold straps. The straps
 * are fitted to the body's own points, so they lie on it wherever it is wide.
 */
const BLUE = 0x2430a8;
const GOLD = new THREE.Color(0xd9a441);
const PALE = new THREE.Color(0xeee6f4);

class Build {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];

  /** A sheet of `rows` × `cols` points; `at` gives place, colour and (for the cloth) its spot in the picture. */
  sheet(rows: number, cols: number, at: (r: number, c: number) => { p: readonly [number, number, number]; c?: THREE.Color; uv?: readonly [number, number] }): void {
    const from = this.pos.length / 3;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const q = at(r / rows, c / cols);
      this.pos.push(...q.p);
      const k = q.c ?? WHITE;
      this.col.push(k.r, k.g, k.b);
      // Off the cloth the picture is plain white.
      this.uv.push(...(q.uv ?? [0.985, 0.015]));
      if (r && c) {
        const o = from + r * (cols + 1) + c;
        this.index.push(o - cols - 2, o - cols - 1, o, o - cols - 2, o, o - 1);
      }
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}
const WHITE = new THREE.Color(0xffffff);

/** Down the side of the barrel: how far from the middle, how high. */
const SIDE = [[0, 1.515], [0.12, 1.505], [0.2, 1.43], [0.25, 1.31], [0.272, 1.17], [0.285, 1.0], [0.29, 0.8], [0.29, 0.5]] as const;
function side(s: number): [number, number] {
  let left = s;
  for (let i = 1; i < SIDE.length; i++) {
    const [[xa, ya], [xb, yb]] = [SIDE[i - 1], SIDE[i]];
    const d = Math.hypot(xb - xa, yb - ya);
    if (left <= d || i === SIDE.length - 1) return [xa + ((xb - xa) * left) / d, ya + ((yb - ya) * left) / d];
    left -= d;
  }
  return [0, 0];
}

/** How far down the cloth hangs, from front (0) to back (1): a point behind the rider's leg. */
const hang = (v: number): number => 0.5 + 0.3 * Math.max(0, 1 - Math.abs(v - 0.55) / 0.42);

export function saddleGeometry(body: Float32Array): THREE.BufferGeometry {
  const b = new Build();
  b.sheet(26, 48, (r, c) => {
    const u = c * 2 - 1;
    const [x, y] = side(Math.abs(u) * hang(r));
    return { p: [Math.sign(u) * x, y, 0.31 - r * 0.86], uv: [r * 0.94, 0.06 + 0.94 * Math.abs(u)] };
  });
  // The saddle: a low shell, higher before and behind, gold at its rim.
  b.sheet(28, 16, (r, c) => {
    const [u, v] = [c * 2 - 1, r * 2 - 1];
    const w = 0.21 + 0.03 * v;
    const x = u * w;
    const y = 1.585 - 0.17 * Math.abs(u) ** 2.4 + Math.max(0, Math.abs(v) - 0.5) ** 2 * (v > 0 ? 0.46 : 0.3);
    return { p: [x, y, 0.23 - r * 0.53], c: r < 0.08 || r > 0.93 || Math.abs(u) > 0.88 ? GOLD : PALE };
  });
  // The breast strap: round the chest from one side of the saddle to the other.
  strap(b, body, new THREE.Vector3(0, 1.3, 0.28), new THREE.Vector3(0, -0.12, 1), 0.024, 0.02, -1.5, 1.5, 0.75);
  return b.done();
}

export function bridleGeometry(body: Float32Array): THREE.BufferGeometry {
  const b = new Build();
  strap(b, body, new THREE.Vector3(0, 1.625, 1.335), new THREE.Vector3(0, 0.66, 0.75), 0.014, 0.008, -Math.PI, Math.PI, 0.2);
  // The cheeks, from the nose band up to the ear.
  for (const s of [-1, 1]) {
    b.sheet(10, 1, (r, c) => {
      const y = 1.6 + 0.26 * r + (c - 0.5) * 0.012;
      const z = 1.345 - 0.17 * r + (c - 0.5) * 0.022;
      return { p: [s * (widest(body, y, z) + 0.008), y, z], c: GOLD };
    });
  }
  return b.done();
}

/** Where the reins are fastened, at rest, on the head (its left; mirror x for the right). */
export const BIT = new THREE.Vector3(0.085, 1.56, 1.4);

/** The body's half width at (y, z). */
function widest(body: Float32Array, y: number, z: number): number {
  let x = 0.05;
  for (let i = 0; i < body.length; i += 3) if (Math.abs(body[i + 1] - y) < 0.025 && Math.abs(body[i + 2] - z) < 0.025) x = Math.max(x, Math.abs(body[i]));
  return x;
}

/** A band round the body in the plane through `centre` spanned by x and `ahead`, from angle `from` to `to` (0: straight ahead); points farther than `most` are another part of the body. */
function strap(b: Build, body: Float32Array, centre: THREE.Vector3, ahead: THREE.Vector3, half: number, off: number, from: number, to: number, most: number): void {
  const fwd = ahead.clone().normalize();
  const up = new THREE.Vector3(0, fwd.z, -fwd.y);
  const n = 48;
  const reach = new Float32Array(n + 1);
  for (let i = 0; i < body.length; i += 3) {
    const [x, y, z] = [body[i], body[i + 1] - centre.y, body[i + 2] - centre.z];
    if (Math.abs(y * up.y + z * up.z) > half + 0.018) continue;
    const a = y * fwd.y + z * fwd.z;
    if (Math.hypot(x, a) > most) continue;
    const at = ((Math.atan2(x, a) - from) / (to - from)) * n;
    for (let k = Math.max(0, Math.floor(at)); k <= Math.min(n, Math.ceil(at)); k++) reach[k] = Math.max(reach[k], Math.hypot(x, a));
  }
  // Gaps are filled from their neighbours, and the band is drawn tight.
  for (let pass = 0; pass < 4; pass++) for (let k = 0; k <= n; k++) reach[k] = Math.max(reach[k], 0.5 * ((reach[k - 1] ?? reach[k]) + (reach[k + 1] ?? reach[k])));
  b.sheet(3, n, (r, c) => {
    const a = from + (to - from) * c;
    const d = reach[Math.round(c * n)] + off + (r > 0.2 && r < 0.8 ? 0.006 : 0);
    const h = (r - 0.5) * 2 * half;
    return { p: [Math.sin(a) * d, centre.y + fwd.y * Math.cos(a) * d + up.y * h, centre.z + fwd.z * Math.cos(a) * d + up.z * h], c: GOLD };
  });
}

/** The cloth's picture: blue, a gold hem with a fine line inside it, a star where it hangs down. */
export function clothPicture(): THREE.Texture {
  const [w, h] = [512, 512];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  // u: front → back (to 0.94), v: 0.06 at the back's middle → 1 at the hem; the canvas counts down from v = 1.
  const right = w * 0.94;
  const low = h * 0.94;
  const blue = g.createLinearGradient(0, 0, 0, low);
  blue.addColorStop(0, `#${new THREE.Color(BLUE).getHexString()}`);
  blue.addColorStop(1, '#1b2278');
  g.fillStyle = blue;
  g.fillRect(0, 0, right, low);
  // The weave.
  for (let i = 0; i < 1400; i++) {
    const [x, y] = [(i * 97.3) % right, (i * 61.7) % low];
    g.fillStyle = i % 2 ? '#ffffff0a' : '#0000120d';
    g.fillRect(x, y, 2, 26);
  }
  const gold = '#e2ab45';
  g.fillStyle = gold;
  g.fillRect(0, 0, right, 17);
  g.fillRect(0, 0, 15, low);
  g.fillRect(right - 15, 0, 15, low);
  g.fillRect(28, 29, right - 56, 4);
  g.fillRect(28, 29, 4, low);
  g.fillRect(right - 32, 29, 4, low);
  const [cx, cy] = [right * 0.56, h * 0.24];
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 4 === 0 ? 66 : i % 2 === 0 ? 34 : 13;
    g.lineTo(cx + Math.sin(a) * r * 0.62, cy - Math.cos(a) * r);
  }
  g.closePath();
  g.fillStyle = '#f3ead2';
  g.fill();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
