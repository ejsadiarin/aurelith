import * as THREE from 'three';
import { masonry } from '../anime/masonry';
import { mood } from '../anime/moods';
import { roomData, type RoomKind } from './rooms';

/** As many lamps, fires and windows light one room at most. */
const MOST = 32;

/** What all rooms share: x how much of the day comes in at the windows, y the seconds the fires flicker by. */
export const roomNow = { value: new THREE.Vector2(1, 0) };

const PARS = /* glsl */ `
uniform vec4 rmAt[${MOST}];
uniform vec4 rmTint[${MOST}];
uniform int rmCount;
uniform vec3 rmLow;
uniform vec3 rmHigh;
uniform vec2 rmNow;
/** Lamps, fires and windows of this room; and its corners, where little of it comes. */
vec3 roomLight(vec3 p, vec3 n) {
  // Light that has gone from wall to wall: no corner is as blue as the night outside.
  vec3 sum = vec3(0.17, 0.125, 0.085);
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= rmCount) break;
    vec3 to = rmAt[i].xyz - p;
    float d = length(to), reach = rmAt[i].w;
    if (d > reach) continue;
    float fall = 1.0 - d / reach;
    float k = rmTint[i].a;
    float at = rmNow.y + float(i) * 3.7;
    k = k > 1.5 ? rmNow.x : k > 0.5 ? 0.94 + 0.05 * sin(at * 9.3) * sin(at * 4.1) + 0.04 * sin(at * 14.9) : 1.0;
    sum += rmTint[i].rgb * 1.18 * fall * fall * k * smoothstep(-0.4, 0.65, dot(n, to / d));
  }
  sum /= 1.0 + 0.32 * max(sum.r, max(sum.g, sum.b));
  vec3 c = smoothstep(vec3(-0.05), vec3(0.75), min(p - rmLow, rmHigh - p));
  float least = max(min(c.x, min(c.y, c.z)), 0.02);
  return sum * mix(0.5, 1.0, clamp(c.x * c.y * c.z / least, 0.0, 1.0));
}
`;

/** Wood (1/255, 2/255, 3/255: grain along x, z, upright; caldrath_rooms.py): long streaks, a knot now and then, dull where feet and sleeves go. */
const WOOD = /* glsl */ `
  if (vMaA > 0.002 && vMaA < 0.0135) {
    float rmAlong = floor(vMaA * 255.0 + 0.5);
    vec3 rmN = abs(normalize(vMaN));
    vec2 q = rmAlong < 1.5 ? vec2(vMaP.x, rmN.y > 0.5 ? vMaP.z : vMaP.y) : rmAlong < 2.5 ? vec2(vMaP.z, rmN.y > 0.5 ? vMaP.x : vMaP.y) : vec2(vMaP.y, rmN.x > 0.5 ? vMaP.z : vMaP.x);
    float near = exp(-length(vViewPosition) * 0.07);
    float bow = maNoise(q * vec2(0.8, 2.3)) * 0.09;
    float year = maNoise(vec2(q.x * 0.55, (q.y + bow) * 21.0));
    float fine = maNoise(vec2(q.x * 3.1, (q.y + bow) * 88.0));
    diffuseColor.rgb *= 0.78 + 0.42 * year;
    diffuseColor.rgb *= 1.0 + (fine - 0.5) * 0.34 * near;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.42, 0.38), near * smoothstep(0.8, 0.9, maNoise(q * vec2(1.7, 5.2) + 9.0)));
    diffuseColor.rgb *= 0.9 + 0.2 * maNoise(q * 1.3 + 4.0);
  }
  // Hewn flags (8/255): clouded, pitted, rubbed smooth where one walks.
  if (vMaA > 0.03 && vMaA < 0.033) {
    vec2 q = vMaP.xz;
    float near = exp(-length(vViewPosition) * 0.09);
    float pits = smoothstep(0.64, 0.8, maNoise(q * 17.0)) * smoothstep(0.35, 0.6, maNoise(q * 2.3 + 9.0));
    diffuseColor.rgb *= (0.74 + 0.5 * maFbm(q * 1.7)) * (1.0 - 0.3 * pits * near) * (1.0 + (maNoise(q * 46.0) - 0.5) * 0.22 * near);
  }
`;

