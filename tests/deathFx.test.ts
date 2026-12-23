import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEATH, DeathFx } from '../src/visuals/hollow/DeathFx';

afterEach(() => vi.restoreAllMocks());

describe('ash of a fallen Hollow (#14, #133)', () => {
  it('comes off even when none is due on the first frame, and ends by itself', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // every flake waits 0.03 s
    const fx = new DeathFx<object>(() => {});
    const hero = new THREE.Vector3();
    fx.struck(new THREE.Vector3(), 1.8);
    fx.update(1 / 60, 0, hero);
    expect(fx.liveAsh).toBe(0);
    for (let i = 1; i < 10; i++) fx.update(1 / 60, i / 60, hero);
    expect(fx.liveAsh).toBeGreaterThan(5);
    for (let i = 0; i < 200; i++) fx.update(1 / 60, 0.5 + i / 60, hero);
    expect(fx.liveAsh).toBe(0);
    fx.dispose();
  });

  it('lets the body burn only after it has lain, and lands every soul', () => {
    let landed = 0;
    const fx = new DeathFx<object>(() => landed++);
    const at = (out: THREE.Vector3): void => { out.set(0, 0.2, 0); };
    const out = new THREE.Vector3();
    for (let t = 0; t < DEATH.rest - 0.15; t += 1 / 60) fx.shed(1 / 60, t, 1.8, false, at, out);
    fx.update(0.1, 0, new THREE.Vector3(50, 0, 0));
    expect(fx.liveAsh).toBe(0);
    for (let t = DEATH.rest; t < DEATH.rest + DEATH.burn; t += 1 / 60) {
      fx.shed(1 / 60, t, 1.8, false, at, out);
      fx.update(1 / 60, t, new THREE.Vector3(50, 0, 0));
    }
    expect(fx.liveAsh).toBeGreaterThan(60);
    fx.mote(new THREE.Vector3(), {});
    expect(fx.pendingMotes).toBe(1);
    fx.flush();
    expect(landed).toBe(1);
    expect(fx.pendingMotes).toBe(0);
    fx.dispose();
  });
});
