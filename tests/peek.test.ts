import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aimPeek, peekState } from '../src/visuals/peek';

const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(1440, 900) } as unknown as THREE.WebGLRenderer;
const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 500);
camera.position.set(0, 5, 10);
camera.lookAt(0, 0.95, 0);

describe('seeing the hero through a body', () => {
  it('opens round the hero, only for what stands in front', () => {
    aimPeek(renderer, camera, new THREE.Vector3(0, 0, 0));
    const { depth, oval } = peekState();
    const away = camera.position.distanceTo(new THREE.Vector3(0, 0.95, 0));
    expect(oval[0]).toBeCloseTo(720, 0);
    expect(oval[1]).toBeCloseTo(450, 0);
    expect(depth).toBeLessThan(away - 0.5);
    expect(depth).toBeGreaterThan(away - 1);
  });
  it('opens nobody without a hero to see, or with the lens at the face', () => {
    aimPeek(renderer, camera, null);
    expect(peekState().depth).toBe(0);
    aimPeek(renderer, camera, new THREE.Vector3(0, 4, 9.2));
    expect(peekState().depth).toBe(0);
  });
});
