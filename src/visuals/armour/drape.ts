import * as THREE from 'three';

/** Places along a leg the cloth may not pass: how far from knee to ankle, and how thick it is there (m). The last is the heel, past the ankle. */
const ALONG: ReadonlyArray<readonly [share: number, thick: number]> = [[0.05, 0.1], [0.4, 0.11], [0.75, 0.1], [1.12, 0.1]];
const COUNT = ALONG.length * 2;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3();

type Uniforms = Record<string, THREE.IUniform>;

/** `where`: GLSL, which corners are cloth. */
const shaderOf = (source: string, where: string): string => source
  .replace('void main() {', `uniform vec4 drapeAt[${COUNT}];\nuniform vec3 drapeBack;\nvoid main() {`)
  .replace('#include <skinning_vertex>', `#include <skinning_vertex>
  if (${where}) {
    vec3 at = (modelMatrix * vec4(transformed, 1.0)).xyz;
    float deep = dot(at, drapeBack);
    // Inside and outside of the cloth stay apart.
    float side = 0.005 * dot(normalize(mat3(modelMatrix) * objectNormal), drapeBack);
    float most = deep;
    for (int i = 0; i < ${COUNT}; i++) {
      vec3 to = at - drapeAt[i].xyz;
      float behind = dot(to, drapeBack);
      float aside = length(to - behind * drapeBack);
      most = max(most, deep - behind + drapeAt[i].w - 0.9 * max(aside - drapeAt[i].w, 0.0) + side);
    }
    transformed += (inverse(modelMatrix) * vec4(drapeBack * (most - deep), 0.0)).xyz;
  }`);

/**
 * A long cape over the legs of somebody who runs (#295). Its bones alone cannot keep a heel out of it, so the cloth is laid over calves
 * and heels as it is drawn: whatever would lie before them is moved behind them, and falls off to all sides like a tent.
 */
export class Drape {
  private readonly uniforms = { drapeAt: { value: Array.from({ length: COUNT }, () => new THREE.Vector4(0, -1e3, 0, 0)) }, drapeBack: { value: new THREE.Vector3(0, 0, -1) } };

  /** `more`: how much thicker the legs are to be taken (m), for what hangs between them and the cape. */
  constructor(private readonly more = 0) {}

  /** One of three's own materials. */
  lay(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const [compile, key] = [material.onBeforeCompile, material.customProgramCacheKey()];
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shaderOf(shader.vertexShader, 'true');
    };
    material.customProgramCacheKey = () => `${key}-drape`;
    return material;
  }

  /** A drawn one (MToon), of which only a part is cloth. */
  layDrawn(material: THREE.ShaderMaterial, where: string): void {
    material.vertexShader = shaderOf(material.vertexShader, where);
    material.uniforms = Object.assign(material.uniforms, this.uniforms as Uniforms);
    material.needsUpdate = true;
  }

  /** Nobody's legs: the cloth hangs as its bones have it. */
  rest(): void {
    for (const at of this.uniforms.drapeAt.value) at.set(0, -1e3, 0, 0);
  }

  /** Where the legs are now. `hips`, `spine`: which way is up along the back. */
  follow(legs: ReadonlyArray<{ hip: THREE.Object3D; knee: THREE.Object3D; ankle: THREE.Object3D }>, hips: THREE.Object3D, spine: THREE.Object3D): void {
    const [left, right] = legs;
    _up.setFromMatrixPosition(spine.matrixWorld).sub(_a.setFromMatrixPosition(hips.matrixWorld));
    _a.setFromMatrixPosition(left.hip.matrixWorld).sub(_b.setFromMatrixPosition(right.hip.matrixWorld));
    this.uniforms.drapeBack.value.crossVectors(_up, _a).normalize();
    let i = 0;
    for (const { knee, ankle } of legs) {
      _a.setFromMatrixPosition(knee.matrixWorld);
      _b.setFromMatrixPosition(ankle.matrixWorld);
      for (const [share, thick] of ALONG) {
        _up.lerpVectors(_a, _b, share);
        this.uniforms.drapeAt.value[i++].set(_up.x, _up.y, _up.z, thick + this.more);
      }
    }
  }
}
