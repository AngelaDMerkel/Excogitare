import type { Civ5Map } from './civ5-map.ts';

type Geometry = Pick<Civ5Map, 'width' | 'height' | 'wraps'>;

/** Inspect coast faces rather than counting matching interior tiles. Otherwise
 * an ocean with two unrelated islands can look almost perfectly symmetric. */
export function shorelineReflection(map: Geometry, coast: number[], land: boolean[]) {
  if (coast.length < 40) return 0;
  const { width, height, wraps } = map;
  const faces = new Set(coast);
  let best = 0;
  // A reflection can fall between adjacent centres on the staggered grid.
  for (const mode of ['east-west', 'north-south', 'half-turn']) {
    let same = 0;
    for (const i of coast) {
      const y = Math.floor(i / width), x = i % width + (y & 1) * .5;
      const row = mode === 'east-west' ? y : height - 1 - y;
      const col = (mode === 'north-south' ? x : width - .5 - x) - (row & 1) * .5;
      const matches = (c: number) => {
        if (wraps) c = (c + width) % width;
        const j = row * width + c;
        return c >= 0 && c < width && faces.has(j) && land[i] === land[j];
      };
      if (matches(Math.floor(col)) || matches(Math.ceil(col))) same++;
    }
    best = Math.max(best, same / coast.length);
  }
  return best;
}

/** Run lengths between two banks along the three physical axes. Track the
 * centre as well as width so a row of unrelated peninsulas isn't a channel.
 * Map edges never stand in for a bank. */
export function uniformCorridor(map: Geometry, land: boolean[]) {
  const { width, height, wraps } = map;
  let longest = 0;
  for (let direction = 0; direction < 3; direction++) {
    const lines = new Map<number, Map<number, boolean>>();
    for (let i = 0; i < land.length; i++) {
      const y = Math.floor(i / width), q = i % width - Math.floor(y / 2);
      const along = direction === 0 ? (wraps ? (q % width + width) % width : q) : y;
      const across = direction === 0 ? y : direction === 1 ? q : q + y;
      let line = lines.get(along);
      if (!line) { line = new Map(); lines.set(along, line); }
      line.set(across, land[i]);
    }
    let prior = new Map<string, number>();
    const ordered = [...lines].sort(([a], [b]) => a - b);
    // Continue a transverse scan through the wrap seam, at most once.
    const circular = wraps && direction === 0;
    for (const [, line] of circular ? ordered.concat(ordered) : ordered) {
      const next = new Map<string, number>();
      for (const [a, kind] of line) {
        const value = (pos: number) => {
          if (wraps && direction !== 0) {
            if (line.has(pos - width)) return line.get(pos - width);
            if (line.has(pos + width)) return line.get(pos + width);
          }
          return line.get(pos);
        };
        if (value(a - 1) !== !kind) continue;
        let thick = 1;
        while (thick <= 4 && value(a + thick) === kind) thick++;
        if (thick > 4 || value(a + thick) !== !kind) continue;
        const key = (at: number) => {
          const coordinate = wraps && direction !== 0 ? (at % width + width) % width : at;
          return Number(kind) + '/' + thick + '/' + coordinate;
        };
        const length = 1 + Math.max(prior.get(key(a)) ?? 0, prior.get(key(a - 1)) ?? 0, prior.get(key(a + 1)) ?? 0);
        next.set(key(a), length);
        longest = Math.max(longest, circular ? Math.min(width, length) : length);
      }
      prior = next;
    }
  }
  return longest;
}

type Axial = [number, number];

/** A repeated footprint is recognisable after translation, reflection or
 * rotation. Compare normalised cells, not bounding boxes or area alone. */
export function footprint(cells: Axial[]) {
  let points = cells;
  let signature: string | undefined;
  for (let turn = 0; turn < 6; turn++) {
    for (const reflection of [false, true]) {
      const xs = points.map(([q, r]) => reflection ? r : q);
      const ys = points.map(([q, r]) => reflection ? q : r);
      const ox = Math.min(...xs), oy = Math.min(...ys);
      const encoded = xs.map((x, i) => (x - ox) * 65536 + ys[i] - oy).sort((a, b) => a - b).join(',');
      if (signature === undefined || encoded < signature) signature = encoded;
    }
    points = points.map(([q, r]) => [-r, q + r]);
  }
  return signature!;
}
