# V3 Quiet accordion and borderless rows

Status: **Verified** for the shared V3 desktop controls.

## Contract

Apply the selected Borderless rows treatment to the Quiet accordion. Keep labels left aligned and values, choices and checkmarks aligned on the right. A dropdown opens from its whole row. Give hover, focus, open and disabled states distinct feedback. Preserve keyboard operation, grouped choices, experimental dimension warnings, long labels, scroll positioning and dismissal.

Keep the order and native disclosures in Advanced. Emphasise the open section with a gold mark, reduce dividers, mute Automatic values, show saved counts on collapsed sections and place Reset beside the overall count. Allow Undo after Reset until another settings change replaces the draft. Keep the shared Generation style, Standard draft and current map intact.

## Completion gates

- Use the existing select sources and change handlers in both Generate editors, dynamic engine groups, Refine and Layers. Keep numeric and free text inputs editable. Respect busy and unavailable choices. Check the existing frame, compact sizes, switching between workspaces, Layers and the mobile boundary.
- Check that Randomise, settings reuse, Refine and Layers still operate through their existing paths. No changes to map data, default settings, determinism, workers, cloning, map rendering, history, regeneration logic, file formats, validation or Repair are required. Map edits and destructive operations retain their existing confirmation behavior.
- Verify the interactions and geometry in Chrome. Run regression tests, lint, types, production and Pages builds, and Alpine if available. Update the guide, record limitations and compare the register, changed files and requested outcome.

## Evidence

- The shared dropdown adapter retains the native controls and uses their associated labels to cover the gap before the value. The popup follows the right edge of the field. Long choices wrap, with a 128px minimum for readability when the sidebar scales down. The list can extend into the label column at those compact sizes.
- Advanced keeps one open group at a time. Counts use active overrides, including explicit zero or disabled settings. Reset stores the Advanced draft and remembered map types for each engine in memory. Undo remains available until another Advanced edit or replacement. It never changes the map, Standard choices or shared style.
- Chrome checks in `scripts/verify-v3-styles.mjs` exercised row clicks, selected text and checkmark alignment, keyboard selection, section counts, engine changes, Reset, Undo, invalidation after an edit, style persistence and settings reuse. Desktop checks covered 1440×900, 1280×720, 980×600, 900×480 and 645×853. Mobile still hides the editor. Additional checks restored a numeric water override, an explicit false toggle and values across Physical and Eccentric.
- `scripts/verify-v3-layers.mjs` and `scripts/verify-v3-worlds.mjs` passed on the packaged assets. Checks covered camera stability, nested dismissal, switches, generation and replay, local edit preview, undo and redo, imports and downloads. A local preview server dropped asset requests during an earlier run. All three scripts passed together after increasing the server's request queue.
- The full suite passed 374 domain and fit tests and 24 rendered checks. ESLint, TypeScript, production and Pages verification passed. The Node 24 Alpine image passed the 24 rendered checks and served the homepage, V3 page and changed assets over HTTP in an isolated container. The generator digest remained `e4989f11ea1e10f1`.
- Reviewed the [Advanced](../images/v3-advanced.jpg), [Standard](../images/v3-world-coast.jpg), [Refine](../images/v3-refine-controls.png) and [Layers](../images/v3-quiet-layers.png) captures and the open [style menu](../images/v3-generation-style.jpg). Compared the shared assets, both active aliases, README and register with the chosen design. Browser evidence is from Chrome. No map generation or file format change was made.
