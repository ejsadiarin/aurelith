import { weaponAllows } from '../src/game/builds';
import { describe, expect, it } from 'vitest';
import { CORONA, CoronaRhythm } from '../src/combat/BlackCorona';
import { CombatScheduler } from '../src/combat/CombatScheduler';
import { HUNDREDFOLD, pickHundredfoldTargets, scheduleHundredfold } from '../src/combat/hundredfold';
import { ACTIONS, DEFAULT_BINDINGS } from '../src/core/bindings';
import { AIM_SHAPES, CHARGE_MAX, CHARGE_SPELLS } from '../src/game/aimShapes';
import { SPELLS } from '../src/game/content';
import {
  ART_SLOT_ACTIONS,
  DEFAULT_LOADOUT,
  LOADOUT_ARTS,
  SLOT_CATEGORY,
  assignArt,
  sanitizeLoadout,
  slotActionFor,
  slotOfAction,
} from '../src/game/loadout';
import { Pilgrim, SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import { SKILL_NODES } from '../src/game/skills';
import type { SaveData, SpellId } from '../src/game/types';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { CUES } from '../src/audio/cues';

const NEW_ARTS: SpellId[] = ['moonfang', 'hundredfold', 'corona', 'cannon', 'dawnbringer'];

describe('loadout (#25, #57)', () => {
  it('5 skills on Q E R 1 2, X free, the guard on F and 3 buffs on 3 4 5 (#215, #228)', () => {
    expect([...DEFAULT_LOADOUT]).toEqual(['starfall', 'zoltraak', 'beam', 'rasengan', 'chains', null, null, 'mend', 'corona', 'breath']);
    const keys = ART_SLOT_ACTIONS.map((action) => DEFAULT_BINDINGS[action]);
    expect(keys).toEqual(['KeyQ', 'KeyE', 'KeyR', 'Digit1', 'Digit2', 'KeyX', 'KeyF', 'Digit3', 'Digit4', 'Digit5']);
    expect(Object.values(DEFAULT_BINDINGS)).not.toContain('Mouse2');
    expect(DEFAULT_BINDINGS.interact).toBe('KeyG');
    expect(DEFAULT_BINDINGS.ultimate).toBe('KeyT');
  });

  it('every ability has a slot category; skills and buffs are the pools', () => {
    for (const id of Object.keys(SPELLS) as SpellId[]) expect(SLOT_CATEGORY[id], id).toBeDefined();
    expect(LOADOUT_ARTS).toEqual(expect.arrayContaining([...DEFAULT_LOADOUT.filter((art) => art !== null), ...NEW_ARTS.filter((id) => id !== 'dawnbringer')]));
    expect(LOADOUT_ARTS).toHaveLength(100); // 92 skills (#221: the shield's two, Breakwater, Featherstep) + 8 buffs less one
    for (const id of ['cleave', 'purple', 'dawnbringer', 'risingsun'] as const) expect(SLOT_CATEGORY[id]).toBe('ultimate');
    expect(SLOT_CATEGORY.starfall).toBe('skill');
    expect(SLOT_CATEGORY.cloister).toBe('skill');
    expect(SLOT_CATEGORY.corona).toBe('buff');
  });

  it('sanitizes garbage, duplicates and wrong-kind entries into 5 + guard + 3 unique entries', () => {
    expect(sanitizeLoadout(undefined)).toEqual([...DEFAULT_LOADOUT]);
    const repaired = sanitizeLoadout(['moonfang', 'moonfang', 'cloister', 7, 'cannon', 'cleave', 'gravity', 'nova', 'starfall', 'corona', 'breath']);
    // #107: Cleave is an Ultimate now; its key waits for the weapon's own bar (`loadoutFor`).
    expect(repaired).toEqual(['moonfang', 'starfall', 'cloister', 'zoltraak', 'cannon', null, null, 'mend', 'breath', 'corona']);
    const held = repaired.filter((art) => art !== null);
    expect(new Set(held).size).toBe(held.length);
  });

  it('a #25 six-art loadout migrates onto the new slots', () => {
    expect(sanitizeLoadout(['zoltraak', 'purple', 'rasengan', 'breath', 'cleave', 'thunder'])).toEqual(['starfall', 'zoltraak', 'rasengan', 'thunder', 'nova', null, null, 'mend', 'breath', 'corona']);
    const custom = sanitizeLoadout(['moonfang', 'corona', 'cannon', 'breath', 'chains', 'gravity']);
    expect(custom.slice(0, 7)).toEqual(['starfall', 'moonfang', 'cannon', 'chains', 'gravity', null, null]);
    expect(custom.slice(7)).toEqual(['mend', 'breath', 'corona']);
  });

  it('assigning an entry already slotted swaps; a buff never lands in a skill slot', () => {
    const a = assignArt(DEFAULT_LOADOUT, 0, 'moonfang');
    expect(a[0]).toBe('moonfang');
    const b = assignArt(a, 4, 'moonfang');
    expect(b[4]).toBe('moonfang');
    expect(b[0]).toBe('chains');
    expect(slotActionFor(b, 'moonfang')).toBe('skill5');
    // #215: X waits for armour, C is the guard's alone.
    expect(assignArt(b, 5, 'nova')).toEqual(b);
    expect(assignArt(b, 6, 'nova')).toEqual(b);
    expect(assignArt(b, 0, 'mirror')).toEqual(b);
    expect(assignArt(b, 6, 'mirror')[6]).toBe('mirror');
    expect(slotActionFor(b, 'breath')).toBe('buff3');
    // #220: Cloister is a skill: never on 1 2 3 again, and a saved one leaves its key free.
    expect(assignArt(b, 7, 'cloister')).toEqual(b);
    expect(assignArt(b, 4, 'cloister')[4]).toBe('cloister');
    expect(sanitizeLoadout([...b.slice(0, 7), 'cloister', 'mend', null]).slice(7)).toEqual([null, 'mend', null]);
    expect(assignArt(b, 2, 'breath')).toEqual(b);
    expect(assignArt(b, 9, 'breath')[9]).toBe('breath');
    expect(slotOfAction('skill3')).toBe(2);
    expect(slotOfAction('buff1')).toBe(7);
    expect(slotOfAction('jump')).toBe(-1);
  });

  it('old saves migrate to the default loadout; the loadout round-trips', () => {
    const v5 = { ...Pilgrim.makeStarterSave(), version: 5 } as SaveData;
    delete v5.loadout;
    const migrated = migrateSave(v5)!;
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.loadout).toEqual([...DEFAULT_LOADOUT]);
    const v1 = { ...Pilgrim.makeStarterSave(), version: 1 } as SaveData;
    delete v1.world;
    delete v1.loadout;
    expect(migrateSave(v1)!.loadout).toEqual([...DEFAULT_LOADOUT]);
    const v7 = { ...Pilgrim.makeStarterSave(), version: 7, loadout: ['dawnbringer', 'purple', 'rasengan', 'breath', 'cleave', 'thunder'] } as SaveData;
    const fromV7 = migrateSave(v7)!.loadout!;
    expect(fromV7).toHaveLength(10);
    expect(fromV7).toEqual(expect.arrayContaining(['rasengan', 'breath', 'thunder']));

    const pilgrim = new Pilgrim(null, 'mage', 'seraphine', true);
    pilgrim.setLoadoutSlot(1, 'gravity');
    const again = new Pilgrim(migrateSave(pilgrim.toSave()), 'mage');
    expect(again.loadout[1]).toBe('gravity');
    expect(again.loadout[0]).toBe('starfall');
  });

  it('each new art is complete: spell, star, aim shape, anim, cue, charge time', () => {
    for (const id of NEW_ARTS) {
      expect(SPELLS[id].requiresSkill, id).toBe(id);
      expect(SKILL_NODES.find((n) => n.id === id), id).toBeDefined();
      expect(AIM_SHAPES[id as keyof typeof AIM_SHAPES], id).toBeDefined();
      expect(ACTION_ANIMS[id as keyof typeof ACTION_ANIMS], id).toBeDefined();
      expect(CUES[id], id).toBeDefined();
    }
    expect(CHARGE_SPELLS).toEqual(expect.arrayContaining(['moonfang', 'cannon', 'dawnbringer']));
    expect(CHARGE_MAX.moonfang).toBe(1.2);
    expect(CHARGE_MAX.cannon).toBe(2.5);
    expect(CHARGE_MAX.dawnbringer).toBe(1.5); // #107: it gathers by itself
    // A sandbox pilgrim has every new art kindled.
    const sandbox = new Pilgrim(null, 'mage', 'seraphine', true);
    // #85: every star is lit, and the held weapon still decides.
    for (const id of NEW_ARTS) {
      expect(sandbox.wield(weaponAllows(id, 'staff') ? 'staff' : 'katana')).toBe(true);
      expect(sandbox.abilityUnlocked(id), id).toBe(true);
    }
    const fresh = new Pilgrim(null, 'mage');
    for (const id of NEW_ARTS) expect(fresh.abilityUnlocked(id), id).toBe(false);
  });

  it('slot actions are labelled as slots in the controls sheet', () => {
    const label = (action: string): string | undefined => ACTIONS.find((a) => a.id === action)?.label;
    for (const action of ART_SLOT_ACTIONS) if (action !== 'skill6' && action !== 'skill7') expect(label(action)).toMatch(/^(Skill|Buff) slot \d/);
    expect([label('skill6'), label('skill7')]).toEqual(['Armour skill (later)', 'Guard']);
  });
});

