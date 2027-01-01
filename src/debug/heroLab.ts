/**
 * Hero lab (#10, dev only; not in the production build): the real `Mage`
 * facade on a turntable stage under the game's golden-hour light. Used for
 * clip review, the class contact sheet and the portrait renders
 * (scripts/render-portraits.ts).
 *
 *   /hero-lab.html?layout=sheet            both heroes × three classes
 *   /hero-lab.html?hero=elian&class=ranger one hero
 *   /hero-lab.html?rig=vrm&…               the anime heroes (#75)
 *   /hero-lab.html?layout=versus           classic and VRM side by side
 *   /hero-lab.html?vrm=/my-hero.vrm        review a VRoid Studio export (same origin)
 *
 * window.__lab: { ready, setup(), drive(), act(), step(), camera(), stats(), portrait() }
 */
import * as THREE from 'three';
import { AssetLoader } from '../assets/AssetLoader';
import { kneesOut } from './MotionProbe';
import type { ClassId, HeroId } from '../game/types';
import { installAnimeLight } from '../world/anime/light';
import { mood } from '../world/anime/moods';
import { MANNERS, type Manner } from '../visuals/vrm/manner';
import { Mage, type ActionId, type MageActionId, type MageMotion } from '../visuals/Mage';

interface Slot {
  mage: Mage;
  hero: HeroId;
  classId: ClassId;
}

// The heroes' shaders read the game's light (#154): the Training Grounds' own.
installAnimeLight();
mood.update(0, 0, 0, 0, 0, 'training', true);

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const background = new THREE.Color(params.get('bg') ?? '#8fbfcf');
scene.background = background;
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
camera.position.set(0, 1.35, 6.5);
camera.lookAt(0, 0.95, 0);
scene.add(new THREE.HemisphereLight(0xffe0b0, 0x2f5c5e, 1.15));
const sun = new THREE.DirectionalLight(0xffd6a0, 2.9);
sun.position.set(-3.5, 6.5, 5.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 5, bottom: -2, near: 0.5, far: 30 });
scene.add(sun);
const rim = new THREE.DirectionalLight(0x9fd8ff, 0.9);
rim.position.set(4, 3, -5);
scene.add(rim);
const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ color: 0xc9b285, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const assets = new AssetLoader(renderer);
const slots: Slot[] = [];
const motion: MageMotion = { speed: 0, casting: null, hurt: false };
const velocity = new THREE.Vector3();
let elapsed = 0;
let moveSpeed = 0;
let travel = false;
let updateMs = 0;

async function make(hero: HeroId, classId: ClassId, x: number, facing: number, vrm?: boolean): Promise<Slot> {
  const mage = new Mage(scene);
  await mage.attachAssets(assets, vrm);
  mage.setHero(hero);
  mage.setClass(classId);
  mage.root.position.set(x, 0, 0);
  mage.root.rotation.order = 'YXZ';
  mage.setFacing(facing, true);
  return { mage, hero, classId };
}

async function setup(opts: { layout?: string; hero?: HeroId; classId?: ClassId; facing?: number } = {}): Promise<void> {
  for (const slot of slots) slot.mage.dispose();
  slots.length = 0;
  const labels = document.getElementById('labels');
  if (labels) labels.innerHTML = '';
  const layout = opts.layout ?? 'single';
  const facing = opts.facing ?? 0.35;
  if (layout === 'sheet') {
    const order: Array<[HeroId, ClassId]> = [
      ['seraphine', 'mage'],
      ['seraphine', 'warrior'],
      ['seraphine', 'ranger'],
      ['elian', 'mage'],
      ['elian', 'warrior'],
      ['elian', 'ranger'],
    ];
    for (let i = 0; i < order.length; i++) {
      const [hero, classId] = order[i];
      slots.push(await make(hero, classId, (i - 2.5) * 1.15, facing));
    }
    camera.position.set(0, 1.4, 11.5);
    camera.fov = 30;
    camera.lookAt(0, 0.95, 0);
    if (labels) labels.innerHTML = order.map(([h, c]) => `<span>${h} · ${c}</span>`).join('');
  } else if (layout === 'versus') {
    const classId = opts.classId ?? 'mage';
    for (const [i, [hero, vrm]] of ([['seraphine', false], ['seraphine', true], ['elian', false], ['elian', true]] as const).entries()) {
      slots.push(await make(hero, classId, (i - 1.5) * 1.35, facing, vrm));
    }
    camera.position.set(0, 1.25, 8.2);
    camera.fov = 30;
    camera.lookAt(0, 0.95, 0);
    if (labels) labels.innerHTML = slots.map((s) => `<span>${s.hero} · ${s.mage.animState().vrm ? 'VRM' : 'classic'}</span>`).join('');
  } else {
    slots.push(await make(opts.hero ?? 'seraphine', opts.classId ?? 'mage', 0, facing));
    camera.position.set(0, 1.25, 5.2);
    camera.fov = 30;
    camera.lookAt(0, 0.92, 0);
  }
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  step(0.5);
}

