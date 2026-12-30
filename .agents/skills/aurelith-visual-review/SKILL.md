---
name: aurelith-visual-review
description: Compare current world captures and full-length motion references before proposing art changes.
---

# World and motion review

Confirm which captures the owner considers current. Keep private sources, derived boards and notes together outside this checkout. Record source revision, hour, weather, lens and character if known. Flag missing metadata.

1. Read the route over time before looking at known defects. Count the sheets needed from the duration. Check the tail. Use a fresh output folder per clip.
2. Pair scenes by task (crest, road, threshold, plaza). Match scale and weather if possible. When angles differ, distinguish staging from geometry.
3. Extract a full frame for material checks and a short sequence for movement. Use the same time interval on both sides. A still cannot prove a frame-time problem.
4. Show both full frames with filename and time. Number matching details on both, leaving edges visible. Say what survives at thumbnail size, where the eye goes next, and what to change first.
5. Revisit the same camera in sun, rain and darkness. Then compare the findings against known issues. Ask for one decision and leave the approved version intact.

With VIDEO, OUT and SECOND set to a clip, fresh output directory and chosen timestamp, run from a private working directory.

```sh
mkdir -p "$OUT"
ffprobe -v error -show_entries format=duration "$VIDEO"
ffmpeg -i "$VIDEO" -vf 'fps=1,scale=160:-2,tile=10x10' "$OUT/route-%03d.jpg"
ffmpeg -ss "$SECOND" -i "$VIDEO" -frames:v 1 -q:v 2 "$OUT/detail.jpg"
ffmpeg -ss "$SECOND" -i "$VIDEO" -vf 'fps=8,scale=320:-2,tile=4x3' -frames:v 1 "$OUT/motion.jpg"
```

No GPU needed for the review. Reproduce suspected shimmer and performance changes on hardware with matched routes and frame-time logs.
