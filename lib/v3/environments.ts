import type { Civ5Map } from '../civ5-map.ts';
import { isWaterTerrain } from '../civ5-rules.ts';
import { reconstructCiv5RiverEdgeSystems, setRiverEdge } from '../rivers.ts';
import { clamp, distance, noise } from './spatial.ts';
import { randomStream } from './request.ts';
import type { V3Plan } from './plan.ts';

type Graph = number[][];

/** Keep the engine's regional intent through the climate, access and content passes.
 * A route or upland is an influence on the existing land, never a new land mask. */
export function regionalFields(map: Civ5Map) {
  const n = map.tiles.length;
  const warmth = new Float32Array(n), wetness = new Float32Array(n), value = new Float32Array(n);
  const ridge = new Float32Array(n), paths = new Uint8Array(n);
  for (const object of map.structure?.objects ?? []) {
    const effect = object.attributes?.effect;
    if (!effect) continue;
    for (const i of object.tileIndices) {
      switch (effect) {
        case 'HOT': warmth[i] = .25; break;
        case 'COLD': warmth[i] = -.32; break;
        case 'DRY': wetness[i] = -.28; break;
        case 'WET': case 'RIVER_PATH': wetness[i] = .28; break;
        case 'BARREN': value[i] = -1; wetness[i] = -.22; break;
        case 'VALUE': value[i] = 1; break;
        case 'RIDGE': case 'RIDGE_PATH': case 'VOLCANIC': ridge[i] = .35; break;
        case 'LOWLAND': ridge[i] = -.3; break;
        case 'LAND_PATH': case 'WATER_PATH': paths[i] = 1; break;
      }
    }
  }
  const strategy = map.structure?.strategicGraph;
  for (const i of strategy?.objectiveTileIndices ?? []) value[i] = 1;
  for (const i of strategy?.routeTileIndices ?? []) paths[i] = 1;
  for (const edge of strategy?.edges ?? []) for (const i of edge.tileIndices) paths[i] = 1;
  return { warmth, wetness, value, ridge, paths };
}

/** Multi-source distance over the actual hex graph, including wrapped shores. */
export function distanceField(graph: Graph, origins: number[]) {
  const steps = new Int32Array(graph.length).fill(graph.length);
  const queue = [...origins];
  for (const i of queue) steps[i] = 0;
  for (const i of queue) for (const j of graph[i]) if (steps[j] > steps[i] + 1) {
    steps[j] = steps[i] + 1;
    queue.push(j);
  }
  return steps;
}

// Wind carries moisture inland. The shadow is local to each ridge and fades
// with distance. Warm land far from the sea loses more to evaporation.
export function waterCycle(map: Civ5Map, graph: Graph, plan: V3Plan, temperature: number[], moisture: number[], variety: number) {
  const wind = randomStream(plan.seed, 'wind')() < .5 ? -1 : 1;
  const shore = distanceField(graph, map.tiles.flatMap((t, i) => isWaterTerrain(map, t) ? [i] : []));
  const dryness = clamp((48 - plan.recipe.settings.waterPercent) / 38);
  const shadow = new Float32Array(graph.length);
  for (let y = 0; y < map.height; y++) {
    let rainLoss = 0;
    for (let k = 0; k < map.width; k++) {
      const i = y * map.width + (wind > 0 ? k : map.width - k - 1);
      const tile = map.tiles[i];
      if (shore[i] === 0) { rainLoss = 0; continue; }
      shadow[i] = rainLoss;
      const continental = clamp((shore[i] - 1) / 9);
      const heat = clamp((temperature[i] - .37) * 1.9);
      const evaporation = heat * (.29 * dryness + .12 * continental);
      const uplift = tile.elevation > 0 && rainLoss < .1 ? .06 : 0;
      moisture[i] = clamp(moisture[i] + (1 - continental) * .075 + uplift -
        evaporation - rainLoss * variety - continental * plan.isolationStrength * .16);
      rainLoss = tile.elevation === 2 ? .29 : rainLoss * .74 + tile.elevation * .025;
    }
  }
  return { shadow, shore };
}

/** Retain complete river systems where there is runoff. Reject a broken
 * system as a unit, so a dry reach cannot strand a downstream fragment. */
export function resolveDrainage(map: Civ5Map, graph: Graph, plan: V3Plan, moisture: number[], cycle: ReturnType<typeof waterCycle>) {
  const random = randomStream(plan.seed, 'runoff');
  const banks = new Set<number>();
  const rivers = reconstructCiv5RiverEdgeSystems(map);
  for (const tile of map.tiles) tile.river = 0;
  for (const river of rivers) {
    const runoff = river.tileIndices.reduce((sum, i) => sum + moisture[i], 0) / river.tileIndices.length;
    if (!river.directedToOutlet || !river.acyclic || river.deadEndVertices.length || river.waterInteriorVertices.length ||
        river.edgeCount < 3 || runoff < .06 + random() * .13) continue;
    for (const i of river.tileIndices) banks.add(i);
    for (const edge of river.edges) {
      const tile = map.tiles[edge.owner];
      tile.river = setRiverEdge(tile.river, edge.bit, edge.from === edge.a);
    }
  }
  const oasis = map.features.indexOf('FEATURE_OASIS');
  if (oasis < 0) return;
  const candidates: { i: number; score: number }[] = [];
  const desert = map.terrains.indexOf('TERRAIN_DESERT');
  for (const [i, tile] of map.tiles.entries()) {
    if (tile.terrain !== desert || tile.elevation || tile.feature !== 255 || cycle.shore[i] < 3 || banks.has(i)) continue;
    const slopes = graph[i].filter(j => map.tiles[j].elevation > 0).length;
    if (slopes < 2 || graph[i].some(j => banks.has(j))) continue;
    candidates.push({ i, score: cycle.shadow[i] + slopes * .08 + random() * .48 });
  }
  const springs: number[] = [];
  const count = Math.round(map.tiles.filter(t => t.terrain === desert).length / (170 + plan.isolationStrength * 180));
  for (const { i } of candidates.sort((a, b) => b.score - a.score)) {
    if (springs.length >= count) break;
    if (springs.some(j => distance(map, i, j) < 7)) continue;
    const partner = graph[i].find(j => map.tiles[j].terrain === desert && !map.tiles[j].elevation &&
      map.tiles[j].feature === 255 && cycle.shore[j] >= 3 && !banks.has(j));
    const group = partner !== undefined && random() < .3 ? [i, partner] : [i];
    for (const j of group) map.tiles[j].feature = oasis;
    springs.push(i);
  }
}

export function regionalPotential(map: Civ5Map, seed: number, contrast: number) {
  const { value } = regionalFields(map);
  return map.tiles.map((_, i) => {
    const x = i % map.width, y = Math.floor(i / map.width) * Math.sqrt(3) / 2;
    const district = noise(x / 9, y / 9, seed) - .5;
    const local = noise(x / 4, y / 4, seed + 1) - .5;
    return value[i] * .28 + contrast * (district * .36 + local * .14);
  });
}
