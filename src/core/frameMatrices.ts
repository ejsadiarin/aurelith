import * as THREE from 'three';

/**
 * #217: three works out the place of every node in the scene each frame, seen or not: thirty Hollow have 2500 bones.
 * While a frame is drawn, what is hidden is passed over with all it holds. Nothing is missed: a node that moves by
 * itself (`matrixAutoUpdate`) marks itself and all below it afresh the first time it is gone through again.
 * Whoever asks for matrices outside of the frame gets them as ever.
 */
const frame = { on: false };

const every = THREE.Object3D.prototype.updateMatrixWorld;
THREE.Object3D.prototype.updateMatrixWorld = function updateMatrixWorld(this: THREE.Object3D, force?: boolean): void {
  if (frame.on && !this.visible && this.matrixAutoUpdate) return;
  every.call(this, force);
};

const _sphere = new THREE.Sphere();
const _view = new THREE.Frustum();
const _m = new THREE.Matrix4();
const _hidden: THREE.Object3D[] = [];

/** Metres round a body in which its shadow may still fall into the picture. */
const SHADOW_REACH = 14;

/** Before `drawFrame`'s draw: take a body out of this frame if neither it nor its shadow can be in the picture. */
export function skipUnseen(root: THREE.Object3D, tall: number): void {
  if (!root.visible) return;
  _sphere.center.copy(root.position);
  _sphere.center.y += tall / 2;
  _sphere.radius = tall + SHADOW_REACH;
  if (_view.intersectsSphere(_sphere)) return;
  root.visible = false;
  _hidden.push(root);
}

/** Can a ball round (x, y, z) be in the picture `lookFrom` was given? */
export function inView(x: number, y: number, z: number, radius: number): boolean {
  _sphere.center.set(x, y, z);
  _sphere.radius = radius;
  return _view.intersectsSphere(_sphere);
}

export function lookFrom(camera: THREE.PerspectiveCamera): void {
  camera.updateMatrixWorld();
  _view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, _m.copy(camera.matrixWorld).invert()));
}

export function drawFrame(draw: () => void): void {
  frame.on = true;
  try {
    draw();
  } finally {
    frame.on = false;
    for (const root of _hidden) root.visible = true;
    _hidden.length = 0;
  }
}
