import { describe, expect, it } from 'vitest';
import { AIM_SHAPES, PURPLE_RADIUS, clipAim, createAimResult, isAimSpell, resolveAim, type AimInput, type AimSpell } from '../src/game/aimShapes';
import { SPELLS } from '../src/game/content';
import type { SpellId } from '../src/game/types';

const base: AimInput = { heroX: 0, heroZ: 0, facing: 0, cursorX: 0, cursorZ: 10, ratio: 0, novaScale: 1 };

describe('skill-shot aim shapes (#31)', () => {
  it('covers every art except the basic attack, Cleave and Reed Storm (a held key)', () => {
    for (const id of Object.keys(SPELLS) as SpellId[]) {
      expect(isAimSpell(id)).toBe(id !== 'bolt' && id !== 'cleave' && id !== 'reed');
    }
  });

  it('Swallow Chain and Wake of Blades always go their full range, near cursor or far', () => {
    for (const [spell, length] of [['swallow', 8], ['wake', 15]] as const) {
      for (const cursorZ of [1, 9, 60]) expect(resolveAim(spell, { ...base, cursorX: 0, cursorZ }, createAimResult()).length).toBe(length);
    }
  });

  it('says how far each art reaches, for the ring round the hero', () => {
    const range = (spell: AimSpell): number => resolveAim(spell, { ...base, cursorX: 0, cursorZ: 90 }, createAimResult()).range;
    expect([range('zoltraak'), range('zoltrain'), range('swallow'), range('beam'), range('bastion')]).toEqual([28, 26, 8, 22, 18]);
  });

  it('clamps the Starfall circle to its range and keeps its radius', () => {
    const out = resolveAim('starfall', { ...base, cursorX: 30, cursorZ: 40 }, createAimResult());
    expect(Math.hypot(out.pointX, out.pointZ)).toBeCloseTo(22, 5);
    expect(out.clamped).toBe(true);
    expect(out.radius).toBe(4.1);
    expect(out.range).toBe(22);
    const near = resolveAim('starfall', { ...base, cursorX: 3, cursorZ: 4 }, createAimResult());
    expect(near.pointX).toBeCloseTo(3);
    expect(near.pointZ).toBeCloseTo(4);
    expect(near.clamped).toBe(false);
  });

  it('fixes Solar Lance and Hollow Purple lengths whatever the cursor distance', () => {
    expect(resolveAim('beam', { ...base, cursorZ: 3 }, createAimResult()).length).toBe(22);
    const purple = resolveAim('purple', { ...base, cursorX: -5, cursorZ: 0 }, createAimResult());
    expect(purple.length).toBe(60);
    expect(purple.dirX).toBeCloseTo(-1);
    expect(purple.halfWidth).toBe(PURPLE_RADIUS);
  });

  it('grows the Zoltraak reach monotonically with the charge and fires the full length once charged', () => {
    let last = -1;
    for (let i = 0; i <= 20; i++) {
      const out = resolveAim('zoltraak', { ...base, cursorZ: 12, ratio: i / 20 }, createAimResult());
      expect(out.reach).toBeGreaterThanOrEqual(last);
      expect(out.reach).toBeGreaterThanOrEqual(out.length);
      last = out.reach;
    }
    const tap = resolveAim('zoltraak', { ...base, cursorZ: 12, ratio: 0.2 }, createAimResult());
    expect(tap.length).toBeCloseTo(12);
    expect(tap.charged).toBe(false);
    const sniper = resolveAim('zoltraak', { ...base, cursorZ: 12, ratio: 0.55 }, createAimResult());
    expect(sniper.charged).toBe(true);
    expect(sniper.length).toBe(82);
    expect(sniper.reach).toBe(82);
    expect(sniper.halfWidth).toBe(1.15);
  });

  it('clamps the Aetherstep arrow to 2.8–6.6 m and clips it at walls', () => {
    expect(resolveAim('step', { ...base, cursorZ: 1 }, createAimResult()).length).toBe(2.8);
    const far = resolveAim('step', { ...base, cursorZ: 40 }, createAimResult());
    expect(far.length).toBe(6.6);
    clipAim(far, 0, 0, 0.5);
    expect(far.length).toBeCloseTo(3.3);
    expect(far.pointZ).toBeCloseTo(3.3);
  });

  it('grows the Rasengan blast with the charge and limits the throw to 17 m', () => {
    const tap = resolveAim('rasengan', { ...base, cursorZ: 30, ratio: 0 }, createAimResult());
    const full = resolveAim('rasengan', { ...base, cursorZ: 30, ratio: 1 }, createAimResult());
    expect(tap.length).toBe(17);
    expect(tap.radius).toBeCloseTo(3.1);
    expect(full.radius).toBeCloseTo(7.2);
  });

  it('scales the Frost Nova ring with novaScale and centres self rings on the hero', () => {
    const out = resolveAim('nova', { ...base, heroX: 4, heroZ: 2, novaScale: 1.5 }, createAimResult());
    expect(out.radius).toBeCloseTo(6.1 * 1.5);
    expect(out.pointX).toBe(4);
    expect(out.pointZ).toBe(2);
    expect(AIM_SHAPES.cloister.shape.kind).toBe('self');
  });

  it('aims ahead of the hero when the cursor is off the world', () => {
    const out = resolveAim('starfall', { ...base, facing: Math.PI / 2, cursorX: null, cursorZ: null }, createAimResult());
    expect(out.pointX).toBeCloseTo(7);
    expect(out.pointZ).toBeCloseTo(0);
  });
});
