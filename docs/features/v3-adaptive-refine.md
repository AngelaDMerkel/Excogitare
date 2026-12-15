# V3 adaptive Refine

## Contract

Integrate the approved Proposed desktop view. Keep the existing sidebar, Import, Undo/Redo, Check & repair, Save, map framing, Layers and history. Replace the Refine accordions with Selection, Preset, Terrain, Relief, Vegetation, Water, Resources and Strength. Use the existing borderless dropdowns and a full-width Regenerate button in the footer. Begin with Click or drag and Adaptive. A user can click a connected region or drag an area and regenerate immediately. The sample selection from the design study is not a default.

## Completion gates

- Infer settings from the selection and its surroundings. Preserve explicit overrides until released. Support single tiles, custom boundaries, geographic regions and Whole map, named presets, combined manual edits and targeted layers. Preserve protected sites, shorelines, river channels and supported placement rules. Keep explicit flow repair available. Regeneration must be deterministic for a given source, settings, selection and variation.
- Selection and settings changes leave the accepted map untouched. A successful click creates one normal history snapshot and marks existing generation evidence stale. Repeated clicks vary the same original area. A different selection starts from the current map. No alternative, invalid input or failed storage must leave accepted data intact. Maintain Undo, Redo, bookmarks, comparison through history, import and export, selection bounds, camera and layers.
- Keep Check & repair distinct from regeneration, preserving preview and confirmation for corrections. Disclose destructive edits. Leave mobile behavior, generation defaults, Randomise, workers and serialization contracts unchanged.
- Verify the pure editing logic, browser interactions and responsive geometry, history, exported bytes and imported scenario records. Run regression tests, lint, type checks, production, Pages and Alpine when available. Refresh the guide and reconcile the final diff, risks and evidence with this register.
