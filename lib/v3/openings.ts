import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand } from '../civ5-rules.ts';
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
