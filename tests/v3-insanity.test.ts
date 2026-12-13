import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoMap, parseCiv5Map, serializeCiv5Map } from '../lib/civ5-map.ts';
import { generateV3 } from '../lib/v3/generate.ts';
import { normalizeV3Request } from '../lib/v3/request.ts';
import { reconstructCiv5RiverEdgeSystems } from '../lib/rivers.ts';
import { adjacency } from '../lib/v3/spatial.ts';
import { extremeClimate, faultFields, openIcePassages, reshapeCoasts } from '../lib/v3/insanity.ts';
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

test('Surprise is local to Insanity, preserves overrides and replays the same landscape', () => {
  const input = { mode: 'STANDARD', generationStyle: 'INSANITY', parameters: {
    water: 'SURPRISE', mountains: 'NONE', players: 2, size: 'TINY', geometry: 'WIDE',
  } };
  const request = normalizeV3Request(input, 'insanity-3');
  assert.ok(request.mode === 'STANDARD');
  assert.deepEqual(request.surprise, ['water', 'climate']);
  assert.deepEqual(normalizeV3Request(structuredClone(request)), request);
  assert.equal(request.parameters.mountains, 'NONE');
  assert.throws(() => normalizeV3Request({ ...input, generationStyle: 'CLASSIC' }, 'test'), /water/);
  assert.throws(() => normalizeV3Request({ ...input, surprise: ['players'] }, 'test'), /Surprise/);
  const { map, provenance } = generateV3(request);
  assert.equal(provenance.assessment.mountainPercent, 0);
  assert.equal(provenance.assessment.starts.length, 2);
  assert.ok(map.width > map.height);
  assert.deepEqual(generateV3(input, 'insanity-3').map.tiles, map.tiles);
});

test('Insanity on the same Standard controls produces contrasting worlds with legal, balanced openings', () => {
  const seen = new Set<string>();
  const water: number[] = [];
  for (const i of [0, 1, 2, 3, 5, 7]) {
    const { map, provenance: p } = generateV3({ mode: 'STANDARD', generationStyle: 'INSANITY' }, 'insanity-' + i);
    assert.equal(p.version, '7');
    assert.ok(p.plan.regime && p.plan.premise.includes(p.plan.regime));
    seen.add(p.plan.regime);
    water.push(p.assessment.waterPercent);
    assert.ok(p.assessment.accepted && p.assessment.coastlines.accepted);
    assert.ok(p.climate.reshapedTiles && p.climate.reshapedTiles > 0);
    assert.ok(p.assessment.starts.every(s => s.earlyStrategicUnits === 4 && s.bonus === 2 && s.luxury === 1));
    for (const r of reconstructCiv5RiverEdgeSystems(map)) {
      assert.ok(r.directedToOutlet && r.acyclic && !r.deadEndVertices.length && !r.waterInteriorVertices.length);
    }
    const parsed = parseCiv5Map(serializeCiv5Map(map), map.name);
    assert.deepEqual(parsed.tiles.map(t => [t.terrain,t.elevation,t.resource,t.feature,t.river]),
      map.tiles.map(t => [t.terrain,t.elevation,t.resource,t.feature,t.river]));
  }
  assert.equal(seen.size, 6);
  assert.ok(Math.max(...water) - Math.min(...water) > 65);
});

test('Advanced Insanity preserves its explicit native controls and has an independent replay', () => {
  const input = { mode: 'ADVANCED', generationStyle: 'INSANITY', options: {
    seed: 'insanity-3', engine: 'PHYSICAL', preset: 'DYNAMIC_EARTH', size: 'TINY',
    players: 3, cityStates: 1, waterPercent: 52, mountainPercent: 15, wrapType: 'EAST_WEST',
  } };
  const { map, provenance } = generateV3(input);
  assert.equal(provenance.plan.recipe.mapType, 'DYNAMIC_EARTH');
  assert.equal(provenance.plan.recipe.engine, 'PHYSICAL');
  assert.ok(map.wraps);
  assert.equal(map.startLocations.length, 4);
  assert.ok(Math.abs(provenance.assessment.waterPercent - 52) < .1);
  assert.equal(provenance.climate.reshapedTiles, 0);
  assert.ok(provenance.climate.changedTiles > 0);
  assert.deepEqual(generateV3(provenance.request).map.tiles, map.tiles);
  assert.notDeepEqual(generateV3({ ...input, generationStyle:'STRATEGIC' }).map.tiles, map.tiles);
});

test('Insanity keeps existing routes and opens a warm crossing only through otherwise impassable ice', () => {
  const map = fixture(18, 10);
  map.features = ['FEATURE_ICE'];
  map.startLocations = [3,14].map((x,player) => ({ x, y:4, player, team:player, playable:true, cityState:false, civilization:'', leader:'' }));
  const temperatures = map.tiles.map((tile, i) => {
    tile.terrain = i % 18 === 8 ? 1 : 2;
    if (tile.terrain === 1) tile.feature = 0;
    return i === 8 + 18 * 7 ? .12 : 0;
  });
  assert.equal(openIcePassages(map, temperatures), 1);
  assert.equal(map.tiles[8 + 18 * 7].feature, 255);
  assert.equal(openIcePassages(map, temperatures), 0);
  const { provenance } = generateV3({ mode:'STANDARD', generationStyle:'INSANITY' }, 'insanity-14');
  assert.ok(provenance.climate.openedIceTiles);
  assert.ok(provenance.assessment.strategy.openings.every(o => o.unreachable === 0));
});
