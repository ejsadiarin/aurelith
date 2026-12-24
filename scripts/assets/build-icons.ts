/**
 * The icon sheet (#151, #152): node --import tsx scripts/assets/build-icons.ts [name…]
 * Paints every shader of icons/arts.glsl.ts in headless Chromium, at three times its size, lays the pictures of weapons and
 * things (rendered in Blender by icons/things.ts, once, into .cache/icons) beside them, finishes them all (bloom,
 * contrast, grain) and packs them into public/assets/icons/arts.webp with the order in src/ui/artIcons.ts.
 * With names: only those, to .shots/icons/work/some.png.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { closeBrowser, launchChromium } from '../lib/harness';
import { ARTS } from './icons/arts.glsl';
import { ITEMS } from './icons/items.glsl';
import { LIB } from './icons/lib.glsl';
import { missingThings, OUT as THINGS_DIR, renderThings } from './icons/things';

const SIZE = 192;
const COLS = 10;
const only = process.argv.slice(2);
/** Samples a side of a tile before it is made small. */
const BIG = SIZE * 3;
const all: Record<string, string> = { ...ARTS, ...Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [`item-${k}`, v])) };
const names = Object.keys(all).filter((n) => !only.length || only.includes(n.replace('item-', '')));
await renderThings(missingThings());
/** Rendered pictures the shaders lay on: the four weapons arts show, and each thing's own. */
const HELD = { sKatana: 'art-katana', sSword: 'art-longsword', sAxe: 'art-greataxe', sSpear: 'art-spear', sShield: 'offhand' };
const pictures = Object.fromEntries([...Object.values(HELD), ...names.filter((n) => n.startsWith('item-')).map((n) => n.slice(5))].map((n) => [n, readFileSync(`${THINGS_DIR}/${n}.png`).toString('base64')]));
/** What is hot enough to bloom. */
const HOT = `uniform sampler2D pic; void main() { vec4 v = texture(pic, gl_FragCoord.xy / HALF * 0.5); o = vec4(max(v.rgb - 0.72 * v.a, 0.0), v.a); }`;
/**
 * The last hand over every picture: bloom, a little local contrast, colour
 * drained from the shadows, a vignette and fine grain. Things keep their clear
 * ground: they bloom only on themselves.
 */
