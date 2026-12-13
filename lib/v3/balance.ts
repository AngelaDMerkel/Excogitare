import { applyArchetypeContentEcology } from '../world-archetype.ts';
import { distributeResources, habitat, minorCandidates } from './ecology.ts';
import { landExposure, majorOrigins, openingAreas } from './openings.ts';
export { openingAreas } from './openings.ts';
import type { Civ5Map, Civ5StartLocation } from '../civ5-map.ts';
import { isPassableLand, resourcePlacementVerdict, isWaterTerrain } from '../civ5-rules.ts';
import { generationOptionsFromRecipe } from '../generation-recipe.ts';
import { regenerateMapContent, enforceGeneratedPlacementLegality } from '../map-generator.ts';
import { landRegions, preferredGroups } from './contact.ts';
import { analyseMapLayers, openingTerrainValue } from './map-layers.ts';
import { adjacency, distance, reachable } from './spatial.ts';
import { randomStream, type V3Request } from './request.ts';
import type { V3Plan } from './plan.ts';
import { resourceGroup } from './resources.ts';
import { classicFrontiers, classicDeposit } from './classic.ts';
export { resourceGroup } from './resources.ts';
const startAt = (map: Civ5Map, index: number, player: number, cityState = false, team = player): Civ5StartLocation => ({ x: index % map.width, y: Math.floor(index / map.width), player, team, cityState, playable: !cityState, civilization: '', leader: '' });
export function placeV3Starts(source: Civ5Map, request: V3Request, plan: V3Plan): Civ5Map {
  if (request.mode === 'ADVANCED') return { ...source, startLocations: source.startLocations.map(start => ({ ...start })) };
  const map = { ...source, startLocations: [] as Civ5StartLocation[] }, graph = adjacency(map), options = generationOptionsFromRecipe(plan.recipe);
  const random = randomStream(request.seed, 'starts'), selected: number[] = [];
  const canalSites = new Set(map.structure?.objects.filter(o => o.attributes?.role === 'CANAL_ISTHMUS').flatMap(o => o.tileIndices));
  const passable = map.tiles.flatMap((tile, i) => !canalSites.has(i) && isPassableLand(map, tile) && tile.wonder === 255 && map.features[tile.feature] !== 'FEATURE_OASIS' ? [i] : []);
  const classic = request.generationStyle === 'CLASSIC';
  const { freshwater, lakes } = analyseMapLayers(source);
  const { region, groups } = landRegions(map, graph);
  const members = groups.map(() => [] as number[]);
  for (const i of passable) members[region[i]].push(i);
  const slots = preferredGroups(plan.contact, options.players);
  const homeland = new Map<number, number>();
  const usedRegions = new Set<number>();
  const targetGroup = slots.flatMap((count, id) => Array<number>(count).fill(id));
  const openingCache = new Map<number, number>();
  // Use the same terrain weights as the final assessment. The balance
  // pass replaces early deposits, so they must not bias the site search.
  const quality = (i: number) => {
    if (!openingCache.has(i)) {
      const area = reachable(map, graph, i, 3);
      const value = classic
        ? area.reduce((score, j) => score + (/GRASS|PLAINS/.test(map.terrains[map.tiles[j].terrain]) ? 1.4 : .7), 0)
        : openingTerrainValue(map, area, false);
      openingCache.set(i, value);
    }
    return openingCache.get(i)!;
  };
  const originalMajors = source.startLocations.filter(s => !s.cityState);
  // When the strategic model has made a network of homes and frontiers,
  // site within those regions instead of discarding the network's anchors.
  const targets = source.structure?.strategicGraph && originalMajors.length === options.players
    ? originalMajors : plan.homelands.length ? plan.homelands : Array.from({ length: options.players }, (_, i) => originalMajors[i] ?? { x: Math.floor(random() * map.width), y: Math.floor(random() * map.height) });
  const shortlistLength = Math.max(30, Math.round(map.tiles.length / 45));
  const bestInRegions = targets.map(point => { const anchor = point.y * map.width + point.x; const nearby = [...passable].sort((a, b) => distance(map, a, anchor) - distance(map, b, anchor) || a - b).slice(0, shortlistLength); return Math.max(0, ...nearby.map(quality)); });
  const sharedQuality = classic ? Math.min(...bestInRegions) : Math.max(plan.minimumOpeningLand, Math.min(...bestInRegions));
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
    const spaced = passable.filter(i => selected.every(other => distance(map, i, other) >= 7));
    let candidates = spaced;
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
    // An island may be big enough for two openings by area yet have
    // only one viable interior. Compare alternatives before committing the
    // second player to a poor shore solely to match the contact plan.
    const regionalOptions = new Set(shortlist);
    if (selected.length && !plan.asymmetric && !arid && candidates !== spaced) {
      const floor = Math.min(...selected.map(quality)) * .8;
      const viable = (i: number) => quality(i) >= floor && profile(i).area >= plan.minimumOpeningLand;
      if (!shortlist.some(viable)) {
        const others = spaced.filter(i => !regionalOptions.has(i));
        others.sort((a, b) => distance(map, a, anchor) - distance(map, b, anchor) || a - b);
        let added = 0;
        for (const i of others) if (viable(i)) {
          shortlist.push(i);
          if (++added === shortlistLength) break;
        }
      }
    }
    const sheltered = player % 2 === 0;
    const role = portfolios[(offset + player) % portfolios.length];
    // Avoid a rich start on a small peninsula when its neighbours have
    // whole interiors to settle. Allow ample variation within that range.
    const reference = selected.reduce((sum, j) => sum + profile(j).open, 0) / Math.max(1, selected.length);
    const scores = new Map<number, number>();
    for (const i of shortlist) {
      const site = profile(i);
      if (site.area < plan.minimumOpeningLand) continue;
      const proximity = distance(map, i, anchor);
      if (classic) {
        const cost = plan.asymmetric
          ? landExposure(map, graph, i) * (sheltered ? 1 : -1) + proximity * .13
          : Math.abs(quality(i) - sharedQuality) * 2 + proximity * .35;
        scores.set(i, cost);
        continue;
      }
      const access = (site.fresh ? 3 : 0) + (site.port ? (seekWater ? 4 : 1) : 0);
      // Vary economic opportunities independently of sheltered vs exposed
      // approaches. Value each advantage at a diminishing return.
      const advantage = role === 'valley' ? Number(site.fresh) * 4 + Math.min(4, site.food / 4)
        : role === 'port' ? Number(site.port) * 6
          : role === 'upland' ? Math.min(6, site.hills * .6)
            : Math.min(6, site.open / 18) + Math.min(3, site.food / 6);
      const room = Math.max(0, 45 - site.open) / 5;
      const disparity = !selected.length ? 0 : Math.max(0, reference - 1.4 * site.open, site.open - 1.4 * reference);
      const alternate = regionalOptions.has(i) ? 0 : 2;
      const value = plan.asymmetric
        ? landExposure(map, graph, i) * (sheltered ? 1 : -1) + proximity * .14 + room - advantage * .65 - access * .55
        : Math.abs(quality(i) - sharedQuality) + proximity * .34 + room + .26 * disparity - access + alternate;
      scores.set(i, value);
    }
    const best = [...scores.keys()].sort((a,b) => scores.get(a)! - scores.get(b)! || a-b)[0];
    if (best === undefined) throw new Error(`Not enough viable starting land for ${options.players} players. Try more land or a larger map.`);
    selected.push(best); map.startLocations.push(startAt(map, best, player, false, options.balance === 'TEAMS' ? Math.floor(player / options.teamSize) : player));
  }
  map.players = options.players;
  const shuffled = classic
    ? passable.map(i => ({ i, order: random() })).sort((a, b) => a.order - b.order)
    : minorCandidates(map, graph, passable, plan, random);
  if (options.cityStateCoastalPreference === 'PREFER') shuffled.sort((a, b) => Number(graph[b.i].some(i => isWaterTerrain(map, map.tiles[i]))) - Number(graph[a.i].some(i => isWaterTerrain(map, map.tiles[i]))));
  for (const { i } of shuffled) {
    if (map.startLocations.length >= options.players + options.cityStates) break;
    if (selected.some(j => distance(map, i, j) < options.cityStateMinSpacing)) continue;
    if (options.cityStateCoastalPreference === 'REQUIRE' && !graph[i].some(j => isWaterTerrain(map, map.tiles[j]))) continue;
    const player = map.startLocations.length; selected.push(i); map.startLocations.push(startAt(map, i, player, true));
  }
  if (map.startLocations.length < options.players + options.cityStates) throw new Error('Not enough room for the requested city states and spacing. Reduce their count or increase map size.');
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
  const classic = request.generationStyle === 'CLASSIC';
  const options = generationOptionsFromRecipe(plan.recipe), map = regenerateMapContent(source, options, 1, !classic);
  for (const object of source.structure?.objects ?? []) if (object.attributes?.role === 'CANAL_ISTHMUS') {
    for (const i of object.tileIndices) { map.tiles[i].wonder = 255; map.tiles[i].improvement = undefined; }
  }
  for (const [i, tile] of map.tiles.entries()) if (map.features[source.tiles[i].feature] === 'FEATURE_OASIS') {
    tile.feature = source.tiles[i].feature;
    tile.resource = 255; tile.resourceAmount = 0; tile.improvement = undefined; tile.wonder = 255;
  }
  const available = (i: number) => !map.tiles[i].improvement && map.features[map.tiles[i].feature] !== 'FEATURE_OASIS';
  const graph = adjacency(map);
  const areas = openingAreas(map, graph), origins = new Set(map.startLocations.map(s => s.y * map.width + s.x));
  const frontierPlacements = classic
    ? classicFrontiers(map, graph, areas, origins, request, plan)
    : distributeResources(map, plan, request.parameters, graph);
  const { freshwater } = analyseMapLayers(map);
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
  function strategicDeposit(area: number[], choices: number[], early: boolean, count: number) {
    const resources = early
      ? [map.resources.indexOf(count % 2 ? 'RESOURCE_HORSE' : 'RESOURCE_IRON')] : choices;
    let best: { i:number; resource:number; score:number } | undefined;
    for (const i of area) {
      const t = map.tiles[i];
      if (origins.has(i) || !available(i) || t.wonder !== 255 || t.resource !== 255) continue;
      for (const resource of resources) {
        if (!resourcePlacementVerdict(map,{...t,resource}).valid) continue;
        const duplicate = area.some(j => map.tiles[j].resource === resource);
        const score = habitat(map,i,resource,freshwater) + random() * .55 - Number(duplicate) * .65 -
          graph[i].filter(j => map.tiles[j].resource !== 255).length * .15;
        if (!best || score > best.score) best = {i,resource,score};
      }
    }
    return best;
  }
  const groups = ['bonus', 'luxury', 'earlyStrategic'];
  for (const [player, area] of areas.entries()) {
    const budget = perStart?.[player] ?? targets;
    for (const i of area) if (groups.includes(resourceGroup(map.resources[map.tiles[i].resource] ?? ''))) {
      map.tiles[i].resource = 255;
      map.tiles[i].resourceAmount = 0;
    }
    for (const group of groups) {
      const choices = map.resources.flatMap((name,i) => resourceGroup(name) === group && !/FISH|PEARL|WHALE|CRAB/.test(name) ? [i] : []);
      for (let count = 0; count < budget[group]; count++) {
        const early = group === 'earlyStrategic';
        const best = classic
          ? classicDeposit(map, area, origins, choices, early, count, random)
          : strategicDeposit(area, choices, early, count);
        if (!best) throw new Error('A starting region cannot support its resource budget. Try more open land.');
        const tile = map.tiles[best.i];
        tile.resource = best.resource;
        tile.resourceAmount = group === 'earlyStrategic' ? 2 : 1;
      }
    }
  }
  enforceGeneratedPlacementLegality(map);
  const changedTiles = map.tiles.filter((tile, i) => tile.resource !== source.tiles[i].resource || tile.resourceAmount !== source.tiles[i].resourceAmount).length;
  return { map, changes: { changedTiles, normalizedTiles: map.tiles.filter((tile, i) => tile.resource !== beforeNormalization[i][0] || tile.resourceAmount !== beforeNormalization[i][1]).length, frontierPlacements, normalized: !perStart, targets, perStart } };
}
