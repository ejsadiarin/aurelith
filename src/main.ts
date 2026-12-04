import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource-variable/manrope';
import './style.css';
import './ui/hud.css';
import './ui/training.css';
import './ui/settings.css';
import { Game, type GameOptions, type QualityPreset } from './core/Game';
import { setSeed } from './core/rng';
import type { ClassId, HeroId } from './game/types';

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
    const game = new Game(root, flags.options);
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

    requestAnimationFrame(() => {
      game.ready();
      install?.(game);
      if (flags.play) {
        game.startRun({
          classId: flags.classId,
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
