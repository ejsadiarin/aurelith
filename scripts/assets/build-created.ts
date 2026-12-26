/**
 * The parts of every hero a player can make (#155): npx tsx scripts/assets/build-created.ts <her sheets> <his sheets> [name part…]
 * → public/assets/models/vrm/created/<her|him>-{face-<ears>, hair-<style>-<ears>, body-<outfit>}.vrm. The game joins one of each (src/visuals/vrm/join.ts).
 * Three builds side by side; all 36 take about three minutes. Names after the sheets (`him-hair`, `her-body-mage`) build only those.
 */
import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { HAIRS, OUTFITS, partFiles, RACES } from '../../src/game/looks';

const run = promisify(execFile);
const [hers, his, ...only] = process.argv.slice(2);
const env = { ...process.env, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' };
mkdirSync('.cache/created', { recursive: true });
mkdirSync('public/assets/models/vrm/created', { recursive: true });

interface Job { name: string; gender: 'female' | 'male'; args: string[] }
const jobs = new Map<string, Job>();
for (const gender of ['female', 'male'] as const) {
  for (const race of RACES) {
    for (const hair of Object.keys(HAIRS[gender])) {
      for (const outfit of [null, ...OUTFITS]) {
        const [face, head, body] = partFiles({ gender, race, hair, outfit });
        const ears = race === 'elf' ? 'elf' : 'round';
        const plain = Object.keys(HAIRS[gender])[0];
        // His with the hair that throws no shade: a fringe's shade is painted on the skin, and this one face goes under every hairstyle.
        jobs.set(face, { name: face, gender, args: ['--hair', gender === 'male' ? 'buzz' : plain, '--ears', ears, '--part', 'face'] });
        jobs.set(head, { name: head, gender, args: ['--hair', hair, '--ears', ears, '--part', 'hair'] });
        jobs.set(body, { name: body, gender, args: ['--hair', plain, '--ears', 'round', ...(outfit ? ['--wear', outfit] : []), '--part', 'body'] });
      }
    }
  }
}
const queue = [...jobs.values()].filter((j) => !only.length || only.some((o) => j.name.startsWith(o)));
let failed = 0;
await Promise.all([0, 1, 2].map(async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const file = `.cache/created/${job.name}.vrm`;
    try {
      await run('python3', ['-W', 'ignore', `assets-src/characters/${job.gender === 'female' ? 'seraphine' : 'elian'}.py`, job.gender === 'female' ? hers : his, file, '--base', ...job.args], { env, maxBuffer: 1 << 24 });
      const { stdout } = await run('./node_modules/.bin/tsx', ['scripts/assets/pack-painted.ts', file, `created/${job.name}`], { env });
      console.log(stdout.trim().split('\n').pop());
    } catch (error) {
      failed += 1;
      console.log(`${job.name} FAILED`, String((error as { stderr?: string }).stderr ?? error).slice(-600));
    }
  }
}));
process.exit(failed ? 1 : 0);
