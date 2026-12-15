import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeCiv5Map, parseCiv5Map, updateCiv5Map, type Civ5Map } from '../lib/civ5-map.ts';
import { featurePlacementVerdict, resourcePlacementVerdict } from '../lib/civ5-rules.ts';
import { refineLocal, refineGlobal, type GlobalRefinement } from '../lib/v3/refine.ts';
import { refineGeometry as geometry } from '../lib/v3/refine-selection.ts';

function fixture(): Civ5Map {
  return { name: 'Refine fixture', description: 'Keep metadata', width: 8, height: 8, players: 2, wraps: false, version: 12, worldSize: 'STANDARD', source: 'generated',
    terrains: ['TERRAIN_OCEAN','TERRAIN_COAST','TERRAIN_GRASS','TERRAIN_PLAINS','TERRAIN_DESERT','TERRAIN_TUNDRA','TERRAIN_SNOW'],
    features: ['FEATURE_FOREST','FEATURE_JUNGLE','FEATURE_MARSH','FEATURE_ICE','FEATURE_OASIS'], resources: ['RESOURCE_WHEAT','RESOURCE_IRON','RESOURCE_FISH','RESOURCE_GOLD'], wonders: ['FEATURE_MT_FUJI'],
    tiles: Array.from({length:64},()=>({terrain:2,elevation:0,feature:255,river:0,resource:255,resourceAmount:0,wonder:255,continent:1})),
    startLocations: [{x:1,y:1,player:0,cityState:false,playable:true,team:0,civilization:'',leader:''},{x:6,y:6,player:1,cityState:false,playable:true,team:1,civilization:'',leader:''}] };
}
const defaults: GlobalRefinement = {climate:'unchanged',relief:'unchanged',vegetation:'unchanged',resources:'unchanged',strength:'moderate'};
const deposits = (map:Civ5Map) => map.tiles.filter(t=>t.resource!==255).map(t=>`${map.resources[t.resource]}:${t.resourceAmount}`).sort();

test('Hex hit testing agrees with all drawn centres, sloping boundaries and empty canvas',()=>{
  const map=fixture();for(let i=0;i<64;i++)assert.equal(geometry.tileAtPoint(map,geometry.point(map,i)),i);
  const p=geometry.point(map,27);assert.equal(geometry.tileAtPoint(map,{x:p.x+8,y:p.y+4}),27);assert.notEqual(geometry.tileAtPoint(map,{x:p.x+8,y:p.y+7}),27);
  assert.equal(geometry.tileAtPoint(map,{x:-20,y:-20}),null);assert.equal(geometry.tileAtPoint(map,{x:NaN,y:0}),null);
});
test('Geographic selection follows current terrain, feature and relief connectivity across wrapping',()=>{
  const map=fixture();for(const t of map.tiles)t.terrain=0;map.tiles[24].terrain=2;map.tiles[31].terrain=2;
  assert.deepEqual(geometry.connected(map,24,'landmass'),[24]);map.wraps=true;assert.equal(geometry.connected(map,24,'landmass').length,2);
  map.tiles[24].feature=0;map.tiles[31].feature=1;assert.equal(geometry.connected(map,24,'woodland').length,2);
  map.tiles[31].terrain=3;assert.deepEqual(geometry.connected(map,24,'terrain'),[24]);map.tiles[24].elevation=2;assert.deepEqual(geometry.connected(map,24,'highlands'),[24]);assert.equal(geometry.connected(map,24,'water').length,0);
});
test('Click or drag follows visible region boundaries and drag works from any corner', () => {
  const map = fixture();
  for (const tile of map.tiles) tile.terrain = 0;
  for (let i = 24; i < 32; i++) map.tiles[i].terrain = 2;
  map.tiles[25].feature = map.tiles[26].feature = 0;
  map.tiles[27].feature = 1;
  map.tiles[28].elevation = 1;
  map.tiles[29].elevation = 2;
  map.tiles[23].terrain = 1;
  assert.deepEqual(geometry.automaticRegion(map, 24), { kind:'Terrain region', cells:[24] });
  assert.deepEqual(geometry.automaticRegion(map, 25), { kind:'Woodland', cells:[25,26] });
  assert.deepEqual(geometry.automaticRegion(map, 28), { kind:'Highlands', cells:[28,29] });
  assert.deepEqual(geometry.automaticRegion(map, 23), { kind:'Water body', cells:[23] });
  assert.deepEqual(geometry.automaticRegion(map, -1).cells, []);
  map.wraps = true;
  assert.deepEqual(geometry.automaticRegion(map, 24).cells, [24,31,30]);
  for (const [a,b] of [[11,21],[21,11],[13,19],[19,13]]) {
    assert.deepEqual(geometry.rectangle(map,a,b), [11,12,13,19,20,21]);
  }
  assert.deepEqual(geometry.rectangle(map,24,31), [24,25,26,27,28,29,30,31]);
  assert.deepEqual(geometry.rectangle(map,0,64), []);
});

