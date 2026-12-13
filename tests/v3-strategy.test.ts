import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoMap, type Civ5Map } from '../lib/civ5-map.ts';
import { adjacency, components } from '../lib/v3/spatial.ts';
import { climateRegions } from '../lib/v3/regions.ts';

function fixture(width = 36, height = 24): Civ5Map {
  return { ...createDemoMap(), width, height, wraps: false, startLocations: [], cities: [], structure: undefined,
    terrains: ['TERRAIN_OCEAN','TERRAIN_COAST','TERRAIN_GRASS','TERRAIN_PLAINS','TERRAIN_DESERT','TERRAIN_TUNDRA','TERRAIN_SNOW'],
    features: ['FEATURE_FOREST','FEATURE_JUNGLE','FEATURE_MARSH','FEATURE_ICE','FEATURE_OASIS'],
    tiles: Array.from({length: width * height}, () => ({ terrain: 2, elevation: 0, feature: 255, resource: 255, resourceAmount: 0, wonder: 255, river: 0, continent: 1 })) };
}

test('Climate regions are contiguous, seeded and bounded by actual shorelines', () => {
  const m = fixture(), g = adjacency(m);
  m.tiles.forEach((t, i) => { if (i % m.width === 15) t.terrain = 1; if (i % m.width === 25) t.elevation = 2; });
  const build = (seed: number, contrast: number) => climateRegions(m,g,seed,g.map(()=>.5),g.map(()=>.5),contrast);
  const a = build(91, 1.6), b = build(91, .18);
  assert.deepEqual(build(91, 1.6), a);
  assert.notDeepEqual(build(67, 1.6).owner, a.owner);
  assert.deepEqual(a.owner, b.owner);
  assert.ok(a.provinces.length >= 3);
  for (const [id, province] of a.provinces.entries()) {
    const members = components(g, i => a.owner[i] === id);
    assert.equal(members.length, 1);
    assert.equal(members[0].length, province.area);
    assert.equal(members[0].some(i => m.tiles[i].terrain < 2), false);
  }
  const variation = (r: typeof a) => r.provinces.reduce((sum, p) => sum + Math.abs(p.moisture - .5), 0);
  assert.ok(variation(a) > variation(b) * 3);
});

test('Contact distinguishes land neighbours, coast, deep water and blocked seas, including wrap', async () => {
  const { contactNetwork } = await import('../lib/v3/contact.ts');
  const m = fixture(36, 10);
  m.startLocations = [2, 8, 15, 24, 32].map((x, player) => ({ x, y:4, player, team:player, playable:true, cityState:false, civilization:'', leader:'' }));
  for (const [i,t] of m.tiles.entries()) {
    const x = i % m.width;
    if (x === 11 || x === 28) t.terrain = 1;
    if (x === 20) t.terrain = 0;
    if (x === 28) t.feature = 3;
  }
  const a = contactNetwork(m);
  assert.deepEqual(a.groups,[2,1,1,1]);
  assert.deepEqual(a.openings[0],{land:1,coast:1,ocean:1,unreachable:1});
  assert.equal(a.openings[4].unreachable,4);
  m.wraps = true;
  assert.deepEqual(contactNetwork(m).groups,[3,1,1]);
  m.startLocations = [];
  assert.deepEqual(contactNetwork(m),{groups:[],openings:[]});
});

test('Starts follow a viable grouping while protecting the same coastline and opening budget', async () => {
  const { placeV3Starts } = await import('../lib/v3/balance.ts');
  const { contactNetwork } = await import('../lib/v3/contact.ts');
  const { normalizeV3Request } = await import('../lib/v3/request.ts');
  const { compileV3Plan } = await import('../lib/v3/plan.ts');
  const map = fixture(56,36);
  map.tiles.forEach((t,i) => { if ([26,27,28].includes(i % 56)) t.terrain = 0; });
  const request = normalizeV3Request({mode:'STANDARD', generationStyle:'STRATEGIC', parameters:{size:'TINY'}},'contact-patterns');
  const plan = compileV3Plan(request);
  for (const [contact, target] of [['BLOCS',[2,2]], ['FRONTIER',[3,1]], ['SHARED',[4]]] as const) {
    const result = placeV3Starts(map,request,{...plan,contact});
    assert.deepEqual(contactNetwork(result).groups,target);
    assert.equal(result.tiles,map.tiles);
    assert.equal(result.startLocations.length,8);
  }
});

