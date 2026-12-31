import type * as THREE from 'three';
import { MOOD } from './moods';

/** A room in the rain (#282): its frame's place and turn (+z where `yaw` points), half its width, from where to where along +z, its floor and its ceiling (world heights). */
export interface Shelter {
  x: number;
  z: number;
  yaw: number;
  half: number;
  from: number;
  to: number;
  floor: number;
  top: number;
}

const rooms: Shelter[] = [];
/** Where the block of `MOOD` for the nearest room begins; see `moodRoofed` in light.ts. */
const AT = 64;

/** Halls one walks into: what stands there stays dry, and the rain is only heard. Rain itself stops at whatever is built overhead (`RainMap`). */
export function addShelter(room: Shelter): () => void {
  rooms.push(room);
  return () => void rooms.splice(rooms.indexOf(room), 1);
}

const across = (r: Shelter, x: number, z: number): number => (x - r.x) * Math.cos(r.yaw) - (z - r.z) * Math.sin(r.yaw);
const along = (r: Shelter, x: number, z: number): number => (x - r.x) * Math.sin(r.yaw) + (z - r.z) * Math.cos(r.yaw);

/** The room somebody stands in. */
export function shelterOf(p: THREE.Vector3): Shelter | null {
  for (const r of rooms) {
    if (p.y < r.floor - 1 || p.y > r.top || Math.abs(across(r, p.x, p.z)) > r.half) continue;
    const f = along(r, p.x, p.z);
    if (f >= r.from && f <= r.to) return r;
  }
  return null;
}

/** After the mood's numbers: the room nearest to `eye` for every shader. */
export function tellShelter(eye: THREE.Vector3): void {
  let near: Shelter | null = null;
  let best = 220;
  for (const r of rooms) {
    const out = Math.max(Math.abs(across(r, eye.x, eye.z)) - r.half, 0);
    const f = along(r, eye.x, eye.z);
    const d = Math.hypot(out, Math.max(f - r.to, r.from - f, 0));
    if (d < best) [near, best] = [r, d];
  }
  if (!near) {
    MOOD[AT + 4] = 0;
    return;
  }
  MOOD.set([near.x, near.z, Math.sin(near.yaw), Math.cos(near.yaw), near.half, near.from, near.to, near.top], AT);
}