test('Custom boundaries select enclosed tile centres and reject incomplete or invalid shapes',()=>{
  const map=fixture(),p=geometry.point(map,27),shape=[{x:p.x-1,y:p.y-1},{x:p.x+1,y:p.y-1},{x:p.x+1,y:p.y+1},{x:p.x-1,y:p.y+1}];
  assert.deepEqual(geometry.polygon(map,shape),[27]);assert.deepEqual(geometry.polygon(map,[...shape].reverse()),[27]);assert.deepEqual(geometry.polygon(map,shape.slice(0,2)),[]);assert.deepEqual(geometry.polygon(map,[{x:NaN,y:0},...shape]),[]);
});
test('Local edits require a valid explicit scope and never change the accepted source or other tiles',()=>{
  const map=fixture(),before=structuredClone(map);assert.throws(()=>refineLocal(map,'woodland',[]),/Select/);assert.throws(()=>refineLocal(map,'woodland',[99]),/another map/);
  const edit=refineLocal(map,'woodland',[27,27],'light');assert.deepEqual(edit.changed,[27]);assert.equal(edit.map.tiles[27].feature,0);assert.deepEqual(map,before);
  for(let i=0;i<64;i++)if(i!==27)assert.deepEqual(edit.map.tiles[i],map.tiles[i]);
});
test('Local operations preserve supported placement rules and natural wonders',()=>{
  const map=fixture();map.tiles[0].terrain=0;map.tiles[1].terrain=4;map.tiles[2].terrain=6;map.tiles[3].elevation=2;map.tiles[4].wonder=0;
  const forest=refineLocal(map,'woodland',[0,1,2,3,4,5],'strong');assert.deepEqual(forest.changed,[5]);
  map.tiles[6].terrain=4;const oasis=refineLocal(map,'oasis',[5,6],'strong');assert.deepEqual(oasis.changed,[6]);
  map.tiles[7].feature=2;assert.equal(refineLocal(map,'drain',[7],'strong').map.tiles[7].feature,255);
  assert.equal(refineLocal(map,'pass',[3],'strong').map.tiles[3].elevation,1);assert.deepEqual(forest.map.tiles[4],map.tiles[4]);
});
test('Redistribution preserves deposit types and quantities within the selection, including impossible moves',()=>{
  const map=fixture();map.tiles[20].resource=1;map.tiles[20].resourceAmount=4;map.tiles[50].resource=3;map.tiles[50].resourceAmount=1;
  assert.deepEqual(refineLocal(map,'redistribute',[20,21],'strong').changed,[]);
  const edit=refineLocal(map,'redistribute',[20,19],'strong');assert.equal(edit.movedResources,1);assert.equal(edit.removedResources,0);assert.deepEqual(deposits(edit.map),deposits(map));assert.deepEqual(edit.map.tiles[50],map.tiles[50]);
  map.tiles[20].terrain=0;map.tiles[20].resource=2;const impossible=refineLocal(map,'redistribute',[20,21],'strong');assert.deepEqual(impossible.changed,[]);assert.deepEqual(deposits(impossible.map),deposits(map));
});
test('Global climate adjusts existing biomes and reports newly incompatible feature removals',()=>{
  const map=fixture();for(const tile of map.tiles){tile.terrain=5;tile.feature=0;}map.tiles[0].terrain=0;map.tiles[0].feature=3;map.tiles[1].wonder=0;map.tiles[4].river=9;
  const edit=refineGlobal(map,{...defaults,climate:'cooler',strength:'strong'});assert.equal(edit.map.tiles[2].terrain,6);assert.equal(edit.map.tiles[2].feature,255);assert.equal(edit.removedFeatures,62);
  assert.deepEqual(edit.map.tiles[0],map.tiles[0]);assert.deepEqual(edit.map.tiles[1],map.tiles[1]);assert.equal(edit.map.tiles[4].river,9);assert.deepEqual(edit.map.startLocations,map.startLocations);
});
test('Global roughness preserves incompatible content instead of creating illegal hill placements',()=>{
  const map=fixture();map.tiles[2].resource=0;map.tiles[2].resourceAmount=1;map.tiles[3].feature=2;
  const edit=refineGlobal(map,{...defaults,relief:'rugged',strength:'strong'});assert.equal(edit.map.tiles[1].elevation,1);assert.equal(edit.map.tiles[2].elevation,0);assert.equal(edit.map.tiles[3].elevation,0);
  assert.ok(edit.map.tiles.every(t=>featurePlacementVerdict(edit.map,t).valid&&resourcePlacementVerdict(edit.map,t).valid));
});
test('Climate adjusts sea ice at existing cold margins without freezing resource deposits',()=>{
  const map=fixture();map.tiles[27].terrain=1;map.tiles[27].feature=3;map.tiles[28].terrain=1;map.tiles[26].terrain=1;map.tiles[26].resource=2;map.tiles[26].resourceAmount=1;
  const cooler=refineGlobal(map,{...defaults,climate:'cooler',strength:'strong'});
  assert.equal(cooler.map.tiles[28].feature,3);assert.equal(cooler.map.tiles[26].feature,255);
  const warmer=refineGlobal(cooler.map,{...defaults,climate:'warmer',strength:'strong'});
  assert.equal(warmer.map.tiles[27].feature,255);assert.equal(warmer.map.tiles[28].feature,255);
  assert.deepEqual(warmer.map.tiles.map(t=>t.terrain<2),map.tiles.map(t=>t.terrain<2));
});
test('Global density is directional, deterministic and preserves old unrelated errors',()=>{
  const map=fixture();map.tiles[0].terrain=0;map.tiles[0].feature=0;
  const light=refineGlobal(map,{...defaults,vegetation:'denser',strength:'light'}),strong=refineGlobal(map,{...defaults,vegetation:'denser',strength:'strong'});
  assert.ok(strong.changed.length>light.changed.length);assert.deepEqual(strong,refineGlobal(map,{...defaults,vegetation:'denser',strength:'strong'}));assert.deepEqual(strong.map.tiles[0],map.tiles[0]);
  const thinner=refineGlobal(strong.map,{...defaults,vegetation:'sparser'});assert.ok(thinner.removedFeatures>0);
});
test('Global More/Fewer resources and relocation retain legality and honest totals',()=>{
  const map=fixture();for(let i=10;i<18;i++){map.tiles[i].resource=i%2?1:3;map.tiles[i].resourceAmount=i%2?3:1;}
  const more=refineGlobal(map,{...defaults,resources:'more'}),fewer=refineGlobal(map,{...defaults,resources:'fewer'}),moved=refineGlobal(map,{...defaults,resources:'redistribute',strength:'strong'});
  assert.equal(deposits(more.map).length,deposits(map).length+more.addedResources);assert.ok(more.addedResources>0);
  assert.equal(deposits(fewer.map).length,deposits(map).length-fewer.removedResources);assert.ok(fewer.removedResources>0);
  assert.deepEqual(deposits(moved.map),deposits(map));assert.ok(moved.movedResources>0);assert.ok(more.map.tiles.every(t=>resourcePlacementVerdict(more.map,t).valid));
});
test('Refinement preserves metadata, geometry and imported map round trips',()=>{
  const map=fixture(),before=structuredClone(map),original=serializeCiv5Map(map),parsed=parseCiv5Map(original,map.name);
  assert.deepEqual(refineGlobal(map,defaults).changed,[]);
  const edited=refineLocal(parsed,'woodland',[27],'strong'),bytes=updateCiv5Map(original,edited.map),roundTrip=parseCiv5Map(bytes,map.name);
  assert.deepEqual(roundTrip.tiles,edited.map.tiles);assert.deepEqual(map,before);assert.deepEqual(serializeCiv5Map(map),original);assert.equal(edited.map.width,parsed.width);assert.equal(edited.map.height,parsed.height);assert.equal(edited.map.description,parsed.description);
});

