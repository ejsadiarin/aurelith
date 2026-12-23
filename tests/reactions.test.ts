import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { REACTIONS } from '../src/combat/elements/reactions';
import { SurfaceField, type PaintSource } from '../src/combat/elements/SurfaceField';
import { REACTION_IDS } from '../src/combat/elements/types';
import { gale, galeBurst, swallow } from '../src/visuals/vfx/matter/Currents';
import { REACTION_LOOKS } from '../src/visuals/vfx/matter/reactionLooks';
import type { VolumeParticle, Volumes } from '../src/visuals/vfx/matter/Volumes';

const hero: PaintSource = { owner: 0, team: 'dawn', burn: 5 };
const puff = (x: number, y: number, z: number, airy = 1): VolumeParticle => ({
  active: true, x, y, z, t: 1, life: 2.4, vx: 0, vy: 0, vz: 0, s0: 1.7, s1: 3.6, drag: 0, gravity: 0, fadeOut: 0.6, opacity: 0.5, ax: 0, ay: 1, az: 0, airy, roll: 0, rx: 0, rz: 1, kx: 0, kz: 0, r: 0.5, g: 0.5, b: 0.5, mark: 0,
});
const air = (...live: VolumeParticle[]): Volumes => ({ live }) as unknown as Volumes;
const torn = { x: 0, y: 0, z: 0 };

describe('reactions (#105)', () => {
  it('each has its own callout, its own sound and three beats', () => {
    const cues = REACTION_IDS.map((id) => REACTIONS[id].cue);
    expect(new Set(cues).size).toBe(REACTION_IDS.length);
    expect(new Set(REACTION_IDS.map((id) => REACTIONS[id].callout)).size).toBe(REACTION_IDS.length);
    for (const id of REACTION_IDS) {
      expect(REACTIONS[id].callout.length, id).toBeGreaterThan(2);
      expect(CUES[REACTIONS[id].cue], id).toBeDefined();
      expect(REACTION_LOOKS[id].trace.at, id).toBeGreaterThanOrEqual(REACTION_LOOKS[id].change.at);
    }
  });

  it('wind, earth and void clear the ground in three different ways', () => {
    const lit = (): SurfaceField => {
      const f = new SurfaceField({ fuel: () => 0, water: () => 0 });
      f.paint('solar', 0, 0, 3, 1, hero);
      return f;
    };
    expect(lit().paint('stone', 0, 0, 3, 1, hero).reaction).toBe('smother');
    expect(lit().paint('void', 0, 0, 3, 1, hero).reaction).toBe('erase');
    const cloud = lit();
    cloud.paint('tide', 0, 0, 3, 1, hero);
    expect(cloud.paintLine('gale', 0, 6, 0, -6, 1, 1, hero).reaction).toBe('disperse');
  });
});

describe('what flies through a cloud', () => {
  it('a blade parts it: both lips go outward and roll, and everything goes downwind', () => {
    const left = puff(-0.5, 1, -2);
    const right = puff(0.5, 1, -2);
    const far = puff(6, 1, -2);
    const ahead = puff(0, 1, -9);
    expect(gale(air(left, right, far, ahead), 1, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -4 }, 0.8, 'slit', torn)).toBe(2);
    expect(left.vx).toBeLessThan(-3);
    expect(right.vx).toBeGreaterThan(3);
    expect(left.roll * right.roll).toBeLessThan(0);
    expect(left.kz).toBeLessThan(0);
    expect(far.vx).toBe(0);
    expect(ahead.vz).toBe(0);
  });

  it('is moved once by one flight', () => {
    const p = puff(0.5, 1, -2);
    const v = air(p);
    const a = { x: 0, y: 1, z: 0 };
    const b = { x: 0, y: 1, z: -4 };
    gale(v, 7, a, b, 0.8, 'slit', torn);
    expect(gale(v, 7, a, b, 0.8, 'slit', torn)).toBe(0);
    expect(gale(v, 8, a, b, 0.8, 'slit', torn)).toBe(1);
  });

  it('an orb bores: what is over it goes up; what is out of its round stays', () => {
    const over = puff(0, 1.8, -2);
    const high = puff(0, 5, -2);
    gale(air(over, high), 1, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -4 }, 0.8, 'bore', torn);
    expect(over.vy).toBeGreaterThan(1);
    expect(high.vy).toBe(0);
  });

  it('keeps its size at the moment it is torn, and only fades from there', () => {
    const p = puff(2, 1, 0);
    galeBurst(air(p), 0, 1, 0, 5, 0, -1);
    const u = p.t / p.life;
    const now = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) ** 3);
    expect(now).toBeGreaterThan(0.8);
    expect(now).toBeLessThan(3.6);
    expect(p.life).toBeGreaterThan(p.t);
  });

  it('fire leans with the wind and stays where it burns; void draws both in', () => {
    const flame = puff(0.3, 0, -2, 2);
    gale(air(flame), 1, { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -4 }, 0.8, 'slit', torn);
    expect(flame.az).toBeLessThan(-0.5);
    expect(flame.vx).toBe(0);
    swallow(air(flame), 0, 1, 0, 6, 9);
    expect(flame.vz).toBeGreaterThan(0);
    expect(flame.s1).toBeLessThan(1);
  });
});
