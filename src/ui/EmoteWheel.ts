/** Gestures and moods in one wheel (#207): hold the key, point, let go; or tap it and click. The game runs on behind it. */
import './emoteWheel.css';
import { FEELINGS, GESTURES, RINGS, sliceAt, type Feeling, type Gesture, type Slice } from '../game/emotes';

export interface EmoteWheelHooks {
  gesture: (gesture: Gesture) => void;
  feel: (feeling: Feeling) => void;
}

const SIZE = 440;
const R = SIZE / 2;
/** Held longer than this, letting go of the key chooses (ms). */
const HOLD = 220;
/** The pointer has to move this far before it points at anything (px). */
const NUDGE = 14;

const NS = 'http://www.w3.org/2000/svg';

/** A figure each: head (x, y) and strokes, in a 24 × 24 box. */
const FIGURES: Record<string, [head: [number, number], strokes: string]> = {
  wave: [[11, 6], 'M11 9v7M11 16l-3 6M11 16l3 6M11 11l-4 4M11 11l5-3 1-5M20 3l1.4 1.4M20.5 7h1.8'],
  thumbs: [[9, 6], 'M9 9v7M9 16l-3 6M9 16l3 6M9 11l-4 4M9 11l5 2 3-2M17 11V7M15.5 11h4v3h-4z'],
  cheer: [[12, 8], 'M12 11v6M12 17l-3 5M12 17l3 5M12 12L7 8 5 3M12 12l5-4 2-5'],
  clap: [[9, 6], 'M9 9v7M9 16l-3 6M9 16l3 6M9 11l6 1M9 13l6-1M18 9l2-2M19 12h2.500M18 15l2 2'],
  dance: [[13, 5], 'M13 8l-2 7M11 15l-5 2 1 5M11 15l5 2-1 5M12.5 10L7 8 5 11M12.5 10l5 2 3-4'],
  sit: [[9, 8], 'M9 11l-1 7M8 18h7l-4 4H5M9 13l4 3'],
  bow: [[17, 10], 'M15 11L8 11.500M8 11.500V22M8 11.500l2.5 5V22M14 11l-1 6'],
  salute: [[12, 6], 'M12 9v7M12 16l-3 6M12 16l3 6M12 11l4 4M12 11L6 10l4-5'],
  puzzled: [[11, 7], 'M11 10v6M11 16l-3 6M11 16l3 6M11 11.5l4 4M11 11.5L5.5 9 8 5M17.5 5a2 2 0 1 1 2.5 2c-.7.3-.8.8-.8 1.5M19.2 11v.01'],
  no: [[12, 6], 'M12 9v7M12 16l-3 6M12 16l3 6M7 10l9 5M17 10l-9 5'],
};
/** Brows, eyes and mouth in a round face. */
const FACES: Record<string, string> = {
  happy: 'M8.5 9.500v1.500M15.5 9.500v1.500M7.5 14c2 3.5 7 3.5 9 0',
  laugh: 'M7 11l1.5-1.500L10 11M14 11l1.5-1.500L17 11M7.5 13.500h9c-.5 5-8.5 5-9 0z',
  surprise: 'M8.5 9.500v1.800M15.5 9.500v1.800M7 6.800l2.5-.8M17 6.800l-2.5-.8M12 14a1.7 2 0 1 0 .01 0z',
  angry: 'M7 8l3.5 2M17 8l-3.5 2M8.8 11.500v.8M15.2 11.500v.8M8.5 16.500h7',
  sad: 'M7 9.500L10 8M17 9.500L14 8M8.5 11.500v1M15.5 11.500v1M8.5 17.500c1.5-2.5 5.5-2.5 7 0',
  shy: 'M7.5 11h2.500M14 11h2.500M10 15.500c1 1 3 1 4 0M5.8 14l1-1.500M7.3 14l1-1.500M15.7 14l1-1.500M17.2 14l1-1.5',
};

const point = (turn: number, r: number): string => `${(R + Math.sin(turn) * r).toFixed(1)} ${(R - Math.cos(turn) * r).toFixed(1)}`;

function sector(index: number, count: number, inner: number, outer: number): string {
  const half = Math.PI / count;
  const mid = (index / count) * Math.PI * 2;
  // The gap between two slices is as wide inside as outside.
  const [a, b] = [half - 1.5 / inner, half - 1.5 / outer];
  return `M${point(mid - a, inner)}L${point(mid - b, outer)}A${outer} ${outer} 0 0 1 ${point(mid + b, outer)}L${point(mid + a, inner)}A${inner} ${inner} 0 0 0 ${point(mid - a, inner)}Z`;
}

export class EmoteWheel {
  private readonly root = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly slices = new Map<string, SVGGElement>();
  private open_ = false;
  private openedAt = 0;
  /** Middle of the wheel on the screen. */
  private readonly at = { x: 0, y: 0 };
  private readonly pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  private readonly from = { x: 0, y: 0 };
  private pointing = false;
  private picked: Slice | null = null;

