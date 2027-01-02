/**
 * Which gates a change needs (`npm run gates`). Pure: `selectGates(files)` maps
 * changed paths to checks; `scripts/gates.ts` runs them.
 *
 * Tiers:
 *  - docs / markdown / shots only → lint + build + unit tests, no browser.
 *  - anything else → the same + smoke, plus every check whose
 *    triggers match a changed path (a check's own script always triggers it).
 *  - the game core (the mixin chain's shared layers) → the gameplay set.
 *  - build infrastructure (deps, Vite/TS config, the harness, boot) → all.
 * `--all` runs everything; do that once per wave and before a release.
 */

export interface Gate {
  id: string;
  /** npm script name. */
  script: string;
  /** Path prefixes (or exact paths) that make this gate necessary. */
  triggers: readonly string[];
  /** Needs a browser (gets the shared preview through SMOKE_URL). */
  browser: boolean;
  /** Safe to run beside other parallel gates: no fps or timing assertions, and one game window only. */
  parallel?: boolean;
  /** Extra environment for the child process. */
  env?: Readonly<Record<string, string>>;
}

/** Cheap first; `perf` last. The order is the run order. */
export const GATES: readonly Gate[] = [
  // #297: no `any`, no forgotten `await`. Seconds, so it comes first.
  { id: 'lint', script: 'lint', triggers: [], browser: false },
  { id: 'build', script: 'build', triggers: [], browser: false },
  { id: 'test', script: 'test', triggers: [], browser: false },
  // The GPU route (`launchChromium`: WSLg on the Windows box, headless ANGLE GL-EGL
  // on native Linux); the software-GL default takes ~20 min under WSL.
  // It opens several game windows of 2 GB each, as `hudEditor` does: beside another check that has filled the laptop's memory twice.
  { id: 'smoke', script: 'smoke', triggers: [], browser: true, env: { SMOKE_GPU: '1' } },
  { id: 'hud', script: 'hud:metrics', triggers: ['src/ui/', 'src/style.css', 'index.html'], browser: true, parallel: true },
  {
    // #151: every HUD part resized with the real mouse at three screen sizes, and kept.
    id: 'hudEditor',
    script: 'hud:editor',
    triggers: ['src/ui/HudEditor.ts', 'src/ui/hud.css', 'src/ui/anime.css', 'src/ui/relic.css', 'src/ui/SettingsSheet.ts', 'src/core/settings.ts', 'src/core/SettingsLayer.ts', 'index.html'],
    browser: true,
  },
  {
    // #255: every dash ends where its arrow says, through lanterns and fences, not through houses.
    id: 'dash',
    script: 'dash:check',
    triggers: ['src/core/SkillShots.ts', 'src/core/BladeArts.ts', 'src/core/PathArts.ts', 'src/core/PlayerController.ts', 'src/physics/Physics.ts', 'src/combat/lastStep.ts', 'src/combat/blades.ts', 'src/combat/families.ts', 'src/game/aimShapes.ts', 'src/visuals/AimPreview.ts', 'src/world/Destruction.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #236: the market sells, buys and trades with real clicks; shells and mooncaps are picked up; the purse is saved.
    id: 'market',
    script: 'market:check',
    triggers: ['src/game/market.ts', 'src/game/inventory.ts', 'src/ui/Shop.ts', 'src/ui/shop.css', 'src/world/finds.ts', 'src/world/town.ts', 'src/world/village/Lastlight.ts', 'src/core/EncounterDirector.ts', 'scripts/market-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #137: the world map opens and closes, marks the hero right at five places and never hitches.
    id: 'map',
    script: 'map:check',
    triggers: ['src/ui/map/', 'src/ui/UI.ts', 'src/world/atlas.ts', 'src/world/plan.json', 'src/world/regions.ts', 'src/world/court.ts', 'src/world/village/Emberwick.ts', 'src/world/Crags.ts', 'src/core/bindings.ts', 'index.html'],
    browser: true,
    parallel: true,
  },
  {
    // #265: the kingdom's page of the map: tab, edge sign, mark, pin.
    id: 'mapKingdom',
    script: 'map-kingdom:check',
    triggers: ['src/ui/map/', 'src/ui/Minimap.ts', 'src/game/travel.ts', 'src/world/atlas.ts', 'src/world/kingdom/plan.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #152: the boss's arrival, dusk and fall; the weapon stage.
    id: 'legend',
    script: 'legend:check',
    triggers: ['src/core/BossPresence.ts', 'src/world/court.ts', 'src/world/anime/CourtScene.ts', 'src/visuals/boss/', 'src/game/ai/warden.ts', 'public/assets/world/court.glb', 'src/ui/WeaponStage.ts', 'src/ui/relic.css', 'src/core/EncounterDirector.ts', 'public/assets/models/weapons/', 'index.html'],
    browser: true,
    parallel: true,
  },
  {
    id: 'audio',
    script: 'audio:check',
    triggers: ['src/audio/', 'src/core/AudioBridge.ts', 'public/assets/audio/'],
    browser: true,
    parallel: true,
  },
  {
    id: 'sound',
    script: 'sound:check',
    triggers: ['src/audio/Soundscape.ts', 'src/audio/Audio.ts', 'src/world/anime/moods.ts'],
    browser: true,
    parallel: true,
  },
  {
    id: 'input',
    script: 'input:check',
    triggers: ['src/core/KeyboardCapture.ts', 'src/core/InputController.ts', 'src/core/bindings.ts', 'index.html'],
    browser: true,
    // Headed WSLg windows take focus from whoever is using the machine, so this stays
    // headless (GPU on native Linux; software under WSL, where its boot times out
    // beside other checks): run alone.
    env: { AURELITH_GPU: 'headless' },
  },
  {
    // Animals: they live, flee and come back, and nothing in the game can touch them.
    id: 'creatures',
    script: 'creature:check',
    triggers: ['src/world/creatures/', 'scripts/assets/build-creatures.ts', 'scripts/assets/groom.ts', 'scripts/assets/heads.ts', 'scripts/assets/locks.ts', 'public/assets/models/creatures/'],
    browser: true,
  },
  {
    // Taming: fed with real keys, they follow, go home, and are there after a reload.
    id: 'tame',
    script: 'tame:check',
    triggers: ['src/core/CompanionKeeper.ts', 'src/game/companions.ts', 'src/world/creatures/', 'scripts/tame-check.ts'],
    browser: true,
  },
  {
    // The open world heals: scars for the eye, trees that grow back, houses that stand.
    id: 'heal',
    script: 'heal:check',
    triggers: ['src/world/terrain/Scars.ts', 'src/world/Destruction.ts', 'src/world/scatter/ScatterField.ts', 'src/destruction/SliceField.ts', 'src/world/VoxelTerrain.ts'],
    browser: true,
    parallel: true,
  },
  {
    id: 'inventory',
    script: 'inventory:check',
    triggers: ['src/game/inventory.ts', 'src/ui/Backpack.ts', 'src/visuals/GroundLoot.ts', 'src/game/Pilgrim.ts', 'src/core/EncounterDirector.ts', 'src/core/bindings.ts', 'index.html'],
    browser: true,
    parallel: true,
  },
  {
    // #80: no classes — gear decides what can be used.
    id: 'builds',
    script: 'builds:check',
    triggers: ['src/game/builds.ts', 'src/game/Pilgrim.ts', 'src/game/content.ts', 'src/game/inventory.ts', 'src/game/loadout.ts', 'src/core/EncounterDirector.ts', 'src/ui/UI.ts'],
    browser: true,
    parallel: true,
  },
  {
    id: 'arts',
    script: 'arts:check',
    triggers: ['src/core/AnimeArts.ts', 'src/combat/BlackCorona.ts', 'src/combat/hundredfold.ts', 'src/game/loadout.ts', 'src/game/skills.ts', 'src/game/content.ts'],
    browser: true,
  },
  {
    // #112, #113: every playstyle with the real keys, and the combinations that must pay.
    id: 'styles',
    script: 'styles:check',
    triggers: ['src/training/presets.ts', 'src/combat/families.ts', 'src/combat/hands.ts', 'src/core/PathArts.ts', 'src/core/HandArts.ts', 'src/core/FireArts.ts', 'src/core/StormArts.ts', 'src/game/loadout.ts', 'src/game/builds.ts'],
    browser: true,
  },
  {
    // #82: duels: damage both ways, guards, the summary, nothing left behind, every style on the field.
    id: 'rivals',
    script: 'rivals:check',
    triggers: ['src/core/DuelBody.ts', 'src/core/CleaveArts.ts', 'src/combat/cleave.ts', 'src/core/DuelMode.ts', 'src/core/RivalFighter.ts', 'src/core/facade.ts', 'src/game/fighter.ts', 'src/game/duel.ts', 'src/game/ai/rival.ts', 'src/ui/DuelHud.ts', 'src/ui/duel.css', 'src/training/presets.ts', 'src/combat/elements/ElementSystem.ts', 'scripts/lib/rivalPilots.ts'],
    browser: true,
  },
  {
    // Every combo of every playstyle against somebody who stands, walks and evades.
    id: 'combos',
    script: 'combos:check',
    triggers: ['src/training/combos.ts', 'src/training/presets.ts', 'src/game/fighter.ts', 'src/combat/pace.ts', 'scripts/combos-check.ts'],
    browser: true,
  },
  {
    // Zoltraak's kit: stacks, volleys, runes and Convergence with the real keys.
    id: 'arcane',
    script: 'arcane:check',
    triggers: ['src/core/ArcaneArts.ts', 'src/combat/arcane.ts', 'src/core/SkillShots.ts', 'src/game/Pilgrim.ts'],
    browser: true,
  },
  {
    // Lodestone hung, sent off, taken away and set down again; Recoil's fan; the bar's hovers.
    id: 'defence',
    script: 'defence:check',
    triggers: ['src/core/WardArts.ts', 'src/core/GuardArts.ts', 'src/core/PathArts.ts', 'src/combat/wards.ts', 'src/combat/guards.ts', 'src/visuals/anim/Dizzy.ts', 'src/combat/elements/StatusChips.ts'],
    browser: true,
  },
  {
    // #231: with the rule on, no skill marks the Training Grounds.
    id: 'solid',
    script: 'solid:check',
    triggers: ['src/world/World.ts', 'src/world/Destruction.ts', 'src/training/TrainingDirector.ts'],
    browser: true,
  },
  {
    id: 'hands',
    script: 'hands:check',
    triggers: ['src/core/HandArts.ts', 'src/combat/hands.ts', 'src/visuals/vfx/arts/handArts.ts', 'src/core/SkillShots.ts', 'src/game/Pilgrim.ts'],
    browser: true,
  },
  {
    // #178: skills go to the cursor, a mark turns no camera, dashes earn their next.
    id: 'mark',
    script: 'mark:check',
    triggers: ['src/core/ActionVerbs.ts', 'src/core/InputController.ts', 'src/core/CameraDirector.ts', 'src/core/BladeArts.ts', 'src/core/CombatAbilities.ts', 'src/combat/lastStep.ts', 'src/core/SkillShots.ts'],
    browser: true,
  },
  {
    // #83: the katana's and longsword's own skills, their counters and the weapon lock.
    id: 'blades',
    script: 'blades:check',
    triggers: ['src/core/BladeArts.ts', 'src/core/SpearArts.ts', 'src/core/TwinArts.ts', 'src/core/EdgeArts.ts', 'src/combat/families.ts', 'src/visuals/vfx/arts/familyArts.ts', 'src/core/StoneArts.ts', 'src/combat/stone.ts', 'src/visuals/vfx/arts/stoneArts.ts', 'src/core/GuardArts.ts', 'src/combat/guards.ts', 'src/visuals/vfx/arts/guardArts.ts', 'src/combat/blades.ts', 'src/combat/bladeSwings.ts', 'src/visuals/vfx/arts/bladeArts.ts', 'src/visuals/vfx/matter/Flakes.ts', 'src/game/loadout.ts', 'src/game/builds.ts', 'src/core/PlayerController.ts', 'src/core/ActionVerbs.ts'],
    browser: true,
  },
  {
    // #218: the bow's skills, their counters, arrows that stand and come home.
    id: 'bow',
    script: 'bow:check',
    triggers: ['src/core/BowArts.ts', 'src/combat/bow.ts', 'src/combat/bowSwings.ts', 'src/visuals/vfx/arts/bowArts.ts', 'src/visuals/vfx/arts/arrowArts.ts', 'src/visuals/vfx/Arrows.ts', 'src/core/PathArts.ts'],
    browser: true,
  },
  {
    id: 'ultimate',
    script: 'ultimate:check',
    triggers: ['src/core/ControlArts.ts', 'src/core/UltimateArts.ts', 'src/core/CleaveArts.ts', 'src/core/CleaveDrawer.ts', 'src/combat/cleave.ts', 'src/ui/CleaveInk.ts', 'src/combat/resonance.ts', 'src/combat/beamClash.ts', 'src/game/loadout.ts', 'src/game/content.ts', 'src/core/AnimeArts.ts'],
    browser: true,
  },
  {
    id: 'combat',
    script: 'combat:check',
    triggers: ['src/core/ActionVerbs.ts', 'src/core/AttackMove.ts', 'src/core/GuardArts.ts', 'src/core/WardArts.ts', 'src/visuals/vfx/WardLight.ts', 'src/visuals/vfx/arts/wardArts.ts', 'src/visuals/vfx/arts/guardArts.ts', 'src/visuals/vfx/HexLight.ts', 'src/visuals/vfx/SignLight.ts', 'src/combat/', 'src/core/ChargeController.ts', 'src/core/CleaveDrawer.ts', 'src/game/Dummy.ts', 'src/training/', 'src/core/TrainingMode.ts'],
    browser: true,
  },
  {
    // #77: statuses, reactions, surfaces, raised cover, skill against skill.
    id: 'elements',
    script: 'elements:check',
    triggers: ['src/combat/elements/', 'src/core/TempestArts.ts', 'src/combat/tempest.ts', 'src/visuals/vfx/arts/tempestArts.ts', 'src/core/StoneArts.ts', 'src/core/WaterArts.ts', 'src/combat/waters.ts', 'src/visuals/vfx/arts/tideArts.ts', 'src/combat/frost.ts', 'src/visuals/vfx/arts/frostArts.ts', 'src/combat/stone.ts', 'src/visuals/vfx/arts/stoneArts.ts', 'src/core/ElementalCombat.ts', 'src/core/CombatAbilities.ts', 'src/core/TidalStance.ts', 'src/core/AnimeArts.ts', 'src/core/ControlArts.ts', 'src/core/UltimateArts.ts', 'src/game/Enemies.ts', 'src/game/ai/', 'src/destruction/SliceField.ts'],
    browser: true,
  },
  {
    id: 'aim',
    script: 'aim:check',
    triggers: ['src/core/SkillShots.ts', 'src/game/aimShapes.ts', 'src/core/AttackMove.ts', 'src/core/InputController.ts', 'src/visuals/AimPreview.ts', 'src/core/bindings.ts'],
    browser: true,
  },
  {
    id: 'loco',
    script: 'loco:metrics',
    triggers: ['public/assets/models/vrm/', 'src/core/PlayerController.ts', 'src/game/Locomotion.ts', 'src/visuals/hero/', 'src/core/CameraDirector.ts', 'src/game/Flight.ts'],
    browser: true,
  },
  {
    // #244, #246: the left click outside a fight, the locked view, right click on an enemy.
    id: 'hand',
    script: 'hand:check',
    triggers: ['public/assets/models/vrm/', 'src/core/InputController.ts', 'src/core/ActionVerbs.ts', 'src/core/CameraDirector.ts', 'src/core/EncounterDirector.ts', 'src/core/Dialogue.ts'],
    browser: true,
  },
  {
    // #266: Caldrath's people: the market is full, one talks, whoever walks stops before the hero.
    id: 'people',
    script: 'people:check',
    triggers: ['src/world/kingdom/', 'src/visuals/hollow/', 'public/assets/models/enemies/', 'src/core/Dialogue.ts', 'src/core/EncounterDirector.ts', 'public/assets/models/vrm/king.vrm', 'public/assets/models/weapons/kingsword.glb'],
    browser: true,
    parallel: true,
  },
  {
    // #281: answers in every talk, by key and mouse; the king turns before he says something grave.
    id: 'talk',
    script: 'talk:check',
    triggers: ['src/world/kingdom/king.ts', 'src/world/kingdom/kingMemory.ts', 'src/world/kingdom/kingShade.ts', 'src/world/kingdom/kingTalk.ts', 'src/world/kingdom/kingTopics.ts', 'src/world/kingdom/kingTurn.ts', 'src/world/kingdom/KingBody.ts', 'src/world/kingdom/WhiteFlame.ts', 'src/world/kingdom/hall.ts', 'public/assets/world/caldrath-hall.glb', 'src/world/kingdom/chatter.ts', 'src/world/kingdom/voices.ts', 'src/world/kingdom/topics/', 'src/world/kingdom/roomVoices.ts', 'src/world/kingdom/sebastianTalk.ts', 'src/game/talk.ts', 'src/ui/TalkPanel.ts', 'src/ui/talk.css', 'src/core/Dialogue.ts', 'src/core/InputController.ts', 'src/core/EncounterDirector.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #286: in and out of the tavern, the café and a shop: sits, orders, talks to the keeper, the camera under the roof.
    id: 'homes',
    script: 'homes:check',
    triggers: ['src/world/kingdom/rooms.ts', 'src/world/kingdom/rooms.json', 'src/world/kingdom/RoomScene.ts', 'src/world/kingdom/roomLook.ts', 'src/world/kingdom/armourStand.ts', 'src/visuals/armour/armourLook.ts', 'src/world/anime/fires.ts', 'src/world/kingdom/cutting.ts', 'src/world/kingdom/lodgers.ts', 'src/world/kingdom/roomVoices.ts', 'src/world/kingdom/Crowd.ts', 'src/visuals/hollow/roomClips.ts', 'src/world/anime/shelter.ts', 'src/core/CameraDirector.ts', 'src/core/EncounterDirector.ts', 'public/assets/world/caldrath-rooms.glb', 'scripts/homes-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #295: armour bought at the smith's, worn, without helmet, under clothes, after a reload, on Elian and created heroes.
    id: 'armour',
    script: 'armour:check',
    triggers: ['src/visuals/armour/', 'src/game/suits.ts', 'src/game/market.ts', 'src/game/stores.ts', 'src/ui/Shop.ts', 'src/visuals/Mage.ts', 'src/visuals/vrm/VrmHeroRig.ts', 'public/assets/models/armour/', 'assets-src/blender/armour/', 'scripts/armour-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #285: the smith at his anvil: the hammer lands on the steel, talk and wares side by side, a gift leaves the bag and is saved.
    id: 'smith',
    script: 'smith:check',
    triggers: ['src/world/kingdom/rooms.json', 'public/assets/world/caldrath-rooms.glb', 'src/world/kingdom/SmithBody.ts', 'src/world/kingdom/smithWork.ts', 'src/world/kingdom/smithTalk.ts', 'src/world/kingdom/smithTopics.ts', 'src/world/kingdom/smithTools.ts', 'src/world/kingdom/plan.ts', 'src/game/friends.ts', 'src/game/talk.ts', 'src/core/Dialogue.ts', 'src/core/EncounterDirector.ts', 'public/assets/models/vrm/smith.vrm', 'scripts/smith-check.ts', 'scripts/lib/smithy.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #284: sitting on benches and at the café, a meal, the shelves of smith, baker and fruit stall.
    id: 'seats',
    script: 'seats:check',
    triggers: ['src/world/kingdom/seats.ts', 'src/world/kingdom/seats.json', 'src/world/kingdom/plan.ts', 'src/game/stores.ts', 'src/ui/Shop.ts', 'src/core/EncounterDirector.ts', 'scripts/seats-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #265: the white dragon greets and follows the hero.
    id: 'dragon',
    script: 'dragon:check',
    triggers: ['src/world/kingdom/WhiteDragon.ts', 'src/world/kingdom/DragonBody.ts', 'src/world/kingdom/CourtShield.ts', 'src/world/kingdom/RoyalHall.ts', 'src/world/kingdom/hall.ts', 'src/world/kingdom/KingBody.ts', 'public/assets/world/caldrath-hall.glb', 'public/assets/world/caldrath-castle.glb', 'scripts/dragon-watch.ts'],
    browser: true,
    parallel: true,
    env: { NOFILM: '1' },
  },
  {
    // #305, #306: the crosshair of the Training Grounds aims, comes, goes and gives the mouse back; the tuning hub's dials.
    id: 'crosshair',
    script: 'crosshair:check',
    triggers: ['src/core/CrosshairMode.ts', 'src/game/crosshair.ts', 'src/core/TrainingMode.ts', 'src/core/InputController.ts', 'src/core/CameraDirector.ts', 'src/core/ActionVerbs.ts', 'src/core/KeyboardCapture.ts', 'src/training/dials.ts', 'src/training/TuningPanel.ts', 'src/combat/feel.ts', 'src/ui/tuning.css', 'scripts/crosshair-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #68: pitch, zoom to the face, walls, close-ups that ease back for a fight.
    id: 'camera',
    script: 'camera:check',
    triggers: ['src/core/CameraDirector.ts', 'src/core/cameraRig.ts', 'src/core/cameraMath.ts', 'src/core/InputController.ts'],
    browser: true,
  },
  {
    // #75: the VRM heroes behind ?rig=vrm, their fallback and their contact sheets.
    id: 'vrm',
    script: 'vrm:check',
    triggers: ['src/visuals/vrm/', 'src/visuals/Mage.ts', 'src/visuals/hero/', 'src/visuals/Afterimages.ts', 'src/assets/', 'src/combat/abilityAnims.ts', 'src/combat/swings.ts', 'public/assets/models/vrm/', 'public/assets/models/hero/', 'public/assets/models/weapons/'],
    browser: true,
    },
    {
    // #287: no knee swings out when a run ends.
    id: 'knees',
    script: 'knees:check',
    triggers: ['src/visuals/hero/FootIk.ts', 'src/visuals/hero/SlopeGait.ts', 'src/visuals/hero/AnimGraph.ts', 'src/visuals/hero/GaitLayer.ts', 'scripts/knees-check.ts'],
    browser: true,
  },
  {
    // #289, #290: the movable stats window, the events of the world by hand, and the relic that flies.
    id: 'panel',
    script: 'panel:check',
    triggers: ['src/ui/PerfHud.ts', 'src/core/worldEvents.ts', 'src/game/travel.ts', 'src/world/kingdom/KingBody.ts', 'src/world/kingdom/WhiteDragon.ts', 'src/world/weather.ts', 'scripts/panel-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #213: nothing held goes through the body or turns in the hand, on the run and round it.
    id: 'run',
    script: 'run:check',
    triggers: ['public/assets/models/vrm/', 'src/visuals/hero/', 'src/visuals/anim/', 'src/visuals/vrm/', 'src/game/Locomotion.ts', 'src/game/ride.ts', 'public/assets/models/hero/', 'scripts/run-check.ts'],
    browser: true,
    parallel: true,
  },
  {
    // #76: pops, foot slides and facing over 29 movement and combat cases.
    id: 'motion',
    script: 'motion:probe',
    triggers: ['public/assets/models/vrm/', 'src/visuals/hero/', 'src/visuals/anim/', 'src/visuals/Mage.ts', 'src/combat/abilityAnims.ts', 'src/combat/swings.ts', 'src/combat/AnimEvents.ts', 'src/core/PlayerController.ts', 'src/game/Locomotion.ts', 'public/assets/models/hero/anims.glb', 'scripts/lib/motion.ts'],
    browser: true,
    parallel: true,
  },
  { id: 'physics', script: 'physics:check', triggers: ['src/physics/', 'src/world/Debris.ts'], browser: true },
  {
    // #53: climbing onto voxel tops (walk + jump + mantle, flight landing, cut stump, valley spire).
    id: 'climb',
    script: 'climb:check',
    triggers: ['src/core/PlayerController.ts', 'src/game/Locomotion.ts', 'src/game/Flight.ts', 'src/physics/', 'src/world/World.ts', 'src/world/VoxelTerrain.ts', 'src/world/voxel/', 'src/world/TrainingArena.ts'],
    browser: true,
    parallel: true,
  },
  {
    id: 'enemy',
    script: 'enemy:check',
    triggers: ['src/game/Enemies.ts', 'src/game/ai/', 'src/visuals/hollow/', 'src/visuals/EnemyModels.ts'],
    browser: true,
  },
  {
    id: 'vfx',
    script: 'vfx:check',
    triggers: ['src/visuals/vfx/', 'src/visuals/Vfx.ts', 'src/core/PostFx.ts', 'src/core/ImpactEffect.ts', 'src/combat/FeedbackDirector.ts'],
    browser: true,
  },
  {
    id: 'terrain',
    script: 'terrain:check',
    triggers: ['src/world/Terrain.ts', 'src/world/terrain/', 'src/world/GroundSnap.ts', 'src/world/BladeGrass.ts', 'src/world/bounds.ts', 'src/world/Veil.ts'],
    browser: true,
  },
  { id: 'slice', script: 'slice:check', triggers: ['src/destruction/Slicer.ts', 'src/destruction/SliceField.ts', 'src/destruction/Batches.ts'], browser: true },
  { id: 'fracture', script: 'fracture:check', triggers: ['src/destruction/Fracture.ts', 'src/destruction/Structure.ts', 'src/destruction/Structures.ts', 'src/world/Destruction.ts'], browser: true },
  {
    // #66: projectiles, beams and slashes never dig out the ground under the caster.
    id: 'footing',
    script: 'footing:check',
    triggers: ['src/world/Destruction.ts', 'src/world/Terrain.ts', 'src/core/TidalStance.ts', 'src/core/CombatAbilities.ts', 'src/core/AnimeArts.ts', 'src/core/ControlArts.ts', 'scripts/footing-check.ts'],
    browser: true,
  },
  { id: 'voxel', script: 'voxel:check', triggers: ['src/world/VoxelTerrain.ts', 'src/world/voxel/', 'src/world/Crags.ts'], browser: true },
  { id: 'world', script: 'world:check', triggers: ['src/world/scatter/', 'src/world/regions.ts', 'src/world/Flora.ts'], browser: true },
  // #74: Blender-built props: shown, solid, breakable, and replaced by the procedural prop without their GLB.
  { id: 'props', script: 'props:check', triggers: ['src/world/props/', 'src/world/village/prefabs.ts', 'src/assets/', 'public/assets/models/props/', 'src/world/geometry.ts'], browser: true, parallel: true },
  // #160: every pair of weapons casts what either knows, with the right one in the hand.
  { id: 'pairs', script: 'pairs:check', triggers: ['src/training/', 'src/ui/training.css', 'src/ui/SkillPicker.ts', 'src/ui/skillPicker.css', 'src/core/TrainingMode.ts', 'src/core/SecondHand.ts'], browser: true, parallel: true },
  // The Outfits tab: heroes, clothes, ready-made and own colours.
  { id: 'emotes', script: 'emotes:check', triggers: ['public/assets/models/vrm/', 'src/game/emotes.ts', 'src/ui/EmoteWheel.ts', 'src/ui/emoteWheel.css', 'src/visuals/vrm/VrmFace.ts'], browser: true, parallel: true },
  // #155: the character creator, from the title into the world and back out of a save.
  { id: 'creator', script: 'creator:check', triggers: ['src/ui/Creator.ts', 'src/ui/HeroStage.ts', 'src/ui/creator.css', 'src/game/looks.ts', 'src/visuals/vrm/', 'src/visuals/Mage.ts', 'public/assets/models/vrm/created/'], browser: true },
  { id: 'outfits', script: 'outfits:check', triggers: ['public/assets/models/vrm/', 'src/training/', 'src/ui/training.css', 'src/game/attire.ts', 'src/visuals/vrm/tint.ts', 'src/core/TrainingMode.ts'], browser: true, parallel: true },
  { id: 'second', script: 'second:check', triggers: ['src/combat/freeHand.ts', 'src/core/SecondHand.ts', 'src/game/builds.ts', 'src/game/Pilgrim.ts', 'src/visuals/hero/WeaponCarry.ts', 'src/ui/LoadoutView.ts', 'src/ui/weapons.ts'], browser: true },
  { id: 'weather', script: 'weather:check', triggers: ['src/world/weather.ts', 'src/world/anime/Rain.ts', 'src/world/anime/rainLight.ts', 'src/audio/Soundscape.ts', 'src/world/World.ts'], browser: true },
  // #236: the house one can walk into: its door, its walls, couch and bed.
  { id: 'home', script: 'home:check', triggers: ['src/world/village/home.ts', 'src/world/village/HomeScene.ts', 'src/visuals/hero/RestPose.ts', 'public/assets/world/home.glb', 'src/core/EncounterDirector.ts', 'src/core/CameraDirector.ts', 'scripts/home-check.ts'], browser: true, parallel: true },
  { id: 'village', script: 'village:check', triggers: ['src/world/village/', 'src/core/EncounterDirector.ts'], browser: true },
  {
    // #217: the start, and the way into the Training Grounds without a hang.
    id: 'boot',
    script: 'boot:check',
    triggers: ['src/main.ts', 'src/core/GameBase.ts', 'src/core/PostFx.ts', 'src/core/frameMatrices.ts', 'src/world/World.ts', 'src/world/Terrain.ts', 'src/world/terrain/', 'src/world/scatter/', 'src/world/creatures/', 'src/physics/', 'src/assets/', 'src/visuals/vfx/matter/', 'scripts/boot-check.ts'],
    browser: true,
  },
  {
    id: 'perf',
    script: 'perf:tour',
    triggers: ['src/core/Renderer.ts', 'src/core/PostFx.ts', 'src/core/DetailLod.ts', 'src/world/', 'src/visuals/ContactShadows.ts'],
    browser: true,
  },
];

/** Changes that can break any check: everything runs. */
export const INFRA: readonly string[] = ['package.json', 'package-lock.json', 'vite.config.ts', 'vitest.config.ts', 'tsconfig.json', 'scripts/lib/harness.ts', 'src/main.ts'];

/** The mixin chain's shared layers: most gameplay depends on them. */
export const GAME_CORE: readonly string[] = [
  'src/core/Game.ts',
  'src/core/GameBase.ts',
  'src/core/GameSupport.ts',
  'src/core/CombatAbilities.ts',
  'src/core/events.ts',
  'src/game/types.ts',
  'src/game/Pilgrim.ts',
  'src/debug/DebugApi.ts',
];
export const CORE_SET: readonly string[] = ['combat', 'aim', 'arts', 'ultimate', 'input', 'loco'];

/** Paths that never need a browser check. */
const DOC_ONLY = /^(docs\/|.*\.md$|\.github\/|\.claude\/)/;

const matches = (file: string, prefix: string): boolean => (prefix.endsWith('/') ? file.startsWith(prefix) : file === prefix);

/** The npm script's source file, which always triggers its own gate. */
export function scriptFile(gate: Gate, scripts: Readonly<Record<string, string>>): string | null {
  const m = /tsx\s+(scripts\/\S+\.ts)/.exec(scripts[gate.script] ?? '');
  return m ? m[1] : null;
}

export interface Selection {
  gates: Gate[];
  /** Why each gate runs. */
  reasons: Record<string, string>;
}

export function selectGates(files: readonly string[], scripts: Readonly<Record<string, string>> = {}, all = false): Selection {
  const reasons: Record<string, string> = {};
  const pick = (id: string, why: string): void => {
    reasons[id] ??= why;
  };
  pick('lint', 'always');
  pick('build', 'always');
  pick('test', 'always');
  const code = files.filter((f) => !DOC_ONLY.test(f));
  if (all) for (const g of GATES) pick(g.id, '--all');
  if (code.length > 0) pick('smoke', 'always (code changed)');
  const infra = code.find((f) => INFRA.some((p) => matches(f, p)));
  if (infra) for (const g of GATES) pick(g.id, `infra: ${infra}`);
  const core = code.find((f) => GAME_CORE.some((p) => matches(f, p)));
  if (core) for (const id of CORE_SET) pick(id, `core: ${core}`);
  for (const g of GATES) {
    const own = scriptFile(g, scripts);
    const hit = code.find((f) => f === own || g.triggers.some((p) => matches(f, p)));
    if (hit) pick(g.id, hit);
  }
  return { gates: GATES.filter((g) => reasons[g.id]), reasons };
}
