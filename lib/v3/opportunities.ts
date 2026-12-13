import type { Civ5Map } from '../civ5-map.ts';
import { isPassableLand, isWaterTerrain } from '../civ5-rules.ts';
import { adjacency, distance, reachable } from './spatial.ts';
import { majorOrigins, routeControl } from './openings.ts';
import { contactNetwork, landRegions } from './contact.ts';
import { analyseMapLayers } from './map-layers.ts';

export type Opportunity = 'crossing' | 'harbour' | 'valley' | 'uplands' | 'plains';
export type Access = 'land' | 'coast' | 'ocean' | 'blocked';
export type Destination = {
  index: number;
  kind: Opportunity;
  access: Access;
  contested: boolean;
  unoccupied: boolean;
  deposits: number;
  value: number;
};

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

const accessNames: Access[] = ['land','coast','ocean','blocked'];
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

export function settlementSites(map: Civ5Map, graph = adjacency(map), includeContent = true) {
  const { freshwater, lakes, water } = analyseMapLayers(map);
  const { approaches, land, sea } = routeControl(map,graph);
  const port = graph.map(adj => adj.some(j => water[j] && !lakes[j] && map.features[map.tiles[j].feature] !== 'FEATURE_ICE'));
  const sites: { index: number; kind: Opportunity; value: number; deposits: number }[] = [];
  for (const [i,tile] of map.tiles.entries()) {
    if (!isPassableLand(map,tile) || tile.wonder !== 255 || map.features[tile.feature] === 'FEATURE_OASIS') continue;
    const area = reachable(map,graph,i,2);
    if (area.length < 6) continue;
    const hills = area.filter(j => map.tiles[j].elevation === 1).length;
    const fertile = area.filter(j => /GRASS|PLAINS/.test(map.terrains[map.tiles[j].terrain])).length;
    const fresh = area.filter(j => freshwater[j]).length;
    const deposits = includeContent ? area.filter(j => map.tiles[j].resource !== 255).length : 0;
    const gateway = land.has(i) || graph[i].some(j => sea.has(j));
    const kind: Opportunity = gateway ? 'crossing' : port[i] ? 'harbour' : freshwater[i] ? 'valley' :
      hills >= area.length * .33 ? 'uplands' : 'plains';
    const value = area.length * .42 + fertile * .36 + hills * .38 + Math.min(3, fresh * .7) +
      (freshwater[i] ? 2 : 0) + (gateway ? 4 : approaches.has(i) ? 1.5 : 0) + (port[i] ? 2.5 : 0) + Math.min(5, deposits * 1.35);
    sites.push({ index:i, kind, deposits, value:Math.round(value * 10) / 10 });
  }
  return sites;
}

/** Pick distinct districts. Neighbouring hexes around a single harbour
 * count as one decision. No prospective site can displace a planned start. */
export function expansionSites(map: Civ5Map, graph = adjacency(map), includeContent = true) {
  const access = routesFromStarts(map,graph);
  const { region } = landRegions(map,graph);
  const occupied = new Set(map.startLocations.map(s => region[s.y * map.width + s.x]));
  const origins = map.startLocations.map(s => s.y * map.width + s.x);
  const sites: Destination[] = [];
  for (const site of settlementSites(map,graph,includeContent)) {
    const i = site.index;
    if (access.access[i] === 3 || origins.some(origin => distance(map,origin,i) < 4)) continue;
    const second = access.runnerUp[i], first = access.nearest[i];
    const contested = second >= 0 && second - first <= Math.max(2, first * .25);
    sites.push({ ...site, access:accessNames[access.access[i]], contested, unoccupied:!occupied.has(region[i]) });
  }
  sites.sort((a,b) => b.value - a.value || a.index - b.index);
  return { sites, access };
}

export function selectDestinations(map: Civ5Map, sites: Destination[], max: number) {
  const result: Destination[] = [];
  // Diminishing returns for another marker in the same neighbourhood.
  // Work in hexes, so long maps do not squeeze markers along one axis.
  const spacing = Math.max(8, Math.sqrt(map.tiles.length / Math.max(1, max)) * .8);
  const nearest = new Float32Array(map.tiles.length).fill(spacing);
  const choose = (select: (s: Destination) => boolean) => {
    if (result.length >= max) return;
    let best: Destination | undefined, value = -Infinity;
    for (const site of sites) {
      if (nearest[site.index] < 5 || !select(site)) continue;
      const score = site.value * (.55 + .45 * nearest[site.index] / spacing);
      if (score > value) { best = site; value = score; }
    }
    if (!best) return;
    result.push(best);
    for (const { index } of sites) nearest[index] = Math.min(nearest[index], distance(map, index, best.index));
  };
  choose(s => s.contested);
  choose(s => s.unoccupied);
  choose(s => s.access === 'ocean');
  for (const kind of ['crossing','valley','harbour','uplands','plains']) choose(s => s.kind === kind);
  return result;
}

export function strategicAssessment(map: Civ5Map, graph = adjacency(map)) {
  const contact = contactNetwork(map,graph);
  const { sites, access } = expansionSites(map,graph);
  const destinations = selectDestinations(map,sites,Math.min(8,access.starts.length+2));
  const openings = access.starts.map((start, player) => {
    const route = access.routes[player];
    const alternatives: Destination[] = [];
    for (const stage of [0,1,2]) {
      const limit = [9,15,26][stage];
      // A navigable shortcut can open a district even when a long land
      // detour technically exists. Count only routes using the new access.
      const choices = sites.filter(s => route[stage][s.index] >= 0 && route[stage][s.index] <= limit &&
        (stage === 0 || route[stage-1][s.index] < 0 || route[stage-1][s.index] > limit));
      for (const site of choices) {
        if (alternatives.some(other => distance(map,other.index,site.index) < 4)) continue;
        alternatives.push({ ...site, access:accessNames[stage] });
        if (alternatives.filter(s => s.access === accessNames[stage]).length >= 3) break;
      }
    }
    const deposits = new Set<string>();
    for (const [i,t] of map.tiles.entries()) if (t.resource !== 255 && map.resources[t.resource] &&
        route[0][i] >= 0 && route[0][i] <= 6) deposits.add(map.resources[t.resource]);
    const nearest = access.starts.filter(i => start !== i && route[0][i] >= 0).map(i => route[0][i]);
    return { index:start, ...contact.openings[player], nearestLandRival:nearest.length ? Math.min(...nearest) : null,
      resources:[...deposits].sort(), alternatives };
  });
  return { groups:contact.groups, openings, destinations };
}
export type Strategy = ReturnType<typeof strategicAssessment>;
