import { describe, expect, it } from 'vitest';
import { SHELTER, seaHeight, seaOpen } from '../src/world/anime/swash';
import { boatAt, BOATS, type Afloat } from '../src/world/kingdom/boats';
import { HARBOUR, harbourDeck, LIGHT } from '../src/world/kingdom/harbour';
import { momentOf } from '../src/world/kingdom/people';
import { kingdomFloor, kingdomPlan } from '../src/world/kingdom/plan';
import { Terrain, VALLEY_LAYOUT } from '../src/world/Terrain';

const terrain = new Terrain(VALLEY_LAYOUT);
const ground = (x: number, z: number): number => terrain.baseHeightAt(x, z);
const plan = kingdomPlan(ground, 'built');
const boat = (i: number, hour: number): Afloat => boatAt(i, hour, { x: 0, z: 0, yaw: 0, speed: 0, berthed: true });
const { x: HX, z: HZ } = HARBOUR;

describe("Caldrath's harbour (#279)", () => {
  it('boats are home by night, out by day, and back when the market is fullest', () => {
    for (let i = 0; i < BOATS; i++) {
      for (const hour of [0, 3, 5.5, 20, 23.9]) expect(boat(i, hour).berthed).toBe(true);
      for (const hour of [10, 12, 15]) {
        expect(boat(i, hour).berthed).toBe(false);
        expect(boat(i, hour).z - HZ).toBeGreaterThan(300);
      }
    }
    expect(Array.from({ length: BOATS }, (_, i) => boat(i, 18)).some((b) => b.berthed)).toBe(true);
  });

  it('sail without a jump or a snap', () => {
    const step = 1 / 600; // a tenth of a second
    for (let i = 0; i < BOATS; i++) {
      let a = boat(i, 5);
      for (let h = 5; h < 21; h += step) {
        const b = boat(i, h);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.75);
        expect(Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)))).toBeLessThan(0.07);
        a = b;
      }
    }
  });

  it('never touch one another, the stone or the land', () => {
    const at = (h: number): Afloat[] => Array.from({ length: BOATS }, (_, i) => boat(i, h));
    for (let h = 5; h < 21; h += 1 / 60) {
      const all = at(h);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(7);
        for (const f of [-4.6, 0, 4.4]) for (const s of [-1, 1]) {
          const [x, z] = [a.x + Math.sin(a.yaw) * f + Math.cos(a.yaw) * s, a.z + Math.cos(a.yaw) * f - Math.sin(a.yaw) * s];
          expect(harbourDeck(x, z)).toBeNull();
          expect(ground(x, z)).toBeLessThan(-1);
        }
        expect(Math.hypot(a.x - HX - LIGHT[0], a.z - HZ - LIGHT[1])).toBeGreaterThan(17);
      }
    }
  });

  it('one walks from the square over quay, piers and causeway to the lighthouse without a step', () => {
    const { deck, line, causeway: c } = HARBOUR;
    const floor = (dx: number, dz: number): number => kingdomFloor(HX + dx, HZ + dz, ground(HX + dx, HZ + dz));
    for (const p of HARBOUR.piers) for (let dz = 102; dz < line + 47; dz++) expect(Math.abs(floor(p, dz) - deck)).toBeLessThan(0.35);
    for (let f = -8; f < c.pieces * 12; f++) expect(Math.abs(floor(c.x + Math.sin(c.yaw) * f, c.z + Math.cos(c.yaw) * f) - deck)).toBeLessThan(0.35);
  });

  it('its people stay on the stones', () => {
    const near = plan.people.filter((p) => Math.hypot(p.x - HX, p.z - HZ - 60) < 130);
    expect(near.length).toBeGreaterThan(50);
    const m = { x: 0, z: 0, yaw: 0, gone: 0, moving: false };
    for (const p of near) for (let t = 0; t < 400; t += 3) {
      momentOf(p, t, m);
      if (m.z - HZ > line0) expect(harbourDeck(m.x, m.z)).not.toBeNull();
    }
  });

  it('the sea is calm there and as it was elsewhere', () => {
    expect(seaOpen(HX)).toBeCloseTo(SHELTER.left);
    expect(seaOpen(-38)).toBe(1);
    let most = 0;
    for (let t = 0; t < 60; t += 0.5) for (let off = 0; off < 60; off += 3) most = Math.max(most, seaHeight(HX, off, t));
    expect(most).toBeLessThan(0.25);
  });
});

const line0 = HARBOUR.line + 0.5;
