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
export const ARRIVAL = { legend: 2.5, rise: 6.7, raise: RISE_AT.sky - 2.5, name: 2.3, back: 1 } as const;
const NAMED = ARRIVAL.legend + ARRIVAL.rise;
const BACK = NAMED + ARRIVAL.name;
export const ARRIVAL_LENGTH = BACK + ARRIVAL.back;
export type ArrivalBeat = 'wake' | 'step' | 'draw' | 'swing' | 'roar';
const BEATS: ReadonlyArray<readonly [at: number, beat: ArrivalBeat]> = [[RISE_AT.wake - 0.3, 'wake'], [4.0, 'step'], [5.5, 'step'], [6.35, 'draw'], [7.3, 'swing'], [RISE_AT.sky + 0.25, 'roar']];
/** The day before the sword goes up: only a shade is on it. */
const HUSH = 0.16;
/** How much of the valley's light each phase takes (0–1). */
const DREAD = [0, 0.4, 0.5, 0.62] as const;
const ASH = 26;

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

  begin(): void {
    const legend = STRINGS.boss.warden;
    this.time = 0;
    this.named = this.raised = false;
    this.phase = 1;
    this.hooks.sky(0.62, true);
    this.hooks.music(1);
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
      if (t < BACK) this.hooks.raise();
    }
    if (t >= NAMED && !this.named && t < BACK) {
      this.named = true;
      this.root.classList.add('is-named');
      this.hooks.strike(true);
      hudFx.focus(0.62);
    }
    const tall = boss.model.height;
    _boss.copy(boss.pos);
    _to.subVectors(hero, _boss).setY(0).normalize();
    _side.set(_to.z, 0, -_to.x);
    if (t < ARRIVAL.legend) {
      // At the hero's heels, small before it.
      const k = smoothstep(t / ARRIVAL.legend);
      _pos.copy(hero).addScaledVector(_to, 3.7 - k * 0.9).addScaledVector(_side, -0.85 + k * 0.25);
      _pos.y = Math.max(hero.y, this.hooks.ground(_pos.x, _pos.z)) + 0.55;
      _look.copy(_boss);
      _look.y += tall * (0.42 + 0.12 * k);
    } else if (t < NAMED) {
      // Low before it, all of it in the picture, the black sun at its back: it stands up and up,
      // and the camera has to give way to hold it, then the sword.
      const s = t - ARRIVAL.legend;
      const up = smoothstep((s - 1.2) / 2.6);
      const sky = smoothstep((t - RISE_AT.sky + 1.3) / 1.3);
      const jolt = s - ARRIVAL.raise;
      _pos.copy(_boss).addScaledVector(_to, tall * (1.15 + 0.35 * up + 1.35 * sky) + (jolt > 0 ? 0.9 * Math.exp(-jolt * 4) : 0)).addScaledVector(_side, 3.2 - s * 0.34);
      _pos.y = Math.max(_boss.y, this.hooks.ground(_pos.x, _pos.z)) + 1.5 - 0.7 * up;
      _look.copy(_boss);
      _look.y += tall * (0.36 + 0.2 * up + 0.42 * sky);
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
    camera.position.copy(_pos);
    lookAt.copy(_look);
    camera.lookAt(lookAt);
    if (t < ARRIVAL_LENGTH) return true;
    this.stopArrival();
    return false;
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
