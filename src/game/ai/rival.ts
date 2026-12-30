/**
 * #82: the mind of a duelling rival. Pure and seeded: it sees what a player could
 * see (where the other one stands, what they are visibly doing), late by its
 * reaction time, and answers with an `Intent`, the wishes of a pair of hands. The
 * presses, costs and cooldowns are the game's (`DuelBody.drive`).
 */
import type { Doing } from '../fighter';
import type { LoadoutArt } from '../loadout';

export type RivalLevel = 'easy' | 'middle' | 'hard';
export const RIVAL_LEVELS: readonly RivalLevel[] = ['easy', 'middle', 'hard'];

export interface RivalSkill {
  /** Seconds between seeing and doing. */
  reaction: number;
  /** Spread of the aim, radians, and of the timing of a guard, seconds. */
  aim: number;
  timing: number;
  /** Chance to answer a wind-up it has seen, and to punish an opening. */
  defend: number;
  punish: number;
  /** Seconds it lets pass between two skills when nothing calls for one. */
  patience: number;
  /** How much of a target's motion its aim allows for. */
  lead: number;
  /** Share of its Focus kept back for a guard. */
  reserve: number;
  /** #226: seconds between two dashes of one run, how much wider each is aimed (radians), and the chance that it breaks the run off. */
  between: number;
  rushed: number;
  loses: number;
  /** Chance, each time it settles, to step in and out again without striking. */
  bait: number;
}

export const RIVAL_SKILL: Readonly<Record<RivalLevel, RivalSkill>> = {
  easy: { reaction: 0.35, aim: 0.13, timing: 0.09, defend: 0.3, punish: 0.35, patience: 1.7, lead: 0.3, reserve: 0, between: 0.75, rushed: 0.42, loses: 0.45, bait: 0 },
  middle: { reaction: 0.275, aim: 0.07, timing: 0.05, defend: 0.7, punish: 0.8, patience: 0.55, lead: 0.65, reserve: 0.15, between: 0.5, rushed: 0.3, loses: 0.25, bait: 0.15 },
  hard: { reaction: 0.2, aim: 0.035, timing: 0.025, defend: 0.85, punish: 0.95, patience: 0.3, lead: 0.9, reserve: 0.2, between: 0.3, rushed: 0.16, loses: 0.1, bait: 0.3 },
};

/** What a skill is for, as whoever carries it knows it. */
export type RivalUse = 'strike' | 'close' | 'guard' | 'ward' | 'buff' | 'heal' | 'escape';

export interface RivalArt {
  art: LoadoutArt;
  use: RivalUse;
  /** Metres at which it can land: at most, and at least. */
  reach: number;
  near: number;
  /** Seconds from the press until it lands, for the aim. */
  flight: number;
  /** Seconds the button is held. */
  hold: number;
  /** It carries whoever casts it off through the other one. */
  dash?: boolean;
  /** A guard that leaps back (#214). */
  back?: boolean;
}

/** What the mind is told every frame. Its own body it knows at once; the other one it gets to see late. */
export interface RivalView {
  x: number;
  z: number;
  /** Shares, 0–1. */
  hp: number;
  focus: number;
  /** Nothing can be pressed now. */
  busy: boolean;
  basicReady: boolean;
  basicReach: number;
  evadeReady: boolean;
  /** Well off the ground: the moment to strike down. */
  aloft: boolean;
  /** A skill of its own has just landed: whatever follows, follows now. */
  landed: boolean;
  /** Can that skill be pressed (cooldown, Focus)? By index in `arts`. */
  ready(index: number): boolean;
  /** Casts left of a run that has begun; those come first. */
  running(index: number): boolean;
  foe: { x: number; z: number; alive: boolean; facing: number; doing: Doing };
}

