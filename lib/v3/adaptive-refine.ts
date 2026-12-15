import type { Civ5Map, Civ5Tile } from '../civ5-map.ts';
import { isWaterTerrain, resourcePlacementVerdict } from '../civ5-rules.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { regenerateArea, type AreaLayer } from './area-regeneration.ts';
import { mapResourceCategory } from './map-layers.ts';
import { fraction, protectedSites, refineLocal, reviewEdit, selected, type LocalRefinement, type RefineResult, type RefineStrength } from './refine.ts';
import { neighbor } from './refine-selection.ts';
import { noise } from './spatial.ts';

const layers = ['Terrain', 'Relief', 'Vegetation', 'Water', 'Resources'] as const;
type Layer = typeof layers[number];
const common = ['Keep', 'Regenerate'] as const;
const commands = {
  Grassland: 'grass', Plains: 'plains', Desert: 'desert', Tundra: 'tundra', Snow: 'snow',
  'Flat land': 'flat', Hills: 'hills', Mountains: 'mountains', 'Lower mountains': 'pass', 'Flatten hills': 'flatten', 'Open a pass': 'crossing',
  'Add woodland': 'woodland', 'Thin woodland': 'thin', 'Add jungle': 'jungle', 'Add marshland': 'marsh', 'Drain marshland': 'drain', 'Add oases': 'oasis',
  'Shallow water': 'coast', 'Deep water': 'ocean', 'Add sea ice': 'freeze', 'Remove sea ice': 'thaw', 'Restore river flow': 'flow',
  'Remove deposits': 'removeDeposit',
} as const satisfies Record<string, LocalRefinement>;
const climateSteps: Record<string, Record<string, LocalRefinement>> = {
  Warmer: { SNOW: 'tundra', TUNDRA: 'plains', GRASS: 'plains' },
  Cooler: { DESERT: 'plains', PLAINS: 'tundra', GRASS: 'tundra', TUNDRA: 'snow' },
  Drier: { GRASS: 'plains', PLAINS: 'desert' }, Wetter: { DESERT: 'plains', PLAINS: 'grass' },
};
const targets: Record<Layer, AreaLayer> = {
  Terrain: 'biome', Relief: 'relief', Vegetation: 'cover', Water: 'water', Resources: 'resources',
};

export const refineChoices = {
  Selection: ['Click or drag', 'Rectangle', 'Custom boundary', 'Single tile', 'Whole map', 'Terrain region', 'Landmass', 'Woodland', 'Highlands', 'Mountain range', 'River system', 'Water body'],
  Preset: ['Adaptive', 'Landscape', 'Forested hills', 'Dry plains', 'Keep all', ...layers.map(name => name + ' only')],
  Terrain: [...common, 'Grassland', 'Plains', 'Desert', 'Tundra', 'Snow', 'Warmer', 'Cooler', 'Wetter', 'Drier'],
  Relief: [...common, 'Flat land', 'Hills', 'Mountains', 'Lower mountains', 'Flatten hills', 'Open a pass'],
  Vegetation: [...common, 'Add woodland', 'Thin woodland', 'Add jungle', 'Add marshland', 'Drain marshland', 'Add oases'],
  Water: [...common, 'Shallow water', 'Deep water', 'Add sea ice', 'Remove sea ice', 'Restore river flow'],
  Resources: [...common, 'More deposits', 'Fewer deposits', 'Remove deposits'],
  Strength: ['Light', 'Moderate', 'Strong'],
} as const;

export type RefinePicks = {
  [K in Layer | 'Strength']: typeof refineChoices[K][number] | (K extends 'Resources' ? `Place ${string}` : never);
};

const keep: RefinePicks = { Terrain: 'Keep', Relief: 'Keep', Vegetation: 'Keep', Water: 'Keep', Resources: 'Keep', Strength: 'Moderate' };
const landscape: RefinePicks = { ...keep, Terrain: 'Regenerate', Relief: 'Regenerate', Vegetation: 'Regenerate', Water: 'Regenerate' };
const presets: Record<string, RefinePicks> = {
  'Keep all': keep, Landscape: landscape,
  'Forested hills': { ...keep, Terrain: 'Grassland', Relief: 'Hills', Vegetation: 'Add woodland' },
  'Dry plains': { ...keep, Terrain: 'Plains', Relief: 'Flat land', Vegetation: 'Thin woodland' },
};
for (const name of layers) presets[name + ' only'] = { ...keep, [name]: 'Regenerate' };

function resourceDefinitions(map: Civ5Map) {
  const definitions = new Map<string, string>();
  for (const name of map.resources.slice(0, 255)) {
    if (!name || mapResourceCategory(name) === 'other') continue;
    const type = name.replace(/^RESOURCE_/, '').toLowerCase();
    definitions.set('Place ' + (type === 'horse' ? 'horses' : type), name);
  }
  return definitions;
}

