import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { VRM } from '@pixiv/three-vrm';
import { ASSETS, ASSET_INDEX, type AssetEntry, type AssetGroup } from './AssetManifest';

type Loaded = GLTF | THREE.Texture | THREE.DataTexture | AudioBuffer | unknown;

/**
 * A downloaded `.vrm` (#75). A parsed avatar holds live state (spring bones,
 * expressions, renamed bones) and can't be cloned, so each hero parses its own.
 */
export interface VrmSource {
  instance(): Promise<VRM>;
}

export interface ProgressEvent {
  group: AssetGroup;
  loaded: number;
  total: number;
  /** 0..1 weighted by declared bytes. */
  ratio: number;
}

interface SpringJson {
  extensions?: {
    VRM?: { secondaryAnimation?: { boneGroups?: { center?: number }[] } };
    VRMC_springBone?: { springs?: { center?: number }[] };
  };
}

/**
 * Spring `center`s must go before three-vrm reads them: for each it wraps that
 * node's `matrixWorld.elements` in a Proxy, and one proxied matrix makes every
 * matrix multiply in the game megamorphic (~3 ms a frame), for good.
 * `VrmSprings` sets its own centre.
 */
function dropSpringCenters(json: SpringJson): void {
  for (const group of json.extensions?.VRM?.secondaryAnimation?.boneGroups ?? []) delete group.center;
  for (const spring of json.extensions?.VRMC_springBone?.springs ?? []) delete spring.center;
}

/**
 * The single external-asset loader (#4): GLTF with meshopt, Draco and KTX2,
 * textures, HDRIs, audio and JSON; group preloading with progress; a cache;
 * skinned-safe instancing; and graceful fallback. A failed asset logs one
 * warning and resolves to `null`, so callers keep their procedural builder
 * and the game boots with `public/assets/` removed.
 */
