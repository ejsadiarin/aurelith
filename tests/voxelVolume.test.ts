import { describe, expect, it } from 'vitest';
import { surfaceNets } from '../src/world/voxel/SurfaceNets';
import { SPIRE_SITES, VOXEL_SPIRES } from '../src/world/Crags';
import { slabShape } from '../src/world/TrainingArena';
import { spireShape } from '../src/world/voxel/shapes';
import { chunkOf, VoxelVolume, type VolumeShape } from '../src/world/voxel/VoxelVolume';

/** A 6 m wide, 20 m tall spire standing on flat ground at y = 0. */
const spire: VolumeShape = {
  min: { x: -4, y: -1, z: -4 },
  size: { x: 8, y: 22, z: 8 },
  voxel: 0.5,
  sdf: (x, y, z) => Math.max(Math.hypot(x, z) - 3, -y - 1, y - 20),
  material: () => 2,
  ground: () => 0,
};

describe('voxel volumes (#23)', () => {
  it('#102: an upright slot is as tall as the blade and leaves the rock standing', () => {
    const volume = new VoxelVolume(spire);
    expect(volume.carveSlot(0, -8, 0, 8, -1, 10, 0.5)).not.toBeNull();
    expect(volume.solidAt(0, 5, 0)).toBe(false);
    expect(volume.solidAt(1.5, 5, 0)).toBe(true);
    expect(volume.solidAt(-1.5, 5, 0)).toBe(true);
    // Above the blade it is untouched, so nothing falls.
    expect(volume.solidAt(0, 14, 0)).toBe(true);
    expect(volume.detach().pieces).toHaveLength(0);
  });

  it('#102: a scratch is a shallow groove', () => {
    const volume = new VoxelVolume(spire);
    const before = volume.solidVolume();
    expect(volume.carveGroove([0, 1, -3, 0, 5, -3, 0, 9, -3], 0.5)).not.toBeNull();
    expect(volume.solidAt(0, 5, -3)).toBe(false);
    expect(volume.solidAt(0, 5, -1.5)).toBe(true);
    expect(before - volume.solidVolume()).toBeLessThan(before * 0.03);
  });

  it('a slab cut through a spire lifts its top out as one detached piece', () => {
    const volume = new VoxelVolume(spire);
    const before = volume.solidVolume();
    // A slanted slab at ~8 m.
    const n = [0.3, 0.954, 0];
    expect(volume.carveSlab(n[0], n[1], n[2], 8, 0.5)).not.toBeNull();
    const { pieces, removed } = volume.detach();
    expect(pieces.length).toBe(1);
    expect(removed).toBeGreaterThan(0);
    const top = pieces[0];
    expect(top.oy).toBeGreaterThan(5);
    // Stump + top + slab ≈ the original.
    const after = volume.solidVolume();
    const topVolume = top.samples * 0.125;
    expect(after + topVolume).toBeLessThan(before);
    expect(after + topVolume).toBeGreaterThan(before - Math.PI * 9 * 1.5);
    // The top meshes as a closed piece.
    const mesh = surfaceNets({ sdf: top.sdf, nx: top.nx, ny: top.ny, nz: top.nz, scale: 0.5, ox: top.ox, oy: top.oy, oz: top.oz });
    expect(mesh.indices.length).toBeGreaterThan(100);
    // Nothing above the cut remains in the volume.
    expect(volume.solidAt(0, 15, 0)).toBe(false);
    expect(volume.solidAt(0, 3, 0)).toBe(true);
  });

  it('repeated sphere carves dig with no depth clamp, and a tunnel bores through', () => {
    const volume = new VoxelVolume(spire);
    for (let i = 0; i < 4; i++) {
      const top = volume.topAt(0, 0)!;
      volume.carveSphere(0, top, 0, 2.5);
    }
    expect(volume.topAt(0, 0)!).toBeLessThan(20 - 8);
    const tunnel = new VoxelVolume(spire);
    tunnel.carveCapsule(-6, 2.2, 0, 6, 2.2, 0, 1.6);
    expect(tunnel.solidAt(0, 2.2, 0)).toBe(false);
    expect(tunnel.solidAt(0, 6, 0)).toBe(true);
    // A tunnel doesn't sever anything: still one grounded body.
    expect(tunnel.detach().pieces.length).toBe(0);
  });

  it('chunk inputs mesh to the same surface as the whole grid', () => {
    const volume = new VoxelVolume(spire);
    const [cx, cy, cz] = volume.chunkCounts();
    let tris = 0;
    for (let k = 0; k < cz; k++) {
      // As the workers get them: cut out of a copy of their layer.
      const layer = volume.layer(k);
      for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
        const input = chunkOf(layer, i, j);
        expect(input).toEqual(volume.chunkInput(i, j, k));
        tris += surfaceNets(input).indices.length;
      }
    }
    const whole = surfaceNets({ sdf: volume.data, nx: volume.nx, ny: volume.ny, nz: volume.nz, scale: 0.5, ox: volume.ox, oy: volume.oy, oz: volume.oz });
    expect(tris).toBe(whole.indices.length);
    expect(volume.bytes).toBeLessThan(1e6);
  });

  /** What a flood of the whole volume from the ground leaves standing: the islands, largest first. */
  function islands(volume: VoxelVolume, groundAt: (x: number, z: number) => number = () => 0): number[] {
    const { nx, ny, nz, data } = volume;
    const seen = new Uint8Array(data.length);
    const flood = (queue: number[]): number => {
      for (const i of queue) seen[i] = 1;
      for (let head = 0; head < queue.length; head++) for (const d of [1, -1, nx, -nx, nx * ny, -nx * ny]) {
        const j = queue[head] + d;
        if (data[j] < 0 && !seen[j]) {
          seen[j] = 1;
          queue.push(j);
        }
      }
      return queue.length;
    };
    const ground: number[] = [];
    // Samples up to one voxel over the ground hold.
    const top = (x: number, z: number): number => Math.min(ny - 2, Math.floor((groundAt(volume.ox + x * volume.voxel, volume.oz + z * volume.voxel) + volume.voxel - volume.oy) / volume.voxel));
    for (let z = 1; z < nz - 1; z++) for (let x = 1; x < nx - 1; x++) for (let y = 1; y <= top(x, z); y++) if (data[volume.index(x, y, z)] < 0) ground.push(volume.index(x, y, z));
    flood(ground);
    const out: number[] = [];
    for (let i = 0; i < data.length; i++) if (data[i] < 0 && !seen[i]) out.push(flood([i]));
    return out.sort((a, b) => b - a);
  }

  it('#42: looking only beside the cuts finds the same loose pieces as a flood of everything', () => {
    let state = 11;
    const rnd = (): number => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) >>> 8) / 0x1000000;
    let severed = 0;
    let looks = 0;
    for (let run = 0; run < 40; run++) {
      const volume = new VoxelVolume(spire);
      for (let cut = 0; cut < 14; cut++) {
        const [x, y, z] = [rnd() * 7 - 3.5, rnd() * 20, rnd() * 7 - 3.5];
        const kind = rnd();
        if (kind < 0.35) volume.carveSphere(x, y, z, 0.8 + rnd() * 2.6);
        else if (kind < 0.65) volume.carveCapsule(x - 4, y, z, x + 4, y + rnd() * 4, z, 0.6 + rnd() * 1.2);
        else if (kind < 0.85) volume.carveSlab(0.3 * rnd(), 0.95, 0.2 * rnd(), y, 1);
        else volume.addSphere(x * 1.1, y, z * 1.1, 0.7 + rnd(), 2);
        // Small cuts are not always followed by a look: what they loosen has to be found later.
        if (rnd() < 0.4) continue;
        const expected = islands(volume);
        const { pieces, removed } = volume.detach(1);
        expect(pieces.map((p) => p.samples)).toEqual(expected);
        expect(removed).toBe(expected.reduce((n, c) => n + c, 0));
        expect(islands(volume)).toEqual([]);
        severed += expected.length;
        looks++;
      }
    }
    expect(looks).toBeGreaterThan(150);
    expect(severed).toBeGreaterThan(60);
  });

  it('#42: nothing is loose in the rocks as they are built, so the first cut need not look for it', () => {
    const hills = (x: number, z: number): number => Math.sin(x * 0.11) * 1.4 + Math.cos(z * 0.09) * 1.1;
    for (const index of VOXEL_SPIRES) expect(islands(new VoxelVolume(spireShape(SPIRE_SITES[index], hills)), hills)).toEqual([]);
    const slab = slabShape();
    expect(islands(new VoxelVolume(slab), slab.ground)).toEqual([]);
  });

  it('#42: a slab passes over rows it cannot change, and only over those', () => {
    let state = 5;
    const rnd = (): number => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) >>> 8) / 0x1000000;
    let cut = 0;
    for (let run = 0; run < 30; run++) {
      const volume = new VoxelVolume(spire);
      for (let step = 0; step < 6; step++) {
        const [x, y, z] = [rnd() * 7 - 3.5, rnd() * 20, rnd() * 7 - 3.5];
        if (rnd() < 0.3) volume.carveSphere(x, y, z, 0.8 + rnd() * 2.6);
        // New rock in what was a row of air.
        if (rnd() < 0.5) volume.addSphere(x * 1.1, y, z * 1.1, 0.7 + rnd(), 2);
        if (rnd() < 0.3) volume.detach();
        const l = Math.hypot(0.6 * x, 3, z);
        const [nx, ny, nz] = [(0.6 * x) / l, 3 / l, z / l];
        const d = ny * y;
        const expected = volume.data.slice();
        for (let k = 1; k < volume.nz - 1; k++) for (let j = 1; j < volume.ny - 1; j++) for (let i = 1; i < volume.nx - 1; i++) {
          const at = volume.index(i, j, k);
          const far = Math.abs(nx * (volume.ox + i * 0.5) + ny * (volume.oy + j * 0.5) + nz * (volume.oz + k * 0.5) - d);
          if (far <= 0.4 + 3 && 0.4 - far > expected[at]) {
            expected[at] = 0.4 - far;
            cut++;
          }
        }
        volume.carveSlab(nx, ny, nz, d, 0.8);
        let worst = 0;
        for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - volume.data[i]));
        expect(worst).toBeLessThan(1e-5);
      }
    }
    expect(cut).toBeGreaterThan(10000);
  });
});