  constructor(private readonly hooks: EmoteWheelHooks) {
    this.root.className = 'emote-wheel';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Emotes');
    this.root.hidden = true;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
    const ring = (kind: Slice['ring'], items: ReadonlyArray<{ id: string; name: string }>, inner: number, outer: number): void => {
      items.forEach(({ id, name }, index) => {
        const mid = (index / items.length) * Math.PI * 2;
        const r = (inner + outer) / 2;
        const [x, y] = [R + Math.sin(mid) * r, R - Math.cos(mid) * r];
        const g = document.createElementNS(NS, 'g');
        g.dataset.emote = id;
        const figure = FIGURES[id];
        const size = kind === 'gesture' ? 34 : 32;
        const art = kind === 'gesture' ? `<circle class="head" cx="${figure[0][0]}" cy="${figure[0][1]}" r="2.5"/><path d="${figure[1]}"/>` : `<circle cx="12" cy="12" r="9.5"/><path d="${FACES[id]}"/>`;
        const key = kind === 'gesture' ? `<text class="key" x="${(R + Math.sin(mid) * (outer - 11)).toFixed(1)}" y="${(R - Math.cos(mid) * (outer - 11) + 4).toFixed(1)}">${(index + 1) % 10}</text>` : '';
        g.innerHTML = `<path class="slice" d="${sector(index, items.length, inner, outer)}"/><svg class="figure" x="${(x - size / 2).toFixed(1)}" y="${(y - size / 2 - 8).toFixed(1)}" width="${size}" height="${size}" viewBox="0 0 24 24">${art}</svg><text x="${x.toFixed(1)}" y="${(y + size / 2 + 5).toFixed(1)}">${name}</text>${key}`;
        svg.append(g);
        this.slices.set(`${kind}${index}`, g);
      });
    };
    ring('gesture', GESTURES, R * RINGS.inner + 3, R - 2);
    ring('feeling', FEELINGS, R * RINGS.dead, R * RINGS.inner - 1);
    this.title = document.createElement('b');
    this.root.append(svg, this.title);
    document.body.append(this.root);
    window.addEventListener('pointermove', this.onMove, true);
    window.addEventListener('pointerdown', this.onPress, true);
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('blur', this.close);
    window.addEventListener('resize', this.close);
  }

  get isOpen(): boolean {
    return this.open_;
  }

  /** The key goes down: open round the pointer, or close. */
  press(): void {
    if (this.open_) return this.close();
    this.open_ = true;
    this.openedAt = performance.now();
    const fit = (value: number, room: number): number => Math.max(R + 8, Math.min(room - R - 8, value));
    this.at.x = fit(this.pointer.x, window.innerWidth);
    this.at.y = fit(this.pointer.y, window.innerHeight);
    Object.assign(this.from, this.pointer);
    this.pointing = false;
    this.root.style.left = `${Math.round(this.at.x - R)}px`;
    this.root.style.top = `${Math.round(this.at.y - R)}px`;
    this.root.hidden = false;
    this.mark(null);
  }

  /** The key comes up: after a hold the slice under the pointer is chosen; after a tap the wheel waits for a click. */
  release(): void {
    if (!this.open_ || performance.now() - this.openedAt < HOLD) return;
    if (this.picked) this.choose(this.picked);
    else this.close();
  }

  readonly close = (): void => {
    if (!this.open_) return;
    this.open_ = false;
    this.root.hidden = true;
    this.mark(null);
  };

  private choose(slice: Slice): void {
    this.close();
    if (slice.ring === 'gesture') this.hooks.gesture(GESTURES[slice.index]);
    else this.hooks.feel(FEELINGS[slice.index]);
  }

  private mark(slice: Slice | null): void {
    if (this.picked) this.slices.get(`${this.picked.ring}${this.picked.index}`)?.classList.remove('is-picked');
    this.picked = slice;
    if (slice) this.slices.get(`${slice.ring}${slice.index}`)?.classList.add('is-picked');
    this.title.textContent = slice ? (slice.ring === 'gesture' ? GESTURES : FEELINGS)[slice.index].name : 'Emotes';
  }

  private track(event: PointerEvent): void {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
  }

  private readonly onMove = (event: PointerEvent): void => {
    this.track(event);
    if (!this.open_) return;
    this.pointing ||= Math.hypot(event.clientX - this.from.x, event.clientY - this.from.y) > NUDGE;
    if (!this.pointing) return;
    const next = sliceAt(event.clientX - this.at.x, event.clientY - this.at.y, R);
    if (next?.ring !== this.picked?.ring || next?.index !== this.picked?.index) this.mark(next);
  };

  /** A left press chooses, or closes in the middle and beside the wheel; it never strikes. The right button still turns the camera. */
  private readonly onPress = (event: PointerEvent): void => {
    this.track(event);
    if (!this.open_ || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const [x, y] = [event.clientX - this.at.x, event.clientY - this.at.y];
    const slice = Math.hypot(x, y) <= R ? sliceAt(x, y, R) : null;
    if (slice) this.choose(slice);
    else this.close();
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.open_) return;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1];
    if (event.code !== 'Escape' && digit === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (digit === undefined) this.close();
    else if (!event.repeat) this.choose({ ring: 'gesture', index: (Number(digit) + 9) % 10 });
  };

  dispose(): void {
    this.close();
    window.removeEventListener('pointermove', this.onMove, true);
    window.removeEventListener('pointerdown', this.onPress, true);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('blur', this.close);
    window.removeEventListener('resize', this.close);
    this.root.remove();
  }
}
