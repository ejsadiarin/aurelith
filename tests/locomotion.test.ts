import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  LOCOMOTION,
  LocomotionModel,
  arrivalSpeed,
  slopeSpeedFactor,
  timeToLand,
  wrapAngle,
  type LocomotionInput,
} from '../src/game/Locomotion';
import { cameraSway, smoothDamp, smoothDampVec3 } from '../src/core/cameraMath';

function input(partial: Partial<LocomotionInput> = {}): LocomotionInput {
  return {
    dirX: 0,
    dirZ: 1,
    magnitude: 1,
    walk: false,
    sprint: false,
    speedScale: 1,
    grade: 0,
    grounded: true,
    ...partial,
  };
}

function run(model: LocomotionModel, inp: LocomotionInput, seconds: number, fps = 60, onStep?: () => void): void {
  const dt = 1 / fps;
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    model.step(inp, dt);
    onStep?.();
  }
}

describe('LocomotionModel', () => {
  it('accelerates to jog with a 0.15–0.25 s rise time and stops with deceleration', () => {
    const model = new LocomotionModel();
    model.reset(0);
    const samples: number[] = [];
    run(model, input(), 0.6, 120, () => samples.push(model.speed));
    const jog = LOCOMOTION.jogSpeed;
    const t10 = samples.findIndex((s) => s >= jog * 0.1) / 120;
    const t90 = samples.findIndex((s) => s >= jog * 0.9) / 120;
    const tFull = samples.findIndex((s) => s >= jog - 1e-6) / 120;
    expect(t90 - t10).toBeGreaterThanOrEqual(0.12);
    expect(tFull).toBeGreaterThanOrEqual(0.15);
    expect(tFull).toBeLessThanOrEqual(0.25);
    expect(model.gait).toBe('jog');
    run(model, input({ magnitude: 0 }), 0.3);
    expect(model.speed).toBe(0);
    expect(model.gait).toBe('idle');
  });

  it('offers walk, jog and sprint speeds scaled by class', () => {
    const model = new LocomotionModel();
    run(model, input({ walk: true }), 1);
    expect(model.speed).toBeCloseTo(LOCOMOTION.walkSpeed, 5);
    expect(model.gait).toBe('walk');
    run(model, input({ sprint: true, speedScale: 1.12 }), 1);
    expect(model.speed).toBeCloseTo(LOCOMOTION.sprintSpeed * 1.12, 5);
    expect(model.gait).toBe('sprint');
  });

  it('limits the heading turn rate and keeps velocity along the heading', () => {
    const model = new LocomotionModel();
    model.reset(0);
    run(model, input({ dirX: 0, dirZ: 1 }), 0.5);
    // Ask for a 90° turn: at jog this takes ~0.125 s, never one frame.
    model.step(input({ dirX: 1, dirZ: 0 }), 1 / 60);
    expect(Math.abs(model.heading)).toBeLessThanOrEqual(LOCOMOTION.turnRate.jog / 60 + 1e-6);
    for (let i = 0; i < 60; i++) {
      model.step(input({ dirX: 1, dirZ: 0 }), 1 / 60);
      const velHeading = Math.atan2(model.vx, model.vz);
      if (model.speed > 0.01) expect(Math.abs(wrapAngle(velHeading - model.heading))).toBeLessThan(1e-6);
    }
    expect(model.heading).toBeCloseTo(Math.PI / 2, 5);
  });

  it('skids and pivots on a 180° reversal at sprint', () => {
    const model = new LocomotionModel();
    model.reset(0);
    run(model, input({ sprint: true }), 1);
    expect(model.speed).toBeGreaterThan(LOCOMOTION.pivot.minSpeed);
    model.step(input({ sprint: true, dirZ: -1 }), 1 / 60);
    expect(model.pivoting).toBe(true);
    let frames = 0;
    while (model.pivoting && frames < 60) {
      // The skid keeps travelling along the old heading: never sideways.
      expect(Math.abs(wrapAngle(Math.atan2(model.vx, model.vz) - model.heading))).toBeLessThan(1e-6);
      model.step(input({ sprint: true, dirZ: -1 }), 1 / 60);
      frames += 1;
    }
    expect(model.pivoting).toBe(false);
    expect(Math.abs(wrapAngle(model.heading - Math.PI))).toBeLessThan(1e-6);
    expect(frames).toBeLessThan(15);
  });

  it('slows uphill and speeds up slightly downhill', () => {
    const grade35 = Math.tan((35 * Math.PI) / 180);
    expect(slopeSpeedFactor(grade35)).toBeCloseTo(0.75, 5);
    expect(slopeSpeedFactor(-grade35)).toBeCloseTo(1.08, 5);
    expect(slopeSpeedFactor(0)).toBe(1);
  });

  it('arrives exactly with the ground deceleration', () => {
    const v = arrivalSpeed(0.5);
    // v² / (2a) is the stopping distance, within the 0.85 safety factor.
    expect((v * v) / (2 * LOCOMOTION.decel)).toBeLessThanOrEqual(0.5);
  });

  it('predicts landing time for jump buffering', () => {
    const t = timeToLand(0, LOCOMOTION.jump.velocity);
    expect(t).toBeCloseTo((2 * LOCOMOTION.jump.velocity) / LOCOMOTION.jump.gravity, 5);
  });
});

describe('camera smoothing', () => {
  it('sway is identical at 30 and 144 fps after 1 s', () => {
    const at = (fps: number): number => {
      let elapsed = 0;
      let offset = 0;
      for (let i = 0; i < fps; i++) {
        elapsed += 1 / fps;
        offset = cameraSway(elapsed);
      }
      return offset;
    };
    expect(at(30)).toBeCloseTo(at(144), 6);
  });

  it('smoothDamp converges the same at 30 and 144 fps', () => {
    const simulate = (fps: number): number => {
      const velocity = { value: 0 };
      let x = 0;
      for (let i = 0; i < fps; i++) x = smoothDamp(x, 10, velocity, 0.25, 1 / fps);
      return x;
    };
    expect(Math.abs(simulate(30) - simulate(144))).toBeLessThan(0.05);
    expect(simulate(60)).toBeGreaterThan(9.5);
  });

  it('smoothDampVec3 follows a moving target without overshooting', () => {
    const pos = new THREE.Vector3();
    const vel = new THREE.Vector3();
    const target = new THREE.Vector3(5, 0, 0);
    let max = 0;
    for (let i = 0; i < 240; i++) {
      smoothDampVec3(pos, target, vel, 0.2, 1 / 120);
      max = Math.max(max, pos.x);
    }
    expect(max).toBeLessThanOrEqual(5 + 1e-3);
    expect(pos.x).toBeCloseTo(5, 2);
  });
});
