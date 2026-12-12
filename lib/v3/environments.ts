import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, isWaterTerrain } from '../civ5-rules.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { generatedMapDefinitions, generateRiverNetwork, resolveMapDimensions } from '../map-generator.ts';
import { HEX_ROW_HEIGHT } from '../generation-space.ts';
import { adjacency, clamp, components, distance, noise } from './spatial.ts';
import { randomStream, STANDARD_CHOICES, type StandardParameters } from './request.ts';
import type { V3Plan } from './plan.ts';
import type { ClimateEvidence } from './surface.ts';

type Environment = StandardParameters['environment'];

// Geography is measured in hex widths. A wide canvas gives a crater more
// offshore space and an archipelago more chains, without stretching either.
export function shapeEnvironment(plan: V3Plan, seed: string) {
  const { size, geometry, waterPercent } = plan.recipe.settings;
  const { width, height } = resolveMapDimensions(size, geometry);
  const map: Civ5Map = { name: plan.premise, description: '', source: 'generated', version: 12,
    width, height, players: plan.homelands.length, wraps: false, worldSize: size,
    ...generatedMapDefinitions(), startLocations: [], tiles: [] };
  const n = width * height, random = randomStream(seed, 'landforms');
  const salt = deterministicPassSeed(seed, 'V3:landforms', 1);
  const wide = width >= height, across = wide ? width : height, along = wide ? height : width;
  const span = Math.min(width, height * HEX_ROW_HEIGHT);
  if (plan.environment === 'CALDERA' && span < 15) throw new Error('A crater needs more room across its rim. Choose a larger or less narrow map.');
  const mirror = random() < .5, phase = random() * Math.PI * 2, offset = random() * .12 - random() * .12;
  const radius = span * (.336 + random() * .043);
  const cx = width * (.5 + offset), cy = height * HEX_ROW_HEIGHT * (.46 + random() * .08);
  const neck = Math.floor(along * (.42 + random() * .16));
  const bends = Array.from({ length: along }, (_, v) =>
    Math.floor(across * (.5 + offset) + Math.sin(v / 5 + phase) * Math.min(3, across * .07)));
  // Keep the narrow channel continuous between adjacent rows, including
  // odd-row offsets. Farther out, give each sea its own axis and shoreline.
  const skew = random() < .5 ? -1 : 1;
  const scores: number[] = [], reliefValues: number[] = [], temperatures: number[] = [], moistures: number[] = [];
  const ridges = (x: number, y: number) => 1 - Math.abs(noise(x / 12, y / 8, salt + 2) * 2 - 1);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / width), col = i % width;
    const x = col + .5 + (row % 2) * .5, y = (row + .5) * HEX_ROW_HEIGHT;
    const u = mirror ? across - 1 - (wide ? col : row) : (wide ? col : row);
    const v = wide ? row : col;
    const regional = noise(x / 11, y / 11, salt) - .5, local = noise(x / 3, y / 3, salt + 1) - .5;
    const relief = ridges(x + regional * 5, y + local * 2) * .7 + local * .23 + regional * .3;
    const grain = local * .6 + regional;
    let score = 1, crest = 0;
    if (plan.environment === 'CALDERA') {
      const angle = Math.atan2(y - cy, x - cx);
      const ring = radius * (1 + .074 * Math.sin(3 * angle + phase) + .047 * Math.cos(7 * angle - phase));
      const delta = Math.hypot(x - cx, y - cy) - ring;
      // Reserve a continuous watershed. Outside it, eroded ejecta break
      // into headlands and islands. The central sea must remain open.
      const band = Math.max(1.15, radius * .09);
      crest = Math.max(0, 1 - Math.abs(delta) / (band * 2));
      score = Math.abs(delta) < band ? 4 : delta < -radius * .52 ? -4 :
        grain + .52 - Math.abs(delta) / (band * 3.2);
      if (delta > band * 2) score = Math.max(score, relief * .9 + grain * .55 - .94);
    } else if (plan.environment === 'AEGEAN') {
      // Submerged ridges run obliquely along the mainland. A shelf break
      // keeps the peninsulas and offshore arc distinct at low sea levels.
      const shore = across * (.26 + offset * .55) + span * .13 * Math.sin(v / 5 + phase);
      const arc = Math.sin((u + v * .34 + regional * 8) / 2.45 + phase);
      const mainland = (shore - u) / 5 + grain * 1.5;
      const islands = arc * .25 + relief * .8 + grain * .85 - .58 - plan.isolationStrength * .12;
      score = u < across * .4 ? Math.max(mainland, islands - .27) : islands;
      const channel = across * .4 + Math.sin(v / 5 + phase) * 1.8 + regional * 3;
      if (Math.abs(u - channel) <= 1.25) score = -5;
      // Cross faults break the arc into several navigable groups.
      if (u > channel && Math.cos(v * .71 + u * .16 + phase + local) > .78) score -= .64;
    } else if (plan.environment === 'STRAIT') {
      const d = Math.abs(v - neck);
      const centre = bends[v];
      const reach = d / (v < neck ? neck : along - neck);
      const axis = centre + skew * (v < neck ? -.15 : .11) * across * Math.min(1, reach * 2);
      const shelf = Math.sin(reach * Math.PI * .87);
      const half = across * (.09 + shelf * (v < neck ? .22 : .29));
      const delta = Math.abs(u - centre);
      const throat = plan.isolationStrength >= .75 ? 0 : 1;
      // A protected navigation channel connects both basins. The banks
      // pinch together at a single cross-section with no bypass.
      score = delta <= throat || (delta <= 1 && d > 0) ? -8 :
        d <= 1 ? 8 : (Math.abs(u - axis) - half) / Math.max(6, span * .21) +
          grain * 1.55 + relief * .55 + Math.max(0, .26 - reach) * 5;
    }
    scores.push(score);
    reliefValues.push(clamp(relief + crest * .23));
    temperatures.push(clamp(.83 - .46 * Math.abs(2 * y / (height * HEX_ROW_HEIGHT) - 1) + regional * .24 - relief * .1));
    moistures.push(clamp(.6 + regional * .57 + local * .27 - relief * .14));
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const land = new Set(order.slice(0, Math.round(n * (1 - waterPercent / 100))));
  map.tiles = scores.map((_, i) => ({
    terrain: land.has(i) ? 3 : 0, elevation: land.has(i) && reliefValues[i] > .47 ? 1 : 0,
    continent: land.has(i) ? 1 : 0, feature: 255, resource: 255, resourceAmount: 0, river: 0, wonder: 255,
  }));
  return { map, fields: { temperatures, moistures, reliefValues } };
}

