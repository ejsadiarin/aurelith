import type { AssetLoader } from '../assets/AssetLoader';
import {
  EYES, HAIR_COLOURS, HAIRS, type Look, lookName, MOUTHS, NAME_MAX, NOSES, OUTFIT_NAMES, OUTFITS, type OwnHero, PRESETS, RACES, randomLook, SKIN_IDS, SKINS,
} from '../game/looks';
import { HeroStage, type StageView } from './HeroStage';
import './creator.css';

type Row = { key: keyof Look | 'preset'; title: string; view: StageView; options: (look: Look) => Array<{ id: string; name: string; colour?: number | null }>; free?: boolean };

const named = (all: Readonly<Record<string, string>>): Array<{ id: string; name: string }> => Object.entries(all).map(([id, name]) => ({ id, name }));
const PORCELAIN = 0xfff0ea;
const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
const colours = HAIR_COLOURS.map(({ name, colour }) => ({ id: String(colour), name, colour }));

/** Left: who they are. Right: the head. Choosing on the right brings the camera to the face. */
const LEFT: readonly Row[] = [
  { key: 'preset', title: 'Start from', view: 'body', options: () => [{ id: 'female', name: 'Seraphine' }, { id: 'male', name: 'Elian' }] },
  { key: 'gender', title: 'Body', view: 'body', options: () => [{ id: 'female', name: 'Female' }, { id: 'male', name: 'Male' }] },
  { key: 'race', title: 'Race', view: 'face', options: () => RACES.map((id) => ({ id, name: id === 'elf' ? 'Elf' : 'Human' })) },
  { key: 'skin', title: 'Skin', view: 'body', options: () => SKIN_IDS.map((id) => ({ id, name: SKINS[id].name, colour: SKINS[id].colour ?? PORCELAIN })) },
  { key: 'outfit', title: 'Outfit', view: 'body', options: () => [{ id: '', name: 'None' }, ...OUTFITS.map((id) => ({ id, name: OUTFIT_NAMES[id] }))] },
];
const RIGHT: readonly Row[] = [
  { key: 'hair', title: 'Hair', view: 'face', options: (look) => named(HAIRS[look.gender]) },
  { key: 'hairColour', title: 'Hair colour', view: 'face', free: true, options: () => [{ id: '', name: 'As painted', colour: null }, ...colours] },
  { key: 'hairUnder', title: 'Under the hair', view: 'face', free: true, options: () => [{ id: '', name: 'As the hair', colour: null }, ...colours] },
  { key: 'eyes', title: 'Eyes', view: 'face', options: () => named(EYES) },
  { key: 'nose', title: 'Nose', view: 'face', options: () => named(NOSES) },
  { key: 'mouth', title: 'Mouth', view: 'face', options: () => named(MOUTHS) },
];

/** #155: the screen on which a player makes a hero of their own. Closed, it holds nothing: page and stage are built when it opens. */
export class Creator {
  private root: HTMLElement | null = null;
  private stage: HeroStage | null = null;
  private look: Look = { ...PRESETS.female };
  private done: ((own: OwnHero) => void) | null = null;
  /** Without clothes the first "Done" asks, the second is an answer. */
  private asked = false;
  private showing = 0;
  private before: HTMLElement | null = null;

