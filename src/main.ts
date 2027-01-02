import { isWeaponFamily, type WeaponFamily } from './game/builds';
import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource-variable/manrope';
import '@fontsource/el-messiri/500.css';
import '@fontsource/el-messiri/600.css';
import '@fontsource/saira-semi-condensed/500.css';
import '@fontsource/saira-semi-condensed/600.css';
import '@fontsource/saira-semi-condensed/700.css';
import './style.css';
import './ui/hud.css';
import './ui/training.css';
import './ui/tuning.css';
import './ui/settings.css';
import './ui/anime.css';
import './ui/panels.css';
import './ui/relic.css';
import { loadIcons } from './ui/icons';
import { Game, type GameOptions, type QualityPreset } from './core/Game';
import { setSeed } from './core/rng';
import type { ClassId, HeroId } from './game/types';
import { gpuName, isIntegrated, isSoftware, noteIntegrated, noteSoftware } from './core/gpu';
import { initPhysics } from './physics/Physics';
import { prefetchBoot, prefetchCode } from './assets/prefetch';
import { heightsAhead } from './world/terrain/heightsAhead';
import bootTiles from './world/terrain/bootTiles.json';
import { vrmRigRequested } from './visuals/vrm/flag';

loadIcons(import.meta.env.BASE_URL ?? '/');

/** Real boot progress (#4): world built → fonts → boot assets → shader warm-up. */
function setBootProgress(ratio: number, label: string): void {
  const fill = document.getElementById('boot-progress-fill');
  const text = document.getElementById('boot-progress-label');
  if (fill) fill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio)).toFixed(3)})`;
  if (text) text.textContent = label;
}

function showFailure(message: string): void {
  const boot = document.getElementById('boot-screen');
  if (boot) {
    boot.innerHTML = `
      <div class="boot-failure">
        <span class="boot-failure-sigil">✦</span>
        <p class="eyebrow">THE LIGHT STUMBLED</p>
        <h1>The valley could not wake.</h1>
        <p>${message}</p>
        <p class="boot-failure-hint">AURELITH needs a modern browser with WebGL 2 enabled.</p>
      </div>`;
    boot.classList.add('is-failure');
  }
  document.body.classList.remove('is-loading');
}

interface BootFlags {
  options: GameOptions;
  debug: boolean;
  play: boolean;
  training: boolean;
  classId: ClassId;
  weapon?: WeaponFamily;
  hero: HeroId;
  sandbox: boolean;
}

function parseFlags(): BootFlags {
  const params = new URLSearchParams(window.location.search);
  const seedRaw = params.get('seed');
  const seed = seedRaw !== null && Number.isFinite(Number(seedRaw)) ? Number(seedRaw) : undefined;
  if (seed !== undefined) setSeed(seed);
  const qualityRaw = params.get('quality');
  const quality: QualityPreset | undefined =
    qualityRaw === 'low' || qualityRaw === 'med' || qualityRaw === 'high' ? qualityRaw : undefined;
  const classRaw = params.get('class');
  const classId: ClassId =
    classRaw === 'warrior' || classRaw === 'ranger' ? classRaw : 'mage';
  const hero: HeroId = params.get('hero') === 'elian' ? 'elian' : 'seraphine';
  const training = params.get('training') === '1';
  return {
    debug: import.meta.env.DEV || params.get('debug') === '1',
    play: params.get('play') === '1' || training,
    training,
    classId,
    weapon: isWeaponFamily(params.get('weapon')) ? (params.get('weapon') as WeaponFamily) : undefined,
    hero,
    sandbox: training || params.get('sandbox') === '1',
    options: {
      debugHud: params.get('debug') === '1',
      quality,
      seed,
      muted: params.get('mute') === '1',
      autoDetect:
        params.get('play') !== '1' && !training && params.get('debug') !== '1' && quality === undefined,
    },
  };
}

async function boot(): Promise<void> {
  const root = document.getElementById('game-root');
  if (!root) {
    showFailure('The game could not find its canvas.');
    return;
  }

  try {
    const flags = parseFlags();
    setBootProgress(0.04, 'Waking the old laws');
    prefetchBoot(vrmRigRequested());
    if (vrmRigRequested()) prefetchCode();
    const heights = heightsAhead(bootTiles);
    // Rapier's WASM (#5) must be ready before the world builds its colliders.
    await initPhysics();
    setBootProgress(0.08, 'Raising the valley');
    await heights;
    // Let the progress bar paint before the synchronous world build.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const game = new Game(root, flags.options);
    setBootProgress(0.55, 'Gathering the light');
    let install: ((target: Game) => void) | null = null;
    if (flags.debug) {
      const debugModule = await import('./debug/DebugApi');
      install = debugModule.installDebugApi;
    }

    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 1400);
      }),
    ]);
    setBootProgress(0.65, 'Unpacking relics');
    await game.preloadAssets('boot', (ratio) => setBootProgress(0.65 + ratio * 0.15, 'Unpacking relics'));
    setBootProgress(0.82, 'Kindling shaders');
    await game.warmUp();
    // Who is dropped straight into the game (checks, links) may land anywhere: they wait for the far city too.
    if (flags.play) await game.raiseCaldrath();
    setBootProgress(1, 'Ready');

    requestAnimationFrame(() => {
      game.ready();
      const gpu = game.gpu();
      console.info(`AURELITH: drawing on ${gpu}`);
      // Checks run without a card on purpose.
      if (isSoftware(gpu) && !flags.debug && !navigator.webdriver) noteSoftware();
      else if (isIntegrated(gpu) && !flags.debug && !navigator.webdriver) noteIntegrated(gpu);
      install?.(game);
      void game.raiseCaldrath();
      if (flags.play) {
        game.startRun({
          classId: flags.classId,
          weapon: flags.weapon,
          hero: flags.hero,
          sandbox: flags.sandbox,
          training: flags.training,
        });
      }
    });

    window.addEventListener('beforeunload', () => {
      game.saveNow();
    });
  } catch (error) {
    console.error(error);
    const message =
      error instanceof Error ? error.message : 'An unexpected shadow crossed the renderer.';
    showFailure(message);
  }
}

void boot();
