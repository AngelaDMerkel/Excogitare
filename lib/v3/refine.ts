import { shortestPass, regionalClimate, restoreFlow } from './regional.ts';
import type { ProtectionChannel, TileProtectionMask } from '../authoring-schema.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { reconstructCiv5RiverEdgeSystems } from '../rivers.ts';
import { openingAreas } from './openings.ts';
import type { Civ5Map, Civ5Tile } from '../civ5-map.ts';
import { featurePlacementVerdict, resourcePlacementVerdict, wonderPlacementVerdict, isWaterTerrain, isPassableLand } from '../civ5-rules.ts';
import { adjacency, noise, components } from './spatial.ts';
import { mapResourceCategory } from './map-layers.ts';

export type RefineStrength = 'light' | 'moderate' | 'strong';
const channels = {
  grass: 'CLIMATE', plains: 'CLIMATE', desert: 'CLIMATE', tundra: 'CLIMATE', snow: 'CLIMATE', biome: 'CLIMATE',
  hills: 'ELEVATION', mountains: 'ELEVATION', flat: 'ELEVATION', crossing: 'ELEVATION', pass: 'ELEVATION', flatten: 'ELEVATION',
  woodland: 'FEATURES', jungle: 'FEATURES', marsh: 'FEATURES', thin: 'FEATURES', drain: 'FEATURES', oasis: 'FEATURES', cover: 'FEATURES',
  coast: 'TOPOLOGY', ocean: 'TOPOLOGY', freeze: 'FEATURES', thaw: 'FEATURES', flow: 'HYDROLOGY',
  redistribute: 'CONTENT', removeDeposit: 'CONTENT',
} as const satisfies Record<string, ProtectionChannel>;
export type LocalRefinement = keyof typeof channels | `deposit:${string}`;
export type GlobalRefinement = {
  climate: 'unchanged' | 'cooler' | 'warmer' | 'drier' | 'wetter';
  relief: 'unchanged' | 'flatter' | 'rugged' | 'lower';
  vegetation: 'unchanged' | 'sparser' | 'denser';
  resources: 'unchanged' | 'fewer' | 'more' | 'redistribute';
  strength: RefineStrength;
};
export type RefineResult = { skipped: number; affectedOpenings: number; effect?: string; map: Civ5Map; changed: number[]; removedFeatures: number; removedResources: number; movedResources: number; addedResources: number };
const strengths = { light: .2, moderate: .5, strong: 1 };

export function selected(map: Civ5Map, indices: number[]) {
  if (indices.some(i => !Number.isInteger(i) || i < 0 || i >= map.tiles.length)) throw new Error('Select the area again; this selection belongs to another map.');
  return [...new Set(indices)];
}
function newPlacementError(map: Civ5Map, before: Civ5Tile, after: Civ5Tile) {
  return [featurePlacementVerdict, resourcePlacementVerdict, wonderPlacementVerdict].some(check => check(map, before).valid && !check(map, after).valid);
}
export function fraction(strength: RefineStrength) {
  if (!Object.hasOwn(strengths, strength)) throw new Error('Choose a valid refinement strength.');
  return strengths[strength];
}
function rank(map: Civ5Map, indices: number[], amount: number, score: (i: number) => number = () => 0, variation = 1) {
  // Coherent spatial variation avoids a row-order bias; existing geography supplies the main rank.
  const seed = deterministicPassSeed(map.generation?.seed || map.name, 'V3:refine', 1, variation);
  const value = (i: number) => score(i) + noise(i % map.width / 5, Math.floor(i / map.width) / 5, seed) * .25;
  return [...indices].map(i => ({ i, score: value(i) })).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, Math.ceil(indices.length * amount)).map(x => x.i);
}
function draft(source: Civ5Map, scope?: number[]) {
  const tiles = scope ? source.tiles.slice() : source.tiles.map(t => ({ ...t }));
  if (scope) for (const i of scope) tiles[i] = { ...tiles[i] };
  return { ...source, tiles };
}