export function refineResources(map: Civ5Map): string[] {
  return [...refineChoices.Resources, ...Array.from(resourceDefinitions(map).keys()).sort()];
}

// Read the unedited neighbours once. Their total weight cannot exceed 30% of
// the selected area's, including across a wrapping seam.
function surroundings(map: Civ5Map, cells: number[], kind: string) {
  const scope = new Set(cells), border = new Map<number, number[]>(), halo = new Set<number>();
  let land = 0, wet = 0, trees = 0, high = 0, cold = 0, sand = 0, banks = 0;
  function read(i: number, weight: number) {
    const t = map.tiles[i];
    if (isWaterTerrain(map, t)) { wet += weight; return; }
    land += weight;
    if (t.elevation) high += weight;
    if (t.river & 7) banks += weight;
    if (/FOREST|JUNGLE/.test(map.features[t.feature] ?? '')) trees += weight;
    if (/TUNDRA|SNOW/.test(map.terrains[t.terrain])) cold += weight;
    if (map.terrains[t.terrain] === 'TERRAIN_DESERT') sand += weight;
  }
  for (const i of cells) {
    read(i, 1);
    const adjacent = [];
    for (let edge = 0; edge < 6; edge++) {
      const j = neighbor(map, i, edge);
      if (j !== null && !scope.has(j)) { adjacent.push(j); halo.add(j); }
    }
    if (adjacent.length) border.set(i, adjacent);
  }
  const waterFraction = wet / Math.max(1, cells.length), mixed = wet > 0 && land > 0;
  const weight = Math.min(.7, .3 * cells.length / Math.max(1, halo.size));
  for (const i of halo) read(i, weight);
  const nearStart = map.startLocations.some(s => scope.has(s.y * map.width + s.x) || halo.has(s.y * map.width + s.x));
  const ridge = kind === 'Mountain range' || kind === 'Highlands';
  const river = kind === 'River system';
  const area = ['Click or drag', 'Rectangle', 'Custom boundary', 'Whole map'].includes(kind);
  const steep = ridge || high > .55 * land;
  const picks = { ...keep };
  if (cells.length) {
    let compact = false;
    if (kind === 'Whole map') Object.assign(picks, landscape);
    else if (kind === 'Water body' || waterFraction >= .8) picks.Water = 'Regenerate';
    else if (river) picks.Terrain = picks.Vegetation = 'Regenerate';
    else if (ridge || high >= .56 * land) { picks.Relief = 'Regenerate'; compact = true; }
    else if (kind === 'Woodland' || trees >= .6 * land) { picks.Vegetation = 'Regenerate'; compact = true; }
    else {
      picks.Terrain = picks.Vegetation = 'Regenerate';
      if (kind !== 'Terrain region' && cold <= .64 * land && sand <= .62 * land && banks <= .32 * land) picks.Relief = 'Regenerate';
    }
    if (area && mixed && waterFraction >= .1) picks.Water = 'Regenerate';
    if (cells.length <= 2) picks.Strength = 'Strong';
    else if (kind === 'Mountain range' || river || cells.length > 700 || nearStart) picks.Strength = 'Light';
    else if (cells.length < 14 && !compact) picks.Strength = 'Strong';
  }
  return { picks, steep, border, blend: area || kind === 'Landmass' || kind === 'Single tile' };
}
type Context = ReturnType<typeof surroundings>;

function plan(map: Civ5Map, indices: number[], kind: string, preset: string, overrides: Partial<RefinePicks>) {
  if (!refineChoices.Selection.some(v => v === kind)) throw new Error('Choose a valid selection type.');
  if (!refineChoices.Preset.some(v => v === preset)) throw new Error('Choose a valid preset.');
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(keep, key)) throw new Error('Choose a valid layer.');
    const choices: readonly string[] = key === 'Resources' ? refineResources(map) : refineChoices[key as keyof RefinePicks];
    if (!choices.includes(value)) throw new Error(`Choose a valid ${key.toLowerCase()} setting.`);
  }
  const cells = selected(map, indices).sort((a, b) => a - b);
  const context = preset === 'Adaptive' ? surroundings(map, cells, kind) : undefined;
  const picks: RefinePicks = { ...(context?.picks ?? presets[preset]), ...overrides };
  return { cells, context, picks };
}

export function resolveRefinement(source: Civ5Map, indices: number[], regionKind: string, preset: string,
  overrides: Partial<RefinePicks> = {}): RefinePicks {
  return plan(source, indices, regionKind, preset, overrides).picks;
}

