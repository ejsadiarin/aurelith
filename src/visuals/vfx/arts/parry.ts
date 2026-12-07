/**
 * #65: class parry visuals from the pooled kit (no new geometry or shaders,
 * so nothing compiles on the first parry). Each style has a guard (the 0.18 s
 * window opening: it fades on its own if nothing lands) and a break (the blow
 * turned aside):
 *  - arcane (mage): a rune sigil thrown up at arm's length, ringed in gold-violet;
 *    on a parry it flares, ripples the screen and sheds a second ring.
 *  - shield (warrior): the shield rim lights warm gold; on a parry a hard
 *    flash ring, a horizontal shock arc and a second rim ring.
 *  - wind (ranger): a crescent gust swept across the front; on a parry two
 *    crossing crescents and a teal gust ring.
 * `at` is the hero's feet, `dir` the unit ground-plane direction it guards.
 */
import * as THREE from 'three';
import type { VfxKit } from '../kit/VfxKit';
import type { ParryVfx } from '../../../combat/parryStyles';

const ARCANE = { core: 0xfffaf0, mid: 0xd9b8ff, edge: 0x7b4dff };
const ARCANE_GOLD = { core: 0xffffff, mid: 0xffe3a0, edge: 0xb07bff };
const SHIELD = { core: 0xffffff, mid: 0xffd27a, edge: 0xff7a2a };
const WIND = { core: 0xf4fffb, mid: 0x9ff0cf, edge: 0x22a884 };

const _n = new THREE.Vector3();

/** The guard's centre: chest height, a little in front of the body. */
function front(at: THREE.Vector3, dir: THREE.Vector3, reach: number, height: number): { x: number; y: number; z: number } {
  return { x: at.x + dir.x * reach, y: at.y + height, z: at.z + dir.z * reach };
}

export function parryGuard(kit: VfxKit, style: ParryVfx, at: THREE.Vector3, dir: THREE.Vector3): void {
  _n.set(dir.x, 0, dir.z).normalize();
  const yaw = Math.atan2(dir.x, dir.z);
  if (style === 'arcane') {
    const p = front(at, dir, 0.85, 1.2);
    kit.spawn('sigil', { ...p, normal: _n, from: 0.5, to: 1.85, duration: 0.36, erode: 0.55, reveal: 0.12, spin: 3.2, ease: 'back', ...ARCANE, intensity: 2.2 });
    kit.spawn('ring', { ...p, normal: _n, from: 0.5, to: 1.2, duration: 0.28, erode: 0.5, ...ARCANE_GOLD, intensity: 2.4, opacity: 0.85 });
  } else if (style === 'shield') {
    const p = front(at, dir, 0.6, 1.15);
    kit.spawn('ring', { ...p, normal: _n, from: 0.55, to: 0.78, duration: 0.32, erode: 0.6, ...SHIELD, intensity: 3 });
    kit.spawn('disc', { ...p, normal: _n, from: 0.55, to: 0.7, duration: 0.26, erode: 0.4, ...SHIELD, intensity: 1.3, opacity: 0.5 });
  } else {
    kit.spawn('arc', {
      x: at.x,
      y: at.y + 1.1,
      z: at.z,
      yaw,
      roll: -0.45,
      from: [1.05, 1, 1.05],
      to: [1.3, 1, 1.3],
      duration: 0.26,
      reveal: 0.55,
      erode: 0.4,
      ...WIND,
      intensity: 2.2,
    });
  }
}

export function parryBreak(kit: VfxKit, style: ParryVfx, at: THREE.Vector3, dir: THREE.Vector3): void {
  _n.set(dir.x, 0, dir.z).normalize();
  const yaw = Math.atan2(dir.x, dir.z);
  if (style === 'arcane') {
    const p = front(at, dir, 0.95, 1.2);
    kit.spawn('sigil', { ...p, normal: _n, from: 1.5, to: 2.7, duration: 0.5, erode: 0.3, spin: -5, ...ARCANE_GOLD, intensity: 3.2 });
    kit.spawn('ring', { ...p, normal: _n, from: 0.6, to: 3.4, duration: 0.42, erode: 0.25, ...ARCANE, intensity: 2.8 });
    kit.spawn('ring', { ...p, normal: _n, from: 0.3, to: 2.1, duration: 0.3, delay: 0.06, erode: 0.3, ...ARCANE_GOLD, intensity: 2.4, opacity: 0.8 });
    kit.distort(p.x, p.y, p.z, 0.35);
  } else if (style === 'shield') {
    const p = front(at, dir, 0.7, 1.15);
    kit.spawn('ring', { ...p, normal: _n, from: 0.55, to: 2.4, duration: 0.3, erode: 0.2, ...SHIELD, intensity: 3.4 });
    kit.spawn('ring', { ...p, normal: _n, from: 0.5, to: 0.95, duration: 0.45, erode: 0.55, ...SHIELD, intensity: 3 });
    kit.spawn('arc', {
      x: at.x,
      y: at.y + 1.15,
      z: at.z,
      yaw,
      from: [1.2, 1, 1.2],
      to: [2.2, 1, 2.2],
      duration: 0.24,
      reveal: 0.2,
      erode: 0.3,
      ...SHIELD,
      intensity: 3,
    });
    kit.distort(p.x, p.y, p.z, 0.22);
  } else {
    for (const roll of [-0.42, 0.38]) {
      kit.spawn('arc', {
        x: at.x,
        y: at.y + 1.1,
        z: at.z,
        yaw,
        roll,
        from: [1.3, 1, 1.3],
        to: [2.1, 1, 2.1],
        duration: 0.32,
        delay: roll > 0 ? 0.05 : 0,
        reveal: 0.4,
        erode: 0.35,
        ...WIND,
        intensity: 2.6,
      });
    }
    const p = front(at, dir, 1.1, 1.1);
    kit.spawn('ring', { ...p, normal: _n, from: 0.4, to: 2.6, duration: 0.36, erode: 0.3, ...WIND, intensity: 2.4 });
  }
}
