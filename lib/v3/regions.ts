import type { Civ5Map } from '../civ5-map.ts';
import { isWaterTerrain } from '../civ5-rules.ts';
import { Frontier } from '../hex-frontier.ts';
import { clamp, noise } from './spatial.ts';

export type Province = {
  origin: number;
  area: number;
  temperature: number;
  moisture: number;
  highlandShare: number;
  coastShare: number;
  woodland: number;
};

/** Seed scattered lowlands, then grow along cheap hex paths. Crossing a
 * divide costs more than travelling along the same valley. No jumps across
 * sea or between the two ends of an unwrapped map are possible. */
export function climateRegions(map: Civ5Map, graph: number[][], seed: number,
  temperature: number[], moisture: number[], variety: number) {
  const n = graph.length;
  const owner = new Int32Array(n).fill(-1);
  const price = new Float64Array(n).fill(Infinity);
  const land: number[] = [];
  const water = map.tiles.map(t => isWaterTerrain(map, t));
  const rank = new Float64Array(n);
  const roughness = new Float64Array(n);
  for (let i = 0; i < n; i++) if (!water[i]) {
    land.push(i);
    rank[i] = noise(i % map.width, Math.floor(i / map.width), seed) - map.tiles[i].elevation * .18;
    roughness[i] = noise(i % map.width / 4, Math.floor(i / map.width) / 4, seed + 1);
  }
  const queue = new Frontier(), provinces: Province[] = [];
  const add = (i: number, region: number, cost: number) => {
    if (cost >= price[i]) return;
    owner[i] = region;
    price[i] = cost;
    queue.push(i, -cost);
  };
  // Sample without a grid. A small island receives its own source even
  // when all nearby mainland sources are just across a strait.
  const spacing = Math.max(6, Math.min(14, Math.round(Math.sqrt(n) * .14)));
  const excluded = new Uint8Array(n);
  for (const i of land.sort((a, b) => rank[b] - rank[a] || a - b)) {
    if (excluded[i]) continue;
    const id = provinces.length;
    provinces.push({ origin: i, area: 0, temperature: 0, moisture: 0, highlandShare: 0, coastShare: 0, woodland: 0 });
    add(i, id, 0);
    const near = [i], seen = new Set(near);
    const reach = spacing + Math.round(roughness[i] * spacing * .6);
    for (let step = 0, first = 0; step < reach; step++) {
      const end = near.length;
      for (; first < end; first++) for (const j of graph[near[first]]) if (!water[j] && !seen.has(j)) {
        seen.add(j); near.push(j);
      }
    }
    for (const j of near) excluded[j] = 1;
  }
  while (queue.size) {
    const { index: i, value } = queue.pop();
    if (-value !== price[i]) continue;
    for (const j of graph[i]) if (!water[j]) {
      const rise = Math.abs(map.tiles[i].elevation - map.tiles[j].elevation);
      add(j, owner[i], price[i] + 1 + roughness[j] + rise * 1.3 + 2 * Math.abs(moisture[i] - moisture[j]));
    }
  }
  for (const i of land) {
    const region = provinces[owner[i]];
    region.area++;
    region.temperature += temperature[i];
    region.moisture += moisture[i];
    region.highlandShare += Number(map.tiles[i].elevation > 0);
    region.coastShare += Number(graph[i].some(j => water[j]));
  }
  for (const region of provinces) {
    region.temperature /= region.area;
    region.moisture /= region.area;
    region.highlandShare /= region.area;
    region.coastShare /= region.area;
    const x = region.origin % map.width, y = Math.floor(region.origin / map.width);
    const rainfall = noise(x, y, seed + 17) - .5;
    const shelter = region.coastShare - region.highlandShare;
    const contrast = Math.min(1, region.area / 38) * variety;
    region.moisture = clamp(region.moisture + (.29 * rainfall + .09 * shelter) * contrast);
    region.temperature = clamp(region.temperature + (noise(x, y, seed + 29) - .5) * .15 * contrast);
    region.woodland = clamp(region.moisture + (noise(x, y, seed + 41) - .5) * .52 * contrast);
  }
  // Blend neighbours at the boundary only. Local extremes, including
  // headwaters and rain shadows, still contribute most of the climate.
  const cover = new Float32Array(n);
  for (const i of land) {
    const region = provinces[owner[i]];
    let t = region.temperature * 4, m = region.moisture * 4, trees = region.woodland * 4, weight = 4;
    for (const j of graph[i]) if (owner[j] >= 0) {
      const other = provinces[owner[j]];
      t += other.temperature; m += other.moisture; trees += other.woodland; weight++;
    }
    temperature[i] = clamp(temperature[i] * .74 + t / weight * .26);
    moisture[i] = clamp(moisture[i] * .62 + m / weight * .38);
    cover[i] = trees / weight;
  }
  return { owner, provinces, cover };
}
