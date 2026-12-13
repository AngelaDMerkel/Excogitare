import { insanityLandscape, type Regime } from './insanity-plan.ts';
import type { ContactPlan } from './contact.ts';
import { narrativeProfile } from '../narrative-map-types.ts';
import { DEFAULT_GENERATION_OPTIONS, MAP_PRESETS, resolveMapDimensions, type MapGenerationOptions, type MapPresetId } from '../map-generator.ts';
import { generationRecipeFromOptions, type GenerationRecipe } from '../generation-recipe.ts';
import type { GenerationConstraintPayload } from '../generation-constraints.ts';
import { advancedRecipe, choose, randomStream, type V3Request, type StandardParameters } from './request.ts';
import { deterministicPassSeed } from '../generation-pass-graph.ts';
import { noise } from './spatial.ts';
import { HEX_ROW_HEIGHT } from '../generation-space.ts';
export type V3Plan = { regime?: Regime; contact: ContactPlan; asymmetric: boolean; version: 1; seed: string; premise: string; isolationMechanism: 'OPEN' | 'OCEAN' | 'PASSES' | 'DRY_INTERIOR'; recipe: GenerationRecipe; homelands: { x: number; y: number }[]; minimumOpeningLand: number; resourceFloor: number; competition: number; isolationStrength: number };
// A continuous affinity keeps neighbouring settings related, with a
// repeatable weighted choice among every compatible native model.
function selectFoundation(p: StandardParameters, seed: string, water: number, peaks: number, competition: number, contact: ContactPlan | undefined, exclude: Set<MapPresetId>) {
  const random = randomStream(seed, 'foundation');
  const affinity = (preset: MapPresetId) => {
    switch (preset) {
      case 'LONELY_OCEANS': return 0; // This model drops all minor starts.
      case 'THREE_REALMS': return p.players === 3 ? 1 : 0;
      case 'UNEQUAL_REALMS': return p.openings === 'ASYMMETRIC' ? 4 : 0;
      case 'ICEHOUSE_EARTH': return p.climate === 'COLD' ? 5 : 0;
      case 'MONSOON_CONTINENTS': return ['HOT','WARM'].includes(p.climate) ? 3 : .5;
      case 'ASTRAL_PANGAEA': case 'MYTHIC_REGIONS': case 'WILD_REGIONS':
      case 'RIFTWORLD': case 'LABYRINTH': return p.regionalVariety === 'DRAMATIC' ? 4 : .65;
      case 'SHATTERED_BASINS': case 'SHATTERED_ARCHIPELAGO': case 'PENINSULA_REALM':
        return p.isolation === 'HIGH' || p.isolation === 'EXTREME' ? 2.5 : 1;
      default: return 1;
    }
  };
  const weighted = MAP_PRESETS.filter(preset => !exclude.has(preset.id)).map(preset => {
    const envelope = narrativeProfile(preset.id).parameterEnvelope;
    // Outside its native sea-level range a model may have to fill its
    // channels or drown the islands that define it. Prefer compatible
    // models, allowing a small margin at the ends of the slider.
    const [low, high] = envelope.water;
    const mismatch = Math.abs(envelope.preferredWater - water);
    const excess = Math.max(0, low - water, water - high);
    const fit = excess > 7 ? 0 : Math.exp(-mismatch / 16 - excess / 4 - Math.abs(envelope.preferredMountains - peaks) / 16);
    const strategic = preset.engine === 'POLIS' ? .3 + competition * 2.7 : 1;
    if (!contact) return { preset, weight: affinity(preset.id) * fit * strategic };
    const fragmented = ['CONTINENTS','EARTHSEA','TECTONIC_CONTINENTS','RIFT_REALMS','RIFTWORLD','MYTHIC_REGIONS','DYNAMIC_EARTH','WILD_REGIONS'].includes(preset.id);
    const island = ['SHATTERED_ARCHIPELAGO','ISLAND_ARC_EARTH','ARCHIPELAGO','THALASSIC_LEAGUE'].includes(preset.id);
    let preference = 1;
    if (contact === 'BLOCS' || contact === 'FRONTIER') preference = fragmented ? 4 : island ? 1.5 : .58;
    if (contact === 'SCATTERED') preference = island ? 6 : fragmented ? 2 : .35;
    if (contact === 'SHARED') preference = island ? .25 : fragmented ? .7 : 1.4;
    // Dramatic regions, isolation and a split population can all favour
    // the same model. Dampen only overlapping preferences so other
    // compatible ways to separate players retain a chance.
    const intent = affinity(preset.id) * strategic;
    const combined = intent > 1 && preference > 1
      ? Math.max(intent, preference) * Math.pow(Math.min(intent, preference), .25)
      : intent * preference;
    return { preset, weight: fit * combined };
  }).filter(item => item.weight > 0);
  if (!weighted.length) throw new Error('No remaining model fits the requested sea level and population.');
  let target = random() * weighted.reduce((sum, item) => sum + item.weight, 0);
  return (weighted.find(item => (target -= item.weight) <= 0) ?? weighted[0]).preset;
}

