/** Physical coordinates for the pointy hex grid. Locations may be stored as
 * fractions of the canvas; lengths and rotations must use this common metric. */
export const HEX_ROW_HEIGHT = Math.sqrt(3) / 2;
export type GenerationSpace = { width: number; height: number; spanY: number; scale: number };
export type SpacePoint = { x: number; y: number };

export function generationSpace(width: number, height: number): GenerationSpace {
  return { width, height, spanY: height * HEX_ROW_HEIGHT, scale: Math.sqrt(width * height * HEX_ROW_HEIGHT) };
}

export function wrappedOffset(value: number, period: number) {
  return value - Math.floor(value / period + .5) * period;
}

/** A single length scale preserves area without changing shape with aspect. */
export function spaceOffset(point: SpacePoint, anchor: SpacePoint, space: GenerationSpace, wraps: boolean): SpacePoint {
  const dx = (point.x - anchor.x) * space.width;
  return { x: (wraps ? wrappedOffset(dx, space.width) : dx) / space.scale, y: (point.y - anchor.y) * space.spanY / space.scale };
}

export function tilePoint(index: number, width: number, height: number): SpacePoint {
  const row = Math.floor(index / width);
  return { x: (index % width + .5 + (row & 1) * .5) / width, y: (row + .5) / height };
}

/** Distance to the actual segment, including across a horizontal wrap seam. */
export function spaceSegmentDistance(point: SpacePoint, from: SpacePoint, to: SpacePoint, space: GenerationSpace, wraps: boolean) {
  const edge = spaceOffset(to, from, space, wraps), delta = spaceOffset(point, from, space, wraps);
  const lengthSquared = edge.x ** 2 + edge.y ** 2;
  const period = space.width / space.scale;
  return Math.min(...(wraps ? [delta.x - period, delta.x, delta.x + period] : [delta.x]).map(x => {
    const amount = lengthSquared ? Math.max(0, Math.min(1, (x * edge.x + delta.y * edge.y) / lengthSquared)) : 0;
    return Math.hypot(x - edge.x * amount, delta.y - edge.y * amount);
  }));
}

export function spaceCoordinates(point: SpacePoint, space: GenerationSpace): SpacePoint {
  return { x: .5 + (point.x - .5) * space.width / space.scale, y: .5 + (point.y - .5) * space.spanY / space.scale };
}

/** Sample broad and short regional fields in hex widths. Blend the two
 * copies at the world seam so drift is continuous on an east-west wrap. */
export function terrainCoordinates(x: number, y: number, width: number, height: number, wraps: boolean,
  seed: number, sample: (x: number, y: number, seed: number) => number) {
  const u = x + (y & 1) * .5, v = y * HEX_ROW_HEIGHT;
  const span = Math.min(width, height * HEX_ROW_HEIGHT);
  const scale = Math.max(4, Math.min(18, span * .22));
  const field = (length: number, salt: number) => {
    const a = sample(u / length, v / length, seed + salt);
    if (!wraps) return a - .5;
    const b = sample((u - width) / length, v / length, seed + salt);
    const t = u / width;
    return a + (b - a) * t * t * (3 - 2 * t) - .5;
  };
  const shift = Math.min(scale * .88, span * .18);
  return {
    x: u + shift * (field(scale, 197) + .34 * field(scale * .42, 229)),
    y: (v + shift * (field(scale, 389) + .34 * field(scale * .42, 463))) / HEX_ROW_HEIGHT,
    uplift: field(scale * .7, 613) + .48 * field(scale * .33, 859),
  };
}
