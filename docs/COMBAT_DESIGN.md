# Combat and builds: you are what you carry

Status: **approved by the owner, 2026-12-22**. Decided: five art slots + dodge + guard + Ultimate; a perfect guard; katana,
longsword, staff and runehands first; builds swap only out of combat. Numbers are starting points for tuning.

## In one paragraph
One character, no class. Your **weapon** decides how you fight, your **gear** decides which magic answers you, and
your **timing** decides whether you win. Knights are fast and close like lightning; mages own space and must read the
moment the knight comes. Tone: fantasy manhwa. Pressing every skill on cooldown should lose to a player who
weaves, waits and punishes.

## 1. Builds: gear unlocks arts
| Slot | Gives |
| --- | --- |
| **Weapon** | the basic combo, the guard, the dodge's feel, and that family's **weapon arts** |
| **Off-hand** (only with a one-handed weapon) | shield, second blade, or a focus that adds an element |
| **Raiment** | armour weight (light / medium / heavy) and **attunement**: which elements you may use |
| **Circlet** | one utility passive or a second attunement |
| **Relic** | the Ultimate |

- **Weapon arts need their weapon.** Moonfang, Hundredfold and the water forms are blade arts.
- **Spells need a casting weapon and the element.** An all-element robe opens fire, water, frost and storm; a dawn-and-dusk
  wand adds light and dark on top. Gear stacks, so a mage is never tied to one element.
- **Breadth costs depth.** A robe of one element gives it +20 % and its strongest spell; a four-element robe gives neither.
  Choice stays interesting and the all-element robe is not simply best.
- **Mastery, not class level.** Using a family levels that family. Better weapons and later arts ask for mastery, so
  anyone can become anything by playing it.
