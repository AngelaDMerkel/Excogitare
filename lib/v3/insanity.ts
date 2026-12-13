import type { Civ5Map } from '../civ5-map.ts';
import { isWaterTerrain } from '../civ5-rules.ts';
import { HEX_ROW_HEIGHT } from '../generation-space.ts';
import { distanceField } from './environments.ts';
import { terrainRoute } from '../terrain-route.ts';
import { majorOrigins } from './openings.ts';
import { adjacency, clamp, noise } from './spatial.ts';
import type { Regime } from './insanity-plan.ts';

export function faultFields(map: Civ5Map, seed: number) {
  const scale = clamp(Math.sqrt(map.tiles.length) * .17, 6, 18);
  const ridge = new Float32Array(map.tiles.length);
  const heat = new Float32Array(map.tiles.length);
  const rain = new Float32Array(map.tiles.length);
  for (let i = 0; i < map.tiles.length; i++) {
    const row = Math.floor(i / map.width);
    const x = (i % map.width + (row % 2) * .5) / scale, y = row * HEX_ROW_HEIGHT / scale;
    // Warp the broad geological field before computing its contours. Blend
    // periodic copies on a wrapped map so a ridge continues across the seam.
    const sample = (u: number, v: number) => {
      const a = u + .78 * noise(u * 1.6, v * 1.6, seed + 1);
      const b = v + .78 * noise(u * 1.6, v * 1.6, seed + 2);
      return [
        .77 * noise(a, b, seed + 3) + .23 * noise(a * 3, b * 3, seed + 4),
        noise(a * .61, b * .61, seed + 5),
        .72 * noise(a, b, seed + 6) + .28 * noise(a * 2, b * 2, seed + 7),
      ];
    };
    const field = sample(x, y);
    if (map.wraps) {
      const period = map.width / scale, across = sample(x - period, y);
      const f = x / period, blend = f * f * (3 - 2 * f);
      for (let j = 0; j < field.length; j++) field[j] += blend * (across[j] - field[j]);
    }
    ridge[i] = clamp(1 - Math.abs(field[0] - .5) * 5);
    heat[i] = clamp((field[1] - .5) * 3.5, -1, 1);
    rain[i] = clamp((field[2] - .5) * 3.5, -1, 1);
  }
  return { ridge, heat, rain };
}
type Fields = ReturnType<typeof faultFields>;

// Exchange inundated lowlands for uplifted shelves. Ranking by signed
// distance preserves the total water budget, even on slender maps.
export function reshapeCoasts(map: Civ5Map, graph: number[][], regime: Regime, fields: Fields, protectedTiles: Uint8Array) {
  const water = map.tiles.map(t => isWaterTerrain(map, t));
  const sea = distanceField(graph, water.flatMap((wet,i) => wet ? [i] : []));
  const land = distanceField(graph, water.flatMap((wet,i) => wet ? [] : [i]));
  const candidates = [];
  let count = 0;
  for (const [i,t] of map.tiles.entries()) {
    if (protectedTiles[i]) continue;
    if (water[i]) count++;
    const shore = water[i] ? .5 - land[i] : sea[i] - .5;
    const relief = t.elevation * .43;
    const { ridge, heat, rain } = fields;
    let uplift: number;
    switch (regime) {
      case 'Drowned faults': uplift = 1.6 + 3 * rain[i] - 7 * ridge[i]; break;
      case 'Volcanic islands': uplift = 5 * ridge[i] + 3.5 * heat[i] - 2; break;
      case 'Cloud forests': uplift = 2.8 * ridge[i] - 3 * rain[i]; break;
      case 'Winter interior': uplift = -4 * heat[i] + rain[i]; break;
      case 'Salt wastes': uplift = 2.5 * ridge[i] - 2.5 * rain[i]; break;
      case 'Divided skies': uplift = 4 * heat[i] - 3 * rain[i]; break;
    }
    candidates.push({ i, score: shore + relief + uplift });
  }
  candidates.sort((a,b) => a.score - b.score || a.i - b.i);
  let changed = 0;
  for (const [rank,{ i }] of candidates.entries()) {
    const wet = rank < count;
    if (wet === water[i]) continue;
    const tile = map.tiles[i];
    tile.terrain = map.terrains.indexOf(wet ? 'TERRAIN_COAST' : 'TERRAIN_PLAINS');
    tile.elevation = !wet && fields.ridge[i] > .65 ? 1 : 0;
    tile.continent = wet ? 0 : 1;
    tile.feature = tile.wonder = tile.resource = 255;
    tile.resourceAmount = 0;
    tile.improvement = tile.route = undefined;
    changed++;
  }
  return changed;
}

