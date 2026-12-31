import * as THREE from 'three';
import SEATS from './seats.json';

/** A place to sit in the world: where the hips come to rest, and which way one looks. */
export interface WorldSeat {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Of which piece it is: at the café and the tavern one can order. */
  piece: string;
}

/** The hips over the seat's board. */
const HIPS = 0.1;
const CELL = 8;
const key = (x: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

/**
 * Every bench, stool and chair of Caldrath one can sit on (#284). Where they stand on each piece is read out of the models'
 * own builders (`caldrath_seats.py` → `seats.json`: run it after a bench has moved).
 */
export class Seats {
  readonly all: WorldSeat[] = [];
  private readonly cells = new Map<string, WorldSeat[]>();

  /** `rooms`: more of them on the same pieces, behind their doors (`rooms.json`). */
  constructor(stands: ReadonlyMap<string, readonly THREE.Matrix4[]>, rooms: ReadonlyMap<string, readonly number[][]> = new Map()) {
    const p = new THREE.Vector3();
    const e = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const [piece, list] of [...Object.entries(SEATS), ...rooms]) {
      for (const m of stands.get(piece) ?? []) {
        const turn = e.setFromRotationMatrix(new THREE.Matrix4().extractRotation(m), 'YXZ').y;
        for (const [x, y, z, look] of list) {
          p.set(x, y, z).applyMatrix4(m);
          const seat: WorldSeat = { x: p.x, y: p.y + HIPS, z: p.z, yaw: turn + look, piece };
          this.all.push(seat);
          const k = key(p.x, p.z);
          const cell = this.cells.get(k);
          if (cell) cell.push(seat);
          else this.cells.set(k, [seat]);
        }
      }
    }
  }

  /** The nearest free one within reach of whoever stands at (x, y, z). */
  nearest(x: number, y: number, z: number, reach: number, taken: (seat: WorldSeat) => boolean): WorldSeat | null {
    let best: WorldSeat | null = null;
    let near = reach;
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        for (const seat of this.cells.get(key(x + i * CELL, z + k * CELL)) ?? []) {
          const d = Math.hypot(seat.x - x, seat.z - z);
          if (d >= near || Math.abs(seat.y - y - 0.6) > 0.7 || taken(seat)) continue;
          best = seat;
          near = d;
        }
      }
    }
    return best;
  }
}