export interface Intent {
  /** A direction, or 0, 0 to stand. */
  moveX: number;
  moveZ: number;
  walk: boolean;
  aimX: number;
  aimZ: number;
  basic: boolean;
  evade: boolean;
  evadeX: number;
  evadeZ: number;
  press: LoadoutArt | null;
  hold: number;
}

export const createIntent = (): Intent => ({ moveX: 0, moveZ: 0, walk: false, aimX: 0, aimZ: 0, basic: false, evade: false, evadeX: 0, evadeZ: 0, press: null, hold: 0 });

interface Glimpse {
  t: number;
  x: number;
  z: number;
  facing: number;
  alive: boolean;
  phase: Doing['phase'];
  id: string | null;
  serial: number;
  left: number;
}

/** Frames of sight kept: 0.35 s at 144 Hz and some. */
const SIGHTS = 96;
/** Whoever likes at least this distance (m) keeps the other one off; nearer, one wants to be close. */
export const KEEPS_OFF = 6;
/** A wind-up lets go of something this far at most that is worth answering (m), and seen from this near a plain attack too. */
const DANGER = 26;
const SWORD = 6.5;
/** Chance to spend a turn on a buff that is ready, and to raise a wall against someone far off. */
const BUFFS = 0.15;
const WALLS = 0.35;
const FAR = 7;
/** A guard goes up, an evade starts this long before the blow (s). */
const GUARD_LEAD = 0.09;
const EVADE_LEAD = 0.13;
/**
 * #214: a caster with a blade in its face: nearer than this share of the distance it likes it is pressed. It puts up
 * its wall, and gets away about so often a second (times its skill at defending). A blade's dashes are quicker than its eyes: from where they reach, a held guard goes up beforehand.
 */
const PRESSED = 0.62;
const BREAKS_OFF = 1.6;
const DASHES = 8.5;
const BEFOREHAND = 1.1;
/** After this long without a chance it stops waiting for one (s). */
const LATE = 0.12;

export class RivalMind {
  readonly intent = createIntent();
  private t = 0;
  private readonly sights: Glimpse[] = Array.from({ length: SIGHTS }, () => ({ t: -1, x: 0, z: 0, facing: 0, alive: true, phase: 'idle', id: null, serial: -1, left: 0 }));
  private head = 0;
  private seen: Glimpse = this.sights[0];
  private before: Glimpse = this.sights[0];

  /** The last wind-up it made up its mind about, and when to answer (−1: not). */
  private judged = -1;
  private answerAt = -1;
  private openJudged = -1;
  private punishing = false;

  private nextArt = 0;
  private wovenLeft = 0;
  private circle = 1;
  private circleLeft = 0;
  private baitLeft = 0;
  private aimOffX = 0;
  private aimOffZ = 0;
  private aimLeft = 0;
  /** When the next dash of a run may go off. */
  private dashAt = 0;
  private rushedUntil = 0;

  constructor(
    readonly skill: RivalSkill,
    private readonly arts: readonly RivalArt[],
    /** The distance its weapon likes (m). */
    private readonly liked: number,
    private readonly random: () => number,
  ) {}

  reset(): void {
    for (const s of this.sights) s.t = -1;
    this.judged = this.openJudged = -1;
    this.answerAt = -1;
    this.punishing = false;
    this.nextArt = this.t + 0.4 + this.random() * 0.5;
    this.wovenLeft = 0;
    this.baitLeft = 0;
    this.dashAt = this.rushedUntil = 0;
  }

  /** What it sees now happened `reaction` ago. False: nothing yet. */
  private look(view: RivalView, dt: number): boolean {
    const s = this.sights[this.head];
    const { foe } = view;
    s.t = this.t;
    s.x = foe.x;
    s.z = foe.z;
    s.facing = foe.facing;
    s.alive = foe.alive;
    s.phase = foe.doing.phase;
    s.id = foe.doing.id;
    s.serial = foe.doing.serial;
    s.left = foe.doing.left;
    this.head = (this.head + 1) % SIGHTS;
    const until = this.t - this.skill.reaction;
    let best: Glimpse | null = null;
    let last: Glimpse | null = null;
    for (const g of this.sights) {
      if (g.t < 0 || g.t > until + 1e-6) continue;
      if (!best || g.t > best.t) best = g;
    }
    if (!best) return false;
    for (const g of this.sights) if (g.t >= 0 && g.t <= best.t - 0.1 && (!last || g.t > last.t)) last = g;
    this.seen = best;
    this.before = last ?? best;
    void dt;
    return true;
  }

