import { clamp, lerp, noise2, smoothstep } from './noise';

/**
 * The Hollow Court (#152): where the Warden is fought, on open land between
 * the Halo Fields and the Pale Steppe. Pure: the ground, the floor's shader,
 * the plants and the fight all ask here.
 */
export const COURT = {
  x: 400,
  z: -300,
  /** Height of its floor. */
  level: 3.2,
  /** The paved floor, m. */
  floor: 47,
  /** Nothing grows within this. */
  clear: 60,
  /** The fight stays within this. */
  fight: 43,
  /** Where the hero comes in, m south of the middle. */
  entry: 34,
} as const;

const LIP = { from: 49, top: 68, out: 112 } as const;

/** Level ground, then a broken lip of land all round it that closes the view; a way in from the south. */
export function courtGround(x: number, z: number, h: number): number {
  const dx = x - COURT.x;
  const dz = z - COURT.z;
  if (Math.abs(dx) > LIP.out || Math.abs(dz) > LIP.out) return h;
  const d = Math.hypot(dx, dz);
  if (d >= LIP.out) return h;
  const land = lerp(COURT.level, h, smoothstep(LIP.top, LIP.out, d));
  if (d <= LIP.from) return land;
  const gate = dz > 0 ? smoothstep(7, 20, Math.abs(dx)) : 1;
  const high = 5.5 + 6 * noise2(x * 0.045 + 3, z * 0.045 - 8) + 1.6 * noise2(x * 0.16, z * 0.16 + 5);
  const lip = smoothstep(LIP.from, LIP.top, d) * (1 - smoothstep(LIP.top + 6, LIP.out, d));
  return land + high * lip * gate;
}

/** Metres from the middle. */
export function courtDistance(x: number, z: number): number {
  return Math.hypot(x - COURT.x, z - COURT.z);
}

/** How freely grass grows: none on the floor, thin on the lip. */
export function courtGrass(x: number, z: number): number {
  const d = courtDistance(x, z);
  return d > 90 ? 1 : clamp(smoothstep(COURT.floor + 2, 90, d), 0, 1);
}

/** The floor (terrain shader): ringed flagstones round a black sun, grooves of ember light. `uCourt`: x, z, radius, light. */
export const COURT_PARS = /* glsl */ `
uniform vec4 uCourt;
float tCourtGlow;
float tCourtDead;
/** A line of half width h at distance d, as sharp as the picture allows. */
float cLine(float d, float h, float px) { return 1.0 - smoothstep(h - px * 0.5, h + px, abs(d)); }
`;

