// Pass a second checkout or an extracted Git archive containing lib/.
// Measure both finished maps with the same evaluator. Retain failed rolls.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateV3 } from '../lib/v3/generate.ts';
import { strategicAssessment } from '../lib/v3/opportunities.ts';
import { adjacency, reachable } from '../lib/v3/spatial.ts';
import { routeControl } from '../lib/v3/openings.ts';
import { analyseMapLayers } from '../lib/v3/map-layers.ts';

const versions = {
  current: (request, seed) => generateV3({ ...request, generationStyle: 'STRATEGIC' }, seed),
  baseline: (request, seed) => generateV3({ ...request, generationStyle: 'CLASSIC' }, seed),
};
if (process.argv[2]) versions.baseline = (await import(pathToFileURL(resolve(process.argv[2], 'lib/v3/generate.ts')).href)).generateV3;
const scenarios = {
  defaults: [16, { size: 'STANDARD' }],
  compact: [16, { size: 'TINY' }],
  maritime: [10, { size: 'TINY', water: 'HIGH', isolation: 'HIGH', regionalVariety: 'DRAMATIC' }],
  asymmetric: [10, { size: 'TINY', openings: 'ASYMMETRIC' }],
  open: [8, { size: 'TINY', competition: 'INTENSE', isolation: 'OPEN' }],
};
const prefix = process.env.SEED_PREFIX || 'comparison-';

function measure({ map, provenance }) {
  const graph = adjacency(map);
  const { freshwater, starts } = analyseMapLayers(map);
  const { groups, openings, destinations } = strategicAssessment(map, graph);
  const room = starts.map(s => reachable(map, graph, s.index, 6).length);
  const { land, approaches } = routeControl(map, graph);
  const minor = map.startLocations.filter(s => s.cityState).map(s => s.y * map.width + s.x);
  const minerals = map.tiles.filter(t => /^RESOURCE_(GOLD|SILVER|GEMS|IRON|COAL|ALUMINUM)$/.test(map.resources[t.resource]));
  const remote = destinations.filter(s => s.unoccupied);
  const hasLateResource = s => reachable(map, graph, s.index, 2).some(i =>
    /^RESOURCE_(COAL|OIL|ALUMINUM|URANIUM)$/.test(map.resources[map.tiles[i].resource]));
  return {
    model: provenance.plan.recipe.mapType, candidate: provenance.candidate, group: groups.join('+'),
    starts: starts.length, spread: provenance.assessment.scoreSpread, doubleRoom: Math.max(...room) >= Math.min(...room) * 2,
    fresh: starts.filter(s => s.area.some(j => freshwater[j])).length,
    multipleOptions: openings.filter(o => o.alternatives.filter(s => s.access !== 'ocean').length >= 2).length,
    oceanContact: openings.some(s => s.ocean > 0), blocked: openings.some(s => s.unreachable > 0),
    minor: minor.length, atGate: minor.filter(i => land.has(i) || approaches.has(i)).length,
    minerals: minerals.length, onHills: minerals.filter(t => t.elevation === 1).length,
    remote: remote.length, remoteLate: remote.filter(hasLateResource).length,
  };
}
for (const [scenario, [count, parameters]] of Object.entries(scenarios)) {
  for (const [version, generate] of Object.entries(versions)) {
    const rolls = [], failures = [], groups = {};
    for (let i = 0; i < count; i++) {
      const seed = prefix + i;
      try {
        const row = measure(generate({ mode: 'STANDARD', parameters }, seed));
        rolls.push({ seed, ...row });
        groups[row.group] = (groups[row.group] || 0) + 1;
      } catch (error) { failures.push({ seed, reason: error.message }); }
    }
    const sum = field => rolls.reduce((n, r) => n + Number(r[field]), 0);
    const totals = Object.fromEntries(['doubleRoom', 'oceanContact', 'blocked', 'starts', 'fresh', 'multipleOptions',
      'minor', 'atGate', 'minerals', 'onHills', 'remote', 'remoteLate'].map(k => [k, sum(k)]));
    const summary = { version, scenario, prefix, completed: rolls.length, failures, groups,
      models: new Set(rolls.map(r => r.model)).size, spreadOver25: rolls.filter(r => r.spread > 25).length,
      meanSpread: rolls.length ? Number((sum('spread') / rolls.length).toFixed(2)) : null, ...totals };
    console.log(JSON.stringify(process.env.DETAIL ? { ...summary, rolls } : summary));
    if (failures.length) process.exitCode = 1;
  }
}
