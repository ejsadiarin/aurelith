/**
 * Motion probe (#76): how smooth the hero moves, case by case.
 *
 * Production preview, Training Grounds, real keys, fixed 60 Hz steps. Each case
 * records the pose every step (`__aurelith.motion`) and prints the numbers from
 * `scripts/lib/motion.ts`: the largest joint jolt (change of angular velocity,
 * ° per frame²), pops (jolts over 9), the strike snap, the head jerk and the
 * planted-foot slide.
 *
 *   npm run motion:probe                       # all cases against dist/
 *   npm run motion:probe -- --only stop,turn180 --strips --clips
 *   npm run motion:probe -- --tag before --out /tmp/motion   # raw samples + summary JSON
 *   MOTION_URL=http://127.0.0.1:4320 …         # an already running preview
 *
 * Strips (one tile every few frames) and clips (animated WebP) go to --out.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { ACTION_ANIMS } from '../src/combat/abilityAnims';
import { FAMILY, WEAPON_FAMILIES, type WeaponFamily } from '../src/game/builds';
import type { MotionSample } from '../src/debug/MotionProbe';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';
import { analyse, POP, type CaseMetrics } from './lib/motion';

const argv = process.argv.slice(2);
const flag = (name: string): boolean => argv.includes(name);
const value = (name: string, fallback: string): string => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : fallback;
};
const OUT = value('--out', '.shots/motion');
const TAG = value('--tag', 'now');
const ONLY = value('--only', '').split(',').filter(Boolean);
const STRIPS = flag('--strips');
const CLIPS = flag('--clips');
const HZ = Number(value('--hz', '60'));
const EVERY = Number(value('--every', '3'));

type ClassId = 'mage' | 'warrior' | 'ranger';
interface Case {
  id: string;
  classId: ClassId;
  /** Camera side relative to the first heading: 'side', 'front' or 'back'. */
  view?: 'side' | 'front' | 'quarter';
  run: (t: Take) => Promise<void>;
}

class Take {
  readonly tiles: Buffer[] = [];
  private readonly held = new Set<string>();
  private frame = 0;
  /** Capture frames only inside the recorded part. */
  recording = false;
  constructor(
    readonly page: Page,
    private readonly view: 'side' | 'front' | 'quarter',
  ) {}

  async down(...keys: string[]): Promise<void> {
    for (const key of keys) {
      this.held.add(key);
      await this.page.keyboard.down(key);
    }
  }
  async up(...keys: string[]): Promise<void> {
    for (const key of keys) {
      this.held.delete(key);
      await this.page.keyboard.up(key);
    }
  }
  async releaseAll(): Promise<void> {
    await this.up(...this.held);
  }
  js<T>(expression: string): Promise<T> {
    return debug<T>(this.page, expression);
  }
  /** Unrecorded steps (settling into a gait). */
  async settle(seconds: number): Promise<void> {
    await this.js(`(async () => { await __a.step(${Math.round(seconds * HZ)}, { render: false, hz: ${HZ} }); })()`);
  }
  /** Start recording from here. */
  async begin(): Promise<void> {
    this.recording = true;
    await this.js('(__a.motion.clear(), __a.motion.sample())');
  }
  async steps(seconds: number): Promise<void> {
    const n = Math.round(seconds * HZ);
    if (!STRIPS && !CLIPS) {
      await this.js(`(async () => { for (let i = 0; i < ${n}; i++) { await __a.step(1, { render: false, hz: ${HZ} }); __a.motion.sample(); } })()`);
      return;
    }
    const [ox, oy, oz] = this.view === 'side' ? [3.6, 1.5, 0.6] : this.view === 'front' ? [0.6, 1.5, 3.8] : [2.7, 1.6, 2.7];
    for (let i = 0; i < n; i++) {
      await this.js(`(async () => {
        const p = __a.state().player.pos;
        __a.camera({ x: p.x + ${ox}, y: p.y + ${oy}, z: p.z + ${oz} }, { x: p.x, y: p.y + 0.85, z: p.z });
        await __a.step(1, { hz: ${HZ} });
        __a.motion.sample();
      })()`);
      if (this.frame++ % (CLIPS ? 2 : EVERY) === 0) {
        // Lab-style close framing: the hero, not the arena.
        const png = await this.page.screenshot({ type: 'png', clip: { x: 170, y: 20, width: 300, height: 340 } });
        this.tiles.push(png);
      }
    }
  }
}

