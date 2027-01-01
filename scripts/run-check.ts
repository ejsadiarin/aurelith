/**
 * #213: weapons on the run, both heroes, every family, with real keys: nothing goes through the body, nothing swings round in the hand.
 *   npx tsx scripts/run-check.ts [tag]     RUN_ONLY=katana,spear  RUN_HERO=elian  RUN_SHOTS=0  RUN_PART=run|saddle  RUN_URL=<server that is up>  RUN_PORT
 * NAMED=1: the smith's sword with a name on it in place of longsword and katana (#285).
 * RUN_HERO also takes a created hero: female-mage, male-fighter… (body and outfit).
 * → .shots/run/<tag>-<hero>.jpg (a row per weapon: four moments from its side, one from ahead, one from behind) and a table.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { canBeSecond, type WeaponFamily } from '../src/game/builds';
import { closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const tag = process.argv[2] ?? 'check';
const families = (process.env.RUN_ONLY ?? 'katana,longsword,twinblades,greataxe,spear,staff,wand,bow').split(',') as WeaponFamily[];
const heroes = (process.env.RUN_HERO ?? 'seraphine,elian').split(',');
const shots = process.env.RUN_SHOTS !== '0';
/** A weapon may turn this far from its middle direction while running straight, degrees. */
const STEADY = 14;
/** Share of the moments looked at that may touch cloth or hair in passing, or an arm swinging past what is worn; half of it for an arm past what is held. Nothing ever touches the rest of the body. */
const BRUSH = 0.2;
const ARM = />(hand|lowerarm|upperarm|index|middle|ring|pinky|thumb)_/;
const SOFT = /J_Sec|hair|skirt|coat|cape|sash|scarf|bust/i;

type Look = { hits: string[]; aim: number[][] };
const given = process.env.RUN_URL ?? process.env.SMOKE_URL;
const server = given ? null : await startPreview(Number(process.env.RUN_PORT ?? 4213));
const url = given ?? (server as { url: string }).url;
const browser = await launchChromium();
mkdirSync('.shots/run', { recursive: true });
let bad = 0;

