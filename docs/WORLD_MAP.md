# World map: the Halo Fields and the outer lands (#20)

> Since #136 the world is 2.6 km across. The map is `src/world/plan.json` (painted in `docs/world-plan/plan.jpg`);
> how it is built is in `docs/WORLD_ART.md` → The bigger world. Coordinates of the outer places below are those of the
> first, 520 m world: add the offset in `MOVED` (`src/world/atlas.ts`).

The terrain is a 768 m square (`TERRAIN_SIZE`). The walk bounds are ±262 m, with the golden veil
(`Veil.ts`) at the edge. North is **−z**, and the sun sits low in the west-south-west, forever.
`src/world/regions.ts` is the single source of the regions, their sites and banner lines.
`regionAt(x, z, y)` drives the HUD, the "Entering…" banner and the scatter rules. The world map
and the minimap (#137, `src/ui/map/`) are painted from the same world data: move a place or a
land and both follow.

```
                               N (−z)
   ┌───────────────────── The Crownwall (mountain wall, |x|,|z| > 258) ─────────────────────┐
   │                                                                                       │
   │        GLASSWATER LAKE  (bearing 222°–322°)                                           │
   │     aqueduct (34,−246)→(−26,−214) ╲  islands (−46,−193) (−6,−176) (−70,−170)          │
   │        lake centre (−30,−186) r 50 ╲ causeway (−38,−146)→(−44,−184)                   │
   │                         ═══ north pass road ═══                                       │
   │  W  ┌──────────── Sundered Spires (the rampart ring, ±92…125 m) ────────────┐   E      │
   │     │                     Crownless Arch (1,−67)                            │          │
   │ WHISPERWOOD  ══ west ══   Sun shrine     waterfall (57,−12)  ══ east ══  PALE STEPPE    │
   │ (102°–222°)   pass        Halo Fields    Tide shrine                pass  (−38°–32°)    │
   │ site (−182,62)            start (0,12)                           stone ring (186,−24)  │
   │ giants, dense             great golden tree (−52,28)                open grass, lone   │
   │ canopy, mushrooms         Verdant shrine                            trees, boulders    │
   │     └───────────────────────────────────────────────────────────────────────┘          │
   │                                     ══ south pass ══                                  │
   │                                            EMBERWICK  (32°–102°)                       │
   │                                            village site (132,166), orchards, hedges   │
   │                                            (the village itself is #24)                │
   └───────────────────────────────────────────────────────────────────────────────────────┘
                               S (+z)
```

| Region | Where | Minimap | Character |
| --- | --- | --- | --- |
| The Long Green | south of the ring, round (-20, 455), 215 × 185 m | `#54803c` | every journey starts here (#233): Lastlight round its stone circle at (-20, 460), tall grass, great oaks, the mirror lake at (-98, 338) |
| The Halo Fields | inside the ring (\|x\|,\|z\| < 92 m) | `#2d5640` | the authored valley: three shrines, Arch, golden tree, waterfall, meadow flora |
| The Sundered Spires | the rampart ring, and > 24 m up inside it | `#5b4a3c` | sandstone pillars and mesas; spires 0/4/10 are voxel volumes (#23) |
| Whisperwood | west, bearing 102°–222° | `#1f4a33` | dense forest: giant trees, snags, mushroom glades, bushes; every tree can be felled or cut |
| Glasswater Lake | north, 222°–322° | `#2b5f6c` | a 100 m lake with a wading causeway, three wooded islands, reeds, the broken aqueduct |
| The Pale Steppe | east, −38°–32° | `#7b7448` | open rolling grass for flight and big AoE fights; the standing-stone ring |
| Emberwick | south-east, 32°–102° | `#7a5338` | autumn orchards and hedges; the village of Emberwick on its shelf (#24) |
| The Crownwall | beyond ±258 m | `#4b4652` | mountain wall dressed with rocks and pines |

Sector borders meander by ±9° of noise, so regions blend rather than meet on a ruler line.

## Roads

Four roads leave the valley through the passes in the ring and end at each region's site
(`SITES` in `regions.ts`), extending the valley path network in `Terrain.ts`. Where they climb,
the roads carry ramps. Scatter keeps a per-layer `pathGap` clear of every road.

## Emberwick (#24)

The village sits on a levelled shelf (`EMBER_SHELF`: centre (132, 166), 9.6 m, flat within 46 m,
blended out to 66 m) at the end of Ember Lane. The Ember Brook runs north–south across its west
edge (`EMBER_BROOK`, rendered by `Water.pushStream`), and the lane crosses it on the stone bridge.

```
        N (−z)       watchtower (−31,−25)        inn (1,−15)    chapel (27,−12)
                       cottage row (north)
  bridge (−37,0) ═══  lane  ═══ stalls · WELL (0,0) · lanterns ═══ lane → east
                       cottage row (south)
                                                         windmill (30,32)
        S (+z)        offsets from the square; carts, barrels, crates, fences around
```

- Every building is a procedural prefab (`src/world/village/prefabs.ts`): closed `MeshBuilder`
  parts, so each wall bay, post, rafter, drum and roof panel is a structural member (#22) that
  can shatter, be cut (#21), sag and fall. Doors and windows are holes; windows have glass panes.
- Cottages, the inn and the chapel have furnished interiors (tables, stools, beds, hearths, pews,
  altar), visible once a wall is blown open.
- The windmill's sails spin; when it is struck they come loose as a piece. The chapel bell tolls
  as its belfry comes down. Broken lanterns leave small fires that burn out.
- 8 villagers walk the street. They are untouchable (no hp loss, no colliders); they flee to the
  far edges when anything breaks or the Hollow come, and come home after 9 s of calm.
- Arriving (once per session, outside sandbox too) brings a 5-raider Hollow raid from the far side; breaking it gives 60 XP.
- Ruins persist in the save (`world.ruins`). **E at the well** ("Restore Emberwick") stands the
  whole village back up once it is damaged.

## Scatter

`src/world/scatter/` grows the outer lands from one seed (`WORLD_SEED = 20`), so every device
sees the same world (`tests/scatter.test.ts` pins the checksum):

- `rules.ts`: per-region layers on jittered grids (a cheap Poisson disk), with density noise,
  slope, water, shore/island, road and landmark exclusion. About 4,800 placements in ~80 ms.
- `NatureKit.ts`: the baked KayKit Forest Nature Pack (`public/assets/models/nature/kit.bin`,
  21 models × 3 LODs, built by `scripts/assets/build-nature.ts`). Procedural stand-ins are used
  when assets are absent.
- `ScatterField.ts`: one `InstancedMesh` per geometry (model × LOD, plus a stump), with
  incremental distance LOD, palette repaint and wind sway in one material. Trees and big rocks
  are slice sources (#21/#22), and broken ids persist in save v5 (`world.felled`).

## Ground cover

- **Blade grass v2** (`BladeGrass.ts`): single-triangle blades in 12 m tiles within 60 m of the hero, about 35 per m²
  near and a third of that beyond 30 m. On High that is ~200k blades in the circle and about half of them in view, in
  two draws with no shadow pass. Height, density, tallness and hue come from a toroidal 1 m texture, so roads, water,
  slopes and landmarks stay bare, the steppe grows tall and straw-gold, and the forest floor is thin. Craters and cuts
  read the terrain damage field and leave bare earth at once. The hero and up to five nearby enemies flatten the blades
  they stand in.
- The valley keeps its authored tufts, clover, flowers and reeds as instanced clumps (`Flora.ts`).

## Set-pieces

- **Standing-stone ring** (Pale Steppe, `Ruins.buildSteppeStones`): 16 slabs with a gap facing
  the road, two trilithons, two fallen stones, and a gold-banded leaning heart stone.
- **Broken aqueduct** (Glasswater, `Ruins.buildAqueduct`): ten piers strided down from the
  north-east bank. Its last spans have fallen into the shallows.
- **Island groves** (Glasswater): an island-only scatter layer.

## Tour

`npx tsx scripts/world-tour.ts` (`TOUR_TAG`, `TOUR_ONLY`, `TOUR_SHOTS=0`) shoots and times ten
fixed poses: the five original viewpoints and one per outer region, into `docs/shots/20/`.
