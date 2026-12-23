/**
 * Ability animation timeline (#12): windup → release → active → recovery,
 * with clip-time event markers that drive gameplay.
 *
 * Damage, VFX and sound fire from `release` (and any extra markers) as the
 * timeline crosses them, on the same clock that poses the hero, so the
 * animation and the hit can never desync. Pure: no three.js.
 */

import type { SwingSpec } from './swings';

export type ActionLayer = 'upper' | 'full';
export type ActionPhase = 'windup' | 'active' | 'recovery' | 'done';

/** One authored stage: a clip played from `from` for `duration` seconds of action time. */
export interface ActionStage {
  clip: string;
  from: number;
  duration: number;
  rate?: number;
}

export interface ActionAnim {
  /** The main clip (after any `pre` stage). */
  clip: string;
  /** Clip time the main stage starts from. */
  from?: number;
  layer: ActionLayer;
  /** Seconds from start to the release marker (end of anticipation). */
  windup: number;
  /** Seconds the release pose/strike is live (smears show here). */
  active: number;
  /** Seconds of follow-through after the active window. */
  recovery: number;
  /** Seconds after which dash/jump may cancel the recovery (≥ windup). */
  cancelableAfter: number;
  /** Clip playback speed. */
  speed?: number;
  /** Hold the player still until recovery (big arts). */
  rootLock?: boolean;
  /** Draw a weapon smear during the active window. */
  smear?: boolean;
  /** An optional lead-in stage played before the main clip (e.g. crossed arms). */
  pre?: ActionStage;
  /** Extra markers in action seconds, besides `release` (= windup). */
  events?: Record<string, number>;

  /** #89: the weapon's own path through a basic attack; `clip` only carries legs and torso under it. */
  swing?: SwingSpec;

  /** #86: a bare-hand basic leaves from this hand (or between both), not the weapon's crystal. */
  hand?: 'l' | 'r' | 'both';

  // --- Look only (#76): none of these change when gameplay fires.
  /**
   * Pose timing: [action seconds, clip seconds] pairs. The pose rushes into
   * the anticipation, whips through the strike and holds its end. Replaces the
   * linear `from + t × speed`.
   */
  keys?: ReadonlyArray<readonly [number, number]>;
  /** Seconds the pose blends in from whatever was showing (default from the windup). */
  blend?: number;
  /**
   * Follow-through after the action ends while nothing else takes over: `clip`
   * (default the action's own) plays on to `to` over `seconds`, so a combo
   * chains from the held pose instead of from idle.
   */
  tail?: { seconds: number; clip?: string; from?: number; to: number };
  /** A full body turn about the hips toward the travel (backflip, aerial). `turns` 0 only takes the feet off the ground; `tilt` (radians) tips the body forward at the top of it. */
  flip?: { from: number; to: number; hop: number; turns?: number; tilt?: number };
}

/** Pose modifiers of an action at one moment. */
export interface ActionPosture {
  clip: string;
  time: number;
  /** Body turn about the hips, radians. */
  turn: number;
  /** Hips lifted off the ground, metres. */
  hop: number;
}

export type ActionHandlers = Partial<Record<string, () => void>>;

interface Running {
  id: string;
  spec: ActionAnim;
  handlers: ActionHandlers;
  t: number;
  /** Markers sorted by time; `next` indexes the first unfired one. */
  markers: Array<{ name: string; at: number }>;
  next: number;
}

export function actionLength(spec: ActionAnim): number {
  return spec.windup + spec.active + spec.recovery;
}

export class ActionTimeline {
  private running: Running | null = null;

  /** Start an action. A pending action is flushed first: its unfired markers fire now, so spent focus always lands. */
  start(id: string, spec: ActionAnim, handlers: ActionHandlers = {}): void {
    this.flush();
    const markers = [{ name: 'release', at: spec.windup }];
    for (const [name, at] of Object.entries(spec.events ?? {})) markers.push({ name, at });
    markers.sort((a, b) => a.at - b.at);
    this.running = { id, spec, handlers, t: 0, markers, next: 0 };
  }

  /** Advance by `dt` seconds, firing every marker crossed (in order). */
  update(dt: number): void {
    const run = this.running;
    if (!run) return;
    run.t += Math.max(0, dt);
    this.fireUntil(run, run.t);
    if (run.t >= actionLength(run.spec) && run.next >= run.markers.length) {
      this.running = null;
      run.handlers.end?.();
    }
  }

