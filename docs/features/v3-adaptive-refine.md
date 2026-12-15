# V3 adaptive Refine

**Verified** for the approved desktop workspace.

## Contract

Integrate the approved Proposed desktop view. Keep the existing sidebar, Import, Undo/Redo, Check & repair, Save, map framing, Layers and history. Replace the Refine accordions with Selection, Preset, Terrain, Relief, Vegetation, Water, Resources and Strength. Use the existing borderless dropdowns and a full-width Regenerate button in the footer. Begin with Click or drag and Adaptive. A user can click a connected region or drag an area and regenerate immediately. The sample selection from the design study is not a default.

## Completion gates

- Infer settings from the selection and its surroundings. Preserve explicit overrides until released. Support single tiles, custom boundaries, geographic regions and Whole map, named presets, combined manual edits and targeted layers. Preserve protected sites, shorelines, river channels and supported placement rules. Keep explicit flow repair available. Regeneration must be deterministic for a given source, settings, selection and variation.
- Selection and settings changes leave the accepted map untouched. A successful click creates one normal history snapshot and marks existing generation evidence stale. Repeated clicks vary the same original area. A different selection starts from the current map. Preserve the current map if no alternative exists, the input is invalid or storage fails. Maintain Undo, Redo, bookmarks, comparison through history, import and export, selection bounds, camera and layers.
- Keep Check & repair distinct from regeneration, preserving preview and confirmation for corrections. Disclose destructive edits. Leave mobile behavior, generation defaults, Randomise, workers and serialization contracts unchanged.
- Verify the pure editing logic, browser interactions and responsive geometry, history, exported bytes and imported scenario records. Run regression tests, lint, type checks, production, Pages and Alpine when available. Refresh the guide and reconcile the final diff, risks and evidence with this register.

## Behavior

- Click or drag follows visible terrain, cover, water depth and elevation boundaries on a click. A drag selects a rectangle. The other selection methods include traced and corner-based polygons, named regions, single tiles and Whole map.
- Adaptive reads the selected cells and their immediate neighbours. It chooses relevant layers and a strength, then ranks seeded candidates by how well they fit the surroundings and how much they differ from the current and earlier variations. It keeps deposits by default. Each layer can be pinned, including by selecting its currently displayed value. Automatic releases a pin.
- The editor keeps one source for each series of rolls. Changing the selection or settings starts a new series from the visible result. The footer reports the difference from the preceding map. Regenerate and Apply edits use the same snapshot writer. Removals are reported and can be undone. Check & repair has its own comparison and confirmation step.
- Shift adds to the selection and Alt removes from it. Adaptive evaluates the remaining tiles. A gesture that leaves the selection unchanged keeps the current series. When an attempt finds no alternative, the next click tries fresh seeds without adding an empty snapshot. If only part of a requested edit succeeds, pass and river messages appear alongside any removal notice.
- Selection, settings and Undo/Redo state belong to the current editing session. Accepted maps use the existing local history. Import and switching to a different snapshot clear stale selection and undo state. A failed storage write leaves both map and history in place.
- Geographic generation, its workers, data formats and mobile actions are unchanged. Edits preserve land and water boundaries. Some constrained selections have no alternative. Manual edits may change opening balance. This work does not establish new Civ V compatibility.

## Verification

- Review reproduced an imported map with terrain or vegetation beyond the tile byte range. Tests cover indices 254, 255 and 256, compare unsupported definitions with omitted ones, and check the saved tiles after reimport. The editor treats 255 as absent in optional tile fields. A Chrome import of 64 bare tiles with a forest definition at 255 selected the terrain correctly. After regeneration and reload, Save preserved all 257 feature, 256 resource and 256 wonder definitions and matched the edited tiles.
- The Chrome regression added coast to woodland on The Verdant Divide, removed it and checked both layer values. A second attempt on tile 481 changed terrain after the first left history untouched. Undo restored the original download. On the imported scenario, setting hills succeeded and the skipped river correction was reported.
- All 390 domain and fit tests and 24 rendered checks passed. The 32 Refine tests include regional inference, wrap-aware selection, combined edits, deterministic variations, protected sites, placement legality, stale inputs and file round trips.
- Chrome checks in `scripts/verify-v3-styles.mjs`, `verify-v3-worlds.mjs` and `verify-v3-layers.mjs` passed. They exercised five desktop sizes and the mobile boundary, click, drag, freehand polygon, Whole map, pinning, exact roll replay, history, failed storage, reload, downloaded bytes, scenario start records, repair isolation and camera stability.
- The [168-tile example](../images/v3-area-regeneration.jpg) matched the approved map framing and sidebar bounds at 1440×900 and 992×712. Its first two rolls changed 52 and 87 tiles. Both active aliases reproduced those counts. Twelve consecutive rolls followed by twelve undos and redos restored the final download byte for byte. The session-only iteration study retained its own preview controls.
- A separate 100-roll Chrome check retained a bookmarked source. Undo recovered the evicted first variation after 99 steps and preserved the 100-record limit and active snapshot in IndexedDB. Check map, preview, Apply, Undo and Redo were also exercised with the three deliberate repair findings.
- ESLint, TypeScript, production and Pages checks passed. The Alpine build passed 56 rendered and Refine checks, and the offline container served the homepage, V3 and the edited scripts and stylesheet over HTTP. The generator digest remained `e4989f11ea1e10f1`. Reviewed the final diff, packaged files, guide images and register against the approved workflow.
