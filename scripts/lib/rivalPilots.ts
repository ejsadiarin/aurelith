import { CHARGE_MAX } from '../../src/game/aimShapes';

/** Metres from which a skill can reach: the pilot walks there first, as anybody would. */
const COMBO_REACH: Record<string, number> = { crescendo: 3.2, silence: 8.5, recoil: 4.5, nova: 4.5, cinderquake: 4.5, sunfall: 11, thunderstep: 7, flashcut: 10, skyclap: 14, swallow: 7, wake: 13, undertow: 8, icicle: 6, hallow: 3.5, sunder: 9, stormpoints: 5, tide1: 5, tide7: 6, tide10: 9, tide8: 7, tide6: 4, partingshot: 3.2, shieldrush: 6 };
/** Seconds the button is held for what has to be charged. */
const COMBO_HOLD: Record<string, number> = { cannon: CHARGE_MAX.cannon * 0.45 };

/**
 * Two ways to play the player's side of a duel (#82), as source for the page:
 * `(seed) => (view) => wish`, called every frame (`__a.rival.pilot`).
 *
 * `mash` runs in and presses whatever is there, in turn, and hits in between.
 * `weave` lands basics between its skills, keeps some Focus, and steps out of
 * wind-ups; a buff when there is time for it, Dawnmend when it is hurt. It sees
 * the other one 250 ms late, like a person.
 */
