import { frontierAccess, landExposure, routeControl } from './openings.ts';
import { openingTerrainValue } from './map-layers.ts';
import { V3_DIMENSION_WARNING } from './dimensions.ts';
import { assessCoastlines, type CoastlineAssessment } from '../coastline-quality.ts';
import type { Civ5Map } from '../civ5-map.ts';
import { featurePlacementVerdict, resourcePlacementVerdict, wonderPlacementVerdict, isWaterTerrain, isPassableLand } from '../civ5-rules.ts';
import { validateCiv5Map } from '../map-analysis.ts';
import { resolveMapDimensions, isGameBreakingGeometry, isGameBreakingMapSize } from '../map-generator.ts';
import { generationOptionsFromRecipe } from '../generation-recipe.ts';
import { openingAreas, resourceGroup, type BalanceChanges } from './balance.ts';
import { adjacency, reachable, distance, components } from './spatial.ts';
import type { V3Plan } from './plan.ts';
import { preferredGroups } from './contact.ts';
import { strategicAssessment, type Strategy } from './opportunities.ts';
export type V3Assessment = { strategy: Strategy; regions: { landmasses: number; enclosedSeas: number; landGates: number; seaGates: number; oasisGroups: number }; geography?: string; coastlines: CoastlineAssessment; accepted: boolean; errors: string[]; warnings: string[]; waterPercent: number; mountainPercent: number; movementCost: number; coldLandPercent: number; terrainVariety: number; resourceTiles: number; sharedResourceAccess: number; scoreSpread: number; starts: { player: number; exposure: number; reachableLand: number; expansionLand: number; bonus: number; luxury: number; earlyStrategic: number; earlyStrategicUnits: number; openingValue: number }[] };
export function assessV3Map(map: Civ5Map, plan: V3Plan, balance: BalanceChanges): V3Assessment {
  const errors: string[] = [], warnings: string[] = [], options = generationOptionsFromRecipe(plan.recipe), dimensions = resolveMapDimensions(options.size, options.geometry);
  if (map.width !== dimensions.width || map.height !== dimensions.height || map.tiles.length !== map.width * map.height) errors.push('The generated dimensions do not match the request.');
  if (isGameBreakingMapSize(options.size) || isGameBreakingGeometry(options.geometry)) warnings.push(V3_DIMENSION_WARNING);
  const majors = map.startLocations.filter(s => !s.cityState), minors = map.startLocations.filter(s => s.cityState);
  if (majors.length !== options.players) errors.push(`Requested ${options.players} players; found ${majors.length} viable starts.`);
  if (minors.length !== options.cityStates) errors.push(`Requested ${options.cityStates} city states; found ${minors.length}.`);
  for (const issue of validateCiv5Map(map)) if (issue.severity === 'ERROR') errors.push(issue.message);
  let placementErrors = 0;
  for (const tile of map.tiles) if (!featurePlacementVerdict(map, tile).valid || !resourcePlacementVerdict(map, tile).valid || !wonderPlacementVerdict(map, tile).valid || (isWaterTerrain(map, tile) && tile.elevation !== 0)) placementErrors++;
  if (placementErrors) errors.push(`${placementErrors} illegal terrain/content placements remain.`);
  const coastlines = assessCoastlines(map);
  errors.push(...coastlines.errors);
  const graph = adjacency(map), areas = openingAreas(map, graph);
  const starts = majors.map((start, player) => {
    const index = start.y * map.width + start.x, area = areas[player] ?? [];
    if (!map.tiles[index] || !isPassableLand(map, map.tiles[index])) errors.push(`Player ${player + 1} has an impassable start.`);
    if (area.length < plan.minimumOpeningLand) errors.push(`Player ${player + 1} has too little reachable opening land.`);
    if (majors.some((other, j) => j < player && distance(map, index, other.y * map.width + other.x) < 5)) errors.push('Major starts are too close.');
    const count = (group: string) => area.filter(i => resourceGroup(map.resources[map.tiles[i].resource] ?? '') === group).length;
    for (const [group, target] of Object.entries(balance.perStart?.[player] ?? balance.targets)) if (count(group) !== target) errors.push(`Player ${player + 1} does not have the planned ${group} budget.`);
    const earlyStrategicUnits = area.reduce((sum, i) => sum + (resourceGroup(map.resources[map.tiles[i].resource] ?? '') === 'earlyStrategic' ? map.tiles[i].resourceAmount : 0), 0);
    const openingValue = openingTerrainValue(map, area);
    const exposure = map.tiles[index] ? landExposure(map, graph, index) : 0;
    return { player: start.player, exposure, reachableLand: area.length, expansionLand: reachable(map, graph, index, 6).length, bonus: count('bonus'), luxury: count('luxury'), earlyStrategic: count('earlyStrategic'), earlyStrategicUnits, openingValue };
  });
  const land = map.tiles.filter(tile => !isWaterTerrain(map, tile)), passable = land.filter(tile => tile.elevation < 2);
  const values = starts.map(start => start.openingValue), average = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const scoreSpread = values.length ? Math.round((Math.max(...values) - Math.min(...values)) / Math.max(1, average) * 100) : 0;
  if (plan.asymmetric) {
    const poor = starts.filter(s => s.luxury === 0), rich = starts.filter(s => s.luxury === 2);
    if (!poor.length || poor.length !== rich.length ||
        Math.min(...rich.map(s => s.exposure)) - Math.max(...poor.map(s => s.exposure)) < 3 ||
        Math.min(...rich.map(s => s.bonus)) <= Math.max(...poor.map(s => s.bonus))) {
      errors.push('Cannot give the richer regions more open land approaches. Try more varied terrain.');
    }
  }
  if (!plan.asymmetric && scoreSpread > 25) warnings.push(balance.normalized ? `Opening terrain estimates differ by ${scoreSpread}%, despite matched early resource budgets.` : `Starting-opportunity estimates differ by ${scoreSpread}% under these settings.`);
  const waterPercent = (map.tiles.length - land.length) / map.tiles.length * 100, mountainPercent = land.filter(tile => tile.elevation === 2).length / Math.max(1, land.length) * 100;
  if (Math.abs(waterPercent - options.waterPercent) > 10) warnings.push('The native geography differs from the requested water target.');
  const openingTiles = new Set(areas.flat()), access = frontierAccess(map, graph);
  const frontiers = map.tiles.flatMap((tile, i) => !openingTiles.has(i) && isPassableLand(map, tile) && ['luxury', 'lateStrategic'].includes(resourceGroup(map.resources[tile.resource] ?? '')) ? [i] : []);
  const sharedResourceAccess = frontiers.reduce((sum, i) => sum + access[i], 0) / Math.max(1, frontiers.length);
  const routes = routeControl(map, graph);
  if (plan.recipe.mapType === 'SHATTERED_BASINS') {
    const objects = map.structure?.objects ?? [];
    const straits = objects.filter(o => o.attributes?.role === 'NARROW_STRAIT');
    const canals = objects.filter(o => o.attributes?.role === 'CANAL_ISTHMUS');
    const water = components(graph, i => isWaterTerrain(map, map.tiles[i]) && !/ICE/.test(map.features[map.tiles[i].feature] ?? ''));
    const basin = new Int32Array(map.tiles.length).fill(-1);
    water.forEach((group, id) => {
      if (group.length >= 8 && group.every(i => graph[i].length === 6)) for (const i of group) basin[i] = id;
    });
    if (!straits.length || straits.some(o => !o.tileIndices.every(i => routes.sea.has(i) && basin[i] >= 0))) {
      errors.push('The inland seas need a navigable crossing between substantial basins.');
    }
    for (const canal of canals) for (const i of canal.tileIndices) {
      const shores = new Set(graph[i].map(j => basin[j]).filter(id => id >= 0));
      const tile = map.tiles[i];
      if (shores.size < 2 || !isPassableLand(map, tile) || tile.wonder !== 255 || tile.improvement ||
          map.startLocations.some(s => s.y * map.width + s.x === i)) errors.push('An inland canal site lost access to its two shores.');
    }
  }
  const regions = {
    landmasses: components(graph, i => !isWaterTerrain(map, map.tiles[i])).filter(group => group.length >= 5).length,
    enclosedSeas: components(graph, i => isWaterTerrain(map, map.tiles[i])).filter(group => group.length > 10 && group.every(i => graph[i].length === 6)).length,
    landGates: routes.land.size,
    seaGates: routes.sea.size,
    oasisGroups: components(graph, i => map.features[map.tiles[i].feature] === 'FEATURE_OASIS').length,
  };
  const strategy = strategicAssessment(map, graph);
  return { strategy, regions, coastlines, sharedResourceAccess, accepted: !errors.length, errors: [...new Set(errors)], warnings, waterPercent, mountainPercent, movementCost: passable.reduce((sum, t) => sum + 1 + Number(t.elevation === 1 || /FOREST|JUNGLE|MARSH/.test(map.features[t.feature] ?? '')), 0) / Math.max(1, passable.length), coldLandPercent: land.filter(t => /SNOW|TUNDRA/.test(map.terrains[t.terrain])).length / Math.max(1, land.length) * 100, terrainVariety: new Set(land.map(t => t.terrain)).size, resourceTiles: map.tiles.filter(t => t.resource !== 255).length, scoreSpread, starts };
}


