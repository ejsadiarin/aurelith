import * as THREE from 'three';
import type { Model } from './WeaponModels';

/**
 * The sword Borin makes for a friend (#285): a look for longsword and katana, with a name engraved along the fuller. The models are
 * `smithlong` and `smithkatana` (assets-src/blender/weapons/build.py); the letters are drawn here, on a strip of its own on either face.
 */
export const NAMED_FAMILIES = ['longsword', 'katana'] as const;
export type NamedFamily = (typeof NAMED_FAMILIES)[number];
export const NAMED_FILES: Readonly<Record<NamedFamily, 'smithlong' | 'smithkatana'>> = { longsword: 'smithlong', katana: 'smithkatana' };

interface Fuller {
  /** Its middle: x at a height, in the weapon's frame. */
  line: ReadonlyArray<readonly [y: number, x: number]>;
  /** The letters' field across it, and how far its floor lies from the blade's middle, m. */
  wide: number;
  floor: number;
}
/** Where the scripts leave room for a name. */
export const FULLERS: Readonly<Record<NamedFamily, Fuller>> = {
  longsword: { line: [[0.185, 0], [0.6, 0]], wide: 0.0215, floor: 0.0083 },
  // It follows the sweep of the steel: 0.655 of the way from edge to back.
  katana: { line: [[0.17, 0.0036], [0.25, 0.0032], [0.32, 0.0027], [0.38, 0.0037], [0.44, 0.0059], [0.5, 0.0085], [0.56, 0.0115]], wide: 0.0132, floor: 0.0083 },
};
const TALL = 88;

/** How the letters are set: as large as the field allows, smaller for a long name. `measure`: the name's width at a size of 100 px. */
export function letterSize(wide: number, tall: number, measure: number): number {
  return Math.min(tall * 0.98, ((wide - tall * 0.4) / Math.max(measure, 1)) * 100);
}
/** A short name is set wide: px between its letters, so that it takes up to half the fuller. */
export const letterGap = (wide: number, size: number, count: number, set: number): number => Math.min(size * 0.55, Math.max(size * 0.1, (wide * 0.52 - set) / Math.max(1, count)));

/** The name in gold on nothing, an engraver's two strokes: a shadow in the cut and a light on its far lip. */
function letters(name: string, wide: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = TALL;
  const g = canvas.getContext('2d')!;
  const font = (px: number): string => `600 ${px}px Georgia, 'Noto Serif', 'DejaVu Serif', serif`;
  g.font = font(100);
  const spaced = (gap: number): void => {
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${gap.toFixed(1)}px`;
  };
  spaced(10);
  const px = letterSize(wide, TALL, g.measureText(name).width);
  g.font = font(px);
  spaced(0);
  spaced(letterGap(wide, px, [...name].length, g.measureText(name).width));
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // By its own height, not the font's: letters with tails sit as well as those without.
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = g.measureText(name);
  const y = TALL / 2 + (up - down) / 2;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(18, 9, 8, 0.95)';
  g.lineWidth = Math.max(3, px * 0.11);
  g.strokeText(name, wide / 2, y);
  g.fillStyle = '#8f4a1c';
  g.fillText(name, wide / 2, y + px * 0.025);
  g.fillStyle = '#ffd58a';
  g.fillText(name, wide / 2, y - px * 0.012);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A strip along the fuller, read from the guard to the point on both faces. */
function strip({ line, wide, floor }: Fuller): THREE.BufferGeometry {
  const n = line.length;
  const [position, normal, uv, index] = [[], [], [], []] as number[][];
  const long = line[n - 1][0] - line[0][0];
  for (const face of [1, -1]) {
    const first = position.length / 3;
    line.forEach(([y, x], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(n - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Across the blade, square to its line there.
      const [cx, cy] = [(b[0] - a[0]) / l, -(b[1] - a[1]) / l];
      for (const s of [-1, 1]) {
        position.push(x + (cx * s * wide) / 2, y + (cy * s * wide) / 2, face * (floor + 0.0004));
        normal.push(0, 0, face);
        // The letters' tops lie to the left of whoever reads.
        uv.push((y - line[0][0]) / long, (s * -face + 1) / 2);
      }
      if (i > 0) {
        const k = first + i * 2;
        const quad = [k - 2, k - 1, k + 1, k - 2, k + 1, k];
        index.push(...(face > 0 ? quad : quad.reverse()));
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** One hero's name in steel: the two models, and the letters. Whoever wears it (`WeaponDress.name`) only borrows it. */
export class NamedSteel {
  private readonly cuts = new Map<NamedFamily, { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial; texture: THREE.CanvasTexture }>();

  constructor(readonly name: string, readonly models: Partial<Record<NamedFamily, Model>>) {}

  /** The engraving as a mesh, to lie on the blade of `family`. */
  engraving(family: NamedFamily): THREE.Mesh {
    let cut = this.cuts.get(family);
    if (!cut) {
      const { line, wide } = FULLERS[family];
      const long = line[line.length - 1][0] - line[0][0];
      const texture = letters(this.name, Math.round((TALL * long) / wide));
      cut = { geometry: strip(FULLERS[family]), texture, material: new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) };
      cut.material.name = 'blade-name';
      this.cuts.set(family, cut);
    }
    const mesh = new THREE.Mesh(cut.geometry, cut.material);
    mesh.name = 'blade-name';
    mesh.userData.noGhost = true;
    return mesh;
  }

  dispose(): void {
    for (const { geometry, material, texture } of this.cuts.values()) {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    }
    this.cuts.clear();
  }
}
