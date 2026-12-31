import * as THREE from 'three';

/**
 * Darkness round somebody whose anger is felt (#281): `AirPass` drains the picture of light and colour, the more the farther from `at`,
 * and lets what burns cold stand; `RoyalHall` puts out its windows and turns its fires. No lamp is added. Whoever darkens the air sets it every frame.
 */
export const gloom = {
  at: new THREE.Vector3(0, -1e4, 0),
  /** 0 the day as it is … 1 wholly dark. */
  dark: 0,
  /** Cold light of a flame on what stands near it. */
  light: 0,
};
