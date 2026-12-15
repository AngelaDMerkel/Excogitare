// Run with Node type stripping and a V3 preview URL. Optional second argument
// is an existing directory for screenshots of the generated worlds.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { parseCiv5Map } from '../lib/civ5-map.ts';
import { routeControl } from '../lib/v3/openings.ts';
import { generateV3 } from '../lib/v3/generate.ts';
import { generationInputHash } from '../lib/generation-pass-graph.ts';
import { createScenarioMap } from '../tests/scenario-fixture.ts';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('requestfailed', req => {
  if (['script', 'stylesheet'].includes(req.resourceType())) errors.push(req.url() + ' failed');
});
// Browser engines can use different sorting algorithms. Compare the actual
// worker tiles and start records against the CLI, including native content.
const verifyReplay = async () => {
  const { request, candidate, tiles, starts } = await page.evaluate(() => ({
    request: current.v3.request, candidate: current.v3.candidate, tiles: current.map.tiles, starts: current.map.startLocations,
  }));
  const replay = generateV3(request);
  assert.equal(candidate, replay.provenance.candidate, request.seed);
  assert.equal(generationInputHash(tiles), generationInputHash(replay.map.tiles), request.seed);
  assert.deepEqual(starts, replay.map.startLocations, request.seed);
};
const wait = () => page.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
const click = selector => page.locator(selector).click();
const choose = async (key, value) => {
  if (key.startsWith('#')) await click(key);
  else await page.getByRole('button', { name: new RegExp('^' + key + ':') }).click();
  await click('#setting-options [data-value="' + value + '"]');
};
const download = async () => {
  const done = page.waitForEvent('download');
  await click('#desktop-save');
  const b = await readFile(await (await done).path());
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const screenshot = async (name, keepHover = false) => {
  if (!keepHover) await page.mouse.move(2, 2);
  if (process.argv[3]) {
    await page.locator('#toast').waitFor({ state: 'hidden' });
    await page.screenshot({ path: process.argv[3] + '/' + name + '.jpg', quality: 91 });
  }
};
const tilePoint = index => page.evaluate(i => {
  const p = center(current.map, i), r = document.getElementById('map').getBoundingClientRect();
  return [r.x + view.x + p.x * view.zoom, r.y + view.y + p.y * view.zoom];
}, index);

async function dragLandArea() {
  // Find a patch with enough ordinary land for multiple variations. Compute
  // the expected indices independently of the editor's pointer handlers.
  const area = await page.evaluate(() => {
    const map = current.map;
    const cols = Math.max(1, Math.floor(map.width / 5)), rows = Math.max(1, Math.floor(map.height / 4));
    let best = [], most = 0;
    for (let y = 0; y + rows <= map.height; y += rows) {
      for (let x = 0; x + cols <= map.width; x += cols) {
        const cells = Array.from({ length: cols * rows }, (_, n) =>
          (y + Math.floor(n / cols)) * map.width + x + n % cols);
        const land = cells.filter(i => {
          const t = map.tiles[i];
          return !window.V3ExistingRules.isWaterTerrain(map, t) && t.resource === 255 && t.wonder === 255;
        }).length;
        if (land > most) { most = land; best = cells; }
      }
    }
    return best;
  });
  assert.ok(area.length > 1);
  await page.mouse.move(...await tilePoint(area[0]));
  await page.mouse.down();
  await page.mouse.move(...await tilePoint(area.at(-1)), { steps: 6 });
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => selection), area);
  return area;
}

