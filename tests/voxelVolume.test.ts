import { describe, expect, it } from 'vitest';
import { surfaceNets } from '../src/world/voxel/SurfaceNets';
import { VoxelVolume, type VolumeShape } from '../src/world/voxel/VoxelVolume';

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
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) tris += surfaceNets(volume.chunkInput(i, j, k)).indices.length;
    const whole = surfaceNets({ sdf: volume.data, nx: volume.nx, ny: volume.ny, nz: volume.nz, scale: 0.5, ox: volume.ox, oy: volume.oy, oz: volume.oz });
    expect(tris).toBe(whole.indices.length);
    expect(volume.bytes).toBeLessThan(1e6);
  });
});
