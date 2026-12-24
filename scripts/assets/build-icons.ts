/**
 * Art icons (#151): npx tsx scripts/assets/build-icons.ts [name…]
 * Paints every shader of icons/paint.glsl.ts in headless Chromium, four samples
 * a pixel each way, and packs them into public/assets/icons/arts.webp with the
 * order in src/ui/artIcons.ts. With names: only those, to .shots/hud/icons.png.
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from '../lib/harness';
import { EMBLEM_LIB, EMBLEMS } from './icons/emblem.glsl';
import { LIGHT, LIGHT_LIB } from './icons/light.glsl';
import { ITEM_LIB, ITEMS } from './icons/items.glsl';
import { MORE, MORE_LIB } from './icons/more.glsl';
import { ICONS, LIB } from './icons/paint.glsl';

const SIZE = 128;
const COLS = 10;
const args = process.argv.slice(2);
/** Other hands to choose from (#151): --style light|emblem → .shots/hud/<style>.webp, in the same places as the shipped sheet. */
const style = args[0] === '--style' ? args[1] : null;
const only = style ? args.slice(2) : args;
const lit = Object.fromEntries(Object.entries(LIGHT).map(([k, v]) => [k, `${v}\n vec3 c = tone(h) * (1.0 - 0.3 * smoothstep(0.8, 1.45, length(p)));`]));
const base = { ...ICONS, ...MORE };
const arts = style === 'light' ? lit : style === 'emblem' ? EMBLEMS : base;
const all: Record<string, string> = { ...base, ...arts, ...Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [`item-${k}`, v])) };
const names = Object.keys(all).filter((n) => !only.length || only.includes(n.replace('item-', '')));
const browser = await launchChromium();
const page = await browser.newPage();
const shots: string[] = await page.evaluate(`((LIB, list, S) => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  return list.map(([name, body]) => {
    const prog = gl.createProgram();
    try {
      gl.attachShader(prog, make(gl.VERTEX_SHADER, '#version 300 es\\nvoid main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'));
      gl.attachShader(prog, make(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;\\nout vec4 o;\\n' + LIB + (name.startsWith('item-') ? '\\nvec4 paint(vec2 p) { vec4 o = vec4(0.0); p *= 1.12;' + body + '\\nreturn clamp(o, 0.0, 1.0); }' : '\\nvec4 paint(vec2 p) {' + body + '\\nreturn vec4(clamp(c, 0.0, 1.0), 1.0); }') + '\\nvoid main() { vec4 v = paint(gl_FragCoord.xy / ' + S + '.0 * 2.0 - 1.0); o = vec4(v.rgb * v.a, v.a); }'));
    } catch (e) { throw new Error(name + ': ' + e.message); }
    gl.linkProgram(prog); gl.useProgram(prog); gl.viewport(0, 0, S, S); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.toDataURL('image/png').split(',')[1];
  });
})(${JSON.stringify(LIB + ITEM_LIB + MORE_LIB + LIGHT_LIB + EMBLEM_LIB)}, ${JSON.stringify(names.map((n) => [n, all[n]]))}, ${SIZE * 4})`);
await closeBrowser(browser);
const tiles = await Promise.all(shots.map((s) => sharp(Buffer.from(s, 'base64')).resize(SIZE, SIZE, { kernel: 'lanczos3' }).png().toBuffer()));
const rows = Math.ceil(names.length / COLS);
const sheet = sharp({ create: { width: SIZE * COLS, height: SIZE * rows, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(tiles.map((input, i) => ({ input, left: (i % COLS) * SIZE, top: Math.floor(i / COLS) * SIZE })));
if (only.length) {
  mkdirSync('.shots/hud', { recursive: true });
  await sheet.png().toFile('.shots/hud/icons.png');
} else if (style) {
  await sheet.webp({ quality: 92 }).toFile(`.shots/hud/${style}.webp`);
} else {
  mkdirSync('public/assets/icons', { recursive: true });
  await sheet.webp({ quality: 90 }).toFile('public/assets/icons/arts.webp');
  writeFileSync('src/ui/artIcons.ts', `/** Written by scripts/assets/build-icons.ts (#151): where each picture is (arts by id, things as item-…) on the sheet. */\nexport const ICON_COLS = ${COLS};\nexport const ICON_ROWS = ${rows};\nexport const ART_ICONS: Readonly<Record<string, number>> = {\n${names.map((n, i) => `  '${n}': ${i},`).join('\n')}\n};\n`);
  console.log(`${names.length} icons, ${(statSync('public/assets/icons/arts.webp').size / 1024).toFixed(0)} KB`);
}
