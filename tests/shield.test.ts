/** #221: the shield as a second weapon. */
import { describe, expect, it } from 'vitest';
import { SHIELD, needsShield } from '../src/combat/shield';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { BOW } from '../src/combat/bow';
import { Pilgrim } from '../src/game/Pilgrim';
import { GUARD_SLOT, OPEN_SKILLS, defaultLoadout, isLent, loadoutFor, type LoadoutSlot } from '../src/game/loadout';
import { PLAYSTYLES, barOf, pairStyle } from '../src/training/presets';

const lentOf = (p: Pilgrim): LoadoutSlot[] => p.loadout.slice(0, OPEN_SKILLS).filter((art) => isLent(art, p.family));

describe('the shield as a second weapon (#221)', () => {
  it('stands beside a one-handed weapon, takes the second one’s place, and gives it back', () => {
    const p = new Pilgrim(null, 'longsword', 'seraphine', true);
    expect([p.beside, p.second, p.loadout]).toEqual(['shield', null, defaultLoadout('longsword', 'shield')]);
    expect(p.setSecond('runehands')).toBe(true);
    expect([p.beside, p.shieldWorn, p.loadout[GUARD_SLOT]]).toEqual(['runehands', false, 'oath']);
    expect(lentOf(p)).toEqual([]);
    expect(p.setSecond('shield')).toBe(true);
    expect([p.beside, p.second, p.loadout[GUARD_SLOT]]).toEqual(['shield', null, 'parry']);
    expect(p.setSecond(null)).toBe(true);
    expect([p.beside, p.loadout[GUARD_SLOT]]).toEqual([null, 'oath']);
    p.wield('katana');
    expect([p.canTakeShield, p.setSecond('shield')]).toEqual([false, false]);
  });

  it('lends two of the five keys, never three; a second weapon still lends one', () => {
    const p = new Pilgrim(null, 'longsword', 'seraphine', true);
    expect(lentOf(p)).toEqual(['shieldrush', 'toll']);
    expect(p.setLoadoutSlot(4, 'sunwheel')).toBe(true);
    expect(lentOf(p)).toEqual(['toll', 'sunwheel']);
    // Changing places on the bar costs nothing.
    p.setLoadoutSlot(1, 'sunwheel');
    expect(lentOf(p).sort()).toEqual(['sunwheel', 'toll']);
    const q = new Pilgrim(null, 'longsword', 'seraphine', true);
    q.setSecond('runehands');
    q.setLoadoutSlot(0, 'lodestone');
    q.setLoadoutSlot(1, 'recoil');
    expect(lentOf(q)).toEqual(['recoil']);
  });

  it('goes with a wand, too', () => {
    const p = new Pilgrim(null, 'wand', 'seraphine', true);
    expect(p.setSecond('shield')).toBe(true);
    expect([p.loadout[GUARD_SLOT], p.wielder('parry'), p.abilityUnlocked('toll')]).toEqual(['parry', 'wand', true]);
    expect(p.setLoadoutSlot(GUARD_SLOT, 'mirror')).toBe(true);
  });

  it('its bar survives another weapon, a save and the version before', () => {
    const p = new Pilgrim(null, 'longsword', 'seraphine', true);
    p.setLoadoutSlot(0, 'sunwheel');
    const mine = [...p.loadout];
    p.wield('spear');
    expect(p.loadout[GUARD_SLOT]).toBe('breakwater');
    p.wield('longsword');
    expect(p.loadout).toEqual(mine);
    expect(new Pilgrim(p.toSave()).loadout).toEqual(mine);
    expect(p.leftOut.arts).toEqual([]);
    const before: LoadoutSlot[] = ['shieldrush', 'oath', 'sunder', 'hallow', 'verdict', null, 'parry', 'rally', 'emberbrand', 'corona'];
    expect(loadoutFor('longsword', before, 'shield')).toEqual(defaultLoadout('longsword', 'shield'));
    // Changed by hand: the key of what became a guard takes one of the sword's own.
    const changed: LoadoutSlot[] = ['verdict', 'oath', 'shieldrush', null, 'sunder', null, 'parry', 'corona', null, null];
    expect(loadoutFor('longsword', changed, 'shield')).toEqual(['verdict', 'toll', 'shieldrush', null, 'sunder', null, 'parry', 'corona', null, null]);
  });

  it('every style with it fills its keys as given', () => {
    for (const style of [...PLAYSTYLES.filter((s) => s.second === 'shield'), { ...pairStyle('wand', 'shield'), family: 'wand' as const, id: 'wand' }]) {
      const p = new Pilgrim(null, style.family, 'seraphine', true);
      p.setSecond('shield');
      p.setBar(barOf(style));
      expect(p.loadout, style.id).toEqual(barOf(style));
      expect(p.loadout.slice(0, OPEN_SKILLS).every(Boolean), style.id).toBe(true);
      expect(lentOf(p), style.id).toHaveLength(2);
    }
    expect(pairStyle('longsword', null).skills.some((art) => isLent(art, 'longsword'))).toBe(false);
  });

  it('lets go when the pose does; the bare arm can do none of it', () => {
    expect(ACTION_ANIMS.sunwheel.windup).toBeCloseTo(SHIELD.sunwheel.tell, 5);
    expect(ACTION_ANIMS.toll.windup).toBeCloseTo(SHIELD.toll.tell, 5);
    expect(ACTION_ANIMS.featherstep.windup).toBeCloseTo(BOW.featherstep.looses, 5);
    expect(['parry', 'tower', 'shieldrush', 'sunwheel', 'toll'].every(needsShield)).toBe(true);
    expect([needsShield('oath'), needsShield('sunder')]).toEqual([false, false]);
  });
});
