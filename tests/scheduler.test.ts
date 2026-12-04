import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CombatScheduler } from '../src/combat/CombatScheduler';
import { enemiesAlongPath } from '../src/combat/HitResolver';
import type { Enemy } from '../src/game/Enemies';

function enemy(id: number, x: number, z: number, radius = 0.5): Enemy {
  return {
    id,
    pos: new THREE.Vector3(x, 0, z),
    alive: true,
    dying: false,
    radius,
  } as unknown as Enemy;
}

describe('combat scheduler', () => {
  it('fires tasks in due-time then insertion order', () => {
    const scheduler = new CombatScheduler();
    const order: string[] = [];
    scheduler.schedule(0.2, () => order.push('b'));
    scheduler.schedule(0.1, () => order.push('a'));
    scheduler.schedule(0.2, () => order.push('c'));
    scheduler.update(0.05);
    expect(order).toEqual([]);
    scheduler.update(0.2);
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('cancels a scheduled task', () => {
    const scheduler = new CombatScheduler();
    let fired = false;
    const handle = scheduler.schedule(0.1, () => {
      fired = true;
    });
    handle.cancel();
    scheduler.update(1);
    expect(fired).toBe(false);
    expect(scheduler.pending).toBe(0);
  });

  it('resolves enemies along a curved path', () => {
    const list = [enemy(1, 0, 5), enemy(2, 10, 10), enemy(3, 2, 6.5)];
    const path = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 4),
      new THREE.Vector3(2, 0, 6),
    ];
    const hits = enemiesAlongPath(list, path, 1).map((hit) => hit.id);
    expect(hits).toContain(1);
    expect(hits).toContain(3);
    expect(hits).not.toContain(2);
  });
});
