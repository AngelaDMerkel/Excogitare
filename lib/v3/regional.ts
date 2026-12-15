import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, isWaterTerrain } from '../civ5-rules.ts';
import { reconstructCiv5RiverEdgeSystems, setRiverEdge } from '../rivers.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { components, noise } from './spatial.ts';

// Flood from every existing land component simultaneously. Each additional
// step changes one peak. The first shortest meeting connects distinct lands.
export function shortestPass(map: Civ5Map, graph: number[][], peaks: Set<number>) {
  const lands = components(graph, i => isPassableLand(map, map.tiles[i]));
  if (lands.length < 2 || !peaks.size) return [];
  const parent = new Int32Array(graph.length).fill(-1);
  const owner = new Int32Array(graph.length).fill(-1);
  const depth = new Int32Array(graph.length);
  const queue: number[] = [];
  lands.forEach((land, id) => {
    for (const i of land) {
      owner[i] = id;
      if (graph[i].some(j => peaks.has(j))) queue.push(i);
    }
  });
  let cost = Infinity, from = -1, to = -1;
  for (const i of queue) {
    if (depth[i] >= cost) break;
    for (const j of graph[i]) {
      if (owner[j] < 0) {
        if (!peaks.has(j)) continue;
        owner[j] = owner[i]; depth[j] = depth[i] + 1; parent[j] = i;
        queue.push(j);
      } else if (owner[j] !== owner[i] && depth[i] + depth[j] < cost) {
        cost = depth[i] + depth[j]; from = i; to = j;
      }
    }
  }
  const path: number[] = [];
  for (const endpoint of [from, to]) {
    for (let i = endpoint; i !== -1 && parent[i] !== -1; i = parent[i]) path.push(i);
  }
  return path;
}

// Keep the channel, outlets and all unrelated river bits. Only an entire
// selected tree with one known outlet has an unambiguous downstream direction.
export function restoreFlow(map: Civ5Map, scope: Set<number>) {
  let corrected = 0, skipped = 0;
  for (const system of reconstructCiv5RiverEdgeSystems(map)) {
    if (system.directedToOutlet || !system.tileIndices.some(i => scope.has(i))) continue;
    if (!system.acyclic || system.deadEndVertices.length || system.waterInteriorVertices.length ||
        system.outletVertices.length !== 1 || !system.sourceVertices.length ||
        !system.tileIndices.every(i => scope.has(i))) { skipped++; continue; }
    const downstream = new Set(system.outletVertices);
    for (const vertex of downstream) {
      for (const edge of system.edges) {
        if (edge.a !== vertex && edge.b !== vertex) continue;
        const upstream = edge.a === vertex ? edge.b : edge.a;
        if (downstream.has(upstream)) continue;
        downstream.add(upstream);
        const tile = map.tiles[edge.owner];
        tile.river = setRiverEdge(tile.river, edge.bit, edge.b === vertex);
      }
    }
    corrected++;
  }
  return { corrected, skipped };
}

// Resample fields on this map, including neighbouring tiles outside the edit.
// Reading a neighbouring tile never grants permission to write it.
export function regionalClimate(map: Civ5Map, graph: number[][], variation: number) {
  const seed = deterministicPassSeed(map.generation?.seed || map.name, 'V3:regional', 1, variation);
  const banks = new Set(reconstructCiv5RiverEdgeSystems(map).flatMap(s => s.tileIndices));
  // Imported catalogues can exceed the tile byte range. Only an intentional
  // clearing should produce 255. An unavailable definition must return -1.
  const terrains = map.terrains.slice(0, 255), features = map.features.slice(0, 255);
  const terrain = (i: number) => map.terrains[map.tiles[i].terrain] ?? '';
  return (i: number) => {
    const row = Math.floor(i / map.width), x = i % map.width + (row % 2) * .5;
    const y = row * Math.sqrt(3) / 2;
    const nearby = graph[i], height = map.tiles[i].elevation;
    const moist = nearby.filter(j => isWaterTerrain(map, map.tiles[j]) || /GRASS/.test(terrain(j))).length;
    const shade = nearby.filter(j => map.tiles[j].elevation === 2 && j % map.width < x).length;
    const dry = nearby.filter(j => /DESERT/.test(terrain(j))).length;
    const cold = nearby.filter(j => /TUNDRA|SNOW/.test(terrain(j))).length;
    const rainfall = .32 + .05 * (moist - dry) + (banks.has(i) ? .28 : 0) - shade * .105 + (noise(x / 7, y / 7, seed) - .4) * .65;
    const heat = .89 - .63 * Math.abs((row + .5) / map.height * 2 - 1) - height * .11 - cold * .04 +
      (noise(x / 10, y / 10, seed + 1) - .5) * .4;
    const biome = heat < .11 ? 'SNOW' : heat < .29 ? 'TUNDRA' : rainfall < .22 && heat > .42 ? 'DESERT' : rainfall > .49 ? 'GRASS' : 'PLAINS';
    const growth = noise(x / 3, y / 3, seed + 2);
    const cover = growth > rainfall ? '' : rainfall > .65 && height === 0 && growth < .22 ? 'MARSH' :
      heat > .64 && rainfall > .52 ? 'JUNGLE' : 'FOREST';
    return { terrain: terrains.indexOf('TERRAIN_' + biome), feature: cover ? features.indexOf('FEATURE_' + cover) : 255 };
  };
}
