---
name: anime-character
description: Build or change an anime character model for AURELITH (heroes such as Seraphine and Elian, rivals, villagers, their outfits) from model sheets, in the Genshin Impact / Wuthering Waves look the owner approved. Use for any work on a character's body, face, hair, clothes, colours or shading. Not for props (blender-prop) and not for bosses, which use their concept's own Blender model.
---

Read `docs/CHARACTERS.md` in full before you touch a character. It holds the target look, the working order, the commands, the traps and the
checks, learned over four rounds on Seraphine.

The three rules that saved the most time:

1. No model without sheets at one scale. If they are missing, ask the owner for them (the list is in the guide).
2. Compare in the drawing's own stance and measure (`scripts/sheet-look.ts`, `scripts/sheet-diff.py`) before judging by eye.
3. Measured is not yet right: shade warm and soft, few long strokes, ink round the big shapes only.
