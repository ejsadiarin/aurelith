import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader } from '../../assets/AssetLoader';
import { armourMaterial, armourTexture, SCENE_LIGHT, type ArmourLight } from '../../visuals/armour/armourLook';
import { roomNow } from './roomLook';
import { roomData, type RoomKind } from './rooms';

/** Where a suit stands in a room, metres in the room's own space, and which way it turns. */
interface Stand {
  room: RoomKind;
  suit: string;
  at: [x: number, y: number, z: number];
  turn: number;
  scale: number;
  /** Before the door: the sun falls on it, not the room's lamps. */
  outside?: true;
}

/** On the plinths caldrath_rooms.py sets down for them (`smith`), by the wall (#295): plain grey plate, the blue plume beside it, the horned dragon before the back wall. */
const STANDS: readonly Stand[] = [
  { room: 'smith', suit: 'grey', at: [6.74, 0.44, -2.35], turn: (-72 * Math.PI) / 180, scale: 0.94 },
  { room: 'smith', suit: 'plume', at: [6.74, 0.44, -3.75], turn: (-72 * Math.PI) / 180, scale: 0.94 },
  // His masterpiece, on a step of its own, facing whoever comes in.
  { room: 'smith', suit: 'horns', at: [5.85, 0.59, -5.74], turn: 0, scale: 0.94 },
  // In the street, to both sides of his door (`smith`, caldrath_shops.py).
  { room: 'smith', suit: 'grey', at: [1.35, 0.27, 1.0], turn: (-14 * Math.PI) / 180, scale: 0.94, outside: true },
  { room: 'smith', suit: 'plume', at: [6.95, 0.27, 1.2], turn: (18 * Math.PI) / 180, scale: 0.94, outside: true },
];

/** What reaches a suit from a room's own lamps, fires and windows (rooms.json), as its walls have it: numbers, no lights of three's. */
export function lampsOf(kind: RoomKind): ArmourLight {
  const { lamps } = roomData(kind);
  const n = Math.max(1, lamps.length);
  return {
    key: `room-${n}`,
    glsl: /* glsl */ `
uniform vec4 amAt[${n}];
uniform vec4 amTint[${n}];
uniform vec2 amNow;
vec3 armourLight(vec3 p, vec3 n) {
  vec3 sum = vec3(0.2, 0.155, 0.115);
  for (int i = 0; i < ${n}; i++) {
    vec3 to = amAt[i].xyz - p;
    float d = length(to);
    float fall = max(1.0 - d / amAt[i].w, 0.0);
    float k = amTint[i].a;
    k = k > 1.5 ? amNow.x : k > 0.5 ? 0.95 + 0.05 * sin((amNow.y + float(i) * 3.7) * 9.3) : 1.0;
    sum += amTint[i].rgb * 1.5 * fall * fall * k * smoothstep(-0.35, 0.9, dot(n, to / d));
  }
  // Eyes grow used to lamplight: steel is steel in it, not copper.
  sum = mix(vec3(dot(sum, vec3(0.35, 0.5, 0.15))), sum, 0.4);
  return sum / (1.0 + 0.3 * max(sum.r, max(sum.g, sum.b)));
}
`,
    uniforms: {
      amAt: { value: lamps.map((l) => new THREE.Vector4(l[0], l[1], l[2], l[3])) },
      amTint: { value: lamps.map((l) => new THREE.Vector4(l[4], l[5], l[6], l[7])) },
      amNow: roomNow,
    },
  };
}

/** The suits that stand in Caldrath's shops, each in its room's space. They come after the rooms; until then their plinths are empty. */
export async function armourStands(assets: AssetLoader): Promise<Array<{ room: RoomKind; group: THREE.Group }>> {
  const out: Array<{ room: RoomKind; group: THREE.Group }> = [];
  for (const { room, suit, at, turn, scale, outside } of STANDS) {
    const id = `armour-${suit}`;
    const [gltf, color, normal, orm] = await Promise.all([assets.load<GLTF>(id), assets.load<THREE.Texture>(`${id}-color`), assets.load<THREE.Texture>(`${id}-normal`), assets.load<THREE.Texture>(`${id}-orm`)]);
    if (!gltf || !color || !normal || !orm) continue;
    const group = new THREE.Group();
    group.name = id;
    const body = gltf.scene.clone();
    body.position.set(...at);
    body.rotation.y = turn;
    body.scale.setScalar(scale);
    group.add(body);
    group.updateMatrixWorld(true);
    const maps = { color: armourTexture(color, true), normal: armourTexture(normal, false), orm: armourTexture(orm, false) };
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = outside ? armourMaterial(maps, SCENE_LIGHT, 1.6) : armourMaterial(maps, lampsOf(room), 2.5, mesh.matrixWorld);
      mesh.castShadow = mesh.receiveShadow = outside === true;
    });
    out.push({ room, group });
  }
  return out;
}
