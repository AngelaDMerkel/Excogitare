// Run with Node type stripping. Supply another checkout as an optional argument.
// Measure both versions with the same graph routines on their finished maps.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { generateV3 } from '../lib/v3/generate.ts';
import { routeControl } from '../lib/v3/openings.ts';
import { adjacency, components } from '../lib/v3/spatial.ts';
import { isWaterTerrain } from '../lib/civ5-rules.ts';

const versions = { current: generateV3 };
if (process.argv[2]) versions.baseline = (await import(pathToFileURL(resolve(process.argv[2], 'lib/v3/generate.ts')).href)).generateV3;
const scenarios = {
  defaults: {},
  dry: { water: 'MINIMAL', climate: 'HOT', challenge: 'HARSH' },
  maritime: { water: 'HIGH', isolation: 'HIGH', regionalVariety: 'DRAMATIC' },
};
const range = numbers => numbers.length ? [Math.min(...numbers), Math.max(...numbers)] : null;
const count = Number(process.env.SAMPLES || 16);
for (const [scenario, settings] of Object.entries(scenarios)) {
  for (const [version, generate] of Object.entries(versions)) {
    const rolls = [], failures = [];
    for (let i = 0; i < count; i++) {
      const seed = 'comparison-' + i;
      try {
        const { map, provenance } = generate({ mode: 'STANDARD', parameters: { size: 'TINY', ...settings } }, seed);
        const graph = adjacency(map), gates = routeControl(map, graph);
        const land = components(graph, j => !isWaterTerrain(map, map.tiles[j]));
        const desert = map.tiles.filter(t => map.terrains[t.terrain] === 'TERRAIN_DESERT').length;
        rolls.push({ seed, model: provenance.plan.recipe.mapType, landmasses: land.filter(group => group.length >= 5).length,
          desert: Math.round(100 * desert / map.tiles.length), oases: map.tiles.filter(t => map.features[t.feature] === 'FEATURE_OASIS').length,
          landGates: gates.land.size, seaGates: gates.sea.size, spread: provenance.assessment.scoreSpread });
      } catch (error) { failures.push({ seed, reason: error.message }); }
    }
    const result = { version, scenario, completed: rolls.length, failures,
      models: new Set(rolls.map(r => r.model)).size, landmasses: range(rolls.map(r => r.landmasses)),
      desertPercent: range(rolls.map(r => r.desert)), oasisTiles: range(rolls.map(r => r.oases)),
      bothKindsOfCrossing: rolls.filter(r => r.landGates && r.seaGates).length,
      openingWarnings: rolls.filter(r => r.spread > 25).length };
    console.log(JSON.stringify(process.env.DETAIL ? { ...result, rolls } : result));
    if (version === 'current' && failures.length) process.exitCode = 1;
  }
}
