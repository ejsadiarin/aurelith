import * as THREE from 'three';
import { mulberry32 } from '../noise';

/** His body as the fire sees it: from one bone to the next, and how thick (m). A third number lifts the far end over its bone. */
const LIMBS: ReadonlyArray<readonly [from: string, to: string, thick: number, up?: number]> = [
  ['pelvis', 'spine_03', 0.2], ['spine_03', 'Head', 0.13], ['Head', 'Head', 0.13, 0.16],
  ['spine_03', 'upperarm_l', 0.15], ['spine_03', 'upperarm_r', 0.15],
  ['upperarm_l', 'lowerarm_l', 0.1], ['upperarm_r', 'lowerarm_r', 0.1], ['lowerarm_l', 'hand_l', 0.085], ['lowerarm_r', 'hand_r', 0.085],
  ['thigh_l', 'calf_l', 0.13], ['thigh_r', 'calf_r', 0.13], ['calf_l', 'foot_l', 0.1], ['calf_r', 'foot_r', 0.1],
];
const N = LIMBS.length;
/** The sheets of fire: behind him and before him, this far from his middle along the view (m), and their size. */
const SHEETS = [-0.3, 0.42] as const;
const WIDE = 5;
const TALL = 5.6;
const MOTES = 72;
const SPARKS = 54;

const NOISE = /* glsl */ `
  float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float noise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + 1.0 ), f.x ), f.y );
  }`;

