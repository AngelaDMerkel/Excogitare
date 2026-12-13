import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoMap, type Civ5Map } from '../lib/civ5-map.ts';
import { adjacency, components } from '../lib/v3/spatial.ts';
import { climateRegions } from '../lib/v3/regions.ts';

function fixture(width = 36, height = 24): Civ5Map {
  return { ...createDemoMap(), width, height, wraps: false, startLocations: [], cities: [], structure: undefined,
    terrains: ['TERRAIN_OCEAN','TERRAIN_COAST','TERRAIN_GRASS','TERRAIN_PLAINS','TERRAIN_DESERT','TERRAIN_TUNDRA','TERRAIN_SNOW'],
    features: ['FEATURE_FOREST','FEATURE_JUNGLE','FEATURE_MARSH','FEATURE_ICE','FEATURE_OASIS'],
    tiles: Array.from({length: width * height}, () => ({ terrain: 2, elevation: 0, feature: 255, resource: 255, resourceAmount: 0, wonder: 255, river: 0, continent: 1 })) };
}

test('Climate regions are contiguous, seeded and bounded by actual shorelines', () => {
  const m = fixture(), g = adjacency(m);
  m.tiles.forEach((t, i) => { if (i % m.width === 15) t.terrain = 1; if (i % m.width === 25) t.elevation = 2; });
  const build = (seed: number, contrast: number) => climateRegions(m,g,seed,g.map(()=>.5),g.map(()=>.5),contrast);
  const a = build(91, 1.6), b = build(91, .18);
  assert.deepEqual(build(91, 1.6), a);
  assert.notDeepEqual(build(67, 1.6).owner, a.owner);
  assert.deepEqual(a.owner, b.owner);
  assert.ok(a.provinces.length >= 3);
  for (const [id, province] of a.provinces.entries()) {
    const members = components(g, i => a.owner[i] === id);
    assert.equal(members.length, 1);
    assert.equal(members[0].length, province.area);
    assert.equal(members[0].some(i => m.tiles[i].terrain < 2), false);
  }
  const variation = (r: typeof a) => r.provinces.reduce((sum, p) => sum + Math.abs(p.moisture - .5), 0);
  assert.ok(variation(a) > variation(b) * 3);
});