test('An impassable wall eliminates overland competition for distant deposits', async () => {
  const { frontierAccess } = await import('../lib/v3/openings.ts');
  const map = fixture();
  assert.ok(frontierAccess(map)[27] > .7);
  for (let i = 4; i < 64; i += 8) map.tiles[i].elevation = 2;
  assert.equal(frontierAccess(map)[27], 0);
});

test('Open a pass cuts the minimum selected peaks, respects locks and proves a connection', async () => {
  const { protectTiles, emptyProtectionState } = await import('../lib/map-protection.ts');
  const { adjacency, reachable } = await import('../lib/v3/spatial.ts');
  const map = fixture();
  for (let i = 3; i < 64; i += 8) map.tiles[i].elevation = map.tiles[i + 1].elevation = 2;
  const ridge = geometry.connected(map, 27, 'range');
  assert.equal(ridge.length, 16);
  const graph = adjacency(map);
  assert.ok(!reachable(map, graph, 9, 64).includes(54));
  const mask = protectTiles(emptyProtectionState(), 8, 8, [27], ['ELEVATION']).tileMask;
  assert.deepEqual(refineLocal(map, 'crossing', [27,28], 'strong', mask).changed, []);
  const opened = refineLocal(map, 'crossing', ridge, 'moderate', mask);
  assert.equal(opened.changed.length, 2);
  assert.ok(opened.changed.every(i => ridge.includes(i) && i !== 27));
  assert.ok(reachable(opened.map, graph, 9, 64).includes(54));
  assert.ok(!reachable(map, graph, 9, 64).includes(54));
  assert.deepEqual(refineLocal(opened.map, 'crossing', ridge).changed, []);
  assert.deepEqual(refineLocal({ ...map, wraps: true }, 'crossing', ridge).changed, []);
});

test('Regeneration uses the existing coast and changes only the requested regional channel', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const map = fixture();
  map.tiles[20].terrain = 1;
  map.tiles[19].elevation = 2;
  map.tiles[24].resource = 1;
  map.tiles[24].resourceAmount = 2;
  map.tiles[31].terrain = 4;
  map.tiles[31].feature = 4;
  const selection = Array.from({ length: 42 }, (_, i) => i);
  for (const action of ['biome','cover'] as const) {
    const edit = refineLocal(map, action, selection, 'strong');
    assert.ok(edit.changed.length);
    assert.deepEqual(edit, regenerateArea(map, selection, action, 'strong', 1));
    assert.notDeepEqual(edit.changed, refineLocal(map, action, selection, 'strong', undefined, 7).changed);
    const key = action === 'biome' ? 'terrain' : 'feature';
    map.tiles.forEach((t, i) => {
      const next = edit.map.tiles[i];
      if (!selection.includes(i) || i === 20 || i === 31) assert.deepEqual(t, next);
      assert.deepEqual(t, { ...next, [key]: t[key] });
    });
  }
});

test('River selection and flow repair follow edge vertices and preserve unrelated systems', async () => {
  const { generateV3 } = await import('../lib/v3/generate.ts');
  const { reconstructCiv5RiverEdgeSystems, riverFlowBit } = await import('../lib/rivers.ts');
  const { map } = generateV3({ mode: 'STANDARD', parameters: { size: 'TINY' } }, 'review-drainage-0');
  const [river] = reconstructCiv5RiverEdgeSystems(map);
  const { owner, bit } = river.edges[0];
  const region = geometry.connected(map, owner, 'river');
  assert.ok(river.tileIndices.every(i => region.includes(i)));
  const broken = structuredClone(map);
  broken.tiles[owner].river ^= riverFlowBit(bit);
  assert.deepEqual(refineLocal(broken, 'flow', [owner]).changed, []);
  const edit = refineLocal(broken, 'flow', region);
  assert.deepEqual(edit.changed, [owner]);
  assert.deepEqual(edit.map, map);
  assert.deepEqual(refineLocal(map, 'flow', region).changed, []);
});