const spawnAhead = (type: string, distance: number): string =>
  `(() => { const p = __a.state().player.pos; __a.training.clear(); return __a.training.spawn('${type}', p.x, p.z - ${distance})[0]; })()`;

/** Which kit a weapon plays as (the run is restarted per case's class). */
const CLASS_OF: Record<WeaponFamily, ClassId> = {
  katana: 'warrior', longsword: 'warrior', twinblades: 'warrior', greataxe: 'warrior', spear: 'warrior',
  staff: 'mage', wand: 'mage', runehands: 'mage', bow: 'ranger',
};

const arm = (t: Parameters<Case['run']>[0], family: WeaponFamily): Promise<unknown> =>
  t.js(family === 'runehands' ? `(__a.builds.unequip('weapon'), 0)` : `(__a.builds.armoury('weapon:${family}'), 0)`);

/** Presses on a dummy in reach at the weapon's own rhythm. */
const attack = (family: WeaponFamily, distance: number): Case => ({
  id: `attack-${family}`,
  classId: CLASS_OF[family],
  view: 'quarter',
  run: async (t) => {
    await arm(t, family);
    const id = await t.js<number>(spawnAhead('colossus', distance));
    // The real rhythm: cooldowns on, the presses buffered.
    await t.js(`(__a.training.toggle('noCooldowns', false), 0)`);
    await t.settle(0.3);
    await t.js(`__a.verbs.lock(${id})`);
    await t.settle(0.4);
    await t.begin();
    for (let i = 0; i < 24; i++) {
      await t.js('(() => { __a.verbs.press(); })()');
      await t.steps(0.1);
    }
    await t.steps(0.9);
  },
});

/** The same swings as bare poses: no target, no VFX in the way. */
const kata = (family: WeaponFamily): Case => ({
  id: `kata-${family}`,
  classId: CLASS_OF[family],
  run: async (t) => {
    await arm(t, family);
    await t.settle(0.4);
    await t.begin();
    for (let i = 0; i < 4; i++) {
      await t.js(`__a.motion.perform('basic')`);
      await t.steps(FAMILY[family].basicCooldown);
    }
    await t.steps(0.9);
  },
});

/** The evade from a jog; blades take their variants in turn. */
const evade = (family: WeaponFamily, id: string, presses = 1): Case => ({
  id,
  classId: CLASS_OF[family],
  run: async (t) => {
    await arm(t, family);
    await t.down('KeyW');
    await t.settle(0.8);
    await t.begin();
    await t.steps(0.1);
    for (let i = 0; i < presses; i++) {
      await t.page.keyboard.press('AltLeft');
      await t.steps(i < presses - 1 ? 0.75 : 1);
    }
    await t.up('KeyW');
    await t.steps(0.5);
  },
});

/** Steady gaits: the reference for how much a clean clip moves. */
const steady = (id: string, keys: string[]): Case => ({
  id,
  classId: 'mage',
  run: async (t) => {
    await t.down(...keys);
    await t.settle(1.2);
    await t.begin();
    await t.steps(1.2);
  },
});

const FAMILIES = WEAPON_FAMILIES;

/** #83, #101: the skills' own poses, one after another as they are used, back to the stance each time. */
const SKILLS: Partial<Record<WeaponFamily, Array<Array<keyof typeof ACTION_ANIMS>>>> = {
  spear: [['undertow', 'undertow_haul'], ['icicle'], ['skybolt'], ['skybolt_catch']],
  twinblades: [['windshear'], ['emberbrand'], ['thunderstep'], ['crescendo', 'crescendo_l', 'crescendo_r', 'crescendo_last'], ['overbalanced']],
  greataxe: [['eclipsecut'], ['noon']],
  katana: [['eclipsecut_k'], ['winteredge']],
};
const skills = (family: WeaponFamily): Case => ({
  id: `skills-${family}`,
  classId: CLASS_OF[family],
  run: async (t) => {
    await arm(t, family);
    await t.settle(0.4);
    await t.begin();
    for (const chain of SKILLS[family]!) {
      for (const [i, id] of chain.entries()) {
        await t.js(`__a.motion.perform('${id}')`);
        const anim = ACTION_ANIMS[id];
        const last = i === chain.length - 1;
        await t.steps(last ? anim.windup + anim.active + anim.recovery + 0.4 : id.startsWith('crescendo') ? 0.13 + anim.windup - 0.06 : 0.44);
      }
    }
  },
});

