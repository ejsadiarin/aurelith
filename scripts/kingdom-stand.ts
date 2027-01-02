/** Does one stand and walk safely along the kingdom's main way (#264)? SMOKE_URL= a running server. */
import { closeBrowser, debug, launchChromium, openGame, waitForPlaying } from './lib/harness';
import { HARBOUR } from '../src/world/kingdom/harbour';
import { ASCENT, AXIS, CARRIAGE, kingdomFloor, onAxis, SHOPS, SQUARES, KINGDOM } from '../src/world/kingdom/plan';

/** A point of the carriage road as metres toward the gate and to the side. */
const onSide = (i: number): [number, number] => {
  const [dx, dz] = [CARRIAGE[i].at[0] - KINGDOM.capital.x, CARRIAGE[i].at[1] - KINGDOM.capital.z];
  return [dx * AXIS.x + dz * AXIS.z, -dx * AXIS.z + dz * AXIS.x];
};
const browser = await launchChromium(false);
let bad = 0;
try {
  const page = await browser.newPage({ viewport: process.env.SHOT ? { width: 1280, height: 720 } : { width: 640, height: 360 } });
  await openGame(page, process.env.SMOKE_URL!, `play=1&sandbox=1&seed=5&debug=1&mute=1&quality=${process.env.SHOT ? 'high' : 'low'}`);
  await waitForPlaying(page, { timeout: 90_000 });
  const at = (): Promise<{ x: number; y: number; z: number }> => debug(page, '(() => { const q = __a.state().player.pos; return { x: q.x, y: q.y, z: q.z }; })()');
  const spots: Array<[string, number, number]> = [['bridge', -580, 560], ['gate', -752, 560], ['hall', -815, 560], ['terrace', -880, 560], ...([950, 760, 660, 540, 432, 330, 270, 228, 200, 160, 120, 90, 50] as const).map((f): [string, number, number] => [`way ${f}`, ...onAxis(f, 2)])];
  // The academy and the stadium, by metres toward the castle and to the side of their middle.
  const near = (id: string, f: number, q: number): [number, number] => {
    const [cx, cz] = SQUARES.find((s) => s.id === id)!.at;
    const { x, z } = KINGDOM.capital;
    const long = Math.hypot(x - cx, z - cz);
    const [c, s] = [(x - cx) / long, (z - cz) / long];
    return [cx + c * f - s * q, cz + s * f + c * q];
  };
  const low: Array<[string, number, number]> = [['school gate', ...near('school', 36, 0)], ['pond walk', ...near('school', 14, 8)], ['hall door', ...near('school', -40, 0)], ['Oath Wall', ...near('school', -21.7, -30.3)], ['arcade', ...near('school', 20, 52)], ['training hall', ...near('school', -40.5, 96)], ['riding hall', ...near('school', -46, -89)], ['drill ground', ...near('school', 10, 95)], ['library', ...near('school', 5, -95)], ['before the riding hall', ...near('school', -38.5, -89)], ['ring', ...near('school', -58, -88)], ['gallery of the riding hall', ...near('school', -69, -88)], ['stable aisle', ...near('school', -56, -108.3)], ['tack room', ...near('school', -46, -111)], ['dormitory arcade', ...near('school', 34, -103)], ['common room', ...near('school', 26, -107.5)], ['reading garden', ...near('school', -16.5, -114)], ['stadium field', ...near('lists', 8, 0)], ['stadium gate', ...near('lists', 0, 66)], ['stadium walk', ...near('lists', 68, 0)]];
  const inside = new Set(low.map(([name]) => name));
  if (process.env.ONLY) spots.length = 0; // ONLY=low: the squares below; lodge: these and only the ways through the academy's houses
  if (!['terraces', 'royal', 'gateway', 'stair', 'ascent', 'lodge', 'shops', 'harbour'].includes(process.env.ONLY ?? '')) spots.push(...low);
  /** Walks from point to point; right when it gets to the last one, `end` metres high if given. */
  const follow = async (name: string, way: ReadonlyArray<readonly [number, number]>, place: (f: number, s: number) => [number, number], y: number, end?: number): Promise<void> => {
    const goal = way.map(([f, s]) => place(f, s));
    await debug(page, `__a.teleport(${goal[0].join(', ')}, ${y})`);
    await page.waitForTimeout(900);
    let p = await at();
    const path: string[] = [];
    let k = 1;
    const turn = async (): Promise<void> => void (await debug(page, `__a.view({ yaw: ${Math.atan2(p.x - goal[k][0], p.z - goal[k][1])}, pitch: 0.12 })`));
    await turn();
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 130 && k < goal.length; i++) {
      await page.waitForTimeout(120);
      p = await at();
      if (Math.hypot(p.x - goal[k][0], p.z - goal[k][1]) < (end === undefined ? 1.6 : 0.9)) {
        path.push(`${way[k].map((v) => v.toFixed(0)).join('|')}: ${p.y.toFixed(1)}`);
        if (++k === goal.length) break;
      }
      await turn();
    }
    await page.keyboard.up('KeyW');
    const ok = k === goal.length && (end === undefined || Math.abs(p.y - end) < 0.5);
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${name}   ${path.join('  ')}${k < goal.length ? `  stuck at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}` : ''}`);
  };
  // Up to the castle: straight onto the landing, by the people's stair and the step at the gate, by the carriage road. Metres toward the gate and to the side.
  // The stairs between the city's terraces, up and down, a ramp beside the great one, and the King's Road (#280): metres from the castle, degrees.
  if (process.env.ONLY === 'terraces') {
    const turn = (r: number, deg: number): [number, number] => onAxis(Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r);
    for (const deg of [0, 45, 105, 270]) {
      await follow(`up at ${deg}`, [[290, deg], [276, deg], [267, deg], [256, deg], [248, deg]], turn, 18, KINGDOM.capital.innerLevel);
      await follow(`down at ${deg}`, [[248, deg], [258, deg], [267, deg], [278, deg], [290, deg]], turn, 26, KINGDOM.capital.level);
    }
    await follow('the ramp beside the great stair', [[288, 1.33], [276, 1.4], [267, 1.45], [257, 1.5]], turn, 18, KINGDOM.capital.innerLevel);
    await follow("the King's Road", [[720, 0.2], [690, 0.2], [650, 0.2]], turn, 18, KINGDOM.capital.level);
  }
  if (process.env.ONLY === 'stair') {
    const ways: Array<[string, Array<[number, number]>]> = [
      ['the great way', [[120, 0], [90, 1], [70, 1], [52, 0]]],
      ["the people's stair", [[112, -3], [98.5, -8], [97.5, -13.2], [80, -19.1], [58, -26.2], [48, -24.4], [41, -21], [40.5, -14], [34, -4], [22, 0]]],
      ['down the stair', [[56, -26.7], [80, -19.1], [97, -13.8], [99, -5], [112, 0]]],
      ['the last of the carriage road', [onSide(26), onSide(29), onSide(31), [56, 24], [48, 22]]],
    ];
    for (const [name, way] of ways) await follow(name, way, onAxis, name.startsWith('down') ? 60 : 56);
  }
  // The harbour town (#279): `harbour`. From its middle, the second number toward the sea.
  if (process.env.ONLY === 'harbour') {
    const port = (dx: number, dz: number): [number, number] => [HARBOUR.x + dx, HARBOUR.z + dz];
    const { causeway: c, piers, deck } = HARBOUR;
    const out = (f: number): [number, number] => [c.x + Math.sin(c.yaw) * f, c.z + Math.cos(c.yaw) * f];
    await follow('from the square to the quay', [[4, 14], [5, 59], [6, 90], [6, 108]], port, 6, deck);
    for (const p of piers) await follow(`pier ${p}`, [[p, 108], [p, 125], [p, 150], [p + 1, 160]], port, 4, deck);
    await follow('along the quay', [[-62, 105.3], [-38.5, 107.8], [-17, 107.8], [18, 109.6], [25, 107], [44, 106.6], [60, 108]], port, 4, deck);
    await follow('causeway and up the lighthouse stair', [out(-6), out(4), out(20), out(35), out(43)], port, 4);
  }
  // Off the great market into its shops (#274): `low` or `shops`. Metres from the middle of the front: beside it, before it.
  if (['low', 'shops'].includes(process.env.ONLY ?? 'low')) {
    const ways: Partial<Record<(typeof SHOPS)[number]['trade'], ReadonlyArray<readonly [number, number]>>> = {
      smith: [[-3.5, 6], [-3.4, 0], [-1.6, -2.6], [0.9, -4.4], [-5.9, -2.6], [-3.5, 0], [-3.5, 4]],
      cafe: [[0, 5], [0, -1.5], [1.2, -3.2], [-4, -3.2], [-1, -1.5], [0, 4]],
      // To the door, between what stands before the windows.
      baker: [[0, 5], [0, -0.2]],
      tailor: [[0.4, 5], [0.4, -0.2]],
      flowers: [[-4.4, 5], [-4.4, -0.2]],
      jeweller: [[-2, 5], [-2, -0.2]],
    };
    /** What must stop the hero: its middle, and from where one runs at it. */
    const STOPS: Partial<typeof ways> = { smith: [[1.35, 1], [1.35, 5]], cafe: [[-6.45, 1.15], [-6.45, 5]], tailor: [[-3.7, 1], [-3.7, 5]] };
    for (const { trade, side, turn } of SHOPS) {
      const a = (turn * Math.PI) / 180;
      const [f, s] = [Math.sin(a), side * Math.cos(a)];
      const place = (u: number, v: number): [number, number] => onAxis(330 + f * (47 - v) - s * u, s * (47 - v) + f * u);
      const way = ways[trade];
      if (way) await follow(`shop: ${trade}`, way, place, 17.5, way.length > 2 ? 16.1 : undefined);
      const stop = STOPS[trade];
      if (!stop) continue;
      const [thing, from] = [place(...stop[0]), place(...stop[1])];
      await debug(page, `__a.teleport(${from.join(', ')}, 17.5)`);
      await page.waitForTimeout(900);
      await debug(page, `__a.view({ yaw: ${Math.atan2(from[0] - thing[0], from[1] - thing[1])}, pitch: 0.12 })`);
      let near = Infinity;
      await page.keyboard.down('KeyW');
      for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(80);
        const p = await at();
        near = Math.min(near, Math.hypot(p.x - thing[0], p.z - thing[1]));
      }
      await page.keyboard.up('KeyW');
      const ok = near > 0.35 && near < 1.3;
      if (!ok) bad++;
      console.log(`${ok ? '✓' : '✗'} ${{ smith: 'an armour stand', cafe: 'a café chair', tailor: 'a gown' }[trade as string]} stops the hero: ${near.toFixed(2)} m from its middle`);
    }
  }
  // Into the academy's riding hall and up to its gallery, through the stables, round the dormitory's fire (#272): `low` or `lodge`.
  if (['low', 'lodge'].includes(process.env.ONLY ?? 'low')) {
    const school = (f: number, q: number): [number, number] => near('school', f, q);
    await follow('riding hall', [[-37.5, -89], [-46, -89], [-55, -91], [-59, -99.2]], school, 19.5, 16.2);
    await follow('up to its gallery', [[-59, -99.2], [-63, -99.2], [-66, -99.2], [-69.5, -99.2], [-70, -92]], school, 17, 20.4);
    await follow('stables', [[-38.5, -103.8], [-45.6, -104.5], [-45.6, -108.6], [-65, -108.6], [-66.8, -104.2]], school, 19.5, 16.2);
    await follow('dormitory', [[8.5, -103], [27, -103], [27, -107.5], [31, -107.5], [31.5, -103], [31.5, -97]], school, 19.5, 16.2);
  }
  // On foot from the road over Highbell's bridge, through its front and the hall in the rock to the first view (#264).
  if (process.env.ONLY === 'gateway') {
    const legs: Array<[string, number, number, number]> = [['through the gatehouse', -487, 562, -525], ['under the bell', -566, 556, -604], ['onto the court', -640, 567, -678], ['up through the hall', -738, 560, -872]];
    for (const [name, x, z, to] of legs) {
      await debug(page, `__a.teleport(${x}, ${z}, 9)`);
      await page.waitForTimeout(900);
      await debug(page, `__a.view({ yaw: ${Math.PI / 2}, pitch: 0.1 })`);
      await page.keyboard.down('KeyW');
      let p = await at();
      const path: string[] = [];
      for (let i = 0; i < 60 && p.x > to; i++) {
        await page.waitForTimeout(500);
        p = await at();
        if (i % 4 === 0) path.push(`${p.x.toFixed(0)}/${p.y.toFixed(1)}`);
      }
      await page.keyboard.up('KeyW');
      const ok = p.x <= to && p.y > 6.5 && p.y < 18.5;
      if (!ok) bad++;
      console.log(`${ok ? '✓' : '✗'} ${name}: x ${x} → ${p.x.toFixed(0)}, z ${p.z.toFixed(1)}, y ${p.y.toFixed(1)}   ${path.join(' ')}`);
    }
    spots.push(['bridge', -580, 560], ['beside a mast', -600, 569], ['toll desk', -498.8, 554.2], ['gate', -752, 560], ['hall 1', -790, 556], ['hall 2', -815, 564], ['window', -850, 555.5], ['terrace', -880, 560], ['terrace wall', -884, 577]);
  }
  // The great stair with its carpet (#274): up, down, into a garden; on its rests one stands at the height the plan gives (what people walk by).
  if (process.env.ONLY === 'ascent') {
    await follow('up the great stair', [[163, 0], [137, 1], [118, 1], [100, 1], [82, 1], [65, 1], [52, 0]], onAxis, 25);
    await follow('down beside its carpet', [[66, -4], [82, -4], [100, -4], [119, -4], [137, -4], [162, -4]], onAxis, 59);
    await follow("before the Knights' Court's shut door", [[166, 33], [160, 33], [155, 33], [152, 33]], onAxis, 25, 25.6);
    await follow('through its arcade', [[152, 34.5], [152, 40], [152, 46]], onAxis, 26.2);
    await follow('from a rest into its gardens', [[137.6, 0], [137.6, 11], [125, 11.3], [137.6, 11], [137.6, -11]], onAxis, 32);
    const rests = ASCENT.line.flatMap(([f, y], i): Array<[string, number, number, number]> => (i % 2 === 1 && i < 9 ? [[`rest ${f}`, f - 2.5, 3.6, y]] : []));
    const gardens = ASCENT.gardens.map(([side, from, , y]): [string, number, number, number] => [`garden ${from} ${side}`, from - 2.4, side * 11.4, y]);
    for (const [name, f, s, y] of [...rests, ...gardens, ['flight', 145, 3.4, kingdomFloor(...onAxis(145, 3.4), 0)] as [string, number, number, number]]) {
      await debug(page, `__a.teleport(${onAxis(f, s).join(', ')}, ${y + 0.6})`);
      await page.waitForTimeout(900);
      const p = await at();
      const ok = Math.abs(p.y - y) < 0.3;
      if (!ok) bad++;
      console.log(`${ok ? '✓' : '✗'} ${name}: y ${p.y.toFixed(2)}, planned ${y.toFixed(2)}`);
    }
  }
  for (const [name, x, z] of spots) {
    await debug(page, `__a.teleport(${x}, ${z}, ${name === 'way 432' ? 18 : process.env.ONLY === 'gateway' ? (x < -780 ? 18.6 : 9) : name.startsWith('gallery') ? 23.5 : inside.has(name) ? 19.5 : 70})`);
    await page.waitForTimeout(300);
    const a = await at();
    await page.waitForTimeout(1200);
    const b = await at();
    const ok = b.y > 0 && Math.abs(a.y - b.y) < 1.5 && Math.hypot(x - b.x, z - b.z) < 3;
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${name}: y ${a.y?.toFixed(1)} → ${b.y?.toFixed(1)}, ground ${(await debug<number>(page, `__a.terrain.heightAt(${b.x}, ${b.z})`)).toFixed(1)}, now at ${b.x.toFixed(0)}, ${b.z.toFixed(0)} (put at ${x.toFixed(0)}, ${z.toFixed(0)})`);
  }
  // Into the royal hall on foot (#282): from the landing through its gate, which opens, and up to the throne; then aisles, rooms and the dragon's bed.
  if (!process.env.ONLY || process.env.ONLY === 'royal') {
    const { x: cx, z: cz } = KINGDOM.capital;
    const [ux, uz] = onAxis(1).map((v, i) => v - [cx, cz][i]);
    const [sx, sz] = onAxis(52, 0);
    await debug(page, `__a.teleport(${sx}, ${sz}, 60)`);
    await page.waitForTimeout(700);
    await debug(page, `__a.view({ yaw: ${Math.atan2(ux, uz)}, pitch: 0.12 })`);
    const f = async (): Promise<[number, number, number]> => { const q = await at(); return [(q.x - cx) * ux + (q.z - cz) * uz, -(q.x - cx) * uz + (q.z - cz) * ux, q.y]; };
    const from = await f();
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 16; i++) { await page.waitForTimeout(700); if (process.env.SHOT && i % 3 === 1) await page.screenshot({ path: `.shots/kingdom/walk-in-${i}.jpg`, type: "jpeg", quality: 88 }); console.log('  walk', (await f()).map((v) => v.toFixed(1)).join(' ')); }
    await page.keyboard.up('KeyW');
    const to = await f();
    if (to[0] > 4.5 || to[2] < 59) { bad++; console.log(`✗ royal hall: walked from f ${from[0].toFixed(1)} to ${to[0].toFixed(1)}, y ${to[2].toFixed(1)}`); } else console.log(`✓ royal hall: walked to f ${to[0].toFixed(1)}, y ${to[2].toFixed(1)}`);
    for (const [name, a, q, y, floor] of [['before the throne', 3, 0, 61.5, 59.8], ['beside the throne', 0, 6, 61.5, 59.8], ['dragon bed', -6, 9, 61, 58.9], ['behind the dragon', -27, -11, 61, 58], ['aisle', 0, 21, 60, 58.05], ['other aisle', -20, -21, 60, 58.05], ['hall of the ten', 12.5, 32, 60, 58.05], ['library', 12.5, -32, 60, 58.05]] as const) {
      await debug(page, `__a.teleport(${onAxis(a, q).join(', ')}, ${y})`);
      await page.waitForTimeout(900);
      const p = await f();
      const ok = Math.abs(p[2] - floor - 0.16) < 0.3 && Math.abs(p[0] - a) < 1.5;
      if (!ok) bad++;
      console.log(`${ok ? '✓' : '✗'} ${name}: y ${p[2].toFixed(2)} at f ${p[0].toFixed(1)}, q ${p[1].toFixed(1)}`);
    }
  }
} finally {
  await closeBrowser(browser);
}
process.exit(bad ? 1 : 0);
