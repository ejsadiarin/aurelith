import { describe, expect, it } from 'vitest';
import { ATTACK_BUFFER, AttackBuffer } from '../src/combat/attackBuffer';
import { attackName, BASIC_ANIMS } from '../src/combat/abilityAnims';
import { rollDamage } from '../src/combat/damage';
import { cycleLockTarget, pickLockTarget } from '../src/combat/Targeting';
import { basicBlow, FAMILY, WEAPON_FAMILIES, type WeaponFamily } from '../src/game/builds';

describe('the basic attack buffer (#86)', () => {
  it('a press while recovering waits 0.25 s and fires once ready', () => {
    const buffer = new AttackBuffer();
    buffer.press();
    buffer.update(0.15);
    expect(buffer.wantsFire(false)).toBe(false);
    expect(buffer.wantsFire(true)).toBe(true);
    buffer.clear();
    expect(buffer.wantsFire(true)).toBe(false);
  });

  it('a press made too early lapses', () => {
    const buffer = new AttackBuffer();
    buffer.press();
    buffer.update(ATTACK_BUFFER + 0.01);
    expect(buffer.wantsFire(true)).toBe(false);
  });
});

describe('basic attacks by weapon (#86)', () => {
  const blow = (family: WeaponFamily): number => FAMILY[family].basicDamage * FAMILY[family].attackMul;
  const rate = (family: WeaponFamily): number => 1 / FAMILY[family].basicCooldown;

  it('a blow stays in two digits, a little over for the greataxe, and well under a skill (2.5 × power)', () => {
    // 18: a new journey. 220: level 15 in the best gear.
    for (const power of [18, 60, 120, 220]) {
      for (const family of WEAPON_FAMILIES) {
        const hit = basicBlow(family, power);
        expect(hit, `${family} at ${power}`).toBeLessThan(family === 'greataxe' ? 125 : 75);
        expect(hit).toBeGreaterThan(10);
      }
      expect(basicBlow('greataxe', power)).toBeGreaterThan(basicBlow('longsword', power) * 1.5);
    }
    expect(basicBlow('katana', 200)).toBeLessThan((200 * 2.5) / 6);
  });

  it('every weapon meets the world with the same force; the greataxe with more', () => {
    for (const family of WEAPON_FAMILIES) {
      if (family !== 'greataxe') expect(blow(family), family).toBeCloseTo(blow('longsword'), 10);
    }
    expect(blow('greataxe')).toBeGreaterThan(blow('longsword') * 2);
    expect(blow('greataxe') * rate('greataxe')).toBeCloseTo(blow('longsword') * rate('longsword'), 10);
  });

  it('twin blades and katana > longsword > spear > staff; bow between spear and staff; wand quicker than staff', () => {
    for (const fast of ['twinblades', 'katana'] as const) expect(rate(fast)).toBeGreaterThan(rate('longsword'));
    expect(rate('longsword')).toBeGreaterThan(rate('spear'));
    expect(rate('spear')).toBeGreaterThan(rate('bow'));
    expect(rate('bow')).toBeGreaterThan(rate('staff'));
    expect(rate('wand')).toBeGreaterThan(rate('staff'));
    // Blades swing faster than anything ranged.
    for (const blade of ['twinblades', 'katana', 'longsword', 'spear'] as const) {
      for (const ranged of ['staff', 'wand', 'runehands', 'bow'] as const) expect(rate(blade)).toBeGreaterThan(rate(ranged));
    }
  });

  it('a basic roll has no spread: the same damage every swing, crits apart', () => {
    for (const r of [0.2, 0.55, 0.999]) expect(rollDamage(50, 0.1, 2, () => r, 0).damage).toBe(50);
    expect(rollDamage(50, 0.1, 2, () => 0.999).damage).toBeGreaterThan(54);
  });

  it('each weapon rotates its own swings, whose release fits inside its cooldown', () => {
    const count: Record<WeaponFamily, [number, number]> = {
      katana: [3, 4], longsword: [3, 4], twinblades: [3, 4], greataxe: [3, 4], spear: [3, 4],
      staff: [3, 3], wand: [2, 3], runehands: [3, 3], bow: [1, 1],
    };
    for (const family of WEAPON_FAMILIES) {
      const set = BASIC_ANIMS[family];
      expect(set.length, family).toBeGreaterThanOrEqual(count[family][0]);
      expect(set.length, family).toBeLessThanOrEqual(count[family][1]);
      expect(new Set(set.map(attackName)).size, family).toBe(set.length);
      for (const anim of set) expect(anim.windup, family).toBeLessThan(FAMILY[family].basicCooldown * 0.6);
    }
  });
});

describe('lock-on targeting (#15)', () => {
  const hero = { x: 0, z: 0 };
  const view = { x: 0, z: 1 };
  it('prefers what the camera looks at over the nearest behind', () => {
    const id = pickLockTarget(
      [
        { id: 1, x: 0, z: -4 }, // behind, nearest
        { id: 2, x: 1, z: 12 }, // ahead
        { id: 3, x: 9, z: 9 }, // ahead-right, off-axis
      ],
      hero,
      view,
    );
    expect(id).toBe(2);
  });
  it('falls back to the nearest when nothing is in view; ignores out of range', () => {
    expect(pickLockTarget([{ id: 1, x: 0, z: -4 }, { id: 2, x: 0, z: -40 }], hero, view)).toBe(1);
    expect(pickLockTarget([{ id: 2, x: 0, z: 40 }], hero, view)).toBeNull();
  });
  it('cycles by bearing and wraps', () => {
    const cands = [
      { id: 1, x: -5, z: 10 },
      { id: 2, x: 0, z: 10 },
      { id: 3, x: 5, z: 10 },
    ];
    const seen = [2];
    let current: number | null = 2;
    for (let i = 0; i < 3; i++) {
      current = cycleLockTarget(cands, hero, view, current, 1);
      seen.push(current!);
    }
    expect(new Set(seen.slice(0, 3)).size).toBe(3);
    expect(seen[3]).toBe(2);
    expect(cycleLockTarget(cands, hero, view, 2, -1)).not.toBe(cycleLockTarget(cands, hero, view, 2, 1));
  });
});
