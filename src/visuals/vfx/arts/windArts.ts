import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { Matter } from '../matter/Matter';
import { puff } from './bladeArts';

/** Wind that goes with whoever is fast: what a dash drags behind it, and what it pushes off from. */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const N = 26;
const _pts = Array.from({ length: N }, () => new THREE.Vector3());
const AIR = { core: 0xffffff, mid: 0xdff3ee, edge: 0x9fd0c6 };
const PALE = 0xdbe7e2;

/** The air drawn along from `a` to `b`: ribbons winding round the way, pale gusts and dust running after. `s`: how strong (1 a dash). */
export function gustTrail(m: Matter, kit: VfxKit, a: THREE.Vector3, b: THREE.Vector3, s = 1, ribbons = 7): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.8) return;
  const ux = dx / len;
  const uz = dz / len;
  for (let k = 0; k < ribbons; k++) {
    const start = (k / ribbons) * Math.PI * 2 + rnd(-0.4, 0.4);
    const turn = rnd(0.5, 0.95) * Math.max(5, len) * (k % 2 ? 1 : -1);
    const r = rnd(0.45, 1.15) * s;
    // Each its own stretch of the way, some of them trailing from behind the start.
    const from = rnd(-0.22, 0.25);
    const to = rnd(0.7, 1.02);
    for (let i = 0; i < N; i++) {
      const v = i / (N - 1);
      const u = from + (to - from) * v;
      // Wide where it has had time to spread, drawn in where they stopped.
      const w = r * (1.35 - 0.95 * v);
      const t = start + turn * v;
      const side = Math.cos(t) * w;
      _pts[i].set(a.x + dx * u - uz * side, a.y + dy * u + 1.05 + Math.sin(t) * w * 0.8, a.z + dz * u + ux * side);
    }
    kit.ribbon('trail', _pts, N, { width: rnd(0.05, 0.13) * (0.6 + 0.4 * s), duration: rnd(0.6, 0.95), delay: k * 0.022, reveal: 0.3, erode: 0.7, ...AIR, intensity: 1, opacity: 0.6 });
  }
  const n = Math.min(9, Math.max(3, Math.round(len * 0.8)));
  for (let i = 0; i < n; i++) {
    const u = (i + Math.random()) / n;
    const side = i % 2 ? 1 : -1;
    const x = a.x + dx * u;
    const y = a.y + dy * u;
    const z = a.z + dz * u;
    puff(m, x, y + rnd(0.5, 1.4), z, ux * rnd(5, 9) * s - uz * side * 1.6, rnd(0.2, 1), uz * rnd(5, 9) * s + ux * side * 1.6, 0.5 * s, 0.55, 0.34, PALE);
    if (i % 2 === 0) puff(m, x, y + 0.15, z, ux * 3 - uz * side * rnd(2.5, 5), rnd(0.4, 1.4), uz * 3 + ux * side * rnd(2.5, 5), 0.5 * s, 0.8, 0.5);
    if (i % 3 === 0) m.flakes.spawn({ kind: 'reed', x, y: y + rnd(0.2, 1.4), z, vx: ux * rnd(6, 12), vy: rnd(0.8, 2.6), vz: uz * rnd(6, 12), size: rnd(0.2, 0.42), life: rnd(0.7, 1.3), color: 0xa8b05a });
  }
}

/** Where someone was a moment ago: the ground blown back the other way, and the air turning where they stood. */
export function gustOff(m: Matter, kit: VfxKit, x: number, y: number, z: number, yaw: number, s = 1): void {
  const ux = Math.sin(yaw);
  const uz = Math.cos(yaw);
  for (let k = 0; k < 3; k++) {
    const start = rnd(0, Math.PI * 2);
    for (let i = 0; i < N; i++) {
      const v = i / (N - 1);
      const t = start + v * 5;
      const w = (0.35 + v * 1.1) * s;
      _pts[i].set(x + Math.cos(t) * w - ux * v * 0.8, y + 0.2 + k * 0.45 + v * 0.5, z + Math.sin(t) * w - uz * v * 0.8);
    }
    kit.ribbon('trail', _pts, N, { width: rnd(0.05, 0.1) * s, duration: 0.6, delay: k * 0.03, reveal: 0.35, erode: 0.7, ...AIR, intensity: 1, opacity: 0.55 });
  }
  for (let i = 0; i < 6; i++) puff(m, x, y + rnd(0.15, 0.8), z, -ux * rnd(3, 8) + rnd(-2, 2), rnd(0.3, 1.5), -uz * rnd(3, 8) + rnd(-2, 2), 0.45 * s, 0.7, 0.4, i % 2 ? PALE : 0x9c8560);
}
