/**
 * What a castle's inside is made of (#276): a part of `masonry('hall')`, whose program alone has it. Vertex alpha names the matter
 * (`MARBLE` … in assets-src/blender/world/caldrath_hall.py), steps of 0.04: marble 0.355, gold 0.315, velvet 0.275, oak 0.235,
 * enamel and painted plaster 0.195, iron 0.155. The colour of a vertex carries the light baked there, so what is mirrored is dimmed by it too.
 *
 * Nothing in the game mirrors a room: `maRoom` is the hall as polished things see it. `maShine` goes on top of the light, `maGloss` tells `AirPass`
 * how much of the floor is a mirror.
 */
export const daylight = { value: 1 };

export const ROYAL_PARS = /* glsl */ `
varying vec3 vMaV;
varying vec3 vMaW;
uniform float maDay;
float maGloss = 0.0;
vec3 maShine = vec3(0.0);
/** Dark floor, pale walls with tall windows, fires at the height of a man, a dark roof. */
vec3 maRoom(vec3 r) {
  float a = atan(r.z, r.x);
  vec3 c = mix(vec3(0.05, 0.032, 0.022), vec3(0.34, 0.27, 0.2) * (0.35 + 0.65 * maDay), smoothstep(-0.35, 0.12, r.y));
  c = mix(c, vec3(0.03, 0.04, 0.085), smoothstep(0.62, 0.9, r.y));
  float glass = smoothstep(0.1, 0.8, cos(a * 9.0)) * smoothstep(0.16, 0.26, r.y) * (1.0 - smoothstep(0.55, 0.7, r.y));
  c += glass * vec3(1.25, 1.2, 1.15) * maDay;
  float fire = pow(max(cos(a * 3.0 + 0.6), 0.0), 6.0) * exp(-pow((r.y - 0.02) * 7.0, 2.0));
  return c + fire * vec3(1.7, 0.8, 0.26);
}
/** A vein: where warped noise crosses its middle. */
float maVein(vec2 q, float wide) {
  vec2 w = vec2(maFbm(q * 0.9), maFbm(q * 0.9 + 19.0)) * 1.7;
  return 1.0 - smoothstep(0.0, wide, abs(maNoise(q + w) - 0.5));
}
vec3 maMarble(vec3 c, vec2 q, float fine) {
  float cloud = maFbm(q * 0.55 + 4.0);
  c *= mix(vec3(0.8, 0.79, 0.8), vec3(1.05, 1.03, 0.99), smoothstep(0.25, 0.72, cloud));
  float broad = maVein(q * 0.42 + 11.0, 0.075) * smoothstep(0.38, 0.62, maNoise(q * 0.5 + 2.0));
  float thin = maVein(q * 1.25 + 31.0, 0.022) * fine;
  c = mix(c, c * vec3(0.5, 0.49, 0.53), broad * 0.62);
  return mix(c, c * vec3(0.66, 0.53, 0.38), thin * 0.6);
}
`;

