/**
 * The row above the skill bar: whatever the hero has stored up (tempo) or has
 * running (Cloister, High Noon, Black Corona …), each a small picture with the
 * time left as a ring round it and its number below. Tempo also has a pip for
 * each blow landed; the taller ones are where Crescendo gives a cut more.
 */
import { SPELLS } from '../game/content';
import type { SpellId } from '../game/types';
import { paintIcon } from './icons';

export interface EffectChip {
  /** Whose picture and name it has. */
  id: SpellId;
  /** Share of its time left, 0–1. */
  ring: number;
  text: string;
  label?: string;
  /** Nearly gone, or a weakness. */
  low?: boolean;
  /** At its height. */
  hot?: boolean;
  /** So many pips, `filled` of them lit; one in `every` is taller. */
  pips?: number;
  filled?: number;
  every?: number;
}

interface Chip {
  root: HTMLElement;
  icon: HTMLElement;
  ring: HTMLElement;
  text: HTMLElement;
  label: HTMLElement;
  pips: HTMLElement;
  key: string;
  turn: string;
  filled: number;
}

export class EffectRow {
  private readonly chips: Chip[] = [];

  constructor(private readonly root: HTMLElement) {}

  show(effects: readonly EffectChip[]): void {
    while (this.chips.length < effects.length) this.chips.push(this.make());
    this.chips.forEach((chip, i) => {
      const e = effects[i];
      chip.root.classList.toggle('hidden', !e);
      if (e) this.fill(chip, e);
    });
    this.root.classList.toggle('is-empty', effects.length === 0);
  }

  private make(): Chip {
    const root = document.createElement('div');
    root.className = 'effect';
    root.innerHTML = '<span class="effect-ring"><span class="effect-icon"></span></span><b></b><span class="effect-side"><em></em><span class="effect-pips"></span></span>';
    this.root.append(root);
    const find = (q: string): HTMLElement => root.querySelector<HTMLElement>(q)!;
    return { root, icon: find('.effect-icon'), ring: find('.effect-ring'), text: find('b'), label: find('em'), pips: find('.effect-pips'), key: '', turn: '', filled: -1 };
  }

  private fill(chip: Chip, e: EffectChip): void {
    const key = `${e.id}|${e.label ?? ''}|${e.pips ?? 0}`;
    if (chip.key !== key) {
      const same = chip.root.dataset.effect === e.id && chip.pips.childElementCount === (e.pips ?? 0);
      chip.key = key;
      chip.root.dataset.effect = e.id;
      chip.label.textContent = e.label ?? '';
      if (!same) {
        paintIcon(chip.icon, e.id);
        chip.root.title = SPELLS[e.id].name;
        chip.root.classList.toggle('is-stored', e.pips !== undefined);
        chip.filled = -1;
        chip.pips.innerHTML = Array.from({ length: e.pips ?? 0 }, (_, i) => `<i class="${e.every && (i + 1) % e.every === 0 ? 'is-step' : ''}"></i>`).join('');
      }
    }
    if (chip.text.textContent !== e.text) chip.text.textContent = e.text;
    const turn = (Math.round(Math.max(0, Math.min(1, e.ring)) * 90) / 90).toFixed(3);
    if (chip.turn !== turn) {
      chip.turn = turn;
      chip.ring.style.setProperty('--left', turn);
    }
    if (e.filled !== undefined && chip.filled !== e.filled) {
      chip.filled = e.filled;
      Array.from(chip.pips.children).forEach((pip, i) => pip.classList.toggle('is-lit', i < e.filled!));
    }
    chip.root.classList.toggle('is-low', e.low ?? false);
    chip.root.classList.toggle('is-hot', e.hot ?? false);
    chip.root.classList.toggle('is-none', e.filled === 0);
  }
}
