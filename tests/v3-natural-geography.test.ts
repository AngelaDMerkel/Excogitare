import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCiv5Map, serializeCiv5Map } from '../lib/civ5-map.ts';
import { generateMapFoundation } from '../lib/map-generator.ts';
import { adjacency, components } from '../lib/v3/spatial.ts';
import { generateV3 } from '../lib/v3/generate.ts';
import { routeControl } from '../lib/v3/openings.ts';
import { compileV3Plan, homelandConstraints } from '../lib/v3/plan.ts';
import { normalizeV3Request } from '../lib/v3/request.ts';

const seed = '6ee2727c-3fe8-46b7-932f-e0fdaba5ffbd';
const request = normalizeV3Request({ mode: 'RANDOMISE', fullSizeRange: true }, seed);
const plan = compileV3Plan(request);
function foundation(candidate: number, constraints = homelandConstraints(plan)) {
  const recipe = { ...plan.recipe, settings: { ...plan.recipe.settings, seed: seed + ':v3:geography:' + candidate } };
  return generateMapFoundation(recipe, undefined, { fieldConstruction: 'BRANCHING', coordinateSpace: 'HEX', constraints });
}

test('Aster Shores has separate terrain-grown seas before candidate selection', () => {
  assert.equal(plan.recipe.mapType, 'SHATTERED_BASINS');
  assert.equal(plan.recipe.settings.waterPercent, 73);
  for (const candidate of [2, 1, 3]) {
    const map = foundation(candidate);
    const graph = adjacency(map);
    const seas = components(graph, i => map.tiles[i].terrain < 2).filter(a => a.every(i => graph[i].length === 6));
    assert.equal(map.tiles.filter(t => t.terrain < 2).length, 7475);
    assert.ok(seas.filter(a => a.length > 800).length >= 2);
    assert.ok(seas[0].length < map.tiles.length / 2);
    assert.ok(routeControl(map, graph).sea.size > 0);
    assert.equal(map.structure?.diagnostics.nativeGraphEdgeLandTiles, 0);
  }
});

test('Inland Sea Crossroads preserves controls and actual saddle connections on export', () => {
  const { map, provenance } = generateV3(request);
  assert.equal(provenance.plan.recipe.mapType, 'SHATTERED_BASINS');
  assert.equal(map.name, 'Aster Shores');
  assert.equal(provenance.assessment.mountainPercent, 0);
  assert.equal(provenance.assessment.starts.length, 2);
  const parsed = parseCiv5Map(serializeCiv5Map(map), 'test.Civ5Map');
  const routes = routeControl(parsed);
  const objects = map.structure!.objects;
  const straits = objects.filter(o => o.attributes?.role === 'NARROW_STRAIT');
  assert.ok(straits.length && straits.every(o => routes.sea.has(o.tileIndices[0])));
  const graph = adjacency(parsed);
  const basins = components(graph, i => parsed.tiles[i].terrain < 2);
  const canals = objects.filter(o => o.attributes?.role === 'CANAL_ISTHMUS');
  assert.ok(canals.length);
  for (const canal of canals) {
    const i = canal.tileIndices[0];
    assert.equal(basins.filter(group => graph[i].some(j => group.includes(j))).length, 2);
    assert.equal(parsed.tiles[i].wonder, 255);
    assert.ok(!map.startLocations.some(s => s.y * map.width + s.x === i));
  }
  assert.deepEqual(map.tiles.map(t => t.terrain < 2), foundation(provenance.candidate).tiles.map(t => t.terrain < 2));
});

test('Inland drainage respects forced land, forced water and a fixed total', () => {
  const locks = homelandConstraints(plan)!;
  const i = 40 * locks.width + 64;
  locks.topology[i] = 1;
  locks.topology[0] = 0;
  const map = foundation(2, locks);
  assert.ok(map.tiles[i].terrain >= 2 && map.tiles[0].terrain < 2);
  assert.equal(map.tiles.filter(t => t.terrain < 2).length, 7475);
});

test('High water and slender canvases fit the inland hierarchy to available shoreland', () => {
  for (const geometry of ['SQUARE', 'STRING', 'PIN']) {
    const waterPercent = geometry === 'SQUARE' ? 82 : 74;
    const { map, provenance } = generateV3({ mode: 'ADVANCED', seed: 'try-' + geometry,
      options: { engine: 'ECCENTRIC', preset: 'SHATTERED_BASINS', size: 'TINY', geometry, waterPercent, players: 4, cityStates: 2 } });
    assert.equal(map.tiles.filter(t => t.terrain < 2).length, Math.round(map.tiles.length * waterPercent / 100));
    assert.equal(map.startLocations.length, 6);
    assert.ok(provenance.assessment.regions.seaGates > 0);
    assert.ok(provenance.assessment.coastlines.accepted);
  }
});

test('Terrain routing follows a lower pass, honours barriers and can cross the wrap seam', async () => {
  const { terrainRoute } = await import('../lib/terrain-route.ts');
  const graph = adjacency({ width: 9, height: 7, wraps: false });
  const price = new Float64Array(63).fill(1);
  const barrier = new Set<number>();
  for (let i = 4; i < price.length; i += 9) { price[i] = 20; barrier.add(i); }
  price[13] = 1;
  const path = terrainRoute(graph, price, 27, 35, new Set());
  assert.ok(path.includes(13));
  assert.ok(path.slice(1).every((i, j) => graph[path[j]].includes(i)));
  assert.deepEqual(terrainRoute(graph, price, 27, 35, barrier), []);
  const wrapped = adjacency({ width: 9, height: 7, wraps: true });
  assert.deepEqual(terrainRoute(wrapped, price, 27, 35, barrier), [27, 35]);
});

test('Physical inland drainage grows a connected sea within an irregular shore', () => {
  const { map, provenance } = generateV3({ mode: 'ADVANCED', seed: 'geography-review',
    options: { engine: 'PHYSICAL', preset: 'SUPERCONTINENT_INTERIOR', size: 'SMALL', players: 4, cityStates: 2, wrapType: 'NONE' } });
  const graph = adjacency(map);
  const water = components(graph, i => map.tiles[i].terrain < 2);
  assert.ok(water[0].every(i => graph[i].length === 6));
  assert.ok(water[0].length >= map.tiles.length * .2);
  assert.ok(provenance.assessment.coastlines.components.some(c => c.kind === 'water' && c.broadRadiusSpread > .18));
});

test('Local ice preserves the navigable approaches to both sides of a saddle', () => {
  for (const i of [5, 12, 13]) {
    const { map } = generateV3({ mode: 'ADVANCED', seed: 'crossroads-review-' + i,
      options: { engine: 'ECCENTRIC', preset: 'SHATTERED_BASINS', size: 'TINY',
        players: 2 + i % 3, cityStates: 2, geometry: i === 12 ? 'STANDARD' : 'WIDE', waterPercent: 68 + i % 8 * 2 } });
    const passages = map.structure!.objects.find(o => o.attributes?.role === 'BASIN_APPROACHES')!;
    assert.ok(passages.tileIndices.length >= 16);
    assert.ok(passages.tileIndices.every(j => map.tiles[j].terrain < 2 && map.features[map.tiles[j].feature] !== 'FEATURE_ICE'));
    assert.ok(routeControl(map).sea.size > 0);
  }
});
