import { extremeClimate, faultFields, reshapeCoasts } from './insanity.ts';
import { climateRegions, type Province } from './regions.ts';
import { regionalFields, waterCycle, resolveDrainage } from './environments.ts';
import { reconstructCiv5RiverEdgeSystems } from '../rivers.ts';
import type { Civ5Map } from '../civ5-map.ts';
import type { EngineNarrativeStageSnapshot } from '../engine-narrative-diagnostics.ts';
import { enforceGeneratedPlacementLegality, generateRiverNetwork } from '../map-generator.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { featurePlacementVerdict, isWaterTerrain } from '../civ5-rules.ts';
import { applyWorldArchetype } from '../world-archetype.ts';
import { attachRiverSystems, markGenerationStructureStale } from '../generation-structure.ts';
import { adjacency, clamp, noise } from './spatial.ts';
import { randomStream, type V3Request } from './request.ts';
import type { V3Plan } from './plan.ts';
export type ClimateEvidence = { openedIceTiles?: number; reshapedTiles?: number; source: 'NATIVE' | 'INFERRED'; temperature: number[]; moisture: number[]; changedTiles: number; provinces?: Province[] };
export function developV3Surface(source: Civ5Map, request: V3Request, plan: V3Plan, native?: EngineNarrativeStageSnapshot): { map: Civ5Map; climate: ClimateEvidence } {
  let map = { ...source, tiles: source.tiles.map(tile => ({ ...tile })) };
  const seed = deterministicPassSeed(request.seed, 'V3:climate', 1);
  const temperature = map.tiles.map((t, i) => clamp(native?.temperatures?.[i] ?? (1 - Math.abs((Math.floor(i / map.width) + .5) / map.height * 2 - 1)) * .85 - t.elevation * .08));
  const moisture = map.tiles.map((t, i) => clamp(native?.moistures?.[i] ?? ({ 2: .72, 3: .45, 4: .12, 5: .4, 6: .3 }[t.terrain] ?? .8)));
  let provinces: Province[] | undefined;
  const faults = plan.regime ? faultFields(map, deterministicPassSeed(request.seed, 'V3:insanity:faults', 1)) : undefined;
  let reshapedTiles = 0;
  if (request.mode === 'STANDARD') {
    const p = request.parameters, variety = { UNIFORM: .18, SUBTLE: .55, VARIED: 1, DRAMATIC: 1.6 }[p.regionalVariety];
    const thermalShift = { COLD: -.34, COOL: -.12, TEMPERATE: 0, WARM: .12, HOT: .36 }[p.climate];
    const fields = regionalFields(map);
    const aridity = clamp((48 - plan.recipe.settings.waterPercent) / 38);
    const friction = { VERY_SLOW: .9, SLOW: .7, MODERATE: .48, FAST: .25, VERY_FAST: .07 }[p.mobility];
    const isolation = ['OPEN', 'LOW', 'MODERATE', 'HIGH', 'EXTREME'].indexOf(p.isolation) / 4;
    const harshness = ['GENTLE', 'MODERATE', 'DEMANDING', 'HARSH'].indexOf(p.challenge) / 3;
    const forest = map.features.indexOf('FEATURE_FOREST'), jungle = map.features.indexOf('FEATURE_JUNGLE'), marsh = map.features.indexOf('FEATURE_MARSH'), ice = map.features.indexOf('FEATURE_ICE');
    const coastDistance = new Int16Array(map.tiles.length).fill(-1), queue: number[] = [], graph = adjacency(map);
    if (plan.regime && faults && plan.recipe.mapType !== 'SHATTERED_BASINS') {
      // Crossroads depends on its exact saddles and enclosed water bodies.
      // Other models retain their reserved paths through the upheaval.
      reshapedTiles = reshapeCoasts(map, graph, plan.regime, faults, fields.paths);
    }
    map.tiles.forEach((tile, i) => { if (!isWaterTerrain(map, tile)) { coastDistance[i] = 0; queue.push(i); } });
    for (let cursor = 0; cursor < queue.length; cursor++) { const i = queue[cursor]; for (const j of graph[i]) if (coastDistance[j] < 0) { coastDistance[j] = coastDistance[i] + 1; queue.push(j); } }
    const coastWidth = [4, 3, 2, 1, 1][Math.round(isolation * 4)];
    const terrain = (name: string) => map.terrains.indexOf(`TERRAIN_${name}`);
    // Keep mountain abundance separate from local travel friction. Rank within
    // the existing ridges first, then add on high native relief if needed.
    const land = map.tiles.flatMap((tile, i) => !isWaterTerrain(map, tile) ? [i] : []);
    const target = Math.round(land.length * plan.recipe.settings.mountainPercent / 100);
    const headwaters = new Set(faults ? [] : reconstructCiv5RiverEdgeSystems(map).flatMap(s => s.sourceTileIndices));
    const rank = (i: number) => faults
      ? faults.ridge[i] * 1.65 + map.tiles[i].elevation * .48 + (native?.reliefValues?.[i] ?? .5) * .55 + fields.ridge[i]
      : (headwaters.has(i) ? 8 : 0) + map.tiles[i].elevation * 1.2 +
      (native?.reliefValues?.[i] ?? noise(i % map.width / 7, Math.floor(i / map.width) / 7, seed)) + fields.ridge[i];
    const mountains = new Set(land.filter(i => !fields.paths[i]).sort((a, b) => rank(b) - rank(a) || a - b).slice(0, target));
    for (const i of land) { if (mountains.has(i)) map.tiles[i].elevation = 2; else if (map.tiles[i].elevation === 2) map.tiles[i].elevation = 1; }
    for (let i = 0; i < map.tiles.length; i++) {
      const x = i % map.width, y = Math.floor(i / map.width);
      const regional = noise(x / 9, y / 9, seed) - .5;
      // Mix the realised native biome back into the field. Native paths
      // and ecological regions must survive a change of contrast or latitude.
      const wet = [1, 1, .74, .43, .09, .37, .2][source.tiles[i].terrain] ?? .5;
      const baseline = moisture[i] * .67 + wet * .33;
      temperature[i] = clamp(temperature[i] + thermalShift + fields.warmth[i] + regional * .21 * variety);
      moisture[i] = clamp(.52 + (baseline - .52) * variety + fields.wetness[i] +
        regional * .3 * variety - harshness * .13 - aridity * .15);
    }
    if (plan.regime && faults) {
      extremeClimate(map, graph, plan.regime, faults, temperature, moisture, thermalShift, .53 + variety * .2);
    }
    const cycle = waterCycle(map, graph, plan, temperature, moisture, variety);
    const regions = request.generationStyle !== 'CLASSIC' ? climateRegions(map, graph, deterministicPassSeed(request.seed, 'V3:regions', 1), temperature, moisture, variety) : undefined;
    provinces = regions?.provinces;
    for (let i = 0; i < map.tiles.length; i++) {
      const tile = map.tiles[i], x = i % map.width, y = Math.floor(i / map.width);
      if (isWaterTerrain(map, tile)) {
        // Vary shelf width regionally while retaining the band next to land.
        const shelf = noise(x / 8, y / 8, seed ^ 139);
        const breadth = !regions ? coastWidth : Math.max(1, coastWidth + (shelf < .25 ? -1 : shelf > .72 && isolation < .9 ? 1 : 0));
        tile.terrain = terrain(coastDistance[i] <= breadth ? 'COAST' : 'OCEAN');
        tile.elevation = 0; tile.feature = !fields.paths[i] && temperature[i] < .13 && ice >= 0 ? ice : 255;
        continue;
      }
      const t = temperature[i], m = moisture[i];
      tile.terrain = terrain(t < .12 ? 'SNOW' : t < .27 ? 'TUNDRA' : m < .24 && t > .38 ? 'DESERT' : m > .5 ? 'GRASS' : 'PLAINS');
      if (tile.terrain < 0) throw new Error('The engine omitted a required terrain definition.');
      tile.feature = 255;
      if (tile.elevation === 2 || tile.wonder !== 255) continue;
      const adoption = regions
        ? noise(x / 3.6, y / 3.6, seed ^ 9217) * .71 + noise(x / 8, y / 8, seed ^ 7103) * .29
        : noise(x / 2.3, y / 2.3, seed ^ 9217);
      const cover = regions ? m * .6 + regions.cover[i] * .65 + .26 : m + .35;
      if (adoption < friction * cover) {
        const feature = m > .72 && tile.elevation === 0 && t > .3 && adoption < friction * .18 ? marsh : t > .7 && m > .62 ? jungle : forest;
        if (feature >= 0 && featurePlacementVerdict(map, { ...tile, feature }).valid) tile.feature = feature;
      }
      if (tile.elevation === 0 && friction > .6 && noise(x / 4, y / 4, seed ^ 1831) < (friction - .6) * .5) tile.elevation = 1;
    }
    if (faults) {
      // Route complete catchments against the new peaks and shoreline.
      const relief = map.tiles.map((tile,i) => tile.elevation * .36 + faults.ridge[i] * .28);
      const rivers = generateRiverNetwork(map.tiles, relief, moisture, map.width, map.height, map.wraps,
        plan.recipe.character, plan.recipe.settings.rainfall, randomStream(plan.seed, 'insanity:drainage'),
        undefined, plan.recipe.settings.riverDensity);
      map.tiles.forEach((tile, i) => { tile.river = rivers[i]; });
    }
    resolveDrainage(map, graph, plan, moisture, cycle);
    if (faults && map.structure) {
      map.structure = markGenerationStructureStale(attachRiverSystems(map, map.structure),
        'Insanity rebuilt the coast and drainage.', ['TOPOLOGY','HYDROLOGY']);
    }
  } else {
    // Advanced preserves the chosen native geometry, positions and content.
    // An explicitly selected archetype takes precedence over our climate.
    if (plan.regime && faults && plan.recipe.archetype === 'NARRATIVE_DEFAULT') {
      const { climate, rainfall } = plan.recipe.settings;
      const shift = climate === 'HOT' ? .25 : climate === 'COOL' ? -.2 : 0;
      extremeClimate(map, adjacency(map), plan.regime, faults, temperature, moisture, shift, .74);
      const dry = rainfall === 'ARID' ? .18 : rainfall === 'WET' ? -.16 : 0;
      for (const [i,tile] of map.tiles.entries()) {
        if (isWaterTerrain(map,tile) || tile.wonder !== 255 || tile.improvement ||
            map.features[tile.feature] === 'FEATURE_OASIS') continue;
        const t = temperature[i], m = clamp(moisture[i] - dry);
        moisture[i] = m;
        const terrain = map.terrains.indexOf(t < .12 ? 'TERRAIN_SNOW' : t < .27 ? 'TERRAIN_TUNDRA'
          : m < .24 && t > .38 ? 'TERRAIN_DESERT' : m > .5 ? 'TERRAIN_GRASS' : 'TERRAIN_PLAINS');
        if (terrain >= 0) tile.terrain = terrain;
        if (tile.feature === 255 && m > .68 && tile.elevation < 2) {
          const feature = map.features.indexOf(t > .68 ? 'FEATURE_JUNGLE' : 'FEATURE_FOREST');
          if (feature >= 0 && featurePlacementVerdict(map, { ...tile, feature }).valid) tile.feature = feature;
        }
      }
    }
    map = applyWorldArchetype(map, plan.recipe.archetype, plan.recipe.archetypeIntensity);
  }
  enforceGeneratedPlacementLegality(map);
  const changedTiles = map.tiles.filter((tile, i) => tile.terrain !== source.tiles[i].terrain || tile.feature !== source.tiles[i].feature || tile.elevation !== source.tiles[i].elevation).length;
  map.structure = markGenerationStructureStale(map.structure, 'V3 develops climate and movement before its own content and starting-opportunity assessment.', ['CLIMATE', 'RELIEF', 'CONTENT', 'STARTS']);
  return { map, climate: { ...(faults ? { reshapedTiles } : {}), source: native?.temperatures && native?.moistures ? 'NATIVE' : 'INFERRED', temperature, moisture, changedTiles, provinces } };
}
