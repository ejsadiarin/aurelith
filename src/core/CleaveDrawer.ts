/**
 * Cleave drawing state machine (#3): armed → stroke → release/cancel.
 * The 2D overlay canvas itself is owned by the renderer/GameBase; this class
 * only owns the gesture data.
 */
import type * as THREE from 'three';

export class CleaveDrawer {
  armed = false;
  drawing = false;
  pointer: number | null = null;
  screen: Array<{ x: number; y: number }> = [];
  world: THREE.Vector3[] = [];
  /** Alt held while drawing (#21): cut in the camera's view plane ("katana"). */
  katana = false;

  arm(): void {
    this.armed = true;
    this.screen = [];
    this.world = [];
  }

  beginStroke(pointerId: number, first: { x: number; y: number; ground?: THREE.Vector3 }): void {
    this.drawing = true;
    this.pointer = pointerId;
    this.screen = [{ x: first.x, y: first.y }];
    this.world = first.ground ? [first.ground] : [];
  }

  endStroke(): void {
    this.drawing = false;
    this.pointer = null;
  }

  cancelStroke(): void {
    this.drawing = false;
    this.pointer = null;
    this.screen = [];
    this.world = [];
  }

  disarm(): void {
    this.armed = false;
    this.drawing = false;
    this.pointer = null;
    this.screen = [];
    this.world = [];
  }
}
