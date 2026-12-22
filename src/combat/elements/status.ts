/**
 * Statuses and reactions on one target (#77). Pure and deterministic: the same
 * state and event always give the same result, no clock and no randomness.
 *
 * `stepElements(state, event, traits, out)` updates `state` in place and fills
 * `out` (the per-frame path: no allocation). `reduceElements` is the same step
 * on a copy: (state, event) → (state, effects).
 */
import type { ElementAttack } from './table';
import { isHeavy, type BlowWeight, type OwnerId, type ReactionId, type StatusId, type TeamId } from './types';

export const STATUS = {
  burning: { duration: 4, maxStacks: 3, /** Damage over time, as a share of the hit that lit it. */ share: 0.12, tick: 0.5 },
  soaked: { duration: 6, slow: 0.88 },
  chilled: { duration: 4, maxStacks: 3, slow: [1, 0.8, 0.7, 0.62] },
  /** `chip`: a medium blow shortens the hold; `immune`: seconds before it can freeze again. */
  frozen: { duration: 2.6, chip: 0.35, immune: 4, partialSlow: 0.5 },
  charged: { duration: 5, maxStacks: 3 },
  /** Partial potency (basics) fades this fast (per s). */
  buildDecay: 0.2,
  /** Conduct and spread keep their status, so they rest this long between two (s). */
  lock: 1.2,
} as const;

/** What each reaction does to the blow that caused it. */
export const REACTION = {
  steam: { mult: 1.35 },
  shatter: { mult: 1.5, partialMult: 1.2 },
  melt: { mult: 1.2 },
  spread: { mult: 1.15, radius: 5.5, share: 0.6 },
  conduct: { arcs: 3, radius: 8, share: 0.2 },
  discharge: { arcs: 1, radius: 6, share: 0.15 },
} as const;

export interface StatusSlot {
  /** Seconds left; 0 = not present. */
  t: number;
  stacks: number;
  owner: OwnerId;
  team: TeamId;
}

export interface ElementState {
  burning: StatusSlot;
  soaked: StatusSlot;
  chilled: StatusSlot;
  frozen: StatusSlot;
  charged: StatusSlot;
  /** Fire damage still to come, and the time to its next tick. */
  burnPool: number;
  burnTick: number;
  /** A boss is never held: "frozen" only slows it and makes it brittle. */
  brittle: boolean;
  /** Seconds before it can be frozen again. */
  thaw: number;
  /** Built-up partial potency, for the element it belongs to. */
  build: number;
  buildElement: string;
  conductLock: number;
  spreadLock: number;
}

/** How a target takes statuses. */
export interface ElementTraits {
  /** Can be held by ice (bosses can't). */
  freezes: boolean;
  /** Multiplies status durations (1 = full). */
  hold: number;
  /** Multiplies burn damage. */
  burn: number;
}

export const NORMAL: ElementTraits = { freezes: true, hold: 1, burn: 1 };
/** Golems, vanguards, the Colossus dummy: they shake things off sooner. */
export const STURDY: ElementTraits = { freezes: true, hold: 0.65, burn: 1 };
export const BOSS: ElementTraits = { freezes: false, hold: 0.6, burn: 0.7 };
/** The hero: never held; fire is scaled by the caller. */
export const HERO_TRAITS: ElementTraits = { freezes: false, hold: 0.6, burn: 1 };

export type ElementEvent =
  | { type: 'hit'; attack: ElementAttack; weight: BlowWeight; amount: number; owner: OwnerId; team: TeamId }
  /** Standing in a surface: `burn` is the fire's damage per second there. */
  | { type: 'touch'; surface: 'burning' | 'wet' | 'ice'; burn: number; owner: OwnerId; team: TeamId }
  /** Fire carried over by wind: takes `pool` as burn damage. */
  | { type: 'ignite'; pool: number; owner: OwnerId; team: TeamId }
  | { type: 'tick'; dt: number }
  | { type: 'clear' };