export function compileV3Plan(request: V3Request, exclude = new Set<MapPresetId>()): V3Plan {
  const regime = request.generationStyle === 'INSANITY' ? insanityLandscape(request.seed).regime : undefined;
  const identity = (label: string) => regime ? { regime, premise: regime + ' · ' + label } : { premise: label };
  if (request.mode === 'ADVANCED') { const recipe = advancedRecipe(request); return { version: 1, contact: 'NATIVE', asymmetric: false, seed: request.seed, ...identity(MAP_PRESETS.find(p => p.id === recipe.mapType)!.label), isolationMechanism: recipe.settings.waterPercent > 60 ? 'OCEAN' : 'OPEN', recipe, homelands: [], minimumOpeningLand: 7, resourceFloor: 1, competition: .5, isolationStrength: .5 }; }
  const p = request.parameters, random = randomStream(request.seed, 'plan');
  const waterLevel = ['MINIMAL', 'LOW', 'MODERATE', 'HIGH', 'OCEANIC'].indexOf(p.water);
  // Relative controls span a band. Native topology and the seed decide the
  // exact coastline budget, independently of climate and content choices.
  const sea = randomStream(request.seed, 'sea-level');
  const water = [7, 27, 48, 68, 82][waterLevel] + Math.round((sea() - .5) * (waterLevel === 4 ? 6 : 10));
  const mountains = { NONE: 0, FEW: 6, MODERATE: 15, MANY: 27, EXTREME: 38 }[p.mountains];
  const isolation = ['OPEN', 'LOW', 'MODERATE', 'HIGH', 'EXTREME'].indexOf(p.isolation) / 4;
  const competition = ['LOW', 'MODERATE', 'HIGH', 'INTENSE'].indexOf(p.competition) / 3;
  const mechanism = isolation < .4 ? 'OPEN' : water >= 60 ? 'OCEAN' : mountains >= 20 ? 'PASSES' : 'DRY_INTERIOR';
  const contactRoll = randomStream(request.seed, 'contact')();
  const separation = (isolation - .5) * .48 + (water - 48) / 140 - (competition - .33) * .25;
  const preference = contactRoll + separation;
  const contact: ContactPlan = request.generationStyle === 'CLASSIC' || p.players < 3 || water < 20 ? 'NATIVE' :
    preference < .26 ? 'SHARED' : preference < .48 ? 'NATIVE' :
    preference < .7 && p.players >= 4 ? 'BLOCS' : preference < .94 ? 'FRONTIER' : 'SCATTERED';
  const preset = selectFoundation(p, request.seed, water, mountains, competition, request.generationStyle === 'CLASSIC' ? undefined : contact, exclude);
  const abundance = p.challenge === 'GENTLE' ? 'ABUNDANT' : p.challenge === 'HARSH' ? 'SCARCE' : 'STANDARD';
  const options: MapGenerationOptions = { ...DEFAULT_GENERATION_OPTIONS, engine: preset.engine, preset: preset.id, seed: request.seed, size: p.size, geometry: p.geometry, players: p.players, cityStates: p.players, style: 'REALISTIC', wrapType: 'NONE', waterPercent: water, mountainPercent: mountains, climate: ['COLD', 'COOL'].includes(p.climate) ? 'COOL' : ['WARM', 'HOT'].includes(p.climate) ? 'HOT' : 'TEMPERATE', rainfall: mechanism === 'DRY_INTERIOR' && isolation > .6 ? 'ARID' : choose(['NORMAL', 'WET'] as const, random), climateRealism: true, regionClimateLogic: 'ORDERED', regionContrast: p.regionalVariety === 'DRAMATIC' ? 'EXTREME' : p.regionalVariety === 'UNIFORM' ? 'BLENDED' : 'VARIED', granularity: p.regionalVariety === 'DRAMATIC' ? 'VERY_HIGH' : p.regionalVariety === 'UNIFORM' ? 'LOW' : 'FAIR', bonusAbundance: abundance, strategicAbundance: abundance, luxuryAbundance: abundance, balance: 'STANDARD', startQuality: 'STANDARD', strategicBalance: false, polisExpansionPressure: competition > .6 ? 'IMMEDIATE' : competition < .2 ? 'RELAXED' : 'STANDARD', polisContestedResourcePercent: Math.round(15 + competition * 65), polisChokepointDensity: Math.round(isolation * 80), polisSymmetry: 'EQUIVALENT', wonderCount: Math.max(2, Math.round(p.players / 2)), dominantTerrains: [] };
  if (p.regionalVariety === 'DRAMATIC') {
    options.regionClimateLogic = 'INFLUENCED';
    options.fantasticality = 'UNBOUND';
    options.plateActivity = 'VIOLENT';
  }
  if (p.openings === 'ASYMMETRIC') options.polisSymmetry = 'ASYMMETRIC';
  if (p.climate === 'HOT' && water <= 28) options.rainfall = 'ARID';
  if (preset.riverDensity) options.riverDensity = preset.riverDensity;
  if (regime) {
    options.style = 'FANTASTICAL';
    options.fantasticality = 'UNBOUND';
    options.plateActivity = 'VIOLENT';
    options.regionClimateLogic = 'INFLUENCED';
    if (regime === 'Cloud forests') { options.rainfall = 'WET'; options.riverDensity = 'DENSE'; }
    if (regime === 'Salt wastes') { options.rainfall = 'ARID'; options.riverDensity = 'SPARSE'; }
  }
  const { width, height } = resolveMapDimensions(options.size, options.geometry), homelands: V3Plan['homelands'] = [];
  // Farthest-point sampling supplies varied starting regions, not a fixed ring.
  const spread = 1 - competition * .23 + (isolation - .5) * .16;
  for (let i = 0; i < p.players; i++) {
    const candidates = Array.from({ length: 48 }, () => ({ x: Math.round(width * (.5 + (random() - .5) * .78 * spread)), y: Math.round(height * (.5 + (random() - .5) * .72 * spread)) }));
    const distance = (point: { x: number; y: number }) => homelands.length ? Math.min(...homelands.map(other => Math.hypot(point.x - other.x, (point.y - other.y) * HEX_ROW_HEIGHT))) : 1;
    candidates.sort((a, b) => distance(b) - distance(a)); homelands.push(candidates[0]);
  }
  return { version: 1, contact, asymmetric: p.openings === 'ASYMMETRIC', seed: request.seed, ...identity(preset.label), isolationMechanism: mechanism, recipe: generationRecipeFromOptions(options), homelands, minimumOpeningLand: p.challenge === 'GENTLE' ? 15 : 12, resourceFloor: p.challenge === 'GENTLE' ? 3 : p.challenge === 'HARSH' ? 1 : 2, competition, isolationStrength: isolation };
}
export function homelandConstraints(plan: V3Plan): GenerationConstraintPayload | undefined {
  if (!plan.homelands.length) return undefined;
  const { width, height } = resolveMapDimensions(plan.recipe.settings.size, plan.recipe.settings.geometry), n = width * height;
  const constraints: GenerationConstraintPayload = { schemaVersion: 1, width, height, adapter: ({ EXCOGITARE: 'EXCOGITARE_FIELDS', ECCENTRIC: 'ECCENTRIC_GRAPH', PHYSICAL: 'PHYSICAL_BOUNDARY', POLIS: 'POLIS_STRATEGIC' } as const)[plan.recipe.engine], topology: new Int8Array(n).fill(-1), elevation: new Int8Array(n).fill(-1), terrain: new Int16Array(n).fill(-1), feature: new Int16Array(n).fill(-1), hydrologyMask: new Uint8Array(n), rivers: new Uint8Array(n), contentMask: new Uint8Array(n), startsMask: new Uint8Array(n), scenarioMask: new Uint8Array(n), semantics: [], sourceStarts: [], constrainedChannels: ['TOPOLOGY', 'ELEVATION'] };
  // Influence native fields, plates and strategic anchors without stamping
  // guaranteed circular islands onto whichever water happens to lie below them.
  const radius = Math.max(4, Math.sqrt(n * (1 - plan.recipe.settings.waterPercent / 100) / plan.homelands.length) / 3);
  const seed = deterministicPassSeed(plan.seed, 'V3:homelands', 1);
  for (const [player, point] of plan.homelands.entries()) {
    const members: number[] = [];
    for (let y = Math.max(0, Math.floor(point.y - radius * 1.3)); y <= Math.min(height - 1, Math.ceil(point.y + radius * 1.3)); y++) {
      for (let x = Math.max(0, Math.floor(point.x - radius * 1.3)); x <= Math.min(width - 1, Math.ceil(point.x + radius * 1.3)); x++) {
        if (Math.hypot(x - point.x, y - point.y) <= radius * (.75 + noise(x / 4, y / 4, seed + player) * .5)) members.push(y * width + x);
      }
    }
    constraints.semantics.push({ id: `v3-homeland-${player}`, sourceSemanticId: `v3:homeland:${player}`, objectKind: plan.recipe.engine === 'POLIS' ? 'STRATEGIC_REGION' : 'CONTINENT', policy: 'FUNCTION', hard: false, tileIndices: members, anchorIndex: point.y * width + point.x, relatedAnchors: [] });
  }
  return constraints;
}