/** One hero beside themselves, each with other clips of their own (#143). */
async function lineup(rows: Array<{ hero: HeroId; takes?: Manner['takes']; classId?: ClassId }>, gap = 1.2): Promise<void> {
  for (const slot of slots) slot.mage.dispose();
  slots.length = 0;
  for (const [i, { hero, takes, classId }] of rows.entries()) {
    const manner = MANNERS[hero];
    const own = manner.takes;
    manner.takes = takes ?? own;
    slots.push(await make(hero, classId ?? 'mage', (i - (rows.length - 1) / 2) * gap, 0, true));
    manner.takes = own;
  }
}

/** Turn every hero to `yaw` (0 faces the camera). */
function turn(yaw: number): void {
  for (const slot of slots) slot.mage.setFacing(yaw, true);
  step(0.2);
}

/** Drive every hero: `speed` is ground speed; `travel` moves the root (feet plant on the ground). */
function drive(next: Partial<MageMotion> & { travel?: boolean }): void {
  Object.assign(motion, next);
  moveSpeed = next.speed ?? motion.speed;
  travel = next.travel ?? travel;
}

function act(id: MageActionId): void {
  for (const slot of slots) {
    if (id === 'hurt') slot.mage.hurt();
    else slot.mage.play(id);
  }
}

let groundAt: (x: number, z: number) => number = () => 0;

/** Tilt the stage into a slope rising `deg` degrees along +X (0 = flat); feet IK samples it. */
function slope(deg: number): void {
  const k = Math.tan((deg * Math.PI) / 180);
  groundAt = (x: number) => x * k;
  ground.rotation.set(-Math.PI / 2, Math.atan(k), 0, 'YXZ');
  ground.rotation.order = 'XYZ';
  ground.rotation.set(-Math.PI / 2, 0, 0);
  ground.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), Math.atan(k));
  for (const slot of slots) {
    slot.mage.setGroundSampler(deg === 0 ? null : groundAt);
    slot.mage.root.position.y = groundAt(slot.mage.root.position.x, slot.mage.root.position.z);
  }
  renderer.render(scene, camera);
}

/**
 * #283: one hero on the way up (`deg` above 0), down, across (`side`) or on stairs of that steepness, seen from the side; the
 * reading of two seconds: knee angles (180 straight; `stance`: least while that foot is planted), how far soles sink or float
 * (cm) and slide (cm a stance, median), how high the hips are (cm), the longest leg (share of its length).
 */
/** #287: runs on the flat, lets go, and says where the knees are, frame by frame, from the moment of stopping. */
function runAndStop(o: { speed: number; seconds: number; after: number; deg?: number }): number[][] {
  walkSlope({ deg: o.deg ?? 0, speed: o.speed });
  for (let i = 0; i < o.seconds * 60; i++) advance(1 / 60);
  // As the game brakes (`LOCOMOTION`): about a fifth of a second.
  const out: number[][] = [];
  for (let i = 0; i < o.after * 60; i++) {
    const v = o.speed * Math.max(0, 1 - i / 12);
    drive({ speed: v, travel: v > 0 });
    advance(1 / 60);
    out.push(kneesOut(slots[0].mage.rig!.bones, slots[0].mage.root));
  }
  return out;
}