describe('Black Corona timing (#25)', () => {
  const stance = (): CoronaRhythm => {
    const r = new CoronaRhythm();
    r.activate();
    return r;
  };

  it('outside the stance timing earns nothing', () => {
    const r = new CoronaRhythm();
    r.contact(10);
    expect(r.press(10.02)).toBe(false);
    r.press(11);
    expect(r.contact(11.02)).toBe(false);
    expect(r.pending).toBe(0);
  });

  it('in the stance a press within 120 ms after contact earns a Corona; 121 ms does not', () => {
    const r = stance();
    r.contact(10);
    expect(r.press(10.119)).toBe(true);
    expect(r.pending).toBeGreaterThan(0);
    const late = stance();
    late.contact(10);
    expect(late.press(10.121)).toBe(false);
    expect(late.pending).toBe(0);
  });

  it('a press up to 120 ms before the contact counts when the blow lands', () => {
    const r = stance();
    expect(r.press(5)).toBe(false);
    expect(r.contact(5.1)).toBe(true);
    const early = stance();
    early.press(5);
    expect(early.contact(5.13)).toBe(false);
  });

  it('hammering the key is not a Corona every blow: at most five in one stance', () => {
    const r = stance();
    let landed = 0;
    for (let t = 0; t < CORONA.activeDuration; t += 0.05) {
      r.press(t);
      // Twin blades: a contact every 0.3 s.
      if (Math.round(t / 0.05) % 6 === 0) {
        if (r.consume()) landed++;
        r.contact(t);
      }
      r.update(0.05);
    }
    expect(landed).toBeGreaterThan(2);
    expect(landed).toBeLessThanOrEqual(5);
  });

  it('each Corona stacks "in the zone" (+10 % window, max 3) for 8 s', () => {
    const r = stance();
    for (let i = 0; i < 5; i++) {
      r.contact(i * 2);
      r.press(i * 2 + 0.01);
      expect(r.consume()).toBe(true);
    }
    expect(r.stacks).toBe(CORONA.maxStacks);
    expect(r.window).toBeCloseTo(CORONA.window * 1.3, 6);
    r.contact(20);
    expect(r.press(20.14)).toBe(true);
    r.update(CORONA.buffDuration + 0.1);
    expect(r.stacks).toBe(0);
    expect(r.window).toBeCloseTo(CORONA.window, 6);
  });

  it('the stance ends after 6 s; an earned Corona expires', () => {
    const r = stance();
    r.contact(1);
    expect(r.press(1.11)).toBe(true);
    r.update(CORONA.pendingLife + 0.01);
    expect(r.consume()).toBe(false);
    expect(r.active).toBe(true);
    r.update(CORONA.activeDuration);
    expect(r.active).toBe(false);
  });
});

