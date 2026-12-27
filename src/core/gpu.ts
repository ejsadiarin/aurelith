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

/** Where this browser has the switch. The address cannot be a link: browsers do not let a page open their settings. */
export function whereToTurnItOn(agent: string): { settings: string; first?: string; name: string } {
  if (/Edg\//.test(agent)) return { settings: 'edge://settings/system', name: 'Use graphics acceleration when available' };
  if (/Firefox\//.test(agent)) return { settings: 'about:preferences#general', first: 'under Performance turn off “Use recommended performance settings”', name: 'Use hardware acceleration when available' };
  return { settings: 'chrome://settings/system', name: 'Use graphics acceleration when available' };
}

export function noteSoftware(): void {
  const note = document.createElement('div');
  note.className = 'gpu-note';
  note.setAttribute('role', 'alert');
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = 'Your graphics card is not being used, so the game will run slowly.';
  const how = document.createElement('p');
  const { settings, first, name } = whereToTurnItOn(navigator.userAgent);
  how.append('Open ', Object.assign(document.createElement('code'), { textContent: settings }), `, ${first ? `${first}, ` : ''}turn on “${name}” and restart the browser.`);
  text.append(title, how);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Got it';
  close.addEventListener('click', () => note.remove());
  note.append(text, close);
  document.body.append(note);
}
