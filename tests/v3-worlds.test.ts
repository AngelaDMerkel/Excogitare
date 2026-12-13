import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCiv5Map, serializeCiv5Map } from '../lib/civ5-map.ts';
import { generateV3 } from '../lib/v3/generate.ts';
import { normalizeV3Request } from '../lib/v3/request.ts';
import { compileV3Plan } from '../lib/v3/plan.ts';
import { adjacency, components, distance } from '../lib/v3/spatial.ts';
import { bottlenecks, routeControl, majorOrigins, openingAreas } from '../lib/v3/openings.ts';

const world = (parameters = {}, seed = 'world-sample-0') =>
  generateV3({ mode: 'STANDARD', parameters: { size: 'TINY', ...parameters } }, seed);

test('Unchanged Standard settings span native models, basins, island chains and strategic crossings', () => {
  const plans = Array.from({ length: 150 }, (_, i) => compileV3Plan(normalizeV3Request({ mode: 'STANDARD' }, 'sample' + i)));
  assert.equal(new Set(plans.map(plan => plan.recipe.engine)).size, 4);
  assert.ok(new Set(plans.map(plan => plan.recipe.mapType)).size >= 15);
  const results = Array.from({ length: 7 }, (_, i) => world({}, 'world-sample-' + i));
  const regions = results.map(r => r.provenance.assessment.regions);
  assert.ok(regions.some(r => r.enclosedSeas > 0));
  assert.ok(regions.some(r => r.landmasses <= 4) && regions.some(r => r.landmasses >= 10));
  assert.ok(regions.some(r => r.seaGates > 0 && r.landGates > 0));
  for (const { map, provenance } of results) {
    assert.ok(provenance.assessment.starts.every(s => s.earlyStrategicUnits === 4 && s.bonus === 2 && s.luxury === 1));
    const parsed = parseCiv5Map(serializeCiv5Map(map), 'world.Civ5Map');
    assert.equal(parsed.startLocations.length, 0);
    assert.equal(parsed.description, map.description);
    const routes = routeControl(parsed);
    assert.equal(routes.sea.size, provenance.assessment.regions.seaGates);
    assert.equal(routes.land.size, provenance.assessment.regions.landGates);
  }
});

test('Extreme aridity emerges from existing controls across multiple models', () => {
  const p = { climate: 'HOT', water: 'MINIMAL', challenge: 'HARSH' };
  const types = new Set<string>();
  let driest = 0;
  for (let i = 0; i < 5; i++) {
    const { map, provenance } = world(p, 'world-sample-' + i);
    types.add(provenance.plan.recipe.mapType);
    const graph = adjacency(map);
    const desert = map.tiles.filter(t => map.terrains[t.terrain] === 'TERRAIN_DESERT').length / map.tiles.length;
    driest = Math.max(driest, desert);
    const spring = (i: number) => map.features[map.tiles[i].feature] === 'FEATURE_OASIS';
    const pockets = components(graph, spring);
    assert.ok(pockets.length >= 2);
    for (const group of pockets) {
      assert.ok(group.length <= 2);
      assert.ok(group.some(j => graph[j].filter(k => map.tiles[k].elevation > 0).length >= 2));
      assert.ok(group.every(j => map.tiles[j].resource === 255 && !map.tiles[j].elevation));
      for (const other of pockets) if (group !== other) assert.ok(distance(map, group[0], other[0]) >= 5);
    }
    assert.ok(openingAreas(map).some(area => area.some(spring)));
    assert.ok(majorOrigins(map).every(j => !spring(j)));
  }
  assert.ok(driest > .9 && types.size > 2);
});

test('A strategic crossing needs substantial territory on both sides and no bypass', () => {
  const graph = Array.from({ length: 17 }, (_, i) => [i - 1, i + 1].filter(j => j >= 0 && j < 17));
  assert.deepEqual([...bottlenecks(graph, () => true)], [8]);
  graph[0].push(16); graph[16].push(0);
  assert.equal(bottlenecks(graph, () => true).size, 0);
});

test('Standard retries incompatible geography without relaxing the selected settings', () => {
  const request = normalizeV3Request({ mode: 'RANDOMISE' }, 'world-sample-6');
  const { provenance } = generateV3(request);
  assert.deepEqual(provenance.request, request);
  assert.equal(provenance.assessment.starts.length, 6);
  assert.equal(provenance.assessment.mountainPercent, 0);
});

