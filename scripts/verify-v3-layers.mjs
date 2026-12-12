// Run against a local V3 preview with Playwright and Chromium installed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:3033/';
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });

try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => document.body.hasAttribute('data-fit-sidebar') &&
    document.body.getAttribute('aria-busy') !== 'true');

  const trigger = page.locator('#layers-button');
  const drawer = page.locator('#layers-menu');
  const picker = page.locator('#menu-layer-map-view');
  const focus = () => page.evaluate(() => document.activeElement.id);
  const pixels = () => page.locator('#map').evaluate(canvas => canvas.toDataURL());
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))));

  for (const [width, height] of [[1440, 900], [1280, 720], [980, 600], [900, 480], [645, 853]]) {
    await page.setViewportSize({ width, height });
    await settle();
    const pull = await trigger.boundingBox();
    const snapshot = await page.locator('.world-card').first().boundingBox();
    assert.equal(pull.x, snapshot.x);
    assert.equal(pull.width, snapshot.width);
    assert.equal(snapshot.y - pull.y - pull.height, 12);

    const before = await pixels();
    await trigger.click();
    await settle();
    const left = await page.locator('.panel').boundingBox();
    const right = await drawer.boundingBox();
    for (const key of ['width', 'height', 'y']) assert.ok(Math.abs(left[key] - right[key]) < .01, key);
    assert.ok(Math.abs(width - right.x - right.width - left.x) < .01);
    assert.ok(await page.locator('.shelf').evaluate(shelf => shelf.inert));
    assert.ok(await page.locator('.layer-sections').evaluate(list => list.scrollHeight <= list.clientHeight));
    assert.equal(await drawer.getByRole('switch').count(), 15);
    assert.ok(await pixels() === before, 'Opening the drawer moved or changed the map');
    await picker.click();
    const field = await picker.boundingBox();
    const options = await page.locator('#setting-options').boundingBox();
    assert.ok(Math.abs(field.x + field.width - options.x - options.width) < 1);
    assert.ok(Math.abs(options.y - field.y - field.height - 6) < 1);
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'menu-layer-map-view');
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'layers-button');
    assert.ok(!await page.locator('.shelf').evaluate(shelf => shelf.inert));
    assert.ok(await pixels() === before, 'Dismissing the drawer changed the map');
  }

  await page.locator('#refine-tab').click();
  await trigger.press('Enter');
  await picker.click();
  await page.locator('#setting-options [data-value=movement]').click();
  assert.ok(await drawer.isVisible());
  assert.ok(await page.locator('.layer-legend').isVisible());
  const grid = drawer.getByRole('switch', { name: 'Hex grid' });
  const original = await pixels();
  await grid.check();
  assert.ok(await pixels() !== original, 'Grid did not render');
  await drawer.getByRole('button', { name: 'Close Layers' }).click();
  await trigger.click();
  assert.ok(await grid.isChecked());
  await page.setViewportSize({ width: 390, height: 760 });
  await page.locator('#mobile-save').waitFor();
  assert.ok(!await drawer.isVisible() && !await trigger.isVisible());
  assert.deepEqual(errors, []);
  console.log('V3 drawer geometry, map pixels, nested menus, switches and mobile checks passed.');
} finally {
  await browser.close();
}