const VERTEX = /* glsl */ `
  attribute vec4 aSeed;
  /* 0 a sheet of fire, 1 a mote drawn in, 2 a spark that rises, 3 the ring on the ground */
  attribute float aPart;
  uniform float uTime, uFlame, uDraw, uBurst, uGround;
  uniform vec3 uFoot, uMiddle, uEye, uRight, uAhead;
  varying vec2 vAt;
  varying float vPart, vFade, vOff;
  varying vec3 vWorld;
  void main() {
    vPart = aPart;
    vAt = position.xy;
    vFade = 1.0;
    vOff = aSeed.x;
    vec3 p;
    if ( aPart < 0.5 ) {
      p = vec3( uMiddle.x, uFoot.y - 0.12, uMiddle.z ) + uAhead * aSeed.x + uRight * position.x * ${(WIDE / 2).toFixed(2)};
      p.y += ( position.y * 0.5 + 0.5 ) * ${TALL.toFixed(2)};
      vFade = max( uFlame, uBurst );
    } else if ( aPart < 1.5 ) {
      /* From far out in over the floor, faster and faster, and up along him at the end. */
      float age = fract( uTime * ( 0.55 + 0.5 * aSeed.y ) + aSeed.x );
      float k = age * age;
      float turn = aSeed.z * 6.2832 + k * 0.9;
      float far = mix( 1.6 + 2.2 * aSeed.w, 0.2, k );
      vec3 out_ = vec3( cos( turn ), 0.0, sin( turn ) );
      vec3 at = uFoot + out_ * far;
      at.y += 0.06 + 0.35 * aSeed.y * ( 1.0 - k ) + 1.5 * k * k * aSeed.w;
      vec3 way = normalize( -out_ + vec3( 0.0, 1.6 * k, 0.0 ) );
      vec3 side = normalize( cross( way, uEye - at ) );
      p = at + way * position.y * ( 0.07 + 0.34 * k ) + side * position.x * 0.008;
      vFade = uDraw * smoothstep( 0.0, 0.25, age ) * ( 1.0 - smoothstep( 0.9, 1.0, age ) );
    } else if ( aPart < 2.5 ) {
      float life = 1.5 + 1.6 * aSeed.y;
      float age = fract( uTime / life + aSeed.x );
      float turn = aSeed.z * 6.2832 + sin( uTime * 0.9 + aSeed.w * 20.0 ) * 0.5 + age;
      float far = 0.2 + 0.4 * aSeed.w + 0.25 * age + 1.5 * uBurst * aSeed.y * age;
      vec3 at = vec3( uMiddle.x, uFoot.y, uMiddle.z ) + vec3( cos( turn ), 0.0, sin( turn ) ) * far;
      at.y += 0.1 + ( 0.4 + 2.2 * age ) * ( 0.5 + 0.7 * aSeed.w );
      float size = ( 0.006 + 0.012 * aSeed.y * aSeed.y ) * ( 1.0 - age * 0.7 );
      p = at + ( uRight * position.x + vec3( 0.0, 1.0, 0.0 ) * position.y * 3.4 ) * size * 0.75;
      // Right before the eye a spark would be a tile.
      vFade = smoothstep( 0.7, 1.8, distance( at, uEye ) ) * uFlame * smoothstep( 0.0, 0.12, age ) * ( 1.0 - smoothstep( 0.6, 1.0, age ) );
    } else {
      p = uFoot + vec3( position.x, 0.0, position.y ) * uGround;
      p.y += 0.025;
      vFade = max( max( uFlame, uDraw * 0.8 ), uBurst );
    }
    vWorld = p;
    gl_Position = vFade < 0.004 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 );
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime, uFlame, uDraw, uBurst, uGround;
  uniform vec3 uFoot, uMiddle, uEye, uRight, uAhead;
  uniform vec4 uLimb[ ${N} ];
  uniform float uThick[ ${N} ];
  uniform vec2 uHead;
  varying vec2 vAt;
  varying float vPart, vFade, vOff;
  varying vec3 vWorld;
  ${NOISE}
  /* How far from him, where up counts less: fire climbs. */
  float body( vec2 p, float climb ) {
    float d = 9.0;
    for ( int i = 0; i < ${N}; i ++ ) {
      vec2 a = p - uLimb[ i ].xy, b = uLimb[ i ].zw - uLimb[ i ].xy;
      vec2 v = a - b * clamp( dot( a, b ) / max( dot( b, b ), 1e-5 ), 0.0, 1.0 );
      v.y *= v.y > 0.0 ? climb : 1.5;
      float e = length( v ) - uThick[ i ];
      float h = clamp( 0.5 + 0.5 * ( d - e ) / 0.1, 0.0, 1.0 );
      d = mix( d, e, h ) - 0.1 * h * ( 1.0 - h );
    }
    return d;
  }
  /* Black fire outside, white within. */
  const vec3 BLACK = vec3( 0.006, 0.008, 0.024 );
  const vec3 DEEP = vec3( 0.07, 0.16, 0.62 );
  const vec3 BLUE = vec3( 0.3, 0.56, 1.1 );
  const vec3 PALE = vec3( 0.62, 0.84, 1.18 );
  const vec3 WHITE = vec3( 1.5, 1.6, 1.75 );
  void main() {
    vec4 c = vec4( 0.0 );
    if ( vPart < 0.5 ) {
      /* Both sheets read the same picture of him: where the eye's ray meets the plane through his middle. */
      vec3 ray = vWorld - uEye;
      vec3 at = uEye + ray * ( dot( uMiddle - uEye, uAhead ) / dot( ray, uAhead ) );
      vec2 p = vec2( dot( at - uMiddle, uRight ), at.y - uFoot.y );
      float t = uTime;
      /* The air sways all of it, more the higher; narrow tall cells make the tongues, small quick ones tear them. */
      float sway = noise( vec2( p.x * 1.6 + 7.0, p.y * 1.1 - t * 1.3 ) ) - 0.5;
      float curl = noise( vec2( p.x * 4.2 + 2.0, p.y * 2.6 - t * 2.9 ) ) - 0.5;
      vec2 q = p + vec2( sway * 0.42 + curl * 0.17, 0.0 ) * smoothstep( 0.0, 1.3, p.y );
      float tongue = noise( vec2( q.x * 8.0, q.y * 1.5 - t * 2.8 ) );
      float torn = noise( vec2( q.x * 15.0 + curl, q.y * 3.6 - t * 4.8 ) );
      float vein = noise( vec2( q.x * 21.0 - 4.0, q.y * 2.1 - t * 3.7 ) );
      float d = body( q, 0.21 - 0.07 * uBurst );
      /* As every fire of the realm burns (fires.ts): a row of pointed tongues, some leaping, some sinking, each in its own time. */
      float n1 = noise( vec2( q.x * 4.4 + 9.0, t * 0.9 ) ), n2 = noise( vec2( q.x * 10.0 - 2.0, t * 1.6 ) );
      float peak = pow( 1.0 - abs( n1 * 2.0 - 1.0 ), 1.3 ) * 0.75 + ( 1.0 - abs( n2 * 2.0 - 1.0 ) ) * 0.3;
      /* Barbs along his sides: each swells outward as it climbs and ends in a point that leans away from him. */
      float side = p.x > uHead.x ? 0.37 : 0.0;
      float saw = fract( p.y * 1.25 - d * 2.1 + sway * 1.5 + tongue * 0.45 - t * 1.25 + side );
      float barb = smoothstep( 0.05, 0.86, saw ) * ( 1.0 - smoothstep( 0.9, 0.99, saw ) );
      /* It beats like a heart. */
      float beat = pow( 0.5 + 0.5 * sin( t * 3.1 ), 6.0 );
      float reach = ( 0.12 + 0.36 * peak + 0.13 * barb + 0.05 * beat + 0.26 * uBurst ) * uFlame;
      float rise = max( d, 0.0 ) / max( reach, 0.01 );
      float heat = 1.16 - 0.92 * rise - tongue * ( 0.34 + 0.6 * min( rise, 1.3 ) ) - torn * ( 0.14 + 0.26 * min( rise, 1.0 ) );
      heat -= ( 1.0 - smoothstep( -0.02, 0.2, p.y ) ) * 0.45;
      if ( vOff > 0.0 ) {
        /* Before him only thin licks cross the armour, none the face. */
        float lick = smoothstep( 0.62, 0.96, ( 1.0 - tongue ) * 0.72 + ( 1.0 - torn ) * 0.36 - 0.1 * p.y + 0.12 * uBurst );
        float over = smoothstep( 0.14, -0.03, d );
        float face = smoothstep( 0.22, 0.46, distance( p, uHead ) );
        heat = ( lick - 0.3 ) * over * face * uFlame;
        c = vec4( mix( PALE, WHITE, smoothstep( 0.22, 0.34, heat ) ), smoothstep( 0.0, 0.08, heat ) * 0.55 );
      } else {
        float outer = smoothstep( 0.0, 0.035, heat ), mid = smoothstep( 0.2, 0.25, heat ), pale = smoothstep( 0.46, 0.52, heat ), core = smoothstep( 0.74, 0.82, heat );
        c.rgb = mix( mix( mix( DEEP, BLUE, mid ), PALE, pale ), WHITE, core );
        /* Veins run up through the white: it moves within as well. */
        c.rgb = mix( c.rgb, PALE, smoothstep( 0.6, 0.78, vein ) * 0.7 * ( 1.0 - smoothstep( 1.0, 1.5, heat ) ) * core );
        c.a = outer * mix( mix( mix( 0.75, 0.85, mid ), 0.95, pale ), 1.0, core );
        /* Round it black fire, half as far again, torn in long blades; a cold line where the two meet. */
        float blade = noise( vec2( q.x * 6.4 + 9.0, q.y * 0.9 - t * 1.9 ) );
        float smoke = 1.12 - d / max( reach * 1.75 + 0.16 * uFlame, 0.01 ) - 0.85 * blade - 0.3 * torn;
        float black = smoothstep( 0.0, 0.07, smoke ) * 0.9;
        c.rgb += vec3( 0.2, 0.42, 0.95 ) * outer * ( 1.0 - smoothstep( 0.03, 0.08, heat ) ) * ( 1.0 - smoothstep( 1.0, 1.5, rise ) );
        c.rgb = mix( BLACK, c.rgb, c.a );
        c.a = max( c.a, black );
      }
      /* No straight edge where a sheet meets the floor. */
      c.a *= smoothstep( 0.02, 0.3, vWorld.y - uFoot.y + 0.16 * tongue );
      /* It stands up from the feet. */
      c.a *= smoothstep( 0.0, 0.1, uFlame * 4.6 - p.y - ( 0.9 * tongue + 0.5 * torn ) * ( 0.4 + p.y * 0.5 ) * step( uFlame, 0.995 ) );
      c.a *= 1.0 - smoothstep( 0.8, 1.0, abs( vAt.x ) );
      c.a *= 1.0 - smoothstep( 0.85, 1.0, vAt.y );
    } else if ( vPart < 1.5 ) {
      float w = 1.0 - abs( vAt.x );
      c = vec4( mix( PALE, WHITE, vAt.y * 0.5 + 0.5 ), vFade * w * smoothstep( -1.0, 0.7, vAt.y ) * 0.85 );
    } else if ( vPart < 2.5 ) {
      c = vec4( mix( PALE, WHITE, vFade ), step( abs( vAt.x ) + abs( vAt.y ), 1.0 ) * vFade );
    } else {
      float r = length( vAt ) * uGround;
      float a = atan( vAt.y, vAt.x );
      vec2 way = vec2( cos( a ), sin( a ) );
      /* Tongues that lie outward on the floor, round his feet. */
      float n = noise( way * 5.0 + vec2( 0.0, r * 3.0 - uTime * 1.6 ) );
      float m = noise( way * 11.0 + vec2( r * 5.0 - uTime * 2.4, 0.0 ) );
      float ring = 0.4 + 0.12 * n;
      float edge = ( 1.0 - smoothstep( ring, ring + 0.3 * m * n + 0.02, r ) ) * smoothstep( 0.2, 0.42, r );
      float wave = ( 1.0 - uBurst ) * uGround;
      float blast = uBurst * uBurst * smoothstep( 0.3, 0.0, abs( r - wave ) ) * smoothstep( 0.35, 0.62, n * 0.6 + 0.5 * m );
      float lines = noise( way * 26.0 + 5.0 ) * noise( vec2( a * 3.0, r * 2.2 + uTime * 3.4 ) );
      float air = uDraw * smoothstep( 0.4, 0.62, lines ) * smoothstep( uGround, uGround * 0.55, r ) * 0.55;
      float fire = smoothstep( 0.12, 0.5, edge * ( 0.45 + m ) ) * uFlame * 0.3;
      c = vec4( mix( BLUE, WHITE, max( smoothstep( 0.6, 1.1, edge * ( 0.3 + m ) ), blast ) ), max( max( fire, blast ), air ) );
    }
    if ( c.a < 0.004 ) discard;
    gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Quads: two sheets, the motes, the sparks, the ring. All in one draw, from the back to the front. */
function quads(): THREE.BufferGeometry {
  const rand = mulberry32(276);
  const position: number[] = [];
  const seed: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const add = (kind: number, s: readonly number[]): void => {
    const at = part.length;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(x, y, 0);
      seed.push(s[0], s[1], s[2], s[3]);
      part.push(kind);
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  add(3, [0, 0, 0, 0]);
  add(0, [SHEETS[0], 0, 0, 0]);
  for (let i = 0; i < MOTES; i++) add(1, [rand(), rand(), rand(), rand()]);
  for (let i = 0; i < SPARKS; i++) add(2, [rand(), rand(), rand(), rand()]);
  add(0, [SHEETS[1], 0, 0, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * The white fire of the White Knight (#276, #281): it wraps his outline, whatever his pose. Each frame his limbs are laid on the
 * plane through his middle that faces the eye, and the shader lets fire climb from them: white at him, pale, then blue at its
 * torn edges. One draw, no light, nothing at all while he jokes.
 */
export class WhiteFlame {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** World: under his feet. How far the ring on the ground may reach (m): on the throne's step no farther than the step. */
  readonly foot = new THREE.Vector3();
  ground = 2.6;
  private readonly bones: ReadonlyArray<readonly [THREE.Bone | undefined, THREE.Bone | undefined]>;
  private readonly uniforms = {
    uTime: { value: 0 }, uFlame: { value: 0 }, uDraw: { value: 0 }, uBurst: { value: 0 }, uGround: { value: 1 },
    uFoot: { value: this.foot }, uMiddle: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3(1, 0, 0) }, uAhead: { value: new THREE.Vector3(0, 0, 1) }, uHead: { value: new THREE.Vector2() },
    uLimb: { value: LIMBS.map(() => new THREE.Vector4()) }, uThick: { value: LIMBS.map(([, , r]) => r) },
  };

  constructor(bones: ReadonlyMap<string, THREE.Bone>) {
    this.bones = LIMBS.map(([a, b]) => [bones.get(a), bones.get(b)] as const);
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(quads(), material);
    this.mesh.name = 'white-flame';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    // Which way it faces hangs on who looks: only known as it is drawn.
    this.mesh.onBeforeRender = (_r, _s, camera) => this.face(camera);
  }

  /** After the pose. */
  update(dt: number, flame: number, draw: number, burst: number): void {
    const u = this.uniforms;
    this.mesh.visible = flame > 0.004 || draw > 0.004 || burst > 0.004;
    if (!this.mesh.visible) return;
    u.uTime.value = (u.uTime.value + dt) % 600;
    u.uFlame.value = flame;
    u.uDraw.value = draw;
    u.uBurst.value = burst;
    u.uGround.value = this.ground;
  }

  private face(camera: THREE.Camera): void {
    const { uEye, uMiddle, uRight, uAhead, uLimb, uHead } = this.uniforms;
    const [pelvis, chest] = this.bones[0];
    if (!pelvis || !chest) return;
    const eye = uEye.value.setFromMatrixPosition(camera.matrixWorld);
    const middle = uMiddle.value.setFromMatrixPosition(pelvis.matrixWorld).lerp(_a.setFromMatrixPosition(chest.matrixWorld), 0.5);
    const ahead = uAhead.value.subVectors(eye, middle).setY(0).normalize();
    const right = uRight.value.set(ahead.z, 0, -ahead.x);
    const depth = _a.subVectors(middle, eye).dot(ahead);
    for (let i = 0; i < N; i++) {
      const [a, b] = this.bones[i];
      if (!a || !b) continue;
      const v = uLimb.value[i];
      _b.setFromMatrixPosition(a.matrixWorld);
      this.lay(_b, eye, middle, ahead, right, depth);
      v.x = _b.x;
      v.y = _b.y;
      _b.setFromMatrixPosition(b.matrixWorld);
      _b.y += LIMBS[i][3] ?? 0;
      this.lay(_b, eye, middle, ahead, right, depth);
      v.z = _b.x;
      v.w = _b.y;
    }
    uHead.value.set((uLimb.value[2].x + uLimb.value[2].z) / 2, (uLimb.value[2].y + uLimb.value[2].w) / 2);
    this.mesh.material.uniformsNeedUpdate = true;
  }

  /** A point of his in the world → metres aside and up on the plane, as the eye sees it there. */
  private lay(p: THREE.Vector3, eye: THREE.Vector3, middle: THREE.Vector3, ahead: THREE.Vector3, right: THREE.Vector3, depth: number): void {
    p.sub(eye);
    p.multiplyScalar(depth / Math.min(p.dot(ahead), -0.05)).add(eye);
    const x = (p.x - middle.x) * right.x + (p.z - middle.z) * right.z;
    p.set(x, p.y - this.foot.y, 0);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
