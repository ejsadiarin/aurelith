/**
 * #282: one living flame for everything that burns in Caldrath: bowls in the hall, the Oath Wall, forges, hearths, candles, the lighthouse.
 * The models say where: `liftFlames` takes their solid flames out of a mesh and returns foot, width and height of each. `Fires` draws a
 * group of them in one instanced draw: a sheet each that faces the eye, drawn in flat tones as the rest of the world. No light is added.
 */
import * as THREE from 'three';

/** Metres, in the space of the mesh it was lifted from. */
export interface Flame { x: number; y: number; z: number; w: number; h: number }

/** Seconds, for every fire. */
export const fireTime = { value: 0 };

interface Part { min: number[]; max: number[]; tris: number[] }

/** Warm, and taller than broad: embers, lamp glass and coals lie flat or are paler, and stay. */
const burns = (r: number, g: number, b: number): boolean => r > 0.75 && g > 0.05 && g < 0.95 && b < 0.65 * g;

/** Flames out of a model: the mesh without them, and where they stood. Skins within one another are one flame, and so are tongues that touch. */
export function liftFlames(geometry: THREE.BufferGeometry, least = 0.02): { left: THREE.BufferGeometry; flames: Flame[] } {
  const pos = geometry.getAttribute('position');
  const col = geometry.getAttribute('color');
  const index = geometry.index;
  if (!col) return { left: geometry, flames: [] };
  const count = index ? index.count : pos.count;
  const at = (i: number): number => (index ? index.getX(i) : i);
  // Corners in one place are one corner.
  const ids = new Map<string, number>();
  const up: number[] = [];
  const find = (a: number): number => {
    while (up[a] !== a) a = up[a] = up[up[a]];
    return a;
  };
  const corner = new Int32Array(pos.count).fill(-1);
  const idOf = (i: number): number => {
    if (corner[i] >= 0) return corner[i];
    const key = `${Math.round(pos.getX(i) * 2e3)},${Math.round(pos.getY(i) * 2e3)},${Math.round(pos.getZ(i) * 2e3)}`;
    let n = ids.get(key);
    if (n === undefined) {
      n = up.length;
      up.push(n);
      ids.set(key, n);
    }
    return (corner[i] = n);
  };
  const warm: number[] = [];
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
    if (![a, b, c].every((i) => burns(col.getX(i), col.getY(i), col.getZ(i)))) continue;
    warm.push(t);
    up[find(idOf(a))] = find(idOf(b));
    up[find(idOf(b))] = find(idOf(c));
  }
  const parts = new Map<number, Part>();
  for (const t of warm) {
    const root = find(idOf(at(t)));
    let part = parts.get(root);
    if (!part) parts.set(root, (part = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], tris: [] }));
    part.tris.push(t);
    for (let k = 0; k < 3; k++) [pos.getX(at(t + k)), pos.getY(at(t + k)), pos.getZ(at(t + k))].forEach((v, j) => {
      part.min[j] = Math.min(part.min[j], v);
      part.max[j] = Math.max(part.max[j], v);
    });
  }
  const taken = new Set<number>();
  const groups: Part[] = [];
  const tall = [...parts.values()].filter(({ min, max }) => max[1] - min[1] > least && max[1] - min[1] > 0.95 * Math.max(max[0] - min[0], max[2] - min[2]));
  for (const part of tall.sort((a, b) => b.max[1] - b.min[1] - (a.max[1] - a.min[1]))) {
    for (const t of part.tris) taken.add(t);
    const meets = (g: Part): boolean => [0, 1, 2].every((j) => part.min[j] < g.max[j] + 0.01 && part.max[j] > g.min[j] - 0.01);
    const group = groups.find(meets);
    if (!group) groups.push({ min: [...part.min], max: [...part.max], tris: [] });
    else for (let j = 0; j < 3; j++) {
      group.min[j] = Math.min(group.min[j], part.min[j]);
      group.max[j] = Math.max(group.max[j], part.max[j]);
    }
  }
  if (!groups.length) return { left: geometry, flames: [] };
  // Tongues that lean too far to count as tall, but stand in a fire: they belong to it. Coals are far smaller than their fire.
  const middles = groups.map((g) => ({ ...g, h: g.max[1] - g.min[1] }));
  for (const { min, max, tris } of parts.values()) {
    if (taken.has(tris[0])) continue;
    if (middles.some((g) => max[1] - min[1] > 0.25 * g.h && [0, 1, 2].every((j) => min[j] < g.max[j] && max[j] > g.min[j]))) for (const t of tris) taken.add(t);
  }
  const rest: number[] = [];
  for (let t = 0; t < count; t += 3) if (!taken.has(t)) rest.push(at(t), at(t + 1), at(t + 2));
  const left = geometry.clone();
  left.setIndex(rest);
  const flames = groups.map(({ min, max }) => ({ x: (min[0] + max[0]) / 2, y: min[1], z: (min[2] + max[2]) / 2, w: Math.max(max[0] - min[0], max[2] - min[2]), h: max[1] - min[1] }));
  return { left, flames };
}

