/**
 * The colour of a created hero's skin (#155). The builders paint every body in one light tone; here all of its skin (face, body,
 * ears, nails, and what closes the head behind the jaw) is multiplied into another. Shade, blush and ink are part of the paint and
 * go along, so a dark skin keeps its two clean tones.
 */
import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import type { SkinId } from '../../game/looks';
import { SKINS } from '../../game/looks';

/** What the builders paint: `SKIN` in seraphine.py and elian.py. */
const PAINTED = { female: 0xfff0ea, male: 0xffeee2 } as const;
const IS_SKIN = /Painted.*(SKIN|Flesh|Nail)/;

/** The film curve takes the least of the three channels down; the paint makes that good (`Model.toe` in kit.py), so must a tone. */
function toe(colour: THREE.Color): THREE.Color {
  const low = Math.min(colour.r, colour.g, colour.b);
  const more = (low < 0.04 ? Math.sqrt(low / 6.25) : low + 0.04) - low;
  return colour.setRGB(colour.r + more, colour.g + more, colour.b + more);
}

/** What the painted skin is multiplied by to come out as `skin`; white for the painted tone itself. */
export function skinFactor(skin: SkinId, gender: keyof typeof PAINTED, out = new THREE.Color()): THREE.Color {
  const tone = SKINS[skin].colour;
  if (tone === null) return out.set(0xffffff);
  const from = toe(new THREE.Color(PAINTED[gender]));
  toe(out.set(tone));
  return out.setRGB(Math.min(out.r / from.r, 1), Math.min(out.g / from.g, 1), Math.min(out.b / from.b, 1));
}

/** Give every skin material under `root` that tone. Safe to call again with another one. */
export function setSkin(root: THREE.Object3D, skin: SkinId, gender: keyof typeof PAINTED): void {
  const factor = skinFactor(skin, gender);
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!(material instanceof MToonMaterial) || material.isOutline || !IS_SKIN.test(material.name)) continue;
      const kept = (material.userData.asPainted ??= { lit: material.color.clone(), shade: material.shadeColorFactor.clone() }) as { lit: THREE.Color; shade: THREE.Color };
      material.color.copy(kept.lit).multiply(factor);
      material.shadeColorFactor.copy(kept.shade).multiply(factor);
    }
  });
}
