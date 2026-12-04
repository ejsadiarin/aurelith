import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TrainingStats, LOG_SIZE } from '../src/training/TrainingStats';
import { DUMMY_TYPES, mitigateDummyHit } from '../src/game/Dummy';
import { TypedEventBus, type CombatEventMap } from '../src/core/events';
import type { Enemy } from '../src/game/Enemies';

function hit(t: number, amount: number, source = 'starfall', crit = false) {
  return { t, amount, source, crit, weight: 'heavy', target: 'Straw Sentinel' };
}

describe('TrainingStats', () => {
  it('totals damage, counts hits and tracks the biggest hit per spell', () => {
    const stats = new TrainingStats();
    stats.record(hit(0, 100, 'starfall'));
    stats.record(hit(0.5, 40, 'nova', true));
    stats.record(hit(1, 250, 'cleave'));
    stats.record(hit(1.2, 60, 'nova'));
    const snap = stats.snapshot(1.2);
    expect(snap.total).toBe(450);
    expect(snap.hits).toBe(4);
    expect(snap.crits).toBe(1);
    expect(snap.biggest).toEqual({ amount: 250, source: 'cleave' });
    const nova = snap.perSpell.find((s) => s.source === 'nova');
    expect(nova).toMatchObject({ hits: 2, damage: 100, biggest: 60, crits: 1 });
    // Sorted by damage, highest first.
    expect(snap.perSpell.map((s) => s.source)).toEqual(['cleave', 'starfall', 'nova']);
  });

  it('computes DPS over a trailing 5 s window', () => {
    const stats = new TrainingStats();
    for (let i = 0; i <= 10; i++) stats.record(hit(i, 100));
    // At t=10 the window holds hits at t=5..10 (6 hits) over 5 s.
    expect(stats.dps(10)).toBeCloseTo(600 / 5, 5);
    // Eight seconds after the last hit nothing remains in the window.
    expect(stats.dps(18)).toBe(0);
  });

  it('does not dilute an opening burst with idle time', () => {
    const stats = new TrainingStats();
    stats.record(hit(100, 300));
    stats.record(hit(101, 300));
    // Engagement began at t=100: 600 damage over 2 s, not over 5 s.
    expect(stats.dps(102)).toBeCloseTo(300, 5);
  });

  it('keeps the newest 30 log entries, newest first', () => {
    const stats = new TrainingStats();
    for (let i = 0; i < 45; i++) stats.record(hit(i * 0.1, i + 1));
    const snap = stats.snapshot(5);
    expect(snap.log).toHaveLength(LOG_SIZE);
    expect(snap.log[0].amount).toBe(45);
    expect(snap.log[LOG_SIZE - 1].amount).toBe(16);
  });

  it('matches the hit bus when subscribed to it', () => {
    const bus = new TypedEventBus<CombatEventMap>();
    const stats = new TrainingStats();
    let now = 0;
    bus.on('hit', (event) =>
      stats.record({
        t: now,
        source: event.source,
        target: 'dummy',
        amount: event.amount,
        crit: event.crit,
        weight: event.weight,
      }),
    );
    const target = { id: 1 } as unknown as Enemy;
    const emitted = [12, 30, 7, 99];
    for (const amount of emitted) {
      now += 0.25;
      bus.emit('hit', {
        target,
        amount,
        crit: false,
        dir: new THREE.Vector3(0, 0, 1),
        point: new THREE.Vector3(),
        weight: 'medium',
        source: 'beam',
      });
    }
    const snap = stats.snapshot(now);
    expect(snap.hits).toBe(emitted.length);
    expect(snap.total).toBe(emitted.reduce((a, b) => a + b, 0));
  });

  it('reset clears everything', () => {
    const stats = new TrainingStats();
    stats.record(hit(0, 10));
    stats.reset();
    expect(stats.snapshot(0)).toMatchObject({ total: 0, hits: 0, dps: 0, biggest: null, log: [] });
  });
});

describe('Bulwark guard', () => {
  const bulwark = DUMMY_TYPES.bulwark;

  it('absorbs 80% while the guard holds', () => {
    const result = mitigateDummyHit({ config: bulwark, guardBroken: 0, poise: 60 }, 100, 'light', false);
    expect(result.amount).toBeCloseTo(20, 5);
    expect(result.broke).toBe(false);
  });

  it('breaks after enough heavy poise damage, then takes full damage', () => {
    let poise = bulwark.maxPoise;
    let broke = false;
    let hits = 0;
    while (!broke && hits < 10) {
      const result = mitigateDummyHit({ config: bulwark, guardBroken: 0, poise }, 100, 'heavy', false);
      poise = result.poise;
      broke = result.broke;
      hits += 1;
    }
    expect(broke).toBe(true);
    expect(hits).toBeLessThanOrEqual(4);
    const after = mitigateDummyHit({ config: bulwark, guardBroken: 3, poise: 0 }, 100, 'heavy', false);
    expect(after.amount).toBe(100);
  });

  it('never mitigates unarmoured dummies', () => {
    const result = mitigateDummyHit(
      { config: DUMMY_TYPES.sentinel, guardBroken: 0, poise: 30 },
      77,
      'cataclysm',
      true,
    );
    expect(result.amount).toBe(77);
  });
});
