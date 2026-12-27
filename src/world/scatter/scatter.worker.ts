import { Terrain } from '../Terrain';
import { scatter } from './rules';
import { landSampler, type Obstacles } from './sampler';

self.onmessage = (event: MessageEvent<{ seed: number; obstacles: Obstacles }>) => {
  const { seed, obstacles } = event.data;
  const land = new Terrain();
  for (const [x, z, inner, outer] of obstacles.held) land.protect(x, z, inner, outer);
  (self as unknown as Worker).postMessage(scatter(seed, landSampler(land, obstacles)));
};
