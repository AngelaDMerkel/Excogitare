import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, isWaterTerrain } from '../civ5-rules.ts';
import { adjacency, distance, reachable } from './spatial.ts';

export function majorOrigins(map: Civ5Map) {
  return map.startLocations.flatMap(s => {
    const i = s.y * map.width + s.x;
    return !s.cityState && Number.isInteger(s.x) && Number.isInteger(s.y) &&
      s.x >= 0 && s.x < map.width && s.y >= 0 && s.y < map.height && isPassableLand(map, map.tiles[i]) ? [i] : [];
  });
}

/** Disjoint opening areas. Only reachable competitors can claim a tile. */
export function openingAreas(map: Civ5Map, graph = adjacency(map)) {
  const starts = majorOrigins(map), owners = new Map<number, number>();
  const areas = starts.map(origin => reachable(map, graph, origin, 3));
  areas.forEach((area, player) => {
    for (const i of area) {
      const other = owners.get(i);
      if (other === undefined || distance(map, i, starts[player]) < distance(map, i, starts[other])) owners.set(i, player);
    }
  });
  return areas.map((area, player) => area.filter(i => owners.get(i) === player));
}

// Width of the first two rings of overland approaches. Rough ground
// contributes half an open approach. Naval exposure is a separate question.
export function landExposure(map: Civ5Map, graph: number[][], start: number) {
  return reachable(map, graph, start, 2).reduce((value, i) => {
    if (i === start) return value;
    const t = map.tiles[i];
    const rough = t.elevation === 1 || /FOREST|JUNGLE|MARSH/.test(map.features[t.feature] ?? '');
    return value + (rough ? .5 : 1);
  }, 0);
}

/** Compare actual overland routes. A deposit on an unreachable island
 * cannot be contested by two players even if their capitals are equidistant. */
export function frontierAccess(map: Civ5Map, graph = adjacency(map)) {
  const first = new Float64Array(graph.length).fill(Infinity);
  const second = first.slice();
  const steps = new Int32Array(graph.length);
  for (const origin of majorOrigins(map)) {
    steps.fill(-1);
    steps[origin] = 0;
    const queue = [origin];
    for (const i of queue) {
      const cost = steps[i];
      if (cost < first[i]) { second[i] = first[i]; first[i] = cost; }
      else if (cost < second[i]) second[i] = cost;
      for (const j of graph[i]) if (steps[j] < 0 && isPassableLand(map, map.tiles[j])) {
        steps[j] = cost + 1;
        queue.push(j);
      }
    }
  }
  return first.map((a, i) => Number.isFinite(second[i]) ? 2 * a / Math.max(1, a + second[i]) : 0);
}

/** A bottleneck must separate two substantial areas when closed. Count
 * articulation points on land and navigable water independently. Iterative
 * DFS avoids overflowing the call stack on long, narrow maps. */
export function bottlenecks(graph: number[][], traversable: (i: number) => boolean, minimum = 8) {
  const n = graph.length, visited = new Int32Array(n), low = new Int32Array(n);
  const parent = new Int32Array(n).fill(-1), size = new Int32Array(n), next = new Uint8Array(n);
  const gates = new Set<number>();
  let time = 0;
  for (let root = 0; root < n; root++) {
    if (visited[root] || !traversable(root)) continue;
    const stack = [root], cuts: number[] = [];
    visited[root] = low[root] = ++time;
    size[root] = 1;
    while (stack.length) {
      const i = stack[stack.length - 1];
      if (next[i] < graph[i].length) {
        const j = graph[i][next[i]++];
        if (parent[i] === j || !traversable(j)) continue;
        if (visited[j]) low[i] = Math.min(low[i], visited[j]);
        else {
          visited[j] = low[j] = ++time;
          parent[j] = i; size[j] = 1;
          stack.push(j);
        }
      } else {
        stack.pop();
        const p = parent[i];
        if (p < 0) continue;
        size[p] += size[i]; low[p] = Math.min(low[p], low[i]);
        if (low[i] >= visited[p] && size[i] >= minimum) cuts.push(i);
      }
    }
    for (const i of cuts) if (size[root] - size[i] - 1 >= minimum) gates.add(parent[i]);
  }
  return gates;
}

export function routeControl(map: Civ5Map, graph = adjacency(map)) {
  const land = bottlenecks(graph, i => isPassableLand(map, map.tiles[i]));
  const sea = bottlenecks(graph, i => isWaterTerrain(map, map.tiles[i]) && !/ICE/.test(map.features[map.tiles[i].feature] ?? ''));
  const approaches = new Set<number>();
  for (const i of [...land, ...sea]) for (const j of graph[i]) if (isPassableLand(map, map.tiles[j])) approaches.add(j);
  return { land, sea, approaches };
}