export const COURT_COLOR = /* glsl */ `
  tCourtGlow = 0.0;
  tCourtDead = 0.0;
  vec2 cP = xz - uCourt.xy;
  float cR = length(cP);
  if (uCourt.z > 0.0 && cR < uCourt.z + 62.0) {
    // The land round it is dead: ash and cinder, wandering out into the green and the snow.
    float cWan = (tFbm3(xz * 0.035 + 40.0) - 0.5) * 34.0 + (tNoise(xz * 0.3) - 0.5) * 5.0;
    float cDead = 1.0 - smoothstep(uCourt.z + 22.0, uCourt.z + 42.0, cR + cWan);
    vec3 cinder = mix(vec3(0.075, 0.068, 0.07), vec3(0.2, 0.18, 0.17), tFbm3(xz * 0.13 + 12.0));
    cinder = mix(cinder, vec3(0.3, 0.27, 0.25), smoothstep(0.55, 0.8, tFbm2(xz * 0.4 - 6.0)) * 0.5);
    col = mix(col, tLayer(cinder, 5, xz, cDead), cDead * 0.96);
    tCourtDead = cDead;
  }
  if (uCourt.z > 0.0 && cR < uCourt.z + 6.0) {
    float cPx = max(max(fwidth(xz.x), fwidth(xz.y)), 0.002);
    float cNear = exp(-tDist * 0.03);
    float cA = atan(cP.y, cP.x) / 6.2831853 + 0.5;
    // Rings of slabs, each ring turned its own way.
    const float CW = 2.35;
    float cRing = floor(cR / CW);
    float cN = max(6.0, floor(6.2831853 * (cRing + 0.5) * CW / 3.1));
    float cU = cA * cN + tHash(vec2(cRing, 3.0));
    float cI = mod(floor(cU), cN);
    vec2 cId = vec2(cRing, cI);
    float wob = (tNoise(xz * 1.9) - 0.5) * 0.1;
    float eR = min(fract(cR / CW), 1.0 - fract(cR / CW)) * CW;
    float eA = min(fract(cU), 1.0 - fract(cU)) * 6.2831853 * cR / cN;
    float edge = min(eR, eA) + wob;
    float h1 = tHash(cId + 0.7);
    float h2 = tHash(cId + 9.3);
    float h3 = tHash(cId + 21.1);
    // Old cracks run across them; corners are gone.
    vec2 cq = (xz - normalize(cP + 0.001) * (cRing + 0.5) * CW - uCourt.xy);
    float cdir = h2 * 3.14159;
    float cacross = dot(cq, vec2(cos(cdir), sin(cdir))) + (h1 - 0.5) * 0.8 + (tNoise(xz * 0.9 + h3 * 30.0) - 0.5) * 0.45 + (tNoise(xz * 6.0) - 0.5) * 0.09;
    float crack = step(0.66, h3) * (1.0 - smoothstep(0.012, 0.04 + cPx, abs(cacross)));
    float seam = 1.0 - smoothstep(0.03, 0.085 + cPx, edge);
    float worn = tFbm3(xz * 0.075 + 9.0);
    // Toward the rim the floor breaks up and the land takes it back.
    float gone = smoothstep(uCourt.z - 13.0, uCourt.z + 1.0, cR + (worn - 0.5) * 16.0);
    float laid = smoothstep(0.0, 0.05, h3 + 0.04 - gone) * smoothstep(uCourt.z + 3.0, uCourt.z - 1.0, cR + (worn - 0.5) * 5.0);
    vec3 slab = mix(vec3(0.105, 0.1, 0.108), vec3(0.235, 0.215, 0.205), h1 * 0.7 + worn * 0.3);
    slab = mix(slab, vec3(0.2, 0.15, 0.125), step(0.8, h2) * 0.7);
    tSoft = 0.9;
    slab = tLayer(slab, 3, xz * 1.6 + h2 * 5.0, laid);
    slab *= 0.8 + 0.4 * tFbm3(xz * 0.9 + h1 * 7.0);
    slab *= 1.0 + (tGrain(floor(mod(xz, 97.0) * 60.0)) - 0.5) * 0.22 * cNear;
    // Feet and blades have polished the tops, and rounded the edges light.
    slab *= 1.0 + 0.35 * (smoothstep(0.08, 0.16, edge) - smoothstep(0.16, 0.34, edge)) * exp(-tDist * 0.02);

    // The sign cut into it: a black sun, its rays, the ring that was its crown.
    float cT = cA * 6.2831853;
    float disc = 1.0 - smoothstep(6.0 - cPx, 6.0 + cPx, cR);
    float cut = cLine(cR - 6.5, 0.16, cPx) + cLine(cR - 14.2, 0.1, cPx) + cLine(cR - 15.9, 0.1, cPx) + cLine(cR - 31.2, 0.12, cPx);
    // Sixteen rays, long and short.
    float rayA = abs(fract(cA * 16.0) - 0.5) * 2.0;
    float longRay = step(0.5, fract(floor(cA * 16.0) * 0.5 + 0.25));
    float rayTo = mix(10.4, 13.8, longRay);
    float rayW = (1.0 - rayA) * 6.2831853 * cR / 32.0 - (cR - 7.1) * 0.02;
    float rayHalf = 1.15 * (1.0 - clamp((cR - 7.1) / (rayTo - 7.1), 0.0, 1.0));
    float inRay = step(7.1, cR) * step(cR, rayTo);
    float cent = rayA * 6.2831853 * cR / 32.0;
    float rayFill = inRay * (1.0 - smoothstep(rayHalf - cPx, rayHalf + cPx, cent));
    float rayLine = inRay * cLine(cent - rayHalf, 0.07, cPx);
    // Marks between the two rings, a different one in every place.
    float gA = cA * 48.0;
    vec2 gc = vec2((fract(gA) - 0.5) * 6.2831853 * 15.05 / 48.0, cR - 15.05);
    float gk = tHash(vec2(floor(gA), 5.0));
    float mark = step(abs(gc.y), 0.55) * max(cLine(gc.x, 0.05, cPx), max(cLine(gc.y - (gk - 0.5) * 0.7, 0.05, cPx) * step(abs(gc.x), 0.42), cLine(length(gc - vec2(0.0, (0.5 - gk) * 0.5)) - 0.2 - gk * 0.12, 0.045, cPx)));
    cut = clamp(max(max(cut, rayLine), mark), 0.0, 1.0);
    slab = mix(slab, vec3(0.028, 0.026, 0.032) * (0.7 + 0.6 * tFbm2(xz * 0.7)), disc * 0.88);
    slab = mix(slab, slab * vec3(0.5, 0.45, 0.45), rayFill * 0.8);
    slab *= 1.0 - 0.7 * cut;

    // Grooves that still hold fire: a ring, eight spokes, an outer ring.
    float sA = abs(fract(cA * 8.0 + 0.5) - 0.5) * 6.2831853 * cR / 8.0;
    float spoke = step(16.4, cR) * step(cR, 30.6);
    float wander = (tNoise(xz * 0.8 + 3.0) - 0.5) * 0.12;
    float g = min(min(abs(cR - 16.4 + wander), abs(cR - 30.6 + wander)), mix(9.0, sA + wander, spoke));
    g = min(g, abs(cR - 6.5));
    float groove = 1.0 - smoothstep(0.15, 0.19 + cPx, g);
    float live = smoothstep(0.34, 0.62, tFbm3(xz * 0.11 - vec2(uCloudTime * 0.05, uCloudTime * 0.03)));
    float breath = 0.75 + 0.25 * sin(uCloudTime * 1.1 + cR * 0.25);
    float fire = live * breath * (0.65 + 0.5 * tNoise(xz * 3.0 + uCloudTime * 0.3));
    slab = mix(slab, vec3(0.025, 0.018, 0.016), groove * 0.92);
    slab *= 1.0 - 0.72 * max(seam, crack * 0.8);
    tCourtGlow = laid * uCourt.w * fire * (groove * (1.0 - smoothstep(0.0, 0.2, g) * 0.6) + 0.07 * exp(-g * 2.6) + 0.12 * exp(-g * 0.9) * 0.4);

    // Ash and earth lie between and over the stones.
    float drift = smoothstep(0.52, 0.8, tFbm3(xz * 0.17 + 31.0) + seam * 0.1);
    vec3 dust = mix(vec3(0.12, 0.108, 0.105), vec3(0.22, 0.195, 0.18), fineN) * (0.85 + 0.3 * grain);
    vec3 earth = tLayer(dust, 5, xz, 1.0 - laid);
    slab = mix(slab, dust, drift * 0.45 * (1.0 - groove));
    float cIn = 1.0 - smoothstep(uCourt.z - 1.0, uCourt.z + 6.0, cR + (worn - 0.5) * 7.0);
    col = mix(col, mix(earth, slab, laid), cIn);
    // Every slab lies a little its own way.
    tPerturb = mix(tPerturb, tPerturb * 0.6 + vec3(h1 - 0.5, 0.0, h2 - 0.5) * 0.16 * laid, cIn);
  }
`;

export const COURT_GLOW = /* glsl */ `
  totalEmissiveRadiance += vec3(1.0, 0.27, 0.055) * tCourtGlow * 4.2 * (1.0 - tDmg.g);`;
