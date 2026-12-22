/**
 * HUD, class-select and cut-in portraits, rendered from the hero lab
 * (`npm run portraits`, and `-- --rig vrm` for the anime heroes, #75).
 */
import type { ClassId, HeroId } from '../game/types';
import { vrmRigRequested } from '../visuals/vrm/flag';
import portraitMage from '../assets/seraphine-bust.webp';
import portraitWarrior from '../assets/seraphine-warrior-bust.webp';
import portraitRanger from '../assets/seraphine-ranger-bust.webp';
import portraitElianMage from '../assets/elian-mage-bust.webp';
import portraitElianWarrior from '../assets/elian-warrior-bust.webp';
import portraitElianRanger from '../assets/elian-ranger-bust.webp';
import fullSeraphine from '../assets/seraphine-full.webp';
import fullElian from '../assets/elian-full.webp';
import vrmMage from '../assets/vrm/seraphine-bust.webp';
import vrmWarrior from '../assets/vrm/seraphine-warrior-bust.webp';
import vrmRanger from '../assets/vrm/seraphine-ranger-bust.webp';
import vrmElianMage from '../assets/vrm/elian-mage-bust.webp';
import vrmElianWarrior from '../assets/vrm/elian-warrior-bust.webp';
import vrmElianRanger from '../assets/vrm/elian-ranger-bust.webp';
import vrmFullSeraphine from '../assets/vrm/seraphine-full.webp';
import vrmFullElian from '../assets/vrm/elian-full.webp';

const vrm = vrmRigRequested();

export const HERO_PORTRAITS: Record<HeroId, Record<ClassId, string>> = vrm
  ? {
      seraphine: { mage: vrmMage, warrior: vrmWarrior, ranger: vrmRanger },
      elian: { mage: vrmElianMage, warrior: vrmElianWarrior, ranger: vrmElianRanger },
    }
  : {
      seraphine: { mage: portraitMage, warrior: portraitWarrior, ranger: portraitRanger },
      elian: { mage: portraitElianMage, warrior: portraitElianWarrior, ranger: portraitElianRanger },
    };

export const HERO_FULL: Record<HeroId, string> = vrm
  ? { seraphine: vrmFullSeraphine, elian: vrmFullElian }
  : { seraphine: fullSeraphine, elian: fullElian };