export function reviewEdit(source: Civ5Map, map: Civ5Map, scope: number[], movedResources = 0, skipped = 0, effect?: string): RefineResult {
  const changed: number[] = [];
  let removedFeatures = 0, removedResources = 0, addedResources = 0;
  for (const i of scope) {
    const before = source.tiles[i], tile = map.tiles[i];
    if (before.terrain === tile.terrain && before.elevation === tile.elevation && before.river === tile.river &&
        before.feature === tile.feature && before.wonder === tile.wonder && before.resource === tile.resource &&
        before.resourceAmount === tile.resourceAmount) continue;
    changed.push(i);
    if (before.feature !== 255 && tile.feature === 255) removedFeatures++;
    if (before.resource !== 255 && tile.resource === 255) removedResources++;
    if (before.resource === 255 && tile.resource !== 255) addedResources++;
  }
  const modified = new Set(changed);
  const affectedOpenings = source.startLocations.length
    ? openingAreas(source).filter(area => area.some(i => modified.has(i))).length : 0;
  return { map, changed, skipped, effect, affectedOpenings, removedFeatures,
    removedResources: Math.max(0, removedResources - movedResources),
    addedResources: Math.max(0, addedResources - movedResources), movedResources };
}

function occupied(map: Civ5Map) {
  return new Set([...map.startLocations, ...(map.cities ?? [])].map(s => s.y * map.width + s.x));
}

export function protectedSites(map: Civ5Map) {
  const sites = occupied(map);
  map.tiles.forEach((tile, index) => {
    if (tile.wonder !== 255 || tile.route || tile.improvement) sites.add(index);
  });
  return sites;
}

function headwaters(map: Civ5Map) {
  return new Set(map.tiles.some(t => t.river) ? reconstructCiv5RiverEdgeSystems(map).flatMap(s => s.sourceTileIndices) : []);
}

function relocate(map: Civ5Map, indices: number[], amount: number, graph: number[][], variation = 1) {
  const reserved = occupied(map);
  const owner = new Int32Array(map.tiles.length).fill(-1);
  openingAreas(map, graph).forEach((area, player) => area.forEach(i => { owner[i] = player; }));
  const sources = rank(map, indices.filter(i => map.tiles[i].resource !== 255 && map.tiles[i].wonder === 255 && !reserved.has(i)), amount, undefined, variation);
  const targets = rank(map, indices.filter(i => !reserved.has(i) && map.tiles[i].resource === 255 && map.tiles[i].wonder === 255 &&
    map.tiles[i].elevation < 2 && !/ICE|OASIS/.test(map.features[map.tiles[i].feature] ?? '')), 1, undefined, variation);
  // A move must stay in the same reachable opening (or outside all of them).
  const pools = new Map<string, number[]>();
  let moved = 0;
  for (const i of sources) {
    const source = map.tiles[i], key = owner[i] + '/' + source.resource;
    if (!pools.has(key)) pools.set(key, targets.filter(j => owner[i] === owner[j] &&
      resourcePlacementVerdict(map, { ...map.tiles[j], resource: source.resource, resourceAmount: source.resourceAmount }).valid).reverse());
    const pool = pools.get(key)!;
    let target = pool.pop();
    while (target !== undefined && map.tiles[target].resource !== 255) target = pool.pop();
    if (target === undefined) continue;
    map.tiles[target].resource = source.resource; map.tiles[target].resourceAmount = source.resourceAmount;
    source.resource = 255; source.resourceAmount = 0; moved++;
  }
  return { moved, skipped: sources.length - moved };
}

