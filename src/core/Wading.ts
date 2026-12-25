import * as THREE from 'three';
import type { World } from '../world/World';
import type { Matter } from '../visuals/vfx/matter/Matter';
import { waterField } from '../world/anime/WaterField';
import { MOOD } from '../world/anime/moods';
import { seaHeight, surfAt } from '../world/anime/swash';
import { coastZ, inland } from '../world/atlas';

/** Others that stir the water: nearest first, no more than this. */
const OTHERS = 9;
const NEAR = 15;
/** Seconds until dry clothes; the skin and hair with them. */
const DRY = 20;

export interface WaderState {
  /** Horizontal speed, m/s. */
  speed: number;
  /** m/s, negative falling. */
  fall: number;
  grounded: boolean;
  swimming: boolean;
  /** 0…1 under in a dive. */
  under: number;
  visible: boolean;
}

export interface WetBody {
  /** Up to this height over the feet the body is wet, m. */
  height: number;
  /** 0…1. */
  amount: number;
}

/**
 * Being in the water (#153): what the hero, the Hollow and the animals do to
 * it (`waterField`), the splashes, their sounds, and how wet the hero is.
 */
export class Wading {
  /** How deep the hero stands in the water, m; 0 when dry. */
  depth = 0;
  /** The surface at the hero; -Infinity on dry land. */
  level = -Infinity;
  readonly wet: WetBody = { height: 0, amount: 0 };
  private wasIn = false;
  private swam = false;
  private spray = 0;
  private thrown = 0;
  private stroke = 0;

  constructor(
    private readonly world: World,
    private readonly matter: Matter,
    private readonly cue: (id: string, at: THREE.Vector3, gain: number) => void,
  ) {}

  reset(): void {
    this.wasIn = this.swam = false;
    this.depth = 0;
    this.wet.amount = 0;
  }

  /** Something falls in: a crown of water, a ring, foam. `force` 0…1. */
  splash(x: number, z: number, level: number, force: number, dx = 0, dz = 0): void {
    waterField.follow(this.at.x, this.at.z, level);
    waterField.strike(x, z, 0.35 + 0.45 * force, 0.16 + 0.42 * force, 0.7 + 0.6 * force);
    const water = this.matter;
    const n = Math.round(50 + 330 * force);
    water.water.spray(x, level + 0.05, z, n, { speed: 2 + 3.6 * force, spread: 0.72, size: 0.026 + 0.018 * force, dx: dx * 0.4, dy: 1, dz: dz * 0.4, radius: 0.22 + 0.3 * force, torn: true, floor: level - 0.12 });
    if (force > 0.35) water.spume(x, level, z, 0.55 + 0.75 * force);
  }

  private readonly at = new THREE.Vector3();

  update(dt: number, feet: THREE.Vector3, hero: WaderState): void {
    this.at.copy(feet);
    const level = this.world.waterTop(feet.x, feet.z);
    this.level = level;
    const ground = this.world.heightAt(feet.x, feet.z);
    const here = level > ground + 0.02 && feet.y < level && this.world.groundAt(feet.x, feet.z, feet.y) < level + 0.05;
    this.depth = here ? level - feet.y : 0;
    const near = this.world.nearWater(feet.x, feet.z);
    if (near > -Infinity) waterField.follow(feet.x, feet.z, near);
    const [sin, cos] = [Math.sin(this.heading(feet)), Math.cos(this.heading(feet))];
    if (here && !this.wasIn) {
      // In it: with a step, a run or a fall.
      const force = THREE.MathUtils.clamp(Math.max(0, -hero.fall - 2) * 0.09 + hero.speed * 0.028 * Math.min(1, this.depth * 3), 0.06, 1);
      if (this.depth > 0.04) {
        this.splash(feet.x, feet.z, level, force, sin, cos);
        this.cue(force > 0.4 ? 'water:plunge' : 'water:splash', feet, 0.5 + force * 0.7);
      }
    } else if (!here && this.wasIn && !hero.grounded) {
      this.splash(feet.x, feet.z, Math.max(level, feet.y - 0.2), 0.3, sin, cos);
      this.cue('water:splash', feet, 0.7);
    } else if (here && hero.swimming !== this.swam && this.depth > 0.5) {
      // A leap from deep water never quite clears it, yet it breaks the surface twice.
      const up = !hero.swimming && !hero.grounded;
      if (up || hero.fall < -1.5) {
        this.splash(feet.x, feet.z, level, up ? 0.32 : THREE.MathUtils.clamp(-hero.fall * 0.09, 0.3, 1), sin, cos);
        this.cue('water:splash', feet, up ? 0.6 : 0.8);
      }
    }
    this.swam = hero.swimming;
    // The very edge of the run-up is not in it yet.
    this.wasIn = here && (this.wasIn || this.depth > 0.04);
    if (here && hero.visible) {
      const deep = Math.min(1, this.depth / 0.9);
      const pace = Math.min(1, hero.speed / 6);
      // Legs cut the water; a body to the waist shoves it; a swimmer lies along it.
      const lies = hero.swimming ? 0.95 * Math.min(1, hero.speed / 1.5) : 0;
      const r = hero.swimming ? 0.36 : 0.26 + 0.24 * deep;
      const push = (hero.swimming ? 0.014 : 0.006 + 0.016 * deep) * (1 - 0.8 * hero.under);
      const foam = (0.05 + 0.5 * pace) * (0.35 + 0.65 * deep) * (1 - 0.7 * hero.under);
      // A swimmer's trail starts at the kicking feet, thicker with every kick.
      waterField.body(0, feet.x - sin * lies, feet.z - cos * lies, r, push, hero.speed > 0.4 ? foam * (hero.swimming ? 0.3 + 0.3 * (1 - this.stroke) : 0.27) : 0.01);
      if (hero.swimming) this.swimStrokes(dt, feet, level, hero, sin, cos);
      else if (hero.speed > 1.5 && hero.grounded) {
        // Shins throw it forward and to the sides.
        this.spray -= dt * hero.speed;
        if (this.spray <= 0) {
          this.spray = 0.85;
          const side = Math.random() < 0.5 ? 1 : -1;
          this.matter.water.spray(feet.x + sin * 0.3 + cos * 0.14 * side, level + 0.03, feet.z + cos * 0.3 - sin * 0.14 * side, Math.round(8 + 18 * pace * (0.5 + 0.5 * deep)), {
            speed: 1.4 + hero.speed * 0.3, spread: 0.55, size: 0.03, dx: sin * 0.75 + cos * 0.55 * side, dy: 0.75, dz: cos * 0.75 - sin * 0.55 * side, radius: 0.13, torn: true, floor: level - 0.1,
          });
        }
      }
    }
    this.soak(dt, here, hero);
    if (near > -Infinity) this.others(feet);
    this.surf(dt, feet);
    waterField.update(dt);
  }

