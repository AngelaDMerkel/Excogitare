import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoMap } from '../lib/civ5-map.ts';
import { adjacency } from '../lib/v3/spatial.ts';
import { extremeClimate, faultFields, reshapeCoasts } from '../lib/v3/insanity.ts';
import { insanityLandscape } from '../lib/v3/insanity-plan.ts';

function fixture(width = 60, height = 40, wraps = false) {
  const tiles = Array.from({ length: width * height }, (_, i) => ({
    terrain: i % width < width / 2 ? 0 : 2, feature: 255, wonder: 255, resource: 255,
    resourceAmount: 0, river: 0, elevation: 0, continent: i % width < width / 2 ? 0 : 1,
  }));
  return { ...createDemoMap(), width, height, wraps, tiles,
    terrains: ['TERRAIN_OCEAN','TERRAIN_COAST','TERRAIN_GRASS','TERRAIN_PLAINS'] };
}

test('Insanity rearranges coasts in hex space without spending extra water or moving protected tiles', () => {
  for (const map of [fixture(), fixture(40, 40, true), fixture(130, 12)]) {
    const graph = adjacency(map), fields = faultFields(map, 410);
    assert.deepEqual(fields, faultFields(map, 410));
    const before = structuredClone(map);
    const locked = Uint8Array.from(map.tiles, (_, i) => Number(i % 17 === 0));
    const changed = reshapeCoasts(map, graph, 'Drowned faults', fields, locked);
    // This fixture has one straight shoreline (two with wrapping).
    // Its length is independent of the amount of inland space on a Ribbon.
    assert.ok(changed >= map.height * (map.wraps ? 2 : 1));
    assert.equal(changed, map.tiles.filter((t,i) => (t.terrain < 2) !== (before.tiles[i].terrain < 2)).length);
    assert.equal(map.tiles.filter(t => t.terrain < 2).length, map.tiles.length / 2);
    for (const i of locked.keys()) if (locked[i]) assert.deepEqual(map.tiles[i], before.tiles[i]);
  }
});

test('Insanity climates respond to real shorelines and ridges', () => {
  const map = fixture(), graph = adjacency(map), fields = faultFields(map, 414);
  const temperatures = map.tiles.map(() => .5), moisture = temperatures.slice();
  extremeClimate(map, graph, 'Winter interior', fields, temperatures, moisture, 0, .8);
  const mean = (data: number[], x: number) => data.filter((_, i) => i % map.width === x).reduce((sum, v) => sum + v) / map.height;
  assert.ok(mean(temperatures,30) > mean(temperatures,54) + .3);
  map.tiles.forEach((t,i) => { if (i % 60 === 48) t.elevation = 2; });
  extremeClimate(map, graph, 'Cloud forests', fields, temperatures, moisture, 0, .8);
  assert.ok(mean(moisture,47) > mean(moisture,39) + .25);
  const regimes = new Set(Array.from({ length: 64 }, (_,i) => insanityLandscape('variety-' + i).regime));
  assert.equal(regimes.size, 6);
});
