import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeathFx } from '../src/visuals/hollow/DeathFx';

afterEach(() => vi.restoreAllMocks());

describe('ash of a fallen Hollow (#14)', () => {
  it('rises even when no ember is due on the first frame, and ends by itself', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // every ember waits 0.25 s
    const fx = new DeathFx<object>(() => {});
    const hero = new THREE.Vector3();
    fx.ashBurst(new THREE.Vector3(), 1.8);
    fx.update(1 / 60, 0, hero);
    expect(fx.liveAsh).toBe(0);
    for (let i = 1; i < 30; i++) fx.update(1 / 60, i / 60, hero);
    expect(fx.liveAsh).toBe(26);
    for (let i = 0; i < 180; i++) fx.update(1 / 60, 0.5 + i / 60, hero);
    expect(fx.liveAsh).toBe(0);
    fx.dispose();
  });
});