test('Landscape regeneration varies the selected land and sea without rewriting occupied tiles or the accepted map', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const map = fixture();
  map.cities = [{ id: 0, name: 'Harbour', x: 2, y: 1, owner: 0, population: 3, recordValid: true, duplicate: false }];
  map.tiles[11].wonder = 0;
  map.tiles[12].route = 'ROUTE_ROAD';
  map.tiles[13].improvement = 'IMPROVEMENT_FARM';
  map.tiles[18].river = 9;
  Object.assign(map.tiles[19], { resource: 0, resourceAmount: 1 });
  for (let i = 24; i < 40; i++) map.tiles[i].terrain = 0;
  Object.assign(map.tiles[30], { resource: 2, resourceAmount: 1 });
  for (let i = 40; i < 48; i++) Object.assign(map.tiles[i], { terrain: 3, elevation: 1, feature: 0 });
  const scope = Array.from({ length: 48 }, (_, i) => i + 8);
  const original = structuredClone(map);
  const edit = regenerateArea(map, scope, 'landscape', 'strong', 1);
  assert.deepEqual(edit, regenerateArea(map, scope, 'landscape', 'strong', 1));
  assert.deepEqual(edit, regenerateArea(map, [...scope, 27].reverse(), 'landscape', 'strong', 1));
  const light = regenerateArea(map, scope, 'landscape', 'light', 1);
  assert.ok(light.changed.length > 0 && light.changed.length < edit.changed.length);
  assert.notDeepEqual(edit.map.tiles, regenerateArea(map, scope, 'landscape', 'strong', 2).map.tiles);
  assert.deepEqual(map, original);
  assert.deepEqual({ ...edit.map, tiles: map.tiles }, original);
  const actual: number[] = [];
  map.tiles.forEach((tile, i) => {
    const next = edit.map.tiles[i];
    if (!scope.includes(i) || [9, 10, 11, 12, 13, 19, 30, 54].includes(i)) assert.deepEqual(next, tile);
    if (tile.river) assert.equal(next.elevation, tile.elevation);
    assert.equal(next.terrain < 2, tile.terrain < 2);
    assert.deepEqual({ ...next, terrain: tile.terrain, elevation: tile.elevation, feature: tile.feature }, tile);
    assert.ok(featurePlacementVerdict(edit.map, next).valid && resourcePlacementVerdict(edit.map, next).valid);
    if (next.terrain !== tile.terrain || next.elevation !== tile.elevation || next.feature !== tile.feature) actual.push(i);
  });
  assert.deepEqual([...edit.changed].sort((a, b) => a - b), actual);
  assert.equal(edit.removedFeatures, actual.filter(i => map.tiles[i].feature !== 255 && edit.map.tiles[i].feature === 255).length);
  assert.ok(actual.some(i => map.tiles[i].terrain < 2));
  for (const key of ['terrain', 'elevation', 'feature'] as const) {
    assert.ok(actual.some(i => map.tiles[i].terrain >= 2 && map.tiles[i][key] !== edit.map.tiles[i][key]), key);
  }
});

test('Relief regeneration changes only elevation and honours a mask on otherwise eligible tiles', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const { emptyProtectionState, protectTiles } = await import('../lib/map-protection.ts');
  const map = fixture();
  map.tiles[20].terrain = 1;
  const scope = Array.from({ length: 48 }, (_, i) => i);
  const baseline = regenerateArea(map, scope, 'relief', 'strong', 3);
  assert.ok(baseline.changed.length > 1);
  const locked = baseline.changed[0];
  const mask = protectTiles(emptyProtectionState(), map.width, map.height, [locked], ['ELEVATION']).tileMask;
  assert.deepEqual(regenerateArea(map, [locked], 'relief', 'strong', 3, mask).changed, []);
  const single = regenerateArea(map, [locked, locked], 'relief', 'strong', 3);
  assert.deepEqual(single.changed, [locked]);
  assert.notEqual(single.map.tiles[locked].elevation, regenerateArea(map, [locked], 'relief', 'strong', 4).map.tiles[locked].elevation);
  const edit = regenerateArea(map, scope, 'relief', 'strong', 3, mask);
  assert.ok(edit.changed.length > 0);
  assert.ok(edit.skipped > 0);
  map.tiles.forEach((tile, i) => {
    const next = edit.map.tiles[i];
    if (!scope.includes(i) || i === locked || i === 20) assert.deepEqual(next, tile);
    assert.equal(edit.changed.includes(i), next.elevation !== tile.elevation);
    assert.deepEqual({ ...next, elevation: tile.elevation }, tile);
  });
});

test('Water regeneration varies depth and ice only on selected water and survives a Civ5Map round trip', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const map = fixture();
  for (let i = 16; i < 48; i++) Object.assign(map.tiles[i], { terrain: 0, feature: 3 });
  const original = serializeCiv5Map(map);
  const imported = parseCiv5Map(original, map.name);
  const scope = Array.from({ length: 34 }, (_, i) => i + 8);
  const edit = regenerateArea(imported, scope, 'water', 'strong', 2);
  assert.ok(edit.changed.some(i => edit.map.tiles[i].terrain === 1));
  assert.ok(edit.changed.some(i => edit.map.tiles[i].feature === 255));
  imported.tiles.forEach((tile, i) => {
    const next = edit.map.tiles[i];
    if (!scope.includes(i) || tile.terrain >= 2) assert.deepEqual(next, tile);
    else {
      assert.ok(next.terrain < 2 && [3, 255].includes(next.feature));
      assert.deepEqual({ ...next, terrain: tile.terrain, feature: tile.feature }, tile);
    }
  });
  const restored = parseCiv5Map(updateCiv5Map(original, edit.map), map.name);
  assert.deepEqual(restored.tiles, edit.map.tiles);
  assert.equal(restored.description, imported.description);
});