/** Flames a model only marks: a triangle for each, its foot, its tip over it, and a point beside the foot, half as far as it is wide (caldrath_hall.py). */
export function flamesAt(geometry: THREE.BufferGeometry): Flame[] {
  const pos = geometry.getAttribute('position');
  const count = geometry.index?.count ?? pos.count;
  const out: Flame[] = [];
  for (let t = 0; t < count; t += 3) {
    // Packing may have turned the triangle: the highest corner is the tip, the one under it the foot.
    const p = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, geometry.index ? geometry.index.getX(t + k) : t + k)).sort((a, b) => b.y - a.y);
    const off = (q: THREE.Vector3): number => Math.hypot(q.x - p[0].x, q.z - p[0].z);
    const [foot, side] = off(p[1]) < off(p[2]) ? [p[1], p[2]] : [p[2], p[1]];
    out.push({ x: p[0].x, y: foot.y, z: p[0].z, w: 2 * off(side), h: p[0].y - foot.y });
  }
  return out;
}

const VERTEX = /* glsl */ `
  attribute vec4 aFoot;
  attribute vec3 aSize;
  varying vec2 vAt;
  varying vec3 vFire;
  void main() {
    vec3 foot = ( modelMatrix * vec4( aFoot.xyz, 1.0 ) ).xyz;
    vec3 ahead = cameraPosition - foot;
    ahead.y = 0.0;
    ahead = normalize( ahead + vec3( 1e-4, 0.0, 0.0 ) );
    vec3 aside = vec3( ahead.z, 0.0, -ahead.x );
    // Across in half widths of the fire, up in its heights; room round it for what leaps and glows.
    vAt = vec2( position.x * 2.2, position.y * 1.75 - 0.25 );
    vFire = vec3( aFoot.w, aSize.x / aSize.y, aSize.y );
    vec3 p = foot + aside * vAt.x * aSize.x * 0.5 + vec3( 0.0, vAt.y * aSize.y, 0.0 ) + ahead * aSize.z;
    gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime, uCold, uBright;
  varying vec2 vAt;
  /* seed, width over height, height (m) */
  varying vec3 vFire;
  float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float noise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + 1.0 ), f.x ), f.y );
  }
  void main() {
    float big = smoothstep( 0.1, 0.5, vFire.z );
    /* Small fires are quick, large ones heavy. */
    float t = uTime * mix( 1.5, 0.95, smoothstep( 0.3, 1.8, vFire.z ) ) + vFire.x * 17.0;
    float y = vAt.y;
    float high = max( y, 0.0 );
    /* Across in heights, so that tongues are as slim in a broad fire as in a narrow one. */
    float u = vAt.x * vFire.y * 0.5 + vFire.x * 31.0;
    float sway = noise( vec2( u * 1.1, y * 1.2 - t * 1.25 ) ) - 0.5;
    float curl = noise( vec2( u * 3.4 + 5.0, y * 2.7 - t * 2.3 ) ) - 0.5;
    float lean = ( sway * 0.55 + curl * 0.24 * big ) * smoothstep( 0.0, 0.9, high );
    float x = vAt.x + lean * 2.0 / max( vFire.y, 0.35 ) * 0.5;
    u += lean;
    /* Narrow at the foot, a belly, a point. */
    float half_ = mix( 0.62, 1.0, smoothstep( -0.04, 0.2, y ) ) * pow( clamp( 1.22 - high, 0.0, 1.0 ), 0.85 );
    float tongue = noise( vec2( u * 5.6, y * 1.7 - t * 2.1 ) );
    float torn = noise( vec2( u * 11.0 + 3.0, y * 3.9 - t * 3.6 ) );
    float in_ = 1.0 - abs( x ) / max( half_, 0.02 );
    float heat = in_ * 0.95 + 0.42 - 0.86 * high - tongue * ( 0.25 + 0.62 * high ) * mix( 0.5, 1.0, big ) - torn * 0.3 * big * smoothstep( 0.1, 0.8, high );
    heat = min( heat, in_ * 2.4 );
    /* A broad fire is a row of tongues: each climbs, leans, tears off and goes out above the rest. */
    float row = smoothstep( 0.42, 0.8, vFire.y );
    float place = clamp( 1.0 - x * x, 0.0, 1.0 );
    float n1 = noise( vec2( u * 3.1 + 9.0, t * 0.9 ) ), n2 = noise( vec2( u * 7.3 - 2.0, t * 1.5 ) );
    float peak = pow( 1.0 - abs( n1 * 2.0 - 1.0 ), 1.3 ) * 0.75 + ( 1.0 - abs( n2 * 2.0 - 1.0 ) ) * 0.3;
    float top = pow( place, 0.6 ) * ( 0.3 + 0.95 * peak );
    float rise = high / max( top, 0.03 );
    float many = 1.06 - rise * 0.8 - tongue * ( 0.1 + 0.75 * min( rise, 1.3 ) ) - torn * 0.32 * min( rise, 1.0 );
    /* What has torn off flies on a little. */
    float lick = noise( vec2( u * 4.3, y * 2.3 - t * 2.6 ) ) * place - 0.55 - 0.42 * high;
    many = max( many, lick * 2.2 * smoothstep( 0.25, 0.5, high ) );
    many = min( many, place * 2.6 );
    heat = mix( heat, many, row );
    float outer = smoothstep( 0.02, 0.07, heat ), mid = smoothstep( 0.2, 0.26, heat ), gold = smoothstep( 0.42, 0.5, heat ), core = smoothstep( 0.7, 0.84, heat );
    vec3 c = mix( mix( mix( vec3( 0.95, 0.13, 0.015 ), vec3( 1.25, 0.37, 0.03 ), mid ), vec3( 1.5, 0.82, 0.14 ), gold ), vec3( 1.75, 1.4, 0.62 ), core );
    vec3 cold = mix( mix( mix( vec3( 0.07, 0.16, 0.62 ), vec3( 0.2, 0.46, 1.1 ), mid ), vec3( 0.55, 0.82, 1.25 ), gold ), vec3( 1.3, 1.45, 1.65 ), core );
    /* No edge below: it thins out between the coals. */
    float foot = smoothstep( -0.06, 0.16, y - row * ( 0.14 * x * x + 0.16 * torn - 0.16 ) );
    float a = outer * mix( 0.82, 1.0, mid ) * foot;
    /* Sparks that leave a large fire. */
    vec2 cell = vec2( u * 7.0, y * 4.0 - t * 2.6 );
    vec2 in2 = fract( cell ) - 0.5;
    float who = hash( floor( cell ) );
    float spark = step( 0.9, who ) * big * smoothstep( 0.1, 0.05, length( ( in2 + vec2( sin( t * 3.0 + who * 40.0 ) * 0.2, 0.0 ) ) * vec2( 1.0, 1.7 ) ) ) * smoothstep( 0.35, 0.7, high ) * smoothstep( 1.45, 0.9, high ) * smoothstep( 1.5, 0.7, abs( vAt.x ) );
    /* The air about it shines: added, it covers nothing. */
    vec2 far = vec2( vAt.x / 2.2, ( y - 0.42 ) / 1.05 );
    float halo = pow( max( 1.0 - dot( far, far ), 0.0 ), 2.0 ) * 0.17 * ( 0.9 + 0.1 * sin( t * 7.0 ) );
    c = mix( c, cold, uCold );
    vec3 glow = mix( vec3( 1.0, 0.4, 0.09 ), vec3( 0.2, 0.5, 1.2 ), uCold );
    gl_FragColor = vec4( ( c * a + glow * ( halo * ( 1.0 - a ) + spark * 1.6 ) ) * uBright, max( a, spark ) );
    if ( gl_FragColor.r + gl_FragColor.b < 0.004 ) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const QUAD = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0];

/** One draw for all flames of a place. `cold`: how far they have turned to the king's blue; `bright`: for eyes used to the dark. */
export class Fires {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly cold = { value: 0 };
  readonly bright = { value: 1 };

  constructor(flames: readonly Flame[], name: string) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const foot = new Float32Array(flames.length * 4);
    const size = new Float32Array(flames.length * 3);
    const box = new THREE.Box3();
    flames.forEach(({ x, y, z, w, h }, i) => {
      const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233 + y * 3.7) * 43758.5453) % 1;
      foot.set([x, y, z, seed], i * 4);
      // Never a needle, never a wall; out of the logs a little, toward whoever looks.
      size.set([THREE.MathUtils.clamp(w * 1.12, h * 0.46, h * 2.4), h * 1.12, w * 0.2], i * 3);
      box.expandByPoint(new THREE.Vector3(x, y, z)).expandByPoint(new THREE.Vector3(x, y + h, z));
    });
    g.setAttribute('aFoot', new THREE.InstancedBufferAttribute(foot, 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
    g.instanceCount = flames.length;
    g.boundingBox = box.expandByScalar(2);
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const material = new THREE.ShaderMaterial({ uniforms: { uTime: fireTime, uCold: this.cold, uBright: this.bright }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    material.name = 'fires';
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.renderOrder = 2;
  }
}
