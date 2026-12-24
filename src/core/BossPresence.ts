import { RISE_AT } from '../visuals/boss/moves';
import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import { STRINGS } from '../ui/strings';
import { hudFx } from '../ui/HudFx';
import { smoothstep } from './GameSupport';

/**
 * Seconds: the wide look with its line of legend, the rising (`raise`: when the
 * sword stands at the sky, from its start), its face and its name, the way back.
 * The body's own clock is `RISE_AT` in visuals/boss/moves.
 */
export const ARRIVAL = { legend: 3.1, rise: 11.4, raise: RISE_AT.sky - 3.1, name: 2.4, back: 1 } as const;
const NAMED = ARRIVAL.legend + ARRIVAL.rise;
const BACK = NAMED + ARRIVAL.name;
export const ARRIVAL_LENGTH = BACK + ARRIVAL.back;
export type ArrivalBeat = 'air' | 'far' | 'breath' | 'wake' | 'neck' | 'growl' | 'gather' | 'strain' | 'step' | 'spine' | 'draw' | 'turn' | 'lift' | 'roar' | 'lower';
/** What is heard and felt, on the body's clock. `draw` and `turn` begin early: their own peaks fall on `free` and `sky`. */
export const BEATS: ReadonlyArray<readonly [at: number, beat: ArrivalBeat]> = [
  [0.05, 'air'], [1.1, 'far'], [2.0, 'breath'], [RISE_AT.wake - 0.1, 'wake'], [4.15, 'neck'], [4.85, 'growl'], [5.8, 'gather'], [6.3, 'strain'],
  [7.55, 'step'], [8.3, 'spine'], [RISE_AT.stand - 0.1, 'step'], [RISE_AT.free - 1.75, 'draw'], [RISE_AT.sky - 1.5, 'turn'], [RISE_AT.free + 0.05, 'lift'],
  [RISE_AT.sky + 0.35, 'roar'], [13.9, 'neck'], [15.4, 'breath'], [RISE_AT.down + 0.15, 'lower'],
];

/**
 * One look of the camera, in the Warden's own space (m: its left, up, ahead),
 * from its first moment to its last; every cut falls on a movement.
 */
interface Shot {
  from: number;
  eye: readonly [number, number, number, number, number, number];
  look: readonly [number, number, number, number, number, number];
  fov: number;
}
const SHOTS: readonly Shot[] = [
  // Its bowed head and the claw on the stones, as the coals catch.
  { from: ARRIVAL.legend, eye: [3.4, 1.0, 8.6, 2.5, 1.5, 7.7], look: [0.5, 3.0, 1.2, 0.2, 3.7, 1.2], fov: 40 },
  // From the side: all of its height, as it hauls itself up.
  { from: 5.75, eye: [-13.5, 1.0, 8.0, -12.0, 1.7, 9.6], look: [0, 3.0, 0.9, 0, 4.9, 0.8], fov: 44 },
  // The sword in the floor, until it is out.
  { from: 9.6, eye: [-3.9, 0.7, 7.9, -3.4, 1.0, 7.4], look: [-0.4, 1.5, 2.5, -0.7, 2.5, 2.2], fov: 46 },
  // From its feet, up and up, after the point.
  { from: RISE_AT.free + 0.1, eye: [2.4, 0.7, 11.5, 3.6, 0.7, 21], look: [-0.8, 4.4, 0.5, -0.6, 8.9, 0], fov: 57 },
];
/** The day before the sword goes up: only a shade is on it. */
const HUSH = 0.16;
/** How much of the valley's light each phase takes (0–1). */
const DREAD = [0, 0.4, 0.5, 0.62] as const;
const ASH = 26;
/** The look at the hero's heels, and the one at its face. */
const FOV = { heels: 50, face: 38 } as const;

const _boss = new THREE.Vector3();
const _to = new THREE.Vector3();
const _side = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _look = new THREE.Vector3();