// Preserve the existing density scale for More/Fewer without letting an
// unrelated concentration elsewhere in the world set the local budget.
function density(map: Civ5Map, cells: number[], add: boolean, strength: RefineStrength) {
  const locked = protectedSites(map);
  const sites = cells.filter(i => !locked.has(i) && (map.tiles[i].resource === 255) === add);
  const deposits = cells.filter(i => map.tiles[i].resource !== 255).length;
  const budget = Math.ceil(Math.max(deposits, add ? cells.length * .03 : 0) * fraction(strength) * .5);
  const terrainSeed = deterministicPassSeed(map.generation?.seed || map.name, 'V3:local-deposits', 1);
  const choices = [...resourceDefinitions(map).values()].map(name => map.resources.indexOf(name));
  if (add && !choices.length) throw new Error('This map has no supported resource definitions.');
  const tiles = map.tiles.slice();
  const ranked = sites.map(i => ({ i, score: noise(i % map.width / 3, Math.floor(i / map.width) / 3, terrainSeed) }));
  let count = 0;
  for (const { i } of ranked.sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (count >= budget) break;
    const t = map.tiles[i];
    if (!add) tiles[i] = { ...t, resource: 255, resourceAmount: 0 };
    else {
      if (t.elevation >= 2 || /ICE|OASIS/.test(map.features[t.feature] ?? '')) continue;
      const resource = choices.map((_, j) => choices[(terrainSeed + count + j) % choices.length])
        .find(id => resourcePlacementVerdict(map, { ...t, resource: id }).valid);
      if (resource === undefined) continue;
      tiles[i] = { ...t, resource, resourceAmount: mapResourceCategory(map.resources[resource]) === 'strategic' ? 2 : 1 };
    }
    count++;
  }
  return { ...map, tiles };
}

function compose(source: Civ5Map, cells: number[], picks: RefinePicks, seed: number) {
  const strength = cells.length === 1 ? 'strong' : picks.Strength.toLowerCase() as RefineStrength;
  let map = source;
  const effects = new Set<string>();
  // A request to keep vegetation can veto a terrain or elevation change.
  // Enforce it before moving deposits so no move loses one of its endpoints.
  function take(edit: RefineResult) {
    if (picks.Vegetation === 'Keep') for (const i of edit.changed) {
      const t = map.tiles[i];
      if (t.feature !== edit.map.tiles[i].feature && !isWaterTerrain(map, t)) edit.map.tiles[i] = t;
    }
    map = edit.map;
    if (edit.effect) effects.add(edit.effect);
  }
  const edit = (a: LocalRefinement, scope = cells) => take(refineLocal(map, a, scope, strength, undefined, seed));
  const combined = picks.Terrain === 'Regenerate' && picks.Relief === 'Regenerate' &&
    picks.Vegetation === 'Regenerate' && picks.Water === 'Regenerate';
  if (picks.Resources === 'Remove deposits') edit('removeDeposit');
  else if (picks.Resources === 'Fewer deposits') map = density(map, cells, false, strength);
  if (combined) take(regenerateArea(map, cells, 'landscape', strength, seed));
  for (const key of ['Relief', 'Terrain', 'Vegetation', 'Water', 'Resources'] as const) {
    const value = picks[key];
    if (value === 'Keep' || value === 'Remove deposits' || value === 'Fewer deposits' || (combined && key !== 'Resources')) continue;
    if (value === 'Regenerate') take(regenerateArea(map, cells, targets[key], strength, seed));
    else if (value === 'More deposits') map = density(map, cells, true, strength);
    else if (Object.hasOwn(climateSteps, value)) {
      const origin = map;
      for (const [name, action] of Object.entries(climateSteps[value])) {
        const subset = cells.filter(i => origin.terrains[origin.tiles[i].terrain] === 'TERRAIN_' + name);
        if (subset.length) edit(action, subset);
      }
    } else if (value.startsWith('Place ')) edit(`deposit:${resourceDefinitions(map).get(value)}`);
    else edit(commands[value as keyof typeof commands]);
  }
  return { map, effect: effects.size ? [...effects].join(' · ') : undefined };
}

function boundaryCost(map: Civ5Map, a: Civ5Tile, b: Civ5Tile, p: RefinePicks) {
  const wet = isWaterTerrain(map, a);
  if (wet !== isWaterTerrain(map, b)) return wet && p.Water === 'Regenerate' && map.terrains[a.terrain] === 'TERRAIN_OCEAN' ? .85 : 0;
  if (wet) return p.Water === 'Regenerate' ? Number(a.terrain !== b.terrain) * .45 + Number(a.feature !== b.feature) * .2 : 0;
  let cost = 0;
  if (p.Terrain === 'Regenerate' && a.terrain !== b.terrain) {
    const pair = [map.terrains[a.terrain], map.terrains[b.terrain]].join(' ');
    const hot = /DESERT/.test(pair), cold = /SNOW|TUNDRA/.test(pair);
    cost += hot && cold ? 2.8 : hot || cold ? .9 : .48;
  }
  if (p.Relief === 'Regenerate') cost += .42 * Math.abs(a.elevation - b.elevation);
  if (p.Vegetation === 'Regenerate' && a.feature !== b.feature) cost += .32;
  return cost;
}