function desertSprings(map: Civ5Map, climate: ClimateEvidence, p: StandardParameters, seed: string) {
  const graph = adjacency(map), random = randomStream(seed, 'springs');
  const oasis = map.features.indexOf('FEATURE_OASIS'), desert = map.terrains.indexOf('TERRAIN_DESERT');
  const wetness = STANDARD_CHOICES.water.indexOf(p.water);
  const budget = Math.max(2, Math.round(map.tiles.length / [530, 390, 275, 200, 138][wetness]));
  const candidates: { i: number; score: number }[] = [];
  const phaseSeed = deterministicPassSeed(seed, 'V3:dunes', 1);
  const wind = random() < .5 ? -1 : 1;
  for (const [i, tile] of map.tiles.entries()) {
    // Dune fields supply friction on a treeless surface.
    if (!tile.elevation && noise(i % map.width / 4, Math.floor(i / map.width) / 4, phaseSeed) <
        [.47, .32, .16, .08, 0][STANDARD_CHOICES.mobility.indexOf(p.mobility)]) tile.elevation = 1;
    tile.terrain = desert;
    tile.feature = 255;
    climate.moisture[i] *= .16;
  }
  for (const [i, tile] of map.tiles.entries()) {
    const slopes = graph[i].filter(j => map.tiles[j].elevation > 0);
    if (tile.elevation === 2 || slopes.length < 2) continue;
    const shelter = slopes.filter(j => Math.sign(j % map.width - i % map.width) === wind && map.tiles[j].elevation === 2).length;
    const valley = slopes.length >= 3 && slopes.length < 6;
    if (shelter || valley) candidates.push({ i, score: random() + shelter * .24 + Number(valley) * .36 - tile.elevation * .24 });
  }
  const springs: number[] = [];
  for (const { i } of candidates.sort((a, b) => b.score - a.score)) {
    if (springs.length >= budget) break;
    if (springs.some(j => distance(map, i, j) < 7)) continue;
    const neighbor = graph[i].find(j => map.tiles[j].elevation === 0 && graph[j].some(k => map.tiles[k].elevation > 0));
    const group = neighbor !== undefined && random() < .33 ? [i, neighbor] : [i];
    for (const j of group) {
      map.tiles[j].elevation = 0;
      map.tiles[j].feature = oasis;
      climate.moisture[j] = .82;
    }
    springs.push(i);
  }
}