/** Before the other matters are asked. `maC` colour, `maN` the model's normal. */
export const ROYAL_COLOR = /* glsl */ `
    vec3 maLook = normalize(vMaV), maUp = normalize(vMaW);
    float maLit = max(maC.r, max(maC.g, maC.b));
    vec2 maFlat = abs(maN.y) > 0.62 ? vMaP.xz : maWall;
    float maKind = vMaA;
    // Highbell's models name no matter: gold, blue and white paint are told by their colour.
    if (maKind < 0.012) {
      if (maC.b > maC.r * 2.5) { maKind = 0.195; maC *= vec3(1.6, 1.2, 0.42); }
      else if (maC.g > maC.r * 0.35 && maC.b < maC.g * 0.35 && maLit > 0.08) maKind = 0.315;
      else if (maC.b > maC.r * 0.55 && maC.b < maC.r * 1.3 && maLit > 0.16) maKind = 0.355;
    }
    bool maCloth = maKind > 0.012 && maKind < 0.028;
    if ((maKind > 0.135 && maKind < 0.38) || maCloth) {
      vec2 q = maFlat;
      float px = max(length(fwidth(q)), 0.0004);
      float fine = 1.0 - smoothstep(0.006, 0.03, px);
      bool yellow = maC.g > maC.r * 0.3 && maC.b < maC.g * 0.4, red = maC.g < maC.r * 0.3;
      if (maKind > 0.335) {
        // Marble, polished by hand.
        maC = maMarble(maC, q + vMaP.zx * 0.31, fine);
        vec3 n = normalize(maUp + (vec3(maNoise(q * 3.0), maNoise(q * 3.0 + 7.0), maNoise(q * 3.0 + 13.0)) - 0.5) * 0.05);
        float film = 0.035 + 0.5 * pow(1.0 - clamp(dot(maLook, n), 0.0, 1.0), 4.0);
        maShine = maRoom(reflect(-maLook, n)) * film * smoothstep(0.02, 0.5, maLit);
        maRough = 0.42;
      } else if (maKind > 0.295 || (maCloth && yellow)) {
        // Gold: beaten and chased, brown in its hollows. On cloth it is thread.
        float beat = maNoise(q * 8.0), small = maNoise(q * 27.0 + 5.0), scratch = maNoise(q * vec2(90.0, 9.0));
        vec3 bump = vec3(beat - 0.5, 0.8 * maNoise(q * 9.0 + 33.0) + 0.2 * small - 0.5, maNoise(q * 8.0 + 21.0) - 0.5) * (maCloth ? 0.1 : 0.085) * (0.3 + 0.7 * fine);
        if (maCloth) bump += vec3(0.0, sin(q.y * 420.0 + q.x * 130.0) * 0.3 * (1.0 - smoothstep(0.001, 0.006, px)), 0.0);
        vec3 n = normalize(maUp + bump);
        float worn = maFbm(q * 2.3 + 3.0);
        vec3 metal = mix(vec3(0.5, 0.27, 0.085), vec3(1.0, 0.69, 0.27), smoothstep(0.1, 0.75, worn));
        float light = clamp(maLit / 0.62, 0.0, 1.15);
        float rim = pow(1.0 - clamp(dot(maLook, n), 0.0, 1.0), 4.0);
        maShine = maRoom(reflect(-maLook, n)) * mix(metal, vec3(1.0, 0.9, 0.7), rim * 0.6) * (0.25 + 0.75 * light) * (maCloth ? 0.45 : 0.92);
        maC = metal * light * (maCloth ? 0.5 : 0.3) * (0.86 + 0.28 * scratch * fine);
        // The room is mirrored above; the sun's own spark would break up on thin things.
        maRough = 0.7;
      } else if (maKind > 0.255 || (maCloth && red)) {
        // Velvet: dark where one looks into the pile, light along its edges; brushed this way and that, a pattern woven in.
        float look = clamp(dot(maLook, maUp), 0.0, 1.0);
        float nap = maFbm(q * 1.7 + 6.0), pile = maNoise(q * 170.0) * (1.0 - smoothstep(0.002, 0.009, px));
        vec2 t = q / vec2(0.62, 0.9);
        t.x += 0.5 * mod(floor(t.y), 2.0);
        vec2 m = abs(fract(t) - 0.5);
        // An ogee with a flower of flames in it.
        float ogee = abs(m.x - 0.25 - 0.2 * cos(m.y * 6.2831853));
        float petal = length(m * vec2(1.0, 1.35)) - 0.11 - 0.06 * cos(atan(m.y, m.x) * 6.0);
        float edge = max(px * 1.4, 0.012);
        float woven = max(1.0 - smoothstep(0.012, 0.012 + edge, ogee), 1.0 - smoothstep(0.0, edge, petal)) * (1.0 - smoothstep(0.03, 0.14, px));
        vec3 dye = vec3(maC.r, maC.g * 0.8, maC.b * 0.9);
        maC = dye * (0.42 + 0.4 * nap + 0.2 * pile) * (1.0 + 0.55 * woven);
        maShine = dye * vec3(1.0, 1.25, 1.2) * pow(1.0 - look, 2.6) * (0.5 + 0.8 * nap) * 0.85;
        maRough = 0.95;
      } else if (maCloth) {
        // Silk.
        maC *= 0.72 + 0.3 * maNoise(q * vec2(3.0, 40.0)) * fine;
        maRough = 0.6;
      } else if (maKind > 0.215) {
        // Oak, oiled and old: rings drawn out along the board, pores, darker toward the foot.
        vec2 g = vec2(q.x * 6.0 + 1.3 * maNoise(q * vec2(1.6, 0.35)), q.y * 0.42);
        float ring = 0.5 + 0.5 * sin((g.x + 1.4 * maNoise(g * vec2(1.0, 1.7))) * 9.0);
        float pore = maNoise(q * vec2(120.0, 6.0));
        maC *= mix(vec3(0.62, 0.55, 0.5), vec3(1.22, 1.12, 1.0), 0.65 * ring + 0.35 * maFbm(g));
        maC *= 1.0 - 0.35 * fine * smoothstep(0.62, 0.8, pore);
        float film = 0.03 + 0.3 * pow(1.0 - clamp(dot(maLook, maUp), 0.0, 1.0), 4.0);
        maShine = maRoom(reflect(-maLook, normalize(maUp + vec3(ring - 0.5) * 0.08))) * film * smoothstep(0.0, 0.2, maLit);
        maRough = 0.55;
      } else if (maKind > 0.175) {
        // Enamel and painted plaster: laid on in coats, dull in places, fine cracks, dust of gold leaf.
        float coat = maFbm(q * 0.8 + 8.0);
        maC *= 0.62 + 0.7 * coat;
        float crack = 1.0 - smoothstep(0.004, 0.012 + px, abs(maNoise(q * 1.9 + 0.6 * maNoise(q * 5.0)) - 0.5));
        maC *= 1.0 - 0.35 * crack * fine;
        float dust = step(0.972, maHash(floor(q * 16.0))) * (1.0 - smoothstep(0.12, 0.3, length(fract(q * 16.0) - 0.5))) * fine;
        maShine = vec3(0.5, 0.32, 0.1) * dust * 0.5 * maLit * 4.0;
        maShine += maRoom(reflect(-maLook, maUp)) * (0.02 + 0.22 * pow(1.0 - clamp(dot(maLook, maUp), 0.0, 1.0), 4.0)) * smoothstep(0.0, 0.1, maLit);
        maRough = 0.5;
      } else {
        // Wrought iron: hammer marks, a dull gleam.
        vec3 n = normalize(maUp + (vec3(maNoise(q * 14.0), maNoise(q * 14.0 + 3.0), maNoise(q * 14.0 + 9.0)) - 0.5) * 0.4);
        maC *= 0.5 + 0.5 * maFbm(q * 3.0);
        maShine = maRoom(reflect(-maLook, n)) * vec3(0.3, 0.27, 0.25) * smoothstep(0.0, 0.12, maLit);
        maRough = 0.5;
      }
    } else`;

/** After the slabs of the floor are laid: each cut from another block, worn dull in the middle of the way. */
export const ROYAL_FLOOR = /* glsl */ `
      vec2 cutAt = q * 0.9 + vec2(a, b) * 37.0;
      maC = maMarble(maC, cutAt, 1.0 - smoothstep(0.006, 0.03, px));
      maC = mix(maC, maC * vec3(0.74, 0.7, 0.7), step(0.78, a) * near * 0.8);
      maGloss = clamp((0.62 + 0.3 * maNoise(q * 0.5)) * (1.0 - 0.9 * seam) * (0.86 + 0.14 * b), 0.0, 1.0) * step(0.7, maN.y);
      maRough = 0.4;
`;