export interface ElementEffects {
  /** Multiplies the blow's damage (reactions). */
  mult: number;
  reaction: ReactionId | null;
  /** A discharge can ride along with another reaction. */
  discharge: boolean;
  /** Status gained by this event (for callouts). */
  gained: StatusId | null;
  /** Arcs to other targets: conduct (soaked ones only) or discharge. */
  arcs: number;
  arcShare: number;
  arcRadius: number;
  /** Burn pool to hand to targets around (spread). */
  spreadPool: number;
  spreadRadius: number;
  /** Damage over time due now. */
  dot: number;
  /** The ice let go by itself. */
  thawed: boolean;
}

const slot = (): StatusSlot => ({ t: 0, stacks: 0, owner: 0, team: 'dawn' });

export function createElementState(): ElementState {
  return {
    burning: slot(),
    soaked: slot(),
    chilled: slot(),
    frozen: slot(),
    charged: slot(),
    burnPool: 0,
    burnTick: 0,
    brittle: false,
    thaw: 0,
    build: 0,
    buildElement: '',
    conductLock: 0,
    spreadLock: 0,
  };
}

export function createEffects(): ElementEffects {
  return { mult: 1, reaction: null, discharge: false, gained: null, arcs: 0, arcShare: 0, arcRadius: 0, spreadPool: 0, spreadRadius: 0, dot: 0, thawed: false };
}

function resetEffects(out: ElementEffects): void {
  out.mult = 1;
  out.reaction = null;
  out.discharge = false;
  out.gained = null;
  out.arcs = 0;
  out.arcShare = 0;
  out.arcRadius = 0;
  out.spreadPool = 0;
  out.spreadRadius = 0;
  out.dot = 0;
  out.thawed = false;
}

function drop(s: StatusSlot): void {
  s.t = 0;
  s.stacks = 0;
}

function set(s: StatusSlot, seconds: number, stacks: number, max: number, owner: OwnerId, team: TeamId): boolean {
  const fresh = s.t <= 0;
  s.t = Math.max(s.t, seconds);
  s.stacks = Math.min(max, fresh ? stacks : s.stacks + stacks);
  s.owner = owner;
  s.team = team;
  return fresh;
}

function clearAll(state: ElementState): void {
  drop(state.burning);
  drop(state.soaked);
  drop(state.chilled);
  drop(state.frozen);
  drop(state.charged);
  state.burnPool = 0;
  state.burnTick = 0;
  state.brittle = false;
  state.thaw = 0;
  state.build = 0;
  state.buildElement = '';
  state.conductLock = 0;
  state.spreadLock = 0;
}

function ignite(state: ElementState, pool: number, traits: ElementTraits, owner: OwnerId, team: TeamId, stacks: number): boolean {
  const fresh = set(state.burning, STATUS.burning.duration * traits.hold, stacks, STATUS.burning.maxStacks, owner, team);
  if (fresh) state.burnTick = STATUS.burning.tick;
  state.burnPool += pool * traits.burn;
  return fresh;
}

/** Held by ice, or (a boss) slowed and brittle. */
function freeze(state: ElementState, traits: ElementTraits, owner: OwnerId, team: TeamId): void {
  drop(state.soaked);
  drop(state.chilled);
  set(state.frozen, STATUS.frozen.duration * traits.hold, 1, 1, owner, team);
  state.brittle = !traits.freezes;
}

function unfreeze(state: ElementState): void {
  drop(state.frozen);
  state.brittle = false;
  state.thaw = STATUS.frozen.immune;
}

