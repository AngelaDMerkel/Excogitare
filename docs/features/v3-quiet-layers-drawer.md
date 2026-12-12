# V3 Quiet switches drawer

## Contract

The desktop Layers side pull opens a right drawer over history. Match the left panel's frame, scale, header, inset and top and bottom edges, excluding Save. The navy header has a gold Layers title and right-facing close chevron. Keep Map view above all five groups, with short heading rules, subdued right-aligned counts and compact switches. The approved layout has no tabs or collapsed groups.

## Acceptance

- Match Generate, Advanced and Refine through resizes. Preserve the existing side pull width, thumbnail spacing and hidden mobile boundary. Allow internal overflow for short windows and imported content. Respect reduced motion.
- Preserve the camera and history selection on open and close. Keep covered controls out of focus navigation. Check pointer, keyboard, outside dismissal, focus return, the nested Map view menu and workspace changes.
- Retain the current display defaults, layer calculations, absent-layer disabling, map overlays, hover inspector and legend. Existing selections continue to apply across generated maps, imports, previews and history. No data model, generation, worker, selective regeneration, storage, file format, validation or repair changes. No destructive action or reset is involved.
- Check the live interface, layer and map-fit regressions, production and Pages assets, lint, types and the Alpine runtime. Reconcile this record, guide, register and diff.

## Evidence

Verified matching panel, header and Map view strip bounds at seven desktop sizes from 900×480 to 1440×900, including narrow 601px and 645px views. The 15 standard rows fit without internal scrolling in those windows. The snapshot rail remains in the fit calculation and is inert while covered.

Chrome checks passed for both slide transitions, reduced motion, keyboard focus, nested Escape, outside click, view changes, grid and resource display, accepted file bytes, hover alignment, manual zoom, Refine preview, import and disabled starts, generation, restored history, bookmark reload and the phone boundary. Also checked the Corner Marks and History studies and both active aliases. The menu remains anchored to Map view with a 6px gap. On very short screens the menu can extend left of the field to keep choices readable.

With a V3 preview running and Playwright available, run `node scripts/verify-v3-layers.mjs http://127.0.0.1:3034/`. Set `PLAYWRIGHT_MODULE` for an external installation and `CHROME_CHANNEL=chrome` to use local Chrome. The check uses an isolated browser profile.

The 339 domain and fit tests and 24 rendered checks passed, along with ESLint, type checking, production, Pages verification and the Alpine runtime. Compared the six modified runtime assets to the packaged output. The generator hash stayed at `de2e169150f4718d`. Reviewed the final diff against the scope and refreshed the guide with the [side pull](../images/v3-side-pull.png) and [open drawer](../images/v3-quiet-layers.png). On narrow desktops the drawer covers more of the map until closed.
