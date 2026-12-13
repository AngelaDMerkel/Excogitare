import { Frontier } from './hex-frontier.ts';

/** Least-cost connection on a precomputed hex terrain. Never invent a
 * connection through a protected tile when the endpoints cannot meet. */
export function terrainRoute(graph: number[][], cost: Float64Array, start: number, end: number,
  blocked: ReadonlySet<number>, allowBlockedEndpoints = false) {
  if (!allowBlockedEndpoints && (blocked.has(start) || blocked.has(end))) return [];
  const price = new Float64Array(graph.length).fill(Infinity);
  const previous = new Int32Array(graph.length).fill(-1), queue = new Frontier();
  price[start] = 0;
  queue.push(start, 0);
  while (queue.size) {
    const { index: i, value } = queue.pop();
    if (price[i] !== -value) continue;
    if (i === end) break;
    for (const j of graph[i]) {
      if (j !== end && blocked.has(j)) continue;
      const next = price[i] + cost[j];
      if (next >= price[j]) continue;
      previous[j] = i;
      price[j] = next;
      queue.push(j, -next);
    }
  }
  if (!Number.isFinite(price[end])) return [];
  const result = [];
  for (let i = end; i >= 0; i = previous[i]) result.push(i);
  return result.reverse();
}
