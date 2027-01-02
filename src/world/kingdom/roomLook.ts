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
varying vec3 vRmEye;
/** What a polished thing sees round it: the floor dark, walls and lamps warm, the ceiling dim; broken up as a furnished room is. */
vec3 roomSeen(vec3 r) {
  vec3 c = mix(vec3(0.07, 0.045, 0.03), vec3(0.62, 0.46, 0.31), smoothstep(-0.55, 0.2, r.y)) * mix(1.0, 0.3, smoothstep(0.35, 0.95, r.y));
  vec2 q = vec2(atan(r.x, r.z) * 1.9, r.y * 2.6);
  return c * (0.35 + 1.5 * smoothstep(0.3, 0.75, maNoise(q + 3.0)));
}
/** The direction a face looks in once its relief h (metres) is counted. */
vec3 roomRelief(vec3 n, float h) {
  vec3 dx = dFdx(vMaP), dy = dFdy(vMaP);
  vec3 a = cross(dy, n), b = cross(n, dx);
  float det = dot(dx, a);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * a + dFdy(h) * b));
}
/**
 * Lamps, fires and windows of this room; and its corners, where little of it comes. shine: how polished the thing is and
 * how narrow its gleam; metal: its gleam has its own colour, and little else is seen of it.
 */
vec3 roomLight(vec3 p, vec3 n, vec3 albedo, vec2 shine, float metal) {
  // Light that has gone from wall to wall: no corner is as blue as the night outside.
  vec3 sum = vec3(0.17, 0.125, 0.085);
  vec3 eye = normalize(vRmEye);
  vec3 gleam = vec3(0.0);
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= rmCount) break;
    vec3 to = rmAt[i].xyz - p;
    float d = length(to), reach = rmAt[i].w;
    if (d > reach) continue;
    float fall = 1.0 - d / reach;
    float k = rmTint[i].a;
    float at = rmNow.y + float(i) * 3.7;
    k = k > 1.5 ? rmNow.x : k > 0.5 ? 0.94 + 0.05 * sin(at * 9.3) * sin(at * 4.1) + 0.04 * sin(at * 14.9) : 1.0;
    vec3 lamp = rmTint[i].rgb * 1.18 * fall * fall * k;
    vec3 way = to / d;
    sum += lamp * smoothstep(-0.4, 0.65, dot(n, way));
    gleam += lamp * pow(max(dot(n, normalize(way + eye)), 0.0), shine.y) * step(0.0, dot(n, way));
  }
  sum /= 1.0 + 0.32 * max(sum.r, max(sum.g, sum.b));
  gleam /= 1.0 + 0.2 * max(gleam.r, max(gleam.g, gleam.b));
  vec3 c = smoothstep(vec3(-0.05), vec3(0.75), min(p - rmLow, rmHigh - p));
  float least = max(min(c.x, min(c.y, c.z)), 0.02);
  float open = mix(0.5, 1.0, clamp(c.x * c.y * c.z / least, 0.0, 1.0));
  float rim = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 4.0);
  vec3 own = mix(vec3(0.045 + 0.5 * rim), albedo * 1.25 + 0.3 * rim, metal);
  vec3 seen = roomSeen(reflect(-eye, n)) * dot(sum, vec3(0.5, 0.4, 0.1)) * mix(1.0, 1.9, metal);
  return open * (albedo * sum * mix(1.0, 0.3, metal) + shine.x * own * (seen + gleam * mix(4.0, 2.4, metal)));
}
`;

/**
 * What a face in a room is made of, by its vertex alpha (caldrath_rooms.py), its relief and its gleam. Wood (1/255, 2/255, 3/255:
 * grain along x, z, upright), metal (4/255), leather (6/255), hewn flags (8/255), a knotted rug (11/255: red and
 * green are the place on it), roasted meat (12/255), fired clay (13/255), plaster (0.06), all else plain.
 */
const SURFACE = /* glsl */ `
  float rmH = 0.0, rmMetal = 0.0;
  vec2 rmShine = vec2(0.25, 14.0);
  vec3 rmFace = normalize(vMaN);
  vec3 rmAbs = abs(rmFace);
  float rmFar = length(vViewPosition), rmNear = exp(-rmFar * 0.1);
  vec2 rmWall = rmAbs.y > 0.7 ? vMaP.xz : rmAbs.x > rmAbs.z ? vMaP.zy : vMaP.xy;
  if (vMaA > 0.002 && vMaA < 0.0135) {
    // Wood: years that bend round knots, pores, splits, and a lacquer worn off where hands and feet go.
    float rmAlong = floor(vMaA * 255.0 + 0.5);
    vec2 q = rmAlong < 1.5 ? vec2(vMaP.x, rmAbs.y > 0.5 ? vMaP.z : vMaP.y) : rmAlong < 2.5 ? vec2(vMaP.z, rmAbs.y > 0.5 ? vMaP.x : vMaP.y) : vec2(vMaP.y, rmAbs.x > 0.5 ? vMaP.z : vMaP.x);
    vec2 cell = vec2(floor(q.x * 0.9), floor(q.y * 4.2));
    vec2 eyeAt = (cell + 0.2 + 0.6 * vec2(maHash(cell + 3.1), maHash(cell + 8.7))) / vec2(0.9, 4.2);
    vec2 off = (q - eyeAt) * vec2(1.0, 2.6);
    float knot = step(0.72, maHash(cell + 1.7)) * exp(-dot(off, off) * 420.0);
    float bow = maNoise(q * vec2(0.8, 2.3)) * 0.09 + knot * 0.05 * sign(off.y);
    float years = (q.y + bow) * 34.0 + maNoise(q * vec2(0.5, 3.0)) * 2.2;
    float ring = abs(fract(years) - 0.5) * 2.0;
    float broad = maNoise(vec2(q.x * 0.55, (q.y + bow) * 21.0));
    float pore = smoothstep(0.58, 0.86, maNoise(vec2(q.x * 7.0, (q.y + bow) * 210.0)));
    float split = smoothstep(0.83, 0.9, maNoise(vec2(q.x * 0.9 + 3.0, (q.y + bow) * 30.0 + 7.0)));
    float rub = maFbm(q * vec2(1.1, 1.9) + 4.0);
    // Paint is dull, and gone where knees and hands have been: the wood shows.
    vec3 coat = diffuseColor.rgb;
    if (!(coat.r > coat.g * 1.3 && coat.g > coat.b * 1.2)) {
      coat = mix(vec3(dot(coat, vec3(0.35, 0.5, 0.15))), coat, 0.76);
      diffuseColor.rgb = mix(coat, vec3(0.2, 0.12, 0.066), 0.85 * smoothstep(0.75, 0.8, maFbm(q * vec2(1.6, 7.0) + 60.0) + 0.12 * (maNoise(q * vec2(9.0, 70.0)) - 0.5)));
    }
    diffuseColor.rgb *= (0.8 + 0.5 * broad) * (0.86 + 0.24 * ring) * (0.84 + 0.34 * rub);
    diffuseColor.rgb *= 1.0 - 0.42 * pore * rmNear;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.3, 0.25, 0.22), clamp(knot * 1.1 + split * rmNear, 0.0, 1.0));
    // Grime settles low and in the grain.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.6, 0.55), 0.6 * smoothstep(0.5, 0.75, maFbm(q * 2.3 + 20.0)));
    rmH = 0.0011 * ring * rmNear - 0.0009 * pore * rmNear - 0.0035 * split - 0.002 * knot + 0.003 * maNoise(q * vec2(1.3, 9.0));
    rmShine = vec2(mix(0.95, 0.2, smoothstep(0.35, 0.65, rub)) * (1.0 - 0.7 * split), 34.0);
  } else if (vMaA > 0.0135 && vMaA < 0.0178) {
    // Metal: forged and filed, scratched, dark where nobody rubs it.
    vec3 q = vMaP * 1.0;
    float dent = maFbm(rmWall * 23.0 + q.y * 5.0);
    float fine = maNoise(vec2(dot(rmWall, vec2(0.9, 0.44)) * 330.0, dot(rmWall, vec2(-0.44, 0.9)) * 16.0)), cross_ = maNoise(vec2(dot(rmWall, vec2(0.6, -0.8)) * 290.0, dot(rmWall, vec2(0.8, 0.6)) * 13.0) + 5.0);
    float stain = smoothstep(0.42, 0.72, maFbm(rmWall * 6.5 + q.x * 2.0 + 9.0));
    diffuseColor.rgb *= (0.84 + 0.3 * dent) * (1.0 + (fine + cross_ - 1.0) * 0.14 * rmNear * rmNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.45, 0.41), stain * 0.55);
    rmH = 0.0011 * dent + 0.00005 * (fine + cross_) * rmNear;
    rmMetal = 1.0;
    rmShine = vec2(mix(1.0, 0.5, stain), mix(70.0, 22.0, stain));
  } else if (vMaA > 0.0215 && vMaA < 0.0255) {
    // Leather: a skin of small cells, darker in its folds, polished by hands.
    float cells = maNoise(rmWall * 150.0) * 0.6 + maNoise(rmWall * 71.0 + 4.0) * 0.4, fold = maFbm(rmWall * 9.0);
    diffuseColor.rgb *= (0.66 + 0.6 * fold) * (0.82 + 0.32 * cells);
    rmH = 0.0005 * cells * rmNear + 0.0016 * fold;
    rmShine = vec2(0.75 * (0.5 + 0.8 * fold), 20.0);
  } else if (vMaA > 0.0255 && vMaA < 0.0295) {
    // Cloth: warp and weft, a slub here and there, soft where it lies in folds; it takes light at its rim, not in a gleam.
    vec2 q = rmWall + vMaP.yx * vec2(0.31, 0.17);
    float px = length(fwidth(rmWall)), fine = 1.0 - smoothstep(0.0006, 0.0022, px);
    float warp = sin(q.x * 1900.0), weft = sin(q.y * 1900.0), slub = maNoise(q * vec2(24.0, 420.0)) + maNoise(q * vec2(420.0, 24.0));
    float soft = maFbm(rmWall * 7.0 + vMaP.y * 2.0);
    diffuseColor.rgb *= (0.84 + 0.3 * soft) * (1.0 + 0.1 * warp * weft * fine) * (1.0 + (slub - 1.0) * 0.22 * rmNear);
    diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15))), diffuseColor.rgb, 0.86);
    rmH = 0.0024 * soft + 0.00012 * (warp + weft) * fine;
    rmShine = vec2(0.34, 5.0);
  } else if (vMaA > 0.034 && vMaA < 0.0365) {
    // Crust: blistered, browner in patches, flour where nobody brushed it off.
    vec3 q = vMaP;
    float patch_ = maFbm(rmWall * 17.0 + q.y * 9.0), blister = maNoise(rmWall * 95.0 + q.y * 40.0);
    float flour = smoothstep(0.5, 0.72, maFbm(q.xz * 21.0 + 7.0)) * smoothstep(0.2, 0.8, rmFace.y);
    diffuseColor.rgb *= mix(vec3(0.66, 0.56, 0.48), vec3(1.12, 1.08, 1.02), smoothstep(0.3, 0.68, patch_)) * (0.86 + 0.26 * blister);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.8, 0.66), 0.5 * flour);
    rmH = 0.0022 * patch_ + 0.0007 * blister * rmNear;
    rmShine = vec2(0.5 * (1.0 - flour), 15.0);
  } else if (vMaA > 0.0375 && vMaA < 0.041) {
    // Glazed, iced, cut: smooth and wet to the eye.
    float pool = maFbm(rmWall * 12.0);
    diffuseColor.rgb *= 0.9 + 0.18 * pool;
    rmH = 0.0004 * pool;
    rmShine = vec2(1.5, 90.0);
  } else if (vMaA > 0.03 && vMaA < 0.033) {
    // Hewn flags: clouded, pitted, rubbed smooth where one walks.
    vec2 q = vMaP.xz;
    float walked = maFbm(q * 0.9 + 2.0);
    float pits = smoothstep(0.68, 0.85, maNoise(q * 43.0)) * smoothstep(0.4, 0.65, maFbm(q * 3.1 + 9.0));
    float chisel = maNoise(vec2(dot(q, vec2(0.8, 0.6)) * 46.0, dot(q, vec2(-0.6, 0.8)) * 7.0));
    diffuseColor.rgb *= (0.7 + 0.55 * maFbm(q * 1.7)) * (1.0 - 0.45 * pits * rmNear) * (1.0 + (maNoise(q * 46.0) - 0.5) * 0.24 * rmNear);
    rmH = 0.004 * maFbm(q * 3.4) + 0.0014 * chisel * (1.0 - walked) - 0.003 * pits;
    rmShine = vec2(smoothstep(0.35, 0.65, walked) * 0.9, 26.0);
  } else if (vMaA > 0.0415 && vMaA < 0.045) {
    // A rug, knot by knot: selvage, border between gold lines, a field of small flowers, a medallion, its corners answering it.
    vec2 uv = vColor.rg, q = (uv - 0.5) * vec2(1.5, 1.0);
    float kind = floor(vColor.b * 4.0), shade_ = fract(vColor.b * 4.0) * 1.06;
    vec2 wide = fwidth(q);
    float px = max(wide.x, wide.y), fine = 1.0 - smoothstep(0.003, 0.009, px), e = max(0.0035, px);
    vec2 knot = floor(q * 145.0), k = mix(q, (knot + 0.5) / 145.0, fine);
    vec2 a = abs(k);
    vec3 red = kind < 0.5 ? vec3(0.3, 0.035, 0.035) : kind < 1.5 ? vec3(0.07, 0.15, 0.06) : kind < 2.5 ? vec3(0.13, 0.045, 0.2) : vec3(0.035, 0.15, 0.16);
    vec3 blue = kind < 0.5 ? vec3(0.028, 0.045, 0.13) : kind < 1.5 ? vec3(0.26, 0.085, 0.06) : kind < 2.5 ? vec3(0.03, 0.035, 0.13) : vec3(0.28, 0.06, 0.07);
    vec3 gold = vec3(0.56, 0.35, 0.1), cream = vec3(0.68, 0.56, 0.36);
    float rim = min(0.75 - a.x, 0.5 - a.y);
    // The field: flowers in a net, set off row by row.
    vec2 g = k / 0.075;
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = fract(g) - 0.5;
    float fl = length(f), petal = 0.24 + 0.1 * cos(atan(f.y, f.x) * 4.0), soft = e / 0.075;
    vec3 c = mix(red, mix(gold, cream, step(0.5, fract(dot(floor(g), vec2(0.5, 0.25))))), (1.0 - smoothstep(petal - soft, petal + soft, fl)) * 0.8);
    c = mix(c, blue, 1.0 - smoothstep(0.09 - soft, 0.09 + soft, fl));
    // The medallion, stepped as knots must step it; and a quarter of it in each corner.
    for (int i = 0; i < 2; i++) {
      vec2 o = i == 0 ? a : abs(a - vec2(0.61, 0.36));
      vec2 w = i == 0 ? vec2(0.4, 0.27) : vec2(0.2, 0.14);
      float d = o.x / w.x + o.y / w.y + 0.05 * abs(fract(o.y * 22.0) - 0.5), s = e / w.y;
      if (d > 1.3) continue;
      c = mix(c, cream, 1.0 - smoothstep(1.0 - s, 1.0 + s, d));
      c = mix(c, blue, 1.0 - smoothstep(0.93 - s, 0.93 + s, d));
      float ray = 0.66 + 0.09 * cos(atan(o.y * 1.5, o.x) * 12.0);
      c = mix(c, gold, (1.0 - smoothstep(ray - s, ray + s, d)) * smoothstep(0.52 - s, 0.52 + s, d));
      c = mix(c, red * 1.25, 1.0 - smoothstep(0.5 - s, 0.5 + s, d));
      c = mix(c, cream, (1.0 - smoothstep(0.27 - s, 0.27 + s, d)) * smoothstep(0.13 - s, 0.13 + s, d));
    }
    // The border: rosettes and a stem that winds between them.
    float run = 0.75 - a.x < 0.5 - a.y ? k.y : k.x, over = rim - 0.088;
    float turn = (run + 0.04) / 0.08, lo = fract(turn) - 0.5;
    float ros = length(vec2(lo * 0.08, over)), stem = abs(over - 0.02 * sin(turn * 3.14159));
    vec3 b = mix(blue, mix(red, blue, 0.25) * 2.0, 1.0 - smoothstep(0.002, 0.002 + e, stem));
    b = mix(b, mod(floor(turn), 2.0) < 0.5 ? gold : cream, 1.0 - smoothstep(0.021 - e, 0.021 + e, ros));
    b = mix(b, red, 1.0 - smoothstep(0.009 - e, 0.009 + e, ros));
    c = mix(c, b, 1.0 - smoothstep(0.136 - e, 0.136 + e, rim));
    float line = min(abs(rim - 0.136), abs(rim - 0.042));
    c = mix(c, gold, 1.0 - smoothstep(0.005, 0.005 + e, line));
    c = mix(c, mix(red, cream, step(abs(fract(run / 0.03) - 0.5) * 0.06, rim - 0.008)) * 0.9, 1.0 - smoothstep(0.036, 0.036 + e, rim));
    c = mix(c, blue * 0.55, 1.0 - smoothstep(0.008, 0.008 + e, rim));
    // Wool of several dyeings; trodden thin along its middle, where the warp comes through; dust.
    float tuft = maHash(knot + 3.0), walked = smoothstep(0.42, 0.75, maFbm(vMaP.xz * 2.6 + 5.0) + 0.16 - 0.5 * abs(q.y));
    c *= (0.86 + 0.28 * maNoise(vec2(q.y * 26.0, 3.0))) * mix(1.0, 0.72 + 0.5 * tuft, fine);
    float grey = dot(c, vec3(0.35, 0.5, 0.15));
    c = mix(c, mix(vec3(grey), c, 0.6) * 1.1 + vec3(0.05, 0.042, 0.03), 0.65 * walked);
    c = mix(c, vec3(0.3, 0.24, 0.16), 0.55 * walked * fine * step(0.78, maHash(knot + 11.0)));
    c *= 0.82 + 0.3 * maFbm(vMaP.xz * 5.0 + 2.0);
    diffuseColor.rgb = c * shade_;
    vec2 in_ = fract(q * 145.0) - 0.5;
    rmH = (0.0022 * tuft - 0.006 * dot(in_, in_)) * fine * (1.0 - 0.6 * walked) + 0.002 * maFbm(vMaP.xz * 9.0);
    rmShine = vec2(0.22, 4.0);
  } else if (vMaA > 0.0455 && vMaA < 0.0485) {
    // Roasted: crisp and dark in patches, its fibres, fat that gleams where it ran.
    float patch_ = maFbm(rmWall * 26.0 + vMaP.y * 11.0), crisp = maNoise(rmWall * 120.0 + vMaP.y * 50.0);
    float wet = smoothstep(0.4, 0.66, maFbm(rmWall * 19.0 + vMaP.y * 14.0 + 7.0));
    diffuseColor.rgb *= mix(vec3(0.55, 0.45, 0.38), vec3(1.16, 1.08, 1.0), smoothstep(0.3, 0.66, patch_)) * (0.84 + 0.3 * crisp);
    rmH = 0.0026 * patch_ + 0.0007 * crisp * rmNear;
    rmShine = vec2(mix(0.45, 1.7, wet), mix(14.0, 46.0, wet));
  } else if (vMaA > 0.049 && vMaA < 0.053) {
    // Fired clay: the rings of the wheel, fire clouds, lime that bloomed out of it, damp at its foot.
    float ring = maNoise(vec2(vMaP.y * 240.0, 1.0)) * 0.6 + maNoise(vec2(vMaP.y * 90.0, 7.0)) * 0.4;
    float cloud = maFbm(rmWall * 9.0 + vMaP.y * 3.0), grit = maNoise(rmWall * 210.0 + vMaP.y * 60.0);
    float lime = smoothstep(0.54, 0.74, maFbm(rmWall * vec2(15.0, 9.0) + 31.0));
    diffuseColor.rgb *= (0.68 + 0.56 * cloud) * (0.9 + 0.2 * ring) * (1.0 + (grit - 0.5) * 0.3 * rmNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.52, 0.44), 0.42 * lime);
    rmH = 0.0008 * ring + 0.0008 * cloud + 0.0003 * grit * rmNear;
    rmShine = vec2(0.2, 9.0);
  } else if (vMaA > 0.05 && vMaA < 0.068) {
    // Plaster: put on with a trowel, this way and that; hair cracks, and smoke under the ceiling and behind the chairs.
    vec2 one = vec2(dot(rmWall, vec2(0.86, 0.5)) * 2.1, dot(rmWall, vec2(-0.5, 0.86)) * 15.0), two = vec2(dot(rmWall, vec2(0.77, -0.64)) * 1.8, dot(rmWall, vec2(0.64, 0.77)) * 13.0);
    float trowel = mix(maNoise(one), maNoise(two + 9.0), smoothstep(0.4, 0.6, maNoise(rmWall * 1.9 + 11.0)));
    float lump = maFbm(rmWall * 2.7), sand = maNoise(rmWall * 130.0);
    float vein = abs(maFbm(rmWall * 2.6 + 23.0) - 0.5);
    float crack = (1.0 - smoothstep(0.0015, 0.005, vein)) * smoothstep(0.7, 0.8, maNoise(rmWall * 1.3 + 51.0));
    float top = smoothstep(1.3, 0.0, rmHigh.y - vMaP.y), smoke = smoothstep(0.3, 0.75, maFbm(rmWall * vec2(1.4, 0.8) + 30.0));
    diffuseColor.rgb *= (0.8 + 0.3 * lump) * (0.93 + 0.13 * trowel) * (1.0 + (sand - 0.5) * 0.14 * rmNear);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.57, 0.46), clamp(smoke * (0.35 + 0.65 * top), 0.0, 1.0) * 0.75);
    diffuseColor.rgb *= 1.0 - 0.55 * crack * rmNear;
    rmH = 0.0055 * lump + 0.0022 * trowel + 0.0003 * sand * rmNear - 0.003 * crack;
    rmShine = vec2(0.12, 8.0);
  } else if (vMaA > 0.88) {
    // Cut stone in mortar: blocks that stand out a little, each leaning its own way, their edges knocked about, picked with a point.
    vec2 q = rmWall + (vec2(maFbm(rmWall * 9.0), maFbm(rmWall * 9.0 + 17.0)) - 0.5) * 0.022;
    float px = max(length(fwidth(rmWall)), 0.0004);
    vec2 id, id2;
    float seam = maCourses(q, vec2(0.66, 0.31), 0.007, px, id), edge_ = maCourses(q, vec2(0.66, 0.31), 0.022, px + 0.016, id2);
    float a = maHash(id + 1.3), b = maHash(id + 8.1);
    float lump = maFbm(rmWall * 6.0 + a * 9.0), pick = maNoise(rmWall * 62.0) * 0.6 + maNoise(rmWall * 117.0) * 0.4;
    float pit = smoothstep(0.7, 0.86, maNoise(rmWall * 44.0 + 3.0)) * smoothstep(0.4, 0.7, maFbm(rmWall * 3.0 + 8.0));
    vec3 stone = vColor.rgb * mix(vec3(0.72, 0.7, 0.7), vec3(0.98, 0.93, 0.85), a) * (0.68 + 0.5 * lump) * (1.0 + (pick - 0.5) * 0.34 * rmNear) * (1.0 - 0.2 * pit * rmNear);
    stone = mix(stone, stone * vec3(1.12, 0.92, 0.72), step(0.74, b) * 0.6);
    stone *= 1.0 - 0.3 * edge_;
    vec3 mortar = vColor.rgb * vec3(0.5, 0.46, 0.41) * (0.75 + 0.5 * pick);
    diffuseColor.rgb = mix(stone, mortar, seam);
    // Soot and damp have run over all of it.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.47, 0.44), 0.75 * smoothstep(0.42, 0.72, maFbm(rmWall * vec2(1.3, 0.7) + 40.0)));
    rmH = -0.007 * max(seam, 0.55 * edge_) + 0.006 * lump + 0.0011 * pick * rmNear - 0.0025 * pit + dot(rmWall, vec2(a, b) - 0.5) * 0.05;
    rmShine = vec2(0.16, 9.0);
  } else if (vMaA < 0.002) {
    // Cloth, crockery, bread: nothing is of one tone.
    float cloud = maFbm(rmWall * 8.0 + vMaP.y * 3.0), fine = maNoise(rmWall * 90.0);
    diffuseColor.rgb *= (0.8 + 0.36 * cloud) * (1.0 + (fine - 0.5) * 0.24 * rmNear);
    rmH = 0.0011 * cloud + 0.0002 * fine * rmNear;
    rmShine = vec2(0.3, 16.0);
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
  material.defines = { ...material.defines, MA_ROOM: '', ANIME_SUN: '0.0', ANIME_OPEN: '0.3' };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      // Slabs this large are a hall's: no moss grows there (masonry.ts).
      maSlab: { value: new THREE.Vector3(1.6, 1.1, 0.17) },
      rmAt: { value: at }, rmTint: { value: tint }, rmCount: { value: Math.min(MOST, lamps.length) }, rmNow: roomNow,
      rmLow: { value: new THREE.Vector3(box[0], box[1], box[2]) }, rmHigh: { value: new THREE.Vector3(box[3], box[4], box[5]) },
    });
    // Leather (6/255) lies where the city's banners do (masonry.ts): in here only those wave.
    shader.vertexShader = shader.vertexShader
      .replace('color.a > 0.018 && color.a < 0.028', 'color.a > 0.018 && color.a < 0.0215')
      .replace('#include <common>', '#include <common>\nvarying vec3 vRmEye;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vRmEye = transpose(mat3(modelViewMatrix)) * -mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      // No hedge is clipped in a room: its number is glaze here.
      .replace('if (vMaA > 0.036 && vMaA < 0.052) {', 'if (false) {')
      .replace('void main() {', `${PARS}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `${SURFACE}\n  totalEmissiveRadiance = roomLight(vMaP, roomRelief(rmFace, rmH), diffuseColor.rgb, rmShine, rmMetal);\n  diffuseColor.rgb *= 1.0 - 0.7 * rmMetal;\n#include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => 'aurelith-room-10';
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