function hit(state: ElementState, e: Extract<ElementEvent, { type: 'hit' }>, traits: ElementTraits, out: ElementEffects): void {
  const { attack, owner, team } = e;
  // A heavy blow on ice breaks it, whatever the element: nothing else happens.
  if (state.frozen.t > 0) {
    if (isHeavy(e.weight)) {
      out.mult = state.brittle ? REACTION.shatter.partialMult : REACTION.shatter.mult;
      out.reaction = 'shatter';
      unfreeze(state);
      return;
    }
    if (attack.element === 'solar' && attack.potency >= 1) {
      out.mult = REACTION.melt.mult;
      out.reaction = 'melt';
      unfreeze(state);
      set(state.soaked, STATUS.soaked.duration * 0.6 * traits.hold, 1, 1, owner, team);
      return;
    }
    // Lighter blows chip at it; they neither build up nor react.
    if (e.weight === 'medium') state.frozen.t = Math.max(0.05, state.frozen.t - STATUS.frozen.chip);
    return;
  }
  // A solid blow lets a charged target's arc go (lightning only charges further).
  if (state.charged.t > 0 && attack.element !== 'storm' && e.weight !== 'light') {
    out.discharge = true;
    out.arcs = REACTION.discharge.arcs;
    out.arcShare = REACTION.discharge.share;
    out.arcRadius = REACTION.discharge.radius;
    if (--state.charged.stacks <= 0) drop(state.charged);
  }
  if (attack.potency <= 0) return;
  if (attack.potency < 1) {
    if (state.buildElement !== attack.element) {
      state.buildElement = attack.element;
      state.build = 0;
    }
    state.build += attack.potency;
    if (state.build < 1 - 1e-6) return;
    state.build = 0;
  }
  switch (attack.element) {
    case 'solar': {
      if (state.soaked.t > 0) {
        out.mult = REACTION.steam.mult;
        out.reaction = 'steam';
        drop(state.soaked);
      } else if (state.chilled.t > 0) {
        out.mult = REACTION.melt.mult;
        out.reaction = 'melt';
        drop(state.chilled);
        set(state.soaked, STATUS.soaked.duration * 0.5 * traits.hold, 1, 1, owner, team);
      } else {
        // A build-up blow burns for the whole string that lit it.
        const share = STATUS.burning.share / Math.min(1, attack.potency);
        if (ignite(state, e.amount * share, traits, owner, team, 1)) out.gained = 'burning';
      }
      return;
    }
    case 'tide': {
      if (state.burning.t > 0) {
        out.mult = REACTION.steam.mult;
        out.reaction = 'steam';
        drop(state.burning);
        state.burnPool = 0;
      } else if (state.chilled.t > 0 && state.thaw <= 0) {
        out.reaction = 'freeze';
        freeze(state, traits, owner, team);
      } else if (set(state.soaked, STATUS.soaked.duration * traits.hold, 1, 1, owner, team)) out.gained = 'soaked';
      return;
    }
    case 'frost': {
      if (state.soaked.t > 0 && state.thaw <= 0) {
        out.reaction = 'freeze';
        freeze(state, traits, owner, team);
      } else if (state.burning.t > 0) {
        // Cold just puts the fire out.
        drop(state.burning);
        state.burnPool = 0;
      } else if (set(state.chilled, STATUS.chilled.duration * traits.hold, 1, STATUS.chilled.maxStacks, owner, team)) out.gained = 'chilled';
      return;
    }
    case 'storm': {
      if (state.soaked.t > 0 && state.conductLock <= 0) {
        out.reaction = 'conduct';
        out.arcs = REACTION.conduct.arcs;
        out.arcShare = REACTION.conduct.share;
        out.arcRadius = REACTION.conduct.radius;
        state.conductLock = STATUS.lock;
      }
      if (set(state.charged, STATUS.charged.duration * traits.hold, 1, STATUS.charged.maxStacks, owner, team)) out.gained = 'charged';
      return;
    }
    case 'gale': {
      if (state.burning.t > 0 && state.spreadLock <= 0) {
        out.mult = REACTION.spread.mult;
        out.reaction = 'spread';
        out.spreadRadius = REACTION.spread.radius;
        out.spreadPool = Math.max(state.burnPool, e.amount * STATUS.burning.share) * REACTION.spread.share;
        state.spreadLock = STATUS.lock;
        // Fanned: the fire here burns on.
        state.burning.t = Math.max(state.burning.t, STATUS.burning.duration * traits.hold);
      }
      return;
    }
    default:
      return;
  }
}

function touch(state: ElementState, e: Extract<ElementEvent, { type: 'touch' }>, traits: ElementTraits, out: ElementEffects): void {
  if (state.frozen.t > 0) return;
  const { owner, team } = e;
  if (e.surface === 'burning') {
    if (state.soaked.t > 0) return; // Wet clothes: the ground fire can't take hold.
    drop(state.chilled);
    // The ground's fire is a rate: keep a second's worth in the pool.
    const before = state.burnPool;
    if (ignite(state, 0, traits, owner, team, state.burning.t > 0 ? 0 : 1)) out.gained = 'burning';
    state.burnPool = Math.max(before, e.burn * STATUS.burning.duration * traits.hold * traits.burn);
  } else if (e.surface === 'wet') {
    if (state.burning.t > 0) {
      drop(state.burning);
      state.burnPool = 0;
      out.reaction = 'steam';
      return;
    }
    if (set(state.soaked, STATUS.soaked.duration * 0.5 * traits.hold, 1, 1, owner, team)) out.gained = 'soaked';
  } else {
    if (state.burning.t > 0) return;
    const fresh = set(state.chilled, STATUS.chilled.duration * 0.5 * traits.hold, state.chilled.t > 0 ? 0 : 1, STATUS.chilled.maxStacks, owner, team);
    if (fresh) out.gained = 'chilled';
  }
}

