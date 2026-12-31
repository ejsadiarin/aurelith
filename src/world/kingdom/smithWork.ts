import { REST } from './smithTalk';

/**
 * Borin's day at his forge (#285), pure: where he stands, what his hands do, when the hammer lands. Metres in his shop's own space
 * (`cd-shop-smith`: x along its front, +z out into the street, y = 0 the pavement).
 */
export const FORGE = {
  /** The forge's floor, and the anvil's top: made for somebody tall. */
  floor: 0.34,
  top: 1.566,
  anvil: { x: -4.35, z: -2.2, turn: (24 * Math.PI) / 180 },
  /** What he stands on to reach it. */
  block: 0.54,
  /** How far behind the anvil's middle he stands. */
  back: 0.56,
  tub: { x: -5.62, z: -2.95, high: 0.84 },
  keg: { x: -1.75, z: -1.75, high: 0.46 },
} as const;

type Spot = 'anvil' | 'fire' | 'keg';
export type Act = 'strike' | 'wipe' | 'quench' | 'heat' | 'rest';
const { sin, cos, hypot, atan2 } = Math;
const ANVIL = { x: FORGE.anvil.x - FORGE.back * sin(FORGE.anvil.turn), z: FORGE.anvil.z - FORGE.back * cos(FORGE.anvil.turn), yaw: FORGE.anvil.turn };
export const SPOTS: Readonly<Record<Spot, { x: number; z: number; yaw: number }>> = {
  anvil: ANVIL,
  fire: { x: -2.75, z: -3.95, yaw: Math.PI },
  keg: { x: FORGE.keg.x, z: FORGE.keg.z, yaw: -0.25 },
};
/** Between the anvil and everywhere else he goes round its end. */
const VIA = { x: -3.55, z: -3.25 };

/** One blow: seconds, and when in it the hammer meets the steel. */
export const BLOW = { every: 1.15, lands: 0.78 } as const;
export const ROUND: ReadonlyArray<{ at: Spot; act: Act; seconds: number }> = [
  { at: 'anvil', act: 'strike', seconds: 9 * BLOW.every },
  { at: 'anvil', act: 'wipe', seconds: 3.6 },
  { at: 'anvil', act: 'strike', seconds: 7 * BLOW.every },
  { at: 'anvil', act: 'quench', seconds: 4.2 },
  { at: 'fire', act: 'heat', seconds: 7.5 },
];
const PACE = 0.85;

/** 0 the hammer up behind the shoulder … 1 on the steel, `t` seconds into a blow. */
export function swingOf(t: number): number {
  const { lands, every } = BLOW;
  if (t < 0.5) return 1 - (1 - (1 - t / 0.5) ** 2.2) ** 1.4;
  if (t < 0.6) return 0;
  if (t < lands) return ((t - 0.6) / (lands - 0.6)) ** 2.4;
  // It jumps a little off the steel and lies still for a breath.
  return 1 - 0.13 * sin(Math.PI * Math.min(1, (t - lands) / (every - lands)));
}

/** How high the ground is under him: his block before the anvil, else the floor. */
export function standsAt(x: number, z: number): number {
  const d = hypot(x - ANVIL.x, z - ANVIL.z);
  const k = Math.min(1, Math.max(0, (0.95 - d) / 0.5));
  return FORGE.floor + FORGE.block * k * k * (3 - 2 * k);
}

/** Off work: from dusk until the morning bell. */
export const resting = (hour: number): boolean => hour >= REST.from || hour < REST.to;

/** The round he goes. `update` tells whether the hammer has just landed. */
export class SmithRound {
  x = ANVIL.x;
  z = ANVIL.z;
  yaw = ANVIL.yaw;
  walks = false;
  /** Seconds into what he does now. */
  t = 0;
  /** How hot the iron is, 0 … 1. */
  heat = 1;
  private i = 0;
  private late = false;
  private readonly way: Array<{ x: number; z: number }> = [];

  get act(): Act {
    return this.late ? 'rest' : ROUND[this.i].act;
  }

  get at(): Spot {
    return this.late ? 'keg' : ROUND[this.i].at;
  }

  /** For pictures: at once to this part of the round. */
  jump(act: Act, t = 0): void {
    this.late = act === 'rest';
    this.i = Math.max(0, ROUND.findIndex((r) => r.act === act));
    const { x, z, yaw } = SPOTS[this.at];
    Object.assign(this, { x, z, yaw, t, walks: false });
    this.way.length = 0;
  }

  /** `held`: somebody talks to him; the blow that has begun is still struck. */
  update(dt: number, hour: number, held: boolean): boolean {
    const striking = this.act === 'strike' && !this.walks;
    if (!held && !this.walks && this.late !== resting(hour) && (!striking || this.t % BLOW.every < 0.1)) {
      this.late = resting(hour);
      if (!this.late) this.i = 0;
      this.go();
    }
    if (this.walks) return held ? false : this.step(dt);
    if (held && (!striking || this.t % BLOW.every > BLOW.lands + 0.2 || this.t % BLOW.every < 0.12)) return false;
    const was = this.t;
    this.t += dt;
    if (this.act === 'heat') this.heat = Math.min(1, this.heat + dt / 5.5);
    else if (this.act === 'strike') this.heat = Math.max(0.42, this.heat - dt / 34);
    else if (this.act === 'quench' && this.t > 0.9) this.heat = Math.max(0, this.heat - dt / 1.1);
    if (!this.late && this.t >= ROUND[this.i].seconds) {
      const from = this.at;
      this.i = (this.i + 1) % ROUND.length;
      this.t = 0;
      if (this.at !== from) this.go();
      return false;
    }
    const blow = (s: number): number => Math.floor((s - BLOW.lands) / BLOW.every);
    return striking && blow(this.t) > blow(was);
  }

  private go(): void {
    this.t = 0;
    this.walks = true;
    this.way.length = 0;
    this.way.push(VIA, SPOTS[this.at]);
  }

  private step(dt: number): boolean {
    let left = PACE * dt;
    while (left > 0 && this.way.length > 0) {
      const [dx, dz] = [this.way[0].x - this.x, this.way[0].z - this.z];
      const d = hypot(dx, dz);
      const by = Math.min(d, left);
      if (d > 1e-4) {
        this.x += (dx / d) * by;
        this.z += (dz / d) * by;
        this.yaw = atan2(dx, dz);
      }
      left -= by;
      if (d - by < 1e-4) this.way.shift();
      else break;
    }
    if (this.way.length === 0) {
      this.walks = false;
      this.yaw = SPOTS[this.at].yaw;
    }
    return false;
  }
}
