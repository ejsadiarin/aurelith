import * as THREE from 'three';
import type { MToonMaterial } from '@pixiv/three-vrm';
import { hash01 } from '../characters/ProceduralKit';

/**
 * #266: people of one body do not all wear one colour. The coat, the dress and the hair on a townsperson's sheet
 * (`scripts/assets/lib/enemies.ts`, its places in 1024 px) take a tone of their own: x cloth's hue (radians), y its strength,
 * z its lightness, w the hair's lightness (below 1 darker, above fairer and warmer).
 * A knight of rank (#277): x is 10, or 11 for the dark steel of red and black, and yzw the colour that takes the place of all crimson on them.
 */
export type Dye = THREE.Vector4;

const GLSL = /* glsl */ `
vec3 dyed( vec3 c, vec2 at, vec4 dye ) {
  if ( dye.x > 9.0 ) {
    float red = smoothstep( 0.55, 0.78, ( c.r - max( c.g, c.b ) ) / max( c.r, 0.02 ) );
    float grey = 1.0 - smoothstep( 0.16, 0.34, ( max( c.r, c.b ) - min( c.r, min( c.g, c.b ) ) ) / max( max( c.r, c.b ), 0.02 ) );
    vec3 steel = dye.x > 10.5 ? mix( c, c * vec3( 0.13, 0.13, 0.17 ), grey ) : c;
    return mix( steel, dye.yzw * ( c.r / 0.45 ), red );
  }
  vec2 p = at * 1024.0;
  if ( p.y > 384.0 && ( p.y < 832.0 ? p.x < 640.0 : p.x > 192.0 && p.y < 992.0 ) ) {
    float s = sin( dye.x ), k = cos( dye.x );
    vec3 axis = vec3( 0.57735 );
    vec3 turned = c * k + cross( axis, c ) * s + axis * dot( axis, c ) * ( 1.0 - k );
    float grey = dot( turned, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Hues differ in how bright they look: the cloth keeps its own light and shade.
    float was = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    vec3 tone = max( mix( vec3( grey ), turned, dye.y ), 0.0 );
    return tone * ( was / max( grey, 0.02 ) ) * dye.z;
  }
  if ( p.y > 128.0 && p.y < 384.0 && ( p.x > 768.0 || ( p.x > 640.0 && ( p.y > 192.0 || p.x < 768.0 ) ) ) ) return c * mix( vec3( dye.w ), vec3( dye.w ) * vec3( 1.12, 1.0, 0.8 ), clamp( dye.w - 1.0, 0.0, 1.0 ) );
  return c;
}
`;

/** `from`: the expression the shader reads the tone from. */
export function dye(material: MToonMaterial, from: string, pars: string): void {
  material.fragmentShader = material.fragmentShader
    .replace('void main() {', `${pars}\n${GLSL}\nvoid main() {`)
    .replace('diffuseColor *= sampledDiffuseColor;', `diffuseColor *= sampledDiffuseColor;\n    diffuseColor.rgb = dyed( diffuseColor.rgb, mapUv, ${from} );`)
    .replace('material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;', `material.shadeColor *= dyed( texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb, shadeMultiplyTextureUv, ${from} );`);
  material.needsUpdate = true;
}

/** A material of one body takes its tone from a uniform. */
export function dyeBody(material: MToonMaterial, tone: { value: Dye }): void {
  dye(material, 'uDye', 'uniform vec4 uDye;');
  material.uniforms = Object.assign(material.uniforms, { uDye: tone });
}

/** Good cloth in a rich town: wine, moss, sea, plum, ochre, slate. */
const HUES = [0, 0.7, 1.5, 2.3, 3.2, 4.1, 5.2] as const;

/** #277: the five ranks of knighthood, the least first. */
export type Rank = 'grey' | 'blue' | 'purple' | 'red' | 'black';
const RANK_TONES: Readonly<Record<Rank, number>> = { grey: 0x8792a8, blue: 0x2257c8, purple: 0x6f35b4, red: 0xb8232f, black: 0x1a1a22 };
const _tone = new THREE.Color();

export function toneOfRank(rank: Rank, out: Dye): Dye {
  _tone.set(RANK_TONES[rank]);
  return out.set(rank === 'black' || rank === 'red' ? 11 : 10, _tone.r, _tone.g, _tone.b);
}

/** Uniforms keep their colour; everybody has hair of their own. */
export function toneOf(seed: number, plain: boolean, out: Dye): Dye {
  const [a, b, c, d] = [3.1, 5.7, 8.3, 11.9].map((k) => hash01(seed * k + 1.7));
  const hair = 0.5 + d * d * 1.05;
  if (plain) return out.set(0, 1, 1, hair);
  return out.set(HUES[Math.floor(a * HUES.length)] + (b - 0.5) * 0.3, 0.45 + b * 0.45, 0.76 + c * 0.38, hair);
}
