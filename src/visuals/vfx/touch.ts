/**
 * #128: every effect says where it is as it appears, so the world can make room
 * for it (the grass lies down under a skill). One listener, set by the game;
 * `r` is the effect's half width in metres.
 */
type Touch = (x: number, y: number, z: number, r: number) => void;

let listener: Touch | null = null;

export function onTouch(next: Touch | null): void {
  listener = next;
}

export function touch(x: number, y: number, z: number, r: number): void {
  listener?.(x, y, z, r);
}

/** Along a path, about a metre apart. */
export function touchPath(points: ArrayLike<{ x: number; y: number; z: number; distanceTo?: unknown }>, count: number, r: number): void {
  if (!listener) return;
  for (let i = 1; i < count; i++) {
    const a = points[i - 1];
    const b = points[i];
    const steps = Math.min(60, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.1)));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps;
      listener(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, r);
    }
  }
}