  private bell(): number {
    return this.random() + this.random() + this.random() - 1.5;
  }

  think(view: RivalView, dt: number): Intent {
    this.t += dt;
    const out = this.intent;
    out.moveX = out.moveZ = out.evadeX = out.evadeZ = 0;
    out.walk = out.basic = out.evade = false;
    out.press = null;
    out.hold = 0;
    if (!this.look(view, dt) || !this.seen.alive) return out;

    const { seen, skill } = this;
    const dx = seen.x - view.x;
    const dz = seen.z - view.z;
    const far = Math.max(0.01, Math.hypot(dx, dz));
    this.aim(view, far, dt);
    this.step(view, dx / far, dz / far, far, dt);
    this.judge(far, dx, dz);

    if (this.answerAt >= 0 && this.t >= this.answerAt) {
      const late = this.t > this.answerAt + LATE;
      if (late || (!view.busy && this.defend(view, dx / far, dz / far, far))) this.answerAt = -1;
      if (out.press || out.evade) return out;
    }
    if (view.busy) return out;

    // A run of casts that has begun is finished, while it can still land; between two dashes one has to look again.
    for (let i = 0; i < this.arts.length; i++) {
      const a = this.arts[i];
      if (view.running(i) && view.ready(i) && far <= a.reach + 0.5 && !this.waits(view, i)) return this.press(a);
    }
    if (this.punishing && this.seen.phase !== 'recovery' && this.seen.phase !== 'reel') this.punishing = false;

    // Pressed: first some room, then everything else.
    if (this.liked >= KEEPS_OFF && far < this.liked * PRESSED && this.random() < skill.defend * BREAKS_OFF * dt * 4) {
      const wall = this.pick(view, 0, 'ward');
      if (wall) return this.press(wall);
      if (view.evadeReady && this.random() < 0.25) {
        this.evade(dx / far, dz / far, -1.4);
        return out;
      }
    }

    if (this.liked >= KEEPS_OFF && far < DASHES && !this.punishing && this.random() < skill.defend * BEFOREHAND * dt) {
      const guard = this.pick(view, 0, 'guard');
      if (guard) return this.press(guard);
    }

    const mend = view.hp < 0.55 ? this.pick(view, far, 'heal') : null;
    if (mend) return this.press(mend);

    // Up close one thing leads to the next; from afar there is no hurry.
    const follow = view.landed && this.liked < KEEPS_OFF;
    const due = view.aloft || follow || this.t >= this.nextArt;
    if (this.punishing || due) {
      const art = this.choose(view, far);
      if (art) return this.press(art);
    }
    // Basics between the skills: they cost nothing and keep the other one busy.
    if (view.basicReady && far <= view.basicReach - 0.15 && this.baitLeft <= 0) {
      out.basic = true;
      if (this.wovenLeft > 0) this.wovenLeft--;
    }
    return out;
  }

  // ---- defence -----------------------------------------------------------------------

