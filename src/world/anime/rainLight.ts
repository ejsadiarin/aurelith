/**
 * What rain does to the light of a place (#139): the last step but the boss's sky when `MoodState` fills its block.
 * Every colour comes from the place's own mood, so a shower at dusk stays rose and one at night stays blue; the sun
 * softens into the shade instead of going out, the sky closes to one pearl tone, the haze comes nearer.
 */
const lum = (M: Float32Array, at: number): number => M[at] * 0.3 + M[at + 1] * 0.55 + M[at + 2] * 0.15;

/** Sky, haze and clouds: place in the block, how bright against the pearl tone, how far it goes there. */
const CLOSED: ReadonlyArray<readonly [at: number, k: number, much: number]> = [
  [12, 1, 0.85], // haze
  [16, 1.08, 0.85], // haze toward the sun
  [28, 0.66, 0.85], // zenith
  [32, 0.82, 0.9], // sky
  [36, 1.06, 0.85], // horizon
  [40, 0.46, 0.94], // clouds: belly, body, lit edge
  [44, 0.82, 0.9],
  [48, 1.14, 0.88],
];

/**
 * A rainy night (linear): one cold blue-grey family, lighter than a clear night because the low clouds hold what light
 * there is. The place keeps a fifth of its own tone. The lamps' light stays nearer to them, so each is a warm island.
 */
const NIGHT_SKY = [0.112, 0.18, 0.26] as const;
const NIGHT_SHADE = [0.115, 0.19, 0.25] as const;
const NIGHT_MOON = [0.13, 0.215, 0.29] as const;
const NIGHT_BOUNCE = [0.05, 0.09, 0.11] as const;

/** `night`: its share of the hour (0–1). */
export function rainLight(M: Float32Array, rain: number, wet: number, night = 0): void {
  M[24] = rain;
  M[47] = wet;
  if (rain <= 0) return;
  // One tone for the closed sky: the place's haze and horizon, cooled by its own shade, so that windows are the warm thing.
  let r = M[12] * 0.42 + M[36] * 0.16 + M[4] * 0.46;
  let g = M[13] * 0.42 + M[37] * 0.16 + M[5] * 0.46;
  let b = M[14] * 0.42 + M[38] * 0.16 + M[6] * 0.46;
  const l = r * 0.3 + g * 0.55 + b * 0.15;
  // A breath of violet: dusk turns lilac instead of brown.
  r = (r + (l - r) * 0.52) * 0.76;
  g = (g + (l - g) * 0.52) * 0.79;
  b = (b + (l - b) * 0.52) * 0.89;
  // Where the evening turns it warmer than blue, lilac.
  const warm = Math.max(0, r * 1.18 - b);
  b += warm * 0.85;
  r -= warm * 0.22;
  r += (NIGHT_SKY[0] - r) * 0.8 * night;
  g += (NIGHT_SKY[1] - g) * 0.8 * night;
  b += (NIGHT_SKY[2] - b) * 0.8 * night;
  for (const [at, k, much] of CLOSED) {
    const t = rain * much;
    M[at] += (r * k - M[at]) * t;
    M[at + 1] += (g * k - M[at + 1]) * t;
    M[at + 2] += (b * k - M[at + 2]) * t;
  }
  // The sun: a soft brightness from above that still gives things a side.
  const sun = lum(M, 0) * 0.7;
  const shade = lum(M, 4);
  for (let i = 0; i < 3; i++) {
    M[i] += (sun + (M[i] * 0.7 - sun) * 0.16 - M[i]) * 0.9 * rain;
    M[4 + i] += ((shade + (M[4 + i] - shade) * 0.72) * 1.1 - M[4 + i]) * rain;
  }
  // The same turn in the light itself, by half.
  for (const at of [0, 4]) {
    const over = Math.max(0, M[at] - M[at + 2]) * rain;
    M[at] -= over * 0.18;
    M[at + 2] += over * 0.5;
  }
  const cold = rain * night;
  if (cold > 0) {
    for (let i = 0; i < 3; i++) {
      M[i] += (NIGHT_MOON[i] - M[i]) * 0.8 * cold;
      M[4 + i] += (NIGHT_SHADE[i] - M[4 + i]) * 0.8 * cold;
      M[8 + i] += (NIGHT_BOUNCE[i] - M[8 + i]) * 0.8 * cold;
    }
  }
  M[59] = cold;
  M[15] *= 1 + 0.9 * cold; // pale mist in the distance
  M[3] *= 1 - 0.95 * rain; // disc and halo
  M[31] *= 1 - rain; // stars
  M[35] *= 1 - 0.55 * rain; // high cloud
  M[39] *= 1 - rain; // northern lights
  M[43] *= 1 - 0.85 * rain; // the heaped clouds of fair weather
  M[56] *= 1 - 0.85 * rain; // light webs in the water
  // The distance goes first, softly.
  M[15] *= 1 + 1.5 * rain;
  M[19] *= 1 - 0.4 * rain;
  M[11] += (0.96 - M[11]) * 0.7 * rain;
  M[23] += 0.0024 * rain;
  // Lamps and windows are what one looks at now; by night they burn as they always do.
  M[51] += Math.max(0, 0.95 - M[51]) * 0.55 * rain;
}
