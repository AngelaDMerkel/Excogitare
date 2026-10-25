# V3 Layers visual coherence

## Contract

Refine the existing shared Layers menu: a sidebar-width paper surface with quieter elevation, 16px content edges, familiar 11px labels, clearly separated groups and aligned counts/switches. Remove the decorative icon column from the menu rows. Use the same anchored Map view dropdown as Generate/Refine. Retain all layer groups, map-derived counts, resource symbols on the map, inspector, legends and hover behavior.

## Completion gates

- Existing layer inputs and the native Map view select remain authoritative. No map data, analysis, generation, history, persistence, Repair or export changes.
- Reuse shared dropdown infrastructure with correct positioning inside Layers. Choosing a view must not close Layers; Escape closes the inner choices first, then Layers. Outside clicks, focus restoration, disabled options and workspace/mobile guards must remain intact.
- Opening the panel must not refit or move the map. Align the popover to its trigger and bound its height to the sidebar; preserve inspector alignment with Save.
- Verify normal and analytical views, switches/counts, nested menu interaction, Generate/Refine dropdown regressions and the active mockup. Check JavaScript syntax, scoped lint, relevant existing tests and V3 asset packaging. Full builds/types retain the known unrelated missing hosting configuration blocker; do not restore that file.
- Refresh the guide screenshot and feature register. Commit checked work without pushing.

## Evidence

- Refined shared Layers assets used by the main app, active aliases and both iteration studies. The menu uses the 278px sidebar base width, 16px horizontal content edges, 11px text, clearer group headings, lighter shadow and aligned count/switch columns. Decorative row icons are hidden; all existing inputs and map symbols remain.
- Map view uses the existing select-menu adapter with a 90px/146px field grid. Its options align to the field's left edge with a measured 6px vertical gap. The adapter now locates the field's own scrolling container and updates positioning after parent layout changes.
- Browser checks passed for pointer selection of Movement while keeping Layers open, Freshwater and Normal legends, Bonus toggle and unchanged count, nested Escape dismissal/focus, outside dismissal of both menus, and Generate/Refine dropdown regressions. No console errors were observed.
- At the current 645×853 viewport, all groups fit: section content and client heights are both 580px; the menu ends at 739.5px, above the sidebar's 746px bottom. Opening Layers changes zero pixels in the clear canvas rectangle (277,122)–(319,722). No new full breakpoint matrix was run.
- All 11 existing layer-analysis/map-fit checks, scoped ESLint, JavaScript syntax, whitespace and V3 packaging pass. The generator bundle hash is unchanged. Docker has no running daemon; the existing missing hosting configuration still prevents fresh full-server/type validation. No hosting files were restored or changed.
- Refreshed the [guide screenshot](../images/v3-layers-coherent.png), preview notes and register. The final implementation matches the presentation scope without changing map data, generation, bookmarks or export behavior.