const CASES: Case[] = [
  ...(Object.keys(SKILLS) as WeaponFamily[]).map(skills),
  // WASD runs, Ctrl walks, Shift is the dash (#87): the evade cases have that.
  steady('run', ['KeyW']),
  steady('walk', ['ControlLeft', 'KeyW']),
  // A key tapped as fast as a finger can, six times a second (#235): it threw the legs into a split.
  ...(['tap', 'tap-armed'] as const).map((id): Case => ({
    id,
    classId: 'warrior',
    run: async (t) => {
      await t.js(`__a.stance.force('${id === 'tap' ? 'rest' : 'ready'}', true)`);
      await t.settle(0.4);
      await t.begin();
      for (const [key, on, off] of [['KeyA', 5, 5], ['KeyD', 5, 7], ['KeyW', 7, 5], ['KeyS', 3, 6], ['KeyA', 9, 12]] as const) {
        for (let n = 0; n < 90; n += on + off) {
          await t.down(key);
          await t.steps(on / HZ);
          await t.up(key);
          await t.steps(off / HZ);
        }
        await t.steps(0.5);
      }
    },
  })),
  {
    id: 'start',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.6);
      await t.begin();
      await t.down('KeyW');
      await t.steps(0.8);
    },
  },
  {
    id: 'stop',
    classId: 'mage',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(1.03);
      await t.begin();
      await t.steps(0.05);
      await t.up('KeyW');
      await t.steps(0.9);
    },
  },
  {
    id: 'turn90',
    classId: 'mage',
    view: 'quarter',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      await t.steps(0.05);
      await t.up('KeyW');
      await t.down('KeyD');
      await t.steps(0.8);
    },
  },
  {
    id: 'turn180',
    classId: 'mage',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      await t.steps(0.05);
      await t.up('KeyW');
      await t.down('KeyS');
      await t.steps(0.9);
    },
  },
  {
    id: 'turn-standing',
    classId: 'mage',
    view: 'quarter',
    run: async (t) => {
      await t.settle(0.6);
      await t.begin();
      await t.down('KeyS');
      await t.steps(0.05);
      await t.up('KeyS');
      await t.steps(0.9);
    },
  },
  {
    id: 'run-walk-run',
    classId: 'mage',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      await t.down('ControlLeft');
      await t.steps(1.1);
      await t.up('ControlLeft');
      await t.steps(0.7);
    },
  },
  {
    id: 'jump-stand',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      await t.down('Space');
      await t.steps(1.6);
    },
  },
  {
    id: 'jump-run',
    classId: 'mage',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      await t.down('Space');
      await t.steps(1.4);
    },
  },
  {
    id: 'double-jump',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      await t.down('Space');
      await t.steps(0.42);
      await t.up('Space');
      await t.steps(0.04);
      await t.down('Space');
      await t.steps(1.7);
    },
  },
  evade('staff', 'evade-staff'),
  evade('longsword', 'evade-blades', 4),
  evade('bow', 'evade-bow'),
  ...FAMILIES.map((family) => attack(family, family === 'bow' || family === 'staff' || family === 'wand' ? 7 : 2.2)),
  ...FAMILIES.map(kata),
  {
    id: 'attack-running',
    classId: 'warrior',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      for (let i = 0; i < 3; i++) {
        await t.js(`__a.motion.perform('basic')`);
        await t.steps(0.42);
      }
      await t.steps(0.4);
    },
  },
  {
    id: 'cast-move',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      await t.js(`__a.motion.perform('nova')`);
      await t.steps(0.36);
      await t.down('KeyW');
      await t.steps(0.9);
    },
  },
  {
    id: 'cast-cast',
    classId: 'mage',
    view: 'quarter',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      for (const id of ['beam', 'starfall', 'nova', 'zoltraak_charged', 'purple']) {
        await t.js(`__a.motion.perform('${id}')`);
        await t.steps(id === 'purple' ? 1.2 : 0.45);
      }
      await t.steps(0.8);
    },
  },
  {
    id: 'hit-stand',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      await t.js('(() => { const p = __a.state().player.pos; __a.motion.hurt(p.x + 1, p.z - 2); })()');
      await t.steps(0.9);
    },
  },
  {
    id: 'hit-run',
    classId: 'mage',
    run: async (t) => {
      await t.down('KeyW');
      await t.settle(0.8);
      await t.begin();
      await t.js('(() => { const p = __a.state().player.pos; __a.motion.hurt(p.x + 1, p.z - 2); })()');
      await t.steps(0.9);
    },
  },
  {
    id: 'knockdown',
    classId: 'mage',
    run: async (t) => {
      await t.settle(0.4);
      await t.begin();
      await t.js('(() => { const p = __a.state().player.pos; __a.motion.hurt(p.x, p.z - 2, true); })()');
      await t.steps(3.2);
    },
  },
  // A mark leaves the hero free to turn (#178): this is running about with one, not strafing.
  {
    id: 'lock-circle',
    classId: 'warrior',
    view: 'quarter',
    run: async (t) => {
      const id = await t.js<number>(spawnAhead('sentinel', 6));
      await t.settle(0.2);
      await t.js(`__a.verbs.lock(${id})`);
      await t.settle(0.5);
      await t.begin();
      await t.down('KeyD');
      await t.steps(1.2);
      await t.up('KeyD');
      await t.down('KeyA');
      await t.steps(1.2);
      await t.up('KeyA');
      await t.down('KeyS');
      await t.steps(0.9);
      await t.down('KeyD');
      await t.steps(0.9);
      await t.up('KeyS');
      await t.down('KeyW');
      await t.steps(0.6);
      await t.up('KeyW', 'KeyD');
      await t.steps(0.6);
    },
  },
];

