/**
 * The world's set-pieces: Blender (assets-src/blender/world/export_places.py)
 * → raw GLB → quantized, meshopt-packed public/assets/world/places.glb.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const RAW = resolve('.cache/assets-src/blender/places.glb');
const OUT = 'public/assets/world/places.glb';
mkdirSync('.cache/assets-src/blender', { recursive: true });
const log = execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/export_places.py', '--', RAW], { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
console.log(log.split('\n').filter((l) => /^\S+ +\d+$|triangles/.test(l)).join('\n'));
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', RAW, OUT], { stdio: 'inherit' });
// The Fallen Halo's cove (#153).
const COVE = resolve('.cache/assets-src/blender/cove.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/cove.py', '--', COVE], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', COVE, 'public/assets/world/cove.glb'], { stdio: 'inherit' });
// The Sunbearer on the horizon (#232).
const BEARER = resolve('.cache/assets-src/blender/bearer.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/bearer.py', '--', BEARER], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', BEARER, 'public/assets/world/bearer.glb'], { stdio: 'inherit' });
// The Hollow Court (#152).
const COURT = resolve('.cache/assets-src/blender/court.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/court.py', '--', COURT], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', COURT, 'public/assets/world/court.glb'], { stdio: 'inherit' });
// Highbell (#239).
const HIGHBELL = resolve('.cache/assets-src/blender/highbell.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/highbell.py', '--', HIGHBELL], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', HIGHBELL, 'public/assets/world/highbell.glb'], { stdio: 'inherit' });
// Caldrath's houses and streets (#265).
const CALDRATH = resolve('.cache/assets-src/blender/caldrath.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/caldrath.py', '--', CALDRATH], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', CALDRATH, 'public/assets/world/caldrath.glb'], { stdio: 'inherit' });
// Its royal castle and what grows on the hill; then the hall inside it, a file of its own (#282).
for (const part of ['castle', 'hall']) {
  const raw = resolve(`.cache/assets-src/blender/caldrath-${part}.glb`);
  execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', `assets-src/blender/world/caldrath_${part}.py`, '--', raw], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', raw, `public/assets/world/caldrath-${part}.glb`], { stdio: 'inherit' });
}
// The rooms behind Caldrath's doors (#286); their numbers go to the game with them.
const ROOMS = resolve('.cache/assets-src/blender/caldrath-rooms.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/caldrath_rooms.py', '--', ROOMS, 'src/world/kingdom/rooms.json'], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', ROOMS, 'public/assets/world/caldrath-rooms.glb'], { stdio: 'inherit' });
// The house one can walk into (#236).
const HOME = resolve('.cache/assets-src/blender/home.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/home.py', '--', HOME], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', HOME, 'public/assets/world/home.glb'], { stdio: 'inherit' });
// Emberwick's houses, the same way.
const HOUSES = resolve('.cache/assets-src/blender/village.glb');
execFileSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '-P', 'assets-src/blender/world/export_village.py', '--', HOUSES], { stdio: ['ignore', 'ignore', 'inherit'] });
execFileSync(process.execPath, ['--import', 'tsx', 'scripts/assets/optimize.ts', HOUSES, 'public/assets/world/village.glb'], { stdio: 'inherit' });
console.log(`places.glb ${(statSync(OUT).size / 1024).toFixed(0)} KB`);
