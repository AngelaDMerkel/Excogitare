import type { StandardParameters } from './request.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';

// Each regime couples its sea level, high ground and climate. Its fields
// are evaluated in physical hex space on the native grid.
const regimes = {
  'Drowned faults': { water: ['HIGH','OCEANIC'], mountains: ['FEW','MODERATE','MANY'], climate: ['COOL','TEMPERATE','WARM'] },
  'Cloud forests': { water: ['LOW','MODERATE'], mountains: ['MANY','EXTREME'], climate: ['WARM','HOT'] },
  'Winter interior': { water: ['LOW','MODERATE'], mountains: ['FEW','MANY'], climate: ['COLD','COOL'] },
  'Salt wastes': { water: ['MINIMAL','LOW'], mountains: ['FEW','MODERATE','MANY'], climate: ['HOT','WARM'] },
  'Volcanic islands': { water: ['HIGH','OCEANIC'], mountains: ['MODERATE','MANY'], climate: ['WARM','TEMPERATE'] },
  'Divided skies': { water: ['LOW','MODERATE','HIGH'], mountains: ['FEW','MODERATE','MANY'], climate: ['TEMPERATE','COOL','WARM'] },
} as const;
export type Regime = keyof typeof regimes;
export const landscapeKeys = ['water','mountains','climate'] as const;
export type LandscapeKey = typeof landscapeKeys[number];

export function insanityLandscape(seed: string) {
  const pick = <T>(values: readonly T[], key: string): T =>
    values[Math.floor(values.length * deterministicPassSeed(seed, 'V3:insanity:' + key, 1) / 4294967296)];
  const regime = pick(Object.keys(regimes) as Regime[], 'regime');
  const choices = regimes[regime];
  const settings: Pick<StandardParameters, LandscapeKey> = {
    water: pick(choices.water, 'water'), mountains: pick(choices.mountains, 'mountains'), climate: pick(choices.climate, 'climate'),
  };
  return { regime, settings };
}