describe('Hundredfold Step (#25)', () => {
  it('all damage lands in one scheduler tick, after the sheathe', () => {
    const scheduler = new CombatScheduler();
    const log: Array<{ beat: string; t: number; i?: number }> = [];
    scheduleHundredfold(scheduler, 6, {
      blink: (i) => log.push({ beat: 'blink', t: scheduler.time, i }),
      reappear: () => log.push({ beat: 'reappear', t: scheduler.time }),
      sheathe: () => log.push({ beat: 'sheathe', t: scheduler.time }),
      cut: (i) => log.push({ beat: 'cut', t: scheduler.time, i }),
      afterCut: () => log.push({ beat: 'after', t: scheduler.time }),
    });
    for (let f = 0; f < 120; f++) scheduler.update(1 / 60);
    const blinks = log.filter((e) => e.beat === 'blink');
    const cuts = log.filter((e) => e.beat === 'cut');
    const sheathe = log.find((e) => e.beat === 'sheathe')!;
    const reappear = log.find((e) => e.beat === 'reappear')!;
    expect(blinks).toHaveLength(6);
    expect(blinks.at(-1)!.t).toBeLessThanOrEqual(HUNDREDFOLD.blinkWindow);
    expect(cuts).toHaveLength(6);
    expect(new Set(cuts.map((c) => c.t)).size).toBe(1);
    expect(cuts[0].t).toBeGreaterThan(sheathe.t);
    expect(sheathe.t).toBeGreaterThan(reappear.t);
    // No cut before the hero is back and the blade sheathed.
    const firstCut = log.findIndex((e) => e.beat === 'cut');
    expect(log.slice(0, firstCut).map((e) => e.beat)).toEqual([...Array(6).fill('blink'), 'reappear', 'sheathe']);
  });

  it('picks up to six living targets within 25 m, nearest-neighbour', () => {
    const e = (x: number, z: number, alive = true) => ({ pos: { x, z }, alive });
    const pool = [e(3, 0), e(30, 0), e(6, 0), e(1, 0, false), e(9, 0), e(12, 0), e(15, 0), e(18, 0), e(21, 0)];
    const picked = pickHundredfoldTargets({ x: 0, z: 0 }, pool);
    expect(picked).toHaveLength(6);
    expect(picked.map((p) => p.pos.x)).toEqual([3, 6, 9, 12, 15, 18]);
    // The marked one first, then the nearest from there; one out of reach changes nothing.
    expect(pickHundredfoldTargets({ x: 0, z: 0 }, pool, pool[5]).map((p) => p.pos.x)).toEqual([12, 9, 6, 3, 15, 18]);
    expect(pickHundredfoldTargets({ x: 0, z: 0 }, pool, pool[1])[0].pos.x).toBe(3);
  });
});
