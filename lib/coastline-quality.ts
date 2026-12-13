import type { Civ5Map } from './civ5-map.ts';
import { isWaterTerrain } from './civ5-rules.ts';
import { adjacency } from './v3/spatial.ts';
import { footprint, shorelineReflection, uniformCorridor } from './coastline-patterns.ts';

export type CoastlineComponent = {
  kind: 'land' | 'water';
  boundary: boolean;
  winding: boolean;
  tiles: number;
  anchorIndex: number;
  axisRatio: number;
  filledEllipseRatio: number;
  broadRadiusSpread: number;
  angularCoverage: number;
  regular: boolean;
  volcanic: boolean;
};
export type CoastlineAssessment = {
  version: 2;
  reflection: number;
  longestCorridor: number;
  repeatedFootprints: number;
  accepted: boolean;
  inspected: number;
  regularComponents: number;
  components: CoastlineComponent[];
  errors: string[];
};
const HEX_AREA = Math.sqrt(3) / 2;

function quantile(values: number[], fraction: number) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.floor(fraction * ordered.length))] ?? 0;
}

/** Fit both sides of the shoreline. Use only actual land/water edges
 * for angular measurements, not the clipped outline of the canvas. */
export function assessCoastlines(map: Civ5Map): CoastlineAssessment {
  const n = map.tiles.length, visited = new Uint8Array(n);
  const land = map.tiles.map(tile => !isWaterTerrain(map, tile));
  const graph = adjacency(map);
  const coast = land.flatMap((kind, i) => graph[i].some(j => land[j] !== kind) ? [i] : []);
  const components: CoastlineComponent[] = [];
  const labels = new Int32Array(n).fill(-1);
  const footprints = new Map<string, { first: [number, number][]; shapes?: Set<string> }>();
  let hasLagoon = false;
  let repeatedFootprints = 0;
  // Land first, so a lagoon can be checked against its enclosing island.
  for (const kind of ['land', 'water'] as const) for (let origin = 0; origin < n; origin++) {
    if (visited[origin] || land[origin] !== (kind === 'land')) continue;
    const cells = [origin];
    const unwrapped = new Map<number, number>([[origin, origin % map.width]]);
    visited[origin] = 1;
    let clipped = false, winding = false;
    for (let cursor = 0; cursor < cells.length; cursor++) {
      const i = cells[cursor], x = i % map.width, y = Math.floor(i / map.width);
      if (y === 0 || y === map.height - 1 || !map.wraps && (x === 0 || x === map.width - 1)) clipped = true;
      for (const j of graph[i]) {
        if (land[j] !== land[origin]) continue;
        let dx = j % map.width - x;
        if (map.wraps && Math.abs(dx) > map.width / 2) dx += dx > 0 ? -map.width : map.width;
        const ux = unwrapped.get(i)! + dx;
        if (unwrapped.has(j) && unwrapped.get(j) !== ux) winding = true;
        if (!visited[j]) { visited[j] = 1; unwrapped.set(j, ux); cells.push(j); }
      }
    }
    if (cells.length < 24) continue;
    const shore = cells.filter(i => graph[i].some(j => land[j] !== land[i]));
    if (!shore.length) continue;
    if (!winding && cells.length <= n / 2) {
      const key = kind + cells.length;
      const axial = cells.map((i): [number, number] => {
        const row = Math.floor(i / map.width);
        return [unwrapped.get(i)! - Math.floor(row / 2), row];
      });
      const group = footprints.get(key);
      if (!group) footprints.set(key, { first: axial });
      else {
        // Most shapes have unique areas. Compare only plausible pairs.
        const shapes = group.shapes ??= new Set([footprint(group.first)]);
        const shape = footprint(axial);
        if (shapes.has(shape)) repeatedFootprints++;
        shapes.add(shape);
      }
    }
    const point = (i: number) => ({ x: unwrapped.get(i)! + (Math.floor(i / map.width) % 2) * .5, y: Math.floor(i / map.width) * HEX_AREA });
    const points = cells.map(point);
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    let xx = 0, xy = 0, yy = 0;
    for (const p of points) { const x = p.x - cx, y = p.y - cy; xx += x * x; xy += x * y; yy += y * y; }
    xx /= points.length; xy /= points.length; yy /= points.length;
    const delta = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy);
    const major = (xx + yy + delta) / 2, minor = (xx + yy - delta) / 2;
    if (minor <= 0) continue;
    const angle = Math.atan2(2 * xy, xx - yy) / 2, cosine = Math.cos(angle), sine = Math.sin(angle);
    const normalized = (i: number) => {
      const p = point(i), x = p.x - cx, y = p.y - cy;
      return { x: (x * cosine + y * sine) / Math.sqrt(major), y: (-x * sine + y * cosine) / Math.sqrt(minor) };
    };
    const bins = Array.from({ length: 24 }, () => [] as number[]);
    for (const i of shore) {
      const p = normalized(i), angle = (Math.atan2(p.y, p.x) + Math.PI * 2) % (Math.PI * 2);
      bins[Math.min(23, Math.floor(angle / (Math.PI * 2) * 24))].push(Math.hypot(p.x, p.y));
    }
    const radii = bins.filter(bin => bin.length).map(bin => quantile(bin, .8));
    const angularCoverage = radii.length / bins.length;
    const broadRadiusSpread = (quantile(radii, .85) - quantile(radii, .15)) / Math.max(.001, quantile(radii, .5));
    const filledEllipseRatio = cells.length * HEX_AREA / (4 * Math.PI * Math.sqrt(major * minor));
    const cellSet = new Set(cells);
    const hasNativeVolcanism = kind === 'land' && map.structure?.objects.some(object => object.attributes?.role === 'VOLCANIC_ARC_ANCHOR'
      && object.tileIndices.filter(i => cellSet.has(i)).length >= Math.max(1, object.tileIndices.length * .6));
    const centralPeak = cells.some(i => { const p = normalized(i); return map.tiles[i].elevation === 2 && Math.hypot(p.x, p.y) < .85; });
    const volcanic = Boolean(hasNativeVolcanism && centralPeak && cells.length <= n * .04);
    // A small lagoon inside a complete hollow island is a valid atoll.
    // An oval inland sea inside an edge-connected continent is different.
    const surround = kind === 'water' && !clipped && !winding && cells.length <= n * .06
      ? new Set(shore.flatMap(i => graph[i].filter(j => land[j]).map(j => labels[j]))) : undefined;
    const rim = surround?.size === 1 ? components[[...surround][0]] : undefined;
    const lagoon = rim && !rim.boundary && !rim.winding && rim.filledEllipseRatio < .8 && rim.tiles + cells.length <= n * .15;
    if (lagoon) hasLagoon = true;
    const regular = !lagoon && !winding && cells.length >= 48 && angularCoverage >= .8 &&
      filledEllipseRatio > .9 && broadRadiusSpread < .14;
    if (kind === 'land') for (const i of cells) labels[i] = components.length;
    components.push({ kind, boundary: clipped, winding, tiles: cells.length, anchorIndex: origin,
      axisRatio: Math.sqrt(major / minor), filledEllipseRatio, broadRadiusSpread, angularCoverage, regular, volcanic });
  }
  const unexplained = components.filter(component => component.regular && !component.volcanic);
  const errors: string[] = [];
  for (const kind of ['land', 'water'] as const) {
    const regular = unexplained.filter(component => component.kind === kind);
    if (regular.some(c => c.tiles >= 96)) errors.push(kind === 'water'
      ? 'A water body has a geometric oval coastline.' : 'A large landform retains a geometric oval coastline.');
    else if (regular.length >= 2) errors.push('The map repeats smooth geometric coastline shapes.');
  }
  const reflection = shorelineReflection(map, coast, land);
  const longestCorridor = uniformCorridor(map, land);
  const corridorLimit = Math.max(16, Math.min(32, Math.ceil(Math.sqrt(n) * .35)));
  if (longestCorridor >= corridorLimit) errors.push('A long stretch of coastline forms a uniform corridor.');
  const landShare = land.filter(Boolean).length / n;
  const largeScale = landShare >= .1 && landShare <= .9;
  const singleAtoll = hasLagoon && components.filter(c => c.kind === 'land').length === 1;
  if (largeScale && !singleAtoll && reflection > .96 && coast.length >= Math.max(48, Math.sqrt(n) * 1.8)) {
    errors.push('The coastline repeats in near-perfect symmetry.');
  }
  if (repeatedFootprints) errors.push('The coastline repeats identical land or water footprints.');
  return { version: 2, reflection, longestCorridor, repeatedFootprints, accepted: !errors.length,
    inspected: components.length, regularComponents: unexplained.length, components, errors };
}
