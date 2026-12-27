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
    const GUARDS = new Set(['parry', 'mirror', 'tower', 'oath', 'stillwater']);
    const KEEP = new Set([...GUARDS, 'cloister', 'mend', 'veil', 'lattice', 'corona', 'rally', 'emberbrand', 'breath', 'noon', 'hallow', 'elsewhere', 'recoil', 'unbowed']);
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
      const REACH = { thunderstep: 8, flashcut: 11, silence: 9, skyclap: 15, crescendo: 3.5, swallow: 8, reed: 4, galedraw: 16 };
      const art = v.ready.filter((a) => !KEEP.has(a) && far < (REACH[a] ?? 99));
      const open = s.phase === 'recovery' || s.phase === 'reel';
      if (art.length && (v.aloft || (melee && v.landed) || basics >= (melee ? 2 : 1) || open || far > v.basicReach) && far < (melee ? 9 : 20)) { basics = 0; return { ...want, press: art[n++ % art.length], hold: 0.05 }; }
      if (v.basicReady && far < v.basicReach - 0.1) { basics++; swung = t; return { ...want, basic: true }; }
      return want;
    };
  }`,
  /**
   * For the film: waits for the blow, turns it at the right moment and answers while the other one is open
   * (`list`: the answers in their order). It reads the wind-up without delay; nobody plays like this every time.
   */
  parry: `(list) => {
    let t = 0, raised = -9, open = 0, side = 1, n = 0;
    return (v) => {
      t += 1 / 60;
      const dx = v.foe.x - v.x, dz = v.foe.z - v.z, far = Math.hypot(dx, dz) || 1;
      const { phase, id, left } = v.foe.doing;
      side = Math.floor(t / 1.3) % 2 ? 1 : -1;
      const inward = far > 2.3 ? 1 : far < 1.7 ? -0.6 : 0;
      const want = { aimX: v.foe.x, aimZ: v.foe.z, moveX: (dx / far) * inward - (dz / far) * side * 0.35, moveZ: (dz / far) * inward + (dx / far) * side * 0.35, walk: far < 5 };
      const reel = phase === 'reel';
      if (reel) open = t + 0.25;
      if (v.busy) return want;
      if (t < open) {
        const art = list.map((_, i) => list[(n + i) % list.length]).find((a) => v.ready.includes(a));
        if (art) { n = list.indexOf(art) + 1; return { ...want, press: art, hold: 0.05 }; }
        return v.basicReady ? { ...want, basic: true } : want;
      }
      const flying = far > 5 ? Math.min(0.2, far / 60) : 0;
      if (phase === 'windup' && left + flying <= 0.1 && v.ready.includes('parry') && t - raised > 0.4) { raised = t; return { ...want, press: 'parry', hold: 0.05 }; }
      if (far > 7 && t - raised < 0.7 && t - raised > 0.1 && v.ready.includes('thunderstep')) return { ...want, press: 'thunderstep', hold: 0.05 };
      if (v.basicReady && far < 2.6 && !v.ready.includes('parry')) return { ...want, basic: true };
      return want;
    };
  }`,
} as const;
