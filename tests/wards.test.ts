import { describe, expect, it } from 'vitest';
import { CUES } from '../src/audio/cues';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { ART_ELEMENTS } from '../src/combat/elements/table';
import { hexPane, hexSphere, hexWall } from '../src/combat/hexCells';
import { crossDome, crossWall, HexBarrier, rimeAnswer, turnedAway, veilMeets, wallFace, WARD_SKILLS, WARDS } from '../src/combat/wards';
import { FAMILY, requirementLabel, weaponAllows, WEAPON_FAMILIES } from '../src/game/builds';
import { SPELLS } from '../src/game/content';
import { BUFF_SLOTS, defaultLoadout, isLoadoutArt, SKILL_ROLE, SKILL_SLOTS } from '../src/game/loadout';

const L = WARDS.lattice;
const wall = hexWall(L.width, L.height, L.spacing, L.bend);
const { radius: R, lift: LIFT } = WARDS.cloister;
const dome = hexSphere(R, LIFT);
const at = { t: 0, x: 0, y: 0, z: 0 };

describe('hexagon cells (#104)', () => {
  it('a pane of two rings has nineteen cells, six round the middle', () => {
    const pane = hexPane(2, 0.4, 1, 1.2);
    expect(pane).toHaveLength(19);
    const middle = pane.findIndex((c) => Math.abs(c.x) < 1e-6 && Math.abs(c.y - 1.2) < 1e-6);
    expect(pane[middle].near).toHaveLength(6);
  });

  it('wall and dome fit the pool, touch each other and face outward', () => {
    for (const cells of [wall, dome]) {
      expect(cells.length).toBeGreaterThan(25);
      expect(cells.length).toBeLessThanOrEqual(162);
      for (const c of cells) {
        expect(c.near.length).toBeGreaterThan(1);
        expect(Math.hypot(c.nx, c.ny, c.nz)).toBeCloseTo(1, 5);
        expect(c.nx * c.tx + c.ny * c.ty + c.nz * c.tz).toBeCloseTo(0, 5);
      }
    }
    for (const c of dome) expect(Math.hypot(c.x, c.y - LIFT, c.z)).toBeCloseTo(R, 5);
    for (const c of wall) expect(c.z).toBeCloseTo(wallFace(c.x, L.bend), 5);
  });

  it('leaves no gap a shot at chest height could use', () => {
    const b = new HexBarrier(wall, L.cell);
    for (let x = -2.6; x <= 2.6; x += 0.1) for (let y = 0.3; y < 2; y += 0.1) expect(b.at(x, y, wallFace(x, L.bend)), `${x} ${y}`).toBeGreaterThanOrEqual(0);
    const d = new HexBarrier(dome, 1);
    for (let a = 0; a < 6.28; a += 0.1) for (let e = -1.5; e < 1.5; e += 0.1) expect(d.at(Math.sin(a) * Math.cos(e) * R, LIFT + Math.sin(e) * R, Math.cos(a) * Math.cos(e) * R)).toBeGreaterThanOrEqual(0);
  });
});

describe('what crosses a barrier', () => {
  it('a wall: through its face, not past its ends or over it', () => {
    expect(crossWall(0, 1.2, 5, 0, 1.2, -3, 6.4, 2.9, 9, at)?.t).toBeCloseTo(5 / 8);
    expect(crossWall(4, 1.2, 5, 4, 1.2, -3, 6.4, 2.9, 9, at)).toBeNull();
    expect(crossWall(0, 4, 5, 0, 4, -3, 6.4, 2.9, 9, at)).toBeNull();
    expect(crossWall(0, 1, 5, 0, 1, 1, 6.4, 2.9, 9, at)).toBeNull();
  });

  it('a dome: from outside in; what began inside is not stopped', () => {
    expect(crossDome(0, 1, 6, 0, 1, 0, 2, at)?.z).toBeCloseTo(Math.sqrt(3));
    expect(crossDome(0, 1, 1, 0, 1, 0, 2, at)).toBeNull();
    expect(crossDome(0, 1, 6, 0, 1, 3, 2, at)).toBeNull();
  });
});

