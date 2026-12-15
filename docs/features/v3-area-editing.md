# V3 selected area editing

The [adaptive Refine workflow](v3-adaptive-refine.md) supersedes this record's preview controls. The selection and editing rules remain in use.

Status: **Verified** for the desktop editing and file workflows below.

## Contract

Make Regenerate and Modify explicit actions in Local refinement. Use the selected region, rectangle, custom boundary or single tile. Regenerate a landscape or an individual layer, offer another variation from the same accepted source, and make targeted changes to terrain, relief, cover, water and resources. Keep the quiet dropdowns, Global changes, Check & repair, Layers and desktop frame. Selecting an area must never silently prepare a whole-map repair.

## Completion gates

- Real changes must be deterministic for a given input, selection, strength and variation. Read neighbours for context without writing outside the selection. Protect starts, cities, natural wonders, rivers and incompatible placements. Keep the existing land/water boundary. Water edits can change depth and ice. This is regional editing, not a full generator rerun or a new catchment simulation.
- Use the existing tile model, scoped copies, preview and snapshot paths on generated and imported maps. No changes to generation defaults, workers, Randomise or map dimensions. Show the changed area, disclose removals, report ineligible selections, and keep the previous proposal on a failed retry.
- Check selection geometry, comparison, discard, Apply, Undo, Redo, storage, stale evidence, Layers and download. Verify legal placement, protections, inactive repair handling, import and export. Retain the mobile boundary.
- Run focused domain tests, real browser workflows, regression suite, lint, types, production and Pages builds and Alpine if available. Refresh the guide with examples, record limits and compare the final diff and evidence to this contract.

## Delivered behavior

- **Regenerate** starts with Landscape. Seeded spatial fields choose patches, ridges and shallow water. The land pass calculates terrain and vegetation using the proposed relief and surrounding geography. The other targets are Relief, Climate, Vegetation, Water and Resources. Resource regeneration moves existing deposits within their reachable opening or outside all openings, preserving types and quantities.
- **Modify** sets land terrain, changes relief, adds or removes vegetation, changes water depth and ice, and places, removes or redistributes deposits. Placement uses the map's own definitions. Strong targets all eligible sites. Painting a terrain or elevation can remove incompatible ordinary vegetation, which the preview counts. Explicit edits can change starting balance.
- Local regeneration preserves land and water boundaries, channel positions, cities, roads, improvements, starts and wonders. Landscape also keeps deposits in place. The existing Restore river flow action can correct direction bits on a fully selected unambiguous river. New catchments, rebuilding the entire world, reassessing fairness and changing scenario rules are outside this feature.
- The accepted map remains the source for each roll. Repeated or empty proposals never replace an existing preview. The preview outlines the selection, marks changes on Proposed and reports removal counts. Applying creates a normal snapshot and marks existing generation assessments stale. Selecting an area leaves whole-map repair mode. The Map details menu now appears above Save so Load repair example is clickable.

## Evidence

- All 23 tests in `tests/v3-refine.test.ts` passed, including deterministic replay, variations, masks, strength, untouched tiles, mixed land and water, legal placement, resource counts and binary round trips. Checked 54 additional regional proposals across three generated map sizes, three targets, three strengths and two variations.
- Chrome runs of `scripts/verify-v3-worlds.mjs`, `verify-v3-styles.mjs` and `verify-v3-layers.mjs` passed. Verified drag selection against independently computed tile indices, exact preview differences, retry, compare, discard, unchanged downloads during preview, Apply, Undo, Redo, reload and an imported scenario tile edit with retained start records. A new drag after Check map produced only local changes.
- Additional Chrome checks exercised all six regeneration targets and retries, a 533-tile polygon, single-tile retry with only one possible result, explicit desert and iron placement and switching to Global and back. The footer stayed within the frame at five desktop sizes. Mobile kept the existing Randomise and Save interface.
- Full suite passed 381 domain and fit tests and 24 rendered tests. ESLint, types, production, Pages and the Alpine image passed. The Alpine container passed 47 rendered and Refine checks and served the V3 assets over HTTP. Final review compared the code, active entry points, packaged assets, register and guide, including the [rectangle](../images/v3-area-regeneration.jpg), [woodland](../images/v3-refine-controls.png) and [climate](../images/v3-regional-climate.jpg) captures. Generator digest stayed `e4989f11ea1e10f1`. No Civ V playtest was performed.
