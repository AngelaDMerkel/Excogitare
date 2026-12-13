# World variety and regional refinement

## Contract

- Keep the existing Generate and Refine workspaces. Increase the range of ordinary rolls across the native generation models. Treat scarce springs, enclosing basins, mixed coasts, routes through barriers and contrasting opportunities as illustrations. Avoid a list of example worlds or a separate generator for each. Use the existing controls to shape a reproducible distribution of landforms and climate. Build at tile scale and measure actual terrain, connections and resources after placement. Retain balanced Standard starts by default. Make defensibility versus wealth an explicit choice. These settings describe geography and planned openings, without assigning empires or guaranteeing Civ V starting locations.
- Keep the request, worker, Randomise, history, setting reuse and map description consistent. Preserve existing Standard and Advanced inputs. Report incompatible requests without installing partial worlds.
- Retain source data through checkpoint restore, make edits undoable and prevent stale generation results from replacing a different document. Preserve existing scenario data when writing imported files. Keep generated downloads geography-only.
- Use the existing preview and Apply flow. Scope local operations to the explicit selection, show their effects, protect starts and reachable resources when redistributing, and guard connected waterways. Support a real passage, geographic selection, climate and regional regeneration. Retain the original generation assessment as stale after Apply. Do not silently repair outside the selection.
- Test determinism, map metrics, legality, Undo, import and export, layer and history behavior, and the visual result. Run domain and rendered tests, lint, type checks, production, Pages and Alpine. Update the guide and reconcile the final diff, risks and evidence with the register.

## Evidence

Verified for browser generation, editing and binary round trips. No Civ V playtest was performed.

### Shared generation

- Generator revision 4 keeps Standard and Advanced drafts separate. The Standard planner samples compatible native models using the requested sea level, terrain, climate, competition and model-specific ranges. The seed controls variation within the selected water band. A failed Standard candidate can retry on another model. Advanced retains the model and content produced by its engine. No example-specific world selector or alternative foundation remains.
- Standard blends the native climate fields with the actual surface. It preserves regional climate, relief and path influences, accounts for distance to water, evaporation and wind shadows, and keeps or removes whole river systems according to runoff and connectivity. Springs form on sheltered flat desert away from shores and river banks.
- Reachable land, actual route lengths, regional resource concentrations and single-tile bottlenecks influence the location of contested deposits. A bottleneck is a tile whose closure splits a land or navigable water component with at least eight tiles on either side. A long channel may contain several such tiles. This measures geographic opportunity. It cannot establish the quality of a battle.
- Balanced remains the Standard and Randomise default. Asymmetric requires at least one pair with a minimum three-point separation in overland exposure. Rough ground counts half within two reachable steps. Iron and horses remain available, with more bonuses and luxuries in the exposed opening. Secondary openings can have ordinary budgets. Neither naval danger nor unit combat is modelled.
- Map details records the model and seed. The existing Starting balance inspector calculates deposits and exposure for the displayed map. Old Standard history entries lacking the new Starts setting load Balanced. The editor retains original assessments as stale on Apply.

### Matched comparison

Run `node --experimental-strip-types scripts/compare-v3-worlds.mjs /path/to/baseline` with a checkout containing the original lib directory. Set `DETAIL=1` for individual rows. The comparison used main at `a85eedc`, seeds `comparison-0` through `comparison-15`, Tiny, four players and otherwise unchanged Standard settings. Both versions completed all 48 rolls. Each cell shows main followed by the branch.

| Settings | Distinct native models | Landmasses of at least five tiles | Maps with both land and sea bottlenecks | Terrain spread over 25% |
|---|---|---|---|---|
| Defaults | 2 → 10 | 1–9 → 1–11 | 11 → 12 | 0 → 1 |
| Hot, Minimal water, Harsh | 2 → 5 | 1–7 → 1 | 8 → 5 | 2 → 3 |
| High water, High isolation, Dramatic variety | 2 → 7 | 5–13 → 1–35 | 3 → 13 | 0 → 0 |

Dry maps changed from 23–74% desert and zero oasis tiles to 80–96% desert and 6–11 oasis tiles per map. Stronger extremes can reduce local diversity and increase opening terrain warnings despite equal resource budgets. Counts are observations on these seeds. The comparison does not predict fairness, player preferences or every size and setting.

### Editing and persistence

- Refine uses scoped tile copies and one change report for previews, with the source snapshot checked on Apply. An empty proposal leaves history untouched. Mountain ranges follow connected peaks and river selection uses the encoded edge graph. A pass must connect separate land components with the fewest eligible peaks and preserve headwaters. Regenerating climate or vegetation respects unchanged layers and selection boundaries. Reversed river flow is corrected only for a completely selected unambiguous drainage tree. Rebuilding catchments and a persistent protection editor are outside this scope.
- Redistribution keeps deposits in their original reachable opening or outside all openings. The 36 review cases and one asymmetric case compare deposit types and quantities, with additional source and legality checks. Other climate changes can invalidate content and the preview reports removals.
- Legacy in-session checkpoints and generation history retain original imported bytes, and changed maps invalidate pending worker jobs. Structural and same-document edits support Undo and Redo. Scenario exports without source bytes are blocked. Project files do not gain a copy of the original binary. New ordinary maps still let Civ V choose starts.

### Verification

- 350 domain and map-fit tests passed. The full run preceded the final model-range adjustment, followed by all 67 V3 tests on the final planner. The catalogue audit passed 33 Advanced types and 12 Randomise requests. TypeScript, ESLint, production build, 24 rendered tests, Pages export and Alpine build, local server and 24 container tests passed.
- Chrome runs used `scripts/verify-v3-worlds.mjs`, `scripts/verify-v3-layers.mjs` and `scripts/verify-editor-history.mjs` with Playwright. The tests checked worker generation, file parsing, map geometry and layers, hover, desktop and mobile boundaries, reload, settings reuse, regional preview and Apply, Undo and Redo, imported player records and ownership, roads and switching source files. The worker invalidation guard was reviewed in code. A deliberately delayed legacy worker was not simulated.
- The README shows four browser captures with identical Standard controls and a regional climate preview. Final review compared the register with the code, fixtures, guide and diff. No public deployment, push or merge was performed.
