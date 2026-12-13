# V3 generation styles

## Contract

- Place the approved Generation style dropdown above Players. Keep it visible for Advanced, with the same field and menu styling and a fixed frame across Generate, Advanced, Refine and Layers. Mobile keeps Randomise and Save only.
- Start with Classic, remember the selected preference locally, and use it for Generate and Randomise all, including shortcuts. Changing style affects only future rolls. Random selects one style per seed and keeps it through retries. Keep World character independent.
- Preserve the Classic generator from a18e095 and Strategic from e9bf2af. Verify finished maps, positions, model choice, retries and exported bytes within the same runtime. Classic retains the original runtime-dependent random sort behaviour. Preserve Advanced overrides.
- Record the actual style on each snapshot, show it in Map details, and restore it with Use this map’s settings. Preserve previous drafts and style for Undo. Opening a snapshot or importing a file must not silently change the preference. Support earlier snapshots without rewriting them.
- Share rendering, layers, Refine, history, validation, correction, cancellation and game file handling. A failed roll leaves the accepted map intact. Keep styles out of ordinary game files.
- Verify automated tests, browser workflows, layout, builds, Alpine and the user guide before reconciling this record with the final diff.

## Evidence

In progress.
