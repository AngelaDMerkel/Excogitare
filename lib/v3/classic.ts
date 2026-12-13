import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, resourcePlacementVerdict } from '../civ5-rules.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { regionalPotential } from './environments.ts';
import { frontierAccess, routeControl } from './openings.ts';
import { randomStream, type V3Request } from './request.ts';
import type { V3Plan } from './plan.ts';
import { resourceGroup } from './resources.ts';

// Revision 5 moves only luxuries and late strategic deposits on land.
// Preserve its candidate order and draw count, including the opening pass.
export function classicFrontiers(map: Civ5Map, graph: number[][], areas: number[][], origins: Set<number>,
  request: Extract<V3Request, { mode: 'STANDARD' }>, plan: V3Plan) {
  const available = (i: number) => map.features[map.tiles[i].feature] !== 'FEATURE_OASIS';
  let frontierPlacements = 0;
  const protectedTiles = new Set(areas.flat());
  const deposits = map.tiles.flatMap((tile, i) => !protectedTiles.has(i) && isPassableLand(map, tile) && ['luxury', 'lateStrategic'].includes(resourceGroup(map.resources[tile.resource] ?? '')) ? [{ resource: tile.resource, amount: tile.resourceAmount, original: i }] : []);
  for (const deposit of deposits) { map.tiles[deposit.original].resource = 255; map.tiles[deposit.original].resourceAmount = 0; }
  const shared = frontierAccess(map, graph);
  const contrast = { UNIFORM: 0, SUBTLE: .45, VARIED: 1, DRAMATIC: 2.1 }[request.parameters.regionalVariety];
  const potential = regionalPotential(map, deterministicPassSeed(request.seed, 'V3:districts', 1), contrast);
  const { approaches } = routeControl(map, graph);
  const desired = .35 + plan.competition * .65, tie = randomStream(request.seed, 'frontiers');
  // Prefer the requested degree of competition without tracing an exact
  // isoline through the map. Fill separated sites before adjacent ones.
  const sites = map.tiles.flatMap((tile, i) => !protectedTiles.has(i) && !origins.has(i) &&
    available(i) && isPassableLand(map, tile) && tile.wonder === 255 && tile.resource === 255
    ? [{ i, cost: Math.abs(shared[i] - desired) + tie() * .38 -
        potential[i] - (approaches.has(i) ? plan.competition * .32 : 0) }] : [])
    .sort((a, b) => a.cost - b.cost || a.i - b.i);
  const isolated: number[] = [], reserve: number[] = [];
  const used = new Set<number>();
  for (const { i } of sites) {
    if (graph[i].some(j => used.has(j) || map.tiles[j].resource !== 255)) reserve.push(i);
    else { isolated.push(i); used.add(i); }
  }
  const destinations = [...isolated, ...reserve];
  for (const deposit of deposits) {
    const spot = destinations.findIndex(i => resourcePlacementVerdict(map, { ...map.tiles[i], resource: deposit.resource }).valid);
    if (spot < 0) throw new Error('The resource frontier could not retain every deposit.');
    const [i] = destinations.splice(spot, 1);
    map.tiles[i].resource = deposit.resource;
    map.tiles[i].resourceAmount = deposit.amount;
    frontierPlacements += Number(i !== deposit.original);
  }
  return frontierPlacements;
}

export function classicDeposit(map: Civ5Map, area: number[], origins: Set<number>, choices: number[],
  early: boolean, count: number, random: () => number) {
  const candidates = area.filter(i => !origins.has(i) && map.features[map.tiles[i].feature] !== 'FEATURE_OASIS' &&
    map.tiles[i].wonder === 255 && map.tiles[i].resource === 255)
    .map(i => ({ i, order: random() })).sort((a, b) => a.order - b.order);
  const offset = Math.floor(random() * choices.length);
  const resources = early ? [map.resources.indexOf(count % 2 ? 'RESOURCE_HORSE' : 'RESOURCE_IRON')]
    : [...choices.slice(offset), ...choices.slice(0, offset)];
  for (const resource of resources) {
    const spot = candidates.find(({ i }) => resourcePlacementVerdict(map, { ...map.tiles[i], resource }).valid);
    if (spot) return { i: spot.i, resource };
  }
}
