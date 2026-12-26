/**
 * The colour of a created hero's hair and brows (#155). The builders bake a creator body's hair as tones, not colours (`toned` in
 * kit.py): how light a point is between ink and gloss, and in magenta what is its underside. Here six colours made from the
 * chosen one take the places of those tones, so black, blonde and blue hair all keep their drawn locks, shade and gloss.
 */
import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import type { Gender, HairChoice } from '../../game/looks';

/** Where on the way from ink to gloss the six colours stand; the same numbers are in the builders' `model.keys`. */
export const TONES = [0, 0.25, 0.5, 0.7, 0.85, 1] as const;
/** Ink, line, shade, the hair itself, lit, gloss: sRGB, 0…1. */
export type Ramp = THREE.Vector3[];

const rgb = (hex: number): THREE.Vector3 => new THREE.Vector3((hex >> 16) & 255, (hex >> 8) & 255, hex & 255).divideScalar(255);
const ramp = (...hex: number[]): Ramp => hex.map(rgb);
/** As the two heroes are painted. */
const PAINTED: Record<Gender, { hair: Ramp; under: Ramp; brow: Ramp }> = {
  female: {
    hair: ramp(0x5c3b32, 0xa08a70, 0xddc4bc, 0xf1e9dc, 0xfdfaf4, 0xfffefb),
    under: ramp(0x4f2a2d, 0x896264, 0xb184aa, 0xcfa6c4, 0xd9b2d9, 0xe6c8e6),
    brow: ramp(0x3a2a1c, 0x5a4430, 0x8f785c, 0xc2a684, 0xc2a684, 0xc2a684),
  },
  male: {
    hair: ramp(0x050507, 0x0b0c11, 0x10121a, 0x1a1d29, 0x2a3148, 0x5a6a94),
    under: ramp(0x0e1a33, 0x162749, 0x1d3366, 0x24407f, 0x3a589c, 0x5a78b8),
    brow: ramp(0x0a0a0e, 0x0f0e13, 0x121117, 0x15141b, 0x15141b, 0x15141b),
  },
};

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encoded = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** How light a colour looks, how strong it is, its hue in radians (OKLCH). */
export function toLch(hex: number): [number, number, number] {
  const c = rgb(hex);
  const [r, g, b] = [linear(c.x), linear(c.y), linear(c.z)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const d = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, d), Math.atan2(d, a)];
}

function fromLch(light: number, chroma: number, hue: number): THREE.Vector3 {
  const out = new THREE.Vector3();
  // A colour the screen can't show gives up strength, never its hue.
  for (let k = 1; ; k -= 0.1) {
    const a = Math.cos(hue) * chroma * Math.max(k, 0);
    const d = Math.sin(hue) * chroma * Math.max(k, 0);
    const l = (light + 0.3963377774 * a + 0.2158037573 * d) ** 3;
    const m = (light - 0.1055613458 * a - 0.0638541728 * d) ** 3;
    const s = (light - 0.0894841775 * a - 1.291485548 * d) ** 3;
    out.set(
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    );
    if (k <= 0 || (Math.min(out.x, out.y, out.z) > -0.002 && Math.max(out.x, out.y, out.z) < 1.002)) break;
  }
  const show = (c: number): number => encoded(Math.min(Math.max(c, 0), 1));
  return out.set(show(out.x), show(out.y), show(out.z));
}

/** The six colours hair of this colour is drawn with. Its shade turns toward rose and violet, as the two heroes' does: warm, never grey. */
export function hairRamp(colour: number): Ramp {
  const [light, chroma, hue] = toLch(colour);
  const degrees = ((hue * 180) / Math.PI + 360) % 360;
  const shadeHue = hue + ((degrees > 120 && degrees < 330 ? 11 : -11) * Math.PI) / 180;
  return [
    fromLch(light * 0.4, Math.min(chroma, 0.07), shadeHue),
    fromLch(light * 0.67, chroma * 0.9 + 0.01 * light, shadeHue),
    fromLch(light * (0.75 + 0.15 * light), chroma * 1.04 + 0.012 * light, shadeHue),
    fromLch(light, chroma, hue),
    fromLch(light + 0.1 * (1 - light), chroma, hue),
    fromLch(light + 0.42 * (1 - light), chroma * 0.85, hue),
  ];
}

