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
  it('7 skills on Q E R F Z X C and 3 buffs on 1 2 3 by default', () => {
    expect([...DEFAULT_LOADOUT]).toEqual(['starfall', 'zoltraak', 'beam', 'rasengan', 'chains', 'thunder', 'nova', 'ward', 'mend', 'corona']);
    const keys = ART_SLOT_ACTIONS.map((action) => DEFAULT_BINDINGS[action]);
    expect(keys).toEqual(['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'Digit1', 'Digit2', 'Digit3']);
    expect(Object.values(DEFAULT_BINDINGS)).not.toContain('Mouse2');
    expect(DEFAULT_BINDINGS.interact).toBe('KeyG');
    expect(DEFAULT_BINDINGS.ultimate).toBe('KeyT');
  });

  it('every ability has a slot category; skills and buffs are the pools', () => {
    for (const id of Object.keys(SPELLS) as SpellId[]) expect(SLOT_CATEGORY[id], id).toBeDefined();
    expect(LOADOUT_ARTS).toEqual(expect.arrayContaining([...DEFAULT_LOADOUT, ...NEW_ARTS.filter((id) => id !== 'dawnbringer')]));
    expect(LOADOUT_ARTS).toHaveLength(88); // 81 skills (#107: eleven water forms, three arts fewer; #110–#112: nine; #113: nine) + 7 buffs
    for (const id of ['cleave', 'purple', 'dawnbringer', 'risingsun'] as const) expect(SLOT_CATEGORY[id]).toBe('ultimate');
    expect(SLOT_CATEGORY.starfall).toBe('skill');
    expect(SLOT_CATEGORY.ward).toBe('buff');
    expect(SLOT_CATEGORY.corona).toBe('buff');
  });

  it('sanitizes garbage, duplicates and wrong-kind entries into 7 + 3 unique entries', () => {
    expect(sanitizeLoadout(undefined)).toEqual([...DEFAULT_LOADOUT]);
    const repaired = sanitizeLoadout(['moonfang', 'moonfang', 'ward', 7, 'cannon', 'cleave', 'gravity', 'nova', 'starfall', 'corona', 'breath']);
    // #107: Cleave is an Ultimate now; its key waits for the weapon's own bar (`loadoutFor`).
    expect(repaired).toEqual(['moonfang', 'starfall', 'zoltraak', 'beam', 'cannon', null, 'gravity', 'ward', 'mend', 'corona']);
    expect(new Set(repaired).size).toBe(10);
  });

  it('a #25 six-art loadout migrates onto the new slots', () => {
    expect(sanitizeLoadout(['zoltraak', 'purple', 'rasengan', 'breath', 'cleave', 'thunder'])).toEqual(['starfall', 'zoltraak', 'rasengan', 'thunder', 'nova', 'beam', 'chains', 'ward', 'mend', 'breath']);
    const custom = sanitizeLoadout(['moonfang', 'corona', 'cannon', 'breath', 'chains', 'gravity']);
    expect(custom.slice(0, 7)).toEqual(['starfall', 'moonfang', 'cannon', 'chains', 'gravity', 'nova', 'beam']);
    expect(custom.slice(7)).toEqual(['ward', 'breath', 'corona']);
  });

  it('assigning an entry already slotted swaps; a buff never lands in a skill slot', () => {
    const a = assignArt(DEFAULT_LOADOUT, 0, 'moonfang');
    expect(a[0]).toBe('moonfang');
    const b = assignArt(a, 5, 'moonfang');
    expect(b[5]).toBe('moonfang');
    expect(b[0]).toBe('thunder');
    expect(slotActionFor(b, 'moonfang')).toBe('skill6');
    expect(slotActionFor(b, 'breath')).toBeNull();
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
    for (const action of ART_SLOT_ACTIONS) expect(ACTIONS.find((a) => a.id === action)?.label).toMatch(/^(Skill|Buff) slot \d/);
  });
});

describe('Black Corona timing (#25)', () => {
  it('a press within 60 ms after contact earns a Corona; 61 ms does not', () => {
    const r = new CoronaRhythm();
    r.contact(10);
    expect(r.press(10.059)).toBe(true);
    expect(r.pending).toBeGreaterThan(0);
    const late = new CoronaRhythm();
    late.contact(10);
    expect(late.press(10.061)).toBe(false);
    expect(late.pending).toBe(0);
  });

  it('a press up to 60 ms before the contact counts when the blow lands', () => {
    const r = new CoronaRhythm();
    expect(r.press(5)).toBe(false);
    expect(r.contact(5.05)).toBe(true);
    const early = new CoronaRhythm();
    early.press(5);
    expect(early.contact(5.07)).toBe(false);
  });

  it('each Corona stacks "in the zone" (+10 % window, max 3) for 8 s', () => {
    const r = new CoronaRhythm();
    for (let i = 0; i < 5; i++) {
      r.contact(i);
      r.press(i + 0.01);
      expect(r.consume()).toBe(true);
    }
    expect(r.stacks).toBe(CORONA.maxStacks);
    expect(r.window).toBeCloseTo(0.06 * 1.3, 6);
    // With stacks, 70 ms is now inside the window.
    r.contact(20);
    expect(r.press(20.07)).toBe(true);
    r.update(CORONA.buffDuration + 0.1);
    expect(r.stacks).toBe(0);
    expect(r.window).toBeCloseTo(0.06, 6);
  });

  it('the active art widens the window to 120 ms for 6 s; an earned Corona expires', () => {
    const r = new CoronaRhythm();
    r.activate();
    expect(r.window).toBeCloseTo(0.12, 6);
    r.contact(1);
    expect(r.press(1.11)).toBe(true);
    r.update(CORONA.pendingLife + 0.01);
    expect(r.consume()).toBe(false);
    r.update(6);
    expect(r.window).toBeCloseTo(0.06, 6);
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