// Maritime warmth, orographic rainfall and thermal fronts are continuous.
// Keep some of the source climate so player controls still influence them.
export function extremeClimate(map: Civ5Map, graph: number[][], regime: Regime, fields: Fields,
  temperature: number[], moisture: number[], thermalShift: number, strength: number) {
  const shore = distanceField(graph, map.tiles.flatMap((t,i) => isWaterTerrain(map,t) ? [i] : []));
  const peaks = distanceField(graph, map.tiles.flatMap((t,i) => t.elevation === 2 ? [i] : []));
  for (const [i,tile] of map.tiles.entries()) {
    const coast = clamp(1 - shore[i] / 5);
    const slopes = Math.max(clamp(1 - peaks[i] / 4), tile.elevation * .36);
    const { ridge, heat, rain } = fields;
    let warmth: number, wet: number;
    switch (regime) {
      case 'Drowned faults':
        warmth = .52 + heat[i] * .48; wet = .2 + .65 * ridge[i] + .4 * rain[i]; break;
      case 'Cloud forests':
        warmth = .65 - .3 * slopes + .25 * heat[i]; wet = .05 + slopes * 1.12 + .42 * rain[i]; break;
      case 'Winter interior':
        warmth = .1 + coast * .8 + heat[i] * .3; wet = .45 + rain[i] * .55 + .24 * coast; break;
      case 'Salt wastes':
        warmth = .68 + .35 * heat[i]; wet = -.18 + .32 * rain[i] + .66 * slopes * ridge[i] + .47 * coast; break;
      case 'Volcanic islands':
        warmth = .28 + .64 * ridge[i] + .28 * heat[i]; wet = .8 - .68 * ridge[i] + .55 * rain[i]; break;
      case 'Divided skies':
        warmth = .42 + .94 * heat[i]; wet = .41 - .48 * heat[i] + .72 * rain[i]; break;
    }
    temperature[i] = clamp(temperature[i] * (1 - strength) + (warmth + thermalShift * .75) * strength);
    moisture[i] = clamp(moisture[i] * (1 - strength) + wet * strength);
  }
}

// Sea ice may delay contact but must not seal an entire player away. Keep
// existing routes free so we only melt ice when no ice-free route exists.
export function openIcePassages(map: Civ5Map, temperature: number[]) {
  const ice = map.features.indexOf('FEATURE_ICE');
  if (ice < 0 || !map.tiles.some(t => t.feature === ice)) return 0;
  const graph = adjacency(map), blocked = new Set<number>();
  const cost = Float64Array.from(map.tiles, (tile, i) => {
    if (tile.elevation === 2) blocked.add(i);
    if (tile.feature !== ice) return 1 / graph.length;
    return 1 + Math.max(0, .13 - temperature[i]) * 5;
  });
  const [origin, ...others] = majorOrigins(map);
  let opened = 0;
  for (const other of others) {
    const route = terrainRoute(graph, cost, origin, other, blocked);
    for (const i of route) if (map.tiles[i].feature === ice) {
      map.tiles[i].feature = 255;
      cost[i] = 1 / graph.length;
      opened++;
    }
  }
  return opened;
}
