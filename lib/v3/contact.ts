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

/** Measure contact on the final terrain. Water travel may begin on any
 * reachable coast. A chain of islands does not permit crossing deep water
 * until the ocean pass. Ice is impassable in both passes. */
export function contactNetwork(map: Civ5Map, graph = adjacency(map)) {
  const starts = majorOrigins(map);
  const { groups, region } = landRegions(map, graph);
  const count = new Int32Array(groups.length);
  for (const i of starts) count[region[i]]++;
  const water = map.tiles.map(t => isWaterTerrain(map,t));
  function network(ocean: boolean) {
    const labels = new Int32Array(graph.length).fill(-1);
    const regions = components(graph, i => !water[i] ? region[i] >= 0 :
      map.features[map.tiles[i].feature] !== 'FEATURE_ICE' &&
      (ocean || map.terrains[map.tiles[i].terrain] === 'TERRAIN_COAST'));
    regions.forEach((group,id) => group.forEach(i => { labels[i] = id; }));
    return labels;
  }
  const shallow = network(false), deep = network(true);
  const peers = (i: number, label: Int32Array) => starts.filter(j => i !== j && label[i] === label[j]).length;
  return {
    groups: [...count].filter(Boolean).sort((a,b) => b - a),
    openings: starts.map(i => {
      const land = peers(i,region), coast = peers(i,shallow), ocean = peers(i,deep);
      return { land, coast: coast - land, ocean: ocean - coast, unreachable: starts.length - ocean - 1 };
    }),
  };
}
