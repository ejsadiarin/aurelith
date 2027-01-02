import type * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader } from '../../assets/AssetLoader';
import { armourTexture } from './armourLook';
import { readSuit, type SuitModel } from './wear';

export { suitAhead } from './wear';

const ready = new Map<string, Promise<SuitModel | null>>();

/** A suit of armour to be worn (#295), fetched once; null where its files are missing. */
export function loadSuit(assets: AssetLoader, id: string): Promise<SuitModel | null> {
  const name = `armour-${id}`;
  let suit = ready.get(name);
  if (!suit) {
    suit = Promise.all([assets.load<GLTF>(name), ...['color', 'normal', 'orm'].map((kind) => assets.load<THREE.Texture>(`${name}-${kind}`))] as const).then(([gltf, color, normal, orm]) =>
      gltf && color && normal && orm ? readSuit((gltf as GLTF).scene, { color: armourTexture(color as THREE.Texture, true), normal: armourTexture(normal as THREE.Texture, false), orm: armourTexture(orm as THREE.Texture, false) }) : null,
    ).catch(() => null);
    ready.set(name, suit);
  }
  return suit;
}