test('Area regeneration rejects invalid scopes and foreign masks without falling back to the whole map', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const { emptyProtectionState, protectTiles } = await import('../lib/map-protection.ts');
  const map = fixture(), before = structuredClone(map);
  for (const scope of [[], [4, -1], [4, 64], [4, 1.5]]) {
    assert.throws(() => regenerateArea(map, scope, 'landscape', 'moderate', 1), /select|map/i);
  }
  const foreign = protectTiles(emptyProtectionState(), 7, 8, [4], ['CLIMATE']).tileMask;
  assert.throws(() => regenerateArea(map, [4], 'landscape', 'moderate', 1, foreign), /mask|map/i);
  assert.throws(() => regenerateArea(map, [4], 'landscape', 'moderate', NaN), /variation/i);
  const ineligible = regenerateArea(map, [4, 4], 'water', 'strong', 1);
  assert.deepEqual(ineligible.changed, []);
  assert.equal(ineligible.skipped, 1);
  assert.match(ineligible.effect ?? '', /water/i);
  assert.deepEqual(map, before);
});

test('Direct terrain and relief edits are scoped, respect definitions and report vegetation removals', async () => {
  const { emptyProtectionState, protectTiles } = await import('../lib/map-protection.ts');
  const map = fixture();
  map.terrains.reverse();
  for (const tile of map.tiles) tile.terrain = map.terrains.indexOf('TERRAIN_GRASS');
  map.tiles[10].terrain = map.terrains.indexOf('TERRAIN_OCEAN');
  for (const i of [8, 11]) map.tiles[i].feature = 0;
  map.tiles[12].resource = 0;
  map.tiles[12].resourceAmount = 1;
  map.tiles[13].route = 'ROUTE_ROAD';
  map.tiles[14].wonder = 0;
  const mask = protectTiles(emptyProtectionState(), 8, 8, [11], ['FEATURES']).tileMask;
  const original = structuredClone(map);
  const scope = [8,9,10,11,12,13,14,15,15];
  const edit = refineLocal(map, 'desert', scope, 'strong', mask);
  assert.deepEqual(edit.changed, [8,12,15]);
  assert.equal(edit.removedFeatures, 1);
  assert.equal(edit.removedResources, 0);
  const hills = refineLocal(map, 'hills', scope, 'strong');
  assert.deepEqual(hills.changed, [8,11,15]);
  const mountains = refineLocal(map, 'mountains', scope, 'strong');
  assert.equal(mountains.removedFeatures, 2);
  assert.equal(mountains.map.tiles[12].elevation, 0);
  assert.deepEqual(refineLocal(mountains.map, 'flat', scope, 'strong').map.tiles[15], map.tiles[15]);
  map.tiles.forEach((before, i) => {
    assert.deepEqual(edit.map.tiles[i], [8,12,15].includes(i) ?
      { ...before, terrain: map.terrains.indexOf('TERRAIN_DESERT'), feature: 255 } : before);
  });
  assert.deepEqual(map, original);
  for (const key of ['grass','plains','desert','snow','tundra'] as const) {
    const painted = refineLocal(map, key, [15]).map.tiles[15];
    assert.equal(map.terrains[painted.terrain], 'TERRAIN_' + key.toUpperCase());
  }
  assert.throws(() => refineLocal({ ...map, terrains: [] }, 'grass', [0]), /definition/);
});

test('Direct vegetation and water changes keep land and sea separate even with mixed selections', () => {
  const map = fixture();
  map.tiles[1].terrain = 0;
  map.tiles[2].terrain = 4;
  map.tiles[3].elevation = 1;
  map.tiles[4].terrain = 1;
  map.tiles[4].resource = 2;
  const scope = [0, 1, 2, 3, 4];
  assert.deepEqual(refineLocal(map, 'jungle', scope, 'strong').changed, [0,3]);
  assert.deepEqual(refineLocal(map, 'marsh', scope, 'strong').changed, [0]);
  assert.deepEqual(refineLocal(map, 'coast', scope, 'strong').changed, [1]);
  assert.deepEqual(refineLocal(map, 'ocean', scope, 'strong').changed, [4]);
  const frozen = refineLocal(map, 'freeze', scope, 'strong');
  assert.deepEqual(frozen.changed, [1]);
  const thawed = refineLocal(frozen.map, 'thaw', scope, 'strong');
  assert.equal(thawed.removedFeatures, 1);
  assert.deepEqual(thawed.map.tiles, map.tiles);
});