export function finishEnvironment(map: Civ5Map, climate: ClimateEvidence, p: StandardParameters, relief: number[], seed: string) {
  if (p.environment === 'DESERT') desertSprings(map, climate, p, seed);
  else {
    const rivers = generateRiverNetwork(map.tiles, relief, climate.moisture, map.width, map.height, false, 'REALISTIC', 'NORMAL', randomStream(seed, 'rivers'));
    map.tiles.forEach((tile, i) => { tile.river = rivers[i]; });
  }
}

/** Measure only the finished hexes. No design masks or nominal targets. */
export function inspectEnvironment(map: Civ5Map, environment: Environment) {
  const errors: string[] = [], graph = adjacency(map), n = map.tiles.length;
  const water = (i: number) => isWaterTerrain(map, map.tiles[i]);
  const land = components(graph, i => !water(i));
  const edge = (i: number) => graph[i].length < 6;
  let detail = '';
  if (environment === 'DESERT') {
    const pockets = components(graph, i => map.features[map.tiles[i].feature] === 'FEATURE_OASIS');
    const protectedPocket = (group: number[]) => group.some(i => graph[i].filter(j => map.tiles[j].elevation > 0).length >= 2);
    if (pockets.length < 2 || pockets.some(group => group.length > 2 || !protectedPocket(group)) ||
      map.tiles.some(t => t.river || map.terrains[t.terrain] !== 'TERRAIN_DESERT' || /VICTORIA/.test(map.wonders[t.wonder] ?? ''))) {
      errors.push('Could not form isolated valley springs. Try more relief or a larger map.');
    }
    detail = `${pockets.length} sheltered springs`;
  } else if (environment === 'CALDERA') {
    const basins = components(graph, water);
    const centre = Math.floor(map.height / 2) * map.width + Math.floor(map.width / 2);
    const basin = basins.find(group => group.includes(centre) && !group.some(edge));
    const span = Math.min(map.width, map.height * HEX_ROW_HEIGHT);
    if (!basin || basin.length < span * span * .09 || !basins.some(group => group.some(edge))) {
      errors.push('The crater rim did not enclose a large central sea. Try a squarer map.');
    }
    detail = `${basin?.length ?? 0} tiles of enclosed sea`;
  } else if (environment === 'AEGEAN') {
    const islands = land.slice(1).filter(group => group.length >= 3 && !group.some(edge));
    if (!land[0]?.some(edge) || land[0].length < n * .1 || islands.length < 3) {
      errors.push('Too few distinct offshore islands. Try a larger map.');
    }
    detail = `Mainland and ${islands.length} offshore islands`;
  } else if (environment === 'STRAIT') {
    const wide = map.width >= map.height, length = wide ? map.height : map.width;
    const row = (i: number) => wide ? Math.floor(i / map.width) : i % map.width;
    const seas = components(graph, i => water(i) && !/ICE/.test(map.features[map.tiles[i].feature] ?? ''));
    const crossing = seas.find(group => group.some(i => row(i) === 0) && group.some(i => row(i) === length - 1));
    const widths = new Uint32Array(length);
    for (const i of crossing ?? []) widths[row(i)]++;
    const throat = Math.min(...widths);
    const banks = new Set<number>();
    for (const i of crossing ?? []) if (widths[row(i)] === throat) {
      for (const j of graph[i]) if (isPassableLand(map, map.tiles[j])) banks.add(j);
    }
    if (!crossing || throat > 3 || widths[0] < throat + 3 || widths[length - 1] < throat + 3 ||
        land.filter(group => group.length >= n * .08 && group.some(i => banks.has(i))).length < 2) {
      errors.push('The channel needs two accessible banks and connected seas. Try a wider map or fewer mountains.');
    }
    detail = `${throat}-hex navigable strait`;
  }
  return { detail, errors };
}