async function check(hero: string, mine: WeaponFamily[]): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 420, height: 420 } });
  await openGame(page, url, `play=1&training=1&seed=1&debug=1&mute=1&hero=${/^(male|elian)/.test(hero) ? 'elian' : 'seraphine'}&weapon=katana`);
  await waitForPlaying(page, { timeout: 90_000 });
  await page.addStyleTag({ content: 'body * { visibility: hidden !important; } #game-root canvas { visibility: visible !important; }' });
  await debug(page, '(async () => { __a.training.clear(); __a.pause(); })()');
  const [gender, outfit] = hero.split('-');
  // NAMED=1: with the smith's gift in place of the two swords (#285).
  if (process.env.NAMED) await debug(page, '__a.namedBlade(true)');
  if (outfit) await debug(page, `__a.creator.wear({ gender: '${gender}', outfit: '${outfit}' }, 'Test')`);
  const tiles = sheets.get(hero) as sharp.OverlayOptions[];
  const look = async (frames: number, every = 4): Promise<Look[]> => {
    return debug(page, `(async () => { const out = []; for (let i = 0; i < ${frames}; i += ${every}) { await __a.step(${every}, { render: false }); out.push(__a.motion.through()); } return out; })()`) as Promise<Look[]>;
  };
  const say = (family: string, part: string, looks: Look[]): void => {
    const count = new Map<string, number>();
    for (const { hits } of looks) for (const hit of hits) count.set(hit, (count.get(hit) ?? 0) + 1);
    const notes: string[] = [];
    let ok = true;
    for (const [hit, n] of [...count].sort((a, b) => b[1] - a[1])) {
      const share = n / looks.length;
      // #238: strolling, the left hand lies on the sword put away at the hip.
      if (part === 'walk' && family.endsWith('away') && /(scabbard|at rest)>(hand|index|middle|ring|pinky|thumb)_.*l$/.test(hit)) continue;
      // What is worn lies on the clothes and among the hair; only what is held has to keep clear of them.
      const worn = /scabbard|at rest/.test(hit) || (family.endsWith('away') && hit.startsWith('shield'));
      const fault = SOFT.test(hit) || (worn && hit.endsWith('Head')) ? !worn && share > BRUSH : ARM.test(hit) ? share > (worn ? BRUSH : BRUSH / 2) : true;
      if (fault) ok = false;
      if (fault || process.env.RUN_ALL) notes.push(`${hit} ${Math.round(share * 100)} %`);
    }
    if (part === 'run' && !family.endsWith('away')) {
      // How far each weapon strays from its middle direction, and that it points ahead or up, not back and down.
      const n = looks[0].aim.length;
      for (let k = 0; k < n; k++) {
        const dirs = looks.map((l) => l.aim[k]);
        const mid = [0, 1, 2].map((c) => dirs.reduce((s, d) => s + d[c], 0) / dirs.length);
        const long = Math.hypot(...mid);
        const stray = Math.max(...dirs.map((d) => (Math.acos(Math.min(1, (d[0] * mid[0] + d[1] * mid[1] + d[2] * mid[2]) / long)) * 180) / Math.PI));
        const under = dirs.some((d) => d[2] < 0 && d[1] < 0);
        notes.push(`turns ${stray.toFixed(0)}°`);
        if (stray > STEADY || under) ok = false;
        if (under) notes.push('UNDERHAND');
      }
    }
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${hero.padEnd(10)} ${family.padEnd(11)} ${part.padEnd(8)} ${notes.join(', ')}`);
  };
  for (const family of mine) {
    const row = families.indexOf(family);
    for (const drawn of [true, false]) {
      const name = drawn ? family : `${family} away`;
      await debug(page, `(async () => { __a.builds.wield('${family}'); __a.teleport(0, 26); __a.stance.force('${drawn ? 'ready' : 'rest'}', true); await __a.step(50, { render: false }); })()`);
      await page.keyboard.down('KeyW');
      say(name, 'start', await look(30));
      say(name, 'run', await look(60));
      if (shots && drawn) {
        for (let i = 0; i < 6; i++) {
          const [side, up, along] = i < 4 ? [2.7, 1.15, 0.2] : i === 4 ? [0.7, 1.3, 2.9] : [0.5, 1.7, -2.9];
          await debug(page, `(async () => { await __a.step(6, { render: false }); const s = __a.state().player; const p = s.pos; const m = __a.motion; m.clear(); m.sample(); const yaw = m.take()[0].yaw; const f = [Math.sin(yaw), Math.cos(yaw)]; const r = [-f[1], f[0]]; __a.camera({ x: p.x + f[0] * ${along} + r[0] * ${side}, y: p.y + ${up}, z: p.z + f[1] * ${along} + r[1] * ${side} }, { x: p.x, y: p.y + 0.95, z: p.z }); await __a.step(1); })()`);
          tiles.push({ input: await sharp(await page.screenshot({ type: 'jpeg', quality: 90 })).resize(300, 300).toBuffer(), left: i * 300, top: row * 300 });
        }
        await debug(page, '__a.clearCamera()');
      }
      await page.keyboard.up('KeyW');
      await page.keyboard.down('KeyS');
      say(name, 'turn', await look(42));
      await page.keyboard.down('Space');
      await look(3);
      await page.keyboard.up('Space');
      say(name, 'jump', await look(54));
      await page.keyboard.up('KeyS');
      say(name, 'stop', await look(42));
      await page.keyboard.down('ControlLeft');
      await page.keyboard.down('KeyW');
      await look(24);
      say(name, 'walk', await look(66));
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ControlLeft');
    }
  }
  await page.close();
}

/** #247: in the saddle everything is in its place, standing and at a gallop, and off again; with the weapon drawn as the hero gets on. */
async function ride(hero: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 420, height: 420 } });
  await openGame(page, url, `play=1&sandbox=1&seed=5&debug=1&mute=1&quality=low&hero=${/^(male|elian)/.test(hero) ? 'elian' : 'seraphine'}`);
  await waitForPlaying(page, { timeout: 90_000 });
  const step = (n: number): Promise<unknown> => debug(page, `__a.step(${n}, { render: false })`);
  await debug(page, '__a.teleport(-330, 690)');
  await page.waitForTimeout(2500);
  await debug(page, '__a.pause()');
  const [gender, outfit] = hero.split('-');
  if (outfit) await debug(page, `__a.creator.wear({ gender: '${gender}', outfit: '${outfit}' }, 'Test')`);
  const pairs = [...families.map((f) => [f, null]), ...families.filter(canBeSecond).map((f) => [f === 'twinblades' ? 'greataxe' : 'twinblades', f])];
  for (const [first, second] of pairs) {
    await debug(page, `(async () => { __a.teleport(-330, 690); __a.builds.second(null); __a.builds.wield('${first}'); ${second ? `__a.builds.second('${second}');` : ''} __a.stance.force('ready', true); await __a.step(20, { render: false }); })()`);
    const notes: string[] = [];
    const carried = (await debug(page, '__a.builds.state()')) as { family: string; second: string | null };
    if (carried.family !== first || (second && carried.second !== second)) notes.push(`carries ${carried.family} and ${carried.second}`);
    await page.keyboard.press('KeyM');
    await step(130);
    const look = async (part: string): Promise<void> => {
      type Seat = { hits: string[]; far: Record<string, number>; drawn: number; seated: number };
      const looks = (await debug(page, `(async () => { const out = []; for (let i = 0; i < 48; i += 4) { await __a.step(4, { render: false }); out.push({ hits: __a.motion.through().hits, far: __a.motion.astray(), drawn: __a.stance.state().drawn, seated: __a.motion.seated() }); } return out; })()`)) as Seat[];
      const count = new Map<string, number>();
      for (const { hits, far, drawn, seated } of looks) {
        const faults = hits.filter((h) => !SOFT.test(h) && !h.endsWith('Head'));
        for (const [name, m] of Object.entries(far)) if (m > 0.02) faults.push(`${name} ${m.toFixed(1)} m from its place`);
        if (drawn > 0) faults.push('not put away');
        if (seated < 1) faults.push('not in the saddle');
        for (const f of faults) count.set(f, (count.get(f) ?? 0) + 1);
      }
      for (const [fault, n] of count) if (!ARM.test(fault) || n / looks.length > BRUSH) notes.push(`${part}: ${fault}`);
    };
    await look('standing');
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ShiftLeft');
    await step(80);
    await look('gallop');
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.up('KeyW');
    await step(100);
    await page.keyboard.press('KeyM');
    await step(60);
    if (notes.length) bad++;
    console.log(`${notes.length ? 'BAD' : 'ok '} ${hero.padEnd(10)} ${[first, second].filter(Boolean).join('+').padEnd(17)} saddle   ${notes.join(', ')}`);
  }
  await page.close();
}

// One hero after the other, two pages each: a page takes 0.7 GB, and other checks run beside this one.
const LANES = 2;
const sheets = new Map<string, sharp.OverlayOptions[]>(heroes.map((h) => [h, []]));
const took = Date.now();
if (process.env.RUN_PART !== 'saddle') for (const hero of heroes) await Promise.all(Array.from({ length: LANES }, (_, lane) => check(hero, families.filter((_f, i) => i % LANES === lane))));
// The open world, two heroes at once.
if (process.env.RUN_PART !== 'run') await Promise.all(heroes.map(ride));
for (const [hero, tiles] of sheets) if (tiles.length) await sharp({ create: { width: 1800, height: 300 * families.length, channels: 3, background: '#000' } }).composite(tiles).jpeg({ quality: 88 }).toFile(`.shots/run/${tag}-${hero}.jpg`);
console.log(`${Math.round((Date.now() - took) / 1000)} s`);
await closeBrowser(browser);
await (server as { stop?: () => Promise<void> | void } | null)?.stop?.();
console.log(bad ? `run-check: ${bad} parts with a fault` : 'run-check: all clear');
process.exit(bad ? 1 : 0);