/**
 * What a room is made of: the city's stone, plaster and paint, lit by the room's own lamps. They are numbers in this material, no
 * lights of three's; no sun and no rain gets in. Its frame is the room's (`vMaP`).
 */
export function roomStone(kind: RoomKind): THREE.MeshStandardMaterial {
  const { lamps, box } = roomData(kind);
  const at = Array.from({ length: MOST }, (_, i) => new THREE.Vector4(...(lamps[i]?.slice(0, 4) ?? [0, 0, 0, 0])));
  const tint = Array.from({ length: MOST }, (_, i) => new THREE.Vector4(...(lamps[i]?.slice(4, 8) ?? [0, 0, 0, 0])));
  const material = masonry('town');
  material.name = `room-${kind}`;
  material.defines = { ...material.defines, ANIME_SUN: '0.0', ANIME_OPEN: '0.3' };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      // Slabs this large are a hall's: no moss grows there (masonry.ts).
      maSlab: { value: new THREE.Vector3(1.6, 1.1, 0.17) },
      rmAt: { value: at }, rmTint: { value: tint }, rmCount: { value: Math.min(MOST, lamps.length) }, rmNow: roomNow,
      rmLow: { value: new THREE.Vector3(box[0], box[1], box[2]) }, rmHigh: { value: new THREE.Vector3(box[3], box[4], box[5]) },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${PARS}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `${WOOD}\n  totalEmissiveRadiance = diffuseColor.rgb * roomLight(vMaP, normalize(vMaN));\n#include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => 'aurelith-room-2';
  return material;
}

/** Flames (vertex alpha 0.45 a candle's, 0.55 a hearth's) that lick and sway, embers (0.5) and lit glass (1). */
export function roomGlow(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.name = 'room-glow';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rmNow = roomNow;
    // By night the eye is wide open: a fire as bright as by day would burn out to white.
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 rmNow;').replace('#include <color_fragment>', '#include <color_fragment>\n  if (vColor.a < 0.6) diffuseColor.rgb *= mix(vec3(0.82, 0.74, 0.56), vec3(1.0), rmNow.x);');
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 rmNow;').replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      if (color.a < 0.6 && abs(color.a - 0.5) > 0.02) {
        float big = step(0.5, color.a);
        float own = rmNow.y * mix(6.0, 7.5, big) + dot(position.xz, vec2(13.0, 17.0));
        float up = mix(0.004, 0.035, big);
        transformed.x += up * sin(own + position.y * mix(40.0, 7.0, big));
        transformed.z += up * 0.7 * cos(own * 0.83 + position.y * mix(40.0, 6.0, big));
        transformed.y += up * 1.6 * sin(own * 1.7);
      }`);
  };
  material.customProgramCacheKey = () => 'aurelith-room-glow-2';
  return material;
}

const _day = new THREE.Color();

/** The sky behind a room's panes, by the hour; and how much of it comes in. */
export function lightPanes(pane: THREE.MeshBasicMaterial, time: number): void {
  const [dawn, , gold, night] = mood.shares;
  pane.color.setRGB(0.72, 0.86, 1.0);
  pane.color.lerp(_day.setRGB(0.95, 0.66, 0.5), 0.75 * dawn).lerp(_day.setRGB(0.42, 0.2, 0.3), 0.92 * gold).lerp(_day.setRGB(0.035, 0.055, 0.14), night).lerp(_day.setRGB(0.4, 0.46, 0.55), 0.5 * mood.rain * (1 - night));
  roomNow.value.set((1 - night) * (1 - 0.4 * dawn - 0.75 * gold) * (1 - 0.35 * mood.rain), time);
}
