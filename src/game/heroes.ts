import type { HeroId } from './types';

export interface HeroDefinition {
  id: HeroId;
  name: string;
  tagline: string;
  accent: string;
  accentRgb: string;
}

export const HEROES: Record<HeroId, HeroDefinition> = {
  seraphine: {
    id: 'seraphine',
    name: 'Seraphine',
    tagline: 'The last hymn.',
    accent: '#f2d18b',
    accentRgb: '242, 209, 139',
  },
  elian: {
    id: 'elian',
    name: 'Elian',
    tagline: 'The last flame.',
    accent: '#e2ad72',
    accentRgb: '226, 173, 114',
  },
};

export const HERO_ORDER: HeroId[] = ['seraphine', 'elian'];

export function isHeroId(value: unknown): value is HeroId {
  return value === 'seraphine' || value === 'elian';
}
