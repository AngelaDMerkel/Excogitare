# V3 generation styles

## Contract

- Place the approved Generation style dropdown above Players. Keep it visible for Advanced, with the same field and menu styling and a fixed frame across Generate, Advanced, Refine and Layers. Mobile keeps Randomise and Save only.
- Start with Classic, remember the selected preference locally, and use it for Generate and Randomise all, including shortcuts. Changing style affects only future rolls. Random selects one style per seed and keeps it through retries. Keep World character independent.
- Preserve the Classic generator from a18e095 and Strategic from e9bf2af. Verify finished maps, positions, model choice, retries and exported bytes within the same runtime. Classic retains the original runtime-dependent random sort behaviour. Preserve Advanced overrides.
- Record the actual style on each snapshot, show it in Map details, and restore it with Use this map’s settings. Preserve previous drafts and style for Undo. Opening a snapshot or importing a file must not silently change the preference. Support earlier snapshots without rewriting them.
- Share rendering, layers, Refine, history, validation, correction, cancellation and game file handling. A failed roll leaves the accepted map intact. Keep styles out of ordinary game files.
- Verify automated tests, browser workflows, layout, builds, Alpine and the user guide before reconciling this record with the final diff.

## Evidence

![The open Generation style menu in Generate](../images/v3-generation-style.jpg)

### Implementation

- One worker resolves the requested style before planning. Each Random seed gets one independent choice. The normalised request, input hash and local snapshot carry the resolved style. Classic retains revision 5 and Strategic retains revision 6. The preference is separate from the map being viewed. Storage failures leave an in-memory preference and unsupported stored choices fall back to Classic.
- Shared geography still uses physical hex coordinates, branching fields and coastline checks. Classic retains the original placement draw order, climate, shelf, vegetation, siting, resource and retry rules. Strategic retains regional growth, contact preferences, habitat placement and ranking. Advanced uses the selected engine, map type and overrides. Both styles have read-only route and expansion analysis.
- The common field sits above both editors. Standard and the initial Advanced World group fit the same frame. Longer expanded groups scroll inside it. Changing styles or using Reset advanced leaves the current map and history intact. Randomise all leaves the style selector alone. A generated Random snapshot identifies the concrete style in Map details. Reusing the snapshot loads that style. Undo restores the prior style and drafts.
- An older revision 6 snapshot reuses Strategic, while earlier snapshots use Classic as the closest current style. Nothing rewrites stored terrain. Refine retains the source request and marks its assessment stale after edits. Previews, scoped regeneration, Repair, validation, undo history and downloads use the existing shared paths. There is no new destructive action, confirmation or migration. Ordinary .Civ5Map files have no generation preference or guaranteed player positions.

### Verification

- The original builds came from a18e095 and e9bf2af. Compared 17 requests per style in Node using the original source and 9 per style in Chrome using the original workers. The selected model, attempt number, tiles, starting records and exported bytes matched each original in its own runtime. Samples covered Standard, Asymmetric, Randomise, all four Advanced engines and the reported Aster Shores case. Classic can vary between JavaScript runtimes. Strategic also passed the Chrome-to-Node checks.
- All 374 domain and fit tests passed. Each style passed 109 catalogue, geometry and Randomise cases via scripts/audit-v3-landforms.mjs with a report path followed by CLASSIC or STRATEGIC. The strategy comparison script can now compare both built-in styles without another checkout.
- Chrome checks in scripts/verify-v3-styles.mjs, scripts/verify-v3-worlds.mjs and scripts/verify-v3-layers.mjs covered menu alignment and keyboard selection, five desktop sizes, fixed workspace bounds, persisted preferences, Random and shortcuts, settings reuse and Undo, Advanced reset, cancellation, mobile randomisation and download, Layers, regional preview and Apply, Undo and Redo and scenario import and export. Separate checks covered older revision 6 settings and invalid or blocked preference storage.
- Strict lint, TypeScript, production, Pages, 24 rendered tests and a local Alpine build and runtime with 24 rendered tests passed. The README and Standard and Advanced captures were updated. Final review compared the contract, diff, behaviour, guide and register. No Civ V playtest, merge or deployment was performed.
