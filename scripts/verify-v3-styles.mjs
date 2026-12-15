// Run against a built V3 preview with an optional screenshot directory.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const click = selector => page.locator(selector).click();
const preference = () => page.locator('#generation-style').inputValue();
const active = () => page.evaluate(() => [current.historyId, current.v3?.request.generationStyle, current.v3?.version]);
const ready = () => page.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))));
const choose = async value => {
  await click('#menu-generation-style');
  await click('#setting-options [data-value="' + value + '"]');
  assert.equal(await preference(), value);
};
const frame = () => page.locator('.panel').boundingBox();
// The gap between the caption and the value must be part of the hit area too.
async function openRow(selector) {
  const trigger = page.locator(selector);
  const caption = page.locator('.generation-field').filter({ has: trigger }).locator('label');
  const label = await caption.boundingBox();
  const field = await trigger.boundingBox();
  await page.mouse.click((label.x + label.width + field.x) / 2, field.y + field.height / 2);
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true', selector + ' row click');
  const offsets = await trigger.evaluate(button => {
    const menu = document.getElementById('setting-options');
    const selected = menu.querySelector('[aria-selected=true]');
    const textRight = element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().right;
    };
    const right = element => element.getBoundingClientRect().right;
    const value = textRight(button.querySelector('.select-value'));
    return {
      popup: right(button) - right(menu),
      width: Math.max(button.getBoundingClientRect().width, 128) - menu.getBoundingClientRect().width,
      check: right(button.querySelector('.select-arrow svg')) - right(selected.querySelector('.select-check svg')),
      choices: Math.max(...Array.from(menu.querySelectorAll('.select-option-name'), name => Math.abs(textRight(name) - value))),
    };
  });
  for (const [part, delta] of Object.entries(offsets)) assert.ok(Math.abs(delta) < 1, selector + ' ' + part + ' shifted by ' + delta);
}
async function checkQuietControls() {
  const initial = await frame();
  await openRow('#menu-standard-players');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#standard-players').inputValue(), '6');
  await click('#advanced-options > summary');
  await settle();
  await openRow('#menu-advanced-preset');
  await click('#setting-options [data-value=DYNAMIC_EARTH]');
  await click('#legacy-engine-group > summary');
  assert.match(await page.locator('#advanced-generation > .legacy-group:first-child summary').innerText(), /2 saved/);
  await openRow('#menu-advanced-plateActivity');
  await click('#setting-options [data-value=QUIET]');
  assert.equal(await page.locator('#advanced-status').innerText(), '3 saved');
  // Reset also clears remembered choices for engines that aren't currently shown.
  await click('#advanced-generation > .legacy-group:first-child summary');
  await click('#menu-advanced-engine');
  await click('#setting-options [data-value=ECCENTRIC]');
  assert.equal(await page.locator('#advanced-status').innerText(), '1 saved');
  await click('#reset-advanced');
  assert.ok(await page.locator('#advanced-status').isHidden());
  assert.equal(await page.locator('#advanced-engine').inputValue(), '__AUTO__');
  await page.locator('#generate-panel').getByRole('button', { name: /^Undo/ }).click();
  assert.equal(await page.locator('#advanced-engine').inputValue(), 'ECCENTRIC');
  await click('#menu-advanced-engine');
  await click('#setting-options [data-value=PHYSICAL]');
  assert.deepEqual(await page.evaluate(() => window.V3GenerationControls.read().options),
    { engine: 'PHYSICAL', preset: 'DYNAMIC_EARTH', plateActivity: 'QUIET' });
  assert.equal(await page.locator('#advanced-status').innerText(), '3 saved');
  await click('#reset-advanced');
  await click('#menu-advanced-style');
  await click('#setting-options [data-value=REALISTIC]');
  assert.equal(await page.locator('#reset-advanced').innerText(), 'Reset');
  await click('#reset-advanced');
  await click('#advanced-options > summary');
  await settle();
  assert.equal(await page.locator('#standard-players').inputValue(), '6');
  await click('#menu-standard-players');
  await click('#setting-options [data-value="4"]');
  await click('#refine-tab');
  await settle();
  await openRow('#menu-refine-selection');
  await page.keyboard.press('Escape');
  await openRow('#menu-refine-preset');
  await page.keyboard.press('Escape');
  await click('#layers-button');
  await settle();
  await openRow('#menu-layer-map-view');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.deepEqual(await frame(), initial);
  await click('#generate-tab');
  await settle();
}
async function roll(seed, action, expected) {
  const before = await active();
  // Keep the actual client and worker. Replace just the next seed draw.
  await page.evaluate(seed => {
    const uuid = crypto.randomUUID;
    crypto.randomUUID = () => { crypto.randomUUID = uuid; return seed; };
  }, seed);
  if (action.startsWith('#')) await click(action);
  else {
    await page.mouse.click(3, 3);
    await page.keyboard.press(action);
  }
  await ready();
  const [id, style, version] = await active();
  assert.notEqual(id, before[0], await page.locator('#toast').textContent());
  assert.equal(style, expected);
  assert.equal(version, style === 'CLASSIC' ? '5' : '6');
  assert.equal(await page.evaluate(() => current.v3.request.seed), seed);
  assert.match(await page.locator('#generation-summary').textContent(), style === 'CLASSIC' ? /Classic ·/ : /Strategic ·/);
}
try {
  await page.goto(process.argv[2] || 'http://127.0.0.1:3036/', { waitUntil: 'networkidle' });
  await ready();
  assert.equal(await preference(), 'CLASSIC');
  for (const [width, height] of [[1440,900],[1280,720],[980,600],[900,480],[645,853]]) {
    await page.setViewportSize({ width, height });
    await settle();
    const standard = await frame();
    const trigger = await page.locator('#menu-generation-style').boundingBox();
    const players = await page.locator('#menu-standard-players').boundingBox();
    assert.equal(trigger.x, players.x);
    assert.equal(trigger.width, players.width);
    assert.ok(trigger.y + trigger.height < players.y);
    assert.ok(await page.locator('.panel-scroll').evaluate(p => p.scrollHeight <= p.clientHeight + 1));
    await openRow('#menu-generation-style');
    const menu = await page.locator('#setting-options').boundingBox();
    assert.ok(Math.abs(menu.x + menu.width - trigger.x - trigger.width) < 1 && Math.abs(menu.y - trigger.y - trigger.height - 6) < 1);
    assert.deepEqual(await page.locator('#setting-options [role=option]').allTextContents(), ['Classic','Strategic','Random']);
    await page.keyboard.press('Escape');
    await click('#advanced-options > summary');
    await settle();
    assert.deepEqual(await frame(), standard);
    assert.deepEqual(await page.locator('#menu-generation-style').boundingBox(), trigger);
    await click('#menu-advanced-preset');
    await click('#setting-options [data-value=DYNAMIC_EARTH]');
    await settle();
    assert.ok(await page.locator('.panel-scroll').evaluate(p => p.scrollHeight <= p.clientHeight + 1), 'Advanced World overflow at ' + height);
    await click('#reset-advanced');
    await click('#refine-tab');
    await settle();
    assert.deepEqual(await frame(), standard);
    assert.equal(await page.locator('#menu-generation-style').isVisible(), false);
    assert.deepEqual(await page.locator('#refine-panel .studio-rows label').allTextContents(),
      ['Selection', 'Preset', 'Terrain', 'Relief', 'Vegetation', 'Water', 'Resources', 'Strength']);
    assert.equal(await page.locator('#refine-selection').inputValue(), 'Click or drag');
    assert.equal(await page.locator('#refine-preset').inputValue(), 'Adaptive');
    assert.equal(await page.locator('#refine-panel details:visible').count(), 0);
    const action = page.locator('.rf-ready button.primary');
    assert.equal(await action.innerText(), 'Regenerate');
    assert.ok(await action.isDisabled(), 'Opening Refine must not preselect an area');
    const selection = await page.locator('#menu-refine-selection').boundingBox();
    const strength = await page.locator('#menu-refine-strength').boundingBox();
    const footer = await page.locator('.refine-footer').boundingBox();
    for (const field of [selection, strength]) {
      assert.ok(Math.abs(field.x - trigger.x) < 1 && Math.abs(field.width - trigger.width) < 1);
      assert.ok(field.y + field.height <= footer.y + 1, 'All eight Refine controls should fit above Regenerate');
    }
    assert.ok(footer.y + footer.height <= standard.y + standard.height + 1);
    await click('#generate-tab');
    await click('#advanced-options > summary');
  }
  await page.setViewportSize({ width:1440, height:900 });
  await settle();
  await checkQuietControls();
  const initial = await frame();
  await roll('comparison-11', 'g', 'CLASSIC');
  const first = await active();
  await click('#menu-generation-style');
  await page.mouse.move(4,4);
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] + '/generation-style.jpg', quality: 92 });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await preference(), 'STRATEGIC');
  assert.deepEqual(await active(), first);
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  assert.equal(await preference(), 'STRATEGIC');
  assert.deepEqual(await active(), first);
  await roll('field-check-2', '#surprise', 'STRATEGIC');
  await choose('RANDOM');
  await roll('comparison-11', '#surprise', 'CLASSIC');
  await roll('v3-random-9', 'r', 'STRATEGIC');
  assert.equal(await preference(), 'RANDOM');
  assert.deepEqual(await frame(), initial);
  await page.locator('.world-card').nth(1).click();
  assert.equal(await preference(), 'RANDOM');
  assert.equal((await active())[1], 'CLASSIC');
  await click('.prototype-info summary');
  await click('#use-map-settings');
  assert.equal(await preference(), 'CLASSIC');
  await click('.prototype-info summary');
  await click('#undo-map-settings');
  assert.equal(await preference(), 'RANDOM');
  await click('#advanced-options > summary');
  await choose('CLASSIC');
  await click('#menu-advanced-style');
  await click('#setting-options [data-value=FANTASTICAL]');
  await choose('STRATEGIC');
  assert.equal(await page.locator('#advanced-style').inputValue(), 'FANTASTICAL');
  await click('#reset-advanced');
  assert.equal(await preference(), 'STRATEGIC');
  await choose('CLASSIC');
  const old = await active();
  await page.evaluate(() => {
    document.getElementById('surprise').click();
    if (!document.getElementById('generation-style').disabled) throw new Error('Style still enabled during generation');
    document.getElementById('surprise').click();
  });
  await ready();
  assert.deepEqual(await active(), old);
  await page.setViewportSize({ width:390, height:760 });
  await settle();
  assert.equal(await page.locator('#menu-generation-style').isVisible(), false);
  await roll('v3-random-7', '#mobile-randomise', 'CLASSIC');
  const download = page.waitForEvent('download');
  await click('#mobile-save');
  assert.match((await download).suggestedFilename(), /[.]Civ5Map$/);
  assert.deepEqual(errors, []);
  console.log('Quiet controls, style menu, layout, shortcuts, persistence, Random, history, Advanced, cancellation and mobile passed.');
} finally { await browser.close(); }
