import type { Civ5Map } from '../civ5-map.ts';
import { isWaterTerrain, isPassableLand, resourcePlacementVerdict } from '../civ5-rules.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { regionalPotential } from './environments.ts';
import { frontierAccess, openingAreas, routeControl } from './openings.ts';
import { analyseMapLayers, mapResourceCategory } from './map-layers.ts';
import { expansionSites, selectDestinations } from './opportunities.ts';
import { adjacency, noise, reachable } from './spatial.ts';
import type { V3Plan } from './plan.ts';
import { randomStream, type StandardParameters } from './request.ts';

/** Relative habitat preference, separate from hard placement legality. */
export function habitat(map: Civ5Map, i: number, resource: number, fresh: Uint8Array) {
  const t = map.tiles[i], terrain = map.terrains[t.terrain], feature = map.features[t.feature] ?? '';
  const hills = t.elevation === 1, forest = /FOREST|JUNGLE/.test(feature);
  const grass = /GRASS|PLAINS/.test(terrain);
  const key = map.resources[resource]?.replace(/^RESOURCE_/, '');
  switch (key) {
    case 'WHEAT': return grass || fresh[i] ? 1 : 0;
    case 'HORSE': case 'CATTLE': return !hills && grass && !forest ? 1 : grass ? .4 : .05;
    case 'DEER': case 'FURS': return forest || /TUNDRA/.test(terrain) ? 1 : .05;
    case 'SHEEP': return hills && !forest ? 1 : grass ? .3 : .05;
    case 'IRON': case 'GOLD': case 'GEMS': case 'SILVER': case 'ALUMINUM': case 'COAL':
      return hills ? 1 : /DESERT|TUNDRA/.test(terrain) ? .43 : .1;
    case 'SPICES': case 'DYES': case 'TRUFFLES': return forest ? 1 : .1;
    case 'OIL': return /DESERT|TUNDRA|OCEAN/.test(terrain) || /MARSH/.test(feature) ? 1 : .15;
    case 'SALT': case 'INCENSE': return /DESERT|PLAINS/.test(terrain) ? 1 : .12;
    case 'FISH': case 'PEARLS': return /COAST/.test(terrain) ? 1 : .1;
    case 'WHALE': return /OCEAN/.test(terrain) ? 1 : .55;
    case 'URANIUM': return hills || !grass ? 1 : .35;
    default: return grass && !hills ? 1 : .2;
  }
}

type Deposit = { resource: number; amount: number; original: number; water: boolean };

/** Relocate existing deposits instead of increasing abundance. Water-only
 * and offshore deposits keep their medium. The opening pass owns the
 * reachable early budgets and no district can borrow those deposits. */
