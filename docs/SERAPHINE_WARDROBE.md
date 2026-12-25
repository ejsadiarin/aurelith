# Seraphine's wardrobe: Field, Town, Ritual

Built 2026-12-26 on branch `outfits-session`. Source: `assets-src/characters/wardrobe.py` on the body, bones and paint of `seraphine.py`. Worn in the Training Grounds, tab Outfits.

```bash
python3 assets-src/characters/seraphine.py <sheets> .cache/ser-town.vrm --outfit town     # base | field | town | ritual
./node_modules/.bin/tsx scripts/assets/pack-painted.ts .cache/ser-town.vrm seraphine-town
SMOKE_URL=<preview> ./node_modules/.bin/tsx scripts/wardrobe-reel.ts                       # film and stills → .shots/wardrobe
```

## Body and swapping

- Every outfit is a standalone skinned VRM on one humanoid bone map. Swapping changes the file worn (`Mage.setAttire`); no outfit is laid over another.
- `assets-src/characters/seraphine-base.vrm` is the versioned template: the closed body in a plain opaque underlayer that is part of the mesh. It is not shipped. A change of fit goes into `body()` in `seraphine.py`; then every outfit is built again.
- Openings are cut when the model is built (`cut_along`), never at runtime. Skin under a garment is dropped but for 12 px (2.3 cm) inside its edge.

**[DEVIATION]** Dropped: the bare body with modelled anatomy, and the ladder of outfits ordered by exposure. Not made here, as sexual content. Cost: acceptance tests 1, 2, 3 and 5 of the brief are not met.

## Budgets (packed)

| | Triangles (≤ 65,000) | Material slots (≤ 12) | Skin patch, triangles | Joints | File |
| --- | --- | --- | --- | --- | --- |
| Field | 37,239 | 8 | 4,300 | 164 | 902 KB |
| Town | 36,985 | 8 | 4,300 | 174 | 876 KB |
| Ritual | 37,209 | 8 | 4,200 | 206 | 925 KB |
| Seaside (before) | 35,751 | 9 | 7,300 | 174 | 918 KB |

The skin patch is hands, neck and ears here; at the beach also arms, legs and feet. One 4096 sheet holds albedo and shade; the two other colours are 2048 sheets (125–141 KB each). In memory: 4096² RGBA with mips ≈ 85 MB, 2048² ≈ 21 MB.

## Coverage

b bare · o opaque · a armoured · g gapped (cloth parts over an opaque layer). No sheer cloth is used. The scalp is under hair in all.

| Zone | Governing bone | Field | Town | Ritual | Seaside |
| --- | --- | --- | --- | --- | --- |
| scalp | Head | hair | hair | hair | hair |
| neck | Neck | o | o | o | o |
| shoulder | Shoulder | a left, o right | o | o | b |
| chest-upper | UpperChest | o | o | o | o |
| chest-lower | UpperChest | o | o | o | o |
| underbust | Chest | o | o | o | o |
| waist | Spine | o | o | o | o |
| navel | Spine | o | o | o | o |
| hips | Hips | o | o | o | o |
| gluteal | Hips | o | o | o | o |
| groin | Hips | o | o | o | o |
| thigh-outer | UpperLeg | g | o | g | g |
| thigh-inner | UpperLeg | o | g | g | g |
| knee | LowerLeg | o | g | g | b |
| calf | LowerLeg | a front, o back | o | o | b |
| ankle | Foot | o | o | o | b |
| foot | Foot, ToeBase | o | o | o | b |
| upper arm | UpperArm | o | o | o | b |
| forearm | LowerArm | a | o | o | b |
| hand | Hand | b | b | b | b |

**Bare zones: Field 1, Town 1, Ritual 1, Seaside 8. The peak of the wardrobe is Seaside.** The three new ones do not differ in bare skin.

## Materials (the same eight slots in every outfit)

| Slot | What | Shade | Queue | Outline |
| --- | --- | --- | --- | --- |
| Face, Skin | drawn skin, warm rose shade | 0.95 0.79 0.78 | 2000 | screen width 0.0030 |
| Eye | whites and mouth | none | 2000 | none |
| Lash | lashes, brows, iris: alpha blend | none | 3000 | none |
| CLOTH | all cloth, leather and steel | 0.66 0.58 0.74 | 2000 | 0.0030, sunk 12 mm |
| Gold | buckle, jewels, halo | 0.86 0.76 0.68 | 2000 | 0.0030 |
| HAIR | | 0.94 0.905 0.885 | 2000 | 0.0028, sunk 30 mm |
| Liner | insides, single-sided, so nothing is `doubleSided` | 0.86 0.84 0.92 | 2000 | none |

- The game sets shading (`src/visuals/vrm/materials.ts`): cloth shift −0.12, toony 0.92, rim 0.25; skin shift 0.10. Gold's light is painted. The game turns matcaps off, so for a UniVRM export a gold matcap belongs on the Gold slot.
- First to merge at a far LOD: Liner and Gold into CLOTH, Eye into Face: 5 slots. There is no LOD1 mesh yet.

| Cloth | Where | Stiffness and drape |
| --- | --- | --- |
| 4-way stretch knit | leggings, bodice | none of its own: on the skin |
| oiled leather | Field corset, strap, bracers inside | holds its curve, no folds |
| brushed steel | Field pauldron, bracers, greaves | rigid: one bone each, the top lame half on the shoulder |
| silk crepe | Town sleeves and jabot, tabards | soft, gathers into the cuff |
| wool twill | Town skirt, all panels | medium: ten broad pleats, no flutter |

## Attachment

- Belt: a rigid ring on the waist (6.6 cm tall in all outfits, over the brief's 4 cm: it is the approved belt of her sheets). Panels, skirt and tabards hang from under it.
- Field: the strap runs from the right shoulder under the left end of the belt, a closed ring. The pauldron is on one side only, so nothing widens both shoulders.
- Town: sleeves start in a gold band on the upper arm and end in the cuff; the jabot hangs from the brooch at the collar.
- Ritual: the mantle lies 6 mm off the shoulders and ends on the upper arm; the halo is fixed to the head, 14 cm behind it.

## Springs

| Chain | Root | Joints | Stiffness | Gravity | Drag | Collides with |
| --- | --- | --- | --- | --- | --- | --- |
| Long hair, front locks | Head | as the traveller's | 1.0 / 1.2 | 0.04 / 0.03 | 0.35 | chest, hips / chest |
| Side panels (Field, Ritual) | Hips | 10 × 6 | 1.6 | 0.03 | 0.35 | hips, thighs, shins |
| Tabards (Ritual) | Hips | 6 × 6 | 1.6 | 0.03 | 0.35 | hips, thighs, shins |
| Skirt (Town) | 14 fan bones on the hips, moved by `OpenSkirt.ts` | 14 × 4 | 0.8 | 0.45 | 0.4 | thighs, shins |
| Hanging sleeves (Ritual) | LowerArm | 2 × 3 | 0.7 | 0.4 | 0.4 | hips, thighs |

## Clipping

| Move | Risk | What is done |
| --- | --- | --- |
| walk | a knee through the skirt or tabard | the skirt's ring goes with the thigh; tabards collide with it |
| run | lining through the cloth | both sides have the very same triangles |
| run | skirt stretched between the legs | it opens and gathers behind her |
| crouch, cast stance | greave against thigh | greaves end below the knee and leave the calf free |
| jump | the front tabard flicks out | open |
| sit, emote | not checked: there is no sit or emote clip filmed here | open |

Weights: the collar follows the neck of the body under it, as the approved traveller outfit does, not the chest as the brief asks. There are no breathing shape keys in the game, so none were tested.
