import type { TileProtectionMask } from '../authoring-schema.ts';
import type { Civ5Map } from '../civ5-map.ts';
import { featurePlacementVerdict, isWaterTerrain } from '../civ5-rules.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { reconstructCiv5RiverEdgeSystems } from '../rivers.ts';
import { fraction, protectedSites, refineLocal, reviewEdit, selected, type RefineResult, type RefineStrength } from './refine.ts';
import { regionalClimate } from './regional.ts';
import { adjacency, noise } from './spatial.ts';

const standardTerrain = new Set(['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT', 'TERRAIN_TUNDRA', 'TERRAIN_SNOW', 'TERRAIN_COAST', 'TERRAIN_OCEAN']);
const defined = (id: number) => id >= 0 && id < 255;

function ranked(indices: number[], score: (i: number) => number) {
  return indices.map(i => ({ i, score: score(i) }))
    .sort((a, b) => b.score - a.score || a.i - b.i).map(entry => entry.i);
}

// Sample in hex coordinates. A wrapped selection should not have a seam at column zero.
function fields(map: Civ5Map, variation: number) {
  const seed = deterministicPassSeed(map.generation?.seed || map.name, 'V3:area', 1, variation);
  return (i: number, scale: number, layer: number) => {
    const row = Math.floor(i / map.width), x = i % map.width + (row % 2) * .5;
    const sample = (column: number) => noise(column / scale, row * Math.sqrt(3) / (2 * scale), seed ^ layer);
    if (!map.wraps) return sample(x);
    const t = x / map.width;
    return sample(x) * (1 - t) + sample(x - map.width) * t;
  };
}

export type AreaLayer = 'landscape' | 'relief' | 'water' | 'biome' | 'cover' | 'resources';