/**
 * What each case holds (measured 2026-12-22 plus headroom): `body` = jolt of the
 * hips and upper body outside strikes, ° per frame²; `legs` the same for the legs.
 */
const LIMIT = { body: 9, legs: 30, apart: Infinity };
const LIMITS: Record<string, Partial<typeof LIMIT>> = {
  'evade-blades': { legs: 48 },
  // The same roll the Sunblade dodge had.
  'evade-bow': { legs: 48 },
  // A held run reaches 155 cm; the split was 219. Before #235: body 34 and 11, legs 148 and 149.
  tap: { apart: 175, body: 22, legs: 110 },
  'tap-armed': { apart: 175, legs: 66 },
  // Skids from a full run now, and which foot is down when they start depends on the cases before.
  turn180: { legs: 36 },
  'lock-circle': { legs: 36 },
  // The weapon keeps its place while the chest flinches (#213), so the elbow gives instead.
  'hit-run': { body: 20 },
  // Up out of Nova's crouch into a full run: the planted foot is let go late or early by where the idle stood (24 to 47).
  'cast-move': { legs: 48 },
  knockdown: { body: 20 },
  'cast-cast': { body: 17 },
  'attack-staff': { body: 18 },
  'kata-staff': { body: 18 },
  'attack-katana': { body: 14 },
  'kata-katana': { body: 14 },
  'attack-longsword': { body: 14 },
  'kata-longsword': { body: 14 },
  // The longsword again (#99): the arms come home from a chest that turned, as in attack-longsword.
  'attack-running': { body: 14 },
  'attack-twinblades': { body: 14 },
  'kata-twinblades': { body: 14 },
  'attack-greataxe': { body: 14 },
  'kata-greataxe': { body: 14 },
  'attack-spear': { body: 14 },
  'kata-spear': { body: 14 },
  // The arms are thrown into a skill's wind-up as in the first blade skills (Sunder 24, Oath's Answer 78 by this measure).
  'skills-spear': { body: 60 },
  'skills-twinblades': { body: 70 },
  'skills-greataxe': { body: 60 },
  'skills-katana': { body: 60 },
};

/** The quickest basic windup when the limits were set (#86): kept, so retiming a weapon can't move what is judged. */
const BASIC_WINDUP = 0.09;

const windupOf = (id: string): number => {
  if (id === 'basic') return BASIC_WINDUP;
  return (ACTION_ANIMS as Record<string, { windup: number }>)[id]?.windup ?? Infinity;
};

const label = (text: string, width: number): Buffer =>
  Buffer.from(`<svg width="${width}" height="20"><rect width="100%" height="100%" fill="#17302f"/><text x="6" y="14" font-family="sans-serif" font-size="12" fill="#f3e3bd">${text}</text></svg>`);

