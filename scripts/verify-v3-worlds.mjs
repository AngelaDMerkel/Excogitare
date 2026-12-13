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

async function checkProposal(source, area) {
  await page.locator('#accept').waitFor();
  const { accepted, tiles, changed, selected } = await page.evaluate(() => ({
    accepted: current.map.tiles, tiles: preview.map.tiles, changed: preview.changed, selected: selection,
  }));
  assert.deepEqual(accepted, source, 'Preview mutated the accepted map');
  assert.deepEqual(selected, area);
  assert.equal(tiles.length, source.length);
  const actual = tiles.flatMap((tile, i) => isDeepStrictEqual(tile, source[i]) ? [] : [i]);
  assert.ok(actual.length > 0, 'Preview has no tile changes');
  assert.deepEqual(changed.sort((a, b) => a - b), actual, 'The preview must report every changed tile');
  const allowed = new Set(area);
  assert.ok(actual.every(i => allowed.has(i)), 'Preview changed tiles outside the dragged area');
  return { tiles, changed };
}

async function checkAreaEditing(before) {
  const count = await page.locator('.world-card').count();
  const source = await page.evaluate(() => current.map.tiles);
  await choose('Select by', 'area');
  await choose('Target', 'landscape');
  const area = await dragLandArea();
  await click('.rf-ready button');
  const first = await checkProposal(source, area);
  await click('#regenerate-again');
  const next = await checkProposal(source, area);
  assert.ok(!isDeepStrictEqual(first.tiles, next.tiles), 'Retry repeated the first variation');
  await page.getByRole('button', { name: 'Original', exact: true }).click();
  assert.ok(await page.evaluate(() => shownMap() === current.map));
  await page.getByRole('button', { name: 'Proposed', exact: true }).click();
  assert.ok(await page.evaluate(() => shownMap() === preview.map));
  await screenshot('area-regeneration');
  assert.deepEqual(await download(), before);
  assert.equal(await page.locator('.world-card').count(), count);
  await click('#accept');
  await wait();
  const applied = await download();
  assert.deepEqual(await page.evaluate(() => current.map.tiles), next.tiles);
  // Ordinary generated exports omit scenario-only fields such as improvements.
  const exported = parseCiv5Map(applied, 'area.Civ5Map');
  assert.equal(exported.tiles.length, next.tiles.length);
  exported.tiles.forEach((tile, i) => {
    for (const key of Object.keys(tile)) assert.equal(tile[key], next.tiles[i][key], `Exported ${key} on tile ${i}`);
  });
  assert.equal(await page.locator('.world-card').count(), count + 1);

  // Modify the retained selection without dragging again, then discard.
  await choose('Action', 'modify');
  await choose('Category', 'terrain');
  await choose('Change', 'desert');
  await click('.rf-ready button');
  const edit = await checkProposal(next.tiles, area);
  const desert = await page.evaluate(() => current.map.terrains.indexOf('TERRAIN_DESERT'));
  assert.ok(edit.changed.every(i => edit.tiles[i].terrain === desert));
  assert.equal(await page.locator('#regenerate-again').isVisible(), false);
  await click('#discard');
  assert.deepEqual(await download(), applied);
  assert.equal(await page.locator('.world-card').count(), count + 1);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await wait();
  assert.deepEqual(await download(), before);
  await page.getByRole('button', { name: 'Redo edit' }).click();
  await wait();
  assert.deepEqual(await download(), applied);
  await page.reload({ waitUntil: 'networkidle' });
  await wait();
  assert.deepEqual(await download(), applied);
  await click('#refine-tab');
}
try {
  page.setDefaultTimeout(30000);
  // Keep actual controls, worker, storage and downloads. Fix only the roll.
  await page.goto(process.argv[2] || 'http://127.0.0.1:3034/', { waitUntil: 'networkidle' });
  await wait();
  const height = async () => (await page.locator('.panel').boundingBox()).height;
  const initial = await height();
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
  await choose('Region type', 'landmass');
  await choose('Action', 'regenerate');
  await choose('Target', 'biome');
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
  await page.mouse.click(...point);
  await click('.rf-ready button');
  await page.locator('#accept').waitFor();
  await screenshot('REGION');
  assert.deepEqual(await download(), before);
  await click('#accept');
  await wait();
  const after = await download();
  assert.notDeepEqual(after, before);
  assert.match(await page.locator('#generation-summary').textContent(), /out of date/);
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await wait();
  assert.deepEqual(await download(), before);
  await page.getByRole('button', { name: 'Redo edit' }).click();
  await wait();
  assert.deepEqual(await download(), after);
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
  await choose('Select by', 'tile');
  await choose('Action', 'modify');
  await choose('Category', 'relief');
  await choose('Change', 'hills');
  await page.mouse.click(...await tilePoint(2));
  await click('.rf-ready button');
  await click('#accept');
  await wait();
  const edited = parseCiv5Map(await download(), 'edited.Civ5Map');
  assert.deepEqual(edited.startLocations, original.startLocations);
  assert.deepEqual(edited.tiles, original.tiles.map((tile, i) => i === 2 ? { ...tile, elevation: 1 } : tile));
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
  await choose('Select by', 'area');
  await choose('Action', 'regenerate');
  await choose('Target', 'landscape');
  await click('.rf-check-button');
  assert.ok(await page.locator('.rf-issue').count() > 0);
  const area = await dragLandArea();
  const source = await page.evaluate(() => current.map.tiles);
  await click('.rf-ready button');
  await checkProposal(source, area);
  assert.notEqual(await page.evaluate(() => preview.kind), 'repair');
  await click('#discard');
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(0, 830));
  throw error;
} finally { await browser.close(); }