  /** A foot comes down in it. */
  step(foot: THREE.Vector3, speed: number): boolean {
    if (this.depth <= 0.02) return false;
    waterField.strike(foot.x, foot.z, 0.2, 0.045 + 0.02 * Math.min(1, speed / 5), 0.14 + 0.05 * speed);
    return true;
  }

  private last = { x: 0, z: 0, heading: 0 };

  private heading(feet: THREE.Vector3): number {
    const { last } = this;
    const [dx, dz] = [feet.x - last.x, feet.z - last.z];
    if (dx * dx + dz * dz > 0.0004) {
      last.heading = Math.atan2(dx, dz);
      last.x = feet.x;
      last.z = feet.z;
    }
    return last.heading;
  }

  /** Hands that reach in, feet that kick: rings beside and foam behind. */
  private swimStrokes(dt: number, feet: THREE.Vector3, level: number, hero: WaderState, sin: number, cos: number): void {
    this.stroke += dt * (0.75 + hero.speed * 0.32);
    if (this.stroke < 1) return;
    this.stroke = 0;
    if (hero.under > 0.3) return;
    if (hero.speed < 0.6) {
      waterField.strike(feet.x + sin * 0.25, feet.z + cos * 0.25, 0.5, 0.05, 0.05);
      return;
    }
    this.cue('water:stroke', feet, 0.45 + hero.speed * 0.09);
    const back = 1;
    waterField.strike(feet.x - sin * back, feet.z - cos * back, 0.3, 0.08, 0.16);
    this.matter.water.spray(feet.x - sin * back, level, feet.z - cos * back, Math.round(12 + hero.speed * 6), { speed: 1.5 + hero.speed * 0.3, spread: 0.7, size: 0.03, dx: -sin * 0.35, dy: 1, dz: -cos * 0.35, radius: 0.18, torn: true, floor: level - 0.1 });
  }

  /** What has been under is wet, and dries from then on. */
  private soak(dt: number, here: boolean, hero: WaderState): void {
    const { wet } = this;
    const up = here ? (hero.swimming ? 1.9 : this.depth + 0.08 + 0.05 * Math.min(4, hero.speed)) : 0;
    if (up > 0.03) {
      if (up >= wet.height * 0.999 || wet.amount < 0.05) {
        wet.height = Math.max(up, wet.amount > 0.05 ? wet.height : 0);
        wet.amount = Math.min(1, wet.amount + dt * 5);
      }
      // Standing in it keeps that much wet; what is above dries on.
      if (up < wet.height) wet.height += (up - wet.height) * Math.min(1, dt / DRY) * 0.4;
      else return;
      wet.amount = Math.max(wet.amount - dt / (DRY * 2.5), 0.75);
      return;
    }
    wet.amount = Math.max(0, wet.amount - dt / DRY);
  }

  /** Where the lip of a curling wave comes down, water is thrown up again. */
  private surf(dt: number, feet: THREE.Vector3): void {
    if (feet.z < 400 || inland(feet.x, feet.z) > 24 || inland(feet.x, feet.z) < -40) return;
    this.thrown += dt * 70;
    while (this.thrown >= 1) {
      this.thrown--;
      const x = feet.x + (Math.random() - 0.5) * 50;
      const wave = surfAt(x, MOOD[26]);
      if (wave.curl < 0.5 || wave.stage < 0.6 || wave.stage > 1.35) continue;
      let z = coastZ(x) + wave.crest;
      for (let i = 0; i < 3; i++) z += wave.crest + inland(x, z);
      const level = seaHeight(x, wave.crest - 3.4, MOOD[26]);
      this.matter.water.spray(x, level + 0.2, z - 1.7, 5, { speed: 2.6, spread: 0.7, size: 0.04, dy: 1, dz: -0.45, radius: 0.45, torn: true, floor: level - 0.1 });
    }
  }

  private others(feet: THREE.Vector3): void {
    let n = 0;
    for (const p of this.world.stirrers()) {
      if (n >= OTHERS) break;
      if (Math.abs(p.x - feet.x) > NEAR || Math.abs(p.z - feet.z) > NEAR) continue;
      const level = this.world.waterTop(p.x, p.z);
      if (level === -Infinity || p.y > level + 0.1 || p.y < level - 3) continue;
      const deep = Math.min(1, (level - p.y) / 0.9);
      if (deep < 0.03) continue;
      waterField.body(1 + n, p.x, p.z, 0.3 + 0.2 * deep, 0.006 + 0.014 * deep, 0.04 + 0.05 * deep);
      n++;
    }
  }
}
