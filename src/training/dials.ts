import { FEEL } from '../combat/feel';
import { VERBS } from '../core/ActionVerbs';
import { CROSSHAIR } from '../game/crosshair';
import { DASH } from '../game/Locomotion';

/**
 * #306: the dials of the tuning hub, one table. Each turns one number of the game where it lies, for now and only in the
 * Training Grounds: `TuningBoard` knows what every number was and puts it back. A new dial is a row here.
 */
export const DIAL_GROUPS = ['Camera', 'Fight', 'Blade light'] as const;
export type DialGroup = (typeof DIAL_GROUPS)[number];

export interface Dial {
  id: string;
  name: string;
  group: DialGroup;
  /** Where the number lies, for whoever takes the change over. */
  file: string;
  constant: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  read(): number;
  write(value: number): void;
}

type Row = Pick<Dial, 'id' | 'name' | 'unit' | 'min' | 'max' | 'step'>;

function dial<K extends string>(group: DialGroup, file: string, constant: string, record: Record<K, number>, key: K, row: Row): Dial {
  return {
    ...row,
    group,
    file,
    constant: `${constant}.${key}`,
    read: () => record[key],
    write: (value) => {
      record[key] = value;
    },
  };
}

const SHOULDER = 'src/game/crosshair.ts';
const SHARES = 'src/combat/feel.ts';

export const DIALS: readonly Dial[] = [
  dial('Camera', SHOULDER, 'CROSSHAIR', CROSSHAIR, 'distance', { id: 'distance', name: 'Distance', unit: 'm', min: 2.4, max: 9, step: 0.1 }),
  dial('Camera', SHOULDER, 'CROSSHAIR', CROSSHAIR, 'side', { id: 'side', name: 'To the side', unit: 'm', min: -1.5, max: 1.5, step: 0.05 }),
  dial('Camera', SHOULDER, 'CROSSHAIR', CROSSHAIR, 'height', { id: 'height', name: 'Height', unit: 'm', min: -0.4, max: 2, step: 0.05 }),
  dial('Camera', SHOULDER, 'CROSSHAIR', CROSSHAIR, 'fov', { id: 'fov', name: 'Field of view', unit: '°', min: 45, max: 95, step: 1 }),
  dial('Camera', SHOULDER, 'CROSSHAIR', CROSSHAIR, 'sensitivity', { id: 'sensitivity', name: 'Mouse sensitivity', unit: 'rad/px', min: 0.0006, max: 0.006, step: 0.0001 }),
  dial('Fight', SHARES, 'FEEL', FEEL, 'swingPace', { id: 'swingPace', name: 'Swing pace', unit: '×', min: 0.5, max: 2, step: 0.05 }),
  dial('Fight', SHARES, 'FEEL', FEEL, 'hitStop', { id: 'hitStop', name: 'Hit stop', unit: '×', min: 0, max: 3, step: 0.1 }),
  dial('Fight', SHARES, 'FEEL', FEEL, 'shake', { id: 'shake', name: 'Camera shake', unit: '×', min: 0, max: 3, step: 0.1 }),
  dial('Fight', 'src/game/Locomotion.ts', 'DASH', DASH, 'distance', { id: 'dash', name: 'Evade length', unit: 'm', min: 1.5, max: 7, step: 0.1 }),
  dial('Fight', 'src/core/ActionVerbs.ts', 'VERBS', VERBS, 'perfect', { id: 'perfect', name: 'Perfect evade window', unit: 's', min: 0.04, max: 0.25, step: 0.01 }),
  dial('Blade light', SHARES, 'FEEL', FEEL, 'trailLight', { id: 'trailLight', name: 'Brightness', unit: '×', min: 0, max: 3, step: 0.1 }),
  dial('Blade light', SHARES, 'FEEL', FEEL, 'trailSize', { id: 'trailSize', name: 'Size', unit: '×', min: 0.3, max: 2, step: 0.05 }),
];

