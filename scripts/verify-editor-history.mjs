// Run with Node type stripping against a Pages build of /legacy/.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCiv5Map, updateCiv5Map } from '../lib/civ5-map.ts';
import { createScenarioMap } from '../tests/scenario-fixture.ts';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
try {
  const page = await browser.newPage({ viewport: { width: 2000, height: 920 } });
  const click = text => page.getByText(text, { exact: true }).first().click();
  const checkDownload = async (expected, name = expected.name) => {
    const downloaded = page.waitForEvent('download');
    await page.locator('button.button-export-map:visible').first().click();
    if (await page.locator('.confirm-export').isVisible()) await page.locator('.confirm-export').first().click();
    const bytes = await readFile(await (await downloaded).path());
    const actual = parseCiv5Map(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), 'result.Civ5Map');
    assert.equal(actual.name, name);
    assert.equal(actual.scenarioDataPresent, true);
    assert.deepEqual(actual.startLocations, expected.startLocations);
    assert.deepEqual(actual.tiles, expected.tiles);
  };
  const load = async buffer => {
    const expected = parseCiv5Map(buffer, 'fixture.Civ5Map');
    await page.locator('input[accept*="civ5map"]').first().setInputFiles({
      name: 'fixture.Civ5Map', mimeType: 'application/octet-stream', buffer: Buffer.from(buffer),
    });
    await page.getByText(expected.name, { exact: true }).first().waitFor();
    return expected;
  };
  await page.goto(process.argv[2] || 'http://127.0.0.1:3046/Excogitare/legacy/', { waitUntil: 'networkidle' });
  page.setDefaultTimeout(7000);
  const bytes = createScenarioMap();
  const first = await load(bytes);
  await checkDownload(first);
  await click('Create');
  await click('Iterate');
  await click('Named checkpoints');
  await click('Save current');
  await click('Explore');
  await page.locator('.editable-map-name:visible').first().click();
  await click('Edit details');
  await page.locator('.metadata-name-field input:visible').fill('Updated');
  await click('Save changes');
  await click('Create');
  await click('Iterate');
  await page.locator('.checkpoint-list').getByText('Restore', { exact: true }).click();
  await checkDownload(first);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await checkDownload(first, 'Updated');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await checkDownload(first);
  const other = structuredClone(first);
  other.name = 'Second';
  other.tiles[0].elevation = 1;
  other.startLocations[0].x = 0;
  await click('Explore');
  page.once('dialog', dialog => dialog.accept());
  const second = await load(updateCiv5Map(bytes, other));
  await checkDownload(second);
  assert.equal(await page.locator('.checkpoint-list button').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true);
} finally {
  await browser.close();
}
