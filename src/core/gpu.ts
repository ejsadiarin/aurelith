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

export function noteSoftware(): void {
  const note = document.createElement('div');
  note.className = 'gpu-note';
  note.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.textContent =
    'Your browser is drawing without the graphics card, so the game will be slow. Turn on "Use graphics acceleration when available" in the browser settings under System, then restart the browser.';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Got it';
  close.addEventListener('click', () => note.remove());
  note.append(text, close);
  document.body.append(note);
}
