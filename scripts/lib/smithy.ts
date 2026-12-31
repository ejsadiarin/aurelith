import { kingdomPlan, KINGDOM } from '../../src/world/kingdom/plan';

const shop = kingdomPlan(() => KINGDOM.capital.level, 'built').city.find((s) => s.name === 'cd-shop-smith')!;
/** A place in the smith's shop, world: metres in its own space (`FORGE`, src/world/kingdom/smithWork.ts). */
export const smithy = (x: number, y: number, z: number): [number, number, number] => [shop.x + Math.cos(shop.yaw) * x + Math.sin(shop.yaw) * z, shop.y + y, shop.z - Math.sin(shop.yaw) * x + Math.cos(shop.yaw) * z];
