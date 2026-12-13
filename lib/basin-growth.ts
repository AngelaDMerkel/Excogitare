import { Frontier } from './hex-frontier.ts';
import type { GenerationConstraintPayload } from './generation-constraints.ts';
import { HEX_ROW_HEIGHT } from './generation-space.ts';
import { adjacency, components, noise } from './v3/spatial.ts';

interface BasinOptions {
  width: number;
  height: number;
  wraps: boolean;
  seed: number;
  water: number;
  // Higher substrate values mean more resistant ground.
  substrate: ArrayLike<number>;
  anchors: { x: number; y: number }[];
  links: { from: number; to: number; water: boolean; id: string }[];
  constraints?: GenerationConstraintPayload;
}

/** Flood competing depressions on the actual hex grid. The last dry ground
 * between growing seas forms the divides. Only saddles on those divides can
 * become straits or canal sites. No outline is reserved around a depression. */
export function growBasins(options: BasinOptions) {
  const { width, height, wraps, seed, water, substrate, anchors, links, constraints } = options;
  const n = width * height, graph = adjacency(options), span = Math.min(width, height * HEX_ROW_HEIGHT);
  const hard = constraints?.topology;
  if (!anchors.length || water < anchors.length * 3 || water > n - 1) {
    throw new Error('Choose enough water and land for separate inland seas.');
  }
  const edge = (i: number) => graph[i].length < 6;
  const x = (i: number) => i % width + (Math.floor(i / width) % 2) * .5;
  const y = (i: number) => Math.floor(i / width) * HEX_ROW_HEIGHT;
  const separation = (i: number, j: number) => {
    const dx = Math.abs(x(i) - x(j));
    return Math.hypot(wraps ? Math.min(dx, width - dx) : dx, y(i) - y(j));
  };
  const broad = Math.max(3, span * .116);
  const resistance = Array.from({ length: n }, (_, i) => {
    const u = x(i) + 2.4 * noise(x(i) / 7, y(i) / 7, seed + 31), v = y(i) + 2.4 * noise(x(i) / 7, y(i) / 7, seed + 97);
    const upland = noise(u / broad, v / broad, seed + 137);
    const valley = noise(u / 4.2, v / 4.2, seed + 251);
    const edgeDistance = Math.min(y(i), (height - 1) * HEX_ROW_HEIGHT - y(i), wraps ? width : Math.min(i % width, width - 1 - i % width));
    return 1.24 * upland + .73 * valley + .47 * substrate[i] + .17 * Math.exp(-edgeDistance / 3);
  });
  // Crossing a divide gets progressively harder on approach. Uplift
  // varies across the watershed, leaving only local saddles floodable.
  const uplift = resistance.map((_, i) => .15 + 1.4 * noise(x(i) / 6, y(i) / 6, seed + 787));
  // Give each depression a head start before fronts compete.
  // Give each lowland a small head start until it has a viable catchment.
  const quota = Math.floor(water / (anchors.length * 5));
  const outside = anchors.length, count = new Uint32Array(outside + 1);
  const owner = new Int16Array(n).fill(-1);
  const pressure = new Float64Array(n);
  const cost = new Float64Array(n).fill(Infinity);
  const from = new Int16Array(n).fill(-1);
  const queue = new Frontier();
  const offer = (i: number, id: number, price: number) => {
    if (id !== outside && count[id] < quota && price > 0) price *= .94;
    price += pressure[i];
    if (owner[i] >= 0 || hard?.[i] === 1 || price >= cost[i]) return;
    if (id < anchors.length && edge(i) && hard?.[i] !== 0) return;
    cost[i] = price; from[i] = id;
    queue.push(i, -price);
  };
  // Prefer low ground near each planned region. On tall maps rotate the
  // relative ordering of the anchors while keeping travel costs isotropic.
  const sinks: number[] = [];
  // On narrow strips some of the water must reach the exterior. Leave
  // room for it at the ends, so neighbouring sinks can share a saddle.
  const edgeCost = 2 * (width + height - 2);
  const limitedShore = n - water < edgeCost * 1.45;
  const extent = limitedShore ? Math.min(.65, (n - water) / edgeCost * .55) : 1;
  for (const [id, anchor] of anchors.entries()) {
    const rotate = height * HEX_ROW_HEIGHT > width && anchors.length > 1;
    const along = .5 + (anchor.x - .5) * extent;
    const cx = (rotate ? anchor.y : along) * width;
    const cy = (rotate ? along : anchor.y) * height * HEX_ROW_HEIGHT;
    const stagger = (noise(8 * id, 9, seed + 49) - .5) * span * .65;
    let best = -1, score = Infinity;
    for (let i = 0; i < n; i++) {
      if (edge(i) || hard?.[i] === 1 || sinks.some(j => separation(i, j) < Math.max(3, span * .17))) continue;
      const proximity = Math.min(span, ...sinks.map(j => separation(i, j)));
      const rank = Math.hypot(x(i) - cx - (rotate ? stagger : 0), y(i) - cy - (rotate ? 0 : stagger)) / (broad * 1.9) +
        resistance[i] * 1.3 - Math.min(.42, proximity / span) * 2.4;
      if (rank < score) { best = i; score = rank; }
    }
    if (best < 0) throw new Error('The map is too narrow for distinct inland seas.');
    sinks.push(best);
    offer(best, id, 0);
  }
  // External water competes for the same budget. It may enter at low
  // coastal outlets, without connecting the interior basins to the ocean.
  const outlets: number[] = [];
  const maxOutlets = links.length ? (limitedShore ? Math.ceil(Math.max(width, height) / 22) : 2) : 0;
  const coasts = resistance.map((_, i) => i).filter(i => edge(i) && hard?.[i] !== 1)
    .sort((i, j) => resistance[i] - resistance[j] || i - j);
  for (const i of coasts) {
    if (outlets.length >= maxOutlets) break;
    const axial = width > height ? x(i) / width : y(i) / (height * HEX_ROW_HEIGHT);
    if (limitedShore && Math.abs(axial - .5) < extent * .45) continue;
    if (sinks.some(j => separation(i, j) < 3) || outlets.some(j => separation(i, j) < broad)) continue;
    outlets.push(i);
    offer(i, outside, limitedShore ? .2 : .71);
  }
  for (let i = 0; i < n; i++) if (hard?.[i] === 0) {
    const nearest = sinks.map((j, id) => ({ id, d: separation(i, j) })).sort((a, b) => a.d - b.d)[0];
    offer(i, edge(i) ? outside : nearest.id, -1);
  }
  // Search only as far as the local scale of uplift.
  const nearDivide = (i: number, id: number) => {
    const r = 1 + Math.round(Math.max(1, span * .06) * uplift[i]);
    let ring = [i];
    const seen = new Set(ring);
    for (let step = 0; step < r; step++) {
      if (ring.some(j => owner[j] >= 0 && owner[j] !== id || id !== outside && edge(j))) return true;
      const next: number[] = [];
      for (const j of ring) for (const k of graph[j]) if (!seen.has(k)) { next.push(k); seen.add(k); }
      ring = next;
    }
    return false;
  };
  let flooded = 0;
  const flood = (target: number) => {
    while (queue.size && flooded < target) {
      const { index: i, value } = queue.pop();
      const id = from[i];
      if (owner[i] >= 0 || cost[i] !== -value) continue;
      if (hard?.[i] !== 0 && graph[i].some(j => owner[j] >= 0 && owner[j] !== id)) continue;
      if (hard?.[i] !== 0 && !pressure[i] && nearDivide(i, id)) {
        pressure[i] = uplift[i] * .38;
        cost[i] += pressure[i];
        queue.push(i, -cost[i]);
        continue;
      }
      owner[i] = id;
      flooded++; count[id]++;
      for (const j of graph[i]) {
        // Carry the spill elevation across depressions, with a small
        // distance cost that favours nearer sources on level ground.
        const spill = Math.max(cost[i] - pressure[i], resistance[j] * .9 + .1 * cost[i]);
        offer(j, id, spill * .99 + .01 + .012 * resistance[j]);
      }
    }
  };
  // Leave room to inundate the saddles. A divide is protected by its
  // different neighbouring catchments, never by a plotted line.
  flood(water - links.filter(link => link.water).length);
  const cuts = new Map<string, number>();
  const regions = components(graph, i => owner[i] < 0);
  // Isolated high ground surrounded by one sea is a shoal. Trade it for
  // shore land by retreating nonessential tips of that same flood below.
  for (const group of regions.slice(1)) {
    if (group.some(i => hard?.[i] === 1)) continue;
    const sides = new Set(group.flatMap(i => graph[i].map(j => owner[j])).filter(id => id >= 0));
    if (sides.size !== 1 || group.some(edge)) continue;
    const [id] = sides;
    for (const i of group) { owner[i] = id; flooded++; }
  }
  const joins: { i: number; a: number; b: number; rank: number }[] = [];
  for (let i = 0; i < n; i++) {
    if (owner[i] >= 0 || edge(i) || hard?.[i] === 1 || constraints?.elevation[i] === 2) continue;
    const sides = [...new Set(graph[i].map(j => owner[j]).filter(id => id >= 0))];
    if (sides.length !== 2 || sides.includes(outside)) continue;
    const rank = resistance[i] - .35 * graph[i].filter(j => owner[j] < 0).length;
    joins.push({ i, a: sides[0], b: sides[1], rank });
  }
  const taken = new Set<number>();
  const shores = new Map<string, [number, number]>();
  const minimum = Math.max(8, Math.floor(.025 * water));
  // A navigable saddle must join two substantial, previously disconnected
  // basins. A dry saddle must remain between two distinct bodies of water.
  const parent = sinks.map((_, i) => i);
  for (const link of [...links].sort((a, b) => Number(b.water) - Number(a.water))) {
    const candidates = joins.filter(({ i, a, b }) => count[a] >= minimum && count[b] >= minimum && parent[a] !== parent[b] &&
      [...taken].every(j => separation(i, j) >= 4));
    const score = ({ a, b, rank }: typeof joins[number]) => rank +
      (a === link.from && b === link.to || a === link.to && b === link.from ? 0 : 10);
    const cut = candidates.sort((a, b) => score(a) - score(b) || a.i - b.i)[0];
    if (!cut) continue;
    const { i, a, b } = cut;
    taken.add(i);
    cuts.set(link.id, i);
    shores.set(link.id, a === link.to || b === link.from ? [b, a] : [a, b]);
    if (link.water) {
      const merged = parent[b];
      for (let k = 0; k < parent.length; k++) if (parent[k] === merged) parent[k] = parent[a];
      flooded++;
    }
  }
  flood(water);
  const reserved = new Set([...sinks, ...taken, ...[...taken].flatMap(i => graph[i])]);
  // Remove only simple shoreline cells: the remaining wet neighbours must
  // still connect locally. This preserves each basin and all chosen cuts.
  const retreat = resistance.map((_, i) => i).filter(i => owner[i] >= 0 && !reserved.has(i) && hard?.[i] !== 0)
    .sort((a, b) => resistance[b] - resistance[a] || a - b);
  while (flooded > water) {
    const before = flooded;
    for (const i of retreat) {
      if (flooded <= water) break;
      if (owner[i] < 0 || !graph[i].some(j => owner[j] < 0)) continue;
      const wet = graph[i].filter(j => owner[j] === owner[i]);
      const connected = new Set(wet.slice(0, 1));
      for (const j of connected) for (const k of graph[j]) if (wet.includes(k)) connected.add(k);
      if (connected.size !== wet.length) continue;
      owner[i] = -1; flooded--;
    }
    if (before === flooded) break;
  }
  if (flooded !== water) throw new Error('Not enough shoreland for the requested water and protected tiles.');
  const mask = Array.from(owner, id => id < 0);
  for (const link of links) {
    const i = cuts.get(link.id);
    if (i !== undefined && link.water) mask[i] = false;
  }
  if (hard?.some((fixed, i) => fixed >= 0 && mask[i] !== Boolean(fixed))) {
    throw new Error('The selected water budget cannot retain the protected geography.');
  }
  // Keep a short approach in each actual basin free of ice. Following the
  // flooded component handles bends and protects both canal banks without
  // clearing a circular area or opening water through land.
  const approaches = new Set<number>();
  for (const [id, i] of cuts) {
    for (const side of shores.get(id)!) {
      const queue = graph[i].filter(j => owner[j] === side);
      const seen = new Set(queue);
      for (const j of queue) {
        if (seen.size >= 16) break;
        for (const k of graph[j]) if (owner[k] === side && !seen.has(k)) {
          seen.add(k);
          queue.push(k);
        }
      }
      for (const j of seen) approaches.add(j);
    }
    if (!mask[i]) approaches.add(i);
  }
  return { mask, cuts, shores, owner, resistance, approaches, basinCount: anchors.length };
}
