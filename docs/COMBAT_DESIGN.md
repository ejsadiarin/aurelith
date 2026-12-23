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

- **Weapon arts need their weapon.** Tidal Breathing, Cleave, Moonfang and Hundredfold are blade arts.
- **Spells need a casting weapon and the element.** An all-element robe opens fire, water, frost and storm; a dawn-and-dusk
  wand adds light and dark on top. Gear stacks, so a mage is never tied to one element.
- **Breadth costs depth.** A robe of one element gives it +20 % and its strongest spell; a four-element robe gives neither.
  Choice stays interesting and the all-element robe is not simply best.
- **Mastery, not class level.** Using a family levels that family. Better weapons and later arts ask for mastery, so
  anyone can become anything by playing it.
- **Swapping:** any time out of combat. Two saved builds; no swapping mid-fight.
- **Sandbox and Training Grounds give everything** (owner, 2026-12-22, #85): every weapon and piece of gear, every element, full mastery,
  swapping at any time. The held weapon still decides the arts: no blade arts with a staff, no spells with a blade.
- **Basic attacks are simple** (#86): 3–4 swings for variety, equal damage each, no combo, no finisher; blades swing faster.
- **One evade on Shift** (#87): a flicker with magic, a roll or a smoke dash with blades; the same distance for all; no double-tap.
- Armour weight: light = 2 dodges and quick; medium = balanced; heavy = 1 dodge, slower, small hits don't interrupt you.

## 2. Weapon families
| Family | Feel | Signature |
| --- | --- | --- |
| **Katana** | fastest to close, thin defence | draw-cut: a lightning dash that cuts on arrival; Tidal Breathing |
| **Longsword** (+ shield) | the knight: solid, all-round | guard, then an instant counter |
| **Twin longswords** | relentless rhythm | hits build tempo; missing drops it |
| **Greataxe** | slow, huge, frightening | "High Noon": the longer the fight goes, the harder and heavier it hits, then it burns out |
| **Spear** | reach and spacing | tip hits hurt more; vaults over people |
| **Staff** | the great spells, slow and wide | charge while walking |
| **Wand** | quick, small, precise | casts on the move; free off-hand |
| **Runehands** (unarmed wizard) | runes drawn in the air, close-range magic | basics draw glyphs; three glyphs combine into a spell, and the order decides which |
| **Bow** | secondary weapon | only its basic shot, no skills (owner, 2026-12-22) |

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

Twin longswords, greataxe and spear follow with the same count, after the owner has judged these two.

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

Aegis Ward, Stillwater and Oath's Answer are defence too. Default bars: every blade has Parry, casters Rune Mirror, the longsword also Tower
Guard. They took an empty key where there was one; the katana gave up Moonfang Crescent's, the staff Solar Lance's, the wand and runehands
Mirror Legion's. A bar the player had changed is left alone. Numbers in `src/combat/guards.ts`.

A parry carries what its blade went through (#104): over fire, water or ice it looks like it and leaves its status on whoever struck.

### New defences (#104)
Magic guards are made of light (`docs/ART_BIBLE.md` → Magic guards may glow). In the skill pool, on no default bar. Two hexagon skills rather than one
with tap and hold: a wall is aimed, a dome is raised on the spot, and choosing one costs a slot.

| Skill | Who | What it does | How it is beaten | What the elements make of it |
| --- | --- | --- | --- | --- |
| **Halo Lattice** (26 Focus, 13 s) | Light magic | a wall of 39 hexagons, 6.4 m wide, 7 s; stops shots, blows and steps; your own arts pass through | cell by cell (3.2 power each); go round it | heavy stone **splinters** a cell and all its neighbours, and golems walk through it; storm **electrifies** it for 4 s: touching it shocks |
| **Cloister** (32 Focus, 18 s) | Light magic | a dome, 2 m, 5.5 s, against every side; stays where it was raised | thinner cells (2.4); a hole stays a hole; pull the caster out | the same |
| **Rainveil** (22 Focus, 12 s) | Tide magic | a curtain of water, 6.6 m, 6 s: shots come out at 40 % speed and half power, waders are soaked and dragged back | it stops nothing outright; blows reach through; go round | storm **electrifies** it, frost turns it into raised **ice**, fire boils it into **steam** |
| **Rimeguard** (14 Focus, 9 s) | any blade | 1.6 s behind a star of frost, half speed: takes 3/4 of a blow and chills whoever struck; in the first 0.2 s takes all of it and freezes them | shots pass it; wait it out | fire **melts** it; a soaked attacker freezes at once; wet ground round it turns to ice |
| **Galewheel** (18 Focus, 12 s) | blade or magic | wind round you for 3.5 s, moving with you: turns shots up to 3 power away, pushes a little | walk in and strike: it stops no blow; heavy shots | **gathers** fire, water or ice off the ground and carries its status to whoever is near; clears steam; spreads the fire of a burning enemy |

Lattice, Cloister and Rainveil are kindled in the Constellation; the other two are known from the start. A light touch (a basic bolt) changes nothing that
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
8. **Perfect guard:** raise it within 0.15 s of the blow: no damage, attacker staggers (Tower Guard, Stillwater, Oath's Answer; Parry's whole
   window is 0.18 s).
9. **No stun-locks.** Repeated stuns shorten (100 %, 50 %, immune). One *Break* every 45 s frees you.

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
  - **Light:** Dawnmend, Aegis Ward, Chains · **Void:** Hollow Purple, Gravity, Zoltraak · **Gale:** Rasengan · **Dark:** Mirror Legion
  - **Ultimates:** Sanctum (magic), Requiem (blades)
- New art is needed first for Dark, Light attacks, the greataxe, spear and runes. All with our own names and look; other works are inspiration for
  feel only.
