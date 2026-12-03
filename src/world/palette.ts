/**
 * AURELITH — The Halo Fields.
 * Central palette sampled from the art bible, plus a small number of
 * hand-mixed intermediate tones used to keep the world painterly.
 */
export const PAL = {
  // sky
  skyZenith: 0x4b91c4,
  skyMid: 0x8fbfd2,
  skyHorizon: 0xffd9a0,
  skyWarm: 0xffc987,
  skyHaze: 0xdfc0b0,
  sunCream: 0xfff3c9,
  sunGold: 0xffcf83,
  cloudCream: 0xfff2da,
  cloudShade: 0xb9a6bd,
  moonPale: 0xf6eddd,

  // meadow
  grassLight: 0xa7d062,
  grassGold: 0xd7cf75,
  grassMid: 0x63a94b,
  grassDeep: 0x2e754d,
  grassTeal: 0x2b7a6c,
  shadowTeal: 0x1f4d59,
  soil: 0x8c7548,
  sand: 0xd1ac6a,
  sandPale: 0xe5c585,
  pathEdge: 0xa88c56,

  // water
  waterShallow: 0x6ee0d0,
  waterMid: 0x39b4b4,
  waterDeep: 0x1a7e9c,
  foam: 0xfff4d6,
  pondBed: 0x3f8578,
  pondSand: 0xc6ad78,

  // stone
  stone: 0x9a9487,
  stoneLight: 0xe2d7c1,
  stoneWarm: 0xd0bc99,
  stoneShadow: 0x53616e,
  stoneCool: 0x7d8a94,
  cliff: 0x43566e,
  cliffLight: 0x8993a2,
  moss: 0x5d8a52,
  mossDeep: 0x3f6744,

  // tree
  bark: 0x7a5a40,
  barkLight: 0xb68a5b,
  barkDeep: 0x503c2f,
  leafGold: 0xdfc063,
  leafAmber: 0xcaa24e,
  leafOlive: 0x95aa4a,
  leafGreen: 0x5e8b43,
  leafDeep: 0x2f5d3f,
  leafTeal: 0x377664,
  blossom: 0xf6d1c6,
  blossomPale: 0xffe9dc,
  blossomDeep: 0xce97a5,

  // magic + cloth
  gold: 0xe9bb64,
  goldBright: 0xffdd8e,
  goldDeep: 0xa8742c,
  aether: 0x9af5e6,
  aetherDeep: 0x48c4ba,
  ember: 0xff946e,
  wine: 0x7a344f,
  cloth: 0x342a3c,
  ivory: 0xf5ead4,
  lavender: 0x9a96c4,

  // distant paint
  mountainNear: 0x5b6c85,
  mountainMid: 0x7b87a1,
  mountainFar: 0xa5a8b9,
  mountainHaze: 0xbab4c4,
} as const;

/** Low golden-hour sun from the west-southwest: warm front-light, long cool shadows. */
export const SUN_DIR = { x: -0.54, y: 0.29, z: 0.4 };
export const FOG_COLOR = 0xd1c2c6;