const action = page.locator('.rf-ready button.primary');
const selected = () => page.evaluate(() => selection);
const tilesNow = () => page.evaluate(() => current.map.tiles);
const snapshots = () => page.locator('.world-card').count();
async function applySelection(source, area) {
  const count = await snapshots();
  const camera = await page.evaluate(() => [view.x, view.y, view.zoom]);
  await action.click();
  await wait();
  assert.ok(await page.evaluate(() => preview === null && shownMap() === current.map));
  assert.equal(await snapshots(), count + 1, await page.locator('#toast').textContent());
  assert.deepEqual(await selected(), area, 'An edit must retain its selection');
  assert.deepEqual(await page.evaluate(() => [view.x, view.y, view.zoom]), camera);
  const tiles = await tilesNow();
  assert.equal(tiles.length, source.length);
  const changed = tiles.flatMap((tile, i) => isDeepStrictEqual(tile, source[i]) ? [] : [i]);
  assert.ok(changed.length > 0, 'An unchanged area must not create a snapshot');
  const allowed = new Set(area);
  assert.ok(changed.every(i => allowed.has(i)), 'Edit changed tiles outside the selection');
  assert.ok((await page.locator('.rf-ready').innerText()).includes(changed.length + ' changed'));
  return { tiles, changed };
}

async function restoreEdit(name, expected) {
  await page.getByRole('button', { name }).click();
  await wait();
  assert.deepEqual(await download(), expected);
}

async function checkSampleSelection() {
  // The Verdant Divide has woodland at 1783 and a separate coastal region at 1018.
  await click('#refine-tab');
  await page.mouse.click(...await tilePoint(1783));
  const trees = await selected();
  const water = await tilePoint(1018);
  await page.keyboard.down('Shift');
  await page.mouse.click(...water);
  await page.keyboard.up('Shift');
  assert.ok((await selected()).length > trees.length);
  assert.equal(await page.locator('#refine-water').inputValue(), 'Regenerate');
  assert.equal(await page.locator('#refine-vegetation').inputValue(), 'Regenerate');
  await page.keyboard.down('Alt');
  await page.mouse.click(...water);
  await page.keyboard.up('Alt');
  assert.deepEqual(await selected(), trees);
  assert.equal(await page.locator('#refine-water').inputValue(), 'Keep');
  assert.equal(await page.locator('#refine-vegetation').inputValue(), 'Regenerate');

  // The first batch leaves this tundra tile alone. The next has a valid alternative.
  await choose('Selection', 'Single tile');
  await choose('Preset', 'Terrain only');
  await page.mouse.click(...await tilePoint(481));
  assert.deepEqual(await selected(), [481]);
  const count = await snapshots(), source = await tilesNow(), before = await download();
  await action.click();
  await wait();
  assert.equal(await snapshots(), count);
  assert.deepEqual(await tilesNow(), source);
  assert.ok(await page.getByRole('button', { name: 'Undo edit' }).isDisabled());
  await applySelection(source, [481]);
  await restoreEdit('Undo edit', before);
  await click('#generate-tab');
}

async function checkSelectionModes() {
  const [width, height] = await page.evaluate(() => [current.map.width, current.map.height]);
  await choose('Selection', 'Whole map');
  assert.equal((await selected()).length, width * height);
  await choose('Selection', 'Custom boundary');
  const i = Math.floor(width / 2) + width * Math.floor(height / 2);
  const corners = [i, i + 5, i + 5 + 5 * width, i + 5 * width];
  await page.mouse.move(...await tilePoint(i));
  await page.mouse.down();
  for (const corner of [...corners.slice(1), i]) await page.mouse.move(...await tilePoint(corner), { steps: 4 });
  await page.mouse.up();
  const polygon = await selected();
  assert.ok(polygon.includes(i + 2 + 2 * width) && !polygon.includes(i + 8 + 2 * width));
}