test('Selected deposits use legal unoccupied sites, reroll deterministically and survive export', async () => {
  const { regenerateArea } = await import('../lib/v3/area-regeneration.ts');
  const map = fixture();
  const scope = Array.from({length: 48}, (_, i) => i);
  map.tiles[0].terrain = 1;
  map.tiles[1].elevation = 2;
  map.tiles[2].improvement = 'IMPROVEMENT_FARM';
  map.tiles[3].resource = 0;
  map.tiles[3].resourceAmount = 1;
  assert.throws(() => refineLocal(map, 'deposit:RESOURCE_MISSING', scope), /definition/);
  const fish = refineLocal(map, 'deposit:RESOURCE_FISH', scope, 'strong');
  assert.deepEqual(fish.changed, [0]);
  const iron = refineLocal(map, 'deposit:RESOURCE_IRON', scope, 'light');
  assert.ok(iron.addedResources > 0);
  for (const i of iron.changed) {
    assert.ok(scope.includes(i) && ![0,1,2,3,9].includes(i));
    assert.equal(iron.map.tiles[i].resourceAmount, 2);
    assert.equal(iron.map.tiles[i].resource, 1);
    assert.ok(resourcePlacementVerdict(map, iron.map.tiles[i]).valid);
  }
  const reroll = (v: number) => regenerateArea(iron.map, scope, 'resources', 'strong', v);
  assert.deepEqual(reroll(1), reroll(1));
  assert.notDeepEqual(reroll(1).map.tiles, reroll(2).map.tiles);
  assert.deepEqual(deposits(reroll(2).map), deposits(iron.map));
  const cleared = refineLocal(iron.map, 'removeDeposit', iron.changed, 'strong');
  assert.equal(cleared.removedResources, iron.addedResources);
  assert.deepEqual(cleared.map.tiles, map.tiles);
  const parsed = parseCiv5Map(serializeCiv5Map(iron.map), map.name);
  assert.deepEqual(deposits(parsed), deposits(iron.map));
});

