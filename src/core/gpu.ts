/**
 * #217: the game draws on the graphics card through WebGL 2. A browser with hardware acceleration switched off
 * (or a card on its block list) draws on the processor instead, at a few frames a second, and says nothing:
 * then we do.
 */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function isSoftware(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

/** #238: the small chip inside the processor. Many laptops have it beside a real card, and Windows lets browsers use the small one. */
export function isIntegrated(name: string): boolean {
  if (/nvidia|geforce|quadro|radeon (rx|pro)|arc\(?/i.test(name)) return false;
  return /intel|\buhd\b|iris|radeon(\(tm\))? (graphics|vega|[0-9]{3}m)|amd.*graphics/i.test(name);
}

const SEEN = 'aurelith.gpu-note';

/** Said once: how to get the browser onto the real card, for those who have one. */
export function noteIntegrated(name: string): void {
  try {
    if (localStorage.getItem(SEEN) === name) return;
    localStorage.setItem(SEEN, name);
  } catch {
    return;
  }
  const browser = /Edg\//.test(navigator.userAgent) ? 'Edge' : /Firefox\//.test(navigator.userAgent) ? 'Firefox' : 'Chrome';
  const how = document.createElement('p');
  how.textContent = /Windows/.test(navigator.userAgent)
    ? `If this computer also has an NVIDIA or AMD card, open Windows Settings → System → Display → Graphics, choose ${browser}, set it to “High performance” and restart it.`
    : `If this computer also has a stronger card, set ${browser} to use it and restart it.`;
  note('The game is drawn by the power-saving graphics chip.', how);
}

/** Where this browser has the switch. The address cannot be a link: browsers do not let a page open their settings. */
export function whereToTurnItOn(agent: string): { settings: string; first?: string; name: string } {
  if (/Edg\//.test(agent)) return { settings: 'edge://settings/system', name: 'Use graphics acceleration when available' };
  if (/Firefox\//.test(agent)) return { settings: 'about:preferences#general', first: 'under Performance turn off “Use recommended performance settings”', name: 'Use hardware acceleration when available' };
  return { settings: 'chrome://settings/system', name: 'Use graphics acceleration when available' };
}

export function noteSoftware(): void {
  const how = document.createElement('p');
  const { settings, first, name } = whereToTurnItOn(navigator.userAgent);
  how.append('Open ', Object.assign(document.createElement('code'), { textContent: settings }), `, ${first ? `${first}, ` : ''}turn on “${name}” and restart the browser.`);
  note('Your graphics card is not being used, so the game will run slowly.', how);
}

function note(what: string, how: HTMLElement): void {
  const box = document.createElement('div');
  box.className = 'gpu-note';
  box.setAttribute('role', 'alert');
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = what;
  text.append(title, how);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Got it';
  close.addEventListener('click', () => box.remove());
  box.append(text, close);
  document.body.append(box);
}