  /** A new wind-up came into sight: answer it or not, decided once. */
  private judge(far: number, dx: number, dz: number): void {
    const { seen, skill } = this;
    if (seen.phase === 'recovery' || seen.phase === 'reel') {
      if (seen.serial !== this.openJudged) {
        this.openJudged = seen.serial;
        this.punishing = this.random() < skill.punish;
      }
      return;
    }
    if (seen.phase !== 'windup' || seen.serial === this.judged) return;
    // It is coming this way?
    const ahead = -(Math.sin(seen.facing) * dx + Math.cos(seen.facing) * dz) / far;
    if (far > DANGER || (seen.id === 'basic' && far > SWORD) || ahead < 0.2) return;
    this.judged = seen.serial;
    if (this.random() >= skill.defend) return;
    // When it lets go, as far as one can tell from what was seen; a held charge is guessed at.
    const lands = seen.t + seen.left;
    const at = lands - GUARD_LEAD + this.bell() * skill.timing;
    // Over before the hands could move: that is what makes a quick blow quick.
    if (at < this.t - LATE) return;
    this.answerAt = Math.max(this.t, at);
  }

  private defend(view: RivalView, ux: number, uz: number, far: number): boolean {
    // #257: nothing one holds up stops a Cleave: out of its way, or not at all.
    if (this.seen.id === 'cleave') {
      if (view.evadeReady) this.evade(ux, uz, 0);
      return view.evadeReady;
    }
    const wall = far > FAR && this.random() < WALLS ? this.pick(view, 0, 'ward') : null;
    if (wall) {
      this.press(wall);
      return true;
    }
    // #214: whoever fights with a blade gives no ground to a shot from afar: it leaps back from a blow, and slips past the rest towards them.
    const closes = this.liked < KEEPS_OFF && far > SWORD;
    const guard = this.pick(view, 0, 'guard', !closes);
    if (guard && (!view.evadeReady || this.random() < 0.55)) {
      this.press(guard);
      return true;
    }
    if (view.evadeReady) {
      // Across the line of it, a little away or on.
      this.evade(ux, uz, closes ? 0.6 : this.liked >= KEEPS_OFF && far < this.liked ? -1.4 : -0.25);
      return true;
    }
    const ward = this.pick(view, 0, 'ward');
    if (ward) this.press(ward);
    return ward !== null;
  }

  /** Sideways, and `on` as much towards the other one (away: negative). */
  private evade(ux: number, uz: number, on: number): void {
    const out = this.intent;
    out.evade = true;
    out.evadeX = -uz * this.circle + ux * on;
    out.evadeZ = ux * this.circle + uz * on;
  }

  // ---- attack ---------------------------------------------------------------------------

  private waits(view: RivalView, i: number): boolean {
    return this.t < this.dashAt && this.arts[i].dash === true && view.running(i);
  }

  private press(a: RivalArt): Intent {
    const out = this.intent;
    if (a.dash) {
      const { between, loses } = this.skill;
      this.dashAt = this.t + between * (0.75 + this.random() * 0.5) + (this.random() < loses ? 2.5 : 0);
      this.rushedUntil = this.t + between * 1.25;
    }
    out.press = a.art;
    out.hold = a.hold;
    if (a.use === 'strike' || a.use === 'close') {
      this.wovenLeft = 2;
      this.nextArt = this.t + this.skill.patience * (0.7 + this.random() * 0.6);
      this.punishing = false;
      this.aimLeft = 0;
    }
    return out;
  }

  private pick(view: RivalView, far: number, use: RivalUse, back = true): RivalArt | null {
    let best: RivalArt | null = null;
    let n = 0;
    for (let i = 0; i < this.arts.length; i++) {
      const a = this.arts[i];
      if (a.use !== use || (a.back && !back) || !view.ready(i) || this.waits(view, i)) continue;
      if ((use === 'strike' || use === 'close') && (far > a.reach || far < a.near)) continue;
      // Any of them, as often as another.
      if (this.random() * ++n < 1) best = a;
    }
    return best;
  }

