import type { ElementId } from '../../../combat/elements/types';
import type { Matter } from '../matter/Matter';
import { chips, puff, sparks } from './bladeArts';
import { needle } from './steelArts';

/** #230: what flies off a body that is struck: a few hot threads the way the blow went, and a little of what struck. */
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** `heft` 0…2: how heavy the blow was; `again`: one of many in a row, so only a thread or two. */
export function hitSpray(m: Matter, x: number, y: number, z: number, dx: number, dz: number, element: ElementId | null, color: number, heft: number, again: boolean): void {
  const n = again ? 2 : Math.round(4 + heft * 3);
  for (let i = 0; i < n; i++) {
    const side = rnd(-1, 1);
    const far = rnd(0.5, 1) * (again ? 0.7 : 0.9 + heft * 0.45);
    const ux = dx * 0.75 - dz * side * 0.8;
    const uz = dz * 0.75 + dx * side * 0.8;
    needle(m, x + ux * 0.12, y, z + uz * 0.12, x + ux * far, y + rnd(-0.35, 0.8) * far, z + uz * far, again ? 0.025 : 0.04, rnd(0.14, 0.24), i % 3 ? color : 0xfff4e0, 2.1, 0, 0.8);
  }
  if (again) return;
  switch (element) {
    case null:
    case 'solar':
      sparks(m, x, y, z, 0.7 + heft * 0.35);
      break;
    case 'tide':
      m.splash(x, y - 0.3, z, 0.35 + heft * 0.2, dx * 2, dz * 2);
      break;
    case 'frost':
      for (let i = 0; i < 4 + heft * 3; i++) m.flakes.spawn({ kind: 'stone', x, y, z, vx: dx * rnd(1, 4) + rnd(-1.6, 1.6), vy: rnd(1, 3.4), vz: dz * rnd(1, 4) + rnd(-1.6, 1.6), size: rnd(0.05, 0.13), life: rnd(0.6, 1.1), color: 0xcdeeff });
      break;
    case 'stone':
      chips(m, x, y, z, Math.round(4 + heft * 3), 3.4, dx * 0.5, dz * 0.5, 0.09);
      break;
    case 'gale':
      puff(m, x, y, z, dx * 3, 0.6, dz * 3, 0.35 + heft * 0.15, 0.4, 0.4, 0xdfe8e2);
      break;
  }
}
