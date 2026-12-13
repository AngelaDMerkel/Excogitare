# V3 natural geography

## Contract

- Reproduce Aster Shores from the reported Standard request and seed `6ee2727c-3fe8-46b7-932f-e0fdaba5ffbd`. Candidate two has the reported ring. Inspect each candidate before subsequent retries and compare with `c0b322c`.
- Derive the inland sea shores and strategic crossings from the terrain in physical hex space before settling climate, resources or starts. Preserve the requested native type, land and water budget, protected cells, settlement access and useful crossing choices. Keep the existing legacy generation contract.
- Inspect both land and water on the finished grid, including enclosed seas, clipped continents and wrapped edges. Detect oversized artificial rings, excessive symmetry, repeated templates and uniformly narrow corridors. Guard small islands, legitimate small atolls, irregular water bodies and short strategic necks against false rejection. Validate the actual result before admitting a candidate.
- Retain the existing controls, worker, history, imported maps, Refine, layers and geography-only exports. Version new results. Avoid editing or rejecting saved maps on load. No new UI modes or repair actions.
- Compare the same seeds and settings before and after across all 33 native models. Review actual silhouettes, report defects honestly, and test determinism, access, placement, export, fit, extreme geometries, browser behavior, builds and the Alpine runtime.

## Evidence

Verified for generator revision 5 and the scoped checks below. The old check passed the reported map with zero inspected components. The previous comparison measured variety and route counts, leaving shape quality unresolved.

### Aster Shores

The reported map is candidate two of the Huge, two-player, high-water roll. A fresh replay can choose a different candidate. The regression fixture preserves candidate two directly from the old generator. Its central sea covered 5,729 of 10,240 tiles. The revised evaluator rejects all three old candidates for an oval sea and a long uniform strip. With the exact same geography seeds, all three new candidates retain 7,475 water tiles, separate substantial inland seas and navigable crossings.

| Candidate | Old longest uniform run | Revised run | Revised components inspected |
|---|---:|---:|---:|
| 1 | 35 | 14 | 6 |
| 2, reported | 39 | 13 | 6 |
| 3 | 43 | 16 | 4 |

![Aster Shores, newly selected first candidate with two planned openings](../images/v3-aster-shores.jpg)

The finished worker-selected roll uses candidate one. The original two-player request still selects Inland Sea Crossroads. No mountain tiles were introduced. The download retained 7,475 water tiles and six measured sea bottleneck tiles. Several tiles can belong to a single passage. Civ V chooses its own starting positions on loading an ordinary map.

### Generation and validation

- Eccentric uses the local polygon substrate, drainage divides and competing flood fronts to resolve the shore at the required water total. Each catchment has a terrain-selected source. Candidate links follow the saddles between actual neighbours. Two to four basins fit the canvas and shore budget. No perimeter ellipse or prescribed transverse wall is used on this V3 path. The older editor retains its legacy replay.
- An actual navigable strait must split a water component when blocked. A retained canal site must be passable, free of starts, wonders and improvements, and reach two distinct enclosed bodies of navigable water. The climate pass protects connected approaches from freezing. An invalid candidate cannot be accepted by the fallback. Advanced keeps the chosen model. Standard retains its existing compatible-model retry policy.
- Physical resolves local plate deformation before computing uplift and flooding its interior basin. Polis follows lower-cost ground between strategic anchors with varying route widths. Ecological Transect connects the biome centres over the local terrain. The field engine retains its existing branching growth. No extra Generate or Refine controls were added.
- Coastline assessment revision 2 examines connected land and water, including boundary and wrapped components. It uses visible coastline samples, identifies large or repeated filled ovals, recognises identical translated, rotated or reflected footprints, and checks long same-width runs on three grid axes. Map-wide reflection and half-turn comparisons use shoreline tiles. Small lagoons inside complete hollow islands and supported volcanic peaks keep their exceptions. Unit cases include both media and seams.
- Limits are intentional. Ellipse fitting requires sufficient visible shoreline and excludes winding shapes. Whole-map symmetry checks require substantial coverage and near-exact agreement. Repetition checks cannot identify every distorted copy. Short straight runs and some angular transitions remain visible. There is no guarantee of naturalism or game balance on every seed.

### Visual review

Run `node --experimental-strip-types scripts/compare-v3-coastlines.mjs /path/to/baseline /path/to/pairs.json` with the lib directory extracted from `c0b322c`. The Aster Shores comparisons pin each native candidate before climate and placement. The catalogue pairs compare accepted outcomes of the same Advanced request at Tiny with seed `v3-catalogue` and Small with seed `geography-review`. Each version can select its own viable candidate. Fourteen of the 66 pairs selected different candidate numbers.

- Reviewed all 33 pairs in both sets. The old check measured zero components on 21 of 33 maps in each set. Every revised map had at least one component inspected. Sixteen map types changed land/water layout in both sets. The other seventeen kept their original land/water layouts in these samples.
- The most consequential change was Inland Sea Crossroads. Both original examples had the same dominant oval. The revised maps divide the water among irregular basins. Inland Supercontinent lost its circular central shoreline. Several Polis and Physical coasts are less rigid. Rival Continents still has an intentional bilateral layout, and short linear sections remain in Scarred Pangaea, Monsoon Continents and some very wet Crossroads rolls. Some uniform runs increased, including Monsoon Continents at Tiny from 8 to 13 tiles. The automated pass is not a human preference score.

### Verification and compatibility

- All 361 domain and fit tests passed, including fixed candidates, forced land and water, narrow canvases, routing, ice, real starts, legality and binary round trips. All 109 catalogue, geometry and randomisation cases passed. Forty additional Tiny Crossroads requests used seeds `crossroads-review-0` to `-39`, two to four players, two minor starts, four geometries and 68–82% water. All were accepted within three attempts.
- The Chrome scripts checked desktop Randomise, the actual bundled worker, saved-file parsing, byte-identical downloads after reload, setting reuse, layers, hover, Refine preview and Apply, Undo, Redo, scenario import and mobile boundaries. Geometry checks run on newly generated worlds. Existing saved and imported maps remain intact, including edited maps with stale assessments. There is no automatic coastline repair or destructive migration.
- TypeScript and lint passed. Production and GitHub Pages builds, 24 rendered checks and the Alpine build and runtime including 24 rendered checks passed. The README and screenshot are updated. Final comparison covered the request, feature register, code, documentation and evidence. No Civ V playthrough, deployment or remote Git changes were performed.