  private choose(view: RivalView, far: number): RivalArt | null {
    if (view.aloft) return this.pick(view, far, 'close') ?? this.pick(view, far, 'strike');
    if (view.landed && this.liked < KEEPS_OFF) return this.pick(view, far, 'strike') ?? this.pick(view, far, 'close');
    // Not everything at once: some Focus stays for a guard, unless there is an opening.
    if (!this.punishing && view.focus < this.skill.reserve) return null;
    const buff = this.random() < BUFFS ? this.pick(view, far, 'buff') : null;
    if (buff) return buff;
    if (far > view.basicReach + 1.5 && this.liked < KEEPS_OFF) {
      const close = this.pick(view, far, 'close');
      if (close) return close;
    }
    if (far < this.liked * 0.45 && this.liked >= KEEPS_OFF) {
      const away = this.pick(view, far, 'escape');
      if (away) return away;
    }
    return this.pick(view, far, 'strike') ?? this.pick(view, far, 'close');
  }

  private aim(view: RivalView, far: number, dt: number): void {
    const { seen, before, skill, intent } = this;
    const span = Math.max(0.05, seen.t - before.t);
    this.aimLeft -= dt;
    if (this.aimLeft <= 0) {
      this.aimLeft = 0.35 + this.random() * 0.3;
      // Fresh out of a dash, in the middle of a run, the other one has to be found again.
      let spread = skill.aim;
      if (this.t < this.rushedUntil) for (let i = 0; i < this.arts.length; i++) if (this.arts[i].dash && view.running(i)) spread = skill.aim + skill.rushed;
      const off = this.bell() * spread * far;
      const deep = this.bell() * skill.aim * far * 0.5;
      const ux = (seen.x - view.x) / far;
      const uz = (seen.z - view.z) / far;
      this.aimOffX = -uz * off + ux * deep;
      this.aimOffZ = ux * off + uz * deep;
    }
    const ahead = (skill.reaction + 0.25) * skill.lead;
    // A dash is not a pace to reckon with.
    const vx = Math.max(-7, Math.min(7, (seen.x - before.x) / span));
    const vz = Math.max(-7, Math.min(7, (seen.z - before.z) / span));
    intent.aimX = seen.x + vx * ahead + this.aimOffX;
    intent.aimZ = seen.z + vz * ahead + this.aimOffZ;
  }

  // ---- footwork ---------------------------------------------------------------------------

  private step(view: RivalView, ux: number, uz: number, far: number, dt: number): void {
    const out = this.intent;
    this.circleLeft -= dt;
    if (this.circleLeft <= 0) {
      this.circleLeft = 0.8 + this.random() * 1.6;
      if (this.random() < 0.55) this.circle = -this.circle;
      if (this.baitLeft <= 0 && this.random() < this.skill.bait) this.baitLeft = 0.5;
    }
    this.baitLeft = Math.max(0, this.baitLeft - dt);
    // Nothing to throw: a caster keeps off, a blade waits just out of reach.
    const spent = view.focus < 0.12;
    let want = this.liked + (spent ? 2 : 0);
    if (this.baitLeft > 0) want += 2.2;
    if (this.punishing) want = Math.min(want, view.basicReach * 0.7);
    const off = far - want;
    const slack = Math.max(0.35, want * 0.12);
    const inward = off > slack ? 1 : off < -slack ? -0.9 : 0;
    const round = Math.abs(off) > slack * 4 ? 0.25 : 0.8;
    out.moveX = ux * inward - uz * this.circle * round;
    out.moveZ = uz * inward + ux * this.circle * round;
    const len = Math.hypot(out.moveX, out.moveZ);
    out.moveX /= len;
    out.moveZ /= len;
  }

  /** For the harness: what it believes. */
  state(): { sees: { x: number; z: number; phase: string; id: string | null; ago: number }; answering: boolean; punishing: boolean; next: number } {
    const { seen } = this;
    return { sees: { x: seen.x, z: seen.z, phase: seen.phase, id: seen.id, ago: this.t - seen.t }, answering: this.answerAt >= 0, punishing: this.punishing, next: Math.max(0, this.nextArt - this.t) };
  }
}
