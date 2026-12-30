# How to make an anime character for AURELITH

Written on 2026-12-25 after Seraphine (#155), whom the owner approved with "YES finally this looks like her". Read it before you build or change a
hero, a rival or a villager. Elian is next. It says what worked, what cost us rounds, and in which order to work.

**The target look** (owner): Genshin Impact and Wuthering Waves. For us that means:

- an adult, slender, long-legged figure with clear proportions; attractive and elegant, never childlike;
- the face is drawn: large deep eyes, thin calm brows, a dark lash line, a tiny nose and mouth, a clean jaw;
- two clean tones per material with a soft, **warm** shade: rose on skin, beige on pale hair, a deeper hue of itself on cloth. Never grey, never black;
- dark thin ink round the figure and its big shapes, not between every strand;
- crisp trims, few and deliberate folds, long drawn strands in the hair.

## The short version

1. **Get sheets first.** Not one picture: several views at one scale (list below). The model can only be as sure as the sheet.
2. **Measure, don't judge.** Stand the model in the drawing's own stance, lay both outlines over each other, compare colours at the same places.
3. **Build from tables** in the sheet's pixels, **paint by formula**. Sample the sheet's pixels only for tiny things.
4. **Fix the figure first, then colour, then the face, then hair, then trims.** A wrong proportion makes every detail look wrong.
5. **Look at every picture at full size** beside the sheet, from the front, the side, the back and three quarters, and then in the game.
6. **Pack late.** Shrinking is a separate step that must not change the look.

## Against "melted plastic" (2026-12-26)

The owner's five best practices, what they mean in our builder and a table of symptoms are in the skill `.claude/skills/anime-character/SKILL.md`. What they
changed on Seraphine (`seraphine.py`; `--old` builds her as she was):

- **Face**: `rounder` cuts the base body's coarse face finer *on the curve* (profile, jaw). Normals 88 % a sphere's, never turned down: one flat tone.
- **Paint on the face's chart must not depend on depth.** It is seen from ahead, so what lies behind the jaw's edge shares its pixels, and blotches appear.
- **Hair**: a third of the strokes, twice as broad, a flat shade on one side of each clump, a shade behind the side locks, the fringe drawn to end in points
  (it used to be cut off at one row), gloss in patches with tongues.
- **Triangles**: the rounder face costs 3,200; `pack-painted.ts` takes most back where it is flat, its expressions counted as part of its shape. The base outfit
  must stay near 35,400: the staff adds 9,200 and `smoke` stops at 45,000. Elian's file is at 35,650.
- **Far eye**: past three quarters its lashes stood out before the nose's bridge: `FACE_FAR` in `drawnFace.ts` sinks them.
- **Elian** the same way: ears and jaw rounded, the eye whites' outer corners behind the cheek.
- **Short hair is a table of large locks** (`LOCKS` in `elian.py`), all grown from the whorl: each a broad leaf with a name, a middle line and one patch of gloss, over a
  smooth dark cap. Tips stand out of the outline in tiers. Cutting the outline into one shell and adding thirty thin strands looked messy.
- **The iris in profile** (`measureIris` in `drawnFace.ts`): it is a card, so from the side it stayed round and seemed to stare at the watcher. There it narrows and moves to the
  front of the eye. It needs nothing from a builder but an iris, a spark and a lash that are separate pieces in the lash's material. Check moods and half-closed lids at 75 and 90 degrees.
- **The open mouth in profile** (`FACE_DRAWN` in `drawnFace.ts`): it was a hole with the sky in it. From the side it opens half as far and its inside fills it; `measureLips` finds the lips.
- **Moods** (`LOOKS` in `VrmFace.ts`): a smile keeps its eyes open, a laugh closes them fully, nothing stops halfway (it reads as sleepy). Smile and blink together never pass shut.
  Look at every mood at 0, 45 and 90 degrees.
- **What makes a man of a boy** (Elian, 2026-12-26, owner: "more handsome, more sharp, more like an adult"): the head 6 % smaller (`SMALL`: the head bone's own scale), eyes higher on the
  face and a fifth narrower, brows heavier, lower and straighter, a jaw with a corner and a chin with some width, chin and brow forward in profile, a broader neck.
  A pointed chin, big round eyes set low and thin brows read as fourteen.
- **Lean, not round** (`cheek` in `face()`): what shows at three quarters is the far cheek's *depth*, not its width: the bone comes forward under the eye (row 118), the cheek goes back 6 px
  beneath it (row 141), so the outline runs bone, straight cheek, jaw corner, chin. In profile the jaw shows only against a neck that is shaded all the way under it (`throat_`).
- **His hair is black and swept to one side** (`CUT = "a"`; `CUT=b` builds the one thrown back). A symmetrical middle part was rejected. The sheets no longer lead for his head.
- **The head must be closed behind the jaw** (`jaw` in `elian.py`): from behind one looked into the face, at the teeth.
- **A part whose points all share one place on its chart is never painted** and comes out grey: spread its UVs.

## From the code-made pilot (2026-12-26)

A reference of the owner's: a character written wholly in code (body tables, folds, brows and eyes as numbers, as our builders do it). Films in the private notes
repo, `references/2026-12-26-code-made-pilot/`. What it does better, and where it is now in ours:

- **Folds are cut shapes, not stripes**: `cut_folds` in `kit.py`: few broad polygons with hard edges that run out in a point, from the hem up and from the belt down between
  them, in three tones (lit, shade, deep). Elian's coat, cape, jacket and sleeves; and Seraphine's.
- **Seraphine since then** (`PLAIN=1` builds her as she was): a lilac underside to her hair, rosier shade in it, her fringe's shade on the brow, irises with clear edges. The
  underside is a hair material (`Under_HAIR`), never the cloth's lining, or a dyed coat dyes her hair.
- **Hair has two clear tones and another colour underneath** (`UNDER` in `elian.py`), seen at the nape. Pure black swallows every lock: black needs blue in its light.
- **The fringe throws a drawn shade on the forehead**, moved down and aside, or it hides behind the fringe itself.
- **One sign of their own** (`halo` in `elian.py`, on shoulder steel and buckle).
- **The chin and the jaw are one curve** (`UNDERSIDE` in `elian.py`): moving the chin forward left a step of 6 px behind it, which read as a chipped chin from the side and at three
  quarters. Print the lowest point for every depth (`under the chin, as it was` in the build's log): it must never jump.
- **Look in the game's stance too** (`STANCE=game`): the drawing's stance hid that Elian's cape sank into his coat. A cape needs rounds along the back of the coat to lie on
  (`colliders` at the end of `elian.py`).
- A turntable of the whole figure: `WHOLE=1` before `sheet-look.ts`.

- **Nearer to the drawing (#248)**: his hair is cut `a` after sheet 04 (nine fringe locks that cross, locks before the ears, two rows of tips that stand off, a pointed nape; a highlight on
  some locks only, `GLOSSY`, or it reads as a string of beads). `FACEW` is joined by straight lines: a corner under the ear, then one line to a narrow chin; a curve through the points
  rounds the jaw. A dent in the lowest line under the chin (`low`) cuts notches: it may only climb from the chin back. `PROFILE` moves the middle only; at the chin its reach is wider.
  The nose comes from the same tables for the creator's faces: after changing it build `her-face` and `him-face` (and `him-hair-a`) again.

## The creator's base bodies (#155)

`--base` on either builder makes the plain body of the character creator: barefoot, in simple underwear, 1.90 m for everyone. `seraphine.py --base` also writes
`foot.npz`, her left foot, which `elian.py --base` puts on his ankles, larger (his base body has none): run hers first after changing her foot.

- A chart that goes round a neck needs its own points at the seam, or the triangles across it smear over the paint on the other side.
- Cut a garment by distance along the arm (`along`), not by the arm's weights: those end in steps.
- **Definition** (owner: "more defined", biceps, triceps, legs): first the tables (width), then `swell` (soft hills along the normals), then `forms` (flat shade in shapes with
  round outlines). Thin lines read as scratches and corners as tattoos: give each muscle a filled shape that runs out in a point.
- Moves of trunk and arm are blended by the arm's weight, never switched, or the armpit tears.
- **Ears** (`--ears elf|round`, on either builder): both kinds live in `kit.py` (`elf_ears`, `round_ear`). Her hair is cut open for the long ear, so a round one needs it closed.
- **Skin colours**: six tones in `src/game/looks.ts`, multiplied in by `src/visuals/vrm/skin.ts`. Whatever is skin must be in a material named `…SKIN`, `…Flesh…` or `…Nail…`
  (`SKIN=honey` before `sheet-look.ts` shows one).
- Her figure: forms that catch the light themselves (less smoothed normals there), not light spots painted on; arms and legs with almost no lines.
- **Hair** (`--hair`): hers `long` (Seraphine's), `back`, `pony`, `bob`, `waves`: one shell cut to an outline (`SHELL`, `FRINGE`, `ahead`, `behind`) plus locks; his `a` (Elian's), `tied`,
  `back`, `messy`: only `LOCKS` tables. `tress` in `kit.py` makes one lock along any way (ponytails, tucked strands). Locks combed back must follow the skull: the further out, the lower.
  Since then `hime` (hers: fringe, side locks and back all cut level: `REACH`, and a `LOCK` whose last row keeps its width is capped flat), `samurai` (his: every lock runs over the skull
  to `KNOT`, found by turning from the hairline to it) and `buzz` (his: a rounder `SHELL` of its own with
  faded sides, short tufts in layers on top, swept back from a bare, angular hairline: the owner wants no bangs on it).
  After any change to the shared hair code build the approved beach outfits again and compare byte for byte: a wrong column once capped every lock of Seraphine's.
  Hair that is tied up shows the head behind the ears: it needs skin there (`skull`). The gold pin is Seraphine's alone.
- **Hair colours**: with `--base` hair and brows are baked as tones, not colours (`Model.keys`, `toned` in `kit.py`; the file alone looks grey and magenta), and `src/visuals/vrm/hair.ts`
  makes six colours from the chosen one (`hairRamp`), another for the underside, and brows to match. No colour chosen: exactly the two heroes' own. `COLOUR=c2602f UNDER=24407f` before
  `sheet-look.ts` shows one. A new hair part must be in the material `hair` or `under`, painted from the builder's own hair colours.
- **Eyes, noses, mouths** (`src/visuals/vrm/features.ts`, `VrmHeroRig.setFace`): no extra models. A choice is a smooth move of the face's points when it loads, and every expression is
  bent by the same move, so lids still close and all 36 faces work with every mood. A narrower eye needs an iris a little lower than round, or it shows over the closed lid.
  `scripts/face-sheet.ts` lays faces, moods and angles out on one sheet in a few seconds. `tests/faceFeatures.test.ts` finds folds.
- **The seat** (`full`, `wide` in `body`): one long curve with the back and the thigh, moved straight back; a hill pushed out along the normals looked stuck on. The fold follows the form.
- **By hand in Blender** (optional, #262): `scripts/hand-model.sh make seraphine|elian` writes `~/personal/aurelith-models/<who>.blend` (once, it never overwrites), `open` opens it,
  `take` builds the body with it as `.cache/hand-<who>.vrm`. Sculpt the object `Body` without adding or deleting points, paint on the picture `Paint` (see-through; save the picture too), any other
  mesh is a garment and follows the body by itself. Only `take` uses it: normal builds and outfits stand on the bodies as the scripts make them. `hand.py`, `hand_blend.py`.
- **Outfits** (`assets-src/characters/outfits.py`, `--base --wear traveller`): every garment a part of its own over the base body, the skin under it left out. `Cutter` lays cloth from breast
  to breast and thigh to thigh; `piped` sews a cord along a cut edge (a painted trim shows the triangles' saw there; keep the cloth `even` under the cord). Part and chart names must not
  meet the hair's (`tail` is the ponytail's). Short split skirts hang from `Flap_<side>s<i>` bones: `OpenCoat.ts` slides them aside for a raised thigh and lets a thigh that swings
  back push them. Six outfits: `traveller`, `mage`, `fighter`, for either body. A design is drawn once, in her rows; `Cutter.canon` finds the same place on his body
  (`ROWS`, `HERS`, `HIS`), whose cloth lies on the shape of his jacket (`body()`), not on his bare muscles. Pieces to reuse: `torso`, `shirt`, `tails`, `sleeves`, `bells`, `collar`, `belt`, `hung`, `scarf`,
  `banner`, `capelet`, `cuirass`, `lames`, `bracers`, `greaves`, `boots`. Steel is shaded by drawn shapes; by its normals it gets blotches. A sleeve starts under the shoulder's cloth and comes out through it, or a step
  shows. `scripts/wear-sheet.ts` pictures many models in one browser; build with `OMP_NUM_THREADS=1`, three at a time (one build: 8–25 s). See them move with `scripts/wear-look.ts` (stand, walk, run, strikes, roll on one sheet, 5 s): the run from behind finds what stills hide.
- **Parts** (`--part face|hair|body`, last on the line): `kit.py` `only` leaves the rest out, chains and charts too, on the smallest sheet that holds it. The face with its ears changes with the
  race, the hair with style and race, the body with the outfit; no part may depend on another choice. `npx tsx scripts/assets/build-created.ts <her sheets> <his sheets> [him-hair …]` builds and packs all 36
  (three minutes, 8.5 MB; a hero loads three of them), `src/visuals/vrm/join.ts` makes one VRM of them in memory. A new hairstyle or outfit: its id in `HAIRS` / `OUTFITS` (`src/game/looks.ts`), then that script.
  See many at once: `npx tsx scripts/look-sheet.ts [seed]`.
- A mass that curls back toward where it hangs from (a ponytail's tip) must take its weights from its length, not from depth alone, or its end stays stuck to the head. What hangs on a leaning back needs
  colliders of its own (`colliders` in `outfits.py`).
- Cloth spans creases (`ease` in `kit.py`, and the span in `underwear`, `trunks`); it never shows what lies between the thighs.

## What went wrong, and what each thing cost

| Round | What the owner said | The real cause | What fixed it |
| --- | --- | --- | --- |
| 1 | "she looks like a kid" | 1.72 m tall, large head, round face, soft light lines | 1.86 m with hair, the sheet's head-to-body ratio, dark ink, a sharp jaw |
| 2 | "doesn't look feminine", "dirt in her chin", "overly fierce" | We compared arms-down pictures with an arms-out drawing, so waist and hips hid behind the arms, and nobody noticed; a shade patch under the jaw; brows too thick and steep | Widths measured row by row; no painted shade on the chin; eyes, brows and lashes traced at 14 times their size |
| 3 | "YES finally this looks like her" | See the next section | |

Paths that looked promising and were worse:

- **Copying the sheet's pixels onto the hair**: blotchy. At 2.2 px per unit there is nothing to copy. Paint strands by formula.
- **Judging colours in the lab under its film curve** (ACES): it greyed everything, so we "corrected" paint that was right.
- **Lightening darks by eye** (`lift`): replaced by the exact inverse of the game's curve.
- **More strands, more folds, more contrast**: reads as scratches. Fewer, longer, tapered strokes (`kit.pen`) read as drawn.
- **Dropping VRM**: it was never the limit. VRM is only the container for bones, expressions and springs.

## What made it click

Several things landed in one round, so no single one deserves all the credit. In order of how much they changed, as far as we can tell:

1. **The drawing's stance.** `kit.py` writes `<model>.pose.json`; `sheet-look.ts` poses the model with it. From then on both figures could be laid over each other.
2. **Measuring** (`scripts/sheet-diff.py`): outlines in blue (only the sheet) and red (only the model), widths by row. It showed the body was already right within
   1–2 px and the hair, coat and arms were not. We stopped reworking what was fine.
3. **True colours.** The game's film curve (Khronos neutral) takes the smallest channel down, which turned dark plum into violet. `Model.toe()` gives the paint
   exactly what the curve will take, and colours land within a few points of the sheet.
4. **Sheets 5 and 6**: the clothes without hair in front of them, the back, the hands, the boots. They answered questions we had been guessing at.
5. **Naming the style.** "Genshin Impact, Wuthering Waves" turned *correct* into *right*: warm soft shade instead of grey, ink round the hair as a whole, one shaded side
   and a few long lines per lock, less rim light. A measurement tells you where a line goes, not how it should feel. **Ask for the style reference on day one.**
6. **Cloth with one side.** The sheet's front view shows lining behind the legs, and so does its back view: impossible for real cloth. Single-sided surfaces (`webback`,
   `webfront`, `inner`) show only from the side they are drawn from. When two views contradict each other, look for a one-sided surface before you compromise.

## What to ask the owner for

Prompts and scripts are in the notes repo (memory: *refine-loop*, *character-workflow-reference*). One character needs, at one scale on a plain grey ground, arms held away from the body:

1. base body in a plain layer: front, side, back; 2. the outfit without coat or cape, four views; 3. the whole outfit, four views;
4. the head, large: front, three quarters, side (**bigger is better: this one limits the eyes and ears**); 5. the clothes alone with their back visible, hands (back and palm),
   boots from three sides; 6. the whole outfit once more after refining.

Later sheets overrule earlier ones for colours and trims. Check that front and side agree in height before you measure: image models drift by a few pixels, sometimes 5–10.

## The files

| What | Where |
| --- | --- |
| Shared: base body, rig, weights, cutting, charts, baking, VRM writer | `assets-src/characters/kit.py` |
| Seraphine: her tables, parts and paint; `--seaside [ivory\|lagoon\|coral\|midnight]` for the beach | `assets-src/characters/seraphine.py` |
| Elian: his own tables, parts and paint on the male base; the game's Elian since 2026-12-26 (approved). `DYES=1` also paints Crimson and Forest; `--seaside [lagoon\|ivory\|coral\|midnight]` for the beach (his own bare body: `*_OWN` tables; ankles are ours, the base body has no feet) | `assets-src/characters/elian.py` |
| A coat split in front that falls open round a raised thigh (`Sec_Flap_*`) | `src/visuals/vrm/OpenCoat.ts` |
| Where each character's figures stand on the sheets: add yours here first | `scripts/sheet_layout.py` |
| Pictures in the drawing's stance, beside the sheets, measured | `scripts/sheet-look.ts`, `scripts/sheet-look.py`, `scripts/sheet-diff.py` (outlines), `scripts/sheet-tone.py` (colours) |
| Packing for the game | `scripts/assets/pack-painted.ts` |
| Portraits | `scripts/hero-portraits.ts <hero>` |
| Shade, ink, rim for characters with `Painted` in their materials' names | `src/visuals/vrm/materials.ts` (`INKED`, `INK`) |
| Face kept drawn from every angle | `src/visuals/vrm/drawnFace.ts` |

A new character gets a file of its own like `seraphine.py`, with its own tables; what both need moves into `kit.py`. The base body for men is `base_male.zip` of the same CC0
set. The face's expression shapes and the blush mask expect the base body's face: keep its points and warp them.

```bash
# Elian: python3 assets-src/characters/elian.py <his sheets> .cache/eli.vrm; HERO=elian TALL=1.96 before sheet-look.ts; DYES=1 and pack as elian
D=~/personal/aurelith-notes/references/2026-12-25-seraphine-sheets
setsid ./node_modules/.bin/vite --port 5181 --strictPort > .logs/vite5181.log 2>&1 &     # the lab
python3 assets-src/characters/seraphine.py $D .cache/seraphine-sheet.vrm sheet.png       # 20 s
./node_modules/.bin/tsx scripts/sheet-look.ts /.cache/seraphine-sheet.vrm new            # 12 s, all views → .shots/look/
python3 scripts/sheet-look.py $D new && python3 scripts/sheet-diff.py $D new 6           # beside the sheets; measured
BARE=1 python3 assets-src/characters/seraphine.py $D .cache/bare.vrm                     # without the coat, to compare with sheet 2
./node_modules/.bin/tsx scripts/assets/pack-painted.ts .cache/seraphine-sheet.vrm seraphine
```

The hero lab shows a file that is not packed (`hero-lab.html?hero=seraphine&vrm=/.cache/seraphine-sheet.vrm`). The game does not: pack it first, then look and check there.

## How it is built

- **Units.** Every table counts in pixels of one sheet: `row` down the front view, `off` from the body's middle (+ her left), `z` across the side view. Read numbers straight off the picture.
- **Body.** The CC0 base, its triangles cut in four, then each row of trunk, legs and arms scaled to the measured half width, front and back.
- **Edges are geometry.** Fringe, hair tips and necklines are outlines cut into the mesh (`cut_along`), never alpha. They stay sharp at any distance.
- **Clothes.** Tight ones are paint on the body, or a copy of the skin pushed out 3–4 mm and cut; loose ones are surfaces from a function of (along, down) hung on spring chains.
- **Paint** is a function of a point's place, normal and chart, baked at 4096. Trims are distances to a line (`gold`), folds are `pen` strokes, shade is a second flat colour with a hard edge.
- **Hair**: one shell for the skull and back, ribbons for the locks before the ears, loose strands (`TRAIL`, `SWEEP`, `CURL`) for the side view. Each lock: one shaded side, 3–5 lines that run its length.
- **Eyes** are traced from the head sheet and drawn 7 % larger than there, because they read small in the game.
- **Ears**: carve the hollow gently, paint the detail, and light them with the *uncarved* normals, or the toon shade breaks into blotches.

## Traps

- **A posed picture that shows the game's stance**: the game leaves some bones out of the automatic update. Tell each bone its new place (`updateMatrix`, `updateWorldMatrix`); `sheet-look.ts` does.
- **`smooth(x, a, b)` with an edge that varies**: a must stay below b, or it paints stripes. Move `x` instead.
- **"no room"** when packing charts: make a chart smaller, or lay a long one on its side. Dark dashes along a seam: the chart's margin (fixed in `bake`).
- **Budget**: `npm run smoke` allows a hero 45,000 triangles with the weapon in hand, the heaviest weapons take about 9,000: keep the body near 35,500. Raise nothing, simplify what is
  hidden (linings: 45,000 → 2,400 without a visible change). Mark what is seen from nearest with `keep=True`.
- **Trims that wobble after packing**: raise the weight of the UVs in the simplifier, and the clothes' share.
- **Straight trims on a body of few triangles** wobble with the base body's own chart. Chart the clothes as the plain views from before and behind (`before`, `behind` in
  `elian.py`), rolled out a little toward the sides: then every triangle that is left still shows them straight.
- **A lash or brow card whose edge shows as a thin line** from afar: leave a clear margin inside its chart.
- **Legs that stand apart in the drawing**: `Rig(splay=…)` hangs them straight at rest and turns the toes; the tables stay in the drawing's stance.
- **Clothes that poke through**: thighs lie at the corners of the hip, outside a round; use a fuller curve than an ellipse.
- **A skirt**: hung from the hips alone, a raised knee comes through; tied to both thighs, it stretches at a run. `src/visuals/vrm/OpenSkirt.ts` moves a ring of bones (`Fan`): with the thighs
  while she stands and walks, round to the back when she runs, so her legs are free (the owner's wish). Chains swing from the knee down. Outside and lining keep the very same triangles
  (`keep=True`), or one shows through the other.
- **After any change of the charts**, bake every colour again: the other colours are pictures laid out like the first.
- **Blossoms and stripes that stretch**: space the cloth by its true length, not by its angle.
- **Bare feet**: toes are parts of their own whose roots are lit like the foot under them. The ground's contact shadow is drawn before the hero (`CAST_ORDER`).
- **Changing what a hero wears by default** touches saves: bump `SAVE_VERSION`, migrate, add a test.
- Outline ink sinks behind the surface (`sink`): too little and every strand gets a black line.

## Before you show it

1. Outline shared with the sheet ≥ 0.90 from the front, and nothing red or blue you can't explain.
2. Colours within about 10 of the sheet at a dozen places.
3. Front, side, back, three quarters, eyes close, ears close, hands, feet: each looked at in full size.
4. All expressions; every weapon at rest and ready; running, striking; noon and night in the valley.
5. `tsc`, unit tests, `smoke`, `vrm:check`.
6. Tell the owner plainly what still differs. That list is what the next round is made of.
