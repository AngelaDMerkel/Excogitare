# V3 selected area editing

## Contract

Make Regenerate and Modify explicit actions in Local refinement. Use the selected region, rectangle, custom boundary or single tile. Regenerate a landscape or an individual layer, offer another variation from the same accepted source, and make targeted changes to terrain, relief, cover, water and resources. Keep the quiet dropdowns, Global changes, Check & repair, Layers and desktop frame. Selecting an area must never silently prepare a whole-map repair.

## Completion gates

- Real changes must be deterministic for a given input, selection, strength and variation. Read neighbours for context without writing outside the selection. Protect starts, cities, natural wonders, rivers and incompatible placements. Keep the existing land/water boundary. Water edits can change depth and ice. This is regional editing, not a full generator rerun or a new catchment simulation.
- Use the existing tile model, scoped copies, preview and snapshot paths on generated and imported maps. No changes to generation defaults, workers, Randomise or map dimensions. Show the changed area, disclose removals, report ineligible selections, and keep the previous proposal on a failed retry.
- Check selection geometry, comparison, discard, Apply, Undo, Redo, storage, stale evidence, Layers and download. Verify legal placement, protections, inactive repair handling, import and export. Retain the mobile boundary.
- Run focused domain tests, real browser workflows, regression suite, lint, types, production and Pages builds and Alpine if available. Refresh the guide with examples, record limits and compare the final diff and evidence to this contract.
