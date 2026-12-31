/**
 * #283: what a slope does to a stride. The clips are made for the flat; uphill one takes shorter steps, more of them, lands
 * with the foot nearer under the body, leans in and works the arms; downhill the steps are short and braking and the body
 * stays back over them. Here are the numbers (pure) and the sense for the ground: its fall in x and z, on springs, so a
 * stride never jumps from one slope to the next, and how much of it is steps rather than a slope.
 */
import * as THREE from 'three';
import { clamp, damp } from '../characters/ProceduralKit';

type Ground = (x: number, z: number) => number;

/** Metres from the body the ground is felt at; the steepest slope a stride answers to (rise over run). */
const FEEL = 0.42;
const STEEPEST = 0.75;

/** How long a step is on a rise of `grade` (rise over run along the way; below 0 downhill), as a share of the one on the flat. */
export function strideOn(grade: number): number {
  const g = clamp(grade, -STEEPEST, STEEPEST);
  return g > 0 ? 1 - 0.27 * Math.tanh(g * 2.6) : 1 - 0.17 * Math.tanh(-g * 2.6);
}

/** How much nearer together feet stand on a slope, along its fall. */
export function stanceOn(steep: number): number {
  return 1 - clamp(steep * 0.55, 0, 0.35);
}

/** The trunk's own lean over the legs (radians, + ahead); the whole body leans a little besides (`PlayerController`). */
export function leanOn(grade: number): number {
  const a = Math.atan(clamp(grade, -STEEPEST, STEEPEST));
  return a > 0 ? a * 0.32 : a * 0.34;
}

export class SlopeGait {
  /** Rise of the ground per metre in world x and z. */
  readonly fall = new THREE.Vector2();
  /** 0 a slope … 1 steps: feet stay level on them. */
  stepped = 0;
  /** Rise along the way one goes, and the share of a flat stride taken there. */
  grade = 0;
  stride = 1;
  /** Height of the ground under the body. */
  here = 0;
  private known = false;

  /** `wayX`, `wayZ`: unit direction of travel in the world. */
  update(dt: number, ground: Ground, x: number, z: number, wayX: number, wayZ: number, moving: boolean): void {
    const here = (this.here = ground(x, z));
    const [e, w, s, n] = [ground(x + FEEL, z), ground(x - FEEL, z), ground(x, z + FEEL), ground(x, z - FEEL)];
    const gx = this.along(w, here, e);
    const gz = this.along(n, here, s);
    if (!this.known) {
      this.fall.set(gx, gz);
      this.known = true;
    }
    // Quicker than a step takes, slower than the edge of a kerb.
    this.fall.x = damp(this.fall.x, gx, 9, dt);
    this.fall.y = damp(this.fall.y, gz, 9, dt);
    // On a slope the ground here lies on the line between its neighbours; on steps it does not.
    const rough = Math.max(Math.abs((e + w) / 2 - here), Math.abs((s + n) / 2 - here));
    this.stepped = damp(this.stepped, clamp((rough - 0.02) / 0.04, 0, 1), rough > 0.04 ? 14 : 2.5, dt);
    this.grade = damp(this.grade, moving ? this.fall.x * wayX + this.fall.y * wayZ : 0, 9, dt);
    this.stride = strideOn(this.grade);
  }

  forget(): void {
    this.known = false;
    this.grade = this.stepped = 0;
    this.stride = 1;
    this.fall.set(0, 0);
  }

  /** The rise through three heights; a wall or a drop on one side is none. */
  private along(a: number, here: number, b: number): number {
    const back = (here - a) / FEEL;
    const on = (b - here) / FEEL;
    const wall = 1.6;
    if (Math.abs(back) > wall && Math.abs(on) > wall) return 0;
    if (Math.abs(back) > wall) return clamp(on, -STEEPEST, STEEPEST);
    if (Math.abs(on) > wall) return clamp(back, -STEEPEST, STEEPEST);
    return clamp((back + on) / 2, -STEEPEST, STEEPEST);
  }
}