export interface PresenceHooks {
  /** Take light out of the world and redden what is left. */
  dread: (amount: number) => void;
  ground: (x: number, z: number) => number;
  /** The sky of the Court; `now`: without a passage. */
  sky: (amount: number, now?: boolean) => void;
  /** The blow under the name, and under each new phase. */
  strike: (arriving: boolean) => void;
  /** The greatsword stands overhead: the sky answers. */
  raise: () => void;
  /** The sounds and shocks of its rising. */
  beat: (id: ArrivalBeat) => void;
  /** Nothing plays but the wind: the song is held back for the sword. */
  hush: () => void;
  /** The music of a phase; 0 ends it. */
  music: (phase: number) => void;
}

/**
 * What a legend does to a place (#152): the arrival (letterbox, low camera, one
 * line of its story, its name), the dusk that deepens with every phase, ash and
 * a red pulse at the edges, and the sun coming back when it falls.
 */
export class BossPresence {
  private readonly root: HTMLElement;
  /** Under the HUD, over the picture: drains the colour and closes the edges. */
  private readonly dusk: HTMLElement;
  private readonly line: HTMLElement;
  private readonly name: HTMLElement;
  private readonly epithet: HTMLElement;
  private time = -1;
  private named = false;
  private raised = false;
  private level = 0;
  private phase = 0;
  private fov = 60;
  private fallenTimer = 0;
  private shiftTimer = 0;

  constructor(private readonly hooks: PresenceHooks) {
    const root = document.createElement('div');
    root.className = 'boss-presence';
    root.setAttribute('aria-live', 'polite');
    let ash = '';
    for (let i = 0; i < ASH; i++) {
      // Fixed scatter: decoration never draws on the game's seeded numbers.
      const at = (i * 61.8) % 100;
      ash += `<i style="left:${at.toFixed(1)}%;--d:${(7 + ((i * 3.7) % 7)).toFixed(1)}s;--w:${(-(i * 1.9) % 13).toFixed(1)}s;--s:${(2 + (i % 4)).toFixed(0)}px;--x:${(((i * 47) % 160) - 80).toFixed(0)}px"></i>`;
    }
    root.innerHTML = `<div class="bp-black"></div><div class="bp-pulse"></div><div class="bp-ash" aria-hidden="true">${ash}</div>
      <div class="bp-bar is-top"></div><div class="bp-bar is-low"></div>
      <p class="bp-line"></p>
      <div class="bp-title"><p class="bp-epithet"></p><h2 class="bp-name"></h2><span class="bp-rule"></span></div>`;
    document.body.appendChild(root);
    this.dusk = document.createElement('div');
    this.dusk.className = 'boss-dusk hidden';
    this.dusk.innerHTML = '<i></i><b></b>';
    document.body.appendChild(this.dusk);
    this.root = root;
    this.line = root.querySelector<HTMLElement>('.bp-line')!;
    this.name = root.querySelector<HTMLElement>('.bp-name')!;
    this.epithet = root.querySelector<HTMLElement>('.bp-epithet')!;
  }

  get arriving(): boolean {
    return this.time >= 0;
  }

  get state(): { arriving: boolean; time: number; dread: number; phase: number } {
    return { arriving: this.arriving, time: this.time, dread: this.level, phase: this.phase };
  }

  /** `fov`: the player's own, given back at the end. */
  begin(fov: number): void {
    this.fov = fov;
    const legend = STRINGS.boss.warden;
    this.time = 0;
    this.named = this.raised = false;
    this.phase = 1;
    this.hooks.sky(0.62, true);
    this.hooks.hush();
    this.line.textContent = legend.line;
    this.write(legend.epithet, legend.name);
    this.root.classList.remove('is-named', 'is-fallen', 'is-shifting', 'is-coming');
    this.root.classList.add('is-arriving', 'is-coming');
    document.body.classList.add('boss-arriving');
    window.addEventListener('keydown', this.skip, true);
    window.addEventListener('pointerdown', this.skip, true);
  }