test('Expansion assessment sees separate viable districts and the stage at which they open', async () => {
  const { strategicAssessment, expansionSites } = await import('../lib/v3/opportunities.ts');
  const { routesFromStarts } = await import('../lib/v3/contact.ts');
  const { distance } = await import('../lib/v3/spatial.ts');
  const map = fixture(36,16);
  map.startLocations = [2, 12].map((x, player) => ({x, y:7, player, team:player, playable:true, cityState:false, civilization:'',leader:''}));
  map.tiles.forEach((t,i) => {
    if (i % 36 === 16) t.terrain = 1;
    if (i % 36 === 25) t.terrain = 0;
  });
  const before = structuredClone(map);
  const routes = routesFromStarts(map);
  assert.equal(routes.access[7*36+20],1);
  assert.equal(routes.access[7*36+29],2);
  const report = strategicAssessment(map);
  assert.ok(report.destinations.some(s=>s.unoccupied && s.access==='ocean'));
  assert.ok(report.destinations.some(s=>s.contested));
  assert.ok(report.openings[1].alternatives.some(s=>s.access==='coast'));
  assert.ok(report.openings[1].alternatives.some(s=>s.access==='ocean'));
  assert.ok(report.openings.every(o=>o.nearestLandRival===10));
  assert.ok(report.destinations.every((s,i)=>report.destinations.slice(0,i).every(t=>distance(map,s.index,t.index)>=5)));
  assert.deepEqual(map,before);
  const index = report.destinations.find(s => s.unoccupied && s.access === 'ocean')!.index;
  map.cities = [{ id: 0, name: 'Colony', owner: 0, population: 2, x: index % map.width,
    y: Math.floor(index / map.width), recordValid: true, duplicate: false }];
  const edited = expansionSites(map);
  assert.ok(edited.sites.every(s => distance(map, index, s.index) >= 4));
  assert.ok(edited.sites.filter(s => s.access === 'ocean').every(s => !s.unoccupied));
});

test('District placement conserves the inventory, keeps offshore deposits at sea and protects openings', async () => {
  const { distributeResources } = await import('../lib/v3/ecology.ts');
  const { openingAreas } = await import('../lib/v3/openings.ts');
  const { normalizeV3Request } = await import('../lib/v3/request.ts');
  const { compileV3Plan } = await import('../lib/v3/plan.ts');
  const map = fixture();
  map.resources = ['RESOURCE_WHEAT','RESOURCE_GOLD','RESOURCE_IRON','RESOURCE_HORSE','RESOURCE_FISH','RESOURCE_OIL'];
  map.startLocations = [3,29].map((x,player)=>({x,y:7,player,team:player,playable:true,cityState:false,civilization:'',leader:''}));
  map.tiles.forEach((t,i)=>{
    const x = i % map.width;
    if (i < 4*map.width) t.terrain = i < 3*map.width ? 0 : 1;
    else if (x > 13 && x < 24) t.elevation = 1;
    if (i % 19 === 0) { t.resource = t.terrain < 2 ? 4 + i % 2 : 1 + i % 3; t.resourceAmount = 1 + i % 4; }
  });
  const request = normalizeV3Request({mode:'STANDARD', generationStyle:'STRATEGIC'},'habitat');
  assert.ok(request.mode === 'STANDARD');
  const before = structuredClone(map);
  const inventory = (m:Civ5Map) => m.tiles.filter(t=>t.resource!==255).map(t=>[t.resource,t.resourceAmount,t.terrain<2]).sort();
  assert.ok(distributeResources(map,compileV3Plan(request),request.parameters)>0);
  assert.deepEqual(inventory(map),inventory(before));
  for (const i of openingAreas(map).flat()) assert.deepEqual(map.tiles[i],before.tiles[i]);
  const hills = map.tiles.filter(t=>[1,2].includes(t.resource));
  assert.ok(hills.filter(t=>t.elevation===1).length > hills.length / 2);
});

test('Nearby sites give way to comparable districts across the map, including at the seam', async () => {
  const { selectDestinations } = await import('../lib/v3/opportunities.ts');
  const map = fixture(64, 32);
  map.wraps = true;
  const sites = ([1, 59, 24] as const).map((x, i) => ({
    index: x + 10 * map.width, kind: i === 0 ? 'crossing' as const : 'valley' as const,
    contested: false, unoccupied: false, access: 'land' as const, deposits: 2, value: 20 - i,
  }));
  assert.deepEqual(selectDestinations(map, sites, 2), [sites[0], sites[2]]);
  assert.deepEqual(selectDestinations(map, sites, 0), []);
});

