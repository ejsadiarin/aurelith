/**
 * Weapons, worn things, food and finds on clear ground: their rendered pictures (things.ts) with the light each gives off.
 * The slot behind them shows their rarity. `shown(p, light, 1 when the lower left end fades out)`.
 */
export const ITEMS: Record<string, string> = {
  katana: 'shown(p, vec3(0.1, 0.9, 0.75), 1.0)',
  longsword: 'shown(p, vec3(1.0, 0.75, 0.3), 1.0)',
  twinblades: 'shown(p, vec3(0.2, 0.95, 0.5), 0.0) * smoothstep(-1.0, -0.72, p.y)',
  greataxe: 'shown(p, vec3(1.0, 0.36, 0.1), 1.0)',
  spear: 'shown(p, vec3(0.2, 0.62, 1.0), 1.0)',
  staff: 'shown(p, vec3(1.0, 0.66, 0.2), 1.0)',
  wand: 'shown(p, vec3(1.0, 0.45, 0.8), 1.0)',
  runehands: 'shown(p, vec3(0.62, 0.3, 1.0), 0.0)',
  bow: 'shown(p, vec3(0.7, 0.9, 0.5), 0.0)',
  offhand: 'shown(p, vec3(0.2, 0.55, 1.0), 0.0)',
  robe: 'shown(p, vec3(0.5, 0.35, 1.0), 0.0)',
  circlet: 'shown(p, vec3(0.4, 0.65, 1.0), 0.0)',
  charm: 'shown(p, vec3(1.0, 0.6, 0.2), 0.0)',
  draught: 'shown(p, vec3(1.0, 0.45, 0.1), 0.0)',
  fish: 'shown(p, vec3(0.3, 0.7, 0.8), 0.0)',
  meat: 'shown(p, vec3(0.8, 0.4, 0.15), 0.0)',
  apple: 'shown(p, vec3(0.9, 0.25, 0.15), 0.0)',
  glass: 'shown(p, vec3(0.25, 0.9, 0.8), 0.0)',
  shell: 'shown(p, vec3(1.0, 0.62, 0.34), 0.0)',
  mooncap: 'shown(p, vec3(0.35, 0.72, 1.0), 0.0)',
};
