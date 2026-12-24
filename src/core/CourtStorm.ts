/**
 * The storm over the Hollow Court (#152). A strike is seen, the whole sky
 * answers it, and its thunder comes after, later the farther off it fell. It
 * keeps its own clock, so it goes on while the fight's clock stands still.
 */
export interface StormHooks {
  /** `y`: where it ends, when that is not the ground. */
  bolt(x: number, z: number, power: number, y?: number): void;
  /** How brightly the sky lights up (0–1). */
  flash(amount: number): void;
  thunder(x: number, z: number, near: boolean): void;
  rand(): number;
}

interface Strike {
  wait: number;
  x: number;
  z: number;
  power: number;
  y?: number;
  struck: boolean;
}

/** Seconds between strikes, least and most, by the phase of the fight. */
const EVERY: ReadonlyArray<readonly [number, number]> = [[0, 0], [7, 12], [4.5, 8], [2.6, 5]];
/** Metres its thunder runs in a second: quicker than in the world, so eye and ear still go together. */
const SOUND = 170;
const NEAR = 62;
/** Seconds between the leader and the second light of a strike. */
const AGAIN = 0.11;
/** Strikes this close together (s) roll as one. */
const ONE = 0.28;

export class CourtStorm {
  private readonly strikes: Strike[] = [];
  private next = 5;
  private again = 0;
  private rolled = 0;

  constructor(private readonly at: { readonly x: number; readonly z: number }, private readonly hooks: StormHooks) {}

  /** One strike, `wait` seconds from now. */
  strike(x: number, z: number, power: number, wait = 0, y?: number): void {
    this.strikes.push({ wait, x, z, power, y, struck: false });
  }

  /** `phase` 0: none of its own; what is on its way still arrives. */
  update(dt: number, phase: number, ear: { readonly x: number; readonly z: number }): void {
    if (this.again > 0 && (this.again -= dt) <= 0) this.hooks.flash(0.45);
    this.rolled -= dt;
    const [least, most] = EVERY[phase] ?? EVERY[0];
    if (most > 0 && (this.next -= dt) <= 0) {
      this.next = least + (most - least) * this.hooks.rand();
      // Beyond the columns, mostly behind the black sun, where one looks.
      const a = Math.PI + (this.hooks.rand() - 0.5) * 4.2;
      const r = 74 + 46 * this.hooks.rand();
      this.strike(this.at.x + Math.sin(a) * r, this.at.z + Math.cos(a) * r, 0.7 + 0.3 * this.hooks.rand());
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      if ((s.wait -= dt) > 0) continue;
      const d = Math.hypot(s.x - ear.x, s.z - ear.z);
      if (!s.struck) {
        s.struck = true;
        this.hooks.bolt(s.x, s.z, s.power, s.y);
        this.hooks.flash(s.power);
        this.again = AGAIN;
        s.wait = d / SOUND;
        continue;
      }
      if (this.rolled <= 0) {
        this.rolled = ONE;
        this.hooks.thunder(s.x, s.z, d < NEAR);
      }
      this.strikes.splice(i, 1);
    }
  }

  clear(): void {
    this.strikes.length = 0;
    this.next = 5;
    this.again = 0;
  }
}