async function checkAreaEditing(before) {
  const count = await snapshots();
  const source = await tilesNow();
  await checkSelectionModes();
  await choose('Selection', 'Click or drag');
  await choose('Preset', 'Adaptive');
  const area = await dragLandArea();
  assert.equal(await action.innerText(), 'Regenerate');
  assert.deepEqual(await tilesNow(), source);
  assert.deepEqual(await download(), before);
  assert.equal(await snapshots(), count);
  await screenshot('area-selection');

  // Reproduce both rolls from the accepted map before the first click.
  // The second must vary that source, without stacking changes on the first.
  const expected = await page.evaluate(() => {
    const { rollRefinement } = window.V3ExistingRules;
    const original = current.map;
    const first = rollRefinement(original, selection, 'Rectangle', 'Adaptive', {}, 1);
    const second = rollRefinement(original, selection, 'Rectangle', 'Adaptive', {}, 2, first.map, [first.map]);
    return [first.map.tiles, second.map.tiles];
  });
  const first = await applySelection(source, area);
  assert.deepEqual(first.tiles, expected[0]);
  const firstFile = await download();
  const next = await applySelection(first.tiles, area);
  assert.deepEqual(next.tiles, expected[1]);
  assert.notDeepEqual(next.tiles, source);
  await screenshot('area-regeneration');
  const applied = await download();
  // Ordinary generated exports omit scenario-only fields such as improvements.
  const exported = parseCiv5Map(applied, 'area.Civ5Map');
  assert.equal(exported.tiles.length, next.tiles.length);
  exported.tiles.forEach((tile, i) => {
    for (const key of Object.keys(tile)) assert.equal(tile[key], next.tiles[i][key], `Exported ${key} on tile ${i}`);
  });
  // A failed write must not install a variation or consume an undo step.
  await page.evaluate(() => {
    const add = historyStore.add;
    historyStore.add = async () => { historyStore.add = add; throw new Error('Simulated storage failure'); };
  });
  await action.click();
  await wait();
  assert.deepEqual(await download(), applied);
  assert.deepEqual(await selected(), area);
  assert.equal(await snapshots(), count + 2);
  await restoreEdit('Undo edit', firstFile);
  await restoreEdit('Undo edit', before);
  await restoreEdit('Redo edit', firstFile);
  await restoreEdit('Redo edit', applied);
  assert.equal(await snapshots(), count + 2);
  await click('.world-card.current');
  assert.deepEqual(await selected(), area);
  assert.ok(await page.getByRole('button', { name:'Undo edit' }).isEnabled());

  // Override one inferred layer, then release it. Neither action edits the map.
  const implied = await page.locator('#refine-terrain').inputValue();
  await choose('Terrain', implied);
  assert.ok(await page.locator('.studio-rows [data-pinned] #refine-terrain').count());
  await choose('Preset', 'Adaptive');
  assert.equal(await page.locator('.studio-rows [data-pinned]').count(), 0);
  await choose('Terrain', 'Desert');
  assert.equal(await page.locator('#refine-preset').inputValue(), 'Adaptive');
  await choose('Terrain', 'Automatic');
  assert.equal(await page.locator('#refine-terrain').inputValue(), implied);
  await choose('Preset', 'Keep all');
  assert.ok(await action.isDisabled());
  await choose('Terrain', 'Desert');
  await choose('Relief', 'Hills');
  await choose('Strength', 'Strong');
  assert.equal(await action.innerText(), 'Apply edits');
  assert.deepEqual(await selected(), area);
  assert.deepEqual(await download(), applied);
  assert.equal(await snapshots(), count + 2);

  const edit = await applySelection(next.tiles, area);
  const desert = await page.evaluate(() => current.map.terrains.indexOf('TERRAIN_DESERT'));
  assert.ok(edit.changed.some(i => edit.tiles[i].terrain === desert && edit.tiles[i].elevation === 1 &&
    next.tiles[i].terrain !== desert && next.tiles[i].elevation !== 1));
  await screenshot('area-modification');
  const manual = await download();
  await restoreEdit('Undo edit', applied);
  await restoreEdit('Undo edit', firstFile);
  const alternate = await applySelection(first.tiles, area);
  assert.notDeepEqual(alternate.tiles, next.tiles, 'Regenerate after Undo should explore another available option.');
  assert.ok(await page.getByRole('button', { name:'Redo edit' }).isDisabled());
  await page.locator('.world-card').nth(1).click();
  await wait();
  assert.deepEqual(await download(), manual);
  await page.reload({ waitUntil: 'networkidle' });
  await wait();
  assert.deepEqual(await download(), manual);
  await click('#refine-tab');
  assert.deepEqual(await selected(), []);
  assert.ok(await action.isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Undo edit' }).isDisabled());
}
try {
  page.setDefaultTimeout(30000);
  // Keep actual controls, worker, storage and downloads. Fix only the roll.
  await page.goto(process.argv[2] || 'http://127.0.0.1:3034/', { waitUntil: 'networkidle' });
  await wait();
  const height = async () => (await page.locator('.panel').boundingBox()).height;
  const initial = await height();
  await checkSampleSelection();
  // Strategic uses the same placement sequence in Chrome and Node.
  assert.equal(await page.locator('#generation-style').inputValue(), 'CLASSIC');
  await choose('#menu-generation-style', 'STRATEGIC');
  // Exercise the original Randomise roll through the bundled worker.
  await page.evaluate(() => {
    const generate = window.V3Generator.generate;
    window.V3Generator.generate = (...args) => {
      const uuid = crypto.randomUUID;
      crypto.randomUUID = () => '6ee2727c-3fe8-46b7-932f-e0fdaba5ffbd';
      try { return generate(...args); } finally {
        crypto.randomUUID = uuid;
        window.V3Generator.generate = generate;
      }
    };
  });
  await click('#randomise-all');
  await wait();
  const serializeAster = await download();
  const aster = parseCiv5Map(serializeAster, 'aster.Civ5Map');
  assert.equal(aster.name, 'Aster Shores');
  assert.match(aster.description, /Inland Sea Crossroads/);
  assert.equal(aster.tiles.filter(t => t.terrain < 2).length, 7475);
  assert.ok(routeControl(aster).sea.size > 0);
  const coast = await page.evaluate(() => current.v3.assessment.coastlines);
  assert.ok(coast.accepted && coast.components.some(c => c.kind === 'land' && c.boundary));
  assert.ok(coast.components.filter(c => c.kind === 'water' && !c.boundary && c.tiles > 800).length >= 2);
  await verifyReplay();
  await screenshot('aster-shores');
  assert.match(await page.locator('#generation-summary').textContent(), /planned start/i);
  await page.reload({ waitUntil: 'networkidle' });
  await wait();
  assert.deepEqual(await download(), serializeAster);
  // Model the shape of an older history entry in this isolated browser.
  // Reopening must use the stored tiles even when strategy is absent.
  await page.evaluate(async () => {
    const old = structuredClone(current);
    old.v3.version = '5';
    delete old.v3.request.generationStyle;
    delete old.v3.assessment.strategy;
    await historyStore.add(old);
  });
  await page.reload({ waitUntil: 'networkidle' });
  await wait();
  assert.match(await page.locator('#generation-summary').textContent(), /Classic · Inland Sea Crossroads/);
  assert.equal(await page.locator('#generation-style').inputValue(), 'STRATEGIC');
  await click('#layers-button');
  await choose('#menu-layer-map-view', 'settlement');
  await page.keyboard.press('Escape');
  await page.getByText('◇ Expansion site', { exact: true }).waitFor();
  assert.deepEqual(await download(), serializeAster);
  await click('#layers-button');
  await choose('#menu-layer-map-view', 'normal');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const seeds = ['world-sample-0','world-sample-4','world-sample-6','world-sample-3','world-sample-2','world-sample-5'];
    const generate = window.V3Generator.generate;
    window.V3Generator.generate = (...args) => {
      const uuid = crypto.randomUUID;
      crypto.randomUUID = () => seeds.shift();
      try { return generate(...args); } finally { crypto.randomUUID = uuid; }
    };
  });
  const presets = new Set();
  for (const sample of ['coast', 'maze', 'rifts', 'plates', 'arid', 'asymmetric']) {
    if (sample === 'arid') {
      await choose('#menu-standard-water', 'MINIMAL');
      await choose('#menu-standard-climate', 'HOT');
      await choose('#menu-standard-challenge', 'HARSH');
    }
    if (sample === 'asymmetric') {
      await choose('#menu-standard-openings', 'ASYMMETRIC');
      await choose('#menu-standard-water', 'MODERATE');
      await choose('#menu-standard-climate', 'TEMPERATE');
      await choose('#menu-standard-challenge', 'MODERATE');
    }
    await click('#surprise');
    await wait();
    const map = parseCiv5Map(await download(), 'world.Civ5Map');
    const state = await page.evaluate(() => ({ preset: current.v3.plan.recipe.mapType, regions: current.v3.assessment.regions }));
    const routes = routeControl(map);
    assert.equal(state.regions.landGates, routes.land.size);
    assert.equal(state.regions.seaGates, routes.sea.size);
    if (sample === 'asymmetric') assert.match(map.description, /Exposed and rich/);
    else if (sample === 'arid') assert.ok(state.regions.oasisGroups > 0);
    else presets.add(state.preset);
    assert.equal(map.startLocations.length, 0);
    assert.equal(await height(), initial);
    await verifyReplay();
    console.log(sample, map.description);
    await screenshot(sample);
  }
  assert.ok(presets.size >= 3);
  await page.reload({ waitUntil: 'networkidle' });
  await wait();
  await click('.prototype-info summary');
  await click('#use-map-settings');
  assert.equal(await page.locator('#standard-openings').inputValue(), 'ASYMMETRIC');
  assert.equal(await page.locator('#standard-water').inputValue(), 'MODERATE');
  const before = await download();
  await click('#refine-tab');
  assert.equal(await height(), initial);
  assert.equal(await page.locator('#refine-selection').inputValue(), 'Click or drag');
  assert.equal(await page.locator('#refine-preset').inputValue(), 'Adaptive');
  assert.deepEqual(await selected(), []);
  assert.ok(await action.isDisabled());
  // Select a known land hex in the fitted view rather than relying on the
  // seed to keep a particular pixel dry.
  const point = await page.evaluate(() => {
    const index = current.map.startLocations.find(s => !s.cityState);
    const p = center(current.map, index.y * current.map.width + index.x);
    const r = document.getElementById('map').getBoundingClientRect();
    return [r.x + view.x + p.x * view.zoom, r.y + view.y + p.y * view.zoom];
  });
  await click('#layers-button');
  await choose('#menu-layer-map-view', 'balance');
  await page.keyboard.press('Escape');
  await page.mouse.move(...point);
  await page.locator('.tile-opening:visible').waitFor();
  assert.match(await page.locator('.tile-opening').textContent(), /deposits · land exposure/);
  assert.match(await page.locator('.tile-opening').textContent(), /Other starts by route/);
  await click('#layers-button');
  await choose('#menu-layer-map-view', 'settlement');
  await page.keyboard.press('Escape');
  await page.getByText('◇ Expansion site',{exact:true}).waitFor();
  const site = await page.evaluate(() => {
    const spot = current.v3.assessment.strategy.destinations[0];
    const p = center(current.map,spot.index);
    const r = document.getElementById('map').getBoundingClientRect();
    return [r.x + view.x + p.x * view.zoom, r.y + view.y + p.y * view.zoom];
  });
  await page.mouse.move(...site);
  await page.locator('.tile-opening:visible').filter({hasText:/nearby deposit/}).waitFor();
  await screenshot('opportunities', true);
  assert.deepEqual(await download(), before);
  await click('#layers-button');
  await choose('#menu-layer-map-view', 'normal');
  await page.keyboard.press('Escape');

  // A normal click finds a connected region. No menu setup is required.
  const origin = await page.evaluate(() => {
    const map = current.map, { automaticRegion } = window.V3ExistingRules.refineGeometry;
    return map.tiles.findIndex((tile, i) => tile.elevation === 0 &&
      /FOREST|JUNGLE/.test(map.features[tile.feature] ?? '') && automaticRegion(map, i).cells.length > 1);
  });
  assert.ok(origin >= 0);
  await page.mouse.click(...await tilePoint(origin));
  const woodland = await selected();
  assert.ok(woodland.includes(origin) && woodland.length > 1);
  assert.equal(await page.locator('#refine-vegetation').inputValue(), 'Regenerate');
  assert.equal(await page.locator('#refine-resources').inputValue(), 'Keep');
  assert.equal(await action.innerText(), 'Regenerate');
  await screenshot('refine-controls');
  await page.getByRole('button', { name: 'Deselect' }).click();
  assert.deepEqual(await selected(), []);
  assert.ok(await action.isDisabled());
  await choose('Selection', 'Landmass');
  await choose('Preset', 'Terrain only');
  await page.mouse.click(...point);
  assert.deepEqual(await download(), before);
  const originalTerrain = await tilesNow();
  const climate = await applySelection(originalTerrain, await selected());
  for (const i of climate.changed) assert.deepEqual({ ...climate.tiles[i], terrain: originalTerrain[i].terrain }, originalTerrain[i]);
  await screenshot('REGION');
  const after = await download();
  assert.notDeepEqual(after, before);
  assert.match(await page.locator('#generation-summary').textContent(), /out of date/);
  await restoreEdit('Undo edit', before);
  await restoreEdit('Redo edit', after);
  await checkAreaEditing(after);
  const scenario = createScenarioMap();
  await page.locator('#map-file').setInputFiles({ name: 'scenario.Civ5Map', mimeType: 'application/octet-stream', buffer: Buffer.from(scenario) });
  await page.locator('#world-title').getByText('Old name').waitFor();
  await wait();
  const restored = parseCiv5Map(await download(), 'scenario.Civ5Map');
  const original = parseCiv5Map(scenario, 'scenario.Civ5Map');
  assert.deepEqual(restored.startLocations, original.startLocations);
  assert.deepEqual(restored.tiles, original.tiles);
  // Tile 2 is clear of the fixture's start and road. Preserve scenario data.
  await choose('Selection', 'Single tile');
  await choose('Preset', 'Keep all');
  await choose('Relief', 'Hills');
  await choose('Water', 'Restore river flow');
  await page.mouse.click(...await tilePoint(2));
  assert.deepEqual(await selected(), [2]);
  await applySelection(original.tiles, [2]);
  assert.match(await page.locator('#toast').innerText(), /river/i);
  const edited = parseCiv5Map(await download(), 'edited.Civ5Map');
  assert.deepEqual(edited.startLocations, original.startLocations);
  assert.deepEqual(edited.tiles, original.tiles.map((tile, i) => i === 2 ? { ...tile, elevation: 1 } : tile));
  const count = await snapshots();
  await action.click();
  await wait();
  assert.equal(await snapshots(), count, 'An identical manual edit created another snapshot');
  assert.deepEqual(parseCiv5Map(await download(), 'unchanged.Civ5Map').tiles, edited.tiles);
  await click('#generate-tab');
  await click('#advanced-options > summary');
  await choose('#menu-advanced-preset', 'DYNAMIC_EARTH');
  await page.locator('#advanced-generation summary').filter({ hasText: 'Seed' }).click();
  await page.locator('#advanced-seed').fill('strategic-repeat');
  await click('#surprise');
  await wait();
  assert.equal(await page.evaluate(() => current.v3.request.mode), 'ADVANCED');
  assert.equal(await page.evaluate(() => current.v3.plan.recipe.mapType), 'DYNAMIC_EARTH');
  await verifyReplay();
  const advanced = await download();
  await click('#surprise');
  await wait();
  assert.deepEqual(await download(), advanced);

  // Selecting a new area after a check must exit whole-map repair mode.
  await click('.prototype-info summary');
  await click('#example-map');
  await wait();
  await choose('Selection', 'Click or drag');
  await choose('Preset', 'Adaptive');
  await click('.rf-check-button');
  assert.ok(await page.locator('.rf-issue').count() > 0);
  const source = await tilesNow();
  await action.click();
  await page.locator('#accept').waitFor();
  assert.equal(await page.evaluate(() => preview.kind), 'repair');
  await page.getByRole('button', { name: 'Original', exact: true }).click();
  assert.ok(await page.evaluate(() => shownMap() === current.map));
  await page.getByRole('button', { name: 'Proposed', exact: true }).click();
  assert.ok(await page.evaluate(() => shownMap() === preview.map));
  await click('#discard');
  assert.deepEqual(await tilesNow(), source);
  await click('.rf-check-button');
  const area = await dragLandArea();
  assert.equal(await action.innerText(), 'Regenerate');
  await applySelection(source, area);
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(0, 830));
  throw error;
} finally { await browser.close(); }
