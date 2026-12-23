import { weaponAllows } from '../src/game/builds';
import { describe, expect, it } from 'vitest';
import { CLASH, ClashState, angleBetween, beamsHeadOn } from '../src/combat/beamClash';
import { RESONANCE, ResonanceGauge } from '../src/combat/resonance';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { CUES } from '../src/audio/cues';
import { ACTIONS, DEFAULT_BINDINGS } from '../src/core/bindings';
import { AIM_SHAPES, CHARGE_MAX, CHARGE_SPELLS, CHARGE_THRESHOLD } from '../src/game/aimShapes';
import { SPELLS } from '../src/game/content';
import { DEFAULT_LOADOUT, DEFAULT_ULTIMATE, LOADOUT_ARTS, ULTIMATES, sanitizeUltimate } from '../src/game/loadout';
import { Pilgrim, SAVE_VERSION, migrateSave } from '../src/game/Pilgrim';
import { SKILL_NODES } from '../src/game/skills';
import type { SaveData, SpellId } from '../src/game/types';
import { sigilPath } from '../src/ui/CutIn';

const ARTS: SpellId[] = ['chains', 'legion', 'gravity'];

describe('Resonance gauge (#26)', () => {
  it('fills from damage scaled by spell power, capped per blow', () => {
    const g = new ResonanceGauge();
    // A blow worth 6 SP is 10 % of the 60 SP gauge, but no single blow gives more than maxPerHit.
    expect(g.onDamage(6 * 100, 100)).toBeCloseTo(RESONANCE.maxPerHit);
    g.reset();
    expect(g.onDamage(100, 100)).toBeCloseTo(100 / 60);
    expect(g.onDamage(-5, 100)).toBe(0);
  });

  it('perfect dodges, parries and Black Coronas add fixed amounts; the gauge caps at full', () => {
    const g = new ResonanceGauge();
    g.onPerfectDodge();
    g.onParry();
    g.onCorona();
    expect(g.value).toBe(RESONANCE.perfectDodge + RESONANCE.parry + RESONANCE.corona);
    for (let i = 0; i < 10; i++) g.onPerfectDodge();
    expect(g.value).toBe(RESONANCE.max);
    expect(g.full).toBe(true);
  });

  it('drains only out of combat after the delay, never when full; consume needs a full gauge', () => {
    const g = new ResonanceGauge();
    g.add(50);
    g.update(RESONANCE.decayDelay - 0.1, false);
    expect(g.value).toBe(50);
    g.update(1, true);
    expect(g.value).toBe(50);
    g.update(1, false);
    expect(g.value).toBeLessThan(50);
    expect(g.consume()).toBe(false);
    g.add(100);
    g.update(60, false);
    expect(g.full).toBe(true);
    expect(g.consume()).toBe(true);
    expect(g.value).toBe(0);
  });
});

describe('beam clash (#26, #52)', () => {
  it('detects head-on beams within 15°', () => {
    // Hero at the origin aiming +z at a Warden 20 m away aiming back.
    expect(beamsHeadOn(0, 0, 0, 0, 20, Math.PI)).toBe(true);
    expect(beamsHeadOn(0, 0, 0.2, 0, 20, Math.PI - 0.2)).toBe(true);
    expect(beamsHeadOn(0, 0, 0.4, 0, 20, Math.PI)).toBe(false);
    expect(beamsHeadOn(0, 0, 0, 0, 20, 0)).toBe(false);
    expect(angleBetween(Math.PI - 0.01, -Math.PI + 0.01)).toBeCloseTo(0.02);
  });

  it('presses push toward the Warden, the Warden pushes back; each end resolves', () => {
    const idle = new ClashState(20);
    let t = 0;
    while (!idle.result && t < 20) {
      idle.update(0.1);
      t += 0.1;
    }
    expect(idle.result).toBe('warden');
    expect(t).toBeCloseTo((10 - CLASH.margin) / CLASH.wardenPush, 0);

    const mash = new ClashState(20);
    // 6 presses per second beats 1.2 m/s.
    for (let i = 0; i < 200 && !mash.result; i++) {
      if (i % 2 === 0) mash.press();
      mash.update(1 / 12);
    }
    expect(mash.result).toBe('hero');
    const before = mash.d;
    mash.press();
    expect(mash.d).toBe(before);
  });
});

