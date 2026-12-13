# Excogitare

Generate and refine **Civilization V maps** in your browser. Start with a random world, adjust a few settings, or import an existing `.Civ5Map`.

Generation and editing run locally in your browser. No account is required.

![Generate workspace with Standard controls, planned starts and snapshot history](docs/images/v3-world-coast.jpg)

*Generate a world, make small changes in Refine, and save the result as a `.Civ5Map`.*

[Generate](#generate) · [Advanced options](#advanced-options) · [Refine](#refine) · [Layers and history](#layers-and-history) · [Run locally](#run-locally)

## Generate

Start with **Randomise all** to discover a world. It chooses fresh Standard settings, generates the map, then shows the chosen values so you can make small adjustments. **Generate** keeps your settings and creates another map.

Choose **Generation style** above Players. The choice applies to the next roll and stays selected when you use Randomise all or reopen the app in this browser.

- **Classic** is the default. It preserves the earlier V3 approach to climate, starting positions and resources.
- **Strategic** favours distinct climate regions, varied groups of neighbours and resources suited to the terrain. It weighs room to expand when choosing balanced starts.
- **Random** picks Classic or Strategic for each new seed. **Map details** shows which one made the map.

In Generate, Refine and Layers, click anywhere on a dropdown row to see its choices. The value appears on the right. Use the arrow keys or type to find a choice, press Enter to select it or Escape to close the list.

Standard chooses a map type that fits your settings. In the map above, three players share the eastern mainland. The fourth has the western shore to explore before crossing the sea.

| Land and Sea Maze | Rift Lattice | Colliding Plates |
|---|---|---|
| ![Connected land and branching bays](docs/images/v3-world-maze.jpg) | ![Ocean channels between irregular shores](docs/images/v3-world-rifts.jpg) | ![Continental terrain and ridges](docs/images/v3-world-plates.jpg) |

*These three rolls and the map above use Strategic with identical Standard settings.*

| Control | What it changes |
|---|---|
| **Players** | How many major starting regions to plan. |
| **Size** | The overall map size, from Duel to Colossal. |
| **Geometry** | The map's proportions: standard, wide, tall, square or experimental extremes. |
| **Mobility** | Travel obstacles such as woodland, jungle, marsh and hills. |
| **Isolation** | Separation through oceans, mountain crossings or a dry interior, depending on the other settings. |
| **Water** | The range of sea levels and the mix of compatible map types. |
| **Mountains** | Mountain abundance, separately from Mobility. |
| **Challenge** | Resource abundance and the harshness of the landscape. |
| **Regional variety** | Contrast in terrain, moisture and concentrations of valuable deposits. |
| **Competition** | Starting distances and the pull of shared land routes and narrow crossings on valuable deposits. |
| **Starts** | Balanced or Asymmetric opening resources. Randomise all uses Balanced. |
| **Climate** | The world's temperature, from cold to hot. |

**Balanced** matches early resource budgets within three land steps of each planned start. **Asymmetric** pairs sheltered, resource-poor positions with richer openings that have more accessible approaches. Both retain iron and horses. Unpaired positions keep the balanced budget. In **Layers → Starting balance**, hover over an opening to see its deposits and land exposure. The exposure score counts reachable tiles within two steps, with rough ground counting half. It excludes naval threats.

For dry extremes, try **Hot**, **Minimal** water and **Harsh** challenge. For a mix of sea lanes and contested shores, try **High** water, **High** isolation and **Dramatic** regional variety. With Strategic, look for mineral deposits in the uplands, pastures on open ground and city-states near passes. An island with no starting players may hold coal, oil or aluminium.

In **Inland Sea Crossroads**, water spreads through low ground. The remaining divides create narrow sea passages and potential canal sites. Use **Layers → Movement** to inspect the land approaches. On narrow maps or at high water levels, the generator can fit fewer basins.

**Map details** shows the generator, seed and assessment notes. Restoring a snapshot leaves your controls alone. **Use this map’s settings** loads its actual generation style and Standard or Advanced settings for a fresh roll. **Undo settings change** restores your previous drafts until you edit the controls. Refine edits are separate from those source settings. While a map is being built, **Cancel generation** preserves your current map.

## Advanced options

![Advanced controls showing the Physical engine, Dynamic Earth map type and Realistic world character](docs/images/v3-advanced.jpg)

*Choose a map type and engine, then open the sections below to customize the world.*

Expand **Advanced options** inside Generate to replace the Standard controls. Collapse it to return. The style stays visible in both editors. Advanced keeps your chosen engine and map type. **World character** is a separate setting.

- **World:** choose from four engines—Excogitare, Eccentric, Physical and Polis—and 33 map types. Set world character, geographic scale and modifiers, or leave choices on **Automatic**.
- **Shape and climate:** adjust wrapping, pole orientation, water and mountain percentages, world age, rainfall, rivers and terrain archetypes. Additional controls depend on the engine.
- **Resources and starts:** set bonus, luxury and strategic abundance, regional distribution, players, city states, start quality and team geography.
- **Wonders and sites:** adjust natural wonders, barbarian camps and ancient ruins.
- **Seed and effort:** enter a seed to repeat a setup with the same settings and generator version, or change generation effort.

New rolls check both sides of the coastline, including inland water. If a combination cannot produce a valid map, the current map stays open. Earlier snapshots retain their original terrain. A seed may produce a different map after a generator update. Classic also depends on the browser’s sorting behaviour. Keep a snapshot or download to preserve an exact result.

The gold edge marks the open section. A saved count beside a closed section shows how many choices you set there. **Automatic** lets the generator decide.

**Reset** beside Advanced options clears the Advanced choices, including settings remembered for other engines. Choose **Undo** in the same spot to restore them before making another Advanced choice. Generation style, Standard settings and the current map stay as they were.

## Refine

Work on the current map or choose **Import** to open a `.Civ5Map`. You can also drag a map file onto the canvas.

### Local refinement

To reroll part of a map, open **Refine → Local refinement**, set **Select by** to **Area** and drag a rectangle across the map. Leave **Action** on **Regenerate** and **Target** on **Landscape**, then choose **Preview regeneration**.

![Landscape regeneration preview with the selected rectangle outlined and changed tiles marked](docs/images/v3-area-regeneration.jpg)

*The outline encloses 576 tiles. This variation changes 198 of them. Try another starts again from the accepted map and keeps the same selection.*

Use **Original** and **Proposed** to compare. Choose **Apply** to keep the preview, **Try another** for a different roll, or **Discard** to return to the controls. If a small selection has no different result, the current preview stays available. Saving during a preview downloads the last accepted map.

| Selection | How to use it |
|---|---|
| **Geographic region** | Choose a region type, then click the map. Shift-click adds a region. Alt/Option-click removes one. |
| **Area** | Drag a rectangle, or choose **Custom boundary**, click the corners and select **Finish boundary**. Backspace removes the last corner, Enter finishes and Escape cancels. |
| **Single tile** | Click one hex. |

#### Regenerate

**Landscape** rebuilds hills, peaks, climate and vegetation on land, and depth and ice on water. It keeps deposits in place. Choose **Relief**, **Climate**, **Vegetation** or **Water** to reroll just that part of the landscape. **Resources** redistributes existing deposits within the selection while keeping types, quantities and starting-region budgets.

The editor reads neighbouring tiles for context. Only selected tiles can change. The shoreline, river channels, starts, cities and natural wonders stay in place. [See a climate-only preview](docs/images/v3-regional-climate.jpg).

#### Modify

Choose **Action → Modify**, then pick a **Category** and **Change**. For example, choose **Terrain → Desert** to paint eligible land, **Relief → Make hills** to raise a plain, or **Resources → Place deposit** to choose a resource from the map. Strong placement fills every eligible empty tile.

![Refine controls with a connected woodland region selected for thinning](docs/images/v3-refine-controls.png)

*To thin a forest, select a Woodland region and choose Vegetation → Thin woodland.*

- **Relief → Open a pass** lowers the fewest eligible peaks that join two disconnected land areas. River sources are protected.
- **Water** changes depth or sea ice on existing water tiles. **Restore river flow** corrects reversed edges on a fully selected river with one clear outlet.
- **Starts** opens a map-wide review of starting balance.

Where shown, **Strength** controls how much eligible terrain to target. Light targets 20%, Moderate 50% and Strong 100%. The actual number of changes depends on the existing terrain and placement rules. Check the preview for removals, especially when painting over vegetation or removing deposits.

**Apply** adds a history snapshot and keeps the selection ready for another edit. **Undo** and **Redo** step through accepted edits in the current session. Importing or restoring a different map starts a new undo sequence.

### Global changes

![A cooler global-climate preview with changed tiles and removals shown before Apply](docs/images/v3-refine-global.png)

Choose relative **Climate**, **Relief**, **Vegetation** or **Resources** adjustments and a strength, then **Preview global changes**. Global and local controls keep separate drafts. These operations adjust the existing map; climate changes follow existing terrain and cold-water margins. They do not simulate a new atmospheric or hydrological system.

Redistribution keeps each deposit in the same reachable opening or outside all openings. It preserves types and quantities, skips starts and cities, and leaves deposits in place when no legal move exists. Other changes, such as cooling terrain, can remove incompatible content. Edits mark the original generation assessment as out of date. Use Layers to inspect the current terrain and starting regions.

### Check and correct terrain

![Grouped terrain, feature and resource findings with corrections in the fixed preview footer](docs/images/v3-refine-repairs.png)

Run **Check map** to group supported terrain, feature, resource and natural-wonder placement problems. Expand a group, select findings and click a finding to highlight its location. **Preview corrections** shows the changes and removals before Apply. Large result sets show the first 100 findings; recheck after correcting them.

Try **Map details → Load repair example** for a map with three deliberate problems. Placement checks cover the supported rules; Civ V remains the final check for game compatibility.

## Layers and history

![The Layers drawer beside Generate, showing five groups of switches and counts for the current map](docs/images/v3-quiet-layers.png)

*Numbered markers show planned player starts; smaller green markers show city-state starts. Counts follow the map you are viewing.*

Drag the canvas to pan and scroll to zoom. Choose **Layers** above the snapshots to open the right drawer. It covers history and keeps your map position and zoom. The switches control five groups.

- **Landscape** controls relief, woodland and wetland features.
- **Water** controls rivers, inferred lake highlights and sea ice.
- **Resources** separates bonus, luxury and strategic deposits, with distinct symbols. Unrecognised resources appear under **Other resources**.
- **Starts & landmarks** shows planned player starts, city-state starts and natural wonders.
- **Guides** adds a hex grid, coordinates when zoomed in, and supported placement issues.

Hover over any tile for terrain and resource quantities. Use **Map view** to explore routes and settlement choices.

![Settlement potential marking a contested freshwater valley with eight nearby deposits](docs/images/v3-expansion-sites.jpg)

- **Settlement potential** shades terrain reachable within three land steps. With planned starts, diamonds mark potential expansion sites. Hover over one to see the terrain, the earliest route from any start and deposits within two land steps. A contested site has two players with similar travel distances.
- **Starting balance** needs at least two player starts. Hover over a starting region to see how many other players can be reached by land, along the coast or across deep water. Each player counts once, by the earliest available route.
- **Movement** estimates terrain costs. **Freshwater** highlights rivers, oases and small enclosed coastal waters inferred to be lakes.

These views estimate geographic opportunities. Actual travel times, city placement and outcomes depend on the game.

Use the right-facing arrow, press **Escape** or click outside the drawer to return to history. If the Map view list is open, the first **Escape** closes the list. Display controls do not change the saved map.

![Navy corners mark the selected history thumbnail; gold marks a bookmarked snapshot](docs/images/v3-history-selection.png)

History stores up to **100 snapshots**, newest first. Click a thumbnail to restore it; navy corner marks show the selected map. Hover over a thumbnail, or focus it with the keyboard, to reveal:

- **Bookmark** at the upper right: keeps that snapshot in browser history. Gold means bookmarked; click again to remove the bookmark.
- **Download** at the lower right: saves that snapshot as a `.Civ5Map` without switching away from the current map or a Refine preview.

Bookmarks count toward the 100-snapshot limit. New snapshots replace the oldest unbookmarked one. If all 100 are bookmarked, remove a bookmark before adding another. Generated maps, imports, accepted edits and bookmarks survive reloads in the same browser and site. Clearing site data removes them; download important maps as files. Draft settings and unaccepted previews are not persistent snapshots.

## Keyboard shortcuts

| Key | Action |
|---|---|
| **R** | Randomise all settings and generate a map. |
| **G** | Generate using the current settings. |
| **F** | Fit and centre the map between the controls. |
| **D** | Download the accepted map as `.Civ5Map`. |

Shortcuts work outside input fields. Held keys do not repeat actions, and Ctrl/Command/Alt combinations keep their browser behavior.

## On a phone

<img src="docs/images/v3-mobile.jpg" alt="Phone interface showing the map with Randomise and Save buttons at the bottom" width="260">

The phone interface offers **Randomise** and **Save**. Randomise generates a compact map; use the desktop interface for configuration, imports and editing.

## Export and compatibility

Choose **Save .Civ5Map** beneath the desktop sidebar, or **Save** on a phone, to download the accepted map. Apply a preview first if you want its changes included.

- Exports use Civilization V’s `.Civ5Map` format. Civ VI export and portable project files are not available in V3.
- Civ V chooses starting positions for generated map exports. These may differ from the planned starts shown in the editor and used for resource checks.
- **Extreme**, **Colossal**, **Needle**, **Ribbon**, **Pin** and **String** appear in gold in the dropdowns. These experimental choices may increase memory use or limit starting positions, and Civ V support varies. Randomise all excludes them.
- Placement checks cover supported rules. Test exported maps in Civ V, especially when using mods or experimental dimensions.

## Run locally

With Node.js 24 and pnpm installed:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the address printed in the terminal. The homepage opens V3; the original interface remains at `/legacy`. Its project, scenario and other tools are described in the [original interface guide](docs/legacy-user-guide.md).

## Credits and project status

Map-format research: [Civ5MapImage](https://github.com/samuelyuan/Civ5MapImage). Generation draws inspiration from [Fantastical](https://github.com/zoggop/Civ5FantasticalMapScript), [PerfectWorld3](https://steamcommunity.com/sharedfiles/filedetails/?id=79814583), [terrain-diffusion](https://github.com/xandergos/terrain-diffusion), [Space Calc](https://space.geometrian.com/calcs/climate-sim.php) and [Mythcreants](https://mythcreants.com/blog/how-to-color-your-map-using-science/).

Built with substantial AI assistance; some code has not been manually reviewed. No independent security audit has been performed.