export function regenerateArea(source: Civ5Map, indices: number[], target: AreaLayer,
  strength: RefineStrength, variation: number, mask?: TileProtectionMask): RefineResult {
  if (target === 'biome' || target === 'cover' || target === 'resources') {
    return refineLocal(source, target === 'resources' ? 'redistribute' : target, indices, strength, mask, variation);
  }
  const requested = selected(source, indices), amount = fraction(strength);
  if (!requested.length) throw new Error('Select a region, area or tile before regenerating.');
  if (!['landscape', 'relief', 'water'].includes(target)) throw new Error('Choose a valid layer to regenerate.');
  if (!Number.isSafeInteger(variation) || variation < 1) throw new Error('Choose a valid variation.');
  const locks = mask ? Object.values(mask.channels) : [];
  if (mask && (mask.width !== source.width || mask.height !== source.height || locks.some(c => c.length !== source.tiles.length))) {
    throw new Error('The protection mask belongs to another map.');
  }

  const map = { ...source, tiles: source.tiles.slice() };
  const sites = protectedSites(source), fixedRelief = new Set<number>();
  if (source.tiles.some(t => t.river)) {
    for (const system of reconstructCiv5RiverEdgeSystems(source)) {
      for (const i of system.tileIndices) fixedRelief.add(i);
      for (const i of system.sourceTileIndices) fixedRelief.add(i);
      for (const i of system.outletTileIndices) sites.add(i);
    }
  }
  const water = (i: number) => isWaterTerrain(source, source.tiles[i]);
  const land: number[] = [], sea: number[] = [];
  for (const i of requested) {
    const tile = source.tiles[i], feature = source.features[tile.feature];
    // Keep deposits with their original habitat and leave special or modded features alone.
    if (sites.has(i) || tile.resource !== 255 || locks.some(c => c[i]) || !standardTerrain.has(source.terrains[tile.terrain])) continue;
    if (water(i)) {
      if (target !== 'relief' && tile.elevation === 0 && (tile.feature === 255 || feature === 'FEATURE_ICE')) sea.push(i);
    } else {
      if (tile.river) fixedRelief.add(i);
      if (target === 'water' || (target === 'relief' && fixedRelief.has(i))) continue;
      if (tile.feature === 255 || ['FEATURE_FOREST', 'FEATURE_JUNGLE', 'FEATURE_MARSH'].includes(feature)) land.push(i);
    }
  }
  const graph = adjacency(source), sample = fields(source, variation);
  // Strength controls the footprint, independently of the ridges and shoals inside it.
  const patch = (cells: number[]) => ranked(cells, i => sample(i, 6, 43) + .3 * sample(i, 2, 71))
    .slice(0, Math.ceil(cells.length * amount));
  const ground = patch(land), ocean = patch(sea);
  const heights = ranked(ground.filter(i => !fixedRelief.has(i)), i => {
    const neighbours = graph[i].reduce((sum, j) => sum + source.tiles[j].elevation, 0);
    const ridge = 1 - Math.abs(2 * sample(i, 6, 97) - 1);
    return ridge + .55 * sample(i, 2.5, 139) + .04 * neighbours;
  });
  // Local percentiles produce recognisable uplands even on a small, initially flat plain.
  heights.forEach((i, rank) => {
    const tile = source.tiles[i];
    const elevation = rank < Math.round(heights.length * .08) ? 2 : rank < Math.round(heights.length * .42) ? 1 : 0;
    const next = { ...tile, elevation };
    if (heights.length === 1) next.elevation = (tile.elevation + 1 + variation % 2) % 3;
    if (target === 'relief' && !featurePlacementVerdict(map, next).valid) {
      next.elevation = tile.elevation === 0 ? 1 : 0;
      if (!featurePlacementVerdict(map, next).valid) return;
    }
    map.tiles[i] = next;
  });

  if (target === 'landscape' && ground.length) {
    // Read the complete new relief, without letting an earlier biome write affect a later one.
    const climate = regionalClimate({ ...map, tiles: map.tiles.slice() }, graph, variation);
    for (const i of ground) {
      const proposal = climate(i), tile = { ...map.tiles[i] };
      if (defined(proposal.terrain)) tile.terrain = proposal.terrain;
      if (defined(proposal.feature) || proposal.feature === 255) tile.feature = proposal.feature;
      if (!featurePlacementVerdict(map, tile).valid) tile.feature = 255;
      map.tiles[i] = tile;
    }
  }

  const coast = map.terrains.indexOf('TERRAIN_COAST'), deep = map.terrains.indexOf('TERRAIN_OCEAN');
  const ice = map.features.indexOf('FEATURE_ICE');
  const shore = new Set(ocean.filter(i => graph[i].some(j => !water(j))));
  const shelf = ranked(ocean, i => (shore.has(i) ? .55 : 0) + sample(i, 5, 173) + .35 * sample(i, 2, 233));
  const shallows = Math.max(1, Math.min(ocean.length - 1, Math.round(ocean.length * .22 + shore.size * .65)));
  shelf.forEach((i, rank) => {
    const tile = { ...source.tiles[i] };
    if (defined(coast) && defined(deep)) {
      const shallow = ocean.length === 1 ? tile.terrain === deep : rank < shallows;
      tile.terrain = shallow ? coast : deep;
    }
    const latitude = Math.abs(2 * (Math.floor(i / map.width) + .5) / map.height - 1);
    const cold = graph[i].some(j => /SNOW|TUNDRA/.test(map.terrains[source.tiles[j].terrain]));
    const frost = latitude + (cold ? .16 : 0) + .36 * (sample(i, 4, 307) - .5);
    if (defined(ice)) tile.feature = frost > .87 ? ice : 255;
    map.tiles[i] = tile;
  });
  const result = reviewEdit(source, map, [...ground, ...ocean], 0, requested.length - land.length - sea.length);
  if (!result.changed.length) result.effect = 'Try another variation or select a larger area with editable ' +
    (target === 'water' ? 'water.' : target === 'relief' ? 'land.' : 'tiles.');
  return result;
}