function tick(state: ElementState, dt: number, out: ElementEffects): void {
  const b = state.burning;
  if (b.t > 0) {
    const left = b.t;
    b.t = Math.max(0, b.t - dt);
    state.burnTick -= dt;
    if (state.burnTick <= 0 || b.t === 0) {
      const share = b.t === 0 ? 1 : Math.min(1, STATUS.burning.tick / Math.max(STATUS.burning.tick, left));
      out.dot = state.burnPool * share;
      state.burnPool -= out.dot;
      state.burnTick += STATUS.burning.tick;
    }
    if (b.t === 0) {
      drop(b);
      state.burnPool = 0;
    }
  }
  const s = state.soaked;
  if (s.t > 0 && (s.t -= dt) <= 0) drop(s);
  const c = state.chilled;
  if (c.t > 0 && (c.t -= dt) <= 0) drop(c);
  const q = state.charged;
  if (q.t > 0 && (q.t -= dt) <= 0) drop(q);
  if (state.frozen.t > 0) {
    state.frozen.t -= dt;
    if (state.frozen.t <= 0) {
      unfreeze(state);
      out.thawed = true;
    }
  } else if (state.thaw > 0) state.thaw = Math.max(0, state.thaw - dt);
  if (state.build > 0) state.build = Math.max(0, state.build - STATUS.buildDecay * dt);
  if (state.conductLock > 0) state.conductLock = Math.max(0, state.conductLock - dt);
  if (state.spreadLock > 0) state.spreadLock = Math.max(0, state.spreadLock - dt);
}

/** One rule step, in place. Returns `out`. */
export function stepElements(state: ElementState, event: ElementEvent, traits: ElementTraits, out: ElementEffects): ElementEffects {
  resetEffects(out);
  switch (event.type) {
    case 'hit':
      hit(state, event, traits, out);
      break;
    case 'touch':
      touch(state, event, traits, out);
      break;
    case 'ignite':
      if (state.frozen.t <= 0 && state.soaked.t <= 0 && ignite(state, event.pool, traits, event.owner, event.team, 1)) out.gained = 'burning';
      break;
    case 'tick':
      tick(state, event.dt, out);
      break;
    case 'clear':
      clearAll(state);
      break;
  }
  return out;
}

export function cloneElementState(s: ElementState): ElementState {
  return { ...s, burning: { ...s.burning }, soaked: { ...s.soaked }, chilled: { ...s.chilled }, frozen: { ...s.frozen }, charged: { ...s.charged } };
}

/** (state, event) → (state, effects), leaving the input untouched. */
export function reduceElements(state: ElementState, event: ElementEvent, traits: ElementTraits = NORMAL): { state: ElementState; effects: ElementEffects } {
  const next = cloneElementState(state);
  return { state: next, effects: stepElements(next, event, traits, createEffects()) };
}

/** Movement multiplier of the statuses (0 while held by ice). */
export function statusSlow(state: ElementState): number {
  if (state.frozen.t > 0) return state.brittle ? STATUS.frozen.partialSlow : 0;
  let k = 1;
  if (state.soaked.t > 0) k = Math.min(k, STATUS.soaked.slow);
  if (state.chilled.t > 0) k = Math.min(k, STATUS.chilled.slow[state.chilled.stacks] ?? 1);
  return k;
}

/** Held in place by ice. */
export function isHeld(state: ElementState): boolean {
  return state.frozen.t > 0 && !state.brittle;
}

export function hasStatus(state: ElementState): boolean {
  return state.burning.t > 0 || state.soaked.t > 0 || state.chilled.t > 0 || state.frozen.t > 0 || state.charged.t > 0;
}
