/**
 * Debris material presets (#5): how each kind of broken piece is shaped,
 * weighs, bounces and grips. Leaves are light particles, not rigid bodies.
 */
export type DebrisMaterialId = 'stone' | 'earth' | 'wood' | 'tile' | 'leaf';

export interface DebrisMaterial {
  /** Rendered with the rough rock mesh or the faceted plank/tile mesh. */
  mesh: 'rock' | 'plank';
  /** Simulated as a Rapier rigid body (false: a cheap fluttering particle). */
  rigid: boolean;
  friction: number;
  restitution: number;
  /** kg/m³ ÷ 1000 (Rapier density units are arbitrary but relative). */
  density: number;
  linearDamping: number;
  angularDamping: number;
  /** Size multipliers on the spawn size: long axis, thickness, width (each × 0.75..1.25). */
  shape: [number, number, number];
  /** Chance a piece becomes an elongated splinter (wood) or a flat shard. */
  splinterBias: number;
}

export const DEBRIS_MATERIALS: Record<DebrisMaterialId, DebrisMaterial> = {
  stone: {
    mesh: 'rock',
    rigid: true,
    friction: 0.8,
    restitution: 0.15,
    density: 2.4,
    linearDamping: 0.05,
    angularDamping: 0.35,
    shape: [1, 0.72, 0.86],
    splinterBias: 0,
  },
  earth: {
    mesh: 'rock',
    rigid: true,
    friction: 0.9,
    restitution: 0.08,
    density: 1.6,
    linearDamping: 0.12,
    angularDamping: 0.6,
    shape: [1, 0.62, 0.9],
    splinterBias: 0,
  },
  wood: {
    mesh: 'plank',
    rigid: true,
    friction: 0.8,
    restitution: 0.15,
    density: 0.7,
    linearDamping: 0.08,
    angularDamping: 0.3,
    shape: [2.6, 0.34, 0.46],
    splinterBias: 0.6,
  },
  tile: {
    mesh: 'plank',
    rigid: true,
    friction: 0.75,
    restitution: 0.12,
    density: 1.8,
    linearDamping: 0.08,
    angularDamping: 0.3,
    shape: [1.3, 0.16, 0.95],
    splinterBias: 0,
  },
  leaf: {
    mesh: 'plank',
    rigid: false,
    friction: 0,
    restitution: 0,
    density: 0.1,
    linearDamping: 2.6,
    angularDamping: 0,
    shape: [0.9, 0.08, 0.6],
    splinterBias: 0,
  },
};
