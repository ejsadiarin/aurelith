/** Bare hands (#119): numbers. Damage in units of spell power, metres and seconds. */
export const HANDS = {
  /** `pick`: this near the cursor and it is them it goes behind; `lost`: how long they look for the hero. */
  elsewhere: { range: 14, pick: 2.6, behind: 1.5, lost: 0.55 },
  lodestone: { range: 18, height: 1.7, seconds: 2, radius: 7.5, speed: 9, pull: 11, every: 0.25, tickDamage: 0.16, shut: 1.5, shutRadius: 3.6, hold: 0.9 },
  recoil: { tell: 0.3, length: 12, half: 0.5, damage: 2.7, knock: 2.8, hold: 0.7 },
} as const;