export interface Preset {
  name: string;
  line: string;
  values: Readonly<Record<string, number>>;
}

/** Three ways a fight can feel, to compare with the game's own. */
export const PRESETS: readonly Preset[] = [
  { name: 'Quick', line: 'Fast swings, short stops, a long evade', values: { swingPace: 1.3, hitStop: 0.5, shake: 0.6, dash: 4.2, trailLight: 1.2 } },
  { name: 'Heavy', line: 'Slow swings that stop and shake', values: { swingPace: 0.85, hitStop: 1.8, shake: 1.6, dash: 3, trailLight: 1.5, trailSize: 1.3 } },
  { name: 'Near', line: 'The camera close behind, for a duel', values: { distance: 3.1, side: 0.6, height: 0.5, fov: 58, swingPace: 1.1, hitStop: 1.3 } },
];

/** As many digits as the step has. */
export function dialText({ step, unit }: Dial, value: number): string {
  const digits = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
  return `${value.toFixed(digits)}${unit === '×' || unit === '°' ? '' : ' '}${unit}`;
}

export type SetName = 'A' | 'B';

/** What is turned, in two sets; the one in use is in the game. */
export class TuningBoard {
  readonly originals: ReadonlyMap<string, number>;
  private readonly sets: Record<SetName, Map<string, number>> = { A: new Map(), B: new Map() };
  private using: SetName = 'A';

  constructor(private readonly dials: readonly Dial[] = DIALS) {
    this.originals = new Map(dials.map((d) => [d.id, d.read()]));
  }

  get set(): SetName {
    return this.using;
  }

  private find(id: string): Dial | undefined {
    return this.dials.find((d) => d.id === id);
  }

  /** Within the dial's range and on its steps; right beside the game's own value it is that value again. */
  turn(id: string, to: number): number | null {
    const found = this.find(id);
    if (!found || !Number.isFinite(to)) return null;
    const own = this.originals.get(id)!;
    const { min, max, step } = found;
    const stepped = Math.min(max, Math.max(min, min + Math.round((to - min) / step) * step));
    const value = Math.abs(stepped - own) < step * 0.51 ? own : Number(stepped.toFixed(6));
    const set = this.sets[this.using];
    if (value === own) set.delete(id);
    else set.set(id, value);
    found.write(value);
    return value;
  }

  reset(id: string): void {
    this.sets[this.using].delete(id);
    this.find(id)?.write(this.originals.get(id)!);
  }

  /** This set is the game's own again. */
  resetAll(): void {
    this.sets[this.using].clear();
    this.apply();
  }

  take(preset: Preset): void {
    this.resetAll();
    for (const [id, value] of Object.entries(preset.values)) this.turn(id, value);
  }

  use(set: SetName): void {
    this.using = set;
    this.apply();
  }

  flip(): SetName {
    this.use(this.using === 'A' ? 'B' : 'A');
    return this.using;
  }

  private apply(): void {
    const set = this.sets[this.using];
    for (const d of this.dials) d.write(set.get(d.id) ?? this.originals.get(d.id)!);
  }

  changed(id: string): boolean {
    return this.sets[this.using].has(id);
  }

  /** The dials turned in this set, for whoever writes them into the code. */
  report(): string {
    const turned = this.dials.filter((d) => this.changed(d.id));
    if (turned.length === 0) return `AURELITH tuning, set ${this.using}: nothing changed.`;
    const rows = turned.map((d) => `- ${d.group}, ${d.name}: ${d.file}, ${d.constant}: ${dialText(d, this.originals.get(d.id)!)} → ${dialText(d, this.sets[this.using].get(d.id)!)}`);
    return [`AURELITH tuning, set ${this.using}, ${turned.length} changed:`, ...rows].join('\n');
  }

  /** Out of the Training Grounds: every number as it was, both sets empty. */
  restore(): void {
    this.sets.A.clear();
    this.sets.B.clear();
    this.using = 'A';
    this.apply();
  }
}
