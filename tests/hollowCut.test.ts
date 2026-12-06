import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bakeBody } from '../src/visuals/hollow/bakeBody';
import { sliceSoup, soupBounds, soupVolume } from '../src/destruction/Slicer';
import { bodyPlane, planeCrossesBox, type StrokeSample } from '../src/destruction/SliceField';

/** #60: a slain Hollow's posed body baked into a soup and cut along the stroke. */
describe('bakeBody', () => {
  it('bakes a procedural body in world space with its material colour', () => {
    const root = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.5), new THREE.MeshStandardMaterial({ color: 0xff0000 }));
    box.position.set(0, 1, 0);
    root.add(box);
    root.position.set(10, 0, -4);
    const soup = bakeBody(root)!;
    expect(soup).not.toBeNull();
    expect(Math.abs(soupVolume(soup))).toBeCloseTo(1, 4);
    const b = soupBounds(soup);
    expect(b[0]).toBeCloseTo(9.5, 5);
    expect(b[4]).toBeCloseTo(2, 5);
    expect(b[5]).toBeCloseTo(-3.75, 5);
    expect(soup.colors[0]).toBeCloseTo(1, 5);
    expect(soup.colors[1]).toBeCloseTo(0, 5);
  });

  it('a cut keeps the volume and closes both halves', () => {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: 0x8899aa });
    // Torso, head and two arms: four primitives, four parts.
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.4), material);
    torso.position.y = 1.1;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), material);
    head.position.y = 1.75;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.7, 0.15), material);
    armL.position.set(-0.45, 1.1, 0);
    armL.rotation.z = 0.3;
    const armR = armL.clone();
    armR.position.x = 0.45;
    armR.rotation.z = -0.3;
    root.add(torso, head, armL, armR);
    const soup = bakeBody(root)!;
    expect(soup.parts.length / 2).toBe(4);
    const whole = Math.abs(soupVolume(soup));
    // A slanted stroke-like plane through the chest.
    const n = new THREE.Vector3(0.25, 1, -0.15).normalize();
    const d = n.dot(new THREE.Vector3(0, 1.2, 0));
    const cut = sliceSoup(soup, n.x, n.y, n.z, d);
    expect(cut.above).not.toBeNull();
    expect(cut.below).not.toBeNull();
    expect(cut.capArea).toBeGreaterThan(0.1);
    const above = soupVolume(cut.above!);
    const below = soupVolume(cut.below!);
    // Closed halves: each encloses a positive volume and together they make the whole.
    expect(above).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    expect(above + below).toBeCloseTo(whole, 3);
  });

  it('bakes a skinned body in its current pose, one part per dominant bone', () => {
    const geometry = new THREE.BoxGeometry(0.2, 2, 0.2, 1, 4, 1);
    const position = geometry.getAttribute('position');
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    for (let i = 0; i < position.count; i++) {
      // Lower half on the root bone, upper half on the second.
      const upper = position.getY(i) > 0.01;
      skinIndex.push(upper ? 1 : 0, 0, 0, 0);
      skinWeight.push(1, 0, 0, 0);
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    const rootBone = new THREE.Bone();
    const upperBone = new THREE.Bone();
    rootBone.add(upperBone);
    const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ color: 0xffffff }));
    mesh.add(rootBone);
    mesh.bind(new THREE.Skeleton([rootBone, upperBone]));
    const root = new THREE.Group();
    root.add(mesh);
    // Pose: the upper bone bends 90° about z (the top half lies along -x).
    upperBone.rotation.z = Math.PI / 2;
    const soup = bakeBody(root)!;
    expect(soup.parts.length / 2).toBe(2);
    const b = soupBounds(soup);
    // Bind pose spans y -1…1; posed, the top swings out to x ≈ -1.
    expect(b[0]).toBeLessThan(-0.9);
    expect(b[4]).toBeLessThan(0.2);
  });

  it('skips glow shells and faint glass', () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true })));
    root.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2 })));
    expect(bakeBody(root)).toBeNull();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.8 })));
    expect(bakeBody(root)!.parts.length / 2).toBe(1);
  });
});

describe('bodyPlane', () => {
  const eye = { x: 0, y: 5, z: 12 };
  const line = (z: number, y: number, hit: 0 | 1 | 2): StrokeSample[] => {
    const out: StrokeSample[] = [];
    for (let i = 0; i <= 20; i++) out.push({ x: -5 + i * 0.5, y: y + i * 0.02, z, hit });
    return out;
  };

  it('cuts through the part of the stroke that touched the body', () => {
    const plane = bodyPlane(line(0, 1, 2), eye, 0, 0, 0.5, 0, 1.8)!;
    expect(plane).not.toBeNull();
    expect(plane.ny).toBeGreaterThan(0);
    expect(planeCrossesBox(plane.nx, plane.ny, plane.nz, plane.d, 0, 0, 0, 0.3, 1.8)).toBe(true);
    // The eye lies in the plane.
    expect(plane.nx * eye.x + plane.ny * eye.y + plane.nz * eye.z - plane.d).toBeCloseTo(0, 5);
  });

  it('moves a plane that passes beside the body through its middle, at the same angle', () => {
    // Drawn on the ground well behind the body: the eye plane runs over its head.
    const samples = line(-30, 0, 1);
    const before = bodyPlane(samples, eye, 40, 40, 0.5, 0, 1.8)!;
    expect(planeCrossesBox(before.nx, before.ny, before.nz, before.d, 0, 0, 0, 0.3, 1.8)).toBe(false);
    const plane = bodyPlane(samples, eye, 0, 0, 0.5, 0, 1.8)!;
    expect(planeCrossesBox(plane.nx, plane.ny, plane.nz, plane.d, 0, 0, 0, 0.3, 1.8)).toBe(true);
    expect(plane.nx * 0 + plane.ny * 0.99 + plane.nz * 0 - plane.d).toBeCloseTo(0, 5);
  });

  it('is null for a stroke with no length', () => {
    expect(bodyPlane([{ x: 0, y: 1, z: 0, hit: 2 }], eye, 0, 0, 0.5, 0, 1.8)).toBeNull();
  });
});
