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
    let t = 0, basics = 2, answered = -1, side = 1, n = seed, swung = -1;
    return (v) => {
      t += 1 / 60;
      seen.push({ t, x: v.foe.x, z: v.foe.z, phase: v.foe.doing.phase, id: v.foe.doing.id, serial: v.foe.doing.serial, left: v.foe.doing.left });
      while (seen.length > 1 && seen[1].t <= t - 0.25) seen.shift();
      const s = seen[0];
      const dx = s.x - v.x, dz = s.z - v.z, far = Math.hypot(dx, dz) || 1;
      const melee = v.basicReach < 7;
      const like = melee ? v.basicReach * 0.7 : v.basicReach * 0.75;
      const inward = far > like + 0.4 ? 1 : far < like - 0.6 ? -1 : 0;
      const want = { aimX: s.x, aimZ: s.z, moveX: (dx / far) * inward - (dz / far) * side * 0.6, moveZ: (dz / far) * inward + (dx / far) * side * 0.6 };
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
      const art = v.ready.filter((a) => !KEEP.has(a));
      const open = s.phase === 'recovery' || s.phase === 'reel';
      if (art.length && (basics >= (melee ? 2 : 1) || open || far > v.basicReach) && far < (melee ? 9 : 20)) { basics = 0; return { ...want, press: art[n++ % art.length], hold: 0.05 }; }
      if (v.basicReady && far < v.basicReach - 0.1) { basics++; swung = t; return { ...want, basic: true }; }
      return want;
    };
  }`,
} as const;
