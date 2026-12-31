import * as THREE from 'three';

/** x: how far evening has come (0 to 1). y: the fires' flicker. */
export const shopLight = { value: new THREE.Vector2(0, 1) };

/**
 * The room behind a pane (`cd.room` in caldrath.py; vertex alpha 0.3): red and green run across it, blue is its own
 * number. Lamplight on a back wall that shifts as one walks past, a picture, curtains; some are drawn, some rooms are dark.
 * Nothing but arithmetic: no light, no texture.
 */
const ROOM_GLSL = /* glsl */ `
float roomHash(float n) { return fract(sin(n * 91.7) * 4375.85); }
void paneRoom(vec3 pane, float house, float evening, vec3 toEye, vec3 n, out vec3 body, out vec3 light) {
  float own = floor(pane.z * 64.0 + 0.5) + floor(house * 512.0 + 0.5) * 3.0;
  float a = roomHash(own + 0.31), b = roomHash(own + 7.77), c = roomHash(own + 3.13);
  vec2 q = pane.xy * 2.0 - 1.0;
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 side = normalize(cross(up, n));
  vec2 slant = -vec2(dot(toEye, side), dot(toEye, up)) / max(dot(toEye, n), 0.3);
  // The back wall, a lamp before it, a picture on it.
  vec2 wall = q * 0.85 + slant * 0.7;
  vec2 past = max(abs(wall) - vec2(1.15, 1.05), 0.0);
  vec2 lamp = vec2(a * 1.1 - 0.55, 0.3 + 0.25 * b);
  vec2 far = wall - lamp;
  float glow = exp(-1.15 * dot(far, far)) * exp(-2.4 * (past.x + past.y));
  vec2 frame = abs(wall - vec2(lamp.x > 0.0 ? -0.55 : 0.55, 0.05 + 0.3 * c)) - vec2(0.24, 0.3);
  float picture = 1.0 - smoothstep(-0.02, 0.03, max(frame.x, frame.y));
  vec2 bulb = q + slant * 0.35 - lamp;
  float flame = exp(-34.0 * dot(bulb, bulb));
  float still = smoothstep(-0.52, -0.6, wall.y);
  float dim = (1.0 - 0.5 * picture) * (1.0 - 0.55 * still);
  // Curtains just behind the pane: held open, wider above; or drawn but for a gap.
  float drawn = step(0.8, b);
  float open = mix(0.74 - 0.3 * c - 0.2 * smoothstep(-0.2, 1.0, q.y) + 0.05 * sin(q.y * 3.0 + a * 6.0), 0.03 + 0.05 * a, drawn);
  float across = abs(q.x + slant.x * 0.06);
  float fine = clamp(1.5 - fwidth(q.x) * 14.0, 0.0, 1.0);
  float cloth = smoothstep(open - 0.03, open + 0.03, across);
  float fold = 0.8 + 0.2 * fine * sin(across * 34.0 + q.y * 1.5 + a * 9.0);
  vec3 dye = a < 0.3 ? vec3(0.95, 0.8, 0.6) : a < 0.55 ? vec3(0.85, 0.42, 0.34) : a < 0.8 ? vec3(0.55, 0.6, 0.78) : vec3(0.62, 0.72, 0.5);
  // Dark toward the frame.
  float rim = mix(0.5, 1.0, smoothstep(0.0, 0.22, min(1.0 - abs(q.x), 1.0 - abs(q.y))));
  float lit = c < 0.17 ? 0.035 : c < 0.4 ? 0.42 : 0.8 + 0.35 * b;
  vec3 room = mix(vec3(0.3, 0.075, 0.012), vec3(1.25, 0.6, 0.19), glow) * dim + vec3(1.5, 0.95, 0.42) * flame;
  vec3 through = dye * vec3(1.0, 0.52, 0.2) * (0.3 + 0.42 * exp(-0.8 * dot(q - lamp, q - lamp))) * fold;
  light = mix(room, through, cloth) * rim * lit * evening;
  // By day: a dim room, its curtains near the light, the sky on the glass.
  body = mix(vec3(0.045, 0.05, 0.06) * (0.6 + glow) * dim, dye * 0.34 * fold, cloth) * rim;
  body = mix(body, vec3(0.2, 0.32, 0.5), 0.16 + 0.3 * smoothstep(0.2, 1.0, pane.y + 0.35 * pane.x - 0.25)) * mix(1.0, 0.45, evening);
}
`;

/** `paneRoom` in a material whose panes carry it. `rest`: what the others do. */
function withRooms(material: THREE.MeshStandardMaterial, rest: string, key: string): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shopLight = shopLight;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nflat varying float vHouse;').replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vHouse = fract(dot(instanceMatrix[3].xz, vec2(0.137, 0.291)));
      #else
        vHouse = 0.0;
      #endif`,
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec2 shopLight;\nflat varying float vHouse;\n${ROOM_GLSL}`).replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
        if (vColor.a > 0.25 && vColor.a < 0.4) {
          vec3 body, light;
          paneRoom(vColor.rgb, vHouse, shopLight.x, normalize(vViewPosition), normalize(vNormal), body, light);
          diffuseColor.rgb = body;
          totalEmissiveRadiance = light;
        } ${rest}
        diffuseColor.a = 1.0;`,
    );
  };
  material.customProgramCacheKey = () => key;
}

/** The panes of the kingdom's other houses: cool and dim by day, lit from inside when evening comes (`CapitalScene.dusk`). */
export function houseGlass(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, emissive: 0xffa94f });
  withRooms(material, '', 'aurelith-house-glass-1');
  return material;
}

/**
 * What shines in the market's shops (#274), told by vertex alpha (caldrath_shops.py): 0 a lamp, cool by day and lit
 * in the evening; 0.3 a pane with a room behind it; 0.5 fire, by day too; 0.7 to 1 wares in a lit window, which keep
 * their own colour and by night give the more light the nearer they are to 1.
 */
export function shopGlass(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  material.name = 'shop-glass';
  withRooms(
    material,
    /* glsl */ `else if (vColor.a < 0.25) {
          diffuseColor.rgb *= mix(vec3(0.24, 0.46, 1.25), vec3(1.0), shopLight.x);
          totalEmissiveRadiance = vec3(1.0, 0.397, 0.078) * (0.06 + shopLight.x * 0.85);
        } else if (vColor.a < 0.6) {
          totalEmissiveRadiance = vColor.rgb * 1.15 * shopLight.y;
          diffuseColor.rgb = vec3(0.0);
        } else {
          totalEmissiveRadiance = vColor.rgb * (0.12 + shopLight.x * (0.1 + 2.6 * (vColor.a - 0.7)));
        }`,
    'aurelith-shop-glass-2',
  );
  return material;
}

/** Warm islands on the street before each shop: beside its middle, up, before its front, reach, power. */
export const SHOP_LIGHTS: Readonly<Record<string, ReadonlyArray<readonly [number, number, number, number, number]>>> = {
  smith: [[-2.8, 1.3, -4.4, 5.6, 2.3], [-2.8, 0.6, -0.4, 6, 1.5], [4.6, 1.3, 0.9, 5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
  cafe: [[-3.5, 1.6, 0.4, 5.5, 1.3], [3.5, 1.6, 0.4, 5.5, 1.3], [0, 1.6, -3, 5.5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
  baker: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
  tailor: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
  flowers: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
  jeweller: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3], [0, 1.1, 5.4, 9, 1.15]],
};