function walkSlope(o: { deg: number; speed: number; side?: boolean; steps?: boolean; front?: boolean }): Record<string, number> {
  const slot = slots[0];
  const { mage } = slot;
  const k = Math.tan((o.deg * Math.PI) / 180);
  slope(0);
  mage.root.rotation.x = 0;
  mage.root.position.set(0, 0, 0);
  mage.setFacing(o.side ? 0 : Math.PI / 2, true);
  slope(o.deg);
  ground.scale.setScalar(8);
  stairs?.removeFromParent();
  stairs = null;
  if (o.steps) {
    const tread = 0.34;
    groundAt = (x: number) => Math.floor(x / tread) * tread * k;
    stairs = new THREE.InstancedMesh(new THREE.BoxGeometry(tread, 0.6, 6), ground.material, 240);
    for (let i = 0; i < 240; i++) stairs.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i - 39.5) * tread, (i - 40) * tread * k - 0.3, 0));
    stairs.receiveShadow = true;
    scene.add(stairs);
    // The body itself climbs evenly, as the game's mover eases it.
    bodyAt = (x: number) => x * k - (tread * k) / 2;
    ground.visible = false;
  } else {
    bodyAt = null;
    ground.visible = true;
  }
  mage.setGroundSampler((x, z) => groundAt(x, z));
  // The whole body's own lean in the game (`PlayerController.updateMage`).
  mage.root.rotation.x = o.side || o.speed === 0 ? 0 : THREE.MathUtils.clamp(Math.atan(k) * 0.3, -0.14, 0.14);
  // Slower up, a little faster down (`LOCOMOTION.slope`).
  o.speed *= 1 - (o.deg > 0 ? 0.25 : 0.08) * (o.side ? 0 : o.deg / 35);
  drive({ speed: o.speed, travel: o.speed > 0 });
  setFollow(o.front ? { x: 5, y: 0.9 + 5 * Math.max(0, k), z: 0 } : { x: 0, y: 0.9, z: 5 });
  camera.fov = 30;
  camera.updateProjectionMatrix();
  for (let i = 0; i < 120; i++) advance(1 / 60);
  const bones = mage.rig!.bones;
  const at = (name: string): THREE.Vector3 => bones.get(name)!.getWorldPosition(new THREE.Vector3());
  const out = { min: 180, max: 0, stance: 180, sink: 0, float: 0, slide: 0, hips: 0, stretch: 0, sway: 0, out: 0 };
  const low = [99, 99];
  const high = [-99, -99];
  const slides: number[] = [];
  const from: Array<THREE.Vector3 | null> = [null, null];
  for (let i = 0; i < 120; i++) {
    advance(1 / 60);
    mage.root.updateMatrixWorld(true);
    kneesOut(mage.rig!.bones, mage.root).forEach((v, n) => {
      low[n] = Math.min(low[n], v);
      high[n] = Math.max(high[n], v);
    });
    out.hips += (at('pelvis').y - mage.root.position.y) / 1.2;
    for (const [n, side] of (['l', 'r'] as const).entries()) {
      const [hip, knee, foot, ball] = [at(`thigh_${side}`), at(`calf_${side}`), at(`foot_${side}`), at(`ball_${side}`)];
      const angle = (hip.clone().sub(knee).angleTo(foot.clone().sub(knee)) * 180) / Math.PI;
      out.min = Math.min(out.min, angle);
      out.max = Math.max(out.max, angle);
      out.stretch = Math.max(out.stretch, hip.distanceTo(foot) / (hip.distanceTo(knee) + knee.distanceTo(foot)));
      const clear = mage.rig!.footIk.ballClearances[n] * 100;
      out.sink = Math.min(out.sink, clear);
      const down = mage.rig!.footIk.planted[n];
      if (down) {
        out.stance = Math.min(out.stance, angle);
        out.float = Math.max(out.float, clear);
        from[n] ??= ball;
      } else if (from[n]) from[n] = null;
      if (down && from[n]) slides.push(Math.hypot(ball.x - from[n]!.x, ball.z - from[n]!.z) * 100);
    }
  }
  out.sway = Math.max(high[0] - low[0], high[1] - low[1]);
  out.out = Math.max(...high);
  slides.sort((a, b) => a - b);
  out.slide = slides[Math.floor(slides.length * 0.9)] ?? 0;
  for (const key in out) out[key as keyof typeof out] = Math.round(out[key as keyof typeof out] * 100) / 100;
  return out;
}

let stairs: THREE.InstancedMesh | null = null;
let bodyAt: ((x: number) => number) | null = null;

/** Feet clearances (m) above the ground for each hero. */
function feet(): unknown[] {
  return slots.map((slot) => (slot.mage.animState() as { feet?: unknown }).feet ?? null);
}

const _qa = new THREE.Quaternion();
const _qr = new THREE.Quaternion();
const lastBoneQ = new Map<THREE.Object3D, THREE.Quaternion>();

/** Largest per-bone rotation (degrees, hero space) since the previous call: pose-pop detector. */
function poseDelta(): { degrees: number; bone: string } {
  const mage = slots[0]?.mage;
  const rig = mage?.rig;
  if (!mage || !rig) return { degrees: 0, bone: '' };
  mage.root.updateMatrixWorld(true);
  mage.root.getWorldQuaternion(_qr).invert();
  let worst = 0;
  let name = '';
  for (const bone of rig.bones.values()) {
    if (/leaf|index|middle|pinky|ring|thumb/.test(bone.name)) continue;
    bone.getWorldQuaternion(_qa).premultiply(_qr);
    const last = lastBoneQ.get(bone);
    if (last) {
      const deg = (last.angleTo(_qa) * 180) / Math.PI;
      if (deg > worst) {
        worst = deg;
        name = bone.name;
      }
      last.copy(_qa);
    } else lastBoneQ.set(bone, _qa.clone());
  }
  return { degrees: worst, bone: name };
}

