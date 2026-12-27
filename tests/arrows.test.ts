/** #109: the hero's arrows arrive when the blow does, stand in what they hit and let go of what is gone. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { shotSeconds } from '../src/combat/freeShot';
import { Arrows } from '../src/visuals/vfx/Arrows';
import { Matter } from '../src/visuals/vfx/matter/Matter';
import { Steel } from '../src/visuals/vfx/matter/Steel';

const DT = 1 / 60;
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const kit = (): Arrows => new Arrows(new Matter());
const only = (arrows: Arrows): ReturnType<Arrows['list']>[number] => arrows.list()[0];

describe('arrows (#109)', () => {
  it('an arrow is quicker the nearer it is, never slower than a bolt', () => {
    for (let d = 1; d <= 17; d++) {
      expect(shotSeconds('arrow', d)).toBeLessThanOrEqual(shotSeconds('bolt', d) + 0.03);
      expect(shotSeconds('arrow', d)).toBeGreaterThanOrEqual(0.07);
    }
    expect(shotSeconds('arrow', 4)).toBeLessThan(shotSeconds('arrow', 14));
    // The bolt's own flight is what it was.
    expect(shotSeconds('bolt', 10)).toBeCloseTo(0.242, 6);
  });

  it('is at its mark on the frame the blow lands, having bowed a little on the way', () => {
    const arrows = kit();
    const seconds = 0.2;
    const id = arrows.loose(at(0, 1.4, 0), at(0, 1.4, 12), seconds, null);
    let left = seconds;
    let top = 0;
    while (left > 0) {
      arrows.fly(DT);
      left -= DT;
      top = Math.max(top, only(arrows).y);
    }
    expect(only(arrows).z).toBeCloseTo(12, 5);
    expect(top).toBeGreaterThan(1.55);
    expect(top).toBeLessThan(1.9);
    arrows.land(id, 'stone');
    expect(only(arrows).phase).toBe('stuck');
  });

  it('goes with the body it stands in, and falls when that one does', () => {
    const arrows = kit();
    const root = new THREE.Object3D();
    root.position.set(0, 0, 8);
    const body = { alive: true, model: { root } };
    const id = arrows.loose(at(0, 1.4, 0), at(0, 1.2, 7.6), 0.1, null);
    arrows.fly(0.1);
    arrows.land(id, 'body', body);
    arrows.update(DT);
    const x = only(arrows).x;
    expect(only(arrows).onBody).toBe(true);
    root.position.x += 3;
    arrows.update(DT);
    expect(only(arrows).x).toBeCloseTo(x + 3, 5);
    body.alive = false;
    for (let i = 0; i < 60; i++) arrows.update(DT);
    expect(only(arrows).phase).toBe('lie');
    expect(only(arrows).y).toBeLessThan(0.1);
  });

  it('lets go when what it stood in is gone, and fades after some seconds', () => {
    const arrows = kit();
    let solid = true;
    arrows.stands = () => solid;
    arrows.land(arrows.loose(at(0, 1.4, 0), at(0, 1.2, 7), 0.1, null), 'wood');
    for (let i = 0; i < 40; i++) arrows.update(DT);
    expect(only(arrows).phase).toBe('stuck');
    solid = false;
    for (let i = 0; i < 20; i++) arrows.update(DT);
    expect(only(arrows).phase).toBe('fall');
    for (let i = 0; i < 300; i++) arrows.update(DT);
    // #218: long enough to be called home.
    expect(arrows.list()).toHaveLength(1);
    for (let i = 0; i < 300; i++) arrows.update(DT);
    expect(arrows.list()).toHaveLength(0);
    expect(arrows.mesh.visible).toBe(false);
  });

  it('is broken by a skill it meets, stands in a wall that stops it, and drops out of the open air', () => {
    const arrows = kit();
    const met = { x: 0, y: 1.3, z: 5, stopped: 'clash' };
    arrows.loose(at(0, 1.4, 0), at(0, 1.2, 12), 0.2, met);
    arrows.fly(DT);
    expect(only(arrows).phase).toBe('fall');
    arrows.clear();
    arrows.loose(at(0, 1.4, 0), at(0, 1.2, 12), 0.2, { ...met, stopped: 'wall' });
    arrows.fly(DT);
    expect(only(arrows)).toMatchObject({ phase: 'stuck', z: expect.closeTo(5.2, 1) });
    arrows.clear();
    arrows.land(arrows.loose(at(0, 1.4, 0), at(0, 1.4, 12), 0.2, null), 'air');
    for (let i = 0; i < 90 && only(arrows).phase === 'fall'; i++) arrows.update(DT);
    // Still fast: it goes into the ground further on.
    expect(only(arrows).phase).toBe('stuck');
    expect(only(arrows).z).toBeGreaterThan(14);
  });

  it('never needs more than its pool', () => {
    const arrows = kit();
    for (let i = 0; i < 120; i++) arrows.land(arrows.loose(at(0, 1, 0), at(i * 0.1, 1, 8), 0.1, null), 'stone');
    arrows.update(DT);
    expect(arrows.list().length).toBe(72);
  });

  it('flies home from where it stood, and only from there (#218)', () => {
    const arrows = kit();
    const id = arrows.loose(at(0, 1.4, 0), at(0, 1.2, 7), 0.1, null);
    const where = at(0, 0, 0);
    expect(arrows.whereIs(id, where)).toBe('moves');
    expect(arrows.recall(id, at(0, 1, 0), 0.2, null)).toBe(false);
    arrows.land(id, 'wood');
    expect(arrows.whereIs(id, where)).toBe('stands');
    expect(where.z).toBeCloseTo(7, 0);
    expect(arrows.recall(id, at(0, 1, 0), 0.2, null)).toBe(true);
    for (let i = 0; i < 6; i++) arrows.fly(DT);
    expect(only(arrows).z).toBeCloseTo(3.6, 0);
    arrows.take(id);
    expect(arrows.whereIs(id, where)).toBe('gone');
  });
});

describe('sparks and scars (#109)', () => {
  it('sparks bounce on the ground, and everything goes back to the pool', () => {
    const steel = new Steel();
    steel.groundAt = () => 1;
    steel.fan(0, 2, 0, 0, 0.3, 1, 60, 9, 0.6);
    steel.flare(0, 2, 0, 0, 0.7, 1.2, 0.04, 0.2, 0xffffff);
    steel.scar({ x0: 0, z0: 0, x1: 3, z1: 1, width: 0.1, life: 2 });
    steel.update(DT);
    expect(steel.active).toBeGreaterThan(60);
    const heads = (steel.group.children[1] as THREE.Mesh).geometry.getAttribute('iB');
    for (let i = 0; i < 160; i++) {
      steel.update(DT);
      const n = ((steel.group.children[1] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount;
      for (let k = 0; k < n; k++) expect(heads.getY(k)).toBeGreaterThan(1);
    }
    expect(steel.active).toBe(0);
  });
});
