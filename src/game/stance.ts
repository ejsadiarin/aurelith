/**
 * Resting and fighting stance (#95): whether the weapon is put away or in the
 * hand, and how far between. Pure: the rigs read `weapon`, `reach` and `drawn`
 * (`visuals/hero/WeaponCarry`); nothing here ever holds gameplay back.
 */
export type StanceState = 'rest' | 'drawing' | 'ready' | 'sheathing';
export type StanceForce = 'rest' | 'ready' | null;

export const STANCE = {
  /** Seconds the weapon stays out after the last fight. */
  linger: 6,
  draw: 0.25,
  sheathe: 0.7,
  /** Longest a draw takes under an action: it is in the hand before the release. */
  quick: 0.1,
  /** A katana goes home along its scabbard, and comes out of it: that takes its time. */
  katana: { draw: 0.5, sheathe: 1.35 },
} as const;

/** Arts that move the body only: they don't bring the weapon out. */
const EVADES: ReadonlySet<string> = new Set(['blink', 'roll', 'dash_low', 'dash_guard', 'vault']);

/** Whether this action needs the weapon in the hand. */
export const needsWeapon = (action: string): boolean => !EVADES.has(action);

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export class Stance {
  /** 0 = put away, 1 = drawn: the progress of a calm draw or sheathe. */
  drawn = 1;
  /** 0 = the weapon is in its rest place, 1 = in the hand. */
  weapon = 1;
  /** 0..1 how far the hand has gone to the weapon's rest place. */
  reach = 0;
  /** 0..1 how far the weapon has come out, once the hand has it. */
  out = 1;
  state: StanceState = 'ready';
  /** Seconds of a calm draw and sheathe with the weapon in use. */
  pace: { readonly draw: number; readonly sheathe: number } = STANCE;
  private force_: StanceForce = null;
  /** Seconds since the last fight. */
  private quiet = 0;
  /** Drawn by hand: stays out until put away or a fight takes over. */
  private held = false;
  /** Put away by hand with a fight about: stays so until the weapon is used, the hero is struck, or the fight is over. */
  private away = false;
  /** Take the wanted stance at once on the next update. */
  private fresh = false;
  /** Seconds of the running quick draw; 0 = none. */
  private quick = 0;

  /** #176: seconds a change of weapons takes (0 = none), and how far it is. */
  private changing = 0;
  private changed = 0;

  /** On its way in or out, and in no hurry. */
  get calm(): boolean {
    return this.quick === 0 && this.changing === 0 && this.drawn > 0 && this.drawn < 1;
  }

  get forced(): StanceForce {
    return this.force_;
  }

  /** The body carries itself relaxed. */
  get relaxed(): boolean {
    return this.quick === 0 && this.changing === 0 && this.drawn < 0.5;
  }

  /** New journey, respawn, teleport: whatever is wanted next is simply so. */
  reset(): void {
    this.quiet = Infinity;
    this.held = this.away = false;
    this.fresh = true;
    this.quick = 0;
  }

  /** Hold one stance (`null`: back to the rules). `snap` skips the draw or sheathe. */
  force(stance: StanceForce, snap = false): void {
    this.force_ = stance;
    this.quick = 0;
    if (snap && stance) this.snap(stance === 'ready');
  }

  /** An attack, cast or charge starts: in the hand within `release` seconds. */
  act(release: number): void {
    this.force_ = null;
    this.quiet = 0;
    this.held = this.away = false;
    this.fresh = false;
    if (this.weapon >= 1 && this.reach <= 0) {
      this.drawn = this.out = 1;
      this.state = 'ready';
      return;
    }
    const seconds = Math.min(STANCE.quick, release * 0.7);
    this.changing = 0;
    if (seconds < 0.01) this.snap(true);
    else {
      this.quick = this.quick > 0 ? Math.min(this.quick, seconds) : seconds;
      this.state = 'drawing';
    }
  }

  /** A blow landed on the hero: up comes the weapon. */
  struck(): void {
    this.away = false;
    this.quiet = 0;
  }

  /** #160: another weapon is taken up: it starts from its own rest place. */
  swap(seconds: number): void {
    this.snap(false);
    this.act(seconds);
    // The whole way, only faster: hand to the hilt, out, and up.
    this.quick = 0;
    this.drawn = 1;
    this.changing = seconds;
    this.changed = 0;
  }

  /** The draw / put away key: always answers, also with enemies about. */
  toggle(): void {
    const out = this.state === 'ready' || this.state === 'drawing';
    this.force_ = null;
    this.away = out;
    this.held = !out;
    this.quiet = STANCE.linger;
    this.quick = 0;
  }

  /** #207: empty hands for a gesture; put away as by the key. */
  putAway(): void {
    if (this.state === 'ready' || this.state === 'drawing') this.toggle();
  }

  /** `engaged`: a fight is about. `busy`: the weapon is in use this moment. */
  update(dt: number, engaged: boolean, busy = false): void {
    if (engaged || busy) {
      if (!this.away) this.quiet = 0;
      this.held = false;
    } else {
      this.away = false;
      this.quiet += dt;
    }
    const calm = !this.away && (engaged || this.held || this.quiet < STANCE.linger);
    const want = this.force_ ? this.force_ === 'ready' : busy || calm;
    if (this.fresh) {
      this.fresh = false;
      this.snap(want);
      return;
    }
    if (this.changing > 0) {
      const p = (this.changed += dt / this.changing);
      this.reach = smooth(p < 0.3 ? p / 0.3 : (1 - p) / 0.7);
      this.weapon = smooth((p - 0.26) / 0.1);
      this.out = smooth((p - 0.3) / 0.4);
      if (p >= 0.999) this.snap(true);
      return;
    }
    if (this.quick > 0) {
      const step = dt / this.quick + 1e-6;
      this.weapon = Math.min(1, this.weapon + step);
      this.reach = Math.max(0, this.reach - step);
      this.out = Math.min(1, this.out + step);
      if (this.weapon >= 1 && this.reach <= 0) this.snap(true);
      return;
    }
    const before = this.drawn;
    this.drawn = want ? Math.min(1, before + dt / this.pace.draw) : Math.max(0, before - dt / this.pace.sheathe);
    this.state = this.drawn >= 1 ? 'ready' : this.drawn <= 0 ? 'rest' : want ? 'drawing' : 'sheathing';
    if (this.drawn === before) return;
    // The hand goes to the weapon, takes it half way through, and brings it out.
    const p = this.drawn;
    this.reach = smooth(p < 0.5 ? p / 0.45 : (1 - p) / 0.5);
    this.weapon = smooth((p - 0.42) / 0.16);
    this.out = smooth((p - 0.5) / 0.3);
  }

  private snap(ready: boolean): void {
    this.quick = this.changing = 0;
    this.drawn = this.weapon = this.out = ready ? 1 : 0;
    this.reach = 0;
    this.state = ready ? 'ready' : 'rest';
  }
}
