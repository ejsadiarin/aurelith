/**
 * AURELITH — The Halo Fields.
 * Central palette sampled from the art bible, plus a small number of
 * hand-mixed intermediate tones used to keep the world painterly.
 */
export const PAL = {
  // sky
  skyZenith: 0x4f93c4,
  skyMid: 0x8fbfd2,
  skyHorizon: 0xffd9a0,
  skyWarm: 0xffc987,
  skyHaze: 0xdfb8ab,
  sunCream: 0xfff3c9,
  sunGold: 0xffcf83,
  cloudCream: 0xfff2da,
  cloudShade: 0xb9a6bd,
  moonPale: 0xf6eddd,

  // meadow
  grassLight: 0x8fbe5a,
  grassGold: 0xc3c96b,
  grassMid: 0x5f9e48,
  grassDeep: 0x2f6d48,
  grassTeal: 0x2f7872,
  shadowTeal: 0x214d58,
  soil: 0x8c7548,
  sand: 0xd6b77f,
  sandPale: 0xe6cf9d,
  pathEdge: 0x9c8a5a,

  // water
  waterShallow: 0x67d3cf,
  waterMid: 0x35a9b4,
  waterDeep: 0x1b7e9a,
  foam: 0xfff2d2,
  pondBed: 0x3e7e72,
  pondSand: 0xb9a778,

  // stone
  stone: 0x8b897f,
  stoneLight: 0xd8cdb8,
  stoneWarm: 0xc8b394,
  stoneShadow: 0x4b5967,
  stoneCool: 0x6f7c86,
  cliff: 0x35465c,
  cliffLight: 0x5a6b7e,
  moss: 0x557d4a,
  mossDeep: 0x3c5f3f,

  // tree
  bark: 0x6b503a,
  barkLight: 0xa67b50,
  barkDeep: 0x4a3830,
  leafGold: 0xd7b75a,
  leafAmber: 0xc4923f,
  leafOlive: 0x8c9c43,
  leafGreen: 0x577c3f,
  leafDeep: 0x2f563b,
  leafTeal: 0x346a58,
  blossom: 0xf4cfc4,
  blossomPale: 0xffe6d9,
  blossomDeep: 0xc58f9d,

  // magic + cloth
  gold: 0xe7b65f,
  goldBright: 0xffd889,
  goldDeep: 0xa06d2b,
  aether: 0x8ef3e2,
  aetherDeep: 0x4bbcb8,
  ember: 0xff8f6a,
  wine: 0x6d2f4a,
  cloth: 0x2d2437,
  ivory: 0xefe2c8,
  lavender: 0x8e8bb8,

  // distant paint
  mountainNear: 0x44556d,
  mountainMid: 0x5c6b88,
  mountainFar: 0x8390ac,
  mountainHaze: 0xb9aebb,
} as const;

export const SUN_DIR = { x: -0.58, y: 0.235, z: -0.51 };
export const FOG_COLOR = 0xd8b8a6;
