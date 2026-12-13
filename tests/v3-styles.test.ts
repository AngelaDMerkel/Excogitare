import assert from 'node:assert/strict';
import test from 'node:test';
import { generateV3, GENERATOR_VERSIONS } from '../lib/v3/generate.ts';
import { normalizeV3Request } from '../lib/v3/request.ts';
import { serializeCiv5Map } from '../lib/civ5-map.ts';

test('Classic is the default, all modes reject unknown styles and World character is independent', () => {
  for (const mode of ['STANDARD', 'ADVANCED', 'RANDOMISE']) {
    assert.equal(normalizeV3Request({ mode }, 'example').generationStyle, 'CLASSIC');
    for (const generationStyle of ['OTHER', '', null, 3]) {
      assert.throws(() => normalizeV3Request({ mode, generationStyle }, 'example'), /generation style/);
    }
  }
  const request = normalizeV3Request({ mode: 'ADVANCED', generationStyle: 'STRATEGIC', options: { style: 'FANTASTICAL', seed: 'example' } });
  assert.ok(request.mode === 'ADVANCED');
  assert.equal(request.generationStyle, 'STRATEGIC');
  assert.equal(request.options.style, 'FANTASTICAL');
});

test('Random selects all three revisions reproducibly without changing Randomise parameters', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const seed = 'style-' + i;
    const random = normalizeV3Request({ mode: 'RANDOMISE', generationStyle: 'RANDOM' }, seed);
    seen.add(random.generationStyle);
    for (const generationStyle of ['CLASSIC', 'STRATEGIC', 'INSANITY']) {
      const explicit = normalizeV3Request({ mode: 'RANDOMISE', generationStyle }, seed);
      assert.deepEqual(explicit, { ...random, generationStyle });
    }
    assert.equal(normalizeV3Request({ mode: 'ADVANCED', generationStyle: 'RANDOM', options: { seed } }).generationStyle, random.generationStyle);
  }
  assert.deepEqual(seen, new Set(['CLASSIC', 'STRATEGIC', 'INSANITY']));
});

test('The same settings retain distinct Classic and Strategic plans, maps and replayable requests', () => {
  const input = { mode: 'STANDARD', seed: 'field-check-2' };
  const classic = generateV3(input);
  const strategic = generateV3({ ...input, generationStyle: 'STRATEGIC' });
  assert.equal(classic.provenance.version, '5');
  assert.equal(strategic.provenance.version, '6');
  assert.equal(classic.provenance.plan.recipe.mapType, 'PANGAEA');
  assert.equal(strategic.provenance.plan.recipe.mapType, 'EARTHSEA');
  assert.equal(classic.provenance.climate.provinces, undefined);
  assert.ok(strategic.provenance.climate.provinces?.length);
  assert.notEqual(classic.provenance.inputHash, strategic.provenance.inputHash);
  assert.notDeepEqual(classic.map.startLocations, strategic.map.startLocations);
  const result = generateV3({ ...input, generationStyle: 'RANDOM' });
  const { request, version } = result.provenance;
  assert.equal(version, GENERATOR_VERSIONS[request.generationStyle]);
  const expected = request.generationStyle === 'CLASSIC' ? classic : strategic;
  assert.deepEqual(result.provenance, expected.provenance);
  assert.deepEqual(serializeCiv5Map(result.map), serializeCiv5Map(expected.map));
  assert.deepEqual(generateV3(structuredClone(request)).map.tiles, expected.map.tiles);
});
