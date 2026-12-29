/**
 * Loot left on the ground (#58): when the backpack is full a relic or draught
 * stays where it fell, marked by a rarity-coloured gem and a thin light shaft.
 * Walk up and press Interact to take it once there is room. Piles belong to the
 * session (not the save); the oldest is lost past `MAX_PILES`.
 */
import * as THREE from 'three';
import { RARITY_META } from '../game/content';
import { CONSUMABLES } from '../game/inventory';
import type { Rarity, SavedBagEntry } from '../game/types';

export const MAX_PILES = 12;

export interface GroundPile {
  id: number;
  entry: SavedBagEntry;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  phase: number;
}

export function pileName(entry: SavedBagEntry): string {
  return entry.kind === 'gear' ? entry.item.name : `${CONSUMABLES[entry.id].name}${entry.count > 1 ? ` ×${entry.count}` : ''}`;
}

function pileRarity(entry: SavedBagEntry): Rarity {
  return entry.kind === 'gear' ? entry.item.rarity : CONSUMABLES[entry.id].rarity;
}

export class GroundLoot {
  private readonly piles: GroundPile[] = [];
  private readonly gemGeometry = new THREE.OctahedronGeometry(0.2, 0);
  private readonly shaftGeometry = new THREE.CylinderGeometry(0.05, 0.16, 2.6, 10, 1, true);
  private readonly materials = new Map<Rarity, { gem: THREE.MeshStandardMaterial; shaft: THREE.MeshBasicMaterial }>();
  private nextId = 1;

  constructor(private readonly scene: THREE.Scene) {
    this.shaftGeometry.translate(0, 1.3, 0);
  }

  get count(): number {
    return this.piles.length;
  }

  list(): readonly GroundPile[] {
    return this.piles;
  }

  drop(entry: SavedBagEntry, x: number, y: number, z: number): GroundPile {
    while (this.piles.length >= MAX_PILES) this.removeAt(0);
    const mats = this.materialsFor(pileRarity(entry));
    const group = new THREE.Group();
    const gem = new THREE.Mesh(this.gemGeometry, mats.gem);
    gem.name = 'gem';
    gem.position.y = 0.45;
    gem.castShadow = false;
    const shaft = new THREE.Mesh(this.shaftGeometry, mats.shaft);
    shaft.renderOrder = 2;
    group.add(gem, shaft);
    group.position.set(x, y, z);
    this.scene.add(group);
    const pile: GroundPile = { id: this.nextId++, entry, x, y, z, group, phase: this.nextId * 1.7 };
    this.piles.push(pile);
    return pile;
  }

  /** The nearest pile within `radius` on the ground plane. */
  nearest(x: number, z: number, radius: number): GroundPile | null {
    let best: GroundPile | null = null;
    let bestD = radius;
    for (const pile of this.piles) {
      const d = Math.hypot(pile.x - x, pile.z - z);
      if (d <= bestD) {
        bestD = d;
        best = pile;
      }
    }
    return best;
  }

  /** Every pile, for a click on one. */
  each(visit: (pile: GroundPile) => void): void {
    for (const pile of this.piles) visit(pile);
  }

  take(id: number): SavedBagEntry | null {
    const index = this.piles.findIndex((pile) => pile.id === id);
    if (index < 0) return null;
    const entry = this.piles[index].entry;
    this.removeAt(index);
    return entry;
  }

  /** Bob and spin by absolute time (no per-frame allocation). */
  update(elapsed: number): void {
    for (const pile of this.piles) {
      const gem = pile.group.children[0];
      gem.position.y = 0.45 + Math.sin(elapsed * 2.2 + pile.phase) * 0.08;
      gem.rotation.y = elapsed * 1.4 + pile.phase;
    }
  }

  clear(): void {
    while (this.piles.length) this.removeAt(this.piles.length - 1);
  }

  dispose(): void {
    this.clear();
    this.gemGeometry.dispose();
    this.shaftGeometry.dispose();
    for (const mats of this.materials.values()) {
      mats.gem.dispose();
      mats.shaft.dispose();
    }
    this.materials.clear();
  }

  private removeAt(index: number): void {
    const [pile] = this.piles.splice(index, 1);
    if (pile) this.scene.remove(pile.group);
  }

  private materialsFor(rarity: Rarity): { gem: THREE.MeshStandardMaterial; shaft: THREE.MeshBasicMaterial } {
    let mats = this.materials.get(rarity);
    if (!mats) {
      const color = new THREE.Color(RARITY_META[rarity].color);
      mats = {
        gem: new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.35, flatShading: true }),
        shaft: new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      };
      this.materials.set(rarity, mats);
    }
    return mats;
  }
}