export const RIVALS = {
  mash: `(seed) => {
    let n = seed;
    return (v) => {
      const dx = v.foe.x - v.x, dz = v.foe.z - v.z, far = Math.hypot(dx, dz) || 1;
      const want = { aimX: v.foe.x, aimZ: v.foe.z };
      if (far > 2.2) { want.moveX = dx / far; want.moveZ = dz / far; }
      if (v.busy) return want;
      if (v.ready.length) { want.press = v.ready[n++ % v.ready.length]; want.hold = 0.05; return want; }
      want.basic = v.basicReady;
      return want;
    };
  }`,
  weave: `(seed) => {
    const GUARDS = new Set(['parry', 'mirror', 'tower', 'oath', 'stillwater', 'ebb', 'unbowed', 'breakwater', 'featherstep']);
    const KEEP = new Set([...GUARDS, 'cloister', 'mend', 'veil', 'lattice', 'corona', 'rally', 'emberbrand', 'breath', 'noon', 'hallow', 'elsewhere', 'unbowed']);
    const BUFFS = new Set(['cloister', 'corona', 'rally', 'emberbrand', 'breath', 'noon']);
    const seen = [];
    let t = 0, basics = 2, answered = -1, side = 1, n = seed, swung = -1, last = null, vx = 0, vz = 0;
    return (v) => {
      t += 1 / 60;
      seen.push({ t, x: v.foe.x, z: v.foe.z, phase: v.foe.doing.phase, id: v.foe.doing.id, serial: v.foe.doing.serial, left: v.foe.doing.left });
      while (seen.length > 1 && seen[1].t <= t - 0.25) seen.shift();
      const s = seen[0];
      const dx = s.x - v.x, dz = s.z - v.z, far = Math.hypot(dx, dz) || 1;
      const melee = v.basicReach < 7;
      const like = melee ? v.basicReach * 0.7 : v.basicReach * 0.75;
      const inward = far > like + 0.4 ? 1 : far < like - 0.6 ? -1 : 0;
      // Where they will be, as far as a person can tell: the way they went just now, not a dash.
      const cap = (n) => Math.max(-7, Math.min(7, n));
      if (last && s.t > last.t) { const k = (s.t - last.t); vx += (cap((s.x - last.x) / k) - vx) * 0.2; vz += (cap((s.z - last.z) / k) - vz) * 0.2; }
      last = s;
      const lead = 0.25 + (melee ? 0.28 : 0.1);
      const want = { aimX: s.x + vx * lead * 0.85, aimZ: s.z + vz * lead * 0.85, moveX: (dx / far) * inward - (dz / far) * side * 0.6, moveZ: (dz / far) * inward + (dx / far) * side * 0.6 };
      if (Math.floor(t / 1.7) % 2) side = 1; else side = -1;
      // A real wind-up: out of its way a moment before it lets go.
      if (s.phase === 'windup' && s.id !== 'basic' && s.serial !== answered) {
        const lands = s.t + s.left;
        if (t >= lands - 0.13 && t < lands + 0.12 && !v.busy) {
          answered = s.serial;
          const guard = v.ready.find((a) => GUARDS.has(a));
          if (v.evadeReady) return { ...want, evade: true, evadeX: -dz / far, evadeZ: dx / far };
          if (guard) return { ...want, press: guard, hold: 0.3 };
        }
        if (t < lands) return want;
      }
      if (v.busy) return want;
      if (v.hp < 0.5 && v.ready.includes('mend')) return { ...want, press: 'mend', hold: 0.05 };
      const buff = s.phase !== 'windup' && v.ready.find((a) => BUFFS.has(a));
      if (buff) return { ...want, press: buff, hold: 0.05 };
      const REACH = { recoil: 5, thunderstep: 8, flashcut: 11, silence: 9, skyclap: 15, crescendo: 3.5, swallow: 8, reed: 4, galedraw: 16 };
      const art = v.ready.filter((a) => !KEEP.has(a) && far < (REACH[a] ?? 99));
      const open = s.phase === 'recovery' || s.phase === 'reel';
      if (art.length && (v.aloft || (melee && v.landed) || basics >= (melee ? 2 : 1) || open || far > v.basicReach) && far < (melee ? 9 : 20)) { basics = 0; return { ...want, press: art[n++ % art.length], hold: 0.05 }; }
      if (v.basicReady && far < v.basicReach - 0.1) { basics++; swung = t; return { ...want, basic: true }; }
      return want;
    };
  }`,
  /**
   * For the film: a rival who stands by is told to throw one skill after the other (`list`: [its skill, how far off,
   * the answers]); each is parried as it lands and answered while it lasts.
   */
  parry: `(list) => {
    // Seconds from the wind-up until the blade has to be up.
    const AT = { flashcut: 0.24, thunderstep: 0.2, silence: 0.16, zoltraak: 0.02, zoltrain: 0.3, skyclap: 0.66, basic: 0.1 };
    let t = 0, n = 0, wait = 1.2, thrown = -1, serial = -1, answers = [], open = -1;
    return (v) => {
      t += 1 / 60;
      const a = window.__aurelith, [art, want, reply] = list[n % list.length];
      const dx = v.foe.x - v.x, dz = v.foe.z - v.z, far = Math.hypot(dx, dz) || 1;
      const go = far > want + 0.4 ? 1 : far < want - 0.4 ? -1 : 0;
      const out = { aimX: v.foe.x, aimZ: v.foe.z, moveX: (dx / far) * go, moveZ: (dz / far) * go, walk: true };
      const stay = { ...out, moveX: 0, moveZ: 0 };
      if (open > 0 && t < open) {
        if (v.busy) return stay;
        const next = answers.find((x) => v.ready.includes(x));
        if (next) { answers = answers.filter((x) => x !== next); return { ...stay, press: next, hold: 0.05 }; }
        return far < v.basicReach && v.basicReady ? { ...stay, basic: true } : { ...stay, moveX: far > 2 ? dx / far : 0, moveZ: far > 2 ? dz / far : 0, walk: false };
      }
      if (thrown < 0) {
        wait -= go === 0 ? 1 / 60 : 0;
        if (wait <= 0) { a.rival.force({ press: art }); thrown = t; serial = v.foe.doing.serial; }
        return go === 0 ? stay : out;
      }
      if (v.foe.doing.serial !== serial && !answers.length && open < thrown) { serial = v.foe.doing.serial; answers = [...reply]; open = 0; thrown = t; }
      if (answers.length && open === 0 && t - thrown >= AT[art]) { open = t + 1.9; n++; wait = 1.6; thrown = -1; return { ...stay, press: 'parry', hold: 0.05 }; }
      if (t - thrown > 2) { thrown = -1; wait = 0.5; answers = []; open = -1; }
      return stay;
    };
  }`,
  /**
   * One combo (#210), key after key as each comes ready; `from`: metres at which it begins. What it saw is in
   * `window.__combo`: when the first and the last key went down, the longest hold (s). The check and the film play it.
   */
  combo: `(keys, from, wait = 0) => {
    const REACH = ${JSON.stringify(COMBO_REACH)}, HOLD = ${JSON.stringify(COMBO_HOLD)};
    const seen = (window.__combo = { first: -1, end: -1, held: 0 });
    let i = 0, t = 0, waited = 0, run = 0, last = null, vx = 0, vz = 0;
    return (v) => {
      t += 1 / 60;
      const f = v.foe;
      if (last) { vx += ((f.x - last.x) * 60 - vx) * 0.1; vz += ((f.z - last.z) * 60 - vz) * 0.1; }
      last = { x: f.x, z: f.z };
      const c = (n) => Math.max(-7, Math.min(7, n)) * 0.2;
      const dx = f.x - v.x, dz = f.z - v.z, far = Math.hypot(dx, dz) || 1;
      const like = Math.min(v.basicReach * 0.75, 7);
      const want = { aimX: f.x + c(vx), aimZ: f.z + c(vz), moveX: far > like ? dx / far : 0, moveZ: far > like ? dz / far : 0 };
      if (f.doing.phase === 'reel') { run += 1 / 60; seen.held = Math.max(seen.held, run); } else run = 0;
      if (t < wait || i >= keys.length || v.busy) return want;
      const key = keys[i];
      if (i > 0) waited += 1 / 60;
      if (key === 'basic') { if (v.basicReady && far < v.basicReach) { i++; waited = 0; return { ...want, basic: true }; } if (waited > 1.2) { i++; waited = 0; } return want; }
      if (i === 0 && far > Math.min(REACH[key] ?? 99, from)) return { ...want, moveX: dx / far, moveZ: dz / far };
      if (v.ready.includes(key) && (v.aloft || far < (REACH[key] ?? 99))) { i++; waited = 0; if (seen.first < 0) seen.first = t; seen.end = t; return { ...want, press: key, hold: HOLD[key] ?? 0.05 }; }
      if (waited > 1.6) { i++; waited = 0; }
      return want;
    };
  }`,
} as const;
