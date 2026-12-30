---
name: anime-character
description: Create, change or review a 3D anime character model for AURELITH (heroes such as Seraphine and Elian, rivals, villagers, their faces, hair and outfits) in the clean, drawn Wuthering Waves / Silver Palace / Genshin Impact look the owner approved. Holds the owner's best practices, the working order, the commands and the checks. Use for any work on a character's body, face, hair, clothes, colours or shading, and when a character looks "melted", "plastic" or broken from some angle. Not for props (blender-prop) and not for bosses, which use their concept's own Blender model.
---

# Anime characters

The goal: a character that looks drawn from **every** angle, smooth, never like melted plastic. The details, tables, traps and numbers are in
`docs/CHARACTERS.md`: read it in full before you change a model.

## The owner's best practices (their words, 2026-12-26)

1. Lock the silhouette and head-to-body ratios first. Zero clothes, zero tiny details. If the base read isn't cute and balanced from every angle, nothing later saves it.
2. Force clean, planar anime face topology. The second you let it chase subtle realistic cheek volume, you fall straight into the uncanny valley. Simple planes make cel-shading sing.
3. Build hair in intentional clumps. Separate bangs, side locks, and back mass instead of letting it fuse everything into one heavy helmet.
4. Split the outfit and trims into dedicated passes. Sharp collars, ribbons, and layered hems are what sell the stylized look, and isolating them keeps the geometry crisp.
5. Check silhouette from front, 3/4, and back after every step. Catching drift early beats spending an hour fixing spaghetti meshes.

The reference turntable is in the private notes repo: `~/personal/aurelith-notes/references/2026-12-26-anime-head-practices/` (`reference.mp4`, stills).
Look at it before you judge a head. It is not ours: never commit it here.

## What each one means in our builder

| Practice | In `assets-src/characters/*.py` |
| --- | --- |
| Silhouette | Widths and depths come from tables measured on the sheets; compare with `scripts/sheet-diff.py` before any paint |
| Planar face | `kit.rounder` makes profile, jaw and ears curves. Normals mostly a sphere's and never turned down: one light tone to the jaw's edge, blush on the cheeks only |
| Clumps | Fringe, side locks and back are separate pieces, tips end in points, a shade falls behind each side lock; few broad tapered strokes, never many thin parallel ones; gloss in a few patches with tongues |
| Trims | Collar, belt, hems and gold are parts of their own (`gold`, `around`, `keep=True`) |
| All round | `turn0,turn15,turn30,turn60,turn90,round120,round180` after every step |

## Working order

1. **Sheets.** No model without views at one scale. If they are missing, ask the owner (list and prompts: the guide, *What to ask the owner for*).
2. Body without clothes → face → hair masses → outfit → trims → colours. Do not start one while the one before still looks wrong from some angle.
3. After each step build, picture it all round, and **look at every picture in full size** beside the sheet and beside the version before.
4. Measure in the drawing's own stance before judging by eye; measured is not yet right, so judge the feel after that.
5. Show the owner before and after in one picture. Never replace a hero they know before they said yes.
6. After the yes: every outfit and colour of that hero, `pack-painted.ts`, then in the game: `vrm:check`, `outfits:check`, `smoke`, portraits.
7. Write what you learned into `docs/CHARACTERS.md`; if it is a rule for every character, also here.

## Commands

```bash
npx vite --port 5182 --strictPort &                                                       # the lab
python3 assets-src/characters/seraphine.py <sheets> .cache/x.vrm [--outfit field|town|ritual] [--seaside]   # 20 s; elian.py likewise
LAB_URL=http://localhost:5182 npx tsx scripts/sheet-look.ts /.cache/x.vrm x turn0,turn30,turn60,turn90,round180   # → .shots/look/
SPIN=1 STANCE=game … sheet-look.ts <file> x        # 72 frames of one turn (spin000 … spin355): the owner's kind of film
LOOK_URL=… LOOK_QUERY='&vrm=/assets/…/x.vrm' npx tsx scripts/face-look.ts elian           # nine angles in the game, near and far
npx tsx scripts/assets/pack-painted.ts .cache/x.vrm seraphine                             # → public/assets/models/vrm/
```

## If it looks wrong

| You see | Look for |
| --- | --- |
| "Melted plastic", soft patches on the face | shade that models the cheeks: flatten the normals, keep the paint one tone |
| Straight pieces along jaw or nose | too few triangles: `kit.rounder` |
| Blotches near the jaw or temple | paint on the front-seen chart that depends on depth; two surfaces share those pixels |
| Hair like a comb or a helmet | too many thin strokes; masses not parted |
| A lock across the eye at three quarters | the hair stands too far off the face: lay it to the temples |
| A pale or olive edge on dark hair | light added in white: it must be the hair's own colour (`finish` in `materials.ts`) |
| Locks that look like leaves or worms | ink round their roots; too thin and round: broad, flat, the root melts into the mass |
| Lashes or eye whites through the cheek | sink them (`FACE_FAR` in `drawnFace.ts`, the white's outer corner) |