test('Adaptive picks layers from the selected region, honours pinned fields and protects resources by default', async () => {
  const { resolveRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture(), scope = [18, 19, 20, 26, 27, 28, 34, 35, 36];
  const active = (kind: string) => Object.entries(resolveRefinement(map, scope, kind, 'Adaptive'))
    .filter(([, value]) => value === 'Regenerate').map(([key]) => key).sort();
  assert.deepEqual(active('Rectangle'), ['Relief', 'Terrain', 'Vegetation']);
  assert.deepEqual(active('River system'), ['Terrain', 'Vegetation']);
  for (const i of scope) map.tiles[i].elevation = 1;
  assert.deepEqual(active('Rectangle'), ['Relief']);
  for (const i of scope) Object.assign(map.tiles[i], { elevation: 0, feature: 0 });
  assert.deepEqual(active('Custom boundary'), ['Vegetation']);
  const pins = { Relief: 'Hills', Vegetation: 'Keep', Strength: 'Strong' } as const;
  const pinned = resolveRefinement(map, scope, 'Woodland', 'Adaptive', pins);
  assert.deepEqual(pinned, { ...pins, Terrain: 'Keep', Water: 'Keep', Resources: 'Keep' });
  assert.deepEqual(active('Woodland'), ['Vegetation']);
  for (const i of scope) Object.assign(map.tiles[i], { terrain: 0, feature: 255 });
  assert.deepEqual(active('Rectangle'), ['Water']);
  assert.deepEqual(resolveRefinement(map, scope, 'Water body', 'Adaptive', pins), { ...pinned, Water: 'Regenerate' });
  assert.equal(resolveRefinement(map, [27], 'Single tile', 'Adaptive').Strength, 'Strong');
});

test('Adaptive reads neighbouring cover and notices a start across a wrapping seam', async () => {
  const { resolveRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture(), scope = [15, 23, 31, 39, 47];
  map.startLocations = [{...map.startLocations[0], x: 0, y: 3}];
  for (const i of [15,23,31]) map.tiles[i].feature = 0;
  const picks = () => resolveRefinement(map, scope, 'Rectangle', 'Adaptive');
  assert.equal(picks().Terrain, 'Regenerate');
  assert.equal(picks().Strength, 'Strong');
  for (const [i, tile] of map.tiles.entries()) if (!scope.includes(i)) tile.feature = 0;
  assert.equal(picks().Terrain, 'Keep');
  assert.equal(picks().Vegetation, 'Regenerate');
  assert.equal(picks().Strength, 'Moderate');
  map.wraps = true;
  assert.equal(picks().Strength, 'Light');
});

test('Repeated adaptive rolls use one source, report differences from the last result and keep other tiles intact', async () => {
  const { generateV3 } = await import('../lib/v3/generate.ts');
  const { rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const { isDeepStrictEqual } = await import('node:util');
  const { map } = generateV3({ mode: 'STANDARD', parameters: { size: 'TINY' } }, 'world-sample-0');
  const original = structuredClone(map);
  const scope = map.tiles.flatMap((_, i) => i % map.width < Math.floor(map.width * .7) ? [i] : []);
  const selected = new Set(scope);
  const starts = new Set(map.startLocations.map(s => s.y * map.width + s.x));
  const prior: Civ5Map[] = [];
  for (let n = 1; n <= 4; n++) {
    const previous = prior.at(-1) ?? map;
    const roll = rollRefinement(map, scope, 'Rectangle', 'Adaptive', {}, n, previous, prior);
    assert.ok(roll.changed.length > 0);
    assert.deepEqual(roll, rollRefinement(map, [...scope, scope[0]].reverse(), 'Rectangle', 'Adaptive', {}, n, previous, prior));
    for (const earlier of prior) assert.notDeepEqual(roll.map.tiles, earlier.tiles);
    const actual: number[] = [];
    original.tiles.forEach((before, i) => {
      const next = roll.map.tiles[i];
      if (!isDeepStrictEqual(previous.tiles[i], next)) actual.push(i);
      if (!selected.has(i) || starts.has(i) || before.resource !== 255 || before.wonder !== 255) assert.deepEqual(next, before);
      assert.equal(before.terrain < 2, next.terrain < 2);
      assert.equal(before.river, next.river);
      assert.ok(featurePlacementVerdict(roll.map, next).valid && resourcePlacementVerdict(roll.map, next).valid);
    });
    assert.deepEqual([...roll.changed].sort((a,b) => a-b), actual);
    assert.deepEqual({ ...roll.map, tiles: original.tiles }, original);
    prior.push(roll.map);
  }
  assert.deepEqual(map, original);
});

test('Keep rejects conflicting paint and explicit combined edits disclose removals', async () => {
  const { rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture(), scope = [9, 10, 11, 12, 13, 14, 15];
  map.tiles[10].route = 'ROUTE_ROAD';
  map.tiles[11].wonder = 0;
  map.tiles[12].improvement = 'IMPROVEMENT_FARM';
  map.tiles[13].feature = 0;
  Object.assign(map.tiles[14], { resource: 0, resourceAmount: 1 });
  const original = structuredClone(map);
  const terrain = rollRefinement(map, scope, 'Rectangle', 'Keep all', { Terrain: 'Desert', Strength: 'Strong' }, 1);
  assert.equal(terrain.removedFeatures, 0);
  assert.deepEqual(terrain.map.tiles[13], original.tiles[13]);
  assert.deepEqual(terrain.map.tiles[14], { ...original.tiles[14], terrain: 4 });
  assert.equal(terrain.map.tiles[15].terrain, 4);
  const result = rollRefinement(map, scope, 'Rectangle', 'Keep all', {
    Terrain: 'Desert', Vegetation: 'Thin woodland', Relief: 'Hills', Resources: 'Remove deposits', Strength: 'Strong',
  }, 1);
  assert.deepEqual([...result.changed].sort((a,b) => a-b), [13, 14, 15]);
  assert.equal(result.removedResources, 1);
  assert.equal(result.removedFeatures, 1);
  map.tiles.forEach((t, i) => {
    const expected = result.changed.includes(i) ? {...t, terrain: 4, elevation: 1, feature: 255, resource: 255, resourceAmount: 0} : t;
    assert.deepEqual(result.map.tiles[i], expected);
  });
  // A sibling roll restores kept layers from the selection's original map.
  // This includes tiles where the new result happens to equal the original.
  const sibling = rollRefinement(map, scope, 'Rectangle', 'Keep all', { Terrain: 'Desert', Strength: 'Strong' }, 2, result.map);
  assert.deepEqual(sibling.map.tiles, terrain.map.tiles);
  assert.deepEqual([...sibling.changed].sort((a,b) => a-b), [13, 14, 15]);
  assert.equal(sibling.addedResources, 1);
  assert.deepEqual(map, original);
});

test('Preset and deposit overrides follow imported catalogues and survive updating the original file', async () => {
  const { refineResources, rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture();
  map.terrains.reverse();
  map.features.reverse();
  map.resources.reverse();
  for (const t of map.tiles) t.terrain = map.terrains.indexOf('TERRAIN_PLAINS');
  map.tiles[0].terrain = map.terrains.indexOf('TERRAIN_COAST');
  const bytes = serializeCiv5Map(map), parsed = parseCiv5Map(bytes, map.name);
  assert.ok(refineResources(parsed).includes('Place iron'));
  assert.ok(!refineResources(parsed).includes('Place horses'));
  const edit = rollRefinement(parsed, [0, 1], 'Rectangle', 'Forested hills', { Strength: 'Strong', Resources: 'Place iron' }, 1);
  assert.deepEqual(edit.changed, [1]);
  assert.equal(edit.addedResources, 1);
  assert.deepEqual(edit.map.tiles[1], {
    ...parsed.tiles[1], terrain: parsed.terrains.indexOf('TERRAIN_GRASS'), elevation: 1, feature: parsed.features.indexOf('FEATURE_FOREST'),
    resource: parsed.resources.indexOf('RESOURCE_IRON'), resourceAmount: 2,
  });
  assert.deepEqual(parseCiv5Map(updateCiv5Map(bytes, edit.map), map.name).tiles, edit.map.tiles);
  assert.throws(() => rollRefinement(parsed, [1], 'Single tile', 'Keep all', { Resources: 'Place horses' }, 1), /resource/i);
});

test('Regional climate uses only encodable definitions and reserves 255 for absent vegetation', async () => {
  const { rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  for (const id of [254, 255, 256]) {
    const map = fixture();
    map.terrains = map.terrains.slice(0, 3);
    map.features = ['FEATURE_JUNGLE'];
    while (map.terrains.length < id) map.terrains.push('TERRAIN_EXTRA_' + map.terrains.length);
    while (map.features.length < id) map.features.push('FEATURE_EXTRA_' + map.features.length);
    map.terrains.push('TERRAIN_PLAINS');
    map.features.push('FEATURE_FOREST');
    for (const tile of map.tiles.slice(0, 32)) tile.feature = 0;
    const bytes = serializeCiv5Map(map), parsed = parseCiv5Map(bytes, map.name);
    const scope = parsed.tiles.map((_, i) => i);
    for (const preset of ['Terrain only', 'Vegetation only']) {
      const roll = (source: Civ5Map) => rollRefinement(source, scope, 'Whole map', preset, { Strength: 'Strong' }, 1);
      const { tiles } = roll(parsed).map;
      if (id === 254) {
        assert.ok(tiles.some(t => (preset === 'Terrain only' ? t.terrain : t.feature) === id));
      } else {
        const supported = { ...parsed, terrains: parsed.terrains.slice(0, 255), features: parsed.features.slice(0, 255) };
        assert.deepEqual(tiles, roll(supported).map.tiles, preset + ' at index ' + id);
      }
      assert.deepEqual(parseCiv5Map(updateCiv5Map(bytes, { ...parsed, tiles }), map.name).tiles, tiles);
    }
  }
});

test('Imported empty tiles stay bare when the feature catalogue includes index 255', async () => {
  const { parse, save, resolveRefinement } = await import('../mockups/v3/rules.ts');
  const map = fixture();
  map.features = Array.from({ length: 255 }, (_, i) => 'FEATURE_EXTRA_' + i);
  map.features.push('FEATURE_FOREST');
  map.resources = Array.from({ length: 256 }, (_, i) => 'RESOURCE_EXTRA_' + i);
  map.wonders = Array.from({ length: 256 }, (_, i) => 'FEATURE_WONDER_' + i);
  const bytes = serializeCiv5Map(map), imported = parse(bytes, map.name);
  assert.equal(imported.resources[255], undefined);
  assert.equal(imported.wonders[255], undefined);
  const region = geometry.automaticRegion(imported, 27);
  assert.equal(region.kind, 'Terrain region');
  assert.equal(resolveRefinement(imported, region.cells, region.kind, 'Adaptive', {}).Terrain, 'Regenerate');
  const edit = refineLocal(imported, 'hills', [27], 'strong');
  const saved = parseCiv5Map(save(edit.map, bytes), map.name);
  assert.deepEqual(saved.features, map.features);
  assert.deepEqual(saved.resources, map.resources);
  assert.deepEqual(saved.wonders, map.wonders);
  assert.deepEqual(saved.tiles, edit.map.tiles);
});

test('Invalid requests and exhausted single-tile alternatives cannot replace an accepted edit', async () => {
  const { resolveRefinement, rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture();
  map.tiles[27].terrain = 0;
  const original = structuredClone(map);
  assert.equal(resolveRefinement(map, [], 'Click or drag', 'Adaptive').Resources, 'Keep');
  for (const scope of [[], [-1, 0], [64], [2.5]]) assert.throws(() => rollRefinement(map, scope, 'Rectangle', 'Adaptive', {}, 1), /select/i);
  for (const n of [0, NaN, 1.4]) assert.throws(() => rollRefinement(map, [27], 'Single tile', 'Adaptive', {}, n), /variation/i);
  assert.throws(() => resolveRefinement(map, [27], 'Unknown', 'Adaptive'), /selection/i);
  assert.throws(() => resolveRefinement(map, [27], 'Rectangle', 'Unknown'), /preset/i);
  assert.throws(() => resolveRefinement(map, [27], 'Rectangle', 'Adaptive', { Relief: 'Forest' as never }), /relief/i);
  assert.throws(() => rollRefinement(map, [27], 'Single tile', 'Adaptive', {}, 1, { ...map, width: 4 }), /map/i);
  const stale = structuredClone(map);
  stale.tiles[28].elevation = 1;
  assert.throws(() => rollRefinement(map, [27], 'Single tile', 'Adaptive', {}, 1, stale));
  assert.equal(stale.tiles[28].elevation, 1);
  assert.deepEqual(rollRefinement(map, [9], 'Single tile', 'Adaptive', {}, 1).changed, []);
  const first = rollRefinement(map, [27], 'Single tile', 'Water only', {}, 1);
  assert.deepEqual(first.changed, [27]);
  const repeated = rollRefinement(map, [27], 'Single tile', 'Water only', {}, 2, first.map);
  assert.deepEqual(repeated.changed, []);
  assert.deepEqual(repeated.map, first.map);
  assert.deepEqual(map, original);
});

test('Resources only preserves each opening budget and changes no other channel', async () => {
  const { rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const { openingAreas } = await import('../lib/v3/openings.ts');
  const map = fixture(), selected = map.tiles.map((_, i) => i);
  for (const i of [8,10,19,25,31,45,56]) Object.assign(map.tiles[i], { resource: 1, resourceAmount: 1 + i % 4 });
  const result = rollRefinement(map, selected, 'Whole map', 'Resources only', { Strength: 'Strong' }, 1);
  assert.ok(result.movedResources > 0);
  assert.equal(result.removedResources, 0);
  assert.equal(result.addedResources, 0);
  assert.deepEqual(deposits(result.map), deposits(map));
  for (const area of openingAreas(map)) {
    const budget = (m: Civ5Map) => deposits({ ...m, tiles: area.map(i => m.tiles[i]) });
    assert.deepEqual(budget(result.map), budget(map));
  }
  map.tiles.forEach((tile, i) => {
    assert.deepEqual({ ...result.map.tiles[i], resource: tile.resource, resourceAmount: tile.resourceAmount }, tile);
  });
});

test('Repeating a manual deposit adjustment on the same selection has no further effect', async () => {
  const { rollRefinement } = await import('../lib/v3/adaptive-refine.ts');
  const map = fixture(), scope = Array.from({ length: 24 }, (_, i) => i + 16);
  for (const i of [14,16,18,19,21,23,27]) Object.assign(map.tiles[i], { resource: 1, resourceAmount: 2 });
  for (const Resources of ['More deposits', 'Fewer deposits'] as const) {
    const options = { Resources, Strength: 'Strong' } as const;
    const edit = rollRefinement(map, scope, 'Rectangle', 'Keep all', options, 1);
    assert.ok(edit.changed.length && edit.changed.every(i => scope.includes(i)));
    assert.equal(Resources === 'More deposits' ? edit.addedResources : edit.removedResources, edit.changed.length);
    const repeated = rollRefinement(map, scope, 'Rectangle', 'Keep all', options, 2, edit.map);
    assert.deepEqual(repeated.changed, []);
    assert.deepEqual(repeated.map, edit.map);
  }
});
