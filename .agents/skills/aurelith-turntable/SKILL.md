---
name: aurelith-turntable
description: Capture a raw full rotation in Hero Lab for a VRM silhouette review, or compare Seraphine's current idle with a breathing study.
---

# Review the whole figure

Use the anime-character checks for face, locks, costume and proportions. Keep a raw orbit at each stage. Record the model revision. Never replace an approved asset during review.

From the game root with dependencies installed, run `npm run dev`. In another terminal with FFmpeg and Playwright Chromium available, choose one take.

```sh
node scripts/seraphine-study.mjs orbit seraphine
node scripts/seraphine-study.mjs orbit elian
VRM=/assets/models/vrm/seraphine-field.vrm node scripts/seraphine-study.mjs orbit
node scripts/seraphine-study.mjs baseline
node scripts/seraphine-study.mjs breath
```

Set SMOKE_URL to the local Vite origin if the port differs from 5173. CHROME_BIN can select system Chromium. DRAFT=1 reduces the shadow map and skips a redundant render on software WebGL. A GPU is needed to judge frame time. The breathing study requires the Vite dev server and the current manner.ts shape. It changes only that browser's response.

Check .shots/{seraphine,elian,custom}/ for the MP4 and numbered frames. Save each take elsewhere before reusing its name. Orbit is six seconds at 20 fps. Check all four quarters for heels, ear tips, hair layers, grip and staff crown. Fixed framing fits Seraphine. Recheck taller bodies. The camera wraps without repeating frame zero, but live idle and cloth may cross the seam.

Compare the two four-second close-ups at normal speed. Watch for a steady gaze, chest leading the shoulders, no whole-body bob, and a relaxed return. Preview motion is sampled at 15 fps. Get owner feedback before integrating.

When testing an idle, check keys at bake time. The VRM retargeter creates the clip before playback. A clock set only during capture cannot drive it. The four-second study checks the initial rest, peak at 1.6 s and return at 4 s on both idle clips. Frame zero of the movie comes after warmup and can start midway through the breath. Compare a fixed-camera baseline and the experiment, then check the full-body grip separately before shipping.