/** Rank only candidates that have already passed every hard acceptance
 * check. Separate openings should offer distinct reachable sites. A missing
 * option is a trade-off, never a reason to manufacture a settlement. */
export function candidatePenalty(assessment: V3Assessment, plan: V3Plan) {
  const { strategy, scoreSpread } = assessment;
  if (plan.contact === 'NATIVE' && !plan.homelands.length) return scoreSpread;
  const expected = preferredGroups(plan.contact, strategy.openings.length);
  const mismatch = expected.length > 0 && expected.join() !== strategy.groups.join();
  const missingDivide = expected.length > 1 && strategy.groups.length === 1;
  const oneWay = strategy.openings.filter(o => o.alternatives.filter(s => s.access !== 'ocean').length < 2).length;
  const narrow = strategy.openings.filter(o => new Set(o.alternatives.map(s => s.kind)).size < 2).length;
  const isolated = strategy.openings.filter(o => o.unreachable > 0).length;
  const contest = strategy.destinations.some(s => s.contested) ? 0 : plan.competition * 6;
  const terrain = plan.asymmetric ? Math.max(0,scoreSpread - 60) * .25 : scoreSpread;
  const room = assessment.starts.map(s => s.expansionLand);
  const disparity = Math.max(...room) / Math.max(1, Math.min(...room));
  const expansion = plan.asymmetric ? 0 : Math.min(30, Math.max(0, disparity - 1.6) * 40);
  // Losing every barrier is more significant than putting a third
  // neighbour on one side. Prefer a different model if the request fits.
  const contact = missingDivide ? 26 : mismatch ? 12 : 0;
  return terrain + expansion + contact + oneWay * 8 + narrow * 3 + isolated * 8 + contest;
}