const FINISH = `uniform sampler2D pic, hot; uniform float thing;
vec4 soft(sampler2D t, vec2 u, float l) { vec4 s = vec4(0.0); float r = exp2(l) / (2.0 * HALF); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += textureLod(t, u + vec2(x, y) * r, l) * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); return s / 16.0; }
void main() {
  vec2 u = gl_FragCoord.xy / HALF * 0.5, p = u * 2.0 - 1.0; vec4 v = texture(pic, u); vec3 c = v.rgb;
  vec4 wide = soft(pic, u, 5.0); float base = grey(wide.rgb) / max(wide.a, 0.05);
  if (v.a > 0.0) { float g = grey(c) / v.a; c *= 1.0 + 0.22 * clamp((g - base) / (g + 0.12), -1.0, 0.8); }
  vec3 glow = 0.35 * soft(hot, u, 3.0).rgb + 0.45 * soft(hot, u, 4.5).rgb + 0.4 * soft(hot, u, 6.0).rgb;
  c += glow * mix(1.0, 0.5 * v.a, thing);
  float g = grey(c); c = mix(vec3(g), c, mix(0.86, 1.04, smoothstep(0.03, 0.4, g)));
  if (thing < 0.5) c *= 1.0 - 0.6 * smoothstep(0.65, 1.42, length(p));
  c = mix(c, 1.0 - 0.18 * exp(-(c - 0.82) / 0.18), step(0.82, c));
  c += (hash(floor(gl_FragCoord.xy / 4.0)) - 0.5) * 0.012 * v.a;
  o = vec4(clamp(c, 0.0, max(v.a, 0.0)), v.a);
}`;
const browser = await launchChromium();
const page = await browser.newPage();
const shots: string[] = await page.evaluate(`(async (LIB, HOT, FINISH, list, S, held, pictures) => {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = S;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float targets');
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const vert = make(gl.VERTEX_SHADER, '#version 300 es\\nvoid main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }');
  const program = (name, src) => { const prog = gl.createProgram(); gl.attachShader(prog, vert);
    try { gl.attachShader(prog, make(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;\\nout vec4 o;\\n#define HALF ' + S / 2 + '.0\\n' + LIB + src)); } catch (e) { throw new Error(name + ': ' + e.message); }
    gl.linkProgram(prog); return prog; };
  const target = () => { const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(S)) + 1, gl.RGBA16F, S, S);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb }; };
  const pic = target(), hot = target(), bright = program('hot', HOT), finish = program('finish', FINISH);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const load = async (name) => { const image = new Image(); image.src = 'data:image/png;base64,' + pictures[name]; await image.decode(); const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return tex; };
  let unit = 3; const units = {}; for (const [uniform, name] of Object.entries(held)) { gl.activeTexture(gl.TEXTURE0); const tex = await load(name); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); units[uniform] = unit++; }
  gl.activeTexture(gl.TEXTURE0);
  gl.viewport(0, 0, S, S);
  const draw = (prog, to) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.drawArrays(gl.TRIANGLES, 0, 3); if (to) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, to.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.bindTexture(gl.TEXTURE_2D, null); } };
  const out = [];
  for (const [name, body] of list) {
    const thing = name.startsWith('item-');
    const prog = program(name, (thing ? 'vec4 paint(vec2 p) { return max(' + body + ', 0.0); }' : 'vec4 paint(vec2 p) {' + body + '\\nreturn vec4(max(c, 0.0), 1.0); }') + '\\nvoid main() { vec4 v = paint(gl_FragCoord.xy / HALF - 1.0); v.a = min(v.a, 1.0); o = v; }');
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0); const own = thing ? await load(name.slice(5)) : null; if (own) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, own); }
    gl.useProgram(prog); for (const [uniform, at] of Object.entries({ ...units, self: unit })) gl.uniform1i(gl.getUniformLocation(prog, uniform), at);
    draw(prog, pic); gl.deleteProgram(prog); if (own) gl.deleteTexture(own);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pic.tex);
    gl.useProgram(bright); gl.uniform1i(gl.getUniformLocation(bright, 'pic'), 0); draw(bright, hot);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, hot.tex);
    gl.useProgram(finish); gl.uniform1i(gl.getUniformLocation(finish, 'pic'), 0); gl.uniform1i(gl.getUniformLocation(finish, 'hot'), 1); gl.uniform1f(gl.getUniformLocation(finish, 'thing'), thing ? 1 : 0); draw(finish, null);
    out.push(canvas.toDataURL('image/png').split(',')[1]);
  }
  return out;
})(${JSON.stringify(LIB)}, ${JSON.stringify(HOT)}, ${JSON.stringify(FINISH)}, ${JSON.stringify(names.map((n) => [n, all[n]]))}, ${BIG}, ${JSON.stringify(HELD)}, ${JSON.stringify(pictures)})`);
await closeBrowser(browser);
const tiles = await Promise.all(shots.map((s) => sharp(Buffer.from(s, 'base64')).resize(SIZE, SIZE, { kernel: 'lanczos3' }).png().toBuffer()));
const rows = Math.ceil(names.length / COLS);
const sheet = sharp({ create: { width: SIZE * COLS, height: SIZE * rows, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(tiles.map((input, i) => ({ input, left: (i % COLS) * SIZE, top: Math.floor(i / COLS) * SIZE })));
if (only.length) {
  mkdirSync('.shots/icons/work', { recursive: true });
  await sheet.png().toFile('.shots/icons/work/some.png');
  writeFileSync('.shots/icons/work/some.json', JSON.stringify(names));
} else {
  mkdirSync('public/assets/icons', { recursive: true });
  await sheet.webp({ quality: 87, alphaQuality: 90, effort: 6 }).toFile('public/assets/icons/arts.webp');
  writeFileSync('src/ui/artIcons.ts', `/** Written by scripts/assets/build-icons.ts (#151): where each picture is (arts by id, things as item-…) on the sheet. */\nexport const ICON_COLS = ${COLS};\nexport const ICON_ROWS = ${rows};\nexport const ART_ICONS: Readonly<Record<string, number>> = {\n${names.map((n, i) => `  '${n}': ${i},`).join('\n')}\n};\n`);
  console.log(`${names.length} icons, ${(statSync('public/assets/icons/arts.webp').size / 1024).toFixed(0)} KB`);
}