export function refineLocal(source: Civ5Map, action: LocalRefinement, indices: number[], strength: RefineStrength = 'moderate', mask?: TileProtectionMask, variation = 1): RefineResult {
  const deposit = typeof action === 'string' && action.startsWith('deposit:');
  if (!deposit && !Object.hasOwn(channels, action)) throw new Error('Choose a valid local adjustment.');
  if (!Number.isSafeInteger(variation) || variation < 1) throw new Error('Choose a valid variation.');
  const requested = selected(source, indices), amount = fraction(strength);
  if (!requested.length) throw new Error('Select a region, area or tile before previewing a local change.');
  if (mask && (mask.width !== source.width || mask.height !== source.height)) throw new Error('The protection mask belongs to another map.');
  const channel = deposit ? 'CONTENT' : channels[action as keyof typeof channels];
  // Flow repair only changes direction bits. It must see the entire selected
  // drainage tree, including riverbanks that also contain a start or city.
  const protectedTiles = action === 'flow' ? new Set<number>() : protectedSites(source);
  if (channel === 'ELEVATION') for (const i of headwaters(source)) protectedTiles.add(i);
  const scope = requested.filter(i => !protectedTiles.has(i) && !mask?.channels[channel][i]);
  let skipped = requested.length - scope.length;
  const map = draft(source, scope), graph = adjacency(map);
  if (action === 'redistribute') {
    const moves = relocate(map, scope, amount, graph, variation);
    return reviewEdit(source, map, scope, moves.moved, skipped + moves.skipped);
  }
  if (action === 'flow') {
    const repair = restoreFlow(map, new Set(scope));
    return reviewEdit(source, map, scope, 0, skipped + repair.skipped, repair.corrected ? 'Flow restored' : 'Select an entire river with reversed flow and one clear outlet.');
  }
  const climate = action === 'biome' || action === 'cover' ? regionalClimate(source, graph, variation) : undefined;
  // Imported files can reorder or omit definitions. Never write an assumed ID.
  const terrain = (channel === 'CLIMATE' && !climate) || channel === 'TOPOLOGY'
    ? map.terrains.indexOf('TERRAIN_' + action.toUpperCase()) : undefined;
  const featureType = action === 'woodland' ? 'FOREST' : action === 'freeze' ? 'ICE' :
    action === 'jungle' || action === 'oasis' || action === 'marsh' ? action.toUpperCase() : undefined;
  const addition = featureType ? map.features.indexOf('FEATURE_' + featureType) : undefined;
  const resource = deposit ? map.resources.indexOf(action.slice('deposit:'.length)) : undefined;
  if ([terrain, addition].some(id => id !== undefined && (id < 0 || id >= 255)) || (resource !== undefined &&
      (resource < 0 || resource >= 255 || mapResourceCategory(map.resources[resource]) === 'other'))) {
    throw new Error('This map has no supported definition for that change.');
  }
  const candidates = new Map<number, Civ5Tile>();
  const waterAction = channel === 'TOPOLOGY' || action === 'freeze' || action === 'thaw';
  for (const i of scope) {
    const original = map.tiles[i];
    if (channel !== 'CONTENT' && isWaterTerrain(map, original) !== waterAction) continue;
    const tile = { ...original }, feature = map.features[tile.feature] ?? '';
    if (terrain !== undefined) {
      if (tile.terrain === terrain) continue;
      tile.terrain = terrain;
    } else if (resource !== undefined) {
      if (tile.resource !== 255 || /ICE|OASIS/.test(feature)) continue;
      tile.resource = resource;
      tile.resourceAmount = mapResourceCategory(map.resources[resource]) === 'strategic' ? 2 : 1;
    } else if (action === 'removeDeposit' && tile.resource !== 255) {
      tile.resource = 255;
      tile.resourceAmount = 0;
    } else if (climate) {
      const proposed = climate(i);
      if (action === 'biome') {
        if (proposed.terrain === tile.terrain) continue;
        if (proposed.terrain < 0) { skipped++; continue; }
        tile.terrain = proposed.terrain;
      } else {
        if (tile.feature !== 255 && !/FOREST|JUNGLE|MARSH/.test(feature)) { skipped++; continue; }
        if (proposed.feature === tile.feature) continue;
        if (proposed.feature < 0) { skipped++; continue; }
        tile.feature = proposed.feature;
      }
    }
    else if ((action === 'pass' || action === 'crossing') && tile.elevation === 2) tile.elevation = 1;
    else if (action === 'flatten' && tile.elevation === 1) tile.elevation = 0;
    else if (action === 'hills' && tile.elevation !== 1) tile.elevation = 1;
    else if (action === 'flat' && tile.elevation !== 0) tile.elevation = 0;
    else if (action === 'mountains' && tile.elevation !== 2) tile.elevation = 2;
    else if (addition !== undefined && tile.feature === 255 && (action !== 'freeze' || tile.resource === 255)) tile.feature = addition;
    else if (action === 'thin' && /FOREST|JUNGLE/.test(feature)) tile.feature = 255;
    else if (action === 'drain' && /MARSH/.test(feature)) tile.feature = 255;
    else if (action === 'thaw' && /ICE/.test(feature)) tile.feature = 255;
    else continue;
    // Direct terrain painting may clear ordinary vegetation. Regenerating a
    // single layer must instead respect every other layer, including cover.
    if ((terrain !== undefined || channel === 'ELEVATION') && !mask?.channels.FEATURES[i] &&
        /FOREST|JUNGLE|MARSH/.test(feature) && featurePlacementVerdict(map, original).valid &&
        !featurePlacementVerdict(map, tile).valid) tile.feature = 255;
    if (!newPlacementError(map, original, tile)) candidates.set(i, tile);
    else skipped++;
  }
  if (action === 'crossing') {
    const path = shortestPass(map, graph, new Set(candidates.keys()));
    if (!path.length) return reviewEdit(source, map, scope, 0, skipped, 'Select a ridge separating two disconnected areas of land.');
    const count = (world: Civ5Map) => components(graph, i => isPassableLand(world, world.tiles[i])).length;
    for (const i of path) map.tiles[i] = candidates.get(i)!;
    if (count(map) >= count(source)) throw new Error('The proposed pass did not connect two land routes.');
    return reviewEdit(source, map, scope, 0, skipped, 'Route opened');
  }
  const proximity = (i: number) => graph[i].filter(j => /FOREST|JUNGLE/.test(map.features[map.tiles[j].feature] ?? '')).length;
  for (const i of rank(map, [...candidates.keys()], amount, action === 'woodland' ? proximity : () => 0)) map.tiles[i] = candidates.get(i)!;
  return reviewEdit(source, map, scope, 0, skipped);
}

