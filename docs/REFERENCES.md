# Outside repositories, weighed (2026-12-24)

The owner sent a list of 20 game-making repositories. Read, not run. The bar: it must raise quality or save real work.

| Repository | Verdict | Why |
| --- | --- | --- |
| Mesh2Motion | **use** | CC0 art, MIT code. About 230 human clips on nearly our skeleton (53 of 54 bones by name; rest poses differ up to 28° at the neck, so retarget by the rest difference). Animated fox, cat, dog, seagull, eagle, horse, whale. Raw copy in `.cache/assets-src/mesh2motion` (commit in `COMMIT`) |
| Three.js, three-vrm, Rapier | in use | three 0.188 is out (we have 0.187), three-vrm 3.7 (we have 3.6): update on its own, with all checks (#146) |
| Three.js Game Skills | **a few ideas (#147)** | good notes on effects: a 50–110 ms dip before the hit, a different silhouette for every skill, curl-flow noise. The rest (shake, hitstop, impact frames, depth-soft particles) we have. Not installed: its director would steer over our own rules |
| Colyseus | **later** | the likely server for multiplayer; needs our combat rules on a server first |
| Tauri, Capacitor, butler | **later** | packing and uploading. Electron was chosen for desktop (#67): it ships one known Chromium, Tauri uses each system's own web view |
| ACE-Step 1.5 | **a trial (#144)** | could run on the laptop (its smallest model fits 8 GB). Generated songs instead of composed ones; its own notes warn of likeness to existing music. Our pieces are written, tuned and CC0 |
| three.quarks | no | sprite particles; the matter kit (baked fire, water, ice) is a step above, and two particle systems cost twice |
| EZ-Tree | no | realistic trees; ours are painted, with leaf sprays and wind |
| Yuka | no | last commit January 2023; our Hollow already take turns, circle and keep apart |
| Jolt | no | Rapier does all we need; a swap would risk every destruction check |
| Tone.js | no | our sampler and conductor do this already |
| Phaser, Tiled, Pixelorama | no | for 2D games |
| Godogen, Claude Code Game Studios | no | for starting a new game, or running a studio of agents; ours has its playbook |

## What to take from Mesh2Motion, in this order

1. **Creatures (#140)**: seagulls on the beach and pier, foxes in Emberwick and the woods, cats and dogs in the village,
   horses on the open land, an eagle over the peaks, a whale far out. Repaint them in our materials; judge each beside the heroes.
2. **People (#141)**: sit, talk, wave, fish, water the garden, sweep, dance, relaxed and formal walks.
3. **Heroes (#143)**: feminine walk and run for Seraphine, spear idle and run, dodges to each side, swimming, gliding.
   A clip replaces ours only when it looks better side by side in the hero lab.