/** Ability actions fired with their release time (s after perform), for the #12 contact sheet. */
const releases: Array<{ id: string; at: number }> = [];

function perform(id: ActionId): void {
  const start = elapsed;
  for (const slot of slots) slot.mage.perform(id, { release: () => releases.push({ id, at: elapsed - start }) });
}

function advance(dt: number): void {
  elapsed += dt;
  const t0 = performance.now();
  for (const slot of slots) {
    const yaw = slot.mage.root.rotation.y;
    velocity.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(moveSpeed);
    if (travel) slot.mage.root.position.addScaledVector(velocity, dt);
    slot.mage.root.position.y = bodyAt ? bodyAt(slot.mage.root.position.x) : groundAt(slot.mage.root.position.x, slot.mage.root.position.z);
    slot.mage.update(dt, elapsed, { ...motion, velocity });
  }
  updateMs = updateMs * 0.9 + (performance.now() - t0) * 0.1;
}

/** Black shapes on white: does the outline alone say who this is (#129)? */
function silhouette(on: boolean): void {
  scene.overrideMaterial = on ? new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }) : null;
  scene.background = on ? new THREE.Color(0xffffff) : background;
  ground.visible = !on;
  renderer.render(scene, camera);
}

/** Camera offset that follows the first hero (travelling clips); null = fixed. */
let follow: { x: number; y: number; z: number } | null = null;

/** Simulation rate for step() (60 by default; 30 checks trails at low fps). */
let fps = 60;

function setRate(rate: number): void {
  fps = Math.max(10, Math.min(240, rate));
}

function step(seconds: number): void {
  const steps = Math.max(1, Math.round(seconds * fps));
  for (let i = 0; i < steps; i++) advance(1 / fps);
  const lead = slots[0]?.mage.root.position;
  if (follow && lead) {
    camera.position.set(lead.x + follow.x, lead.y + follow.y, lead.z + follow.z);
    camera.lookAt(lead.x, lead.y + 0.85, lead.z);
  }
  renderer.render(scene, camera);
}

function setCamera(position: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }, fov?: number): void {
  camera.position.set(position.x, position.y, position.z);
  if (fov) camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(target.x, target.y, target.z);
  renderer.render(scene, camera);
}

function stats(): Record<string, unknown> {
  return {
    triangles: slots.map((slot) => slot.mage.triangleCount()),
    anim: slots.map((slot) => slot.mage.animState()),
    updateMsPerHero: slots.length ? updateMs / slots.length : 0,
    drawCalls: renderer.info.render.calls,
  };
}

/** Portrait framing from the head bone: `bust` (head and shoulders), `face` (expressions, eyes) or `full`. */
function portrait(kind: 'face' | 'bust' | 'full', bg: string | null): void {
  scene.background = bg ? new THREE.Color(bg) : null;
  ground.visible = false;
  const mage = slots[0]?.mage;
  if (!mage) return;
  mage.root.position.set(0, 0, 0);
  mage.setFacing(0.38, true);
  step(0.05);
  const head = mage.rig?.bones.get('Head')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 1.62, 0);
  if (kind === 'face') setCamera({ x: 0.14, y: head.y + 0.07, z: 0.95 }, { x: 0.01, y: head.y + 0.05, z: 0 }, 24);
  else if (kind === 'bust' && mage.animState().vrm) setCamera({ x: 0.2, y: head.y + 0.08, z: 1.3 }, { x: 0.02, y: head.y - 0.015, z: 0 }, 30);
  else if (kind === 'bust') setCamera({ x: 0.24, y: head.y + 0.04, z: 1.72 }, { x: 0.02, y: head.y - 0.1, z: 0 }, 30);
  else setCamera({ x: 0.55, y: head.y * 0.62, z: 5.1 }, { x: 0, y: head.y * 0.53, z: 0 }, 27);
}

function resetStage(): void {
  scene.background = background;
  ground.visible = true;
}

function setFollow(offset: { x: number; y: number; z: number } | null): void {
  follow = offset;
}

/** The game's own curve, or the plain one for pictures beside a drawing: a colour comes out as it is painted. */
function tone(exposure: number): void {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
}

const lab = { lineup, tone, silhouette, ready: false, rate: setRate, follow: setFollow, perform, releases, poseDelta, setup, turn, drive, act, step, camera: setCamera, stats, portrait, resetStage, slope, walkSlope, runAndStop, feet, slots };
(window as unknown as { __lab: typeof lab }).__lab = lab;

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});

void (async () => {
  await assets.preload('boot');
  await setup({
    layout: params.get('layout') ?? 'single',
    hero: (params.get('hero') as HeroId | null) ?? undefined,
    classId: (params.get('class') as ClassId | null) ?? undefined,
  });
  lab.ready = true;
})();