function blend(source: Civ5Map, map: Civ5Map, cells: number[], p: RefinePicks, context: Context, overrides: Partial<RefinePicks>) {
  const manual = layers.some(k => overrides[k] && overrides[k] !== 'Keep' && overrides[k] !== 'Regenerate');
  const soften = context.blend && !manual && p.Resources === 'Keep' && cells.length > 12 && context.border.size < cells.length * .88;
  let cost = 0;
  for (const i of cells) {
    const before = source.tiles[i], after = map.tiles[i];
    if (before === after) continue;
    if (!manual && before.resource !== 255 && p.Resources === 'Keep') { map.tiles[i] = before; continue; }
    if (context.steep && before.elevation === 2 && after.elevation === 0 && after.feature === 255 &&
        after.resource === 255 && p.Relief === 'Regenerate' && !overrides.Relief) after.elevation = 1;
    const adjacent = context.border.get(i);
    if (!adjacent) continue;
    let difference = 0;
    for (const j of adjacent) {
      const other = source.tiles[j];
      difference += boundaryCost(map, after, other, p) - boundaryCost(map, before, other, p);
    }
    difference /= adjacent.length;
    if (soften && difference > .24) map.tiles[i] = before;
    else cost += difference;
  }
  return cost / Math.max(1, context.border.size);
}

const same = (a: Civ5Tile, b: Civ5Tile) => a.terrain === b.terrain && a.elevation === b.elevation &&
  a.feature === b.feature && a.resource === b.resource && a.resourceAmount === b.resourceAmount && a.river === b.river;

/** All variations start with source. The report describes the visible transition from previous. */
export function rollRefinement(source: Civ5Map, indices: number[], regionKind: string, preset: string,
  overrides: Partial<RefinePicks>, variation: number, previous = source, prior: readonly Civ5Map[] = []): RefineResult {
  const { cells, context, picks } = plan(source, indices, regionKind, preset, overrides);
  if (!cells.length) throw new Error('Select a region, area or tile first.');
  if (!Number.isSafeInteger(variation) || variation < 1) throw new Error('Choose a valid variation.');
  if ([previous, ...prior].some(map => map.width !== source.width || map.height !== source.height ||
      map.wraps !== source.wraps || map.tiles.length !== source.tiles.length)) {
    throw new Error('This selection belongs to another map.');
  }
  // A sibling must never silently erase an edit outside the active selection.
  if (source !== previous) {
    const scope = new Set(cells);
    if (source.tiles.some((a, i) => {
      const b = previous.tiles[i];
      return a !== b && (a.owner !== b.owner || a.route !== b.route || a.improvement !== b.improvement ||
        a.wonder !== b.wonder || a.continent !== b.continent || (!scope.has(i) && !same(a, b)));
    })) throw new Error('The map changed outside this selection. Select the area again.');
  }
  const count = layers.some(k => picks[k] === 'Regenerate') ? (cells.length < 24 ? 10 : 4) : 1;
  let best: RefineResult | undefined, score = Infinity, reason: string | undefined;
  for (let n = 0; n < count; n++) {
    const seed = (variation - 1) * count + n + 1;
    const { map, effect } = compose(source, cells, picks, seed);
    const edge = context ? blend(source, map, cells, picks, context, overrides) : 0;
    const altered = cells.filter(i => !same(source.tiles[i], map.tiles[i]));
    if (!altered.length) { reason = effect; continue; }
    const changed = cells.filter(i => !same(previous.tiles[i], map.tiles[i]));
    if (!changed.length) continue;
    const repeat = prior.some(other => cells.every(i => same(map.tiles[i], other.tiles[i])));
    const target = { Light: .08, Moderate: .22, Strong: .46 }[picks.Strength] * cells.length;
    const fit = context ? edge - .28 * Math.min(1, altered.length / Math.max(1, target)) : 0;
    const cost = fit + Number(repeat) * 4 - .22 * changed.length / cells.length;
    if (cost >= score) continue;
    const removed = changed.filter(i => previous.tiles[i].resource !== 255 && map.tiles[i].resource === 255).length;
    const added = changed.filter(i => previous.tiles[i].resource === 255 && map.tiles[i].resource !== 255).length;
    const moved = picks.Resources === 'Regenerate' ? Math.min(removed, added) : 0;
    best = reviewEdit(previous, map, cells, moved, 0, effect);
    score = cost;
    // A single hex has no internal pattern to optimise. Accept the first fresh choice.
    if (cells.length === 1 && !repeat) break;
  }
  return best ?? reviewEdit(previous, previous, cells, 0, 0, reason ?? 'No different result here. Try a larger selection.');
}
