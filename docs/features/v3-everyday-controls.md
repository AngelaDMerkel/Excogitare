# V3 everyday controls

## Contract and checks

- **Generate.** A desktop user can pin Standard choices, edit them, randomise the rest by button or R, and release all pins. Keep the same seeded draws for unpinned fields. Validate overrides before generation. Emit ordinary resolved Standard requests to planning and snapshot history. Do not change Advanced Generate, mobile roll limits, map formats or the geography algorithms. Pins belong to the current draft. Keep the current world and controls on failure or cancellation. Show the attempt number on retries.
- **Refine.** Preview connected regions and size on hover using the same adjacency rules as click. Keep committed selection distinct and show the Shift and Alt/Option gestures. Clear on navigation and tool changes. No edits or snapshot writes until Apply. Keep the existing preview comparison and stale assessment rules.
- **Save and repair.** Label accepted-map downloads explicitly during preview, including D. Keep independent snapshot downloads. Give actionable, persistent feedback for blocked desktop saves. Review must lead to the appropriate checks and let the user locate an issue, without applying repairs or losing previews. Retain removal counts, validation, byte verification, and F to fit.
- **Navigation.** Integrate All, Bookmarked and Hidden into the existing carousel, with transient snapshot identification and no changes to retention, selection or camera. Link the title to map details and seed reuse, offer a display-only Layers reset. Preserve the unboxed title, stable sidebar, two mobile actions and map framing.
- **Evidence.** Check mouse and keyboard workflows, changes across reloads, equivalent request replay, errors and no unintended edits. Update the guide, run V3 regressions, lint, type and build checks, and check Alpine where available. No new selective regeneration, file format, multiplayer or game compatibility claims.

## Status

Navigation checks passed. Checked the unboxed title with Escape and outside dismissal, real generated seed copy, reuse and unchanged camera. Layers reset restored switches and Normal view and removed the legend. Inspected compact desktop and phone layouts. Clipboard permission failures leave the displayed seed available to select.

History checks passed in Chrome for empty, filtered and hidden states, last bookmark removal, keyboard recovery and reload. Filtering preserved the current ID, map position, zoom and stored snapshots. Hover and focus identified the applied change, tile count and sequence. Older snapshots omit missing counts. Visibility is page-local. Shared menu lint and V3 packaging passed.

Save and repair checks passed. A desktop Chrome download with D in a global preview exactly matched the accepted file. The example blocked saving, Review issues opened Refine, and a finding centred at inspection zoom. Fit, preview guards, Apply, recheck and actual download passed. Map details now stacks above Save so its actions remain reachable. V3 packaging and scoped lint passed.

Refine selection checks passed. Hover uses a pointer-transparent canvas and the existing connected-region function. Chrome previews of 148 and 94 tiles matched click selection, including Shift and Alt, without a snapshot. Checked pointer exit, Fit and global mode. The 18 layer and Refine regressions and scoped lint passed.

Generation checks passed. The 14 generation tests include validation, seeded equivalence, full pinning and replay. A Chrome check pinned Players and Size, ran the worker with R, switched editors, reused settings, undid reuse, cancelled a roll and cleared pins. The sidebar kept its bounds. Inspected 1300×850 and 915×585. V3 packaging and scoped lint passed.

## Verification

Verified against the committed application through `a888a98`. All 335 TypeScript domain tests, five map-fit tests, 24 rendered tests, seven disposable IndexedDB checks, repository lint and type checking passed. Production and Pages builds passed, including the export verifier. All 24 packaged script and stylesheet references match the browser-tested assets. A Node 24 Alpine image served the V3 page and generation worker and passed all rendered tests. The production build and type checks used a temporary export of the committed tree, preserving the unrelated local deletion of the hosting configuration.

Reviewed the implementation and register against these workflows. The guide shows [pinned generation](../images/v3-generate.jpg), a [38-tile woodland preview](../images/v3-region-preview.png) and the [resulting 19-tile edit](../images/v3-revision-history.png). Verified three consecutive rolls with Players and Size pinned, the prior corner-mark study, and mobile action visibility. Temporary pins and history visibility reset on reload. Bookmarks remain local and persistent. No map file schema, storage migration, repair policy or post-edit assessment change.
