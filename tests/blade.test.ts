import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { BladeRig } from '../src/visuals/boss/BladeRig';
import { bladeGait, BLADE_MOVES, KEYS, STANCE, type BladeMove } from '../src/visuals/boss/bladeMoves';
import { AT, performMove, POSE_SIZE, trackAt, type Move } from '../src/visuals/boss/pose';

const at = (move: Move, t: number): Float32Array => performMove(move, t, new Float32Array(POSE_SIZE));
const all = Object.entries(BLADE_MOVES) as Array<[BladeMove, Move]>;

describe('the Faceless Blade (#161)', () => {
  it('no move jumps: the sword hand never leaves its arc', () => {
    for (const [name, move] of all) {
      let last = at(move, 0);
      for (let t = 1 / 240; t <= move.length; t += 1 / 240) {
        const now = at(move, t);
        const step = Math.hypot(...[0, 1, 2].map((i) => now[AT.handR + i] - last[AT.handR + i]));
        expect(step, `${name} at ${t.toFixed(2)}`).toBeLessThan(0.12);
        last = now;
      }
    }
  });

  it('gives time to answer: every blow is gathered for at least 0.4 s', () => {
    for (const name of ['rising', 'falling', 'level', 'back', 'thrust', 'iai', 'butt', 'wheel'] as const) {
      expect(BLADE_MOVES[name].hit, name).toBeGreaterThanOrEqual(0.4);
      expect(BLADE_MOVES[name].hit, name).toBeLessThan(BLADE_MOVES[name].length);
    }
  });

  it('every move of the fight comes back to its stance, and what turns ends where it began', () => {
    for (const [name, move] of all) {
      if (name !== 'farewell') expect(Array.from(at(move, move.length + 1)), name).toEqual(Array.from(STANCE));
      expect(Math.abs(Math.sin(trackAt(move.turn, move.length))), name).toBeLessThan(1e-6);
    }
  });

  it('keeps a foot on the ground whichever way it walks', () => {
    const p = new Float32Array(POSE_SIZE);
    for (const way of [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: -0.7, z: -0.7 }]) for (let i = 0; i < 100; i++) {
      bladeGait(i / 100, 1, 0, 0, p, way);
      expect(Math.min(p[AT.footR + 1], p[AT.footL + 1])).toBeLessThan(0.02);
    }
  });

  it('holds its sword as an arm can: no broken wrist, no forearm turned past its stop, no folded elbow', () => {
    const glb = readFileSync('public/assets/models/boss/blade.glb');
    const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: Array<{ name: string; translation?: number[]; children?: number[] }> };
    const nodes = doc.nodes.map((d) => {
      const o = new THREE.Bone();
      o.name = d.name;
      o.position.fromArray(d.translation ?? [0, 0, 0]);
      return o;
    });
    doc.nodes.forEach((d, i) => d.children?.forEach((c) => nodes[i].add(nodes[c])));
    const bones = new Map<string, THREE.Object3D>(nodes.filter((o) => o.name !== 'blade').map((o) => [o.name, o]));
    for (const [name, pose] of Object.entries({ STANCE, ...KEYS })) {
      const rig = new BladeRig(bones);
      rig.apply(pose);
      for (const s of ['l', 'r'] as const) {
        const [a, b, c] = ['upperarm', 'lowerarm', 'hand'].map((n) => rig.joint(`${n}_${s}`).pos);
        // The hand on a sheathed sword goes where the scabbard has it.
        const sheathed = s === 'r' && pose[AT.sheathe] > 0.5;
        expect(rig.holds[s].wrist, `${name} ${s} wrist`).toBeLessThan(sheathed ? 1.4 : 1.05);
        expect(Math.abs(rig.holds[s].twist), `${name} ${s} twist`).toBeLessThan(1.5);
        expect(b.clone().sub(a).angleTo(c.clone().sub(b)), `${name} ${s} elbow`).toBeLessThan(1.75);
      }
    }
  });
});
