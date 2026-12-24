import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FeedbackDirector } from '../src/combat/FeedbackDirector';
import { TypedEventBus, type CombatEventMap } from '../src/core/events';
import type { Enemy } from '../src/game/Enemies';

function fakeEnemy(): Enemy {
  return { id: 7, pos: new THREE.Vector3(0, 0, 0), alive: true, dying: false } as unknown as Enemy;
}

describe('FeedbackDirector profiles', () => {
  it('routes a crit hit through freeze, trauma, knockback and an impact frame', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const calls: string[] = [];
    const director = new FeedbackDirector(events, {
      playImpact: (mode) => calls.push(`impact:${mode}`),
      addTrauma: (amount) => calls.push(`trauma:${amount}`),
      cameraKick: () => calls.push('kick'),
      fovPunch: () => calls.push('fov'),
      freezeHero: () => calls.push('freezeHero'),
      freezeEnemy: () => calls.push('freezeEnemy'),
      reactEnemy: (_enemy, _dir, knockback, launch) =>
        calls.push(`react:${knockback}:${launch}`),
      spawnDamageNumber: () => calls.push('number'),
      project: () => ({ x: 100, y: 100 }),
      viewport: () => ({ width: 1000, height: 500 }),
    });
    const enemy = fakeEnemy();
    events.emit('hit', {
      target: enemy,
      amount: 50,
      crit: true,
      dir: new THREE.Vector3(1, 0, 0),
      point: new THREE.Vector3(0, 1, 0),
      weight: 'light',
      source: 'bolt',
    });
    expect(calls).toContain('freezeEnemy');
    expect(calls).toContain('freezeHero');
    expect(calls).toContain('number');
    expect(calls.some((call) => call.startsWith('impact:ink'))).toBe(true);
    expect(calls.some((call) => call.startsWith('react:'))).toBe(true);
    expect(director.stats().hits).toBe(1);
    expect(director.stats().lastProfile).toBe('crit');
  });

  it('keeps the ink frame for skills: plain swings only flash, crit or heavy (#86)', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const modes: string[] = [];
    const none = (): void => undefined;
    const director = new FeedbackDirector(events, {
      playImpact: (mode) => modes.push(mode), addTrauma: none, cameraKick: none, fovPunch: none, freezeHero: none, freezeEnemy: none,
      reactEnemy: none, spawnDamageNumber: none, project: () => null, viewport: () => ({ width: 1000, height: 500 }),
    });
    const hit = { target: fakeEnemy(), amount: 50, dir: new THREE.Vector3(1, 0, 0), point: new THREE.Vector3(), source: 'basic' };
    events.emit('hit', { ...hit, crit: true, weight: 'light' });
    for (let i = 0; i < 6; i++) director.update(1 / 60);
    events.emit('hit', { ...hit, crit: false, weight: 'heavy' });
    expect(modes.length).toBeGreaterThan(0);
    expect(modes.every((mode) => mode === 'flash')).toBe(true);
  });

  it('Wake of Blades, Crescendo and Hallowed Ground leave who they hit where they stand', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const moved: Array<[number, number, number]> = [];
    const none = (): void => undefined;
    new FeedbackDirector(events, {
      playImpact: none, addTrauma: none, cameraKick: none, fovPunch: none, freezeHero: none, freezeEnemy: none,
      reactEnemy: (_e, _d, knockback, launch, stagger) => moved.push([knockback, launch, stagger]), spawnDamageNumber: none, project: () => null, viewport: () => ({ width: 1000, height: 500 }),
    });
    const hit = { target: fakeEnemy(), amount: 50, crit: true, dir: new THREE.Vector3(1, 0, 0), point: new THREE.Vector3(), weight: 'heavy' as const };
    for (const source of ['wake', 'crescendo', 'hallow']) events.emit('hit', { ...hit, source });
    for (const [knockback, launch, stagger] of moved) {
      expect([knockback, launch]).toEqual([0, 0]);
      expect(stagger).toBeLessThanOrEqual(0.12);
    }
    expect(moved).toHaveLength(3);
  });

  it('never uses invert/ink/crack when reduceFlashes is on', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const modes: string[] = [];
    const director = new FeedbackDirector(events, {
      playImpact: (mode) => modes.push(mode),
      addTrauma: () => {},
      cameraKick: () => {},
      fovPunch: () => {},
      freezeHero: () => {},
      freezeEnemy: () => {},
      reactEnemy: () => {},
      spawnDamageNumber: () => {},
      project: () => null,
      viewport: () => ({ width: 1000, height: 500 }),
    });
    director.setReduceFlashes(true);
    director.impact('crit');
    director.impact('cataclysm');
    expect(modes).toEqual(['flash', 'flash']);
  });

  it('leaves the screen alone when a slash opens the ground, and for the water forms (#107)', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const modes: string[] = [];
    let trauma = 0;
    const none = (): void => undefined;
    new FeedbackDirector(events, {
      playImpact: (mode) => modes.push(mode),
      addTrauma: (amount) => { trauma += amount; },
      cameraKick: none, fovPunch: none, freezeHero: none, freezeEnemy: none, reactEnemy: none, spawnDamageNumber: none,
      project: () => null,
      viewport: () => ({ width: 1000, height: 500 }),
    });
    const ground = { kind: 'crater' as const, point: new THREE.Vector3(), radius: 5, amount: 5 };
    events.emit('worldDamage', { ...ground, frameless: true });
    expect(trauma).toBeGreaterThan(0);
    events.emit('hit', { target: fakeEnemy(), amount: 9, crit: true, dir: new THREE.Vector3(1, 0, 0), point: new THREE.Vector3(), weight: 'heavy', source: 'tidal6' });
    expect(modes).toEqual([]);
    events.emit('worldDamage', ground);
    expect(modes).toHaveLength(1);
  });

  it('allows debug patches without losing nested hitstop fields', () => {
    const events = new TypedEventBus<CombatEventMap>();
    const director = new FeedbackDirector(events, {
      playImpact: () => {},
      addTrauma: () => {},
      cameraKick: () => {},
      fovPunch: () => {},
      freezeHero: () => {},
      freezeEnemy: () => {},
      reactEnemy: () => {},
      spawnDamageNumber: () => {},
      project: () => null,
      viewport: () => ({ width: 1, height: 1 }),
    });
    director.setIntensity(0.5);
    director.set('heavy', { trauma: 0.1 });
    expect(director.intensity).toBe(0.5);
    expect(director.stats().intensity).toBe(0.5);
  });
});