  /** Fire any unfired markers now and end the action. */
  flush(): void {
    const run = this.running;
    if (!run) return;
    this.running = null;
    this.fireUntil(run, Infinity);
    run.handlers.end?.();
  }

  /**
   * Drop the action without firing pending markers (death, respawn). Use
   * `tryCancel` for player cancels, which respect the cancel window.
   */
  abort(): void {
    this.running = null;
  }

  /** Cancel the recovery if the cancel window is open. Returns whether it cancelled. */
  tryCancel(): boolean {
    const run = this.running;
    if (!run) return true;
    if (run.t < run.spec.cancelableAfter) return false;
    this.flush();
    return true;
  }

  get id(): string | null {
    return this.running?.id ?? null;
  }

  get spec(): ActionAnim | null {
    return this.running?.spec ?? null;
  }

  get time(): number {
    return this.running?.t ?? 0;
  }

  get phase(): ActionPhase {
    const run = this.running;
    if (!run) return 'done';
    if (run.t < run.spec.windup) return 'windup';
    if (run.t < run.spec.windup + run.spec.active) return 'active';
    return 'recovery';
  }

  get cancelable(): boolean {
    const run = this.running;
    return !run || run.t >= run.spec.cancelableAfter;
  }

  /** Root-locking arts hold the player until their recovery starts. */
  get rootLocked(): boolean {
    const run = this.running;
    return Boolean(run?.spec.rootLock) && (this.phase === 'windup' || this.phase === 'active');
  }

  /**
   * The clip and clip time to pose at the current action time, including the
   * optional lead-in stage.
   */
  pose(): ActionPosture | null {
    const run = this.running;
    if (!run) return null;
    return poseAt(run.spec, run.t);
  }

  private fireUntil(run: Running, t: number): void {
    // The epsilon absorbs float drift from summing fixed steps (12 × 1/60 < 0.2).
    while (run.next < run.markers.length && run.markers[run.next].at <= t + 1e-6) {
      const marker = run.markers[run.next++];
      run.handlers[marker.name]?.();
    }
  }
}

/** Clip, clip time and body turn for an action at action time `t`. */
export function poseAt(spec: ActionAnim, t: number): ActionPosture {
  let turn = 0;
  let hop = 0;
  if (spec.flip) {
    const u = Math.min(1, Math.max(0, (t - spec.flip.from) / (spec.flip.to - spec.flip.from)));
    turn = u * u * (3 - 2 * u) * Math.PI * 2 * (spec.flip.turns ?? 1) + Math.sin(Math.PI * u) * (spec.flip.tilt ?? 0);
    hop = 4 * u * (1 - u) * spec.flip.hop;
  }
  const speed = spec.speed ?? 1;
  if (spec.pre && t < spec.pre.duration) {
    return { clip: spec.pre.clip, time: spec.pre.from + t * (spec.pre.rate ?? 1), turn, hop };
  }
  if (spec.keys) return { clip: spec.clip, time: keyedTime(spec.keys, t), turn, hop };
  const local = spec.pre ? t - spec.pre.duration : t;
  return { clip: spec.clip, time: (spec.from ?? 0) + local * speed, turn, hop };
}

/** Monotone cubic through the pose keys (Fritsch–Carlson): no overshoot, no kinks. */
export function keyedTime(keys: ReadonlyArray<readonly [number, number]>, t: number): number {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && keys[i + 1][0] <= t) i++;
  const slope = (k: number): number => (k < 0 || k >= n - 1 ? 0 : (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]));
  const tangent = (k: number): number => {
    if (k === 0) return slope(0);
    if (k === n - 1) return slope(n - 2);
    const a = slope(k - 1);
    const b = slope(k);
    // Harmonic mean: flat where a hold meets a strike.
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = keys[i + 1][0] - keys[i][0];
  const u = (t - keys[i][0]) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * keys[i][1] +
    (u3 - 2 * u2 + u) * h * tangent(i) +
    (-2 * u3 + 3 * u2) * keys[i + 1][1] +
    (u3 - u2) * h * tangent(i + 1)
  );
}
