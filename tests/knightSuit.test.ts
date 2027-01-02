import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ARMOUR_BONES } from '../src/visuals/armour/wear';
import { crowdBone, RANK_SUITS } from '../src/visuals/hollow/knightSuit';

describe('knights of rank in real suits (#283)', () => {
  it('every bone of a suit has one of its own in the crowd’s skeleton', () => {
    const names = ARMOUR_BONES.map(crowdBone);
    expect(new Set(names).size).toBe(names.length);
    const known = /^(pelvis|spine_0[123]|neck_01|Head|(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball|(thumb|index|middle|ring|pinky)_0[123])_[lr])$/;
    expect(names.filter((n) => !known.test(n))).toEqual([]);
    expect([crowdBone('leftThumbDistal'), crowdBone('rightLittleProximal')]).toEqual(['thumb_03_l', 'pinky_01_r']);
  });
  it('every rank’s suit is there', () => {
    for (const suit of Object.values(RANK_SUITS)) expect(readFileSync(`public/assets/models/armour/${suit}.glb`).length).toBeGreaterThan(1000);
  });
});
