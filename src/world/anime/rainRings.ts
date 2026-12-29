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
