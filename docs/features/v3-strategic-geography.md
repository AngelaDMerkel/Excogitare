# V3 strategic geography

## Contract

- Keep the existing controls, native models, versioned history and the balanced Standard default. Preserve the previous generator on `feat/worlds-and-refinement` at `a18e095`. No new map types or workspaces.
- Give Standard connected terrain regions with coherent climate and vegetation. Use the existing geography and controls to vary contact between planned players, including shared territory, isolated positions and multiple groups of neighbours. Retain viable openings and protect the land/water mask, headwaters and strategic routes.
- Give settlement, travel and discovery consequences through varied regional strengths, contested and remote destinations, minor powers at relevant sites, terrain-appropriate resource concentrations and meaningful alternatives for expansion. Keep the balanced resource guarantees. Let Asymmetric positions offer several different trade-offs without forcing a fixed layout.
- Evaluate actual land access, coast and ocean access, reachable expansion choices and resource opportunities on the final map. Use assessment in generation and show concise results in the existing interface. These are geographic estimates. They cannot predict fun, victory or Civ V's assignment of starts.
- Keep explicit Advanced controls and native placement intact. Check both modes, Randomise, worker replay, old snapshots, Refine staleness, imports and ordinary game exports. Do not introduce automatic map repair or change existing user maps.
- Test the reported seeds and representative sizes against the baseline, including failures. Review actual output. Run domain, rendered, browser, type, lint, production, Pages and Alpine checks, then update the guide and reconcile the register with the final diff.

## Evidence

## Implementation and scope

Generator revision 6 keeps Balanced as the default for Standard and Randomise. Existing snapshots keep their tiles. Seeds from a previous revision may produce a different map. The preserved comparison point is `feat/worlds-and-refinement` at `a18e095`.

- **Climate.** Each connected land area gets sources for regions. Regions grow along neighbouring hexes, with higher costs across slopes and moisture changes. Temperature, moisture and tree cover blend near boundaries. The existing wind, runoff and mountain passes remain active. This pass leaves the land and water outline alone.
- **Neighbours.** Standard uses the seed, isolation, sea level and competition to favour a shared mainland, groups of neighbours, isolated starts or the native layout. A desired split can trigger a retry with another compatible native model. No border or channel is carved to force the result. A crowded group can give way to a more viable shore. Advanced retains explicit settings, native starting positions and native content placement.
- **Openings.** Balanced checks the three-step terrain score, early budgets and room within six land steps. Asymmetric favours different combinations of freshwater, coast, uplands and expansion room while retaining the exposure and resource trade-off. Both keep iron and horses. An invalid candidate cannot win on strategic score. If no candidate passes the hard checks, the previous map stays open.
- **Trade and expansion.** Standard redistributes deposits outside protected opening areas by habitat, local concentration, route access and competition. This relocation preserves inventory, amounts and land or sea placement. The separate opening pass sets early budgets. A share of late resources can follow navigable routes to unoccupied districts. City-states favour ports, passes and shared frontiers. A single crossing can contain several bottleneck tiles.
- **Assessment.** Each planned major gets distances over passable land, then with ice-free coasts and finally deep water. The first available stage determines contact. Candidate ranking considers intended groups, terrain and expansion disparities, isolation and distinct settlement alternatives. Up to three alternatives per stage are measured within 9, 15 and 26 hex steps respectively. The later passes can recognise shortcuts. These distances omit movement costs, technology timing, borders, combat and diplomacy.
- **Views and edits.** Map details summarises overland groups. Starting balance reports other planned players by travel stage on hover. Settlement potential keeps its three-step terrain shading. Diamonds are a sample of separate expansion sites at least five hexes apart, with no start or recorded city within three hexes. Deposit counts cover two reachable land steps, including the centre. A contested site has two travel distances within two steps or 25% of the shorter distance, whichever is larger. Maps without valid major starts keep the terrain view without suggestions.
- **History and files.** The generation worker returns plain assessment records. Distance grids stay out of history. Refine previews and edited maps use the displayed terrain for layer estimates. Apply still marks the original assessment stale. Undo and Redo restore their respective maps. Existing validation, selective regeneration, Repair disclosures and resets remain unchanged. No automatic correction, destructive change or extra confirmation is needed. Ordinary exports omit planned starts and the assessment. Imported scenario records are retained.

## Matched comparison