export function distributeResources(map: Civ5Map, plan: V3Plan, p: StandardParameters, graph = adjacency(map)) {
  const protectedTiles = new Set(openingAreas(map,graph).flat());
  const origins = new Set(map.startLocations.map(s => s.y * map.width + s.x));
  const { sites, access } = expansionSites(map,graph,false);
  // Leave some valuable unoccupied districts for the exploration stage.
  const destinations = selectDestinations(map,sites,Math.min(8,p.players + 2));
  const attraction = new Float32Array(map.tiles.length);
  const overseas = new Uint8Array(map.tiles.length);
  for (const site of destinations) {
    for (const i of reachable(map,graph,site.index,2)) {
      attraction[i] = site.unoccupied ? .36 : site.contested ? .18 + plan.competition * .2 : .23;
      if (i === site.index) attraction[i] *= .3;
      if (site.unoccupied) overseas[i] = 1;
      if (site.kind === 'harbour') for (const j of graph[i]) if (isWaterTerrain(map,map.tiles[j])) attraction[j] = .2;
    }
  }
  const { freshwater, water, lakes } = analyseMapLayers(map);
  const { approaches } = routeControl(map, graph);
  const shared = frontierAccess(map,graph);
  const contrast = { UNIFORM: 0, SUBTLE: .45, VARIED: 1, DRAMATIC: 2.1 }[p.regionalVariety];
  const seed = deterministicPassSeed(plan.seed,'V3:districts',1);
  const potential = regionalPotential(map,seed,contrast);
  const tie = randomStream(plan.seed,'frontiers');
  const deposits: Deposit[] = [];
  const valid: number[][] = [[],[]];
  for (const [i,t] of map.tiles.entries()) {
    if (protectedTiles.has(i) || t.wonder !== 255 || t.elevation === 2 || map.features[t.feature] === 'FEATURE_OASIS') continue;
    if (t.resource !== 255) {
      deposits.push({resource:t.resource, amount:t.resourceAmount, original:i, water:water[i]});
      t.resource = 255;
      t.resourceAmount = 0;
    }
    if (origins.has(i) || t.improvement || map.features[t.feature] === 'FEATURE_ICE') continue;
    valid[Number(water[i])].push(i);
  }
  // Reserve enough legal flat ground for wheat before flexible deposits.
  const order = (resource: number) => {
    const name = map.resources[resource];
    return name === 'RESOURCE_WHEAT' ? 0 : mapResourceCategory(name) === 'bonus' ? 2 : 1;
  };
  deposits.sort((a,b) => order(a.resource) - order(b.resource) || a.resource - b.resource);
  const pools = new Map<string,number[]>();
  const desired = .35 + plan.competition * .65;
  const nearby = new Uint8Array(map.tiles.length);
  const district = new Uint8Array(map.tiles.length);
  let moved = 0;
  const seen = new Map<number, number>();
  for (const deposit of deposits) {
    const {resource,water:marine} = deposit;
    const ordinal = seen.get(resource) ?? 0;
    if (!marine) seen.set(resource, ordinal + 1);
    // Give a share of each late resource a chance to follow a sea route.
    // A single desirable island should not drain the entire mainland.
    const explore = !marine && ordinal % 3 === 0 && /COAL|ALUMINUM|OIL|URANIUM/.test(map.resources[resource]);
    const key = resource + '/' + marine + '/' + explore;
    const frontier = order(resource) === 1 && !marine;
    if (!pools.has(key)) {
      // A remote coalfield or oil deposit can be worth reaching later.
      // Measure its competition at the first navigable stage, while early
      // resources and luxuries retain their overland frontier preference.
      const choices = valid[Number(marine)].flatMap(i => {
        const tile = map.tiles[i];
        if (tile.resource !== 255 || !resourcePlacementVerdict(map,{...tile,resource}).valid) return [];
        const vein = noise(i % map.width / 9, Math.floor(i / map.width) / 9, seed + resource * 383);
        const ecology = habitat(map,i,resource,freshwater);
        // Mineral veins and crops follow different local conditions, even
        // when the competitive frontier is the same for both.
        let rivalry = shared[i];
        if (explore && overseas[i] && access.runnerUp[i] >= 0) {
          rivalry = 2 * access.nearest[i] / Math.max(1, access.nearest[i] + access.runnerUp[i]);
        }
        const value = (frontier ? -Math.abs(rivalry - desired) + potential[i] + (approaches.has(i) ? plan.competition * .27 : 0) : 0)
          + (frontier ? .32 : .62) * ecology + contrast * .21 * vein + attraction[i]
          + tie() * .51 - Number(lakes[i]) * .55 - Number(access.access[i] === 3) * .8;
        return [{i,value}];
      });
      choices.sort((a,b) => b.value - a.value || a.i - b.i);
      pools.set(key,choices.map(c => c.i));
    }
    const pool = pools.get(key)!;
    // Keep individual deposits separated where possible, even in a
    // resource-rich district. Preserve every deposit in crowded worlds.
    let best = -1, bestCost = Infinity, examined = 0;
    for (let k = 0; k < pool.length && examined < 24; k++) {
      const i = pool[k];
      if (map.tiles[i].resource !== 255) continue;
      const crowding = Math.max(0, district[i] - 2 - contrast);
      const cost = examined++ + nearby[i] * 10 + crowding * 4;
      if (cost < bestCost) { best = k; bestCost = cost; }
      if (bestCost <= examined) break;
    }
    if (best < 0) throw new Error('No legal site remains for a regional deposit.');
    const [i] = pool.splice(best,1);
    map.tiles[i].resource = resource;
    map.tiles[i].resourceAmount = deposit.amount;
    for (const j of graph[i]) nearby[j]++;
    if (!marine) for (const j of reachable(map,graph,i,2)) district[j]++;
    moved += Number(i !== deposit.original);
  }
  return moved;
}

/** Give some minor powers access to passes, ports and shared frontiers,
 * leaving other high-value locations open to exploration. */
export function minorCandidates(map: Civ5Map, graph: number[][], passable: number[], plan: V3Plan, random: () => number) {
  const { sites } = expansionSites(map, graph, false);
  const selected = selectDestinations(map,sites,Math.ceil(map.players * .6));
  const points = new Set(selected.filter(s => !s.unoccupied).map(s => s.index));
  const priority = new Float32Array(map.tiles.length);
  for (const site of sites) {
    const key = site.kind === 'crossing' || site.kind === 'harbour';
    priority[site.index] = (points.has(site.index) ? 1 : 0) + (key ? .4 : 0) +
      (site.contested ? .3 * plan.competition : 0) + Math.min(1,site.value / 20) * .36 - (site.unoccupied ? .75 : 0);
  }
  return passable.filter(i => isPassableLand(map,map.tiles[i])).map(i => ({i, order:random() + priority[i]}))
    .sort((a,b) => b.order - a.order || a.i - b.i);
}
