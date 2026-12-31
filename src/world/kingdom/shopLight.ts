import * as THREE from 'three';

/** x: how far evening has come (0 to 1). y: the fires' flicker. */
export const shopLight = { value: new THREE.Vector2(0, 1) };

/**
 * What shines in the market's shops (#274), told by vertex alpha (caldrath_shops.py): 0 a pane, cool by day and lit from
 * inside in the evening like `CapitalScene`'s others; 0.5 fire, by day too; 0.7 to 1 wares in a lit window, which keep
 * their own colour and by night give the more light the nearer they are to 1.
 */
export function shopGlass(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  material.name = 'shop-glass';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.shopLight = shopLight;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 shopLight;')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        if (vColor.a < 0.25) {
          diffuseColor.rgb *= mix(vec3(0.24, 0.46, 1.25), vec3(1.0), shopLight.x);
          totalEmissiveRadiance = vec3(1.0, 0.397, 0.078) * (0.06 + shopLight.x * 0.85);
        } else if (vColor.a < 0.6) {
          totalEmissiveRadiance = vColor.rgb * 1.15 * shopLight.y;
          diffuseColor.rgb = vec3(0.0);
        } else {
          totalEmissiveRadiance = vColor.rgb * (0.12 + shopLight.x * (0.1 + 2.6 * (vColor.a - 0.7)));
        }
        diffuseColor.a = 1.0;`,
      );
  };
  material.customProgramCacheKey = () => 'aurelith-shop-glass-1';
  return material;
}

/** Warm islands on the street before each shop: beside its middle, up, before its front, reach, power. */
export const SHOP_LIGHTS: Readonly<Record<string, ReadonlyArray<readonly [number, number, number, number, number]>>> = {
  smith: [[-2.8, 1.3, -4.4, 5.6, 2.3], [-2.8, 0.6, -0.4, 6, 1.5], [4.6, 1.3, 0.9, 5, 1.3]],
  cafe: [[-3.5, 1.6, 0.4, 5.5, 1.3], [3.5, 1.6, 0.4, 5.5, 1.3], [0, 1.6, -3, 5.5, 1.3]],
  baker: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3]],
  tailor: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3]],
  flowers: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3]],
  jeweller: [[-2.6, 1.3, 0.9, 5, 1.3], [2.6, 1.3, 0.9, 5, 1.3]],
};