test('Asymmetry trades measured land exposure for resources while retaining early essentials', () => {
  for (const water of ['LOW', 'MODERATE', 'HIGH']) {
    const { provenance, map } = world({ water, openings: 'ASYMMETRIC' }, 'Approaches');
    const { starts } = provenance.assessment;
    const poor = starts.filter(s => !s.luxury), rich = starts.filter(s => s.luxury === 2);
    assert.ok(poor.length && poor.length === rich.length);
    assert.ok(starts.every(s => s.earlyStrategicUnits === 4 && s.reachableLand >= 12));
    assert.ok(Math.max(...poor.map(s => s.exposure)) + 3 <= Math.min(...rich.map(s => s.exposure)));
    assert.ok(Math.max(...poor.map(s => s.bonus)) < Math.min(...rich.map(s => s.bonus)));
    assert.equal(provenance.balance.normalized, false);
    assert.match(map.description, /Exposed and rich/);
    const request = normalizeV3Request({ mode: 'RANDOMISE' }, water);
    assert.ok(request.mode === 'STANDARD' && request.parameters.openings === 'BALANCED');
  }
});

test('Redistribution preserves each opening on all 36 review worlds and asymmetric terrain', async () => {
  const { refineGlobal, refineLocal } = await import('../lib/v3/refine.ts');
  const { reconstructCiv5RiverEdgeSystems } = await import('../lib/rivers.ts');
  const cases = Array.from({ length: 12 }, (_, i) => ({ seed: 'review-drainage-' + i, p: { size: 'TINY' } as object }));
  for (let i = 0; i < 6; i++) for (const profile of [{}, { water: 'OCEANIC', isolation: 'HIGH' }, { mountains: 'MANY', isolation: 'HIGH' }, { isolation: 'LOW', competition: 'INTENSE' }]) {
    cases.push({ seed: 'rebuild-review-' + i, p: { size: 'SMALL', ...profile } });
  }
  cases.push({ seed: 'Approaches', p: { openings: 'ASYMMETRIC' } });
  for (const { seed, p } of cases) {
    const { map } = world(p, seed);
    const moved = refineGlobal(map, { resources: 'redistribute', climate: 'unchanged', vegetation: 'unchanged', relief: 'unchanged', strength: 'moderate' });
    assert.ok(moved.movedResources > 0, seed);
    for (const area of openingAreas(map)) {
      const budget = (tiles: typeof map.tiles) => area.filter(i => tiles[i].resource !== 255).map(i => [tiles[i].resource, tiles[i].resourceAmount]).sort();
      assert.deepEqual(budget(moved.map.tiles), budget(map.tiles), seed);
    }
    for (const s of map.startLocations) {
      const i = s.y * map.width + s.x;
      assert.deepEqual(moved.map.tiles[i], map.tiles[i]);
    }
    if (seed.startsWith('review-drainage')) {
      const sources = reconstructCiv5RiverEdgeSystems(map).flatMap(s => s.sourceTileIndices);
      if (seed === 'review-drainage-0') assert.ok(sources.length > 0);
      const lower = refineLocal(map, 'pass', map.tiles.map((_, i) => i), 'strong');
      const flatter = refineGlobal(map, { resources: 'unchanged', climate: 'unchanged', vegetation: 'unchanged', relief: 'flatter', strength: 'strong' });
      for (const i of sources) {
        assert.equal(lower.map.tiles[i].elevation, 2);
        assert.equal(flatter.map.tiles[i].elevation, 2);
      }
    }
  }
});

test('Advanced preserves engine-authored content after native placement', async () => {
  const { generateMapFoundation } = await import('../lib/map-generator.ts');
  for (const preset of ['MYTHIC_REGIONS', 'OPPOSING_FRONTS', 'DYNAMIC_EARTH', 'CONTINENTS']) {
    const input = { mode: 'ADVANCED', generationStyle: 'STRATEGIC', options: { preset, size: 'TINY', players: 4, cityStates: 2 }, recipe: { archetype: 'EXISTING' } };
    const { map, provenance } = generateV3(input, 'native-sites');
    const native = generateMapFoundation(map.recipe!, undefined, { fieldConstruction: 'BRANCHING', coordinateSpace: 'HEX' });
    const content = (tiles: typeof map.tiles) => tiles.map(t => [t.wonder, t.improvement, t.resource, t.resourceAmount]);
    assert.deepEqual(content(map.tiles), content(native.tiles), preset);
    assert.equal(provenance.balance.changedTiles, 0);
  }
});
