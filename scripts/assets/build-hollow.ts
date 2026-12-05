/**
 * Hollow roster assets (#14): KayKit Character Pack Skeletons (CC0) →
 * public/assets/models/hollow/.
 *
 *   git clone --depth 1 https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0 \
 *     .cache/assets-src/kaykit-skeletons/repo
 *   npx tsx scripts/assets/build-hollow.ts
 *
 * Every character shares one 41-joint rig, so the meshes ship without clips
 * and one `anims.glb` (the Minion with the clips the AI uses) drives them all.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';

const SRC = '.cache/assets-src/kaykit-skeletons/repo/addons/kaykit_character_pack_skeletons';
const OUT = 'public/assets/models/hollow';

/** Clip prefixes kept in anims.glb (prefix match in optimize.ts). */
export const HOLLOW_CLIPS = [
  'Idle',
  'Unarmed_Idle',
  '2H_Melee_Idle',
  'Walking_A',
  'Walking_D_Skeletons',
  'Running_A',
  'Running_B',
  'Running_Strafe_Left',
  'Running_Strafe_Right',
  'Walking_Backwards',
  '1H_Melee_Attack_Chop',
  '1H_Melee_Attack_Slice_Diagonal',
  '2H_Melee_Attack_Chop',
  '2H_Melee_Attack_Spin',
  '2H_Ranged_Aiming',
  '2H_Ranged_Shoot',
  'Hit_A',
  'Hit_B',
  'Death_A',
  'Death_B',
  'Death_C_Skeletons',
  'Spawn_Ground_Skeletons',
  'Skeletons_Awaken_Standing',
  'Spellcast_Summon',
  'Taunt',
  'Jump_Idle',
  'Lie_StandUp',
  'Dodge_Backward',
];

const jobs: Array<[string, string, string[]]> = [
  [`${SRC}/Characters/gltf/Skeleton_Minion.glb`, `${OUT}/husk.glb`, ['--keep-anims', '__none__', '--texture-size', '256']],
  [`${SRC}/Characters/gltf/Skeleton_Rogue.glb`, `${OUT}/archer.glb`, ['--keep-anims', '__none__', '--texture-size', '256']],
  [`${SRC}/Characters/gltf/Skeleton_Warrior.glb`, `${OUT}/warden.glb`, ['--keep-anims', '__none__', '--texture-size', '256']],
  [`${SRC}/Characters/gltf/Skeleton_Minion.glb`, `${OUT}/anims.glb`, ['--keep-anims', HOLLOW_CLIPS.join(','), '--texture-size', '16']],
  [`${SRC}/Assets/gltf/Skeleton_Blade.gltf`, `${OUT}/blade.glb`, ['--texture-size', '256']],
  [`${SRC}/Assets/gltf/Skeleton_Axe.gltf`, `${OUT}/axe.glb`, ['--texture-size', '256']],
  [`${SRC}/Assets/gltf/Skeleton_Crossbow.gltf`, `${OUT}/crossbow.glb`, ['--texture-size', '256']],
  [`${SRC}/Assets/gltf/Skeleton_Shield_Large_A.gltf`, `${OUT}/shield.glb`, ['--texture-size', '256']],
];

mkdirSync(OUT, { recursive: true });
let total = 0;
for (const [src, dst, args] of jobs) {
  execFileSync('npx', ['tsx', 'scripts/assets/optimize.ts', src, dst, ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  const size = statSync(dst).size;
  total += size;
  console.log(`${dst.padEnd(44)} ${(size / 1024).toFixed(0).padStart(5)} KB`);
}
console.log(`hollow: ${(total / 1024).toFixed(0)} KB`);