/** Brows go with the hair: a step darker when it is pale, so a face keeps its expression. */
export function browRamp(colour: number): Ramp {
  const [light, chroma, hue] = toLch(colour);
  const own = light * (1 - 0.24 * light);
  return [0.45, 0.6, 0.76, 1, 1, 1].map((k) => fromLch(own * k, Math.min(chroma * 1.1 + 0.02 * light, 0.14), hue));
}

interface HairUniforms {
  uHair: { value: Ramp };
  uHairUnder: { value: Ramp };
}

const KEYED = /_Keyed_/;
const isBrow = (material: THREE.Material): boolean => /Lash/.test(material.name);
const genderOf = (material: THREE.Material): Gender => (material.name.startsWith('Eli') ? 'male' : 'female');

/** Let a keyed material (hair, its underside, the lashes' card with the brows) take its colours. Before its first use. */
export function takeHair(material: MToonMaterial): void {
  if (!KEYED.test(material.name)) return;
  const painted = PAINTED[genderOf(material)];
  const own: HairUniforms = { uHair: { value: painted.hair }, uHairUnder: { value: isBrow(material) ? painted.brow : painted.under } };
  Object.assign(material.uniforms, own);
  material.userData.hair = own;
  const colour = isBrow(material)
    ? `float key = ( min( s.r, s.b ) - s.g ) / max( max( s.r, s.b ), 0.001 );
  return mix( c, hairTone( uHairUnder, ( s.r - 0.1 ) / 0.9 ), smoothstep( 0.55, 0.8, key ) * smoothstep( 0.2, 0.32, s.r ) );`
    : `float under = clamp( 1.0 - s.g / max( s.r, 0.001 ), 0.0, 1.0 );
  float tone = ( s.r - 0.1 ) / 0.9;
  return mix( hairTone( uHair, tone ), hairTone( uHairUnder, tone ), under );`;
  const at = (i: number): string => TONES[i].toFixed(3);
  material.fragmentShader = material.fragmentShader
    .replace(
      'void main() {',
      `uniform vec3 uHair[ 6 ];
uniform vec3 uHairUnder[ 6 ];
vec3 hairTone( vec3 ramp[ 6 ], float t ) {
  vec3 c = ramp[ 0 ];
${[1, 2, 3, 4, 5].map((i) => `  c = mix( c, ramp[ ${i} ], clamp( ( t - ${at(i - 1)} ) / ${(TONES[i] - TONES[i - 1]).toFixed(3)}, 0.0, 1.0 ) );`).join('\n')}
  c = mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
  // What the film curve will take (Model.toe in kit.py).
  float low = min( c.r, min( c.g, c.b ) );
  return min( c + ( low < 0.04 ? sqrt( low / 6.25 ) : low + 0.04 ) - low, vec3( 1.0 ) );
}
vec3 haired( vec3 c ) {
  vec3 s = mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  ${colour}
}
void main() {`,
    )
    .replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor *= vec4( haired( sampledDiffuseColor.rgb ), sampledDiffuseColor.a );')
    .replace('material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;', 'material.shadeColor *= haired( texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb );')
    .replace('texture2D( rimMultiplyTexture, rimMultiplyTextureUv ).rgb', 'haired( texture2D( rimMultiplyTexture, rimMultiplyTextureUv ).rgb )');
  material.needsUpdate = true;
}

/** Colour the hair and brows of every creator body under `root`. Safe to call again with another choice. */
export function setHair(root: THREE.Object3D, choice: HairChoice): void {
  const hair = choice.colour === null ? null : hairRamp(choice.colour);
  const brow = choice.colour === null ? null : browRamp(choice.colour);
  const under = choice.under != null ? hairRamp(choice.under) : null;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const own = material.userData.hair as HairUniforms | undefined;
      if (!own) continue;
      const painted = PAINTED[genderOf(material)];
      own.uHair.value = hair ?? painted.hair;
      // Without a colour of its own the underside is the hair's, one tone deeper.
      own.uHairUnder.value = isBrow(material) ? (brow ?? painted.brow) : (under ?? (hair ? [hair[0], hair[0], hair[1], hair[2], hair[3], hair[4]] : painted.under));
    }
  });
}