describe('cut-in sigils (#26)', () => {
  it('are deterministic per seed and differ between seeds', () => {
    expect(sigilPath(7)).toBe(sigilPath(7));
    expect(sigilPath(7)).not.toBe(sigilPath(8));
    expect(sigilPath(7)).toMatch(/^M50 /);
  });
});

describe('Anime Arts II data (#26)', () => {
  it('three arts join the loadout pool; six Ultimates; the default loadout is 7 + 3', () => {
    for (const id of ARTS) expect(LOADOUT_ARTS).toContain(id);
    expect([...ULTIMATES].sort()).toEqual(['cleave', 'dawnbringer', 'purple', 'requiem', 'risingsun', 'sanctum']);
    expect(DEFAULT_LOADOUT).toHaveLength(10);
    expect(sanitizeUltimate('nope')).toBe(DEFAULT_ULTIMATE);
    expect(sanitizeUltimate('requiem')).toBe('requiem');
  });

  it('every new art and Ultimate has a spell, a skill node, an aim shape, an animation and a cue', () => {
    for (const id of [...ARTS, ...ULTIMATES] as SpellId[]) {
      expect(SPELLS[id], id).toBeTruthy();
      // Rising Sun is the greataxe's from the start; Cleave is drawn, not aimed.
      if (id !== 'risingsun') expect(SKILL_NODES.some((n) => n.id === id), id).toBe(true);
      if (id !== 'cleave') expect(id in AIM_SHAPES, id).toBe(true);
      expect(CUES[id], id).toBeTruthy();
    }
    for (const a of ['chains', 'chains_yank', 'legion', 'gravity_repel', 'gravity_launch', 'sanctum', 'requiem']) {
      expect(ACTION_ANIMS[a as keyof typeof ACTION_ANIMS], a).toBeTruthy();
    }
    expect(CHARGE_SPELLS).toContain('gravity');
    expect(CHARGE_MAX.gravity * CHARGE_THRESHOLD.gravity).toBeLessThan(0.5);
    for (const c of ['ultimate', 'chains_yank', 'gravity_launch', 'sanctum_shatter', 'requiem_detonate', 'clash']) expect(CUES[c], c).toBeTruthy();
  });

  it('the Ultimate is cast with T (#57; V attacks, no lock key) and no default key is bound twice', () => {
    expect(DEFAULT_BINDINGS.ultimate).toBe('KeyT');
    expect(DEFAULT_BINDINGS.lockOn).toBe('');
    expect(DEFAULT_BINDINGS.attack).toBe('KeyV');
    const field = ACTIONS.map((a) => DEFAULT_BINDINGS[a.id]);
    expect(new Set(field).size).toBe(field.length);
  });

  it('v6 saves migrate to the default Ultimate; the Ultimate round-trips', () => {
    const v6 = { ...Pilgrim.makeStarterSave(), version: 6 } as SaveData;
    delete v6.ultimate;
    const migrated = migrateSave(v6)!;
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(10);
    expect(migrated.ultimate).toBe(DEFAULT_ULTIMATE);
    const pilgrim = new Pilgrim(null, 'mage', 'seraphine', true);
    expect(pilgrim.setUltimate('requiem')).toBe(false); // a staff (#85)
    expect(pilgrim.wield('katana')).toBe(true);
    expect(pilgrim.setUltimate('requiem')).toBe(true);
    expect(pilgrim.setUltimate('starfall')).toBe(false);
    const again = new Pilgrim(migrateSave(pilgrim.toSave()), 'mage');
    expect(again.ultimate).toBe('requiem');
  });

  it('sandbox runs unlock every new art and Ultimate', () => {
    const pilgrim = new Pilgrim(null, 'mage', 'seraphine', true);
    for (const id of [...ARTS, ...ULTIMATES] as SpellId[]) {
      pilgrim.wield((['staff', 'katana', 'greataxe'] as const).find((family) => weaponAllows(id, family))!);
      expect(pilgrim.abilityUnlocked(id), id).toBe(true);
    }
  });
});