export function refineGlobal(source: Civ5Map, options: GlobalRefinement): RefineResult {
  const amount = fraction(options.strength), map = draft(source), graph = adjacency(map), touched = new Set<number>();
  const all = map.tiles.map((_, i) => i), land = (i: number) => !isWaterTerrain(map, map.tiles[i]) && map.tiles[i].wonder === 255;
  const choose = (predicate: (i: number) => boolean, score: (i: number) => number = () => 0) => rank(map, all.filter(predicate), amount, score);
  const climates: Record<string, Record<string, string>> = {
    warmer: { SNOW: 'TUNDRA', TUNDRA: 'PLAINS', GRASS: 'PLAINS' },
    cooler: { DESERT: 'PLAINS', PLAINS: 'TUNDRA', GRASS: 'TUNDRA', TUNDRA: 'SNOW' },
    drier: { GRASS: 'PLAINS', PLAINS: 'DESERT' }, wetter: { DESERT: 'PLAINS', PLAINS: 'GRASS' },
  };
  if (options.climate !== 'unchanged') {
    const changes = climates[options.climate]; if (!changes) throw new Error('Choose a valid climate adjustment.');
    const target = (i: number) => map.terrains.indexOf(`TERRAIN_${changes[(source.terrains[source.tiles[i].terrain] ?? '').replace('TERRAIN_', '')]}`);
    for (const i of choose(i => land(i) && target(i) >= 0, i => graph[i].filter(j => source.tiles[j].terrain === target(i)).length)) { map.tiles[i].terrain = target(i); touched.add(i); }
    const ice = map.features.indexOf('FEATURE_ICE');
    if (options.climate === 'warmer') {
      for (const i of choose(i => isWaterTerrain(map, map.tiles[i]) && map.tiles[i].wonder === 255 && /ICE/.test(map.features[map.tiles[i].feature] ?? ''),
        i => graph[i].filter(j => isWaterTerrain(source, source.tiles[j]) && !/ICE/.test(source.features[source.tiles[j].feature] ?? '')).length)) { map.tiles[i].feature = 255; touched.add(i); }
    } else if (options.climate === 'cooler' && ice >= 0) {
      for (const i of choose(i => isWaterTerrain(map, map.tiles[i]) && map.tiles[i].feature === 255 && map.tiles[i].resource === 255 && map.tiles[i].wonder === 255 &&
        graph[i].some(j => /ICE/.test(source.features[source.tiles[j].feature] ?? '') || /SNOW|TUNDRA/.test(source.terrains[source.tiles[j].terrain] ?? '')))) { map.tiles[i].feature = ice; touched.add(i); }
    }
  }
  let skipped = 0;
  if (options.relief !== 'unchanged') {
    const peaks = options.relief === 'rugged' ? new Set<number>() : headwaters(map);
    if (!['flatter', 'rugged', 'lower'].includes(options.relief)) throw new Error('Choose a valid relief adjustment.');
    const candidates = new Map<number, Civ5Tile>();
    for (const i of all) {
      const tile = map.tiles[i]; if (!land(i) || ![0,1,2].includes(tile.elevation)) continue;
      if (options.relief === 'rugged' ? tile.elevation !== 0 : options.relief === 'lower' ? tile.elevation !== 2 : tile.elevation < 1) continue;
      if (peaks.has(i)) { skipped++; continue; }
      const next = { ...tile, elevation: options.relief === 'rugged' ? 1 : tile.elevation - 1 };
      if (!newPlacementError(map, tile, next)) candidates.set(i, next);
    }
    for (const i of rank(map, [...candidates.keys()], amount, i => graph[i].filter(j => source.tiles[j].elevation > 0).length)) { map.tiles[i] = candidates.get(i)!; touched.add(i); }
  }
  const forest = map.features.indexOf('FEATURE_FOREST');
  if (options.vegetation === 'denser') {
    if (forest < 0) throw new Error('This map has no forest definition.');
    for (const i of choose(i => land(i) && map.tiles[i].feature === 255 && featurePlacementVerdict(map, { ...map.tiles[i], feature: forest }).valid,
      i => graph[i].filter(j => /FOREST|JUNGLE/.test(map.features[source.tiles[j].feature] ?? '')).length)) { map.tiles[i].feature = forest; touched.add(i); }
  } else if (options.vegetation === 'sparser') {
    for (const i of choose(i => land(i) && /FOREST|JUNGLE/.test(map.features[map.tiles[i].feature] ?? ''))) { map.tiles[i].feature = 255; touched.add(i); }
  } else if (options.vegetation !== 'unchanged') throw new Error('Choose a valid vegetation adjustment.');

  // Climate changes can invalidate existing content. Remove only newly incompatible items,
  // and report every removal in the result for the preview; unrelated old errors remain.
  for (const i of touched) {
    const before = source.tiles[i], tile = map.tiles[i];
    if (featurePlacementVerdict(source, before).valid && !featurePlacementVerdict(map, tile).valid) tile.feature = 255;
    if (resourcePlacementVerdict(source, before).valid && !resourcePlacementVerdict(map, tile).valid) { tile.resource = 255; tile.resourceAmount = 0; }
  }
  let moved = 0;
  if (options.resources === 'redistribute') {
    const moves = relocate(map, all, amount, graph);
    moved = moves.moved;
    skipped += moves.skipped;
  }
  else if (options.resources === 'fewer') {
    for (const i of rank(map, all.filter(i => map.tiles[i].resource !== 255 && map.tiles[i].wonder === 255), amount * .5)) { map.tiles[i].resource = 255; map.tiles[i].resourceAmount = 0; }
  } else if (options.resources === 'more') {
    const existing = source.tiles.filter(t => t.resource !== 255), present = [...new Set(existing.map(t => t.resource))].filter(i => !!map.resources[i]);
    const choices = present.length ? present : map.resources.flatMap((name, i) => mapResourceCategory(name) !== 'other' ? [i] : []);
    if (!choices.length) throw new Error('This map has no supported resource definitions.');
    const target = Math.max(1, Math.ceil(Math.max(existing.length, map.tiles.length * .03) * amount * .5)); let added = 0;
    const reserved = occupied(map);
    const sites = rank(map, all.filter(i => !reserved.has(i) && map.tiles[i].resource === 255 && map.tiles[i].wonder === 255 && map.tiles[i].elevation < 2 && !/ICE/.test(map.features[map.tiles[i].feature] ?? '')), 1);
    for (const i of sites) {
      const rotated = [...choices.slice(added % choices.length), ...choices.slice(0, added % choices.length)];
      const resource = rotated.find(resource => resourcePlacementVerdict(map, { ...map.tiles[i], resource }).valid);
      if (resource === undefined) continue;
      map.tiles[i].resource = resource; map.tiles[i].resourceAmount = mapResourceCategory(map.resources[resource]) === 'strategic' ? 2 : 1;
      if (++added >= target) break;
    }
  } else if (options.resources !== 'unchanged') throw new Error('Choose a valid resource adjustment.');
  return reviewEdit(source, map, all, moved, skipped);
}