Use a checkout or extracted `lib/` from `a18e095` as the baseline. Run with Node 24 and the same implementation of the measurements on both finished grids.

```sh
for prefix in comparison- field-check- unseen-; do
  SEED_PREFIX="$prefix" DETAIL=1 node --experimental-strip-types scripts/compare-v3-strategy.mjs /path/to/baseline
done
```

Each set uses four players, numbering the seeds from zero for each row. There are 16 default rolls, 16 Tiny rolls, 10 Tiny maritime rolls (High water, High isolation, Dramatic variety), 10 Tiny Asymmetric rolls and 8 Tiny Open isolation and Intense competition rolls per set. All 180 requests completed in each version. The first two sets informed tuning. The third was introduced to check the revised model selection, then rerun after fixing cross-runtime replay.

| Setting | Pairs | All connected by land | Two pairs of neighbours | Mean opening spread | Maps with at least twice the expansion land |
|---|---:|---:|---:|---:|---:|
| Standard defaults | 48 | 31 → 18 | 2 → 11 | 15.79% → 4.85% | 9 → 1 |
| Tiny defaults | 48 | 29 → 18 | 4 → 14 | 14.48% → 7.08% | 9 → 3 |
| Maritime | 30 | 6 → 1 | 0 → 5 | 14.37% → 9.93% | 9 → 2 |
| Open, Intense | 24 | 17 → 22 | 1 → 2 | 11.21% → 5.83% | 4 → 1 |
| Asymmetric | 30 | 16 → 9 | 0 → 8 | 77.37% → 72.23% | 16 → 11 |

Each cell compares baseline → revision 6. Spread is the range of opening terrain scores divided by the mean on each map, averaged across maps. Expansion land counts reachable hexes within six land steps of each start. The last column compares each map's largest count with its smallest.

- Across 150 Balanced pairs, mean spread fell from 14.35% to 6.74%. The number of maps with at least a twofold expansion gap fell from 31 to 7. In the third set alone those figures were 13.84% to 6.96% and 12 to 4 out of 50. Asymmetric is intentionally uneven.
- Across all 180 maps, the count of planned city-states on or next to a land bottleneck or next to a sea bottleneck rose from 48 to 210 out of 720. The number of selected unoccupied districts with coal, oil, aluminium or uranium within two land steps rose from 17 of 174 to 250 of 382. The evaluator favours strong settlement locations, so this is a measure of the suggested sites only.
- All 720 starts on each side had at least two measured pre-ocean alternatives. That measure did not distinguish the versions. Both samples used 26 models overall. Default rolls used 19 before and 18 after. Some outcomes became less common, including a single pair with two isolated starts (22 to 4 maps). On maritime rolls, 13 maps required deep water for at least one contact, down from 18. Results depend on settings, seeds and the scoring rules. A lower opening spread does not guarantee fairness.

## Checks and limitations

- The browser checks compared the actual worker's tile fingerprints, candidate and planned start records with Node on eight requests, including Aster Shores, dry and asymmetric worlds and Advanced. Shuffling in V3 now uses Fisher–Yates, and Eccentric ranks continuations with one draw per edge. This removes a discrepancy caused by random draws inside sort comparators. The original interface keeps its legacy paths.
- Chrome also exercised a simulated older history record with the assessment missing its strategy field, reload and byte-identical saves, setting reuse, Advanced seed replay, preview, Apply, Undo, Redo, imported scenario data and file parsing. Drawer alignment, camera stability, keyboard dismissal, grid visibility and the mobile boundary passed. The local test server initially dropped scripts on burst loads. The complete run passed with an increased connection queue and HTTP keep-alive.
- Reviewed browser captures of the original Aster Shores roll, four default worlds, a dry world, an asymmetric world, a high-water world and the layer and regional previews. The original request retained 7,475 water hexes, multiple large irregular basins and a navigable crossing. Some maps still show angular ridges or short straight shoreline sections. The guide shows current examples.
- The catalogue, geometry and Randomise audit passed 109 cases. All 371 domain and fit tests passed, including the 88 V3 checks. Strict lint, TypeScript, production and Pages builds, 24 rendered tests, Alpine build and local runtime with 24 rendered tests passed. Final review compared the contract, implementation, register, tests, screenshots and guide against the branch diff. No deployment, merge or push was performed. Civ V playtesting, player preference and actual multiplayer balance remain unverified.
