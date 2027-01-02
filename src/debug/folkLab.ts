/**
 * Folk lab (#283, dev only; not in the production build): the townsfolk's and knights' bodies (`AnimeKit`) without the game
 * round them: any clip at any moment, from any side, many in one picture. Driven by scripts/folk-sheet.ts through `__folk`.
 */
import * as THREE from 'three';
import { AssetLoader } from '../assets/AssetLoader';
import { AnimeHollow } from '../visuals/hollow/AnimeHollow';
import { animeKit, prepareAnimeKit, prepareFolk, type FolkVariant } from '../visuals/hollow/AnimeKit';
import { toneOfRank, type Rank } from '../visuals/hollow/dye';
import { RANK_SUITS } from '../visuals/hollow/knightSuit';
import { loadSuit } from '../visuals/armour/suits';
import { installAnimeLight } from '../world/anime/light';
import { mood } from '../world/anime/moods';

/** One small picture. `who`: a body, or `body:rank` for its colour. */
export interface Cell {
  who: string;
  clip?: string;
  /** Moment of the clip, s; with `share` 0…1 of its length. */
  at?: number;
  share?: number;
  turn?: number;
  /** What fills the picture: middle (share of the body's height) and height, m. */
  look?: [middle: number, tall: number];
  /** Eye over the middle, m. */
  up?: number;
}

installAnimeLight();
mood.update(0, 0, 0, 0, 0, 'training', true);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9cc3cf');
scene.add(new THREE.HemisphereLight(0xffe8c8, 0x5a6c7e, 1.2));
const sun = new THREE.DirectionalLight(0xffe0b4, 2.7);
sun.position.set(-3.5, 6.5, 5.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 4, bottom: -2, near: 0.5, far: 20 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshStandardMaterial({ color: 0xc9b285, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 60);
const assets = new AssetLoader(renderer);
const bodies = new Map<string, AnimeHollow>();

async function body(who: string): Promise<AnimeHollow> {
  const had = bodies.get(who);
  if (had) return had;
  const [kind, rank] = who.split(':') as [FolkVariant, Rank | undefined];
  await prepareAnimeKit(assets);
  await prepareFolk(assets, [kind]);
  const template = animeKit()?.templates[kind];
  if (!template) throw new Error(`no body ${kind}`);
  const made = new AnimeHollow(scene, template, 3, rank ? toneOfRank(rank, new THREE.Vector4()) : undefined);
  made.root.scale.setScalar(template.spec.height / made.height);
  // `?painted`: as they are drawn from afar.
  if (rank && !new URLSearchParams(location.search).has('painted')) made.wearSuit(await loadSuit(assets, RANK_SUITS[rank]), rank);
  bodies.set(who, made);
  return made;
}

async function sheet(cells: Cell[], cols: number, w: number, h: number): Promise<Record<string, number>> {
  const rows = Math.ceil(cells.length / cols);
  renderer.setSize(cols * w, rows * h);
  renderer.setScissorTest(true);
  const triangles: Record<string, number> = {};
  for (const [i, cell] of cells.entries()) {
    const one = await body(cell.who);
    for (const other of bodies.values()) other.root.visible = other === one;
    const long = cell.clip ? one.clipLength(cell.clip) : 0;
    if (cell.clip && !long) throw new Error(`${cell.who} has no ${cell.clip}`);
    one.present(null);
    one.takeUp(false, 0, 0);
    if (cell.clip) one.present(cell.clip, cell.share !== undefined ? cell.share * long : (cell.at ?? 0), 0);
    for (let k = 0; k < 40; k++) one.update(1 / 60, k / 60, { moving: false, speed: 0, distance: 3 });
    const tall = one.height;
    const [middle, high] = cell.look ?? [0.5, 2.35];
    const turn = cell.turn ?? 0;
    const d = high / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const y = tall * middle;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.set(Math.sin(turn) * d, y + (cell.up ?? 0.3), Math.cos(turn) * d);
    camera.lookAt(0, y, 0);
    const [x, top] = [(i % cols) * w, (rows - 1 - Math.floor(i / cols)) * h];
    renderer.setViewport(x, top, w, h);
    renderer.setScissor(x, top, w, h);
    renderer.render(scene, camera);
    one.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) triangles[cell.who] = Math.round((mesh.geometry.groups[0]?.count ?? 0) / 3);
    });
  }
  return triangles;
}

const lab = { ready: true, sheet, errors: [] as string[] };
(window as unknown as { __folk: typeof lab }).__folk = lab;
