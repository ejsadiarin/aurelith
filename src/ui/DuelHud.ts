/**
 * #82: what is seen of a duel: the rival's health and the rounds over the fight,
 * and when it is over who did what with which skill. Plain DOM of its own.
 */
import type { ArtTally, DuelSide } from '../game/duel';
import { STRINGS } from './strings';
import './duel.css';

export interface DuelSideSummary {
  name: string;
  damage: number;
  rows: Array<ArtTally & { name: string; share: number }>;
  perfect: number;
  defended: number;
  taken: number;
  caughtOpen: number;
}

export interface DuelSummary {
  won: boolean;
  wins: Record<DuelSide, number>;
  seconds: number;
  player: DuelSideSummary;
  rival: DuelSideSummary;
}

const text = (value: string): string => value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class DuelHud {
  private readonly bar: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly ghost: HTMLElement;
  private shown = -1;
  private trail = 1;

  constructor(private readonly callbacks: { again: () => void; done: () => void }) {
    this.bar = document.createElement('div');
    this.bar.className = 'duel-bar hidden';
    this.bar.innerHTML = `<div class="duel-name"><b></b><em></em></div><div class="duel-health"><i data-ghost></i><i data-fill></i></div><div class="duel-rounds" aria-hidden="true"><span data-of="player"><i></i><i></i></span><span data-of="rival"><i></i><i></i></span></div>`;
    this.sheet = document.createElement('section');
    this.sheet.className = 'duel-summary hidden';
    this.sheet.setAttribute('role', 'dialog');
    this.sheet.setAttribute('aria-label', STRINGS.duel.summary);
    this.sheet.addEventListener('click', (event) => {
      const act = (event.target as HTMLElement).closest<HTMLElement>('button')?.dataset.duel;
      if (act === 'again') this.callbacks.again();
      else if (act === 'done') this.callbacks.done();
    });
    document.body.append(this.bar, this.sheet);
    this.fill = this.bar.querySelector('[data-fill]')!;
    this.ghost = this.bar.querySelector('[data-ghost]')!;
  }

  open(name: string, level: string): void {
    this.bar.querySelector('b')!.textContent = name;
    this.bar.querySelector('em')!.textContent = level;
    this.bar.classList.remove('hidden');
    this.sheet.classList.add('hidden');
    this.shown = -1;
    this.trail = 1;
  }

  round(wins: Readonly<Record<DuelSide, number>>): void {
    this.bar.querySelectorAll<HTMLElement>('[data-of]').forEach((el) => {
      const won = wins[el.dataset.of as DuelSide];
      [...el.children].forEach((pip, i) => pip.classList.toggle('is-won', i < won));
    });
    this.trail = 1;
  }

  /** `left`: the rival's share of health. Touches the page only when something moved. */
  update(left: number, dt: number): void {
    this.trail = left >= this.trail ? left : Math.max(left, this.trail - dt * 0.4);
    const key = Math.round(left * 1000) * 1001 + Math.round(this.trail * 1000);
    if (key === this.shown) return;
    this.shown = key;
    this.fill.style.transform = `scaleX(${left.toFixed(3)})`;
    this.ghost.style.transform = `scaleX(${this.trail.toFixed(3)})`;
  }

  showSummary(s: DuelSummary): void {
    const t = STRINGS.duel;
    const side = (who: DuelSideSummary, cls: string): string => `
      <article class="${cls}">
        <h3>${text(who.name)} <b>${Math.round(who.damage)}</b></h3>
        <table><thead><tr><th>${t.skill}</th><th>${t.damage}</th><th>${t.hits}</th><th>${t.casts}</th></tr></thead><tbody>
          ${who.rows.map((r) => `<tr style="--share:${(r.share * 100).toFixed(1)}%"><td>${text(r.name)}</td><td>${Math.round(r.damage)} <small>${Math.round(r.share * 100)} %</small></td><td>${r.hits}</td><td>${r.casts || '–'}</td></tr>`).join('')}
        </tbody></table>
        <dl><div><dt>${t.perfect}</dt><dd>${who.perfect}</dd></div><div><dt>${t.defended}</dt><dd>${who.defended}</dd></div><div><dt>${t.open}</dt><dd>${who.caughtOpen} / ${who.taken}</dd></div></dl>
      </article>`;
    this.sheet.innerHTML = `
      <header><small>${t.summary}</small><h2>${s.won ? t.won : t.lost}</h2><p>${t.score(s.wins.player, s.wins.rival)} · ${Math.round(s.seconds)} s</p></header>
      <div class="duel-sides">${side(s.player, 'is-player')}${side(s.rival, 'is-rival')}</div>
      <footer><button type="button" class="tp-btn" data-duel="again">${t.again}</button><button type="button" class="tp-btn" data-duel="done">${t.done}</button></footer>`;
    this.bar.classList.add('hidden');
    this.sheet.classList.remove('hidden');
  }

  close(): void {
    this.bar.classList.add('hidden');
    this.sheet.classList.add('hidden');
  }

  dispose(): void {
    this.bar.remove();
    this.sheet.remove();
  }
}
