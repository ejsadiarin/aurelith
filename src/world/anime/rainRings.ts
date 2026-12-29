import * as THREE from 'three';

/** Cells to a side of the map of what rain meets first (`RainMap`), and metres of one. */
export const RAIN_CELLS = 48;
export const RAIN_CELL = 0.6;

/** The map as every shader reads it: filled by `Rain`, one for the whole game. */
export const rainUniforms = { uRainMap: { value: null as THREE.Texture | null }, uRainAt: { value: new THREE.Vector2(1e6, 1e6) } };

/** 1 where rain reaches the ground at `p`, 0 under a roof (soft over a cell's width); known some 13 m round the eye. */
export const RAIN_REACH_GLSL = /* glsl */ `
  uniform highp sampler2D uRainMap;
  uniform vec2 uRainAt;
  float rainReach(vec3 p) {
    vec2 far_ = abs(p.xz - uRainAt);
    float known = smoothstep(${((RAIN_CELLS / 2 - 1) * RAIN_CELL).toFixed(2)}, ${((RAIN_CELLS / 2 - 4) * RAIN_CELL).toFixed(2)}, max(far_.x, far_.y));
    if (known <= 0.0) return 1.0;
    vec2 c = p.xz / ${RAIN_CELL.toFixed(2)} - 0.5;
    vec2 f = fract(c);
    c = floor(c);
    float roofed = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1);
      vec4 cell = texelFetch(uRainMap, ivec2(mod(c + o, ${RAIN_CELLS.toFixed(1)})), 0);
      vec2 w = mix(1.0 - f, f, o);
      roofed += step(p.y + 1.6, cell.r) * step(cell.a, 24.5) * w.x * w.y;
    }
    return 1.0 - smoothstep(0.25, 0.8, roofed) * known;
  }
`;

/** Rings of raindrops on standing water (#139): slope of the surface, for the sea, the lakes and the puddles. Needs `MOOD_GLSL`. */
export const RAIN_RINGS_GLSL = /* glsl */ `
  vec2 rainRings(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      // Near a corner of its own, so the cells keep their precision far from the origin.
      vec2 q = mod(p, 256.0) * (2.3 + fi * 0.55) + fi * 17.3;
      vec2 id = floor(q);
      vec3 h = fract(vec3(id.xyx) * vec3(0.1031, 0.103, 0.0973) + fi * 0.37);
      h += dot(h, h.yzx + 33.33);
      h = fract((h.xxy + h.yzz) * h.zyx);
      float beat = M_TIME * (0.95 + 0.4 * h.z) + h.x * 7.0;
      float age = fract(beat);
      // Another spot every time.
      vec2 at = 0.5 + 0.2 * sin(vec2(h.y, h.z) * 40.0 + floor(beat) * vec2(2.4, 3.7));
      vec2 off = fract(q) - at;
      float d = length(off);
      float w = (d - age * 0.32) * 34.0;
      sum += off / max(d, 0.02) * sin(w) * exp(-w * w * 0.09) * (1.0 - age) * (1.0 - age) * smoothstep(0.5, 0.36, d);
    }
    return sum;
  }
`;
