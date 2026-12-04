/**
 * Records the exact shapes hit queries use, so the Training Grounds can draw
 * them (#7 "Show hitboxes"). Recording is a no-op unless enabled, so the
 * gameplay hot path pays one boolean check.
 */
export type ProbeShape =
  | { kind: 'circle'; x: number; z: number; radius: number }
  | { kind: 'path'; points: Array<{ x: number; z: number }>; width: number }
  | { kind: 'cone'; x: number; z: number; facing: number; radius: number; halfAngle: number };

const MAX_PENDING = 64;

class HitProbe {
  enabled = false;
  private pending: ProbeShape[] = [];

  circle(x: number, z: number, radius: number): void {
    if (!this.enabled) return;
    this.push({ kind: 'circle', x, z, radius });
  }

  path(points: ReadonlyArray<{ x: number; z: number }>, width: number): void {
    if (!this.enabled || points.length === 0) return;
    this.push({ kind: 'path', points: points.map((p) => ({ x: p.x, z: p.z })), width });
  }

  cone(x: number, z: number, facing: number, radius: number, halfAngle: number): void {
    if (!this.enabled) return;
    this.push({ kind: 'cone', x, z, facing, radius, halfAngle });
  }

  drain(): ProbeShape[] {
    if (this.pending.length === 0) return EMPTY;
    const out = this.pending;
    this.pending = [];
    return out;
  }

  private push(shape: ProbeShape): void {
    if (this.pending.length >= MAX_PENDING) this.pending.shift();
    this.pending.push(shape);
  }
}

const EMPTY: ProbeShape[] = [];

export const hitProbe = new HitProbe();
