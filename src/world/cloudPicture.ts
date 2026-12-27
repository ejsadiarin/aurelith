import * as THREE from 'three';

let shared: Promise<THREE.Texture | null> | null = null;

/** clouds.webp, painted for the sky, the cloud towers and the chimneys' smoke: one picture on the card for all three. */
export function cloudPicture(): Promise<THREE.Texture | null> {
  shared ??= new Promise((resolve) => {
    new THREE.TextureLoader().load(
      `${import.meta.env.BASE_URL ?? '/'}assets/world/clouds.webp`,
      (t) => {
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = 4;
        resolve(t);
      },
      undefined,
      () => resolve(null),
    );
  });
  return shared;
}