  constructor(private readonly assets: () => AssetLoader) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(from: OwnHero | null, done: (own: OwnHero) => void): void {
    if (this.root) return;
    this.look = { ...(from?.look ?? PRESETS.female) };
    this.done = done;
    this.asked = false;
    this.before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.createElement('section');
    root.id = 'creator';
    root.className = 'creator';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'creator-title');
    root.innerHTML = `
      <header class="creator-head"><h2 id="creator-title">Your hero</h2></header>
      <div class="creator-side" data-side="left"></div>
      <div class="creator-stage"><canvas></canvas><p class="creator-turn">Drag to turn · wheel to come closer</p></div>
      <div class="creator-side" data-side="right"></div>
      <footer class="creator-foot">
        <label class="creator-name"><span>Name</span><input type="text" maxlength="${NAME_MAX}" spellcheck="false" autocomplete="off" data-ui /></label>
        <button type="button" class="btn btn-quiet" data-do="random" data-ui>Surprise me</button>
        <p class="creator-note" role="status"></p>
        <button type="button" class="btn btn-quiet" data-do="back" data-ui>Back</button>
        <button type="button" class="btn btn-primary" data-do="done" data-ui><span class="btn-label">Done</span></button>
      </footer>`;
    this.root = root;
    document.body.append(root);
    document.body.classList.add('creator-open');
    this.name.value = from?.name ?? '';
    root.addEventListener('click', this.onClick);
    root.addEventListener('input', this.onInput);
    this.fill();
    const canvas = root.querySelector('canvas') as HTMLCanvasElement;
    try {
      this.stage = new HeroStage(canvas, this.assets());
      this.stage.start();
      void this.show();
    } catch (error) {
      console.warn('AURELITH: no stage for the creator', error);
      this.note('The picture of your hero is not available here. Your choices still count.');
    }
    root.querySelector<HTMLElement>('[data-key="preset"]')?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.root) return;
    this.stage?.dispose();
    this.stage = null;
    this.root.remove();
    this.root = null;
    this.done = null;
    document.body.classList.remove('creator-open');
    this.before?.focus({ preventScroll: true });
  }

  /** Take any look at once (random, debug and checks). */
  async set(look: Partial<Look>): Promise<boolean> {
    this.look = { ...this.look, ...look };
    this.fill();
    return this.show();
  }

  get state(): { open: boolean; look: Look; busy: boolean } {
    return { open: this.isOpen, look: { ...this.look }, busy: this.root?.classList.contains('is-busy') ?? false };
  }

  view(view: StageView): void {
    this.near(view);
  }

  private near(view: StageView): void {
    this.stage?.look(view);
    this.root?.classList.toggle('is-near', view === 'face');
  }

  private get name(): HTMLInputElement {
    return this.root!.querySelector('.creator-name input') as HTMLInputElement;
  }

  private note(text: string): void {
    const line = this.root?.querySelector('.creator-note');
    if (line) line.textContent = text;
  }

  private async show(): Promise<boolean> {
    const turn = ++this.showing;
    this.root?.classList.add('is-busy');
    const shown = (await this.stage?.show({ ...this.look }).catch(() => false)) ?? false;
    if (turn !== this.showing || !this.root) return shown;
    this.root.classList.remove('is-busy');
    if (!shown && this.stage) this.note("This one can't be loaded just now.");
    return shown;
  }

  private fill(): void {
    const { root, look } = this;
    if (!root) return;
    const held = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset : null;
    for (const [side, rows] of [['left', LEFT], ['right', RIGHT]] as const) {
      root.querySelector(`[data-side="${side}"]`)!.innerHTML = rows.map((row) => {
        const now = row.key === 'preset' ? null : String(look[row.key] ?? '');
        const options = row.options(look);
        const free = row.free && now !== '' && !options.some((o) => o.id === now);
        const chips = options.map(({ id, name, colour }) => {
          const on = id === now;
          const dot = colour === undefined ? '' : ` swatch${colour === null ? ' is-plain' : ''}`;
          return `<button type="button" class="chip${dot}${on ? ' is-on' : ''}" data-key="${row.key}" data-value="${id}" data-ui ${row.key === 'preset' ? '' : `aria-pressed="${on}"`}
            ${colour === undefined ? '' : `aria-label="${name}" title="${name}" style="--c:${colour === null ? 'transparent' : hex(colour)}"`}>${colour === undefined ? name : ''}</button>`;
        }).join('');
        const own = row.free ? `<label class="chip swatch is-own${free ? ' is-on' : ''}" title="Any colour" style="--c:${free ? hex(Number(now)) : 'transparent'}"><input type="color" aria-label="${row.title}: any colour" data-free="${row.key}" value="${hex(Number(now) || 0x8a5a44)}" data-ui /></label>` : '';
        const chosen = row.options(look).find((o) => o.id === now);
        const says = chosen && 'colour' in chosen ? `<em>${chosen.name}</em>` : free ? '<em>Your own</em>' : '';
        return `<div class="creator-row" role="group" aria-label="${row.title}"><h3>${row.title}${says}</h3><div class="chips">${chips}${own}</div></div>`;
      }).join('');
    }
    this.name.placeholder = lookName(look);
    if (held?.key) root.querySelector<HTMLElement>(`[data-key="${held.key}"][data-value="${held.value}"]`)?.focus({ preventScroll: true });
  }

  private readonly onClick = (event: MouseEvent): void => {
    const at = event.target as HTMLElement;
    const what = at.closest<HTMLElement>('[data-do]')?.dataset.do;
    if (what === 'back') this.close();
    else if (what === 'done') this.finish();
    else if (what === 'random') {
      this.near('body');
      this.note('');
      void this.set(randomLook(Math.random));
    }
    const chip = at.closest<HTMLElement>('[data-key]');
    if (chip) this.choose(chip.dataset.key as Row['key'], chip.dataset.value ?? '');
  };

  private readonly onInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    const key = input.dataset.free as 'hairColour' | 'hairUnder' | undefined;
    if (!key) return;
    // The page's colour picker is open on this input: change the hero, leave the page as it is until it closes.
    this.look = { ...this.look, [key]: parseInt(input.value.slice(1), 16) };
    this.near('face');
    (input.parentElement as HTMLElement).style.setProperty('--c', input.value);
    input.addEventListener('change', () => this.fill(), { once: true });
    void this.show();
  };

  private choose(key: Row['key'], value: string): void {
    this.note('');
    const { look } = this;
    let next: Look;
    if (key === 'preset') next = { ...PRESETS[value === 'male' ? 'male' : 'female'] };
    else if (key === 'gender') {
      if (value === look.gender) return;
      // The other body has other hair; everything else stays as chosen.
      const gender = value === 'male' ? 'male' : 'female';
      next = { ...look, gender, hair: PRESETS[gender].hair };
    } else if (key === 'hairColour' || key === 'hairUnder') next = { ...look, [key]: value === '' ? null : Number(value) };
    else next = { ...look, [key]: key === 'outfit' && value === '' ? null : value } as Look;
    this.look = next;
    this.asked = false;
    this.near([...LEFT, ...RIGHT].find((row) => row.key === key)?.view ?? 'body');
    this.fill();
    void this.show();
  }

  private finish(): void {
    if (this.look.outfit === null && !this.asked) {
      this.asked = true;
      this.near('body');
      this.note('No outfit chosen yet. Pick one, or press Done again to start without.');
      this.root?.querySelector<HTMLElement>('[data-key="outfit"][data-value="traveller"]')?.focus();
      return;
    }
    const pictures = this.stage && !this.state.busy ? this.stage.pictures() : { bust: null, full: null };
    const own: OwnHero = { look: { ...this.look }, name: this.name.value.trim().slice(0, NAME_MAX), ...pictures };
    const { done } = this;
    this.close();
    done?.(own);
  }
}
