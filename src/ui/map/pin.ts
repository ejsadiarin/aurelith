/**
 * The player's own pin (#253): one spot of the open world, set on the map and shown on the minimap and in the view until the hero is
 * there. Kept in the browser beside the save, not in it.
 */
export interface Pin {
  x: number;
  z: number;
  /** What was pinned, or null for open ground. */
  name: string | null;
}

const KEY = 'aurelith.pin';
/** This near, the hero has arrived, m. */
export const PIN_REACHED = 7;

/** A pin read back, or null for whatever else is in there. Pure. */
export function readPin(text: string | null): Pin | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Partial<Pin> | null;
    if (!raw || !Number.isFinite(raw.x) || !Number.isFinite(raw.z)) return null;
    return { x: raw.x as number, z: raw.z as number, name: typeof raw.name === 'string' ? raw.name : null };
  } catch {
    return null;
  }
}

/** "140 m", "1.2 km". Pure. */
export function distanceText(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(metres / 5) * 5)} m`;
}

/** Where a sign for a point outside the view goes: on the edge of the box, toward it. `x`, `y` from the middle; `behind` the eye turns it over. Pure. */
export function onEdge(x: number, y: number, behind: boolean, halfW: number, halfH: number): { x: number; y: number; out: boolean } {
  let [ex, ey] = behind ? [-x, Math.abs(y) + halfH] : [x, y];
  if (!behind && Math.abs(ex) <= halfW && Math.abs(ey) <= halfH) return { x: ex, y: ey, out: false };
  const k = Math.min(halfW / Math.max(Math.abs(ex), 1e-3), halfH / Math.max(Math.abs(ey), 1e-3));
  ex *= k;
  ey *= k;
  return { x: ex, y: ey, out: true };
}

export class PinBoard {
  private pin: Pin | null = null;

  constructor() {
    try {
      this.pin = readPin(localStorage.getItem(KEY));
    } catch {
      // No storage: the pin lasts as long as the page.
    }
  }

  get at(): Readonly<Pin> | null {
    return this.pin;
  }

  set(pin: Pin | null): void {
    this.pin = pin;
    try {
      if (pin) localStorage.setItem(KEY, JSON.stringify(pin));
      else localStorage.removeItem(KEY);
    } catch {
      // As above.
    }
  }
}