async function strip(tiles: Buffer[], name: string): Promise<void> {
  const cols = Math.min(12, tiles.length);
  const w = 130;
  const h = 147;
  const rows = Math.ceil(tiles.length / cols);
  const small = await Promise.all(tiles.map((tile) => sharp(tile).resize(w, h).toBuffer()));
  await sharp({ create: { width: cols * w, height: rows * h + 20, channels: 3, background: '#17302f' } })
    .composite([{ input: label(`${name} · every ${CLIPS ? 2 : EVERY} frames at ${HZ} Hz`, cols * w), left: 0, top: 0 }, ...small.map((input, i) => ({ input, left: (i % cols) * w, top: 20 + Math.floor(i / cols) * h }))])
    .jpeg({ quality: 76, mozjpeg: true })
    .toFile(join(OUT, `${name}.jpg`));
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const url = process.env.MOTION_URL ?? process.env.SMOKE_URL;
  const preview = url ? null : await startPreview(Number(process.env.MOTION_PORT ?? 4320));
  const browser = await launchChromium(false);
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errors = captureErrors(page);
  const summary: Record<string, CaseMetrics> = {};
  try {
    await openGame(page, url ?? preview!.url, 'play=1&training=1&seed=5&debug=1&mute=1&quality=low');
    await waitForPlaying(page, { timeout: 120_000 });
    await debug(page, '(__a.setHudOpacity(0), 0)');
    if (STRIPS || CLIPS) await page.addStyleTag({ content: 'body > *:not(#game-root){display:none!important}' });
    let current: ClassId | null = null;
    for (const c of CASES) {
      if (ONLY.length && !ONLY.includes(c.id)) continue;
      if (c.classId !== current) {
        await debug(page, `(async () => { __a.resume(); __a.start({ training: true, classId: '${c.classId}' }); })()`);
        await waitForPlaying(page, { timeout: 120_000 });
        await debug(page, `(async () => { for (const k of ['noCooldowns', 'infiniteFocus', 'godMode', 'freezeDummies']) __a.training.toggle(k, true); __a.training.clear(); __a.pause(); })()`);
        current = c.classId;
      }
      const take = new Take(page, c.view ?? 'side');
      await debug(page, `(async () => { __a.verbs.unlock(); __a.training.clear(); __a.clearCamera(); __a.training.toggle('noCooldowns', true); __a.teleport(0, 30); await __a.step(60, { render: false }); })()`);
      await c.run(take);
      const samples = await debug<MotionSample[]>(page, '__a.motion.take()');
      await take.releaseAll();
      await take.settle(1.4);
      const m = analyse(samples, windupOf);
      summary[c.id] = m;
      writeFileSync(join(OUT, `${TAG}-${c.id}.json`), JSON.stringify(samples));
      if (STRIPS) await strip(take.tiles, `${TAG}-${c.id}`);
      if (CLIPS) {
        // Resize before joining: a resize of the joined image keeps one frame only.
        const frames = await Promise.all(take.tiles.map((tile) => sharp(tile).resize(240).png().toBuffer()));
        await sharp(frames, { join: { animated: true } })
          .webp({ quality: 42, delay: 33, loop: 0 })
          .toFile(join(OUT, `${TAG}-${c.id}.webp`));
      }
      console.log(
        `${c.id.padEnd(16)} body ${m.jolt.toFixed(1).padStart(5)} (pops ${String(m.pops).padStart(2)}) · legs ${m.legs.toFixed(1).padStart(5)} · mean ${m.joltMean.toFixed(2).padStart(5)} · strike ${m.strike.toFixed(1).padStart(5)} · head ${m.head.toFixed(2)} m/s · slide ${m.slide.toFixed(1)} cm (mean ${m.slideMean.toFixed(1)}) · apart ${m.apart.toFixed(0)} cm · ${m.joltAt} · ${m.legsAt}`,
      );
    }
    if (HZ === 60) {
      for (const [id, m] of Object.entries(summary)) {
        const limit = { ...LIMIT, ...LIMITS[id] };
        const over: string[] = [];
        if (m.jolt > limit.body) over.push(`body ${m.jolt.toFixed(1)} > ${limit.body} (${m.joltAt})`);
        if (m.legs > limit.legs) over.push(`legs ${m.legs.toFixed(1)} > ${limit.legs} (${m.legsAt})`);
        if (m.apart > limit.apart) over.push(`feet ${m.apart.toFixed(0)} cm apart > ${limit.apart}`);
        if (over.length) {
          console.log(`FAIL ${id}: ${over.join(', ')}`);
          process.exitCode = 1;
        }
      }
    }
    writeFileSync(join(OUT, `${TAG}-summary.json`), JSON.stringify(summary, null, 2));
    console.log(`motion: ${Object.keys(summary).length} cases, a pop is a jolt over ${POP}°/frame² → ${OUT}/${TAG}-summary.json`);
    if (errors.length) {
      console.log(`console errors: ${errors.join(' | ')}`);
      process.exitCode = 1;
    }
  } finally {
    await closeBrowser(browser);
    await preview?.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