- **Swapping:** any time out of combat. Two saved builds; no swapping mid-fight.
- **Sandbox and Training Grounds give everything** (owner, 2026-12-22, #85): every weapon and piece of gear, every element, full mastery,
  swapping at any time. The held weapon still decides the arts: no blade arts with a staff, no spells with a blade.
- **Basic attacks are simple** (#86): 3–4 swings for variety, equal damage each, no combo, no finisher; blades swing faster. They are what happens between skills (owner, 2026-12-26): two digits at every level, about 100 for the greataxe (`basicBlow` in `builds.ts`); props and houses still feel the weapon's full force.
- **Criticals are rare** (owner, 2026-12-26): 3–12 % (`CRIT`). Black Corona's six seconds are when they come often (+25 %), and only then does a blow on the beat become a 2.5× eclipse, at most one every 1.2 s.
- **One evade on Shift** (#87): a flicker with magic, a roll or a smoke dash with blades; the same distance for all; no double-tap.
- Armour weight: light = 2 dodges and quick; medium = balanced; heavy = 1 dodge, slower, small hits don't interrupt you.

## 2. Weapon families
| Family | Feel | Signature |
| --- | --- | --- |
| **Katana** | fastest to close, thin defence | two paths: storm and wind (Flashcut, Thunderstep, Skyward, Skyclap, Silence), or water (the eleven forms) |
| **Longsword** (+ shield) | the knight: solid, all-round | a paladin: holds, heals, gives blows back; modest damage |
| **Twin longswords** | relentless rhythm | hits build tempo; chained dashes, cuts left hanging behind |
| **Greataxe** | slow, huge, frightening | "High Noon": the longer the fight goes, the harder and heavier it hits, then it burns out |
| **Spear** | reach and spacing | tip hits hurt more; water, ice and lightning; quick, long skills |
| **Staff** | stand still: wide, far, destructive, slow casts; best against many | blasts ×1.35, range ×1.25, casts ×0.8 |
| **Wand** | quick, on the move, control over damage; best one on one | casts ×1.35, holds ×1.45 |
| **Runehands** (unarmed wizard) | draw in, throw off, be somewhere else | Lodestone, Recoil, Elsewhere, then Hollow Purple |
| **Bow** | wind and distance (#218; a full weapon since 2026-12-27) | arrows stay standing; Homeward calls them back through whoever is between. Longshot hits harder the farther it flew, Parting Shot leaves whoever came close. Counters: step off the line, leave the circle, put a wall between |

First to build: **Katana, Longsword, Staff, Runehands**. Two ways to rush, two ways to answer.

### Blade skills (#83)
Basics are plain swings, so the skills carry each blade's character. Every skill has a readable tell, one strong use and one way to be punished.
Shared by all blades: Cleave, Moonfang Crescent, Black Corona, Heaven's Requiem. Tidal Breathing: katana, longsword, spear. Hundredfold Step: katana, twin longswords.

| Weapon | Skill | What it does | How it is beaten |
| --- | --- | --- | --- |
| Katana | **Flashcut** | 0.25 s hand-to-hilt tell, then a 12 m dash that cuts everything passed, on arrival | evade in the tell's end; a miss leaves 0.4 s open |
| Katana | **Stillwater** | a sheathed stance for 0.6 s; a blow taken in it is answered by a cut that staggers | wait it out, or throw something slow |
| Katana | **Falling Petal** | a leap over the target and a downward draw that lands behind it | the landing spot is marked |
| Katana | **Reed Storm** | hold for a flurry of cuts in a short cone, moving slowly; the last one pushes | step out of the cone, or in with a guard break |
| Longsword | **Shield Rush** | a 7 m charge behind the shield: stops shots, breaks a guard, carries the target into walls | sidestep; without a shield it is a shoulder charge that blocks nothing |
| Longsword | **Oath's Answer** | plant and guard for 0.8 s; the stored blow comes back as one heavy strike | do not feed it |
| Longsword | **Sunder** | an overhead blow that splits the ground in an 11 m line and throws stone up | slow windup |
| Longsword | **Rallying Light** (buff) | the blade is raised: 8 s of steadier footing (small hits do not interrupt) and a small shield per hit | outlast it |

Twin longswords, greataxe and spear have theirs below, with the elemental blade skills (#101).

As built (numbers in `src/combat/blades.ts`, damage in spell power): Flashcut 2.75 · Stillwater 1.6 (on a staggered target, so ×1.3) · Falling Petal 2.5 · Reed Storm 13 × 0.16 + 0.8 ·
Shield Rush 2.4 (+1 into a wall) · Oath's Answer 1.1 to 4.2 · Sunder 3.6. Decided while building:
- A light blow taken in a skill's tell breaks it (and in Reed Storm at any time). That is what Rallying Light protects from; heavy blows still knock down.
- A blow taken within 0.15 s of raising Stillwater or Oath (the perfect guard) makes the answer a quarter stronger.
- Oath's Answer can be pressed again to strike early. Its strength counts what was held as a share of the hero's health: 24 % fills it.
- Shield Rush carries everything up to a Bulwark; a golem, a Colossus or the Warden stops it.
- All eight are known from the start; the Constellation gets them later.

### Guard skills (#97, owner 2026-12-23)
Right click only turns the camera. Defence is a skill like any other: it costs a place on the bar, has its own cooldown and still rewards timing.
Every skill has a role (attack, defence, movement, support); the loadout screen shows the mix ("5 attack, 0 defence: glass cannon"). Nothing is
forced, and everyone keeps the evade. All three are known from the start.

| Skill | Who | What it does | Timed well | How it is beaten |
| --- | --- | --- | --- | --- |
| **Parry** (16 Focus, 4 s) | any blade | a 0.18 s window | staggers; half the Focus and 3/4 of the cooldown back | bait it: a miss leaves 0.4 s with no evade, attack or skill |
| **Rune Mirror** (22 Focus, 7 s) | staff, wand, bare hands | a pane of shining hexagons for 0.5 s | a shot goes back to its archer (1.6 spell power); a blow is turned with a small stagger | wait it out |
| **Tower Guard** (8 Focus, 6 s from lowering) | longsword and shield | hold up to 2.5 s, walking at 35 %; stops everything from the front; 7 Focus a blow, 16 a heavy one, which pushes 1.1 m | the first 0.15 s is free and staggers | get behind it, or drain the Focus: without enough the guard breaks |

Cloister, Stillwater and Oath's Answer are defence too. Default bars: every blade has Parry, casters Rune Mirror, the longsword also Tower
Guard. They took an empty key where there was one; the katana gave up Moonfang Crescent's, the staff Solar Lance's, the wand and runehands
Mirror Legion's. A bar the player had changed is left alone. Numbers in `src/combat/guards.ts`.

A parry carries what its blade went through (#104): over fire, water or ice it looks like it and leaves its status on whoever struck.

### New defences (#104)
Magic guards are made of light (`docs/ART_BIBLE.md` → Magic guards may glow). In the skill pool, on no default bar. Two hexagon skills rather than one
with tap and hold: a wall is aimed, a dome is raised on the spot, and choosing one costs a slot.

| Skill | Who | What it does | How it is beaten | What the elements make of it |
| --- | --- | --- | --- | --- |
| **Halo Lattice** (26 Focus, 13 s) | Light magic | a wall of 39 hexagons, 6.4 m wide, 7 s; stops shots, blows and steps; your own arts pass through | cell by cell (3.2 power each); go round it | heavy stone **splinters** a cell and all its neighbours, and golems walk through it; storm **electrifies** it for 4 s: touching it shocks |
| **Cloister** (32 Focus, 18 s) | Light magic, a buff | a sphere round the hero, 3.2 m, 7 s, against every side; goes where they go, keeps everyone outside | a hole stays a hole; stone; a blade that dashes into it tears a sixth of it out and half the blow follows, three break it (#214) | the same |
| **Rainveil** (22 Focus, 12 s) | Tide magic | a curtain of water, 6.6 m, 6 s: shots come out at 40 % speed and half power, waders are soaked and dragged back | it stops nothing outright; blows reach through; go round | storm **electrifies** it, frost turns it into raised **ice**, fire boils it into **steam** |
| **Rimeguard** (14 Focus, 9 s) | any blade | 1.6 s behind a star of frost, half speed: takes 3/4 of a blow and chills whoever struck; in the first 0.2 s takes all of it and freezes them | shots pass it; wait it out | fire **melts** it; a soaked attacker freezes at once; wet ground round it turns to ice |
| **Galewheel** (18 Focus, 12 s) | blade or magic | wind round you for 3.5 s, moving with you: turns shots up to 3 power away, pushes a little | walk in and strike: it stops no blow; heavy shots | **gathers** fire, water or ice off the ground and carries its status to whoever is near; clears steam; spreads the fire of a burning enemy |

Lattice and Rainveil are kindled in the Constellation; the other two are known from the start. A light touch (a basic bolt) changes nothing that
stands: only an art of full potency does. Numbers and rules in `src/combat/wards.ts`. A fire guard was left out on purpose.

### Stone skills (#101)
Raised rock is one thing for every skill: it stops steps, shots and beams, has its own strength, and can be thrown, lifted or burst.

| Skill | Who | What it does | Interactions | How it is beaten |
| --- | --- | --- | --- | --- |
| **Bastion** | magic, Stone | a wall 12.6 m wide and up to 3.5 m high, 16 s; drag to draw it, up to 16 m | everything below | break a block, or walk around |
| **Upheaval** | magic, Stone | the ground bulges for 0.42 s, then a 3.1 m pillar throws up what stood there | under your own feet you ride it; under a wall the wall goes up | step off the bulge |
| **Boulder** | magic, Stone | a rock torn out of the ground and thrown up to 26 m | over fire it burns, over water it soaks; beside raised stone a block of it is thrown, bigger and harder | slow to lift; a wall stops it |
| **Faultline** | greataxe | a slam that raises a 10 m ridge, 8 s | the ridge is cover, and stone for the others; it takes fire and water with it | slow windup, a straight line |
| **Stonebreaker** | longsword | a short blow; raised stone or ice in reach bursts and flies on 11 m | through fire the shards burn, ice shards chill | without stone it is only a short blow |

Numbers in `src/combat/stone.ts`.

### Storm, Gale and Solar magic (#101)
Each of these stays in the world for a while and answers what it meets. Magic asks for the element's attunement; none is on a default bar.

| Skill | Element | What it does | Interactions | How it is beaten |
| --- | --- | --- | --- | --- |
| **Chain Lightning** | Storm | a bolt that leaps to up to four targets, 6 m a leap, 0.09 s apart | out of a soaked target it leaps 11 m and loses nothing, up to eight targets; the whole pool they stand in shocks | keep apart; raised stone takes the bolt and ends it |
| **Storm Cloud** | Storm | gathers for 0.9 s, strikes its middle, then for 7 s whatever moves under it (every 0.8 s, a feeler first) | the soaked are struck standing still; a strike on wet ground shocks the pool; a waterspout is struck first, with all it holds | stand still, or leave |
| **Cyclone** | Gale | a column of wind walks 18 m and drags in what it passes | over fire a fire storm that burns its way on, over water a waterspout that soaks, over bare earth dust that slows; fire and water together end in steam; it carries off steam, arrows and loose stone | slow, a straight line; a raised wall stops it; golems and the Warden wade out |
| **Updraft** | Gale | air rushes in for 0.45 s, then rises 8.5 m for 5 s: enemies are held up 1.5 s and dropped, the hero rides it and may jump again at the top | takes on fire and water like the Cyclone; carries off arrows, bolts and steam | step off the tell; the heaviest stay down |
| **Wildfire** | Solar | a fire thrown along the ground; on grass it spreads by itself | every gale skill drives it on, a Cyclone also takes it up; rain, waves and earth put it out | water, ice, raised stone and bare ground stop it; 130 m² or 12 s and it is over |

Decided while building: Storm Cloud and Updraft are control, still inside the damage-per-focus band (the cloud weighed on a soaked target; on one who stands
still it lands one strike). Any storm blast on wet ground shocks the pool (`ElementSystem.shock`), so Skybolt and Thunderclap do too; the numbers of a pool are under Tide and Frost. The Training
floor is bare; the grass round it burns. Numbers and rules in `src/combat/tempest.ts`.

### Tide and Frost magic (#101)
Water is laid down, then something is done with it. A **pool** is every wet cell joined together (a lake is nobody's pool): lightning into any part
of it shocks everyone standing in it (0.7 spell power, charged), cold runs through all of it and catches whoever is soaked.

| Skill | Who | What it does | Interactions | How it is beaten |
| --- | --- | --- | --- | --- |
| **Riptide** | magic, Tide | a wave stands up for 0.34 s, then runs 18 m, 5.6 m wide at first and 11 m at its end; it carries whoever it catches | puts out fire, swallows arrows, leaves a pool; a wall stops the strips that meet it and the rest runs on; borne into a wall hurts again | step aside, stand behind stone; golems and giants aren't moved |
| **Water Prison** | magic, Tide | water gathers for 0.5 s, then holds one target 1.1 m off the ground for 3.2 s | a strong blow bursts it (1.1), lightning hurts most (2.2), frost makes ice of it that falls and shatters (1.6, more on the frozen) | step out of the ring; the heavy can't be held |
| **Rainfall** | magic, Tide | 6 s of rain over a 6 m circle: everyone is soaked, the caster too | puts out fire on the ground and on people; lightning or cold through the pool | walk out of it; alone it hardly hurts |
| **Ice Spears** | magic, Frost | five lances form over the shoulders in 0.5 s and fly one after another; they stick and chill | someone soaked freezes at the first; one in a pool freezes all of it | the tell; stone stops them; sidestep, they fly straight |
| **Glacier** | magic, Frost | a wall of ice 10.4 m wide and 2.35 m high, 14 s; drag to draw it | on top or along its foot the hero slides, 1.4 times as fast; fire melts blocks to water and steam (fire at its foot too, slowly); stone (Boulder, Stonebreaker, Sunder …) bursts it and the shards fly on 8 m | weaker than stone (5 against 6), fire is worth half as much again |

Decided while building: Rainfall and Glacier are control skills and do less damage than the ±25 % rule asks (about 55 % and 30 % of the median).
Rain and drowning hurt without a flash or a number. The hero's own fire goes out in the hero's own rain. All five stand in the loadout pool,
on no default bar. Numbers in `src/combat/waters.ts` and `src/combat/frost.ts`.

### The other blades, and elements on steel (#83, #101)
An elemental blade skill asks for its weapon, never for an attunement. Numbers in `src/combat/families.ts`, damage in spell power. All are known from the start.

| Skill | Who | What it does | Interactions | How it is beaten |
| --- | --- | --- | --- | --- |
| **Undertow** (Tide) | spear | 0.2 s, then a stream 16 m out; the first one it reaches is soaked (1.5) and hauled onto the point (1.05) | puts out fire in steam; a frozen one slides in and shatters; the wet way is there for frost and storm | a wall stops it; sidestep the line; the heaviest only get wet |
| **Icicle** (Frost) | spear | 0.2 s, the point driven into the ground: ice 8.5 m ahead (2.35) and a spike that stands 10 s | freezes the soaked; the spike stops shots, fire melts it, Stonebreaker makes shards of it | a narrow line and a long recovery |
| **Skybolt** (Storm) | spear | thrown up to 32 m (1.25); it sticks, 0.4 s later lightning finds it (2.2, 3 m); it comes back | on wet ground or in a soaked one 4.8 m, and it arcs; it follows whoever it hit | step away from it; the hands are empty for up to 1.4 s |
| **Heron Vault** | spear | over a target or a wall, up to 15 m, and back with the point (2.3) | what it leaves or lands in goes with the steel; walls are passed over | move while they are in the air |
| **Windshear** (Gale) | twin longswords | 0.26 s, two crossed edges fly 16 m and cut twice (2 × 1.3), timber too, along both tilts | fans fire and takes it along; blows steam away | a stone wall; sidestep |
| **Emberbrand** (Solar, buff) | longsword, twin longswords | 8 s: blows +10 % and burning, plain steel skills too | lights the ground; water puts it out in a cloud, which hides you | get them wet; outlast it |
| **Thunderstep** (Storm) | katana, twin longswords | 0.18 s of crackle, then 8 m as lightning (2.5); a clean cut stuns 0.4 s (#214) | 14 m from wet ground; arcs between the soaked | raised stone grounds it: 0.45 s open |
| **Crescendo** | twin longswords | spends tempo: 3 to 8 cuts (0.36 each) and a crossed one (1.15 to 2.15) | every cut takes up what lies underfoot; meets shots and walls | step out: a cut that finds nobody ends it, 0.45 s open |
| **Sunfall** (Solar) | greataxe | up to three times before it rests: a leap up to 12 m, out of reach at the top, down in fire (3.5, 4.6 m) | burns the ground, melts ice; over water it is all steam | the landing is marked for 1.27 s |
| **Eclipse Edge** (Void) | katana | a wide cut of dark (2.7; katana 2.4 and quicker) that goes on 11 m; swallows shots, +0.4 each up to 4, and 4 Focus | wipes fire, water, ice and steam; strong against stone and ice | it stops no blade; 0.46 s of tell for the axe |
| **High Noon** (buff) | greataxe | 10 s: blows up to +50 %, rising with time, blows landed and taken; light hits do not interrupt; from 60 % the axe burns. Then 3.5 s at -25 % and slower | standing in fire feeds it, being soaked holds it down | keep away, then come in when it burns out |
| **Winter's Edge** (Frost) | katana | 0.32 s of cold breath, one level draw, 5.2 m (2.45) | freezes the soaked solid; a pool becomes ice with spikes | dry, it only chills; short, with a long follow-through |

- **The spear's point:** a blow in the last third of its reach does ×1.25, basic attacks too, with a glint.
- **Tempo:** each swing of the twin longswords that lands adds one, up to 10, and makes the next come 1.5 % sooner. A swing at nothing, a missed skill or 4 s without a blow takes it all.
- **Default bars** live in `src/game/loadout.ts` and match the playstyles of `src/training/presets.ts`. A bar the player had changed is left alone; an untouched older one takes today's.

### Weapon identities (#106, #113; owner 2026-12-23)
Every weapon has skills that **set up** (wet, burning, charged, lifted, gathered) and skills that **pay off**. Numbers: `src/combat/families.ts`,
`hands.ts`, `blades.ts`. `scripts/styles-check.ts` plays every playstyle with the real keys and measures the combinations.

| Skill | Who | What it does |
| --- | --- | --- |
| **Sunrend** | greataxe | a fan of fire 13 m far, 0.72 rad to either side (2.6); the ground keeps burning |
| **Cinderquake** | greataxe | the ground breaks 7 m round (3.4) and again further out; every fire within 12 m goes up |
| **Day's Arc**, **Unbowed** | greataxe | the axe thrown and caught; stand and take it, then give it back |
| **Gale Draw**, **Skyclap** | katana | lift them; fall as lightning and jump to everyone charged |
| **Silence** | katana | one enemy within 9 m, then only on to charged ones within 7 m of the last, four at most; a quiet beat in which the hero can be struck; then every cut opens (1.7, ×1.6 on a charge). Ends the combination |
| **Water forms** `tide1`–`tide11` | katana (6 and 7 also spear) | ordinary skills; Tidal Breathing is a buff for them. Constant Flux is a dragon that circles, then dives |
| **Stormlance** | spear | lightning 19 m down a line; ice on it bursts into a live pool |
| **Thousand Points** | spear | 2.6 s of thrusts, each with a bullet of lightning; follows the cursor |
| **Swallow Chain** | twin longswords | a dash that lands opens the next, up to five |
| **Wake of Blades** | twin longswords | the dash leaves 2 s of cuts behind; twice, to cross them. Tempo adds to each cut |
| **Hallowed Ground** | longsword | 7 m, 7 s: drags them in, slows them; inside it you heal, take 35 % less and cannot be knocked down |
| **Verdict** | longsword | a sword of light 15 m away: holds for 1.7 s, heals, leaves a shield |
| **Lodestone**, **Recoil**, **Elsewhere** | bare hands | draw in (follows the cursor), throw off, stand behind them (twice) |

- **Casts in a row** are rows in `REPEATS` (`content.ts`); the key shows how many are left.
- **Ultimates** (T, full Resonance): Cleave, Hollow Purple, Dawnbringer, Rising Sun, Sanctum, Requiem. They go off at once in the player's own
  camera (#114): no cut-in, no stopped world.
- **Full-screen frames** are for Ultimates and ground opened 4 m and wider (`FeedbackDirector`). Ordinary skills are read from the steel and the target.
- **Difficulty** (#123): 1 to 3 on `WEAPON_INFO` and each playstyle.

## 3. Elements
Fire (Solar), Water (Tide), Frost, Storm · Light, Dark · Gravity (Void), Wind (Gale), Stone. The reactions are #77's:
soaked + frost freezes, fire + water makes steam, storm runs through water. **Light** reveals, shields and blinds.
**Dark** drains, hides and eats light and projectiles.

### A reaction you cannot miss (#105)
Whoever watches without a caption must see that A did something to B. So every reaction has **three beats**: the two
visibly *meet*, something *changes* shape or place, a *trace* stays. Matter first; the callout only names it.

To add one (rain on fire, a cyclone, a storm cloud …):
1. Add its id to `ReactionId` and `REACTION_IDS` (`src/combat/elements/types.ts`). The compiler then asks for the rest.
2. A row in `REACTIONS` (`src/combat/elements/reactions.ts`): callout, cue id, how long the same sound rests.
3. A cue of its own in `src/audio/cues.ts` (`reaction:<id>`), made of its two materials.
4. A row in `REACTION_LOOKS` (`src/visuals/vfx/matter/reactionLooks.ts`): `meet` plays at once, `change` and `trace` at
   their second. The scene says where, how big, which way the skill went (`dx, dz`), whether it hit a body (`target`), ran
   in a line (`line`) or jumped from somewhere (`chained`, `from…`), and can ask for the ground's height and water.
5. Where the rule happens: a surface returns it in `PaintResult.reaction`, a status in `status.ts`, two skills in
   `pairReaction`. `ElementSystem` does the callout, the sound and the look from there.
6. A scene in the `interactions` reel. Look at the stills with the caption covered.

- **What flies through the air moves it.** Anything registered as a Gale or Void shot (`elements.launch` / `follow`) drags
  steam, mist, smoke and flames along by itself, frame by frame (`SurfaceView.onPass` → `matter/Currents.ts`): a `wave`
  opens a slit, an orb or a bolt bores a tunnel, void draws everything in. Give new cloud, smoke or rain particles
  `airy: 1` (standing fire `airy: 2`) and they take part.
- A skill that takes time to arrive marks the ground with `sweepLine`, not `markLine`: the ground answers when it gets there.
- Fire of an art's own (`Matter.groundFire`) goes out by itself on water, ice and steam.

## 4. The fight: timing over spam
1. **Fewer buttons, each one matters.** Five arts + dodge + guard + Ultimate, instead of today's seven skills and three buffs. (Since #97
   the guard is one of the skills, not an extra button.)
2. **Weaving.** An art used within 0.35 s of a landed basic is *woven*: it comes out faster and restores some Focus.
3. **Strain.** A second art straight after the first, with no basic between, costs 50 % more Focus and recovers slower; a third,
   more still. Combos stay possible, dumping everything becomes a mistake.
4. **Basics feed arts.** Focus barely regenerates on its own; landing basics and perfect defence fill it.
5. **Every big move can be punished.** Startup you can see and hear, recovery you can hit. Hitting someone in their startup or recovery is
   a *counter-hit*: +25 % and a longer stagger.
6. **The triangle.** Quick hits beat startup · guard beats quick hits · guard-breaks beat guard · a dodge beats the heavy blow.
7. **Dodge:** 0.25 s of invulnerability, two charges, 4 s each. Panic-rolling leaves you empty.
8. **Perfect guard:** raise it within 0.15 s of the blow: no damage, attacker staggers (Tower Guard, Stillwater, Oath's Answer; Parry's
   window is 0.3 s).
9. **No stun-locks.** Repeated stuns shorten (100 %, 50 %, immune). One *Break* every 45 s frees you.

### Interrupted, and dodged at the last moment (#258, #259, owner 2026-12-30)

- Struck in the wind-up: a third of the cooldown is left (at least 0.5 s) and the Focus is back. A dash under way has gone off: it costs all of it.
  An aim that is only shown costs nothing. The same for both sides of a duel.
- A perfect dodge in a duel never slows the world: two players share one clock. The attacker's body moves at 30 % for 0.6 s, what has left their hand
  flies on; the dodger keeps the look and the sharpened next blow. Against the Hollow the world slows as before.

### From the air (#216)
The jump is the same for everyone and stays as it is. The katana's **Skyward** (14 Focus, 9 s) throws the hero 4.4 m up, ten degrees along WASD,
and holds them 0.34 s at the top. From the air, however one got there, Flashcut, Thunderstep, Falling Petal, Skyclap and Skybolt may be begun,
**two before landing**; dashes end just past whoever they were aimed at, Skyclap has no leap in it and takes half the time. Everything else still
needs footing. Counter: whoever hangs up there can be shot, and a missed strike lands beside you with one skill less.

**What parry is for:** a near blow turned leaves the attacker open for 1.1 s; a shot turned readies Thunderstep.

### Knight against mage
- The knight's lightning dash travels 12 m in 0.12 s, but shows **0.25 s of tell first** (a crouch, a glint, a crackle). On a miss
  it leaves 0.4 s to be punished.
- The mage has answers with different risks: *Blink* (short, invulnerable), *Bastion* (a wall the dash slams into and is stunned by),
  *Frost Nova* (roots, but only up close), *Mirror step* (leaves an image; hitting it freezes the attacker).
- Miss the timing and the knight gets a full combo. Hit it and the mage gets a full spell.

## 5. Proving it without multiplayer (approved)
**Rivals:** duelling opponents in the Training Grounds that use the same builds and rules as the player: a katana knight, a frost
mage, a greataxe. They read your cooldowns, bait dodges and punish spam. If beating them by mashing works, the design has failed.
The same rules carry over to player-versus-player later.

## 6. What happens to today's game
- Dawnsworn, Sunblade and Veilrunner become **starting outfits** (staff, longsword + shield, bow). Saves keep level, gear and quests.
- Every existing art stays, sorted by weapon or element:
  - **Blade:** Tidal Breathing (11 forms), Cleave, Moonfang, Hundredfold, Black Corona
  - **Solar:** Starfall, Solar Lance, Solar Cannon, Dawnbringer · **Frost:** Nova · **Storm:** Thunderclap
  - **Light:** Dawnmend, Cloister, Chains · **Void:** Hollow Purple, Gravity, Zoltraak · **Gale:** Rasengan · **Dark:** Mirror Legion
  - **Ultimates:** Sanctum (magic), Requiem (blades)
- New art is needed first for Dark, Light attacks, the greataxe, spear and runes. All with our own names and look; other works are inspiration for
  feel only.

## Guards since 2026-12-27 (#221, #222)

- **Ebbstep** (katana, twin longswords; C): 5 m straight back, untouchable for 0.26 s, 4 s rest; the next skill begun within 1.2 s hits 1.2 times as hard. In place of Parry.
- **Rune Mirror** (casters; C): held up to 3 s; the first 0.35 s return a shot or stun whoever strikes, after that it blocks the front for Focus.
- **Stillwater** (katana): 0.9 s; shots coming within 5 m are cut out of the air and it stands on; whoever strikes or dashes in is met by a 12 m draw that throws them back.
- **The shield is a second weapon** (owner, 2026-12-28): beside a one-handed weapon, in the second weapon's place. It lends **two** of the five skills (any other second weapon one) and its guard.
  **Parry** (C, held up to 1.5 s): a blow in the first 0.3 s is turned and its owner stunned 1 s; after that it blocks the front for Focus. **Tower Guard** is a skill now; coming down it throws off
  whoever stands before it. **Shield Rush** as before. **Sunwheel**: thrown up to 14 m, hits out and back, knocks shots out of the air; until it is back no shield skill and no parry (the counter).
  **Toll**: 0.46 s of swing, then everyone within 4.8 m is stunned 1.1 s (the counter: leave the ring, or jump). Numbers: `combat/shield.ts`, `combat/guards.ts`.
- **Every weapon has a guard of its own on C**: longsword Oath's Answer, greataxe Unbowed (both were skills), spear **Breakwater** (0.45 s of turned blows, a ring of water that pushes 4.2 m),
  bow **Featherstep** (4.6 m back, untouchable, one arrow that stays standing). Nobody parries without a shield.
