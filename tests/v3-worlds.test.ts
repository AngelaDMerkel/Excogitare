import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCiv5Map, serializeCiv5Map } from '../lib/civ5-map.ts';
import { isWaterTerrain } from '../lib/civ5-rules.ts';
import { generateV3 } from '../lib/v3/generate.ts';
import { normalizeV3Request, STANDARD_CHOICES } from '../lib/v3/request.ts';
import { adjacency, components, distance } from '../lib/v3/spatial.ts';
import { inspectEnvironment } from '../lib/v3/environments.ts';

const world = (environment: string, parameters = {}, seed = 'Drowned') =>
  generateV3({ mode: 'STANDARD', parameters: { size: 'TINY', environment, ...parameters } }, seed);

test('Standard landscapes replay, change with the seed and survive binary export', () => {
  for (const environment of STANDARD_CHOICES.environment.slice(1)) {
    const result = world(environment), { map, provenance } = result;
    assert.deepEqual(world(environment), result);
    assert.notDeepEqual(world(environment, {}, 'Second').map.tiles.map(t => [t.elevation, t.terrain]), map.tiles.map(t => [t.elevation, t.terrain]));
    assert.ok(provenance.assessment.geography);
    assert.ok(provenance.assessment.starts.every(s => s.earlyStrategicUnits === 4 && s.bonus === 2 && s.luxury === 1));
    const parsed = parseCiv5Map(serializeCiv5Map(map), 'world.Civ5Map');
    assert.deepEqual(inspectEnvironment(parsed, environment), { detail: provenance.assessment.geography, errors: [] });
    assert.equal(parsed.startLocations.length, 0);
    assert.equal(parsed.description, map.description);
  }
  assert.throws(() => world('CALDERA', { geometry: 'STRING' }), /rim/);
  assert.throws(() => world('OTHER'), /environment/);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const request = normalizeV3Request({ mode: 'RANDOMISE' }, String(i));
    if (request.mode === 'STANDARD') seen.add(request.parameters.environment);
  }
  assert.deepEqual(seen, new Set(STANDARD_CHOICES.environment));
});

test('Water sets desert spring frequency. Pockets have one or two tiles and shelter', () => {
  const counts = ['MINIMAL', 'OCEANIC'].map(water => {
    const { map } = world('DESERT', { water, mountains: 'MANY' });
    const graph = adjacency(map);
    assert.ok(map.tiles.every(t => !t.river && map.terrains[t.terrain] === 'TERRAIN_DESERT'));
    const pockets = components(graph, i => map.features[map.tiles[i].feature] === 'FEATURE_OASIS');
    assert.ok(pockets.length >= 2);
    for (const group of pockets) {
      assert.ok(group.length <= 2);
      assert.ok(group.some(i => graph[i].filter(j => map.tiles[j].elevation > 0).length >= 2));
      assert.ok(group.every(i => map.tiles[i].resource === 255 && !map.tiles[i].elevation));
      for (const other of pockets) if (group !== other) assert.ok(distance(map, group[0], other[0]) >= 5);
    }
    return pockets.length;
  });
  assert.ok(counts[1] > counts[0] * 2);
});

test('An impact rim separates the inner sea from the ocean. A broken rim fails assessment', () => {
  const { map, provenance } = world('CALDERA', { geometry: 'SQUARE', water: 'HIGH' });
  assert.ok(provenance.assessment.waterPercent >= 79);
  const seas = components(adjacency(map), i => isWaterTerrain(map, map.tiles[i]));
  assert.ok(seas[1].length > map.tiles.length * .15);
  for (let i = Math.floor(map.height / 2) * map.width; i < Math.floor(map.height / 2) * map.width + map.width; i++) map.tiles[i].terrain = 1;
  assert.ok(inspectEnvironment(map, 'CALDERA').errors.length);
});

test('Isolation narrows the crossing. Blocking the route rejects the resulting strait', () => {
  const open = world('STRAIT', { isolation: 'LOW' });
  const { map, provenance } = world('STRAIT', { isolation: 'HIGH' });
  assert.match(open.provenance.assessment.geography!, /3-hex/);
  assert.match(provenance.assessment.geography!, /1-hex/);
  const row = Math.floor(map.height / 2) * map.width;
  for (let i = row; i < row + map.width; i++) map.tiles[i].terrain = 2;
  assert.ok(inspectEnvironment(map, 'STRAIT').errors.length);
});

test('Asymmetry trades measured land exposure for resources while retaining early essentials', () => {
  for (const environment of STANDARD_CHOICES.environment) {
    const { provenance, map } = world(environment, { openings: 'ASYMMETRIC' }, 'Approaches');
    const { starts } = provenance.assessment;
    const poor = starts.filter(s => !s.luxury), rich = starts.filter(s => s.luxury === 2);
    assert.ok(poor.length && poor.length === rich.length);
    assert.ok(starts.every(s => s.earlyStrategicUnits === 4 && s.reachableLand >= 12));
    assert.ok(Math.max(...poor.map(s => s.exposure)) + 3 <= Math.min(...rich.map(s => s.exposure)));
    assert.ok(Math.max(...poor.map(s => s.bonus)) < Math.min(...rich.map(s => s.bonus)));
    assert.equal(provenance.balance.normalized, false);
    assert.match(map.description, /Exposed and rich/);
    const request = normalizeV3Request({ mode: 'RANDOMISE' }, environment);
    assert.ok(request.mode === 'STANDARD' && request.parameters.openings === 'BALANCED');
  }
});

test('Redistribution preserves each opening on all 36 review worlds and asymmetric terrain', async () => {
  const { refineGlobal, refineLocal } = await import('../lib/v3/refine.ts');
  const { openingAreas } = await import('../lib/v3/openings.ts');
  const { reconstructCiv5RiverEdgeSystems } = await import('../lib/rivers.ts');
  const cases = Array.from({ length: 12 }, (_, i) => ({ seed: 'review-drainage-' + i, p: { size: 'TINY' } as object }));
  for (let i = 0; i < 6; i++) for (const profile of [{}, { water: 'OCEANIC', isolation: 'HIGH' }, { mountains: 'MANY', isolation: 'HIGH' }, { isolation: 'LOW', competition: 'INTENSE' }]) {
    cases.push({ seed: 'rebuild-review-' + i, p: { size: 'SMALL', ...profile } });
  }
  cases.push({ seed: 'Approaches', p: { openings: 'ASYMMETRIC' } });
  for (const { seed, p } of cases) {
    const { map } = world('AUTO', p, seed);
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
      if (seed === 'review-drainage-0') assert.ok(sources.includes(510));
      const lower = refineLocal(map, 'pass', map.tiles.map((_, i) => i), 'strong');
      const flatter = refineGlobal(map, { resources: 'unchanged', climate: 'unchanged', vegetation: 'unchanged', relief: 'flatter', strength: 'strong' });
      for (const i of sources) {
        assert.equal(lower.map.tiles[i].elevation, 2);
        assert.equal(flatter.map.tiles[i].elevation, 2);
      }
    }
  }
});

test('Where springs are available desert homelands can reach them without settling on them', async () => {
  const { openingAreas, majorOrigins } = await import('../lib/v3/openings.ts');
  const { map } = world('DESERT', {}, 'Springs');
  const spring = (i: number) => map.features[map.tiles[i].feature] === 'FEATURE_OASIS';
  assert.ok(openingAreas(map).every(area => area.some(spring)));
  assert.ok(majorOrigins(map).every(i => !spring(i)));
});
