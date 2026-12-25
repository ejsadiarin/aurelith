/**
 * Own colours for clothes (Training Grounds, Outfits): the paint keeps its folds, trims and flowers, and only the cloth of a
 * part takes the chosen colour, as light or dark as the paint was there. Off, the shader leaves everything as painted.
 */
import * as THREE from 'three';
import type { MToonMaterial } from '@pixiv/three-vrm';
import { PARTS } from '../../game/attire';
import type { Attire, HeroId } from '../../game/types';

export type Tints = { value: THREE.Vector4[] };
export const noTints = (): Tints => ({ value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] });

const _c = new THREE.Color();

/** One colour per part (`PARTS`); null or missing: as painted. */
export function setTints(tints: Tints, hero: HeroId, attire: Attire, colours: ReadonlyArray<string | null>): void {
  tints.value.forEach((tint, i) => {
    const part = PARTS[hero][attire][i];
    const colour = part ? colours[i] : null;
    if (!part || !colour) {
      tint.set(0, 0, 0, 0);
      return;
    }
    _c.set(colour).multiplyScalar(1 / part.light);
    tint.set(_c.r, _c.g, _c.b, 1);
  });
}

/** Which of the paint is whose: 1 coat and dress by their hues, 2 pale cloth but its gold, 3 and 4 what is blue or green (part 0, part 1). */
function modeOf(material: string, hero: HeroId, attire: Attire): number {
  if (hero === 'elian') return 3;
  if (attire === 'traveller') return 1;
  return /Pale/.test(material) ? 2 : 4;
}

/** Let a cloth material take the colours. Before its first use. */
export function takeTints(material: MToonMaterial, tints: Tints, hero: HeroId, attire: Attire): void {
  const uniforms = material.uniforms as Record<string, THREE.IUniform>;
  uniforms.uTint = tints;
  uniforms.uTintMode = { value: modeOf(material.name, hero, attire) };
  material.fragmentShader = material.fragmentShader
    .replace(
      'void main() {',
      `uniform vec4 uTint[ 2 ];
uniform int uTintMode;
vec3 tinted( vec3 c ) {
  if ( uTint[ 0 ].w + uTint[ 1 ].w < 0.5 ) return c;
  vec3 s = pow( max( c, vec3( 0.0 ) ), vec3( 0.4545 ) );
  float v = max( s.r, max( s.g, s.b ) );
  float d = v - min( s.r, min( s.g, s.b ) );
  float sat = d / max( v, 0.001 );
  float h = d < 0.001 ? 0.0 : v == s.r ? mod( ( s.g - s.b ) / d + 6.0, 6.0 ) : v == s.g ? ( s.b - s.r ) / d + 2.0 : ( s.r - s.g ) / d + 4.0;
  h *= 60.0;
  vec2 on = vec2( 0.0 );
  if ( uTintMode == 1 ) {
    float k = smoothstep( 278.0, 314.0, h );
    on = vec2( k, 1.0 - k ) * smoothstep( 236.0, 246.0, h ) * ( 1.0 - smoothstep( 338.0, 346.0, h ) ) * smoothstep( 0.05, 0.12, sat );
  } else if ( uTintMode == 2 ) {
    on.x = 1.0 - smoothstep( 0.22, 0.38, sat ) * smoothstep( 18.0, 28.0, h ) * ( 1.0 - smoothstep( 52.0, 60.0, h ) );
  } else {
    float w = smoothstep( 140.0, 155.0, h ) * ( 1.0 - smoothstep( 255.0, 270.0, h ) ) * smoothstep( 0.12, 0.3, sat );
    on = uTintMode == 3 ? vec2( w, 0.0 ) : vec2( 0.0, w );
  }
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( c, min( uTint[ 0 ].rgb * l, vec3( 1.0 ) ), on.x * uTint[ 0 ].w );
  return mix( c, min( uTint[ 1 ].rgb * l, vec3( 1.0 ) ), on.y * uTint[ 1 ].w );
}
void main() {`,
    )
    .replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor *= vec4( tinted( sampledDiffuseColor.rgb ), sampledDiffuseColor.a );')
    .replace('material.shadeColor *= texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb;', 'material.shadeColor *= tinted( texture2D( shadeMultiplyTexture, shadeMultiplyTextureUv ).rgb );');
  material.needsUpdate = true;
}
