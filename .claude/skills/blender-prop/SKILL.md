---
name: blender-prop
description: Make or change a 3D prop, building piece or other static model for AURELITH with a headless Blender script, and get it into the game. Use for any new static model, or to replace a procedural prop with a better one. Not for characters (VRM, #75) or terrain.
---

# Blender prop → game

Blender runs headless from a committed Python script; nobody opens the UI. Worked example: `assets-src/blender/props/crate.py`.

1. **Script.** Add `assets-src/blender/props/<name>.py`. Use `Model` from `lib/aurelith.py`: `box`, `extrude`, or `add` with your own vertices and faces.
   - Metres, Z up, base at z = 0, front facing -Y (the exporter converts to Y up, front +Z).
   - One real-world piece = one part (a plank, a post). The game slices and shatters part by part, so every part must be closed; `add` raises if it isn't.
   - `solid=True` on the few parts that should collide. Fewer is better.
   - Colours from `PAL` (mirrors `src/world/palette.ts`), one per part. `wobble` gives hand-cut corners, `ground_shade` darkens the base.
2. **Budget.** Give the prop its class in `CLASS` in `scripts/assets/build-blender.ts` (small 500, large 3,000, building 12,000 triangles).
3. **Build.** `npm run assets:blender -- <name>`. **Look at the preview PNG** it prints, fix, repeat. Send the final one to the owner.
4. **Register.** An entry in `src/assets/AssetManifest.ts` (`prop-<name>`), the id in `PROP_ASSETS` in `src/world/props/PropKit.ts`.
5. **Use it.** In the prop's builder (`src/world/village/prefabs.ts`): `propModel('<name>')`, then `addPropModel`; keep the procedural version below it as the fallback. The world is built before assets load, so `World.adoptPropModels` swaps the model in at boot. A new kind of prop outside `PREFABS` needs its own swap.
6. **Verify.** Extend `tests/propKit.test.ts` and `scripts/props-check.ts`, then `npm run build && npm run props:check`. Look at the shots.
7. **Record.** A row in `ASSETS.md` (own work, the script as the source).

Many copies on screen: use `InstancedMesh` as in `src/world/scatter/ScatterField.ts`. Every prop in `Destruction` is one draw call.

Fedora's Blender prints an OpenColorIO version error at start. It only touches render colour management; exported colours are right.