export class AssetLoader {
  private readonly gltf: GLTFLoader;
  private readonly textures: THREE.TextureLoader;
  private readonly hdr: HDRLoader;
  private readonly audio: THREE.AudioLoader;
  private readonly files: THREE.FileLoader;
  private readonly ktx2: KTX2Loader;
  private readonly draco: DRACOLoader;
  private readonly cache = new Map<string, Loaded | null>();
  private readonly pending = new Map<string, Promise<Loaded | null>>();
  private readonly warned = new Set<string>();
  private readonly base: string;
  private vrmReady: Promise<void> | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.base = import.meta.env.BASE_URL ?? '/';
    // r187 resolves the Draco and Basis decoders through import.meta.url, so
    // Vite emits hashed copies and they are fetched only when first needed.
    this.draco = new DRACOLoader();
    this.ktx2 = new KTX2Loader().detectSupport(renderer);
    this.gltf = new GLTFLoader()
      .setDRACOLoader(this.draco)
      .setKTX2Loader(this.ktx2)
      .setMeshoptDecoder(MeshoptDecoder);
    this.textures = new THREE.TextureLoader();
    this.hdr = new HDRLoader();
    this.audio = new THREE.AudioLoader();
    this.files = new THREE.FileLoader().setResponseType('json');
  }

  private url(entry: AssetEntry): string {
    return /^(https?:)?\//.test(entry.url) ? entry.url : `${this.base}${entry.url}`;
  }

  /** Load one asset by id (cached). Resolves to `null` if it is unavailable. */
  load<T = Loaded>(id: string): Promise<T | null> {
    const entry = ASSET_INDEX[id];
    if (!entry) {
      this.warnOnce(id, `unknown asset id "${id}"`);
      return Promise.resolve(null);
    }
    return this.loadEntry<T>(entry);
  }

  /** Load an entry that need not be in the manifest (review files), cached by its id. */
  loadEntry<T = Loaded>(entry: AssetEntry): Promise<T | null> {
    const id = entry.id;
    if (this.cache.has(id)) return Promise.resolve(this.cache.get(id) as T | null);
    const inflight = this.pending.get(id);
    if (inflight) return inflight as Promise<T | null>;
    const promise = this.fetch(entry)
      .then((value) => {
        this.cache.set(id, value);
        return value;
      })
      .catch((error: unknown) => {
        this.warnOnce(id, `could not load "${id}" (${this.url(entry)}); using the procedural fallback`, error);
        this.cache.set(id, null);
        return null;
      })
      .finally(() => this.pending.delete(id));
    this.pending.set(id, promise);
    return promise as Promise<T | null>;
  }

  private fetch(entry: AssetEntry): Promise<Loaded> {
    const url = this.url(entry);
    switch (entry.kind) {
      case 'gltf':
        return this.gltf.loadAsync(url);
      case 'texture':
        return this.textures.loadAsync(url).then((texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          return texture;
        });
      case 'ktx2':
        return this.ktx2.loadAsync(url);
      case 'hdr':
        return this.hdr.loadAsync(url).then((texture) => {
          texture.mapping = THREE.EquirectangularReflectionMapping;
          return texture;
        });
      case 'audio':
        return this.audio.loadAsync(url);
      case 'vrm':
        return this.fetchVrm(url);
      case 'json':
        return this.files.loadAsync(url);
      default:
        return Promise.reject(new Error(`unsupported kind ${String(entry.kind)}`));
    }
  }

  /** three-vrm joins the shared GLTFLoader the first time a VRM is asked for. */
  private readyForVrm(): Promise<void> {
    this.vrmReady ??= import('@pixiv/three-vrm').then(({ VRMLoaderPlugin }) => {
      this.gltf.register((parser) => {
        dropSpringCenters(parser.json as SpringJson);
        return new VRMLoaderPlugin(parser, { autoUpdateHumanBones: false });
      });
    });
    return this.vrmReady;
  }

  private async fetchVrm(url: string): Promise<VrmSource> {
    void this.readyForVrm();
    const [data] = await Promise.all([new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(url), this.vrmReady]);
    return this.vrmOf(data as ArrayBuffer, url);
  }

  private readonly pieces = new Map<string, Promise<ArrayBuffer>>();

  /** #155: one VRM put together from several files; each file is fetched once and kept, a few hundred KB each. */
  async loadJoined(urls: readonly string[], join: (parts: ArrayBuffer[]) => ArrayBuffer): Promise<VrmSource> {
    const fetch = (url: string): Promise<ArrayBuffer> => {
      let piece = this.pieces.get(url);
      if (!piece) {
        piece = new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(`${this.base}${url}`) as Promise<ArrayBuffer>;
        this.pieces.set(url, piece);
        piece.catch(() => this.pieces.delete(url));
      }
      return piece;
    };
    const parts = await Promise.all(urls.map(fetch));
    await this.readyForVrm();
    return this.vrmOf(join(parts), `${this.base}${urls[0]}`);
  }

  private vrmOf(data: ArrayBuffer, url: string): VrmSource {
    const instance = async (): Promise<VRM> => {
      const gltf = await this.gltf.parseAsync(data, THREE.LoaderUtils.extractUrlBase(url));
      const vrm = gltf.userData.vrm as VRM | undefined;
      if (!vrm) throw new Error(`${url} has no VRM humanoid`);
      return vrm;
    };
    // A dev server answers a missing file with its index page: refuse that here, not mid-game.
    if (new TextDecoder().decode(new Uint8Array(data, 0, 4)) !== 'glTF') throw new Error(`${url} is not a VRM file`);
    return { instance };
  }

  /** Preload every asset in a group, reporting byte-weighted progress. */
  async preload(group: AssetGroup, onProgress?: (event: ProgressEvent) => void): Promise<void> {
    const entries = ASSETS.filter((entry) => entry.group === group);
    const total = entries.reduce((sum, entry) => sum + (entry.bytes ?? 100_000), 0);
    let done = 0;
    let loaded = 0;
    onProgress?.({ group, loaded: 0, total: entries.length, ratio: entries.length === 0 ? 1 : 0 });
    await Promise.all(
      entries.map(async (entry) => {
        await this.load(entry.id);
        done += entry.bytes ?? 100_000;
        loaded += 1;
        onProgress?.({ group, loaded, total: entries.length, ratio: total > 0 ? done / total : 1 });
      }),
    );
  }

  /** A cached result without loading (or `null`). */
  get<T = Loaded>(id: string): T | null {
    return (this.cache.get(id) as T | undefined) ?? null;
  }

  /**
   * A fresh, independently animatable copy of a GLTF scene. SkeletonUtils
   * rebinds skinned meshes to the copy's own bones.
   */
  instance(id: string): { root: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    const gltf = this.get<GLTF>(id);
    if (!gltf) return null;
    return { root: cloneSkinned(gltf.scene), animations: gltf.animations };
  }

  private warnOnce(id: string, message: string, error?: unknown): void {
    if (this.warned.has(id)) return;
    this.warned.add(id);
    console.warn(`AURELITH assets: ${message}`, error ?? '');
  }

  dispose(): void {
    this.draco.dispose();
    this.ktx2.dispose();
    this.cache.clear();
  }
}
