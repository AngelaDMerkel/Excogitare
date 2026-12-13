import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, isWaterTerrain } from '../civ5-rules.ts';
import { adjacency, components } from './spatial.ts';
import { majorOrigins } from './openings.ts';

export type ContactPlan = 'NATIVE' | 'SHARED' | 'BLOCS' | 'FRONTIER' | 'SCATTERED';

/** Size of each group of neighbours. These are placement preferences,
 * never instructions to add a barrier to an existing landform. */
export function preferredGroups(pattern: ContactPlan, players: number) {
  switch (pattern) {
    case 'SHARED': return [players];
    case 'BLOCS': return [Math.ceil(players / 2), Math.floor(players / 2)];
    case 'FRONTIER': return [players - 1, 1];
    case 'SCATTERED': return Array.from({ length: players }, () => 1);
    default: return [];
  }
}

export function landRegions(map: Civ5Map, graph = adjacency(map)) {
  const groups = components(graph, i => isPassableLand(map, map.tiles[i]));
  const region = new Int32Array(graph.length).fill(-1);
  groups.forEach((group, id) => group.forEach(i => { region[i] = id; }));
  return { groups, region };
}

/** Shortest terrain steps at each stage of access, not movement turns.
 * Sea access requires an actual navigable connection. Mountains and pack
 * ice never act as shortcuts, including at the wrap seam. */
function distances(graph: number[][], start: number, required: Uint8Array, stage: number) {
  const result = new Int32Array(graph.length).fill(-1);
  result[start] = 0;
  const queue = [start];
  for (const i of queue) for (const j of graph[i]) if (required[j] <= stage && result[j] < 0) {
    queue.push(j);
    result[j] = result[i] + 1;
  }
  return result;
}

export function routesFromStarts(map: Civ5Map, graph = adjacency(map)) {
  const starts = majorOrigins(map);
  const required = Uint8Array.from(map.tiles, t => {
    if (isPassableLand(map,t)) return 0;
    if (!isWaterTerrain(map,t) || map.features[t.feature] === 'FEATURE_ICE') return 3;
    return map.terrains[t.terrain] === 'TERRAIN_COAST' ? 1 : 2;
  });
  const routes = starts.map(i => [0,1,2].map(stage => distances(graph,i,required,stage)));
  const access = new Uint8Array(graph.length).fill(3);
  const nearest = new Int32Array(graph.length).fill(-1);
  const runnerUp = new Int32Array(graph.length).fill(-1);
  for (let i = 0; i < graph.length; i++) {
    for (let stage = 0; stage < 3; stage++) {
      for (const route of routes) {
        const d = route[stage][i];
        if (d < 0) continue;
        if (nearest[i] < 0 || d < nearest[i]) { runnerUp[i] = nearest[i]; nearest[i] = d; }
        else if (runnerUp[i] < 0 || d < runnerUp[i]) runnerUp[i] = d;
      }
      if (nearest[i] >= 0) { access[i] = stage; break; }
    }
  }
  return { starts, routes, access, nearest, runnerUp };
}

/** Each peer counts once, at the earliest stage it is reachable. Derive
 * the sizes of connected groups from the same paths as expansion sites. */
export function contactNetwork(map: Civ5Map, graph = adjacency(map), access = routesFromStarts(map,graph)) {
  const { starts, routes } = access;
  const groups: number[] = [];
  const openings = routes.map((route, player) => {
    const peers = (stage: number) => starts.filter((i, other) => other !== player && route[stage][i] >= 0).length;
    const land = peers(0), coast = peers(1), ocean = peers(2);
    // Only the first member of an overland group records its size.
    if (!starts.slice(0, player).some(i => route[0][i] >= 0)) groups.push(land + 1);
    return { land, coast: coast - land, ocean: ocean - coast, unreachable: starts.length - ocean - 1 };
  });
  return { groups: groups.sort((a, b) => b - a), openings };
}