  /** Any key or click goes straight to the fight. */
  private readonly skip = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
    if (this.time > 0.6) this.time = Math.max(this.time, BACK);
  };

  /** Advance the arrival and put the camera where it belongs. True while it lasts. */
  arrive(dt: number, camera: THREE.PerspectiveCamera, lookAt: THREE.Vector3, hero: THREE.Vector3, boss: Enemy, follow: THREE.Vector3): boolean {
    const before = this.time;
    this.time += dt;
    const t = this.time;
    for (const [at, id] of BEATS) if (before < at && t >= at && t < BACK) this.hooks.beat(id);
    if (t >= ARRIVAL.legend + ARRIVAL.raise && !this.raised) {
      this.raised = true;
      this.hooks.sky(1);
      this.hooks.music(1);
      if (t < BACK) this.hooks.raise();
    }
    if (t >= NAMED && !this.named && t < BACK) {
      this.named = true;
      this.root.classList.add('is-named');
      this.hooks.strike(true);
      hudFx.focus(0.62);
    }
    const tall = boss.model.height;
    // The sky darkens as the sword goes up, before it breaks.
    if (before < RISE_AT.free && t >= RISE_AT.free && t < BACK) this.hooks.sky(0.8);
    _boss.copy(boss.pos);
    _to.subVectors(hero, _boss).setY(0).normalize();
    _side.set(_to.z, 0, -_to.x);
    let fov: number = t < ARRIVAL.legend ? FOV.heels : FOV.face;
    if (t < ARRIVAL.legend) {
      // At the hero's heels, small before it.
      const k = smoothstep(t / ARRIVAL.legend);
      _pos.copy(hero).addScaledVector(_to, 5 - k * 1.1).addScaledVector(_side, -1.2 + k * 0.3);
      _pos.y = Math.max(hero.y, this.hooks.ground(_pos.x, _pos.z)) + 0.55;
      _look.copy(_boss);
      _look.y += tall * (0.42 + 0.12 * k);
    } else if (t < NAMED) {
      let i = SHOTS.length - 1;
      while (i > 0 && t < SHOTS[i].from) i--;
      const shot = SHOTS[i];
      const end = SHOTS[i + 1]?.from ?? NAMED;
      const last = i === SHOTS.length - 1;
      // The last one is up with the sword; the others never quite come to rest.
      const u = last ? smoothstep((t - shot.from) / (RISE_AT.sky + 0.25 - shot.from)) * 0.94 + 0.06 * ((t - shot.from) / (end - shot.from)) : (t - shot.from) / (end - shot.from);
      const { eye, look } = shot;
      const jolt = t - RISE_AT.sky;
      const push = last && jolt > 0 ? 0.9 * Math.exp(-jolt * 4) : 0;
      this.put(_pos, eye[0] + (eye[3] - eye[0]) * u, eye[1] + (eye[4] - eye[1]) * u, eye[2] + (eye[5] - eye[2]) * u + push);
      this.put(_look, look[0] + (look[3] - look[0]) * u, look[1] + (look[4] - look[1]) * u, look[2] + (look[5] - look[2]) * u);
      _pos.y = Math.max(_pos.y, this.hooks.ground(_pos.x, _pos.z) + 0.45);
      fov = shot.fov;
    } else {
      // Its face.
      const k = Math.min(1, (t - NAMED) / ARRIVAL.name);
      _pos.copy(_boss).addScaledVector(_to, tall * 0.86 - k * 0.7).addScaledVector(_side, -1.9 + k * 0.6);
      _pos.y = _boss.y + tall * 0.62;
      _look.copy(_boss);
      _look.y += tall * 0.8;
    }
    this.act(boss, t);
    const back = smoothstep(Math.max(0, (t - BACK) / ARRIVAL.back));
    if (back > 0) {
      this.root.classList.remove('is-arriving', 'is-named');
      document.body.classList.remove('boss-arriving');
      _pos.lerp(follow, back);
      _look.lerp(_side.copy(hero).setY(hero.y + 1.55), back);
    }
    fov += (this.fov - fov) * back;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(_pos);
    lookAt.copy(_look);
    camera.lookAt(lookAt);
    if (t < ARRIVAL_LENGTH) return true;
    this.stopArrival();
    return false;
  }

  /** A place in the Warden's own space (`_boss`, `_to`, `_side`), in the world. */
  private put(out: THREE.Vector3, left: number, up: number, ahead: number): void {
    out.copy(_boss).addScaledVector(_side, left).addScaledVector(_to, ahead);
    out.y += up;
  }

  /** Its body goes by this clock, from its knees to its stance. */
  private act(boss: Enemy, t: number): void {
    if (t < BACK) boss.model.present?.('rise', t);
    else if (t < BACK + 0.1) boss.model.present?.(null);
  }

  private stopArrival(): void {
    this.time = -1;
    this.root.classList.remove('is-arriving', 'is-named', 'is-coming');
    document.body.classList.remove('boss-arriving');
    window.removeEventListener('keydown', this.skip, true);
    window.removeEventListener('pointerdown', this.skip, true);
  }

  /** Every frame: how dark it is, and how near the end. */
  update(dt: number, boss: Enemy | null): void {
    if (!boss && this.arriving) this.stopArrival();
    const ratio = boss ? boss.hp / boss.maxHp : 0;
    const phase = !boss ? 0 : ratio < 0.34 ? 3 : ratio < 0.67 ? 2 : 1;
    if (phase !== this.phase) {
      if (phase > this.phase && phase > 1) this.shift();
      this.phase = phase;
      if (phase === 0) this.hooks.sky(0);
      this.root.dataset.phase = String(phase);
      this.hooks.music(phase);
    }
    if (this.fallenTimer > 0) {
      this.fallenTimer -= dt;
      if (this.fallenTimer <= 0) {
        this.root.classList.remove('is-fallen');
        document.body.classList.remove('boss-fallen');
      }
    }
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) this.root.classList.remove('is-shifting');
    }
    const target = this.arriving && !this.raised ? HUSH : DREAD[phase];
    if (this.level === target) return;
    // It comes quickly and goes slowly: the sun returns over a few breaths.
    this.level = THREE.MathUtils.damp(this.level, target, target > this.level ? 1.5 : 0.9, dt);
    if (Math.abs(this.level - target) < 0.004) this.level = target;
    this.darken();
  }

  private darken(): void {
    this.dusk.classList.toggle('hidden', this.level === 0);
    this.dusk.style.opacity = Math.min(1, this.level * 0.62).toFixed(3);
    this.hooks.dread(this.level);
  }

  private shift(): void {
    this.shiftTimer = 1.6;
    this.root.classList.add('is-shifting');
    this.hooks.strike(false);
    hudFx.focus(0.45, 0.8);
  }

  /** It is dead: its name in gold, and the light comes back. */
  fallen(): void {
    if (this.arriving) this.stopArrival();
    const legend = STRINGS.boss.warden;
    this.write(legend.fallenLine, legend.fallen);
    this.root.classList.remove('is-shifting');
    this.root.classList.add('is-fallen');
    document.body.classList.add('boss-fallen');
    this.fallenTimer = 4.6;
  }

  /** Straight back to day (a new journey, the title). */
  reset(): void {
    this.stopArrival();
    this.hooks.sky(0, true);
    if (this.phase !== 0) this.hooks.music(0);
    this.phase = 0;
    this.root.dataset.phase = '0';
    this.fallenTimer = this.shiftTimer = 0;
    this.root.classList.remove('is-fallen', 'is-shifting');
    document.body.classList.remove('boss-fallen');
    if (this.level === 0) return;
    this.level = 0;
    this.darken();
  }

  private write(epithet: string, name: string): void {
    this.epithet.textContent = epithet;
    this.name.setAttribute('aria-label', name);
    this.name.replaceChildren(
      ...name.split(' ').map((word, w) => {
        const span = document.createElement('span');
        span.setAttribute('aria-hidden', 'true');
        [...word].forEach((letter, i) => {
          const b = document.createElement('b');
          b.textContent = letter;
          b.style.setProperty('--i', String(w * 3 + i));
          span.append(b);
        });
        return span;
      }),
    );
  }

  dispose(): void {
    this.reset();
    this.root.remove();
    this.dusk.remove();
  }
}