test('Balanced ranking accounts for wide differences in room to expand', async () => {
  const { candidatePenalty } = await import('../lib/v3/assessment.ts');
  const { generateV3 } = await import('../lib/v3/generate.ts');
  const { provenance: { assessment, plan } } = generateV3({ mode: 'STANDARD', generationStyle: 'STRATEGIC', parameters: { size: 'TINY' } }, 'room');
  const equal = { ...assessment, starts: assessment.starts.map(s => ({ ...s, expansionLand: 60 })) };
  const blocked = structuredClone(equal);
  blocked.starts[0].expansionLand = 28;
  assert.ok(candidatePenalty(blocked, plan) > candidatePenalty(equal, plan));
  const uneven = { ...plan, asymmetric: true };
  assert.equal(candidatePenalty(blocked, uneven), candidatePenalty(equal, uneven));
});

test('A contact preference can yield to a better shore on a crowded archipelago', async () => {
  const { generateV3 } = await import('../lib/v3/generate.ts');
  for (const seed of ['comparison-2', 'comparison-4']) {
    const { provenance: { assessment, plan } } = generateV3({ mode: 'STANDARD', generationStyle: 'STRATEGIC', parameters: {
      size: 'TINY', water: 'HIGH', isolation: 'HIGH', regionalVariety: 'DRAMATIC',
    } }, seed);
    assert.equal(plan.contact, 'BLOCS');
    assert.ok(assessment.scoreSpread <= 25);
    const room = assessment.starts.map(s => s.expansionLand);
    assert.ok(Math.max(...room) < 2 * Math.min(...room));
    assert.ok(assessment.strategy.groups.length >= 2);
    assert.ok(assessment.starts.every(s => s.earlyStrategicUnits === 4 && s.luxury === 1));
  }
});

test('An empty island can attract a late resource beyond a shared overland frontier', async () => {
  const { distributeResources } = await import('../lib/v3/ecology.ts');
  const { normalizeV3Request } = await import('../lib/v3/request.ts');
  const { compileV3Plan } = await import('../lib/v3/plan.ts');
  const map = fixture(40, 20);
  map.resources = ['RESOURCE_COAL'];
  map.startLocations = [4, 35].map((x, player) => ({ x, y: 4, player, team: player, playable: true, cityState: false, civilization: '', leader: '' }));
  map.tiles.forEach((t, i) => {
    const x = i % 40, y = Math.floor(i / 40);
    if (y >= 10) {
      if (y >= 13 && x >= 15 && x <= 24) t.elevation = 1;
      else t.terrain = 0;
    } else if (y === 5 && x >= 15 && x <= 24) {
      t.resource = 0;
      t.resourceAmount = 4;
    }
  });
  const request = normalizeV3Request({ mode: 'STANDARD', generationStyle: 'STRATEGIC', parameters: { competition: 'INTENSE' } }, 'overseas');
  assert.ok(request.mode === 'STANDARD');
  distributeResources(map, compileV3Plan(request), request.parameters);
  const coal = map.tiles.filter(t => t.resource === 0);
  assert.equal(coal.length, 10);
  assert.ok(coal.some(t => t.elevation === 1));
  assert.ok(coal.some(t => t.elevation === 0));
  assert.ok(coal.every(t => t.terrain === 2 && t.resourceAmount === 4));
});

test('Standard can change the foundation to realise a split while preserving the request', async () => {
  const { generateV3 } = await import('../lib/v3/generate.ts');
  const { normalizeV3Request } = await import('../lib/v3/request.ts');
  const { compileV3Plan } = await import('../lib/v3/plan.ts');
  const request = normalizeV3Request({ mode: 'STANDARD', generationStyle: 'STRATEGIC' }, 'field-check-2');
  const initial = compileV3Plan(request);
  const { provenance, map } = generateV3(request);
  assert.equal(initial.contact, 'FRONTIER');
  assert.ok(provenance.candidate > 1);
  assert.notEqual(initial.recipe.mapType, provenance.plan.recipe.mapType);
  assert.equal(map.recipe?.mapType, provenance.plan.recipe.mapType);
  assert.deepEqual(provenance.request, request);
  assert.deepEqual(provenance.assessment.strategy.groups, [3, 1]);
  assert.equal(provenance.assessment.coastlines.accepted, true);
});
