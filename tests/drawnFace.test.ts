import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DrawnFace } from '../src/visuals/vrm/drawnFace';

/** A VRM 0 head: joints without turns, looking along −Z. */
function body(eyeName = 'J_Adj_L_FaceEye'): { mesh: THREE.SkinnedMesh; root: THREE.Group; head: THREE.Bone } {
  const root = new THREE.Group();
  const head = new THREE.Bone();
  head.name = 'Head';
  head.position.set(0, 1.62, 0);
  const eye = new THREE.Bone();
  eye.name = eyeName;
  eye.position.set(-0.018, 0.053, -0.025);
  head.add(eye);
  root.add(head);
  root.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.bind(new THREE.Skeleton([head]), new THREE.Matrix4());
  return { mesh, root, head };
}

function look(face: DrawnFace, root: THREE.Object3D, x: number, y: number, z: number): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.updateMatrixWorld(true);
  face.watch(camera);
  return face.uniforms.uFaceView.value;
}

describe('drawn faces (#154)', () => {
  it('finds the skull and the eyes in the bind pose, even when the body is already posed', () => {
    const { mesh, root, head } = body();
    head.rotation.y = 1;
    root.position.set(9, 2, 9);
    root.updateMatrixWorld(true);
    const { uFaceMid, uFaceIris } = (DrawnFace.of(mesh) as DrawnFace).uniforms;
    expect(uFaceMid.value.y).toBeCloseTo(1.673, 3);
    expect(uFaceIris.value.x).toBeCloseTo(0.036, 3);
    expect(uFaceIris.value.z).toBeLessThan(-0.05);
  });

  it('sees the watcher from the head: moving, turning and scaling the body changes nothing in front of it', () => {
    const { mesh, root } = body();
    const face = DrawnFace.of(mesh) as DrawnFace;
    const before = look(face, root, 0, 1.673, -2).clone();
    expect(before.z).toBeCloseTo(-2, 4);
    root.position.set(40, 3, -7);
    root.rotation.y = Math.PI / 2;
    root.scale.setScalar(2);
    // Two metres before a face twice the size, which now looks along −X.
    const after = look(face, root, 40 - 4, 3 + 1.673 * 2, -7);
    expect(after.distanceTo(before)).toBeLessThan(1e-4);
  });

  it('leaves a body without eyes as it is', () => {
    expect(DrawnFace.of(body('hair_01').mesh)).toBeNull();
  });
});
