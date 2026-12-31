import type { TalkView } from '../core/Dialogue';
import type { Choice } from '../game/talk';
import './talk.css';

/**
 * What somebody says, in the lower middle under their face, and what one may answer, a slim list right of it (#235, #281).
 * Keys, the cursor and a finger all take an answer; the panel only tells which, `Dialogue` decides.
 */
export class TalkPanel {
  private readonly list = document.createElement('div');
  private shown: readonly Choice[] = [];
  private text = '';
  private readonly parts: Record<'name' | 'trade' | 'text' | 'next', HTMLElement>;

  constructor(private readonly box: HTMLElement, private readonly answer: (i: number, pick: boolean) => void) {
    const part = (name: string): HTMLElement => box.querySelector<HTMLElement>(`.dialogue-${name}`)!;
    this.parts = { name: part('name'), trade: part('trade'), text: part('text'), next: part('next') };
    this.list.className = 'talk-choices hidden';
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', 'Answers');
    box.after(this.list);
  }

  /** null: the talk is over. */
  show(view: TalkView | null, key = 'G'): void {
    document.body.classList.toggle('talking', view !== null);
    this.box.classList.toggle('hidden', !view);
    this.box.classList.toggle('is-hushed', view?.hushed ?? false);
    const choices = !view || view.hushed ? [] : view.choices;
    this.offer(choices, view?.at ?? 0);
    if (!view || view.hushed) {
      this.text = '';
      return;
    }
    const { name, trade, text, next } = this.parts;
    name.textContent = view.name;
    trade.textContent = view.trade;
    next.textContent = choices.length > 0 ? '' : `${key} or click · ${view.last ? 'goodbye' : 'go on'}`;
    if (view.text === this.text) return;
    this.text = text.textContent = view.text;
    // The words come in anew with every line.
    text.getAnimations().forEach((a) => a.cancel());
    text.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }

  private offer(choices: readonly Choice[], at: number): void {
    if (choices !== this.shown) {
      this.shown = choices;
      this.list.classList.toggle('hidden', choices.length === 0);
      this.list.replaceChildren(...choices.map((c, i) => this.row(c, i)));
    }
    [...this.list.children].forEach((row, i) => {
      row.classList.toggle('is-at', i === at);
      row.setAttribute('aria-selected', String(i === at));
    });
  }

  private row(choice: Choice, i: number): HTMLElement {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `talk-choice tone-${choice.tone}${choice.bye && !choice.store ? ' is-bye' : ''}`;
    row.setAttribute('role', 'option');
    row.style.setProperty('--i', String(i));
    const key = document.createElement('kbd');
    key.textContent = String(i + 1);
    const say = document.createElement('span');
    say.textContent = choice.say;
    const tone = document.createElement('i');
    tone.textContent = choice.bye ? 'goodbye' : choice.tone;
    row.append(key, say, tone);
    // The keyboard stays with the game: a row never takes the focus.
    row.addEventListener('pointerdown', (e) => e.preventDefault());
    // Moved onto it, not come up under a cursor at rest.
    row.addEventListener('pointermove', () => this.answer(i, false));
    row.addEventListener('click', () => this.answer(i, true));
    return row;
  }
}
