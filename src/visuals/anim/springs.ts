/**
 * Exact springs (#76): the closed-form step of a damped spring, so secondary
 * motion looks the same at 30, 60 and 144 fps.
 */
export interface Spring {
  x: number;
  v: number;
}

export const spring = (x = 0): Spring => ({ x, v: 0 });

/**
 * Advance `s` toward `target`. `hz` is the undamped frequency and `damping`
 * the ratio: 1 settles without overshoot, 0.4–0.7 overshoots and settles.
 */
export function stepSpring(s: Spring, target: number, hz: number, damping: number, dt: number): number {
  if (dt <= 0) return s.x;
  const w = hz * Math.PI * 2;
  const x = s.x - target;
  const v = s.v;
  if (damping >= 0.999) {
    const e = Math.exp(-w * dt);
    const b = v + w * x;
    s.x = target + (x + b * dt) * e;
    s.v = (v - w * b * dt) * e;
    return s.x;
  }
  const k = damping * w;
  const wd = w * Math.sqrt(1 - damping * damping);
  const e = Math.exp(-k * dt);
  const c = Math.cos(wd * dt);
  const n = Math.sin(wd * dt);
  const b = (v + k * x) / wd;
  s.x = target + e * (x * c + b * n);
  s.v = e * (v * c - (k * b + wd * x) * n);
  return s.x;
}
