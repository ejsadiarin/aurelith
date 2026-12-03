import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600-italic.css';
import '@fontsource-variable/manrope';
import './style.css';
import { Game } from './core/Game';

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

async function boot(): Promise<void> {
  const root = document.getElementById('game-root');
  if (!root) {
    showFailure('The game could not find its canvas.');
    return;
  }

  try {
    const game = new Game(root);
    (window as unknown as { __aurelith?: Game }).__aurelith = game;

    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 1400);
      }),
    ]);

    requestAnimationFrame(() => {
      game.ready();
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
