// Supply a checkout or an extracted Git archive of the baseline's lib directory.
// Both sides run their own generators. Use today's evaluator on both finished grids.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { MAP_PRESETS, generateMapFoundation } from '../lib/map-generator.ts';
import { assessCoastlines } from '../lib/coastline-quality.ts';
import { normalizeV3Request } from '../lib/v3/request.ts';
import { compileV3Plan, homelandConstraints } from '../lib/v3/plan.ts';
import { generateV3 } from '../lib/v3/generate.ts';

const [, , directory, destination] = process.argv;
if (!directory || !destination) throw Error('Expected baseline directory and comparison JSON path.');
const baseline = file => import(pathToFileURL(resolve(directory, 'lib', file)).href);
const old = await baseline('v3/generate.ts');
const previous = await baseline('map-generator.ts');
function record(map, roll, initial) {
  const report = assessCoastlines(map);
  return {
    w: map.width, h: map.height, roll, initial, inspected: report.inspected,
    errors: report.errors, longest: report.longestCorridor, reflection: report.reflection,
    cells: map.tiles.map(t => String.fromCharCode(65 + t.terrain + t.elevation * 7)).join(''),
  };
}
const seed = '6ee2727c-3fe8-46b7-932f-e0fdaba5ffbd';
const request = normalizeV3Request({ mode: 'RANDOMISE', fullSizeRange: true }, seed);
const plan = compileV3Plan(request);
assert.equal(plan.recipe.mapType, 'SHATTERED_BASINS');
const rows = [];
// Candidate 2 is the actual screenshot. Pin the same geography candidate on
// both sides, independently of which candidate either pipeline would select.
for (const roll of [2, 1, 3]) {
  const recipe = { ...plan.recipe, settings: { ...plan.recipe.settings, seed: seed + ':v3:geography:' + roll } };
  const sample = fn => record(fn(recipe, undefined, { fieldConstruction: 'BRANCHING', coordinateSpace: 'HEX',
    constraints: homelandConstraints(plan) }), roll);
  rows.push({ label: 'Aster Shores', seed, size: 'HUGE', model: 'SHATTERED_BASINS', candidate: roll,
    before: sample(previous.generateMapFoundation), after: sample(generateMapFoundation) });
}
for (const [size, seed] of [['TINY', 'v3-catalogue'], ['SMALL', 'geography-review']]) {
  for (const preset of MAP_PRESETS) {
    const options = { preset: preset.id, engine: preset.engine, size, players: preset.id === 'THREE_REALMS' ? 3 : 4,
      cityStates: preset.id === 'LONELY_OCEANS' ? 0 : 2 };
    const sample = fn => {
      const { map, provenance: p } = fn({ mode: 'ADVANCED', options }, seed);
      assert.equal(p.plan.recipe.mapType, preset.id);
      return record(map, p.candidate, p.assessment.coastlines.inspected);
    };
    rows.push({ label: preset.label, seed, size, model: preset.id, before: sample(old.generateV3), after: sample(generateV3) });
  }
}
const silhouette = cells => [...cells].map(c => Number((c.charCodeAt(0) - 65) % 7 < 2)).join('');
for (const row of rows) {
  const masks = [row.before, row.after].map(result => silhouette(result.cells));
  row.changed = masks[0] !== masks[1];
  assert.equal(masks[0].length, masks[1].length);
  assert.ok(row.after.inspected > 0 && !row.after.errors.length, row.label);
}
writeFileSync(destination, JSON.stringify(rows));
for (const size of ['HUGE', 'TINY', 'SMALL']) {
  const group = rows.filter(row => row.size === size);
  console.log({ size, pairs: group.length, changed: group.filter(r => r.changed).length,
    previouslyUninspected: group.filter(r => r.before.initial === 0).length,
    originalFlagged: group.filter(r => r.before.errors.length).map(r => r.label) });
}
