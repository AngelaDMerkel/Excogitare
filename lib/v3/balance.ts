import { applyArchetypeContentEcology } from '../world-archetype.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { regionalPotential } from './environments.ts';
import { frontierAccess, landExposure, majorOrigins, openingAreas, routeControl } from './openings.ts';
export { openingAreas } from './openings.ts';
import type { Civ5Map, Civ5StartLocation } from '../civ5-map.ts';
import { isPassableLand, resourcePlacementVerdict, isWaterTerrain } from '../civ5-rules.ts';
import { generationOptionsFromRecipe } from '../generation-recipe.ts';
import { regenerateMapContent, enforceGeneratedPlacementLegality } from '../map-generator.ts';
import { landRegions, preferredGroups } from './contact.ts';
import { analyseMapLayers } from './map-layers.ts';
import { adjacency, distance, reachable } from './spatial.ts';
import { randomStream, type V3Request } from './request.ts';
import type { V3Plan } from './plan.ts';
export const resourceGroup = (name: string) => /WHEAT|CATTLE|SHEEP|DEER|FISH/.test(name) ? 'bonus' : /IRON|HORSE/.test(name) ? 'earlyStrategic' : /COAL|OIL|ALUMINUM|URANIUM/.test(name) ? 'lateStrategic' : name ? 'luxury' : 'none';
const startAt = (map: Civ5Map, index: number, player: number, cityState = false, team = player): Civ5StartLocation => ({ x: index % map.width, y: Math.floor(index / map.width), player, team, cityState, playable: !cityState, civilization: '', leader: '' });
export function placeV3Starts(source: Civ5Map, request: V3Request, plan: V3Plan): Civ5Map {
  if (request.mode === 'ADVANCED') return { ...source, startLocations: source.startLocations.map(start => ({ ...start })) };
  const map = { ...source, startLocations: [] as Civ5StartLocation[] }, graph = adjacency(map), options = generationOptionsFromRecipe(plan.recipe);
  const random = randomStream(request.seed, 'starts'), selected: number[] = [];
  const canalSites = new Set(map.structure?.objects.filter(o => o.attributes?.role === 'CANAL_ISTHMUS').flatMap(o => o.tileIndices));
  const passable = map.tiles.flatMap((tile, i) => !canalSites.has(i) && isPassableLand(map, tile) && tile.wonder === 255 && map.features[tile.feature] !== 'FEATURE_OASIS' ? [i] : []);
  const { freshwater, lakes } = analyseMapLayers(source);
  const { region, groups } = landRegions(map, graph);
  const members = groups.map(() => [] as number[]);
  for (const i of passable) members[region[i]].push(i);
  const slots = preferredGroups(plan.contact, options.players);
  const homeland = new Map<number, number>();
  const usedRegions = new Set<number>();
  const targetGroup = slots.flatMap((count, id) => Array<number>(count).fill(id));
  const openingCache = new Map<number, number>();
  const quality = (i: number) => { if (!openingCache.has(i)) openingCache.set(i, reachable(map, graph, i, 3).reduce((score, j) => score + (/GRASS|PLAINS/.test(map.terrains[map.tiles[j].terrain]) ? 1.4 : .7), 0)); return openingCache.get(i)!; };
  const originalMajors = source.startLocations.filter(s => !s.cityState);
  // When the strategic model has made a network of homes and frontiers,
  // site within those regions instead of discarding the network's anchors.
  const targets = source.structure?.strategicGraph && originalMajors.length === options.players
    ? originalMajors : plan.homelands.length ? plan.homelands : Array.from({ length: options.players }, (_, i) => originalMajors[i] ?? { x: Math.floor(random() * map.width), y: Math.floor(random() * map.height) });
  const shortlistLength = Math.max(30, Math.round(map.tiles.length / 45));
  const bestInRegions = targets.map(point => { const anchor = point.y * map.width + point.x; const nearby = [...passable].sort((a, b) => distance(map, a, anchor) - distance(map, b, anchor) || a - b).slice(0, shortlistLength); return Math.max(0, ...nearby.map(quality)); });
  const sharedQuality = Math.max(plan.minimumOpeningLand, Math.min(...bestInRegions));
  const local = new Map<number, { area: number; fresh: boolean; port: boolean; open: number; hills: number; food: number }>();
  const profile = (i: number) => {
    if (!local.has(i)) {
      const opening = reachable(map, graph, i, 3);
      local.set(i, {
        area: opening.length,
        fresh: opening.some(j => freshwater[j]),
        port: graph[i].some(j => isWaterTerrain(map, map.tiles[j]) && !lakes[j] && map.features[map.tiles[j].feature] !== 'FEATURE_ICE'),
        open: reachable(map, graph, i, 6).length,
        hills: opening.filter(j => map.tiles[j].elevation === 1).length,
        food: opening.filter(j => /GRASS|PLAINS/.test(map.terrains[map.tiles[j].terrain]) && !map.tiles[j].elevation).length,
      });
    }
    return local.get(i)!;
  };
  const seekWater = plan.recipe.settings.waterPercent >= 55;
  const portfolios = ['valley', 'port', 'upland', 'plains'] as const;
  const offset = Math.floor(randomStream(request.seed, 'advantages')() * portfolios.length);
  const springs = map.tiles.flatMap((t, i) => map.features[t.feature] === 'FEATURE_OASIS' ? [i] : []);
  // A scarce spring is a reason to settle a valley. Find viable nearby land
  // without flattening the surrounding slopes or settling on the spring.
  const springAccess = new Set(springs.flatMap(i => reachable(map, graph, i, 3)));
  const arid = springs.length && map.tiles.filter(t => map.terrains[t.terrain] === 'TERRAIN_DESERT').length > map.tiles.length / 2;
  for (let player = 0; player < options.players; player++) {
    const anchor = targets[player].y * map.width + targets[player].x;
    let candidates = passable.filter(i => selected.every(other => distance(map, i, other) >= 7));
    // Prefer the largest viable provinces that can carry the intended
    // group. Never force a player onto an islet just to match a partition.
    const group = targetGroup[player];
    if (group !== undefined && !arid) {
      let choice = homeland.get(group);
      if (choice === undefined) {
        choice = members.findIndex((sites, id) => !usedRegions.has(id) &&
          sites.length >= Math.max(32, slots[group] * 30) &&
          sites.some(i => selected.every(j => distance(map,i,j) >= 7) && reachable(map, graph, i, 3).length >= plan.minimumOpeningLand));
        if (choice >= 0) { homeland.set(group, choice); usedRegions.add(choice); }
      }
      const wanted = candidates.filter(i => region[i] === choice);
      if (wanted.some(i => reachable(map, graph, i, 3).length >= plan.minimumOpeningLand)) candidates = wanted;
    }
    if (arid) {
      const valleys = candidates.filter(i => springAccess.has(i) && reachable(map, graph, i, 3).length >= plan.minimumOpeningLand);
      if (valleys.length) candidates = valleys;
    }
    candidates.sort((a, b) => distance(map, a, anchor) - distance(map, b, anchor) || a - b);
    // Offshore islets near an anchor may all be too small. Search outward
    // for the first viable region before scoring its neighbouring sites.
    const first = candidates.findIndex(i => reachable(map, graph, i, 3).length >= plan.minimumOpeningLand);
    if (first < 0) throw new Error('Too little reachable land. Try fewer players or a larger map.');
    const shortlist = candidates.slice(first, first + shortlistLength);
    const sheltered = player % 2 === 0;
    const role = portfolios[(offset + player) % portfolios.length];
    const scores = new Map<number, number>();
    for (const i of shortlist) {
      const site = profile(i);
      if (site.area < plan.minimumOpeningLand) continue;
      const proximity = distance(map, i, anchor);
      const access = (site.fresh ? 3 : 0) + (site.port ? (seekWater ? 4 : 1) : 0);
      // Vary economic opportunities independently of sheltered vs exposed
      // approaches. Value each advantage at a diminishing return.
      const advantage = role === 'valley' ? Number(site.fresh) * 4 + Math.min(4, site.food / 4)
        : role === 'port' ? Number(site.port) * 6
          : role === 'upland' ? Math.min(6, site.hills * .6)
            : Math.min(6, site.open / 18) + Math.min(3, site.food / 6);
      const room = Math.max(0, 45 - site.open) / 5;
      const value = plan.asymmetric
        ? landExposure(map, graph, i) * (sheltered ? 1 : -1) + proximity * .14 + room - advantage * .65 - access * .55
        : Math.abs(quality(i) - sharedQuality) * 1.55 + proximity * .34 + room - access;
      scores.set(i, value);
    }
    const best = [...scores.keys()].sort((a,b) => scores.get(a)! - scores.get(b)! || a-b)[0];
    if (best === undefined) throw new Error(`Not enough viable starting land for ${options.players} players. Try more land or a larger map.`);
    selected.push(best); map.startLocations.push(startAt(map, best, player, false, options.balance === 'TEAMS' ? Math.floor(player / options.teamSize) : player));
  }
  const shuffled = passable.map(i => ({ i, order: random() })).sort((a, b) => a.order - b.order);
  if (options.cityStateCoastalPreference === 'PREFER') shuffled.sort((a, b) => Number(graph[b.i].some(i => isWaterTerrain(map, map.tiles[i]))) - Number(graph[a.i].some(i => isWaterTerrain(map, map.tiles[i]))));
  for (const { i } of shuffled) {
    if (map.startLocations.length >= options.players + options.cityStates) break;
    if (selected.some(j => distance(map, i, j) < options.cityStateMinSpacing)) continue;
    if (options.cityStateCoastalPreference === 'REQUIRE' && !graph[i].some(j => isWaterTerrain(map, map.tiles[j]))) continue;
    const player = map.startLocations.length; selected.push(i); map.startLocations.push(startAt(map, i, player, true));
  }
  if (map.startLocations.length < options.players + options.cityStates) throw new Error('Not enough room for the requested city states and spacing. Reduce their count or increase map size.');
  map.players = options.players;
  return map;
}
export type BalanceChanges = { changedTiles: number; normalizedTiles: number; frontierPlacements: number; normalized: boolean; targets: Record<string, number>; perStart?: Record<string, number>[] };
export function balanceV3Content(source: Civ5Map, request: V3Request, plan: V3Plan): { map: Civ5Map; changes: BalanceChanges } {
  // Advanced has already sited starts, wonders, regional objectives and
  // deposits together. Rerolling everything here erased its native identity.
  if (request.mode === 'ADVANCED') {
    const map = plan.recipe.archetypeIntensity === 'TRANSFORMATIVE'
      ? applyArchetypeContentEcology(source, plan.recipe.archetype) : source;
    const changedTiles = map.tiles.filter((t, i) => t.resource !== source.tiles[i].resource || t.wonder !== source.tiles[i].wonder).length;
    return { map, changes: { changedTiles, normalizedTiles: 0, frontierPlacements: 0, normalized: false, targets: {} } };
  }
  const options = generationOptionsFromRecipe(plan.recipe), map = regenerateMapContent(source, options, 1);
  for (const object of source.structure?.objects ?? []) if (object.attributes?.role === 'CANAL_ISTHMUS') {
    for (const i of object.tileIndices) { map.tiles[i].wonder = 255; map.tiles[i].improvement = undefined; }
  }
  for (const [i, tile] of map.tiles.entries()) if (map.features[source.tiles[i].feature] === 'FEATURE_OASIS') {
    tile.feature = source.tiles[i].feature;
    tile.resource = 255; tile.resourceAmount = 0; tile.improvement = undefined; tile.wonder = 255;
  }
  const available = (i: number) => map.features[map.tiles[i].feature] !== 'FEATURE_OASIS';
  const graph = adjacency(map);
  const areas = openingAreas(map, graph), origins = new Set(map.startLocations.map(s => s.y * map.width + s.x));
  let frontierPlacements = 0;
  {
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
  }
  const beforeNormalization = map.tiles.map(tile => [tile.resource, tile.resourceAmount]);
  const targets: Record<string, number> = { bonus: plan.resourceFloor, luxury: 1, earlyStrategic: 2 };
  // Rank real approaches after siting. Alternating candidate preferences
  // are not themselves evidence that an opening is sheltered.
  const perStart = plan.asymmetric ? areas.map(() => ({ ...targets })) : undefined;
  if (perStart) {
    const order = majorOrigins(map).map((i, player) => ({ player, exposure: landExposure(map, graph, i) }))
      .sort((a, b) => a.exposure - b.exposure);
    for (let i = 0; i < Math.floor(order.length / 2); i++) {
      const sheltered = order[i], exposed = order[order.length - 1 - i];
      if (exposed.exposure - sheltered.exposure < 3) continue;
      perStart[sheltered.player] = { ...targets, bonus: Math.max(1, plan.resourceFloor - 1), luxury: 0 };
      perStart[exposed.player] = { ...targets, bonus: plan.resourceFloor + 1, luxury: 2 };
    }
  }
  const random = randomStream(request.seed, 'balance');
  {
    for (const [player, area] of areas.entries()) {
      const budget = perStart?.[player] ?? targets;
      // Give each opening its planned early resource budget. Preserve late-game
      // deposits and wonders; variation remains in terrain and expansion land.
      for (const i of area) if (['bonus', 'luxury', 'earlyStrategic'].includes(resourceGroup(map.resources[map.tiles[i].resource] ?? ''))) { map.tiles[i].resource = 255; map.tiles[i].resourceAmount = 0; }
      for (const group of ['bonus', 'luxury', 'earlyStrategic']) {
        const choices = map.resources.flatMap((name, i) => resourceGroup(name) === group && !/FISH|PEARL|WHALE|CRAB/.test(name) ? [i] : []);
        for (let count = 0; count < budget[group]; count++) {
          const candidates = area.filter(i => !origins.has(i) && available(i) && map.tiles[i].wonder === 255 && map.tiles[i].resource === 255).map(i => ({ i, order: random() })).sort((a, b) => a.order - b.order);
          const offset = Math.floor(random() * choices.length);
          const resources = group === 'earlyStrategic' ? [map.resources.indexOf(count % 2 ? 'RESOURCE_HORSE' : 'RESOURCE_IRON')] : [...choices.slice(offset), ...choices.slice(0, offset)];
          let placed = false;
          for (const resource of resources) {
            const spot = candidates.find(({ i }) => resourcePlacementVerdict(map, { ...map.tiles[i], resource }).valid);
            if (!spot) continue;
            map.tiles[spot.i].resource = resource; map.tiles[spot.i].resourceAmount = group === 'earlyStrategic' ? 2 : 1; placed = true; break;
          }
          if (!placed) throw new Error('A starting region cannot support its resource budget. Try more open land.');
        }
      }
    }
  }
  enforceGeneratedPlacementLegality(map);
  const changedTiles = map.tiles.filter((tile, i) => tile.resource !== source.tiles[i].resource || tile.resourceAmount !== source.tiles[i].resourceAmount).length;
  return { map, changes: { changedTiles, normalizedTiles: map.tiles.filter((tile, i) => tile.resource !== beforeNormalization[i][0] || tile.resourceAmount !== beforeNormalization[i][1]).length, frontierPlacements, normalized: !perStart, targets, perStart } };
}