describe('barrier strength', () => {
  it('a cell holds light blows, then goes; the hole lets the next one in', () => {
    const b = new HexBarrier(wall, L.cell);
    const cell = b.at(0, 1.2, 0);
    let blows = 0;
    while (b.hp[cell] > 0) {
      expect(b.hit(cell, 1, 'aether')).toBe(0);
      blows++;
    }
    expect(blows).toBe(4);
    const c = b.seats[cell];
    expect(b.at(c.x, c.y, c.z)).toBe(-1);
    expect(b.spent).toBe(false);
  });

  it('a heavy stone blow shatters the cell and all its neighbours', () => {
    const b = new HexBarrier(wall, L.cell);
    const cell = b.seats.findIndex((c) => c.near.length === 6);
    b.hit(cell, 4, 'stone');
    expect(b.broken).toHaveLength(7);
    const other = new HexBarrier(wall, L.cell);
    other.hit(cell, 4, 'aether');
    expect(other.broken).toEqual([cell]);
  });

  it('a cataclysm goes on through, weakened', () => {
    const b = new HexBarrier(dome, WARDS.cloister.cell);
    const left = b.hit(10, 14, 'aether');
    expect(left).toBeGreaterThan(0.7);
    expect(left).toBeLessThan(1);
  });

  it('with too few cells left it is spent', () => {
    const b = new HexBarrier(dome, 1);
    for (let i = 0; i < dome.length * 0.72; i++) b.hit(i, 1, 'aether');
    expect(b.spent).toBe(true);
    // The sphere's cells under the ground are never struck: it goes out once most of the others have.
    const s = new HexBarrier(dome, 1, WARDS.cloister.least);
    const above = dome.flatMap((c, i) => (c.y > 0 ? [i] : []));
    for (const i of above) s.hit(i, 1, 'aether');
    expect(s.spent).toBe(true);
    const half = new HexBarrier(dome, 1, WARDS.cloister.least);
    for (const i of above.slice(0, above.length / 3)) half.hit(i, 0.99, 'aether');
    expect(half.spent).toBe(false);
  });
});

describe('veil, rime and wheel', () => {
  it('fire, frost and storm each make something of the veil', () => {
    expect(['solar', 'frost', 'storm', 'gale'].map((e) => veilMeets(e as 'solar'))).toEqual(['steam', 'freeze', 'conduct', null]);
  });

  it('rime: freezes who meets it as it goes up, chills after, does nothing to shots, melts in fire', () => {
    expect(rimeAnswer(0.1, true, 'aether')).toEqual({ kind: 'freeze', leak: 0 });
    expect(rimeAnswer(0.8, true, 'stone')).toEqual({ kind: 'chill', leak: WARDS.rime.leak });
    expect(rimeAnswer(0.1, false, 'aether')).toEqual({ kind: 'through' });
    expect(rimeAnswer(0.1, true, 'solar')).toEqual({ kind: 'melt' });
  });

  it('a turned shot always leaves the middle', () => {
    for (let a = 0; a < 6.28; a += 0.2) {
      const ox = Math.sin(a) * 2;
      const oz = Math.cos(a) * 2;
      const d = turnedAway(ox, oz, -Math.sin(a + 0.1), -Math.cos(a + 0.1));
      expect(Math.hypot(d.x, d.z)).toBeCloseTo(1);
      expect(d.x * ox + d.z * oz).toBeGreaterThan(0.5);
    }
  });
});

describe('registered like any other skill', () => {
  it('has a slot, a role, a cue, a clip and an element', () => {
    for (const id of WARD_SKILLS) {
      expect(isLoadoutArt(id), id).toBe(true);
      expect(SKILL_ROLE[id]).toBe('defence');
      expect(CUES[id], id).toBeTruthy();
      expect(ACTION_ANIMS[id], id).toBeTruthy();
      expect(ART_ELEMENTS[id], id).toBeTruthy();
      expect(SPELLS[id].cost).toBe(WARDS[id].cost);
      expect(SPELLS[id].cooldown).toBe(WARDS[id].cooldown);
    }
  });

  it('magic, blades, or both; on no default bar but the Cloister, which every caster starts with', () => {
    expect(requirementLabel('rime')).toBe('Blade');
    for (const family of WEAPON_FAMILIES) {
      const { blade } = FAMILY[family];
      expect(weaponAllows('rime', family)).toBe(blade);
      expect(weaponAllows('galewheel', family), family).toBe(family !== 'bow');
      const bar = defaultLoadout(family);
      expect(bar).toHaveLength(SKILL_SLOTS + BUFF_SLOTS);
      for (const id of WARD_SKILLS) expect(bar.includes(id), `${family} ${id}`).toBe(['staff', 'wand', 'runehands'].includes(family) && id === 'cloister');
    }
  });
});

describe('a blade dashes into Cloister (#214)', () => {
  const C = WARDS.cloister;
  const front = { x: 0, y: 1.1, z: R };
  it('tears a hole where it struck, and the other side stands', () => {
    const d = new HexBarrier(dome, C.cell, C.least);
    d.tear(front.x, front.y, front.z, C.tears.thunderstep);
    expect(d.at(front.x, front.y, front.z)).toBe(-1);
    expect(d.at(0, 1.1, -R)).toBeGreaterThanOrEqual(0);
    expect(d.spent).toBe(false);
  });
  it('three from different sides break it, with or without its star', () => {
    for (const cell of [C.cell, C.cell * C.kindled]) {
      const d = new HexBarrier(dome, cell, C.least);
      const spent = [0, 2.1, 4.2].map((a) => (d.tear(Math.sin(a) * R, 1.1, Math.cos(a) * R, C.tears.flashcut), d.spent));
      expect(spent).toEqual([false, false, true]);
    }
  });
});
